import chalk from 'chalk';
import { execa } from 'execa';
import fs from 'fs-extra';
import path from 'node:path';
import ejs from 'ejs';
import { analyzeFrontend } from '../analyzer.js';
import { renderAndWrite, renderAndWriteAll, getTemplatePath, preloadTemplates } from './template.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function timer() {
  const s = Date.now();
  return () => `${((Date.now() - s) / 1000).toFixed(2)}s`;
}

async function withRetry(fn, { attempts = 3, baseDelay = 300, label = 'task' } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        const delay = baseDelay * 2 ** i;
        console.log(chalk.yellow(`  [RETRY] ${label} (${i + 1}/${attempts}), retrying in ${delay}ms...`));
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  throw lastErr;
}

function stripQuery(p) {
  return String(p || '').split('?')[0];
}

function safePascalName(name) {
  const cleaned = String(name || 'Default').split('?')[0].replace(/[^a-zA-Z0-9]/g, '');
  if (!cleaned) return 'Default';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function sanitizeEndpoints(endpoints) {
  if (!Array.isArray(endpoints)) return [];
  return endpoints.map((ep) => {
    const rawPath = stripQuery(ep.path || ep.route || '/');
    const parts = rawPath.split('/').filter(Boolean).filter((p) => p !== 'api' && !/^v\d+$/i.test(p));
    const resource = parts[0] || 'Default';
    const controllerName = safePascalName(resource);
    let functionName = '';

    if (controllerName.toLowerCase() === 'auth') {
      if (rawPath.includes('login')) functionName = 'loginUser';
      else if (rawPath.includes('register')) functionName = 'registerUser';
      else functionName = 'authAction';
    } else {
      const singularName = resource.endsWith('s') ? resource.slice(0, -1) : resource;
      const pluralName = resource.endsWith('s') ? resource : `${resource}s`;
      const pascalSingular = safePascalName(singularName);
      const pascalPlural = safePascalName(pluralName);
      const method = String(ep.method || 'GET').toUpperCase();
      const hasId = rawPath.includes(':') || rawPath.includes('{') || /\/\d+/.test(rawPath);

      if (method === 'GET') functionName = hasId ? `get${pascalSingular}ById` : `getAll${pascalPlural}`;
      else if (method === 'POST') functionName = `create${pascalSingular}`;
      else if (method === 'PUT' || method === 'PATCH') functionName = `update${pascalSingular}ById`;
      else if (method === 'DELETE') functionName = `delete${pascalSingular}ById`;
      else functionName = `${method.toLowerCase()}${pascalPlural}`;
    }

    return { ...ep, path: rawPath, route: rawPath, controllerName, functionName };
  });
}

// ─── Main Generator ───────────────────────────────────────────────────────────

export async function generateJsProject(options) {
  const { projectDir, projectName, frontendSrcDir, dbType, ormType, addAuth, addSeeder, extraFeatures = [] } = options;
  const port = 8000;
  const totalTimer = timer();

  // ORM selector: prefer ormType (interactive/autopilot), fall back to dbType (legacy).
  // dbType holds the real database (postgres/mysql/sqlite/mongodb) for the Prisma provider.
  const orm = (ormType && ['mongoose', 'prisma'].includes(ormType)) ? ormType
            : (['mongoose', 'prisma'].includes(dbType) ? dbType : 'mongoose');
  const dbProvider = orm === 'prisma' ? dbType : dbType; // actual DB engine used in Prisma schema + env

  try {
    // ── Step 1: Analyze + preload templates in parallel ────────────────────────
    const step1 = timer();
    console.log(chalk.blue('  -> [1] Analyzing frontend & preloading templates in parallel...'));

    const templatePrefetch = [
      'js-express/partials/package.json.ejs',
      'js-express/partials/db.js.ejs',
      'js-express/partials/routes.js.ejs',
      'js-express/partials/controller.js.ejs',
      'js-express/partials/service.js.ejs',
      ...(orm === 'mongoose' ? ['js-express/partials/model.js.ejs'] : []),
      ...(orm === 'prisma' ? ['js-express/partials/prisma.schema.ejs'] : []),
      ...(addAuth ? ['js-express/partials/auth.controller.js.ejs', 'js-express/partials/auth.middleware.js.ejs', 'js-express/partials/auth.routes.js.ejs'] : []),
      ...(addSeeder ? ['js-express/partials/seeder.js.ejs'] : []),
      ...(extraFeatures.includes('docker') ? ['js-express/partials/Dockerfile.ejs', 'js-express/partials/docker-compose.yml.ejs'] : []),
      ...(extraFeatures.includes('swagger') ? ['js-express/partials/swagger.js.ejs'] : []),
      ...(extraFeatures.includes('testing') ? ['js-express/partials/test.js.ejs'] : []),
    ];

    const [endpointsRaw] = await Promise.all([
      analyzeFrontend(frontendSrcDir),
      preloadTemplates(templatePrefetch).catch(() => {}),
    ]);

    let endpoints = Array.isArray(endpointsRaw) && endpointsRaw.length > 0
      ? sanitizeEndpoints(endpointsRaw)
      : [];

    console.log(
      endpoints.length > 0
        ? chalk.green(`  -> Found ${endpoints.length} endpoints. ${chalk.gray(step1())}`)
        : chalk.yellow(`  -> No endpoints found. Basic project will be created. ${chalk.gray(step1())}`)
    );

    // ── Step 2: Build model map ────────────────────────────────────────────────
    const modelsToGenerate = new Map();
    endpoints.forEach((ep) => {
      if (!ep) return;
      const ctrl = safePascalName(ep.controllerName);
      if (ctrl === 'Default' || ctrl === 'Auth') return;
      if (!modelsToGenerate.has(ctrl)) {
        const fields = ep.schemaFields
          ? Object.entries(ep.schemaFields).map(([key, type]) => ({ name: key, type, isUnique: key === 'email' }))
          : [];
        modelsToGenerate.set(ctrl, { name: ctrl, fields });
      }
    });

    if (addAuth && !modelsToGenerate.has('User')) {
      modelsToGenerate.set('User', { name: 'User', fields: [
        { name: 'name', type: 'String' },
        { name: 'email', type: 'String', isUnique: true },
        { name: 'password', type: 'String' },
      ]});
    }

    // ── Step 3: Scaffold dirs + copy base server.js in parallel ───────────────
    const step3 = timer();
    console.log(chalk.blue('  -> [3] Scaffolding directory structure in parallel...'));

    const srcDir = path.join(projectDir, 'src');
    const dirsToCreate = [
      srcDir,
      path.join(srcDir, 'routes'),
      ...(modelsToGenerate.size > 0 ? [
        path.join(srcDir, 'controllers'),
        path.join(srcDir, 'services'),
        ...(orm === 'mongoose' ? [path.join(srcDir, 'models')] : []),
        ...(orm === 'prisma' ? [path.join(projectDir, 'prisma')] : []),
      ] : []),
      ...(addAuth ? [path.join(srcDir, 'middleware')] : []),
      ...(addSeeder ? [path.join(projectDir, 'scripts')] : []),
      ...(extraFeatures.includes('swagger') ? [path.join(srcDir, 'utils')] : []),
      ...(extraFeatures.includes('testing') ? [path.join(projectDir, 'tests')] : []),
    ];

    await Promise.all([
      ...dirsToCreate.map(d => fs.ensureDir(d)),
      fs.copy(getTemplatePath('js-express/base/server.js'), path.join(srcDir, 'server.js')),
    ]);
    console.log(chalk.gray(`     Scaffolding done. ${step3()}`));

    // ── Step 4: package.json (build once) ─────────────────────────────────────
    const pkgTpl = await fs.readFile(getTemplatePath('js-express/partials/package.json.ejs'), 'utf-8');
    const packageJsonContent = JSON.parse(ejs.render(pkgTpl, { projectName }, { escape: s => s }));

    if (orm === 'mongoose') packageJsonContent.dependencies.mongoose = '^7.6.3';
    if (orm === 'prisma') {
      packageJsonContent.dependencies['@prisma/client'] = '^5.6.0';
      packageJsonContent.devDependencies.prisma = '^5.6.0';
    }
    if (addAuth) {
      packageJsonContent.dependencies.jsonwebtoken = '^9.0.2';
      packageJsonContent.dependencies.bcryptjs = '^2.4.3';
    }
    if (addSeeder) {
      packageJsonContent.devDependencies['@faker-js/faker'] = '^8.3.1';
      packageJsonContent.scripts.seed = 'node scripts/seeder.js';
      packageJsonContent.scripts.destroy = 'node scripts/seeder.js -d';
    }
    if (extraFeatures.includes('testing')) {
      packageJsonContent.devDependencies.vitest = '^1.1.0';
      packageJsonContent.devDependencies.supertest = '^6.3.3';
      packageJsonContent.scripts.test = 'vitest run';
    }
    if (extraFeatures.includes('swagger')) {
      packageJsonContent.dependencies['swagger-ui-express'] = '^5.0.0';
      packageJsonContent.dependencies['swagger-jsdoc'] = '^6.2.8';
    }

    await fs.writeJson(path.join(projectDir, 'package.json'), packageJsonContent, { spaces: 2 });

    // ── Step 5: All file generation tasks in PARALLEL batches ─────────────────
    const step5 = timer();
    console.log(chalk.blue('  -> [5] Generating all project files in parallel...'));

    const renderTasks = [];

    // DB connection file (templates treat dbType as the ORM selector)
    renderTasks.push({
      templatePath: getTemplatePath('js-express/partials/db.js.ejs'),
      outPath: path.join(srcDir, 'db.js'),
      data: { dbType: orm, projectName },
    });

    // Models
    if (orm === 'mongoose') {
      for (const [modelName, modelData] of modelsToGenerate.entries()) {
        renderTasks.push({
          templatePath: getTemplatePath('js-express/partials/model.js.ejs'),
          outPath: path.join(srcDir, 'models', `${modelName}.model.js`),
          data: { modelName, fields: modelData.fields || [] },
        });
      }
    } else if (orm === 'prisma') {
      renderTasks.push({
        templatePath: getTemplatePath('js-express/partials/prisma.schema.ejs'),
        outPath: path.join(projectDir, 'prisma', 'schema.prisma'),
        data: { models: Array.from(modelsToGenerate.values()), dbProvider },
      });
    }

    // Controllers + Services
    for (const [modelName] of modelsToGenerate.entries()) {
      if (modelName === 'Auth') continue;
      renderTasks.push(
        { templatePath: getTemplatePath('js-express/partials/controller.js.ejs'), outPath: path.join(srcDir, 'controllers', `${modelName}.controller.js`), data: { modelName, dbType: orm } },
        { templatePath: getTemplatePath('js-express/partials/service.js.ejs'),    outPath: path.join(srcDir, 'services',    `${modelName}.service.js`),    data: { modelName, dbType: orm } }
      );
    }

    // Routes
    const nonAuthEndpoints = endpoints.filter((ep) => safePascalName(ep.controllerName) !== 'Auth');
    renderTasks.push({
      templatePath: getTemplatePath('js-express/partials/routes.js.ejs'),
      outPath: path.join(srcDir, 'routes', 'index.js'),
      data: { endpoints: nonAuthEndpoints, addAuth, dbType },
    });

    // Auth
    if (addAuth) {
      renderTasks.push(
        { templatePath: getTemplatePath('js-express/partials/auth.controller.js.ejs'), outPath: path.join(srcDir, 'controllers', 'Auth.controller.js'), data: { dbType, projectName } },
        { templatePath: getTemplatePath('js-express/partials/auth.middleware.js.ejs'), outPath: path.join(srcDir, 'middleware', 'auth.js'), data: { projectName } },
        { templatePath: getTemplatePath('js-express/partials/auth.routes.js.ejs'),     outPath: path.join(srcDir, 'routes', 'auth.js'), data: { projectName } }
      );
    }

    // Seeder
    if (addSeeder) {
      renderTasks.push({
        templatePath: getTemplatePath('js-express/partials/seeder.js.ejs'),
        outPath: path.join(projectDir, 'scripts', 'seeder.js'),
        data: { projectName, dbType, models: Array.from(modelsToGenerate.values()) },
      });
    }

    // Docker
    if (extraFeatures.includes('docker')) {
      renderTasks.push(
        { templatePath: getTemplatePath('js-express/partials/Dockerfile.ejs'),          outPath: path.join(projectDir, 'Dockerfile'),         data: { port } },
        { templatePath: getTemplatePath('js-express/partials/docker-compose.yml.ejs'),  outPath: path.join(projectDir, 'docker-compose.yml'), data: { projectName, dbType, port } }
      );
    }

    // Swagger
    if (extraFeatures.includes('swagger')) {
      renderTasks.push({
        templatePath: getTemplatePath('js-express/partials/swagger.js.ejs'),
        outPath: path.join(srcDir, 'utils', 'swagger.js'),
        data: { projectName, port, addAuth },
      });
    }

    // Testing
    if (extraFeatures.includes('testing')) {
      renderTasks.push({
        templatePath: getTemplatePath('js-express/partials/test.js.ejs'),
        outPath: path.join(projectDir, 'tests', 'api.test.js'),
        data: { addAuth, endpoints },
      });
    }

    await renderAndWriteAll(renderTasks, 12);
    console.log(chalk.gray(`     All files generated. ${step5()}`));

    // ── Step 6: Patch server.js ────────────────────────────────────────────────
    let serverContent = await fs.readFile(path.join(srcDir, 'server.js'), 'utf-8');

    const dbImport =
      orm === 'mongoose' ? "\nimport { connectDB } from './db.js';\nconnectDB();\n"
      : orm === 'prisma' ? "\nimport { prisma } from './db.js';\n"
      : '';

    const swaggerInject = extraFeatures.includes('swagger')
      ? "\nimport { setupSwagger } from './utils/swagger.js';\nsetupSwagger(app);\n"
      : '';

    const authInject = addAuth
      ? "import authRoutes from './routes/auth.js';\napp.use('/api/auth', authRoutes);\n\n"
      : '';

    serverContent = serverContent
      .replace('dotenv.config();', `dotenv.config();${dbImport}`)
      .replace('// INJECT:ROUTES', `${authInject}import apiRoutes from './routes/index.js';\napp.use('/api', apiRoutes);`)
      .replace(/(const server = app\.listen\()/, `${swaggerInject}\n$1`);

    await fs.writeFile(path.join(srcDir, 'server.js'), serverContent);

    // ── Step 7: Install deps (with retry) ─────────────────────────────────────
    console.log(chalk.magenta('  -> [7] Installing dependencies...'));
    const step7 = timer();

    try {
      await withRetry(() => execa('npm', ['install'], { cwd: projectDir }), {
        attempts: 2, baseDelay: 1000, label: 'npm install',
      });
      console.log(chalk.gray(`     npm install done. ${step7()}`));
    } catch (err) {
      console.log(chalk.yellow(`     ⚠ npm install failed (${err.message.split('\n')[0]}) — retried by autopilot / manual.`));
    }

    if (orm === 'prisma') {
      try {
        await withRetry(() => execa('npx', ['prisma', 'generate'], { cwd: projectDir }), {
          attempts: 2, baseDelay: 500, label: 'prisma generate',
        });
      } catch (err) {
        console.log(chalk.yellow(`     ⚠ prisma generate failed (${err.message.split('\n')[0]}) — retried at runtime.`));
      }
    }

    // ── Step 8: .env.example ───────────────────────────────────────────────────
    let envContent = `PORT=${port}\n`;
    if (orm === 'mongoose') envContent += `MONGO_URI=mongodb://127.0.0.1:27017/${projectName}\n`;
    if (orm === 'prisma') envContent += dbProvider === 'sqlite'
      ? `DATABASE_URL="file:./dev.db"\n`
      : `DATABASE_URL="postgresql://user:password@localhost:5432/${projectName}?schema=public"\n`;
    if (addAuth) envContent += 'JWT_SECRET=your_super_secret_jwt_key_12345\nJWT_EXPIRES_IN=5h\n';

    await fs.writeFile(path.join(projectDir, '.env.example'), envContent);

    console.log(chalk.green(`  -> ✓ JavaScript Express backend generation complete. Total: ${chalk.bold(totalTimer())}`));
  } catch (error) {
    throw error;
  }
}
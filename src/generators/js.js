import chalk from 'chalk';
import { execa } from 'execa';
import fs from 'fs-extra';
import path from 'node:path';
import ejs from 'ejs';
import { analyzeFrontend } from '../analyzer.js';
import { renderAndWrite, getTemplatePath } from './template.js';

function stripQuery(p) {
  return String(p || '').split('?')[0];
}

function safePascalName(name) {
  const cleaned = String(name || 'Default')
    .split('?')[0]
    .replace(/[^a-zA-Z0-9]/g, '');
  if (!cleaned) return 'Default';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function sanitizeEndpoints(endpoints) {
  if (!Array.isArray(endpoints)) return [];

  return endpoints.map((ep) => {
    const rawPath = stripQuery(ep.path || ep.route || '/');
    const parts = rawPath
      .split('/')
      .filter(Boolean)
      .filter((p) => p !== 'api' && !/^v\d+$/i.test(p));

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

      if (method === 'GET') {
        functionName = hasId ? `get${pascalSingular}ById` : `getAll${pascalPlural}`;
      } else if (method === 'POST') {
        functionName = `create${pascalSingular}`;
      } else if (method === 'PUT' || method === 'PATCH') {
        functionName = `update${pascalSingular}ById`;
      } else if (method === 'DELETE') {
        functionName = `delete${pascalSingular}ById`;
      } else {
        functionName = `${method.toLowerCase()}${pascalPlural}`;
      }
    }

    return { ...ep, path: rawPath, route: rawPath, controllerName, functionName };
  });
}

export async function generateJsProject(options) {
  const {
    projectDir,
    projectName,
    frontendSrcDir,
    dbType,
    addAuth,
    addSeeder,
    extraFeatures = [],
  } = options;

  const port = 8000;

  try {
    // --- Step 1: Analyze Frontend ---
    console.log(chalk.blue('  -> Analyzing frontend for API endpoints...'));
    let endpoints = await analyzeFrontend(frontendSrcDir);

    if (Array.isArray(endpoints) && endpoints.length > 0) {
      console.log(chalk.green(`  -> Found ${endpoints.length} endpoints.`));
      endpoints = sanitizeEndpoints(endpoints);
    } else {
      endpoints = [];
      console.log(chalk.yellow('  -> No API endpoints found. A basic project will be created.'));
    }

    // --- Step 2: Identify Models ---
    const modelsToGenerate = new Map();
    endpoints.forEach((ep) => {
      if (!ep) return;
      const ctrl = safePascalName(ep.controllerName);
      if (ctrl === 'Default' || ctrl === 'Auth') return;
      if (!modelsToGenerate.has(ctrl)) {
        let fields = [];
        if (ep.schemaFields) {
          fields = Object.entries(ep.schemaFields).map(([key, type]) => ({
            name: key,
            type,
            isUnique: key === 'email',
          }));
        }
        modelsToGenerate.set(ctrl, { name: ctrl, fields });
      }
    });

    if (addAuth && !modelsToGenerate.has('User')) {
      modelsToGenerate.set('User', {
        name: 'User',
        fields: [
          { name: 'name', type: 'String' },
          { name: 'email', type: 'String', isUnique: true },
          { name: 'password', type: 'String' },
        ],
      });
    }

    // --- Step 3: Base Scaffolding ---
    console.log(chalk.blue('  -> Scaffolding JavaScript (ESM) Express project...'));
    const srcDir = path.join(projectDir, 'src');
    await fs.ensureDir(srcDir);
    await fs.copy(getTemplatePath('js-express/base/server.js'), path.join(srcDir, 'server.js'));

    // --- Step 4: package.json ---
    const pkgTpl = await fs.readFile(getTemplatePath('js-express/partials/package.json.ejs'), 'utf-8');
    const packageJsonContent = JSON.parse(ejs.render(pkgTpl, { projectName }));

    if (dbType === 'mongoose') packageJsonContent.dependencies.mongoose = '^7.6.3';
    if (dbType === 'prisma') {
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

    // --- Step 5: Database connection file ---
    await renderAndWrite(
      getTemplatePath('js-express/partials/db.js.ejs'),
      path.join(srcDir, 'db.js'),
      { dbType, projectName }
    );

    // --- Step 6: Models + Controllers + Services ---
    if (modelsToGenerate.size > 0) {
      const controllersDir = path.join(srcDir, 'controllers');
      const servicesDir = path.join(srcDir, 'services');
      const modelsDir = path.join(srcDir, 'models');

      await fs.ensureDir(controllersDir);
      await fs.ensureDir(servicesDir);

      if (dbType === 'mongoose') {
        console.log(chalk.blue('  -> Generating Mongoose models...'));
        await fs.ensureDir(modelsDir);
        for (const [modelName, modelData] of modelsToGenerate.entries()) {
          await renderAndWrite(
            getTemplatePath('js-express/partials/model.js.ejs'),
            path.join(modelsDir, `${modelName}.model.js`),
            { modelName, fields: modelData.fields || [] }
          );
        }
      } else if (dbType === 'prisma') {
        console.log(chalk.blue('  -> Generating Prisma schema...'));
        await fs.ensureDir(path.join(projectDir, 'prisma'));
        await renderAndWrite(
          getTemplatePath('js-express/partials/prisma.schema.ejs'),
          path.join(projectDir, 'prisma', 'schema.prisma'),
          { models: Array.from(modelsToGenerate.values()) }
        );
      }

      console.log(chalk.blue('  -> Generating Controllers & Services...'));
      for (const [modelName] of modelsToGenerate.entries()) {
        if (modelName === 'Auth') continue;
        await renderAndWrite(
          getTemplatePath('js-express/partials/controller.js.ejs'),
          path.join(controllersDir, `${modelName}.controller.js`),
          { modelName, dbType }
        );
        await renderAndWrite(
          getTemplatePath('js-express/partials/service.js.ejs'),
          path.join(servicesDir, `${modelName}.service.js`),
          { modelName, dbType }
        );
      }
    }

    // --- Step 7: Routes ---
    const nonAuthEndpoints = endpoints.filter((ep) => safePascalName(ep.controllerName) !== 'Auth');
    await fs.ensureDir(path.join(srcDir, 'routes'));

    await renderAndWrite(
      getTemplatePath('js-express/partials/routes.js.ejs'),
      path.join(srcDir, 'routes', 'index.js'),
      { endpoints: nonAuthEndpoints, addAuth, dbType }
    );

    // --- Step 8: Auth ---
    if (addAuth) {
      console.log(chalk.blue('  -> Generating authentication boilerplate...'));
      await fs.ensureDir(path.join(srcDir, 'controllers'));
      await fs.ensureDir(path.join(srcDir, 'middleware'));
      await fs.ensureDir(path.join(srcDir, 'routes'));

      await renderAndWrite(
        getTemplatePath('js-express/partials/auth.controller.js.ejs'),
        path.join(srcDir, 'controllers', 'Auth.controller.js'),
        { dbType, projectName }
      );
      await renderAndWrite(
        getTemplatePath('js-express/partials/auth.middleware.js.ejs'),
        path.join(srcDir, 'middleware', 'auth.js'),
        { projectName }
      );
      await renderAndWrite(
        getTemplatePath('js-express/partials/auth.routes.js.ejs'),
        path.join(srcDir, 'routes', 'auth.js'),
        { projectName }
      );
    }

    // --- Step 9: Seeder ---
    if (addSeeder) {
      console.log(chalk.blue('  -> Generating database seeder script...'));
      await fs.ensureDir(path.join(projectDir, 'scripts'));
      await renderAndWrite(
        getTemplatePath('js-express/partials/seeder.js.ejs'),
        path.join(projectDir, 'scripts', 'seeder.js'),
        { projectName, dbType, models: Array.from(modelsToGenerate.values()) }
      );
    }

    // --- Step 10: Docker ---
    if (extraFeatures.includes('docker')) {
      console.log(chalk.blue('  -> Generating Docker files...'));
      await renderAndWrite(
        getTemplatePath('js-express/partials/Dockerfile.ejs'),
        path.join(projectDir, 'Dockerfile'),
        { port }
      );
      await renderAndWrite(
        getTemplatePath('js-express/partials/docker-compose.yml.ejs'),
        path.join(projectDir, 'docker-compose.yml'),
        { projectName, dbType, port }
      );
    }

    // --- Step 11: Swagger ---
    if (extraFeatures.includes('swagger')) {
      console.log(chalk.blue('  -> Generating API documentation setup...'));
      await fs.ensureDir(path.join(srcDir, 'utils'));
      await renderAndWrite(
        getTemplatePath('js-express/partials/swagger.js.ejs'),
        path.join(srcDir, 'utils', 'swagger.js'),
        { projectName, port, addAuth }
      );
    }

    // --- Step 12: Testing ---
    if (extraFeatures.includes('testing')) {
      console.log(chalk.blue('  -> Generating test boilerplate...'));
      await fs.ensureDir(path.join(projectDir, 'tests'));
      await renderAndWrite(
        getTemplatePath('js-express/partials/test.js.ejs'),
        path.join(projectDir, 'tests', 'api.test.js'),
        { addAuth, endpoints }
      );
    }

    // --- Step 13: Inject into server.js ---
    let serverContent = await fs.readFile(path.join(srcDir, 'server.js'), 'utf-8');

    let dbImport = '';
    if (dbType === 'mongoose') {
      dbImport = "\nimport { connectDB } from './db.js';\nconnectDB();\n";
    } else if (dbType === 'prisma') {
      dbImport = "\nimport { prisma } from './db.js';\n";
    }

    let swaggerInject = '';
    if (extraFeatures.includes('swagger')) {
      swaggerInject = "\nimport { setupSwagger } from './utils/swagger.js';\nsetupSwagger(app);\n";
    }

    let authInject = '';
    if (addAuth) {
      authInject = "import authRoutes from './routes/auth.js';\napp.use('/api/auth', authRoutes);\n\n";
    }

    serverContent = serverContent
      .replace('dotenv.config();', `dotenv.config();${dbImport}`)
      .replace(
        '// INJECT:ROUTES',
        `${authInject}import apiRoutes from './routes/index.js';\napp.use('/api', apiRoutes);`
      );

    serverContent = serverContent.replace(/(const server = app\.listen\()/, `${swaggerInject}\n$1`);

    await fs.writeFile(path.join(srcDir, 'server.js'), serverContent);

    // --- Step 14: Install deps ---
    console.log(chalk.magenta('  -> Installing dependencies... This may take a moment.'));
    await execa('npm', ['install'], { cwd: projectDir });

    if (dbType === 'prisma') {
      console.log(chalk.blue('  -> Running `prisma generate`...'));
      await execa('npx', ['prisma', 'generate'], { cwd: projectDir });
    }

    // --- Step 15: .env.example ---
    let envContent = `PORT=${port}\n`;
    if (dbType === 'mongoose') envContent += `MONGO_URI=mongodb://127.0.0.1:27017/${projectName}\n`;
    if (dbType === 'prisma') envContent += `DATABASE_URL="postgresql://user:password@localhost:5432/${projectName}?schema=public"\n`;
    if (addAuth) envContent += 'JWT_SECRET=your_super_secret_jwt_key_12345\nJWT_EXPIRES_IN=5h\n';

    await fs.writeFile(path.join(projectDir, '.env.example'), envContent);

    console.log(chalk.green('  -> JavaScript Express backend generation complete.'));
  } catch (error) {
    throw error;
  }
}
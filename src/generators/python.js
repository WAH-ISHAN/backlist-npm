import chalk from 'chalk';
import { execa } from 'execa';
import fs from 'fs-extra';
import path from 'node:path';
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

// ─── Main Generator ───────────────────────────────────────────────────────────

export async function generatePythonProject(options) {
  const { projectDir, projectName, frontendSrcDir } = options;
  const totalTimer = timer();

  try {
    // ── Step 1: Analyze + preload templates in parallel ────────────────────────
    const step1 = timer();
    console.log(chalk.blue('  -> [1] Analyzing frontend & preloading templates in parallel...'));

    const [endpoints] = await Promise.all([
      analyzeFrontend(frontendSrcDir),
      preloadTemplates([
        'python-fastapi/main.py.ejs',
        'python-fastapi/requirements.txt.ejs',
        'python-fastapi/app/core/config.py.ejs',
        'python-fastapi/app/core/security.py.ejs',
        'python-fastapi/app/db.py.ejs',
        'python-fastapi/app/models/user.py.ejs',
        'python-fastapi/app/schemas/user.py.ejs',
        'python-fastapi/app/routers/auth.py.ejs',
        'python-fastapi/app/routers/model_routes.py.ejs',
        'python-fastapi/Dockerfile.ejs',
        'python-fastapi/docker-compose.yml.ejs',
      ]).catch(() => {}),
    ]);

    const modelsToGenerate = new Map();
    endpoints.forEach(ep => {
      if (ep.schemaFields && ep.controllerName !== 'Default' && !modelsToGenerate.has(ep.controllerName)) {
        modelsToGenerate.set(ep.controllerName, {
          name: ep.controllerName,
          fields: Object.entries(ep.schemaFields).map(([key, type]) => ({ name: key, type })),
        });
      }
    });

    if (!modelsToGenerate.has('User')) {
      modelsToGenerate.set('User', { name: 'User', fields: [{ name: 'name', type: 'String' }, { name: 'email', type: 'String' }] });
    }

    console.log(chalk.green(`  -> Found ${endpoints.length} endpoints, ${modelsToGenerate.size} model(s). ${chalk.gray(step1())}`));

    // ── Step 2: Create all directories in parallel ─────────────────────────────
    const step2 = timer();
    console.log(chalk.blue('  -> [2] Creating project directories in parallel...'));

    const appDir     = path.join(projectDir, 'app');
    const coreDir    = path.join(appDir, 'core');
    const modelsDir  = path.join(appDir, 'models');
    const schemasDir = path.join(appDir, 'schemas');
    const routesDir  = path.join(appDir, 'routers');

    await Promise.all([
      fs.ensureDir(appDir),
      fs.ensureDir(coreDir),
      fs.ensureDir(path.join(appDir, 'db')),
      fs.ensureDir(modelsDir),
      fs.ensureDir(schemasDir),
      fs.ensureDir(routesDir),
    ]);

    console.log(chalk.gray(`     Dirs created. ${step2()}`));

    // ── Step 3: Generate ALL Python files in parallel ─────────────────────────
    const step3 = timer();
    console.log(chalk.blue('  -> [3] Generating all Python source files in parallel...'));

    const controllers = Array.from(modelsToGenerate.keys());

    const renderTasks = [
      // Top-level files
      { templatePath: getTemplatePath('python-fastapi/main.py.ejs'),                   outPath: path.join(appDir, 'main.py'),           data: { projectName, controllers } },
      { templatePath: getTemplatePath('python-fastapi/requirements.txt.ejs'),           outPath: path.join(projectDir, 'requirements.txt'), data: {} },
      // Core
      { templatePath: getTemplatePath('python-fastapi/app/core/config.py.ejs'),         outPath: path.join(coreDir, 'config.py'),         data: { projectName } },
      { templatePath: getTemplatePath('python-fastapi/app/core/security.py.ejs'),       outPath: path.join(coreDir, 'security.py'),       data: {} },
      // DB
      { templatePath: getTemplatePath('python-fastapi/app/db.py.ejs'),                  outPath: path.join(appDir, 'db.py'),              data: {} },
      // User model + schema + auth router (always present)
      { templatePath: getTemplatePath('python-fastapi/app/models/user.py.ejs'),         outPath: path.join(modelsDir, 'user.py'),         data: {} },
      { templatePath: getTemplatePath('python-fastapi/app/schemas/user.py.ejs'),        outPath: path.join(schemasDir, 'user.py'),        data: {} },
      { templatePath: getTemplatePath('python-fastapi/app/routers/auth.py.ejs'),        outPath: path.join(routesDir, 'auth.py'),         data: {} },
      // Docker
      { templatePath: getTemplatePath('python-fastapi/Dockerfile.ejs'),                  outPath: path.join(projectDir, 'Dockerfile'),     data: {} },
      { templatePath: getTemplatePath('python-fastapi/docker-compose.yml.ejs'),          outPath: path.join(projectDir, 'docker-compose.yml'), data: { projectName } },
      // Non-user model routes
      ...Array.from(modelsToGenerate.entries())
        .filter(([modelName]) => modelName.toLowerCase() !== 'user')
        .map(([modelName, modelData]) => ({
          templatePath: getTemplatePath('python-fastapi/app/routers/model_routes.py.ejs'),
          outPath: path.join(routesDir, `${modelName.toLowerCase()}_routes.py`),
          data: { modelName, schema: modelData },
        })),
    ];

    await renderAndWriteAll(renderTasks, 12);

    // .env files (no template needed, write directly)
    const envContent = `DATABASE_URL="postgresql://postgres:password@db:5432/${projectName}"\nJWT_SECRET="a_very_secret_key_change_this"`;
    await Promise.all([
      fs.writeFile(path.join(projectDir, '.env'), envContent),
      fs.writeFile(path.join(projectDir, '.env.example'), envContent),
    ]);

    console.log(chalk.gray(`     All Python files generated. ${step3()}`));

    // ── Step 4: Create venv + install deps ────────────────────────────────────
    const step4 = timer();
    console.log(chalk.magenta('  -> [4] Setting up virtual environment...'));

    await withRetry(
      () => execa('python', ['-m', 'venv', 'venv'], { cwd: projectDir }),
      { attempts: 2, baseDelay: 500, label: 'python -m venv' }
    );

    const pipPath = process.platform === 'win32'
      ? path.join('venv', 'Scripts', 'pip')
      : path.join('venv', 'bin', 'pip');

    console.log(chalk.magenta('  -> [4] Installing Python dependencies...'));
    await withRetry(
      () => execa(path.join(projectDir, pipPath), ['install', '-r', 'requirements.txt'], { cwd: projectDir }),
      { attempts: 2, baseDelay: 1000, label: 'pip install' }
    );

    console.log(chalk.gray(`     venv + pip install done. ${step4()}`));
    console.log(chalk.green(`  -> ✓ Python (FastAPI) backend generation complete. Total: ${chalk.bold(totalTimer())}`));

    console.log(chalk.yellow('\nTo run your Python backend with Docker:'));
    console.log(chalk.cyan('  1. Make sure Docker Desktop is running.'));
    console.log(chalk.cyan('  2. Run: `docker-compose up --build`'));
    console.log(chalk.cyan('  3. API: http://localhost:8000  |  Docs: http://localhost:8000/docs'));

  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`'${error.command}' not found. Ensure Python and venv are installed and in your PATH.`);
    }
    throw error;
  }
}
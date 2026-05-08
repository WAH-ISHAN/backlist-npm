import chalk from 'chalk';
import { execa } from 'execa';
import fs from 'fs-extra';
import path from 'node:path';
import { analyzeFrontend } from '../analyzer.js';
import { renderAndWrite, renderAndWriteAll, getTemplatePath, preloadTemplates } from './template.js';

// ─── Retry with exponential backoff ───────────────────────────────────────────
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

function timer() {
  const s = Date.now();
  return () => `${((Date.now() - s) / 1000).toFixed(2)}s`;
}

export async function generateDotnetProject(options) {
  const { projectDir, projectName, frontendSrcDir } = options;
  const totalTimer = timer();

  try {
    // ── Step 1: Analyze + preload templates in parallel ────────────────────────
    const step1 = timer();
    console.log(chalk.blue('  -> [1] Analyzing frontend & preloading templates in parallel...'));

    const [endpoints] = await Promise.all([
      analyzeFrontend(frontendSrcDir),
      preloadTemplates([
        'dotnet/partials/Model.cs.ejs',
        'dotnet/partials/DbContext.cs.ejs',
        'dotnet/partials/Controller.cs.ejs',
        'dotnet/partials/Dockerfile.ejs',
        'dotnet/partials/docker-compose.yml.ejs',
        'dotnet/partials/README.md.ejs',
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

    if (modelsToGenerate.size > 0) {
      console.log(chalk.green(`  -> Identified ${modelsToGenerate.size} models. ${chalk.gray(step1())}`));
    } else {
      console.log(chalk.yellow(`  -> No models found. Basic API project will be created. ${chalk.gray(step1())}`));
    }

    // ── Step 2: Scaffold .NET project ─────────────────────────────────────────
    console.log(chalk.blue('  -> [2] Scaffolding .NET Core Web API project...'));
    const step2 = timer();
    await withRetry(
      () => execa('dotnet', ['new', 'webapi', '-n', projectName, '-o', projectDir, '--no-https']),
      { attempts: 2, baseDelay: 500, label: 'dotnet new' }
    );
    console.log(chalk.gray(`     Scaffold done. ${step2()}`));

    // ── Step 3: Add NuGet packages + ensure dirs in parallel ──────────────────
    if (modelsToGenerate.size > 0) {
      const step3 = timer();
      console.log(chalk.blue('  -> [3] Adding NuGet packages & preparing dirs in parallel...'));

      const modelsDir = path.join(projectDir, 'Models');
      const dataDir = path.join(projectDir, 'Data');
      const packages = [
        'Microsoft.EntityFrameworkCore.Design',
        'Microsoft.EntityFrameworkCore.InMemory',
      ];

      // Add packages in parallel + ensure dirs simultaneously
      await Promise.all([
        ...packages.map(pkg =>
          withRetry(
            () => execa('dotnet', ['add', 'package', pkg], { cwd: projectDir }),
            { attempts: 3, baseDelay: 400, label: `add ${pkg}` }
          )
        ),
        fs.ensureDir(modelsDir),
        fs.ensureDir(dataDir),
      ]);
      console.log(chalk.gray(`     NuGet + dirs done. ${step3()}`));

      // ── Step 4: Generate models + DbContext in parallel ──────────────────────
      const step4 = timer();
      console.log(chalk.blue(`  -> [4] Generating ${modelsToGenerate.size} EF Core model(s) + DbContext in parallel...`));

      const modelTasks = Array.from(modelsToGenerate.entries()).map(([modelName, modelData]) => ({
        templatePath: getTemplatePath('dotnet/partials/Model.cs.ejs'),
        outPath: path.join(modelsDir, `${modelName}.cs`),
        data: { projectName, modelName, model: modelData },
      }));

      await Promise.all([
        renderAndWriteAll(modelTasks),
        renderAndWrite(
          getTemplatePath('dotnet/partials/DbContext.cs.ejs'),
          path.join(dataDir, 'ApplicationDbContext.cs'),
          { projectName, modelsToGenerate: Array.from(modelsToGenerate.values()) }
        ),
      ]);
      console.log(chalk.gray(`     Models + DbContext done. ${step4()}`));
    }

    // ── Step 5: Patch Program.cs ───────────────────────────────────────────────
    console.log(chalk.blue('  -> [5] Configuring Program.cs...'));
    const programCsPath = path.join(projectDir, 'Program.cs');
    let programCsContent = await fs.readFile(programCsPath, 'utf-8');

    programCsContent =
      `using Microsoft.EntityFrameworkCore;\nusing ${projectName}.Data;\n` + programCsContent;

    if (modelsToGenerate.size > 0) {
      programCsContent = programCsContent.replace(
        'builder.Services.AddControllers();',
        `builder.Services.AddControllers();\n\n// Configure the database context\nbuilder.Services.AddDbContext<ApplicationDbContext>(opt => opt.UseInMemoryDatabase("MyDb"));`
      );
    }

    const corsPolicy = `
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.WithOrigins("http://localhost:3000", "http://localhost:5173")
               .AllowAnyHeader()
               .AllowAnyMethod();
    });
});`;
    programCsContent = programCsContent.replace(
      'var app = builder.Build();',
      `${corsPolicy}\n\nvar app = builder.Build();\n\napp.UseCors();`
    );

    await fs.writeFile(programCsPath, programCsContent);

    // ── Step 6: Generate controllers + remove boilerplate + Docker + README in parallel ──
    const step6 = timer();
    console.log(chalk.blue('  -> [6] Generating controllers, Docker files & README in parallel...'));

    const controllersToGenerate = new Set(Array.from(modelsToGenerate.keys()));
    endpoints.forEach(ep => {
      if (ep.controllerName !== 'Default') controllersToGenerate.add(ep.controllerName);
    });

    const controllerTasks = Array.from(controllersToGenerate).map(controllerName => ({
      templatePath: getTemplatePath('dotnet/partials/Controller.cs.ejs'),
      outPath: path.join(projectDir, 'Controllers', `${controllerName}Controller.cs`),
      data: {
        projectName,
        controllerName,
        endpoints: endpoints.filter(ep => ep.controllerName === controllerName),
      },
    }));

    await Promise.all([
      // Remove default boilerplate files
      fs.remove(path.join(projectDir, 'Controllers', 'WeatherForecastController.cs')),
      fs.remove(path.join(projectDir, 'WeatherForecast.cs')),
      // Generate all controllers in parallel
      renderAndWriteAll(controllerTasks),
      // Docker + README in parallel
      renderAndWrite(getTemplatePath('dotnet/partials/Dockerfile.ejs'), path.join(projectDir, 'Dockerfile'), { projectName }),
      renderAndWrite(getTemplatePath('dotnet/partials/docker-compose.yml.ejs'), path.join(projectDir, 'docker-compose.yml'), { projectName }),
      renderAndWrite(getTemplatePath('dotnet/partials/README.md.ejs'), path.join(projectDir, 'README.md'), { projectName }),
    ]);

    console.log(chalk.gray(`     Controllers + Docker + README done. ${step6()}`));
    console.log(chalk.green(`  -> ✓ C# backend generation complete. Total: ${chalk.bold(totalTimer())}`));

  } catch (error) {
    throw error;
  }
}
import chalk from "chalk";
import { execa } from "execa";
import fs from "fs-extra";
import path from "node:path";
import ejs from "ejs";

import { analyzeFrontend } from "../analyzer.js";
import {
  renderAndWrite,
  renderAndWriteAll,
  getTemplatePath,
  preloadTemplates,
} from "./template.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function stripQuery(p) {
  return String(p || "").split("?")[0];
}

function safePascalName(name) {
  const cleaned = String(name || "Default")
    .split("?")[0]
    .replace(/[^a-zA-Z0-9]/g, "");
  if (!cleaned) return "Default";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function sanitizeEndpoints(endpoints) {
  if (!Array.isArray(endpoints)) return [];

  return endpoints.map((ep) => {
    const rawPath = stripQuery(ep.path || ep.route || "/");
    const parts = rawPath
      .split("/")
      .filter(Boolean)
      .filter((p) => p !== "api" && !/^v\d+$/i.test(p));

    const resource = parts[0] || "Default";
    const controllerName = safePascalName(resource);
    let functionName = "";

    if (controllerName.toLowerCase() === "auth") {
      if (rawPath.includes("login")) functionName = "loginUser";
      else if (rawPath.includes("register")) functionName = "registerUser";
      else functionName = "authAction";
    } else {
      const singularName = resource.endsWith("s") ? resource.slice(0, -1) : resource;
      const pluralName = resource.endsWith("s") ? resource : `${resource}s`;
      const pascalSingular = safePascalName(singularName);
      const pascalPlural = safePascalName(pluralName);
      const method = String(ep.method || "GET").toUpperCase();
      const hasId =
        rawPath.includes(":") ||
        rawPath.includes("{") ||
        /\/\d+/.test(rawPath);

      if (method === "GET") {
        functionName = hasId ? `get${pascalSingular}ById` : `getAll${pascalPlural}`;
      } else if (method === "POST") {
        functionName = `create${pascalSingular}`;
      } else if (method === "PUT" || method === "PATCH") {
        functionName = `update${pascalSingular}ById`;
      } else if (method === "DELETE") {
        functionName = `delete${pascalSingular}ById`;
      } else {
        functionName = `${method.toLowerCase()}${pascalPlural}`;
      }
    }

    return { ...ep, path: rawPath, controllerName, functionName };
  });
}

// ─── Performance timer util ────────────────────────────────────────────────────
function timer() {
  const start = Date.now();
  return () => `${((Date.now() - start) / 1000).toFixed(2)}s`;
}

// ─── Retry with exponential backoff ───────────────────────────────────────────
async function withRetry(fn, { attempts = 3, baseDelay = 300, label = "task" } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        const delay = baseDelay * 2 ** i;
        console.log(chalk.yellow(`  [RETRY] ${label} failed (attempt ${i + 1}/${attempts}), retrying in ${delay}ms...`));
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  throw lastErr;
}

// ─── Main Generator ───────────────────────────────────────────────────────────

export async function generateNodeProject(options) {
  const {
    projectDir,
    projectName,
    frontendSrcDir,
    ormType,
    addAuth,
    addSeeder,
    extraFeatures = [],
  } = options;

  // ORM contract: the CLI sends dbType = DATABASE ('postgres') and
  // ormType = ORM ('prisma'/'mongoose'). Legacy direct calls may pass the ORM
  // as dbType. Resolve to a single ORM discriminator.
  const ORM = ormType || (['mongoose', 'prisma', 'sequelize', 'drizzle', 'typeorm'].includes(options.dbType) ? options.dbType : 'mongoose');
  const PRISMA_PROVIDER = {
    postgres: 'postgresql', mysql: 'mysql', sqlite: 'sqlite', mongodb: 'mongodb',
  }[options.dbType] || 'postgresql';
  const dbType = ORM; // templates receive the resolved ORM discriminator

  const port = 8000;
  const totalTimer = timer();

  try {
    // ── Step 1: Analyze + Preload templates in PARALLEL ────────────────────────
    const step1 = timer();
    console.log(chalk.blue("  -> [1/11] Analyzing frontend & preloading templates in parallel..."));

    const templatePrefetch = [
      "node-ts-express/partials/package.json.ejs",
      "node-ts-express/partials/routes.ts.ejs",
      ...(addAuth ? [
        "node-ts-express/partials/Auth.controller.ts.ejs",
        "node-ts-express/partials/Auth.routes.ts.ejs",
        "node-ts-express/partials/Auth.middleware.ts.ejs",
      ] : []),
      ...(addSeeder ? ["node-ts-express/partials/Seeder.ts.ejs"] : []),
      ...(extraFeatures.includes("swagger") ? ["node-ts-express/partials/ApiDocs.ts.ejs"] : []),
      ...(extraFeatures.includes("testing") ? ["node-ts-express/partials/App.test.ts.ejs"] : []),
      ...(extraFeatures.includes("docker") ? [
        "node-ts-express/partials/Dockerfile.ejs",
        "node-ts-express/partials/docker-compose.yml.ejs",
      ] : []),
    ];

    const [endpointsRaw] = await Promise.all([
      analyzeFrontend(frontendSrcDir),
      preloadTemplates(templatePrefetch).catch(() => {}), // non-fatal prefetch
    ]);

    let endpoints = Array.isArray(endpointsRaw) && endpointsRaw.length > 0
      ? sanitizeEndpoints(endpointsRaw)
      : [];

    if (endpoints.length > 0) {
      console.log(chalk.green(`  -> Found ${endpoints.length} endpoints. ${chalk.gray(step1())}`));
    } else {
      console.log(chalk.yellow(`  -> No API endpoints found. Basic project will be created. ${chalk.gray(step1())}`));
    }

    // ── Step 2: Build model map ────────────────────────────────────────────────
    const modelsToGenerate = new Map();
    endpoints.forEach((ep) => {
      if (!ep) return;
      const ctrl = safePascalName(ep.controllerName);
      if (ctrl === "Default" || ctrl === "Auth") return;
      if (!modelsToGenerate.has(ctrl)) {
        const fields = ep.schemaFields
          ? Object.entries(ep.schemaFields).map(([key, type]) => ({
              name: key, type, isUnique: key === "email",
            }))
          : [];
        modelsToGenerate.set(ctrl, { name: ctrl, fields });
      }
    });

    if (addAuth && !modelsToGenerate.has("User")) {
      console.log(chalk.yellow('  -> Auth requires "User" model. Creating default.'));
      modelsToGenerate.set("User", {
        name: "User",
        fields: [
          { name: "name", type: "String" },
          { name: "email", type: "String", isUnique: true },
          { name: "password", type: "String" },
        ],
      });
    }

    // ── Step 3: Scaffold dirs + copy base files in PARALLEL ───────────────────
    const step3 = timer();
    console.log(chalk.blue("  -> [3/11] Scaffolding directory structure in parallel..."));

    const destSrcDir = path.join(projectDir, "src");

    const dirsToCreate = [
      destSrcDir,
      ...(modelsToGenerate.size > 0 ? [
        path.join(destSrcDir, "application", "ports", "controllers"),
        path.join(destSrcDir, "domain", "services"),
        path.join(destSrcDir, "infrastructure", "adapters"),
        path.join(destSrcDir, "domain", "models"),
        path.join(destSrcDir, "routes"),
        path.join(destSrcDir, "middleware"),
        path.join(destSrcDir, "controllers"),
      ] : []),
      ...(addSeeder ? [path.join(projectDir, "scripts")] : []),
      ...(extraFeatures.includes("swagger") ? [path.join(destSrcDir, "utils")] : []),
      ...(extraFeatures.includes("testing") ? [path.join(projectDir, "src", "__tests__")] : []),
      ...(extraFeatures.includes("docker") ? [] : []),
      ...(ORM === "prisma" ? [path.join(projectDir, "prisma")] : []),
    ];

    await Promise.all([
      ...dirsToCreate.map(d => fs.ensureDir(d)),
      fs.copy(getTemplatePath("node-ts-express/base/server.ts"), path.join(destSrcDir, "server.ts")),
      fs.copy(getTemplatePath("node-ts-express/base/tsconfig.json"), path.join(projectDir, "tsconfig.json")),
    ]);

    console.log(chalk.gray(`     Scaffolding done. ${step3()}`));

    // ── Step 4: package.json (build + write) ───────────────────────────────────
    const packageJsonContent = JSON.parse(
      await ejs.renderFile(getTemplatePath("node-ts-express/partials/package.json.ejs"), { projectName })
    );

    if (ORM === "mongoose") packageJsonContent.dependencies.mongoose = "^7.6.3";
    if (ORM === "prisma") {
      packageJsonContent.dependencies["@prisma/client"] = "^5.6.0";
      packageJsonContent.devDependencies.prisma = "^5.6.0";
      packageJsonContent.prisma = { seed: `ts-node ${addSeeder ? "scripts/seeder.ts" : "prisma/seed.ts"}` };
    }
    if (addAuth) {
      packageJsonContent.dependencies.jsonwebtoken = "^9.0.2";
      packageJsonContent.dependencies.bcryptjs = "^2.4.3";
      packageJsonContent.devDependencies["@types/jsonwebtoken"] = "^9.0.5";
      packageJsonContent.devDependencies["@types/bcryptjs"] = "^2.4.6";
    }
    if (addSeeder) {
      packageJsonContent.devDependencies["@faker-js/faker"] = "^8.3.1";
      if (!packageJsonContent.dependencies.chalk) packageJsonContent.dependencies.chalk = "^4.1.2";
      packageJsonContent.scripts.seed = "ts-node scripts/seeder.ts";
      packageJsonContent.scripts.destroy = "ts-node scripts/seeder.ts -d";
    }
    if (extraFeatures.includes("testing")) {
      Object.assign(packageJsonContent.devDependencies, {
        jest: "^29.7.0", supertest: "^6.3.3",
        "@types/jest": "^29.5.10", "@types/supertest": "^2.0.16",
        "ts-jest": "^29.1.1",
      });
      packageJsonContent.scripts.test = "jest --detectOpenHandles --forceExit";
    }
    if (extraFeatures.includes("swagger")) {
      packageJsonContent.dependencies["swagger-ui-express"] = "^5.0.0";
      packageJsonContent.dependencies["swagger-jsdoc"] = "^6.2.8";
      packageJsonContent.devDependencies["@types/swagger-ui-express"] = "^4.1.6";
      packageJsonContent.devDependencies["@types/swagger-jsdoc"] = "^6.0.4";
    }

    await fs.writeJson(path.join(projectDir, "package.json"), packageJsonContent, { spaces: 2 });

    // ── Step 5: Generate DB schema / models (parallel per model) ──────────────
    if (modelsToGenerate.size > 0) {
      const step5 = timer();
      console.log(chalk.blue(`  -> [5/11] Generating ${modelsToGenerate.size} model(s) in parallel...`));

      const portDir = path.join(destSrcDir, "application", "ports", "controllers");
      const serviceDir = path.join(destSrcDir, "domain", "services");
      const repoDir = path.join(destSrcDir, "infrastructure", "adapters");
      const modelDir = path.join(destSrcDir, "domain", "models");

      const hexTasks = [];

      if (ORM === "mongoose") {
        await fs.ensureDir(modelDir);
        for (const [modelName, modelData] of modelsToGenerate.entries()) {
          const schema = (modelData.fields || []).reduce((acc, f) => {
            acc[f.name] = f.type;
            return acc;
          }, {});
          hexTasks.push({
            templatePath: getTemplatePath("node-ts-express/partials/Model.ts.ejs"),
            outPath: path.join(modelDir, `${modelName}.model.ts`),
            data: { modelName, schema, projectName },
          });
        }
      } else if (ORM === "prisma") {
        const prismaOutPath = path.join(projectDir, "prisma", "schema.prisma");
        if (options.aiBlocks?.prismaSchema) {
          hexTasks.push({ _raw: true, outPath: prismaOutPath, content: options.aiBlocks.prismaSchema });
        } else {
          hexTasks.push({
            templatePath: getTemplatePath("node-ts-express/partials/PrismaSchema.prisma.ejs"),
            outPath: prismaOutPath,
            data: {
              modelsToGenerate: Array.from(modelsToGenerate.values()),
              dbProvider: PRISMA_PROVIDER,
              useIntId: PRISMA_PROVIDER === 'sqlite', // sqlite favours autoincrement ids
            },
          });
        }
      }

      for (const [modelName] of modelsToGenerate.entries()) {
        if (modelName === "Auth") continue;
        const blockData = {
          modelName, projectName, dbType,
          aiSecurityConfig: options.aiBlocks?.aiSecurityConfig,
          aiDbRelations: options.aiBlocks?.aiDbRelations,
          aiValidationLogic: options.aiBlocks?.aiValidationLogic,
        };
        hexTasks.push(
          { templatePath: getTemplatePath("node-ts-express/partials/HexController.ts.ejs"), outPath: path.join(portDir, `${modelName}.controller.ts`), data: blockData },
          { templatePath: getTemplatePath("node-ts-express/partials/HexService.ts.ejs"), outPath: path.join(serviceDir, `${modelName}.service.ts`), data: blockData },
          { templatePath: getTemplatePath("node-ts-express/partials/HexRepository.ts.ejs"), outPath: path.join(repoDir, `${modelName}.repository.ts`), data: blockData }
        );
      }

      // Execute all hex tasks in parallel batches
      const rawTasks = hexTasks.filter(t => t._raw);
      const renderTasks = hexTasks.filter(t => !t._raw);

      await Promise.all([
        renderAndWriteAll(renderTasks),
        ...rawTasks.map(t => fs.outputFile(t.outPath, t.content)),
      ]);

      console.log(chalk.gray(`     Models/Hex layers done. ${step5()}`));
    }

    // ── Step 6: Auth, Seeder, Swagger, Docker, Testing — ALL IN PARALLEL ───────
    const step6 = timer();
    const parallelExtras = [];

    if (addAuth) {
      console.log(chalk.blue("  -> [6a] Queuing auth boilerplate..."));
      parallelExtras.push(
        renderAndWrite(getTemplatePath("node-ts-express/partials/Auth.controller.ts.ejs"), path.join(destSrcDir, "controllers", "Auth.controller.ts"), { dbType, projectName }),
        renderAndWrite(getTemplatePath("node-ts-express/partials/Auth.routes.ts.ejs"), path.join(destSrcDir, "routes", "Auth.routes.ts"), { projectName }),
        renderAndWrite(getTemplatePath("node-ts-express/partials/Auth.middleware.ts.ejs"), path.join(destSrcDir, "middleware", "Auth.middleware.ts"), { projectName })
      );
    }

    if (addSeeder) {
      console.log(chalk.blue("  -> [6b] Queuing seeder..."));
      parallelExtras.push(
        renderAndWrite(getTemplatePath("node-ts-express/partials/Seeder.ts.ejs"), path.join(projectDir, "scripts", "seeder.ts"), { projectName, models: Array.from(modelsToGenerate.values()) })
      );
    }

    if (extraFeatures.includes("docker")) {
      console.log(chalk.blue("  -> [6c] Queuing Docker files..."));
      parallelExtras.push(
        renderAndWrite(getTemplatePath("node-ts-express/partials/Dockerfile.ejs"), path.join(projectDir, "Dockerfile"), { dbType: ORM, port }),
        renderAndWrite(getTemplatePath("node-ts-express/partials/docker-compose.yml.ejs"), path.join(projectDir, "docker-compose.yml"), { projectName, dbType: ORM, port, addAuth, extraFeatures })
      );
    }

    if (extraFeatures.includes("swagger")) {
      console.log(chalk.blue("  -> [6d] Queuing Swagger setup..."));
      parallelExtras.push(
        renderAndWrite(getTemplatePath("node-ts-express/partials/ApiDocs.ts.ejs"), path.join(destSrcDir, "utils", "swagger.ts"), { projectName, port, addAuth, paths: endpoints })
      );
    }

    if (extraFeatures.includes("testing")) {
      console.log(chalk.blue("  -> [6e] Queuing test boilerplate..."));
      const jestConfig = "/** @type {import('ts-jest').JestConfigWithTsJest} */\nmodule.exports = {\n  preset: 'ts-jest',\n  testEnvironment: 'node',\n  verbose: true,\n};";
      parallelExtras.push(
        fs.writeFile(path.join(projectDir, "jest.config.js"), jestConfig),
        renderAndWrite(getTemplatePath("node-ts-express/partials/App.test.ts.ejs"), path.join(projectDir, "src", "__tests__", "api.test.ts"), { addAuth, endpoints })
      );
    }

    // Non-auth routes (always needed)
    const nonAuthEndpoints = endpoints.filter((ep) => safePascalName(ep.controllerName) !== "Auth");
    parallelExtras.push(
      renderAndWrite(getTemplatePath("node-ts-express/partials/routes.ts.ejs"), path.join(destSrcDir, "routes.ts"), { endpoints: nonAuthEndpoints, addAuth, dbType })
    );

    await Promise.allSettled(parallelExtras);
    console.log(chalk.gray(`     Extras (auth/seeder/docker/swagger/tests/routes) done. ${step6()}`));

    // ── Step 7: Patch server.ts ────────────────────────────────────────────────
    let serverFileContent = await fs.readFile(path.join(destSrcDir, "server.ts"), "utf-8");

    let dbConnectionCode = "";
    if (ORM === "mongoose") {
      dbConnectionCode = `\nimport mongoose from 'mongoose';\nconst MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/${projectName}';\nmongoose.connect(MONGO_URI).then(() => console.log('MongoDB Connected...')).catch(err => console.error(err));\n`;
    } else if (ORM === "prisma") {
      dbConnectionCode = `\nimport { PrismaClient } from '@prisma/client';\nexport const prisma = new PrismaClient();\n`;
    }

    const swaggerInjector = extraFeatures.includes("swagger")
      ? "\nimport { setupSwagger } from './utils/swagger';\nsetupSwagger(app);\n"
      : "";

    const authRoutesInjector = addAuth
      ? "import authRoutes from './routes/Auth.routes';\napp.use('/api/auth', authRoutes);\n\n"
      : "";

    serverFileContent = serverFileContent
      .replace("dotenv.config();", `dotenv.config();${dbConnectionCode}`)
      .replace("// INJECT:ROUTES", `${authRoutesInjector}import apiRoutes from './routes';\napp.use('/api', apiRoutes);`)
      // Insert swagger setup BEFORE the `const server = app.listen(...)` statement
      // (injecting into the middle of it produced invalid `const server = import ...`).
      .replace("const server = app.listen(", `${swaggerInjector}\nconst server = app.listen(`);

    await fs.writeFile(path.join(destSrcDir, "server.ts"), serverFileContent);

    // ── Step 8: Install deps + prisma generate in sequence ────────────────────
    console.log(chalk.magenta("  -> [8/11] Installing dependencies..."));
    const step8 = timer();

    await withRetry(() => execa("npm", ["install"], { cwd: projectDir }), {
      attempts: 2, baseDelay: 1000, label: "npm install",
    });

    console.log(chalk.gray(`     npm install done. ${step8()}`));

    if (ORM === "prisma") {
      console.log(chalk.blue("  -> Running `prisma generate`..."));
      try {
        await withRetry(() => execa("npx", ["prisma", "generate"], { cwd: projectDir }), {
          attempts: 2, baseDelay: 500, label: "prisma generate",
        });
      } catch (err) {
        console.log(chalk.yellow(`  [WARN] prisma generate failed (${err.message?.slice(0, 80)}) — schema.prisma was still written; run \`npx prisma generate\` later.`));
      }
    }

    // ── Step 9: .env.example ───────────────────────────────────────────────────
    let envContent = `PORT=${port}\n`;
    if (ORM === "mongoose") envContent += `MONGO_URI=mongodb://127.0.0.1:27017/${projectName}\n`;
    if (ORM === "prisma") {
      const url = PRISMA_PROVIDER === 'mysql'
        ? `mysql://user:password@localhost:3306/${projectName}`
        : PRISMA_PROVIDER === 'sqlite'
          ? `file:./dev.db`
          : `postgresql://user:password@localhost:5432/${projectName}?schema=public`;
      envContent += `DATABASE_URL="${url}"\n`;
    }
    if (addAuth) envContent += "JWT_SECRET=your_super_secret_jwt_key_12345\nJWT_EXPIRES_IN=5h\n";

    await fs.writeFile(path.join(projectDir, ".env.example"), envContent);

    console.log(chalk.green(`  -> ✓ Node backend generation complete. Total: ${chalk.bold(totalTimer())}`));
  } catch (error) {
    throw error;
  }
}
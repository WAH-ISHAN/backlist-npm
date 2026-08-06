// ═══════════════════════════════════════════════════════════════════════════
//  backlist — Unified Configuration Loader
//
//  Config sources (later overrides earlier):
//    1. Built-in defaults
//    2. ~/.backlist.yml            (global, user-wide)
//    3. .backlist.yml              (project — searched from cwd up to repo root)
//    4. CLI flags / env vars       (highest priority)
//
//  Config file example: see .backlist.yml.example at the repo root, or run
//  `backlist config init` to generate one in the current project.
// ═══════════════════════════════════════════════════════════════════════════

import fs   from 'fs-extra';
import path from 'node:path';
import os   from 'node:os';
import YAML from 'yaml';

export const CONFIG_FILENAME = '.backlist.yml';

export const DEFAULT_CONFIG = {
  project: {
    backendDir: 'backend',   // generated backend folder name
    stack: 'auto',           // auto | node-ts-express | js-express | nestjs | …
    port: 8000,              // backend port
    database: 'sqlite',      // sqlite | postgres | mysql | mongodb
    orm: 'prisma',           // prisma | mongoose (used by js-express / node stacks)
    auth: true,
    seeder: true,
    features: ['docker', 'testing', 'swagger'],
  },
  autopilot: {
    install: true,           // auto-install backend dependencies
    runBackend: true,        // start the generated backend
    runFrontend: true,       // start the frontend dev server
    qa: false,               // false | true | URL — run QA after everything is up
    watch: false,            // stay alive and re-scan on changes (future)
  },
  qa: {
    localUrl: 'http://localhost:3000',
    continuous: false,
  },
  devops: {
    kubernetes: { namespace: 'default' },
    cloud: { provider: 'aws', region: 'us-west-2' },
    monitoring: true,
  },
  ai: {
    provider: 'together',    // together | openai | anthropic
    model: 'auto',
  },
};

/** Find the nearest .backlist.yml walking up from cwd (max 10 levels). */
export async function findProjectConfig(startDir = process.cwd()) {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 10; i++) {
    const candidate = path.join(dir, CONFIG_FILENAME);
    if (await fs.pathExists(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

async function readConfigFile(file) {
  if (!file || !(await fs.pathExists(file))) return {};
  try {
    const raw = await fs.readFile(file, 'utf8');
    return YAML.parse(raw) || {};
  } catch (err) {
    console.warn(`  ⚠ Invalid config ${file}: ${err.message}`);
    return {};
  }
}

function deepMerge(base, override) {
  const out = { ...base };
  for (const [k, v] of Object.entries(override || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Load the effective configuration.
 * @param {object} opts
 * @param {string} [opts.cwd]         project directory to search for .backlist.yml
 * @param {object} [opts.cli]         CLI overrides, e.g. { stack, port, noRun, … }
 * @param {object} [opts.env]         env overrides (defaults to process.env)
 */
export async function loadConfig({ cwd = process.cwd(), cli = {}, env = process.env } = {}) {
  const globalFile = path.join(os.homedir(), CONFIG_FILENAME);
  const projectFile = await findProjectConfig(cwd);

  const [globalCfg, projectCfg] = await Promise.all([
    readConfigFile(globalFile),
    readConfigFile(projectFile),
  ]);

  let cfg = deepMerge(DEFAULT_CONFIG, globalCfg);
  cfg = deepMerge(cfg, projectCfg);

  // CLI flags → config
  if (cli.stack)        cfg.project.stack = cli.stack;
  if (cli.name)         cfg.project.backendDir = cli.name;
  if (cli.port)         cfg.project.port = Number(cli.port);
  if (cli.database)     cfg.project.database = cli.database;
  if (cli.orm)          cfg.project.orm = cli.orm;
  if (cli.noRun)        cfg.autopilot.runBackend = false;
  if (cli.noFrontend)   cfg.autopilot.runFrontend = false;
  if (cli.noInstall)    cfg.autopilot.install = false;
  if (cli.qa !== undefined) cfg.autopilot.qa = cli.qa;

  // Env overrides
  if (env.BACKLIST_STACK) cfg.project.stack = env.BACKLIST_STACK;
  if (env.BACKLIST_PORT)  cfg.project.port = Number(env.BACKLIST_PORT);

  return { config: cfg, sources: { globalFile, projectFile } };
}

/** Render the default config as a ready-to-edit YAML template. */
export function renderConfigTemplate() {
  return `# ═══════════════════════════════════════════════════════════════
#  backlist — project configuration
#  Priority: CLI flags > .backlist.yml (project) > ~/.backlist.yml (global)
# ═══════════════════════════════════════════════════════════════════

project:
  backendDir: ${DEFAULT_CONFIG.project.backendDir}      # generated backend folder name
  stack: ${DEFAULT_CONFIG.project.stack}                # auto | node-ts-express | js-express | nestjs | bun-elysia | python-fastapi | …
  port: ${DEFAULT_CONFIG.project.port}                  # backend port
  database: ${DEFAULT_CONFIG.project.database}          # sqlite | postgres | mysql | mongodb
  orm: ${DEFAULT_CONFIG.project.orm}                    # prisma | mongoose
  auth: ${DEFAULT_CONFIG.project.auth}                  # add JWT auth
  seeder: ${DEFAULT_CONFIG.project.seeder}              # add database seeders
  features: [${DEFAULT_CONFIG.project.features.join(', ')}]   # docker, testing, swagger, kubernetes, websocket, cache, logging, monitoring

autopilot:
  install: ${DEFAULT_CONFIG.autopilot.install}          # auto-install dependencies
  runBackend: ${DEFAULT_CONFIG.autopilot.runBackend}    # start the backend server
  runFrontend: ${DEFAULT_CONFIG.autopilot.runFrontend}  # start the frontend dev server
  qa: ${DEFAULT_CONFIG.autopilot.qa}                    # false | true | http://url — run QA after boot

qa:
  localUrl: ${DEFAULT_CONFIG.qa.localUrl}
  continuous: ${DEFAULT_CONFIG.qa.continuous}

devops:
  kubernetes:
    namespace: ${DEFAULT_CONFIG.devops.kubernetes.namespace}
  cloud:
    provider: ${DEFAULT_CONFIG.devops.cloud.provider}
    region: ${DEFAULT_CONFIG.devops.cloud.region}

ai:
  provider: ${DEFAULT_CONFIG.ai.provider}               # together | openai | anthropic
  model: ${DEFAULT_CONFIG.ai.model}
`;
}

#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
//  backlist — Interactive System Panel
//
//  WORKFLOW:
//    Phase 1 · SYSTEM BASE      — show every file, framework, endpoints,
//                                 models, stack & installed tools
//    Phase 2 · DEPENDENCIES+RUN — check all dependencies, generate/install,
//                                 start backend + frontend, verify ports
//    Phase 3 · INTERNAL PANEL   — operate ALL tools (QA, Docker, K8s, Helm,
//                                 Terraform, CI/CD, Cloud, Monitor, Config)
//                                 from one menu — servers keep running
//
//  Usage:   backlist panel          (full 3-phase interactive panel)
//           backlist panel --no-menu   (phases 1+2 only — CI/scripting)
//           backlist panel --overview  (phase 1 only)
// ═══════════════════════════════════════════════════════════════════════════

import * as p       from '@clack/prompts';
import chalk        from 'chalk';
import ora          from 'ora';
import fs           from 'fs-extra';
import path         from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  AST_ENGINE,
  detectProjectEnvironment,
  detectProjectRoot,
  findFrontendSrc,
  autoPickStack,
  executeGeneration,
  autoInstall,
  startService,
  portAlive,
  startFrontend,
  waitForFrontendPort,
  runCaptured,
  AUTO_CHILDREN,
} from '../bin/index.js';
import { loadConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH  = path.resolve(__dirname, '..', 'backlist-devops', 'bin', 'backlist.js');
const SKIP      = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.cache', '.venv', '__pycache__']);

const c = {
  reset: '\x1b[0m', bright: '\x1b[1m', dim: '\x1b[2m',
  red: '\x1b[91m', green: '\x1b[92m', yellow: '\x1b[93m',
  blue: '\x1b[94m', magenta: '\x1b[95m', cyan: '\x1b[96m',
};

function box(title, rows) {
  const width = 62;
  const line = '─'.repeat(width - 2);
  console.log('');
  console.log(`${c.cyan}┌${line}┐${c.reset}`);
  console.log(`${c.cyan}│${c.reset} ${c.bright}${title.padEnd(width - 3)}${c.reset}${c.cyan}│${c.reset}`);
  console.log(`${c.cyan}├${line}┤${c.reset}`);
  for (const [label, value, color] of rows) {
    const v = color ? `${color}${value}${c.reset}` : String(value);
    console.log(`${c.cyan}│${c.reset}  ${label.padEnd(12)} ${v}${' '.repeat(Math.max(0, width - 17 - label.length - String(value).length))}${c.cyan}│${c.reset}`);
  }
  console.log(`${c.cyan}└${line}┘${c.reset}`);
  console.log('');
}

// ── Helpers ────────────────────────────────────────────────────────────────
async function countFiles(dir, depth = 0) {
  if (depth > 3) return 0;
  let n = 0;
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (SKIP.has(e.name) || e.name.startsWith('.')) continue;
      if (e.isDirectory()) n += await countFiles(path.join(dir, e.name), depth + 1);
      else n += 1;
    }
  } catch {}
  return n;
}

function hasTool(cmd) {
  try {
    execSync(`which ${cmd} 2>/dev/null || where ${cmd} 2>/dev/null`, { stdio: 'ignore' });
    return true;
  } catch { return false; }
}

async function readPkg(root) {
  try {
    const pkgPath = path.join(root, 'package.json');
    if (await fs.pathExists(pkgPath)) return await fs.readJson(pkgPath);
  } catch {}
  return null;
}

// ── Phase 1 · SYSTEM BASE OVERVIEW ─────────────────────────────────────────
async function phase1Overview(root, scanDirs, envInfo, astResult) {
  const pkg    = await readPkg(root);
  const deps   = pkg ? Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }).length : 0;
  const total  = await countFiles(root);
  const srcTot = await countFiles(scanDirs[0] || root);
  const tools  = [
    ['node',  'Node.js'], ['npm', 'npm'], ['docker', 'Docker'], ['docker', 'Compose'],
    ['kubectl', 'kubectl'], ['helm', 'Helm'], ['terraform', 'Terraform'], ['gh', 'GitHub CLI'],
    ['aws', 'AWS'], ['az', 'Azure'], ['gcloud', 'GCP'],
  ];

  const toolRows = [];
  for (const [cmd, name] of tools) {
    const ok = hasTool(cmd);
    toolRows.push([ok ? '✓' : '✗', `${name}`, ok ? c.green : c.yellow]);
  }

  console.log(`${c.bright}${c.cyan}  ═══ PHASE 1 · SYSTEM BASE OVERVIEW ═══${c.reset}\n`);
  box('📊 PROJECT BASE', [
    ['Project',   root, c.cyan],
    ['Framework', envInfo?.framework?.name || 'unknown', c.blue],
    ['Files',     `${total} total · ${srcTot} in source`, c.magenta],
    ['Endpoints', `${astResult.endpoints.length} (AST)`, c.green],
    ['Models',    String(astResult.models?.length || 0), c.green],
    ['Deps',      String(deps), c.blue],
    ['PkgManager', envInfo?.packageManager || 'npm', c.yellow],
    ['Node',      process.version, c.cyan],
  ]);
  box('🧰 TOOLCHAIN', toolRows);
  return { pkg, total, srcTot, deps, tools: toolRows };
}

// ── Phase 2 · DEPENDENCIES + RUN SYSTEM ────────────────────────────────────
async function phase2DepsAndRun(root, scanDirs, envInfo, cfg) {
  console.log(`${c.bright}${c.cyan}  ═══ PHASE 2 · DEPENDENCIES & RUN SYSTEM ═══${c.reset}\n`);

  const missing = [];
  for (const [cmd, name, optional] of [
    ['node', 'Node.js', false], ['npm', 'npm', false], ['git', 'Git', false],
    ['docker', 'Docker', true], ['kubectl', 'kubectl', true], ['helm', 'Helm', true],
    ['terraform', 'Terraform', true], ['gh', 'GitHub CLI', true],
  ]) {
    if (hasTool(cmd)) console.log(`  ${c.green}✓${c.reset} ${name} ${c.dim}${cmd}${c.reset}`);
    else {
      console.log(`  ${optional ? c.yellow + '⚠' : c.red + '✗'}${c.reset} ${name} ${c.dim}${optional ? '(optional)' : '(REQUIRED)'}${c.reset}`);
      if (!optional) missing.push(name);
    }
  }
  if (missing.length) {
    console.log(`\n  ${c.red}✗ Missing required tools: ${missing.join(', ')}${c.reset}`);
    return false;
  }

  // 1. Generate backend if missing
  const stack      = await autoPickStack(root, envInfo, cfg.project.stack);
  const backendDir = path.resolve(root, cfg.project.backendDir);
  const hasBackend = await fs.pathExists(path.join(backendDir, 'package.json'));
  const pkgMgr     = envInfo.packageManager || 'npm';

  if (!hasBackend) {
    const spin = ora({ text: `Generating ${stack} backend → ./${cfg.project.backendDir}`, spinner: 'dots' }).start();
    try {
      await executeGeneration({
        generationMode: 'free',
        projectName: cfg.project.backendDir,
        stack,
        srcPath: path.relative(root, scanDirs[0] || root) || '.',
        dbType: cfg.project.database, ormType: cfg.project.orm,
        addAuth: cfg.project.auth, addSeeder: cfg.project.seeder,
        extraFeatures: cfg.project.features,
        ciProvider: 'github',
        projectDir: backendDir,
        frontendSrcDir: scanDirs[0] || root,
        envInfo,
      }, performance.now());
      spin.succeed('Backend generated');
    } catch (err) {
      spin.fail(`Generation failed: ${err.message}`);
      return false;
    }
  } else {
    console.log(`  ${c.cyan}♻️${c.reset} Backend exists at ./${cfg.project.backendDir} — reusing.`);
  }

  // 2. Install deps + env + prisma
  if (cfg.autopilot.install) {
    const spin = ora({ text: `Installing dependencies (${pkgMgr})…`, spinner: 'dots' }).start();
    try { await autoInstall(backendDir, pkgMgr); spin.succeed('Dependencies installed'); }
    catch (err) { spin.fail(`Install failed: ${err.message}`); }
  }

  const envExample = path.join(backendDir, '.env.example');
  const envPath    = path.join(backendDir, '.env');
  if (await fs.pathExists(envExample) && !await fs.pathExists(envPath)) {
    await fs.copy(envExample, envPath);
    console.log(`  ${c.blue}🔑${c.reset} Created .env`);
  }
  if (await fs.pathExists(path.join(backendDir, 'prisma', 'schema.prisma'))) {
    try { await runCaptured('npx', ['prisma', 'generate'], backendDir); console.log(`  ${c.blue}🗄️${c.reset} Prisma client generated`); } catch {}
    try { await runCaptured('npx', ['prisma', 'db', 'push', '--skip-generate'], backendDir); console.log(`  ${c.blue}🗄️${c.reset} Database schema pushed (${cfg.project.database})`); } catch {}
  }

  // 3. Start services
  const backendPort = Number(cfg.project.port);
  const services = [];
  if (cfg.autopilot.runBackend) {
    console.log(`  ${c.green}🚀${c.reset} Starting backend on :${backendPort}…`);
    const srv = startService('backend', pkgMgr, [pkgMgr === 'yarn' ? 'dev' : 'run', 'dev'], backendDir, { PORT: String(backendPort) });
    services.push(srv);
    const up = await portAlive(backendPort, 90000);
    console.log(`  ${up ? c.green + '✓' : c.yellow + '○'}${c.reset} Backend  ${up ? 'UP' : 'starting…'}  ${c.cyan}http://localhost:${backendPort}${c.reset}`);
  }
  if (cfg.autopilot.runFrontend) {
    const fe = await startFrontend(root, pkgMgr);
    if (fe) {
      const port = await waitForFrontendPort(fe);
      console.log(`  ${port ? c.green + '✓' : c.yellow + '○'}${c.reset} Frontend ${port ? 'UP' : 'starting…'}  ${c.magenta}http://localhost:${port || '?'}${c.reset}`);
      services.push({ name: 'frontend', getOutput: () => fe.proc?.getOutput?.() || '' });
    }
  }
  return services;
}

// ── Tool runner (spawns the backlist CLI for each tool) ────────────────────
async function runTool(args) {
  console.log(`${c.dim}\n  $ backlist ${args.join(' ')}${c.reset}\n`);
  await new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], { stdio: 'inherit', env: process.env });
    child.on('close', () => resolve());
    child.on('error', () => resolve());
  });
}

// ── Phase 3 · INTERNAL TOOL PANEL ──────────────────────────────────────────
const MENU = [
  { value: 'qa',       label: '🔍  QA & Testing',        hint: 'real-browser scans' },
  { value: 'docker',   label: '🐳  Docker',              hint: 'build · up · logs' },
  { value: 'k8s',      label: '☸️   Kubernetes',          hint: 'deploy · status' },
  { value: 'helm',     label: '⛵  Helm Charts',          hint: 'create · install' },
  { value: 'tf',       label: '🏗️   Terraform',          hint: 'plan · apply' },
  { value: 'ci',       label: '⚙️   CI/CD',              hint: 'pipelines' },
  { value: 'cloud',    label: '☁️   Cloud',              hint: 'aws · azure · gcp' },
  { value: 'monitor',  label: '📊  Monitoring',          hint: 'Prometheus + Grafana' },
  { value: 'config',   label: '🧾  Configuration',       hint: 'show · init' },
  { value: 'logs',     label: '📡  Service Logs',        hint: 'backend + frontend output' },
  { value: 'overview', label: '📂  Project Overview',    hint: 're-scan the system base' },
  { value: 'exit',     label: '🚪  Exit Panel',          hint: 'stops all services' },
];

const SUBMENUS = {
  qa: [
    { value: ['qa', 'auto', `--url=http://localhost:${8000}`], label: '⚡ Auto QA scan' },
    { value: ['qa', 'scan', '--url=http://localhost:8000'], label: '🔬 Quick scan' },
    { value: ['qa', 'manual'], label: '🧪 Manual QA' },
    { value: ['qa', 'history'], label: '📜 QA history' },
  ],
  docker: [
    { value: ['docker', 'build'], label: '🏗️  Build image' },
    { value: ['docker', 'up'], label: '▶️  Start compose' },
    { value: ['docker', 'down'], label: '⏹️  Stop compose' },
    { value: ['docker', 'ps'], label: '📋 List containers' },
    { value: ['docker', 'logs'], label: '📜 Stream logs' },
    { value: ['docker', 'clean'], label: '🧹 Prune' },
  ],
  k8s: [
    { value: ['k8s', 'deploy'], label: '🚀 Deploy' },
    { value: ['k8s', 'status'], label: '📊 Status' },
    { value: ['k8s', 'rollback'], label: '↩️  Rollback' },
    { value: ['k8s', 'logs'], label: '📜 Logs' },
    { value: ['k8s', 'scale', '-r', '3'], label: '🔢 Scale to 3' },
  ],
  helm: [
    { value: ['helm', 'create', 'myapp'], label: '📦 Create chart' },
    { value: ['helm', 'install'], label: '⬆️  Install release' },
    { value: ['helm', 'list'], label: '📋 List releases' },
    { value: ['helm', 'upgrade'], label: '🔄 Upgrade' },
  ],
  tf: [
    { value: ['tf', 'init'], label: '🌱 Init' },
    { value: ['tf', 'plan'], label: '📐 Plan' },
    { value: ['tf', 'apply'], label: '▶️  Apply' },
    { value: ['tf', 'destroy'], label: '💥 Destroy (danger)' },
  ],
  ci: [
    { value: ['ci', 'init'], label: '📝 Init workflow' },
    { value: ['ci', 'run'], label: '🏃 Run pipeline' },
    { value: ['ci', 'deploy'], label: '🚀 Deploy' },
    { value: ['ci', 'status'], label: '📊 Status' },
  ],
  cloud: [
    { value: ['cloud', 'status'], label: '📊 Cloud status' },
    { value: ['cloud', 'login', 'aws'], label: '🔑 Login AWS' },
    { value: ['cloud', 'eks', 'myapp-cluster'], label: '☸️  Create EKS' },
    { value: ['cloud', 'aks', 'myapp-cluster'], label: '☸️  Create AKS' },
    { value: ['cloud', 'gke', 'myapp-cluster'], label: '☸️  Create GKE' },
  ],
  monitor: [
    { value: ['monitor', 'up'], label: '📊 Start stack' },
    { value: ['monitor', 'status'], label: '📈 Stack status' },
    { value: ['monitor', 'logs'], label: '📜 Logs' },
    { value: ['monitor', 'down'], label: '⏹️  Stop stack' },
  ],
  config: [
    { value: ['config'], label: '📄 Show config' },
    { value: ['config', 'init'], label: '✨ Create .backlist.yml' },
    { value: ['config', 'path'], label: '📍 Config locations' },
  ],
};

async function phase3Panel(ctx) {
  console.log(`${c.bright}${c.green}  ═══ PHASE 3 · INTERNAL TOOL PANEL ═══${c.reset}`);
  console.log(`${c.dim}  Services keep running in the background — pick a tool to operate it in-place.${c.reset}\n`);

  const serviceLogs = [];
  for (const s of ctx.services) {
    serviceLogs.push({ name: s.name || 'service', getOutput: () => s.getOutput?.() || '' });
  }

  while (true) {
    const choice = await p.select({
      message: 'Select a tool:',
      options: MENU,
    });
    if (p.isCancel(choice)) break;

    if (choice === 'exit') break;

    if (choice === 'overview') {
      await phase1Overview(ctx.root, ctx.scanDirs, ctx.envInfo, ctx.astResult);
      continue;
    }

    if (choice === 'logs') {
      console.log('');
      for (const s of serviceLogs) {
        const out = s.getOutput().split('\n').filter(Boolean).slice(-15).join('\n');
        console.log(`${c.cyan}┌─ ${s.name} ${c.dim}(last 15 lines)${c.reset}${c.cyan}${'─'.repeat(Math.max(2, 40 - s.name.length))}┐${c.reset}`);
        console.log(`${out || c.dim + '  (no output yet)'}`);
        console.log(`${c.cyan}└${'─'.repeat(48)}┘${c.reset}`);
      }
      console.log('');
      await continuePrompt();
      continue;
    }

    const sub = SUBMENUS[choice];
    if (sub) {
      const action = await p.select({ message: `${MENU.find(m => m.value === choice).label}:`, options: sub });
      if (!p.isCancel(action)) await runTool(action);
      await continuePrompt();
      continue;
    }

    await runTool([choice]);
    await continuePrompt();
  }
}

async function continuePrompt() {
  const go = await p.confirm({ message: 'Return to panel?', initialValue: true });
  return go !== false;
}

// ── Main ───────────────────────────────────────────────────────────────────
async function main() {
  const args    = process.argv.slice(2);
  const onlyOverview = args.includes('--overview');
  const noMenu  = args.includes('--no-menu');

  console.log(`${c.bright}${c.magenta}  ╔══════════════════════════════════════════════════════════════╗${c.reset}`);
  console.log(`${c.bright}${c.magenta}  ║      BACKLIST SYSTEM PANEL · 3-Phase Command Center         ║${c.reset}`);
  console.log(`${c.bright}${c.magenta}  ║  Overview → Dependencies & Run → Internal Tool Panel        ║${c.reset}`);
  console.log(`${c.bright}${c.magenta}  ╚══════════════════════════════════════════════════════════════╝${c.reset}`);

  // ── Phase 1: System base ─────────────────────────────────────────────
  const root     = await detectProjectRoot();
  const scanDirs = await findFrontendSrc(root);
  const envInfo  = await detectProjectEnvironment(root);

  const spin = ora({ text: 'Scanning system base (AST)…', spinner: 'dots' }).start();
  let astResult = null;
  for (const dir of scanDirs) {
    const r = await AST_ENGINE.scan(dir);
    if (!astResult || (r.endpoints?.length || 0) > (astResult.endpoints?.length || 0)) astResult = r;
  }
  astResult = astResult || { endpoints: [], models: [], files: 0 };
  spin.succeed(`${astResult.endpoints.length} endpoints · ${astResult.files} files`);

  await phase1Overview(root, scanDirs, envInfo, astResult);

  if (onlyOverview) return;

  // ── Phase 2: Dependencies + run ───────────────────────────────────────
  const { config: cfg } = await loadConfig({ cwd: root });
  const services = await phase2DepsAndRun(root, scanDirs, envInfo, cfg);
  if (!services) {
    console.log(`\n  ${c.red}✗ System could not start — fix the issues above, then run: backlist panel${c.reset}`);
    process.exit(1);
  }

  if (noMenu) {
    console.log(`\n  ${c.dim}--no-menu: phases 1-2 complete. Services are running; Ctrl+C to stop.${c.reset}`);
    await new Promise(() => {});
    return;
  }

  // ── Phase 3: Internal panel ───────────────────────────────────────────
  await phase3Panel({ root, scanDirs, envInfo, astResult, services });
  await p.outro(`${c.green}Panel closed — stopping all services.${c.reset}`);
  for (const child of AUTO_CHILDREN) { try { child.kill('SIGTERM'); } catch {} }
  process.exit(0);
}

main().catch((err) => {
  console.error(`\n  ${c.red}✗ Panel error: ${err.message}${c.reset}`);
  process.exit(1);
});

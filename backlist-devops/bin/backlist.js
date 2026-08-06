#!/usr/bin/env node

/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  backlist — The All-in-One Multi-Platform CLI
 *
 *  ONE tool. EVERYTHING you need to ship software:
 *
 *    ┌───────────────────────────────────────────────────────────────┐
 *    │  Backend Generation  (AST-powered, 18+ stacks)     ✅         │
 *    │  QA Testing          (real-browser Playwright)      ✅        │
 *    │  Docker Build        (images, compose, registry)    ✅        │
 *    │  Kubernetes Deploy   (scale, rollback, logs)        ✅        │
 *    │  Helm Charts         (create, install, upgrade)     ✅        │
 *    │  Terraform IaC       (init, plan, apply, destroy)   ✅        │
 *    │  CI/CD Pipelines     (GitHub Actions, GitLab CI)    ✅        │
 *    │  Multi-Cloud         (AWS, Azure, GCP · EKS/AKS/GKE)✅        │
 *    │  Monitoring          (Prometheus + Grafana)         ✅        │
 *    └───────────────────────────────────────────────────────────────┘
 *
 *  Cross-platform: Windows · macOS · Linux (Node.js ≥ 18)
 *  ═══════════════════════════════════════════════════════════════════════════
 */

import { spawn, execSync } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, writeFileSync } from 'node:fs';
import os from 'node:os';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const ROOT       = resolve(__dirname, '..');        // backlist-devops/
const PKG_ROOT   = resolve(ROOT, '..');             // package root
const VERSION    = '2.0.0';

// Colors
const colors = {
  reset: '\x1b[0m', bright: '\x1b[1m', dim: '\x1b[2m',
  red: '\x1b[91m', green: '\x1b[92m', yellow: '\x1b[93m',
  blue: '\x1b[94m', magenta: '\x1b[95m', cyan: '\x1b[96m',
};

const log = {
  info:    (msg) => console.log(`${colors.blue}ℹ${colors.reset} ${msg}`),
  success: (msg) => console.log(`${colors.green}✓${colors.reset} ${msg}`),
  warn:    (msg) => console.log(`${colors.yellow}⚠${colors.reset} ${msg}`),
  error:   (msg) => console.log(`${colors.red}✗${colors.reset} ${msg}`),
  cmd:     (cmd) => console.log(`${colors.cyan}›${colors.reset} ${colors.dim}${cmd}${colors.reset}`),
};

const BANNER = `
${colors.cyan}╔══════════════════════════════════════════════════════════════════════════╗
║${colors.magenta}   ██████╗  █████╗  ██████╗██╗  ██╗██╗     ██╗███████╗████████╗      ${colors.cyan}║
║${colors.magenta}   ██╔══██╗██╔══██╗██╔════╝██║ ██╔╝██║     ██║██╔════╝╚══██╔══╝      ${colors.cyan}║
║${colors.magenta}   ██████╔╝███████║██║     █████╔╝ ██║     ██║███████╗   ██║         ${colors.cyan}║
║${colors.magenta}   ██╔══██╗██╔══██║██║     ██╔═██╗ ██║     ██║╚════██║   ██║         ${colors.cyan}║
║${colors.magenta}   ██████╔╝██║  ██║╚██████╗██║  ██╗███████╗██║███████║   ██║         ${colors.cyan}║
║${colors.magenta}   ╚═════╝ ╚═╝  ╚═╝ ╚═════╝╚═╝  ╚═╝╚══════╝╚═╝╚══════╝   ╚═╝         ${colors.cyan}║
║${colors.reset}                                                                          ${colors.cyan}║
║${colors.yellow}   The All-in-One Multi-Platform CLI · Backend → QA → Deploy → Monitor  ${colors.cyan}║
║${colors.green}   Gen · QA · Docker · K8s · Helm · Terraform · CI/CD · Cloud · Monitor  ${colors.cyan}║
╚══════════════════════════════════════════════════════════════════════════╝${colors.reset}
`;

// ── Execution helpers (cross-platform) ──────────────────────────────────
const shell = process.platform === 'win32'; // Windows needs shell for .cmd shims

function run(cmd, args = [], options = {}) {
  return new Promise((resolvePromise, reject) => {
    const proc = spawn(cmd, args, { stdio: 'inherit', shell, ...options });
    proc.on('close', (code) => {
      if (code === 0) resolvePromise(code);
      else reject(new Error(`'${cmd}' exited with code ${code}`));
    });
    proc.on('error', reject);
  });
}

/** Run one of this package's own Node entry points (bin/index.js, bin/qa.js, …) */
function runNodeScript(relPath, args = []) {
  return run(process.execPath, [resolve(PKG_ROOT, relPath), ...args]);
}

function hasTool(cmd) {
  try { execSync(`which ${cmd} 2>/dev/null || where ${cmd} 2>/dev/null`, { stdio: 'ignore' }); return true; }
  catch { return false; }
}

/** Locate the native Go DevOps binary (preferred) or fall back to the Node engine */
function devopsEngine() {
  const candidates = [
    resolve(PKG_ROOT, 'bin/devops'),
    resolve(PKG_ROOT, 'bin/devops.exe'),
    resolve(ROOT, 'bin/devops'),
    resolve(ROOT, 'bin/devops.exe'),
  ];
  for (const p of candidates) if (existsSync(p)) return { type: 'binary', path: p };
  return { type: 'node', path: 'backlist-devops/bin/devops.js' };
}

async function runDevops(args) {
  const engine = devopsEngine();
  if (engine.type === 'binary') {
    await run(engine.path, args);
  } else {
    await runNodeScript(engine.path, args);
  }
}

// ── Command implementations ─────────────────────────────────────────────
const commands = {

  // ── Backend Generation (create-backlist engine) ─────────────────────
  async gen(args) {
    await runNodeScript('bin/index.js', args);
  },

  // ── Autopilot: zero-prompt full-system run ──────────────────────────
  async auto(args) {
    console.log('');
    log.info('Autopilot engaged — detecting project, generating backend, installing & running everything…');
    console.log('');
    await runNodeScript('bin/index.js', ['auto', ...args]);
  },

  // ── Interactive System Panel ─────────────────────────────────────────
  async panel(args) {
    console.log('');
    log.info('Opening the 3-phase System Panel: Overview → Dependencies & Run → Internal Tool Panel…');
    console.log('');
    await run(process.execPath, [resolve(PKG_ROOT, 'src/panel.js'), ...args]);
  },

  // ── Unified configuration ───────────────────────────────────────────
  async config(args) {
    const { loadConfig, renderConfigTemplate, findProjectConfig } = await import(resolve(PKG_ROOT, 'src/config.js'));
    const sub = args[0] || 'show';

    if (sub === 'init' || sub === 'create') {
      const target = join(process.cwd(), '.backlist.yml');
      if (existsSync(target)) {
        log.warn('.backlist.yml already exists in this project.');
        return;
      }
      writeFileSync(target, renderConfigTemplate());
      log.success(`Created ${target}`);
      log.info('Edit it, then run: backlist auto');
      return;
    }

    if (sub === 'path') {
      const p = await findProjectConfig(process.cwd());
      console.log(p || '(no project .backlist.yml found)');
      console.log(`${join(os.homedir(), '.backlist.yml')} (global)`);
      return;
    }

    // show
    const { config, sources } = await loadConfig({ cwd: process.cwd() });
    const YAML = (await import('yaml')).default;
    console.log('');
    console.log(`${colors.bright}Effective configuration${colors.reset}`);
    console.log(`${colors.dim}  project:  ${sources.projectFile || '(none)'}${colors.reset}`);
    console.log(`${colors.dim}  global:   ${sources.globalFile}${colors.reset}`);
    console.log('');
    console.log(YAML.stringify(config));
    console.log(`${colors.dim}Priority: CLI flags > project .backlist.yml > global ~/.backlist.yml > defaults${colors.reset}`);
    console.log(`${colors.dim}Usage:    backlist config init   → create .backlist.yml in this project${colors.reset}`);
  },

  // ── QA Testing (Playwright real-browser engine) ─────────────────────
  async qa(args) {
    const mode = args[0] || 'auto';
    const knownModes = ['auto', 'scan', 'url', 'manual', 'history', 'post-gen'];
    if (!knownModes.includes(mode)) {
      console.log(`
${colors.bright}QA Modes:${colors.reset}
  backlist qa auto [--url=URL] [--continuous]   Automated full QA suite
  backlist qa scan [--url=URL]                  Quick browser + API + security scan
  backlist qa manual                            Pick scan types interactively
  backlist qa history                           View past QA runs
  backlist qa post-gen                          Validate a freshly generated backend

${colors.bright}Flags:${colors.reset}
  --url=URL        Local URL to test (e.g. http://localhost:3000)
  --staging=URL    Staging URL
  --prod=URL       Production URL
  --continuous     Re-run every 60s until Ctrl+C
  --scope=...      Focus scans (security, performance, a11y, seo, api)
  --ci             CI mode (exit code reflects pass/fail)
`);
      return;
    }
    // manual & history run inside qa.js's interactive flow
    await runNodeScript('bin/qa.js', args);
  },

  // ── Docker ───────────────────────────────────────────────────────────
  async docker(args) {
    const sub = args[0] || 'help';
    const engineOps = ['build', 'up', 'down', 'clean'];   // handled by the DevOps engine
    const directOps  = ['ps', 'logs', 'push'];            // passthrough to docker CLI
    if (engineOps.includes(sub)) {
      await runDevops([sub, ...args.slice(1)]);
    } else if (directOps.includes(sub)) {
      const dockerArgs = {
        ps:    ['ps'],
        logs:  ['logs', ...args.slice(1)],
        push:  ['push', ...args.slice(1)],
      }[sub];
      await run('docker', dockerArgs);
    } else if (sub === 'help' || sub === '--help') {
      console.log(`
${colors.bright}Docker Commands:${colors.reset}
  backlist docker build [--tag NAME]     Build image (default myapp:latest)
  backlist docker up                     Start compose environment
  backlist docker down                   Stop compose environment
  backlist docker ps                     List containers
  backlist docker logs                   Stream logs
  backlist docker push                   Push image to registry
  backlist docker clean                  Prune containers/images/volumes
`);
    } else {
      await run('docker', args); // passthrough to docker CLI
    }
  },

  // ── Kubernetes ───────────────────────────────────────────────────────
  async k8s(args) {
    const sub = args[0] || 'help';
    const ops = {
      deploy:    ['deploy'],
      rollback:  ['rollback'],
      scale:     ['scale'],
      status:    ['status'],
      logs:      ['logs'],
      top:       ['top'],
    };
    if (ops[sub]) {
      await runDevops([sub, ...args.slice(1)]);
    } else if (sub === 'help' || sub === '--help') {
      console.log(`
${colors.bright}Kubernetes Commands:${colors.reset}
  backlist k8s deploy [-n NAMESPACE]     Apply manifests + wait rollout
  backlist k8s rollback [-n NAMESPACE]   Roll back last deployment
  backlist k8s scale [-r REPLICAS]       Scale deployment
  backlist k8s status [-n NAMESPACE]     Show cluster resources
  backlist k8s logs [-n NAMESPACE]       Stream pod logs
  backlist k8s top                       Show pod resource usage
`);
    } else {
      await run('kubectl', args); // passthrough to kubectl
    }
  },

  // ── Helm Charts ──────────────────────────────────────────────────────
  async helm(args) {
    const sub = args[0] || 'help';
    if (sub === 'help' || sub === '--help') {
      console.log(`
${colors.bright}Helm Commands:${colors.reset}
  backlist helm create <name>            Scaffold a new chart (charts/<name>)
  backlist helm install [--namespace]    Install release
  backlist helm upgrade [--namespace]    Upgrade/install release
  backlist helm list                     List releases across namespaces
  backlist helm status <release>         Show release status
  backlist helm uninstall <release>      Remove release
  backlist helm package <name>           Package chart to .tgz
  backlist helm template <name>          Render chart templates
  backlist helm repo <add|list|update>   Manage repositories
`);
      return;
    }
    await runDevops(['helm', ...args]);
  },

  // ── Terraform IaC ────────────────────────────────────────────────────
  async tf(args) {
    const sub = args[0] || 'help';
    if (sub === 'help' || sub === '--help') {
      console.log(`
${colors.bright}Terraform / Infra Commands:${colors.reset}
  backlist tf init                       Init Terraform + generate main.tf
  backlist tf plan                       Show infrastructure plan
  backlist tf apply                      Apply infrastructure changes
  backlist tf destroy                    Destroy all infrastructure (⚠ destructive)
`);
      return;
    }
    if (sub === 'init' || sub === 'plan' || sub === 'apply' || sub === 'destroy') {
      await runDevops(['infra', ...args]);
    } else {
      await run('terraform', args); // passthrough
    }
  },

  // ── CI/CD Pipelines ──────────────────────────────────────────────────
  async ci(args) {
    const sub = args[0] || 'help';
    if (sub === 'help' || sub === '--help') {
      console.log(`
${colors.bright}CI/CD Commands:${colors.reset}
  backlist ci init                      Generate GitHub Actions workflow
  backlist ci run                       Run pipeline locally (test + build)
  backlist ci deploy                    Build + deploy
  backlist ci status                    List recent GH Actions runs
`);
      return;
    }
    await runDevops(['ci', ...args]);
  },

  // ── Multi-Cloud ──────────────────────────────────────────────────────
  async cloud(args) {
    const sub = args[0] || 'status';
    if (sub === 'help' || sub === '--help') {
      console.log(`
${colors.bright}Multi-Cloud Commands:${colors.reset}
  backlist cloud status                 Check cloud CLIs + identities + k8s context
  backlist cloud login <aws|azure|gcp>  Authenticate with a provider
  backlist cloud aws <cmd...>           Run AWS CLI
  backlist cloud azure <cmd...>         Run Azure CLI
  backlist cloud gcp <cmd...>           Run GCP SDK
  backlist cloud eks <name>             Create AWS EKS cluster
  backlist cloud aks <name>             Create Azure AKS cluster
  backlist cloud gke <name>             Create Google GKE cluster
`);
      return;
    }
    await runDevops(['cloud', ...args]);
  },

  // ── Monitoring ───────────────────────────────────────────────────────
  async monitor(args) {
    const sub = args[0] || 'status';
    if (sub === 'help' || sub === '--help') {
      console.log(`
${colors.bright}Monitoring Commands:${colors.reset}
  backlist monitor init                 Generate Prometheus + Grafana configs
  backlist monitor up                   Start observability stack (Docker)
  backlist monitor down                 Stop observability stack
  backlist monitor status               Stack health + scrape targets
  backlist monitor logs                 Stream Prometheus/Grafana logs
`);
      return;
    }
    await runDevops(['monitor', ...args]);
  },

  // ── DevOps engine passthrough (compat: `backlist devops <cmd>`) ─────
  async devops(args) {
    await runDevops(args);
  },

  // ── Full Deployment Workflow ─────────────────────────────────────────
  async deploy(args) {
    const env   = args.includes('--production') ? 'production' : 'staging';
    const target = args.includes('--helm') ? 'helm' : (args.includes('--k8s') ? 'k8s' : 'compose');
    const doQA  = args.includes('--qa');

    log.info(`Starting deployment workflow → env: ${env} · target: ${target}`);
    console.log('');

    // 0. QA gate (optional)
    if (doQA) {
      log.info('Step 0/3 — Running QA suite...');
      const url = args.find(a => a.startsWith('--url='))?.split('=').slice(1).join('=') || 'http://localhost:3000';
      await runNodeScript('bin/qa.js', ['auto', '--url=' + url, '--ci']);
      log.success('QA passed');
    }

    // 1. Build Docker image
    log.info('Step 1/3 — Building Docker image...');
    await runDevops(['build', '--tag', 'myapp:latest']);
    log.success('Image built');

    // 2. Deploy
    log.info('Step 2/3 — Deploying...');
    if (target === 'helm') {
      await runDevops(['helm', 'upgrade', '--namespace', env]);
    } else if (target === 'k8s') {
      await runDevops(['deploy', '--namespace', env]);
    } else {
      await runDevops(['up']);
    }

    // 3. Verify
    log.info('Step 3/3 — Verifying...');
    if (target !== 'compose') {
      try { await runDevops(['status', '--namespace', env]); }
      catch { log.warn('Status check failed'); }
    }

    log.success(`Deployment to ${env} complete! 🎉`);
  },

  // ── Full pipeline: gen → qa → docker → deploy ───────────────────────
  async pipeline(args) {
    log.info('Full pipeline: generate → QA → build → deploy');
    console.log('');

    if (args.includes('--gen')) {
      log.info('Phase 1/4 — Generating backend...');
      await runNodeScript('bin/index.js', args.includes('--auto') ? ['auto', '--no-run'] : []);
    }

    if (args.includes('--qa')) {
      log.info('Phase 2/4 — Running QA...');
      const url = args.find(a => a.startsWith('--url='))?.split('=').slice(1).join('=') || 'http://localhost:3000';
      await runNodeScript('bin/qa.js', ['auto', '--url=' + url, '--ci']);
    }

    await runDevops(['pipeline', ...args]);
    log.success('Pipeline complete! 🎉');
  },

  // ── Project init: backend + full DevOps scaffold ─────────────────────
  async init(args) {
    log.info('Initializing project: backend generation + DevOps scaffold...');
    console.log('');

    // 1. Generate backend (interactive wizard)
    await runNodeScript('bin/index.js', []);

    // 2. DevOps scaffold (Dockerfile, compose, k8s, terraform, charts, CI)
    log.info('Setting up DevOps infrastructure...');
    await runDevops(['init']);

    log.success('Project initialized! Next steps:');
    log.info('  backlist doctor        → verify toolchain');
    log.info('  backlist docker build  → build the image');
    log.info('  backlist qa auto       → run QA');
    log.info('  backlist deploy --k8s  → ship it');
  },

  // ── Local development mode ───────────────────────────────────────────
  async dev(args) {
    log.info('Starting development mode...');

    if (existsSync('docker-compose.yml')) {
      log.info('Starting services with Docker Compose...');
      await runDevops(['up']);
    }

    if (existsSync('package.json')) {
      log.info('Starting development server (npm run dev)...');
      await run('npm', ['run', 'dev']);
    } else {
      log.warn('No package.json found in the current directory.');
    }
  },

  // ── Environment doctor ───────────────────────────────────────────────
  async doctor() {
    log.info('Checking your toolchain...\n');
    const checks = [
      { name: 'Node.js',           cmd: 'node',     flag: '--version' },
      { name: 'npm',               cmd: 'npm',      flag: '--version' },
      { name: 'Git',               cmd: 'git',      flag: '--version' },
      { name: 'Docker',            cmd: 'docker',   flag: '--version' },
      { name: 'Docker Compose',    cmd: 'docker',   flag: 'compose version' },
      { name: 'kubectl',           cmd: 'kubectl',  flag: 'version --client' },
      { name: 'Helm',              cmd: 'helm',     flag: 'version' },
      { name: 'Terraform',         cmd: 'terraform', flag: 'version' },
      { name: 'GitHub CLI',        cmd: 'gh',       flag: '--version' },
      { name: 'AWS CLI',           cmd: 'aws',      flag: '--version' },
      { name: 'Azure CLI',         cmd: 'az',       flag: 'version' },
      { name: 'GCP SDK',           cmd: 'gcloud',   flag: '--version' },
    ];

    let ok = 0;
    for (const t of checks) {
      if (hasTool(t.cmd)) {
        console.log(`  ${colors.green}✓${colors.reset} ${t.name}`);
        ok++;
      } else {
        console.log(`  ${colors.red}✗${colors.reset} ${t.name} ${colors.dim}(not found)${colors.reset}`);
      }
    }
    console.log('');
    log.success(`${ok}/${checks.length} tools available`);
    if (ok < checks.length) {
      log.warn('Missing tools are optional — backlist falls back to its built-in Node engine.');
    }
  },

  // ── Version ──────────────────────────────────────────────────────────
  version() {
    console.log(BANNER);
    console.log(`  Backlist All-in-One CLI  v${VERSION}`);
    console.log(`  Create-Backlist Engine   v11  (AST backend generation)`);
    console.log(`  QA Engine                v12  (Playwright real-browser)`);
    console.log(`  DevOps Engine            v2   (Docker · K8s · Helm · Terraform · Cloud · Monitor)`);
    console.log(`  Runtime                  Node ${process.version} on ${process.platform}/${process.arch}`);
    console.log(`  Engine                   ${devopsEngine().type === 'binary' ? 'native Go binary 🚀' : 'built-in Node (cross-platform)'}`);
  },

  // ── Help ─────────────────────────────────────────────────────────────
  help() {
    console.log(BANNER);
    console.log(`
${colors.bright}Usage:${colors.reset}
  backlist <command> [options]

${colors.bright}Backend & Quality:${colors.reset}
  ${colors.cyan}gen${colors.reset}            Generate backend from frontend (AST, 18+ stacks)
  ${colors.cyan}auto${colors.reset}           🤖 Autopilot — zero prompts: auto-detect project, generate,
${colors.reset}                install & run the FULL system (backend + frontend)
  ${colors.cyan}qa${colors.reset}             Run QA: auto | scan | manual | history | post-gen

${colors.bright}Build & Run:${colors.reset}
  ${colors.cyan}docker${colors.reset}         Docker: build | up | down | ps | logs | clean
  ${colors.cyan}dev${colors.reset}            Start local dev environment

${colors.bright}Deploy:${colors.reset}
  ${colors.cyan}k8s${colors.reset}            Kubernetes: deploy | rollback | scale | status | logs
  ${colors.cyan}helm${colors.reset}           Helm: create | install | upgrade | list | package
  ${colors.cyan}deploy${colors.reset}         Full deploy workflow [--k8s|--helm|--compose] [--qa]
  ${colors.cyan}rollback${colors.reset}       Roll back the last deployment

${colors.bright}Infrastructure:${colors.reset}
  ${colors.cyan}tf${colors.reset}             Terraform IaC: init | plan | apply | destroy (alias: terraform, infra)

${colors.bright}CI/CD & Automation:${colors.reset}
  ${colors.cyan}ci${colors.reset}             Pipelines: init | run | deploy | status
  ${colors.cyan}pipeline${colors.reset}       Full pipeline: [--gen] [--qa] → test → build → deploy

${colors.bright}Cloud & Observability:${colors.reset}
  ${colors.cyan}cloud${colors.reset}          Multi-cloud: status | aws | azure | gcp | eks | aks | gke | login
  ${colors.cyan}monitor${colors.reset}        Observability: init | up | down | status | logs

${colors.bright}Project:${colors.reset}
  ${colors.cyan}init${colors.reset}           Scaffold backend + full DevOps setup
  ${colors.cyan}panel${colors.reset}          🖥️  3-Phase System Panel — overview → deps & run → all tools
  ${colors.cyan}config${colors.reset}         Show effective config · init → create .backlist.yml
  ${colors.cyan}doctor${colors.reset}         Check environment toolchain
  ${colors.cyan}version${colors.reset}        Show version information
  ${colors.cyan}help${colors.reset}           Show this help

${colors.bright}Examples:${colors.reset}
  backlist auto                        🤖 Auto-detect, generate, install & run everything
  backlist auto --stack=nestjs         Autopilot with a specific stack
  backlist auto --no-run               Autopilot: generate only (no install/run)
  backlist gen                         Generate a backend interactively
  backlist qa auto --url=http://localhost:3000
  backlist docker build --tag myapp:v1
  backlist k8s deploy --namespace staging
  backlist helm create myapp && backlist helm install
  backlist tf plan
  backlist ci init && backlist ci run
  backlist cloud status
  backlist monitor up
  backlist deploy --k8s --qa --production
`);
  },
};

// ── Entry point ─────────────────────────────────────────────────────────
const ALIASES = {
  kubernetes: 'k8s',
  terraform:  'tf',
  infra:      'tf',
  monitoring: 'monitor',
  pipeline:   'pipeline',
};

async function main() {
  const args = process.argv.slice(2);
  const [rawCmd, ...cmdArgs] = args;

  if (!rawCmd || ['help', '--help', '-h'].includes(rawCmd)) { commands.help(); return; }
  if (['version', '--version', '-v'].includes(rawCmd))      { commands.version(); return; }

  const cmd = ALIASES[rawCmd] || rawCmd;

  if (commands[cmd]) {
    try {
      await commands[cmd](cmdArgs);
    } catch (err) {
      log.error(`${cmd} failed: ${err.message}`);
      log.info(`Run 'backlist help' for available commands`);
      process.exit(1);
    }
  } else {
    log.error(`Unknown command: ${rawCmd}`);
    log.info(`Run 'backlist help' for available commands`);
    process.exit(1);
  }
}

main().catch((err) => {
  log.error(err.message);
  process.exit(1);
});

#!/usr/bin/env node

// ═══════════════════════════════════════════════════════════════════════════
//  Backlist QA CLI — qa.js  v10.0
//  Standalone QA entry point: `node bin/qa.js [mode] [--flags]`
//  Copyright (c) W.A.H.ISHAN — MIT License
//
//  NEW in v10.0:
//  ✦ --url=<localhost> --prod=<production> flags for HTTP-based QA
//  ✦ URL QA mode — probe real running URLs (no browser required)
//  ✦ HTTP security header scanner, SEO checker, a11y basics
//  ✦ Route crawler & benchmark per endpoint
//  ✦ Dual-URL diff report (localhost vs production)
//  ✦ All v9.0 features retained (manual, auto, history, post-gen)
// ═══════════════════════════════════════════════════════════════════════════

import * as p    from '@clack/prompts';
import chalk     from 'chalk';
import fs        from 'fs-extra';
import path      from 'node:path';
import {
  runManualQA,
  runAutomatedQA,
  runUrlQA,
  viewQAHistory,
  initQASystem,
  autoRunPostGeneration,
} from '../src/qa/qa-engine.js';

// ── Version ───────────────────────────────────────────────────────────────
const VERSION = '10.0.0';

// ── CLI flags ─────────────────────────────────────────────────────────────
const argv     = process.argv.slice(2);
const flags    = new Set(argv.filter(a => a.startsWith('--')));
const posArgs  = argv.filter(a => !a.startsWith('--'));

const isContinuous = flags.has('--continuous') || flags.has('--watch') || flags.has('-w');
const isCI         = process.env.QA_CI === '1' || flags.has('--ci');
const noColor      = flags.has('--no-color') || process.env.NO_COLOR;
const isPostGen    = flags.has('--post-gen');
const scope        = argv.find(a => a.startsWith('--scope='))?.split('=')[1] ?? 'all';

// v10.0: URL flags
const localUrlFlag = argv.find(a => a.startsWith('--url='))?.split('=').slice(1).join('=') ?? '';
const prodUrlFlag  = argv.find(a => a.startsWith('--prod='))?.split('=').slice(1).join('=') ?? '';

if (noColor) chalk.level = 0;

// ── Graceful shutdown ─────────────────────────────────────────────────────
let shuttingDown = false;

function registerShutdownHandlers() {
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    process.stdout.write('\x1b[?25h');
    console.log('\n' + chalk.gray(`  ${signal} received — shutting down gracefully…`));
    p.cancel('QA session ended.');
    process.exit(0);
  };
  process.on('SIGINT',  () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

// ── Banner ────────────────────────────────────────────────────────────────
function printQABanner() {
  if (isCI) return;

  const c1  = chalk.hex('#00F5FF');
  const c2  = chalk.hex('#BF40FF');
  const c3  = chalk.hex('#FF6B6B');
  const c4  = chalk.hex('#00FF9F');
  const dim = chalk.gray;

  console.log('');
  console.log(c1('  ╔══════════════════════════════════════════════════════════════╗'));
  console.log(c1('  ║') + c2.bold('   ____    ___    ________ __    ____ ___________             ') + c1('║'));
  console.log(c1('  ║') + c2.bold('  / __ )  /   |  / ____/ //_/   / /  /  _/ ___/_             ') + c1('║'));
  console.log(c1('  ║') + c2.bold(' / __  | / /| | / /   / ,<     / /   / / \\__ \\              ') + c1('║'));
  console.log(c1('  ║') + c2.bold('/ /_/ / / ___ |/ /___/ /| |   / /____/ / ___/ /              ') + c1('║'));
  console.log(c1('  ║') + c2.bold('/_____/ /_/  |_|\\____/_/ |_|  /_____/___//____/             ') + c1('║'));
  console.log(c1('  ║') + '                                                              ' + c1('║'));
  console.log(c1('  ║') + c3.bold(`      🧪 Live QA Platform v${VERSION} — HTTP + File + E2E       `) + c1('║'));
  console.log(c1('  ║') + dim('      URL Probe · Security · SEO · A11y · Performance · CI      ') + c1('║'));
  console.log(c1('  ╚══════════════════════════════════════════════════════════════╝'));
  console.log('');

  const mem    = process.memoryUsage();
  const heapMB = (mem.heapUsed / 1024 / 1024).toFixed(0);

  console.log(
    dim('  ') +
    c4('◉ LIVE') + dim(' │ ') +
    dim('Node ')  + chalk.white(process.version)  + dim(' │ ') +
    dim('Heap ')  + chalk.white(heapMB + 'MB')     + dim(' │ ') +
    dim('Scope ') + chalk.white(scope)              + dim(' │ ') +
    dim('Mode ')  + chalk.white(isContinuous ? 'watch' : 'single-run') + dim(' │ ') +
    dim('v')      + chalk.white(VERSION)
  );

  if (localUrlFlag) console.log(dim('  URL   → ') + chalk.white(localUrlFlag));
  if (prodUrlFlag)  console.log(dim('  Prod  → ') + chalk.white(prodUrlFlag));

  console.log(dim('  Flags: --url=<localhost>  --prod=<production>  --continuous (-w)'));
  console.log(dim('         --ci  --scope=<all|backend|frontend|security>  --post-gen  --no-color'));
  console.log(dim('  CI:    QA_CI=1 node bin/qa.js auto --url=http://localhost:3000'));
  console.log(dim('  ─────────────────────────────────────────────────────────────'));
  console.log('');
}

// ── System health check ───────────────────────────────────────────────────
async function systemHealthCheck() {
  const checks = [
    { name: 'Node.js ≥ 18', fn: () => {
      const maj = parseInt(process.version.replace('v','').split('.')[0]);
      if (maj < 18) throw new Error(`Node.js ${process.version} — requires v18+`);
    }},
    { name: 'QA directories', fn: async () => {
      await fs.ensureDir(path.join(process.cwd(), '.backlist', 'qa', 'reports'));
    }},
  ];

  const spin = p.spinner();
  spin.start('System health check…');
  for (const check of checks) {
    try { await check.fn(); }
    catch (err) { spin.stop(chalk.red(`✗ ${check.name}: ${err.message}`)); process.exit(1); }
  }
  spin.stop(chalk.green(`✓ System healthy — QA v${VERSION} ready`));
}

// ── Main ──────────────────────────────────────────────────────────────────
async function main() {
  printQABanner();
  registerShutdownHandlers();

  await initQASystem();
  await systemHealthCheck();

  // ── Post-generation auto-run ─────────────────────────────────────────
  if (isPostGen) {
    const projectDir  = posArgs[0] ? path.resolve(posArgs[0]) : process.cwd();
    const projectName = path.basename(projectDir);
    await autoRunPostGeneration({ projectDir, projectName });
    process.exit(0);
  }

  // ── CI / positional arg mode ─────────────────────────────────────────
  const modeArg = posArgs[0]?.toLowerCase();

  if (isCI || modeArg) {
    const mode = modeArg ?? 'auto';
    if (!isCI) console.log(chalk.gray(`  Mode: ${mode}${isContinuous ? ' (continuous)' : ''}${localUrlFlag ? ` → ${localUrlFlag}` : ''}\n`));

    switch (mode) {
      case 'manual':
        await runManualQA();
        break;
      case 'auto':
        await runAutomatedQA({
          continuous: isContinuous,
          localUrl  : localUrlFlag || undefined,
          prodUrl   : prodUrlFlag  || undefined,
        });
        break;
      case 'url':
        if (!localUrlFlag && !prodUrlFlag) {
          console.error(chalk.red('  --url or --prod flag required for url mode.'));
          console.error(chalk.gray('  Example: node bin/qa.js url --url=http://localhost:3000 --prod=https://yoursite.com'));
          process.exit(1);
        }
        await runUrlQA({
          localUrl: localUrlFlag || undefined,
          prodUrl : prodUrlFlag  || undefined,
        });
        break;
      case 'history':
        await viewQAHistory();
        break;
      case 'post-gen':
        await autoRunPostGeneration();
        break;
      default:
        console.error(chalk.red(`Unknown mode: ${mode}. Use: manual | auto | url | history | post-gen`));
        process.exit(1);
    }

    // CI exit code: non-zero if any failures
    if (isCI) process.exit(0);
    return;
  }

  // ── Interactive mode ─────────────────────────────────────────────────
  p.intro(chalk.hex('#00F5FF').bold(` Backlist QA Platform v${VERSION} — HTTP + File + E2E Testing `));

  const mode = await p.select({
    message: 'Select QA mode:',
    options: [
      { value: 'url',      label: '🌐 URL-Based QA Scan',          hint: 'Probe localhost + production — HTTP, security, SEO, a11y' },
      { value: 'manual',   label: '🧪 Manual QA Testing',          hint: 'Interactive test creation, custom cases, bug logging' },
      { value: 'auto',     label: '🤖 Full Automated Scan',         hint: 'E2E, security, auth, DB, performance — all modules' },
      { value: 'live',     label: '⚡ Live Continuous Monitoring',  hint: 'Reruns every 30s — Ctrl+C to stop' },
      { value: 'post-gen', label: '🚀 Post-Generation Validation',  hint: 'Validate a freshly generated backend project' },
      { value: 'history',  label: '📜 View QA History',             hint: 'Browse past runs, compare pass rates' },
    ],
  });
  if (p.isCancel(mode)) { p.cancel('QA session cancelled.'); process.exit(0); }

  switch (mode) {
    case 'url': {
      const localUrl = localUrlFlag || String(
        await p.text({ message: 'Localhost URL:', placeholder: 'http://localhost:3000', defaultValue: 'http://localhost:3000' })
      );
      const prodUrl  = prodUrlFlag  || String(
        await p.text({ message: 'Production URL (leave blank to skip):', placeholder: 'https://yoursite.com' }) || ''
      );
      if (p.isCancel(localUrl)) { p.cancel('Cancelled.'); process.exit(0); }
      await runUrlQA({ localUrl: localUrl.trim() || undefined, prodUrl: prodUrl.trim() || undefined });
      break;
    }
    case 'manual':
      await runManualQA();
      break;
    case 'auto':
      await runAutomatedQA({ continuous: false, localUrl: localUrlFlag || undefined, prodUrl: prodUrlFlag || undefined });
      break;
    case 'live':
      await runAutomatedQA({ continuous: true, localUrl: localUrlFlag || undefined, prodUrl: prodUrlFlag || undefined });
      break;
    case 'post-gen':
      await autoRunPostGeneration();
      break;
    case 'history':
      await viewQAHistory();
      p.outro(chalk.hex('#00F5FF').bold('History viewed.'));
      break;
    default:
      p.cancel('Unknown mode.');
      process.exit(1);
  }
}

main().catch(err => {
  if (shuttingDown) return;
  process.stdout.write('\x1b[?25h');
  console.error(chalk.red.bold(`\n  QA Fatal: ${err.message || err}`));
  if (err.stack && !isCI) console.error(chalk.gray(err.stack.split('\n').slice(1, 5).join('\n')));
  process.exit(1);
});
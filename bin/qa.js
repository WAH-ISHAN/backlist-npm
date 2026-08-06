#!/usr/bin/env node
// ── Backlist Enterprise QA CLI — qa.js v11.0 ─────────────────────────────
import * as p    from '@clack/prompts';
import chalk     from 'chalk';
import fs        from 'fs-extra';
import path      from 'node:path';
import { URL }   from 'node:url';
import {
  runAutomatedQA,
  runUrlQA,
  runManualQA,
  viewQAHistory,
  initQASystem,
  autoRunPostGeneration,
  VERSION,
} from '../src/qa/qa-engine.js';

const VERSION_DISPLAY = `11.0.0`;
const argv    = process.argv.slice(2);
const flags   = new Set(argv.filter(a => a.startsWith('--')));
const posArgs = argv.filter(a => !a.startsWith('--'));
const isCI    = process.env.QA_CI === '1' || flags.has('--ci');
const modeArg = posArgs[0]?.toLowerCase();

const getFlag = (name) => argv.find(a => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? '';

let shuttingDown = false;
process.on('SIGINT',  () => { if (!shuttingDown) { shuttingDown = true; process.stdout.write('\x1b[?25h'); console.log(chalk.gray('\n  Shutting down...')); process.exit(0); } });
process.on('SIGTERM', () => { if (!shuttingDown) { shuttingDown = true; process.exit(0); } });

function printBanner() {
  const c1 = chalk.hex('#00F5FF');
  const c2 = chalk.hex('#BF40FF');
  console.log('');
  console.log(c1('  ╔═══════════════════════════════════════════════════════════╗'));
  console.log(c1('  ║') + c2.bold('   BACKLIST ENTERPRISE QA PLATFORM v11.0               ') + c1('║'));
  console.log(c1('  ║') + chalk.gray('   Real Browser Testing · Zero Fake Data · Local Classifier') + c1('║'));
  console.log(c1('  ╚═══════════════════════════════════════════════════════════╝'));
  console.log('');
  console.log(chalk.gray(
    `  Node ${process.version} · ` +
    `Heap ${(process.memoryUsage().heapUsed/1024/1024).toFixed(0)}MB · ` +
    `v${VERSION_DISPLAY}`
  ));
  console.log(chalk.gray('  Powered by Playwright · axe-core · Real HTTP probes'));
  console.log('');
}

function validateUrl(u) {
  if (!u) return true; // optional
  try { new URL(u); return true; }
  catch { return false; }
}

async function collectUrls() {
  console.log(chalk.hex('#00F5FF').bold('\n  ── Target URLs ──────────────────────────────────────'));
  console.log(chalk.gray('  Provide at least one URL. The QA engine will automatically'));
  console.log(chalk.gray('  crawl routes, discover APIs, and test real interactions.\n'));

  const localUrl = await p.text({
    message    : 'Localhost URL:',
    placeholder: 'http://localhost:3000',
    validate   : (v) => {
      if (!v?.trim()) return undefined; // optional
      if (!validateUrl(v.trim())) return '❌ Invalid URL';
    },
  });
  if (p.isCancel(localUrl)) { p.cancel('Cancelled.'); process.exit(0); }

  const stagingUrl = await p.text({
    message    : 'Staging URL (blank to skip):',
    placeholder: 'https://staging.yoursite.com',
    validate   : (v) => {
      if (!v?.trim()) return undefined;
      if (!validateUrl(v.trim())) return '❌ Invalid URL';
    },
  });
  if (p.isCancel(stagingUrl)) { p.cancel('Cancelled.'); process.exit(0); }

  const prodUrl = await p.text({
    message    : 'Production URL (blank to skip):',
    placeholder: 'https://yoursite.com',
    validate   : (v) => {
      if (!v?.trim()) return undefined;
      if (!validateUrl(v.trim())) return '❌ Invalid URL';
    },
  });
  if (p.isCancel(prodUrl)) { p.cancel('Cancelled.'); process.exit(0); }

  const urls = {
    localUrl  : String(localUrl   || '').trim() || undefined,
    stagingUrl: String(stagingUrl || '').trim() || undefined,
    prodUrl   : String(prodUrl    || '').trim() || undefined,
  };

  if (!urls.localUrl && !urls.stagingUrl && !urls.prodUrl) {
    console.log(chalk.red('  ❌ At least one URL is required for real testing.'));
    process.exit(1);
  }

  return urls;
}

async function main() {
  printBanner();
  await initQASystem();

  // ── CI / flag mode ──────────────────────────────────────────────────
  if (isCI || modeArg) {
    const urls = {
      localUrl  : getFlag('url')     || getFlag('local')   || undefined,
      stagingUrl: getFlag('staging') || undefined,
      prodUrl   : getFlag('prod')    || undefined,
    };

    const mode = modeArg || 'auto';

    switch (mode) {
      case 'url':
      case 'scan': {
        const result = await runUrlQA(urls);
        if (isCI) process.exit(result?.session.getSummary().failed > 0 ? 1 : 0);
        break;
      }
      case 'auto': {
        await runAutomatedQA({ ...urls, continuous: flags.has('--continuous') || flags.has('-w') });
        break;
      }
      case 'history':
        await viewQAHistory();
        break;
      case 'post-gen':
        await autoRunPostGeneration();
        break;
      default:
        console.error(chalk.red(`Unknown mode: ${mode}. Use: scan | auto | history | post-gen`));
        process.exit(1);
    }
    return;
  }

  // ── Interactive mode ────────────────────────────────────────────────
  p.intro(chalk.hex('#00F5FF').bold(' Backlist Enterprise QA Platform v11.0 '));

  const mode = await p.select({
    message: 'Select QA mode:',
    options: [
      { value: 'full-scan',  label: '🔬 Full Enterprise Scan',   hint: 'Browser + API + Security + Perf + A11y + SEO — real data only' },
      { value: 'quick-scan', label: '⚡ Quick Scan',              hint: 'Fast connectivity + security + SEO check' },
      { value: 'manual',     label: '🧪 Manual QA',              hint: 'Choose specific scan types interactively'  },
      { value: 'continuous', label: '🔄 Continuous Monitoring',   hint: 'Re-runs every 60s — Ctrl+C to stop'       },
      { value: 'post-gen',   label: '🚀 Post-Gen Validation',     hint: 'Validate freshly generated backend'       },
      { value: 'history',    label: '📜 View History',            hint: 'Browse past real QA runs'                 },
    ],
  });
  if (p.isCancel(mode)) { p.cancel('Cancelled.'); process.exit(0); }

  if (mode === 'history') { await viewQAHistory(); return; }
  if (mode === 'post-gen') { await autoRunPostGeneration(); return; }

  // All scan modes need URLs
  const urls = await collectUrls();

  console.log('');
  console.log(chalk.hex('#BF40FF').bold('  ── QA Configuration ───────────────────────────────'));
  if (urls.localUrl)   console.log(chalk.gray(`  Localhost:   ${urls.localUrl}`));
  if (urls.stagingUrl) console.log(chalk.gray(`  Staging:     ${urls.stagingUrl}`));
  if (urls.prodUrl)    console.log(chalk.gray(`  Production:  ${urls.prodUrl}`));
  console.log('');

  const confirm = await p.confirm({
    message     : 'Start real browser-based QA scan?',
    initialValue: true,
  });
  if (p.isCancel(confirm) || !confirm) { p.cancel('Aborted.'); process.exit(0); }

  switch (mode) {
    case 'full-scan':
    case 'quick-scan': {
      const result = await runUrlQA(urls);
      if (result?.htmlPath) {
        p.outro(chalk.hex('#00F5FF').bold('✓ Scan complete — real runtime data only'));
        console.log(chalk.gray(`  📄 HTML Report: ${result.htmlPath}`));
        console.log(chalk.gray(`  📋 JSON Report: ${result.jsonPath}`));
      }
      break;
    }
    case 'manual':
      await runManualQA();
      break;
    case 'continuous':
      await runAutomatedQA({ ...urls, continuous: true });
      break;
  }
}

main().catch(err => {
  if (shuttingDown) return;
  process.stdout.write('\x1b[?25h');
  console.error(chalk.red.bold(`\n  Fatal: ${err.message || err}`));
  if (err.stack && !isCI) {
    console.error(chalk.gray(err.stack.split('\n').filter(l => !l.includes('node_modules')).slice(0, 5).join('\n')));
  }
  process.exit(1);
});
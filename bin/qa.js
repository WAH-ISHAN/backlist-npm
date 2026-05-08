// ═══════════════════════════════════════════════════════════════════════════
//  Backlist QA CLI — qa.js
//  Standalone QA entry point: `node bin/qa.js`
//  Copyright (c) W.A.H.ISHAN — MIT License
// ═══════════════════════════════════════════════════════════════════════════

#!/usr/bin/env node

import * as p from '@clack/prompts';
import chalk from 'chalk';
import { runManualQA, runAutomatedQA, viewQAHistory, initQASystem } from '../src/qa/qa-engine.js';

// ── QA Banner ────────────────────────────────────────────────────────────
function printQABanner() {
  const c1 = chalk.hex('#00F5FF');
  const c2 = chalk.hex('#BF40FF');
  const c3 = chalk.hex('#FF6B6B');
  const dim = chalk.gray;

  console.log('');
  console.log(c1('  ╔══════════════════════════════════════════════════════════════╗'));
  console.log(c1('  ║') + c2.bold('   ____  ___    ______ ____ ______________  _   ________     ') + c1('║'));
  console.log(c1('  ║') + c2.bold('  / __ )/   |  / ____// //_// /  _/ ___/  / | / / ____/     ') + c1('║'));
  console.log(c1('  ║') + c2.bold(' / __  / /| | / /    / ,<  / // /\\__ \\  /  |/ / / __       ') + c1('║'));
  console.log(c1('  ║') + c2.bold('/ /_/ / ___ |/ /___ / /| |/ /___/__ /_ / /|  / /_/ /        ') + c1('║'));
  console.log(c1('  ║') + c2.bold('/_____/_/  |_|\\____//_/ |_/_//____/___//_/ |_/\\____/        ') + c1('║'));
  console.log(c1('  ║') + '                                                              ' + c1('║'));
  console.log(c1('  ║') + c3.bold('         🧪 QA Testing System — Manual & Automated 🤖        ') + c1('║'));
  console.log(c1('  ║') + dim('          Bug Reports · Test Suites · HTML/JSON Export         ') + c1('║'));
  console.log(c1('  ╚══════════════════════════════════════════════════════════════╝'));
  console.log('');
  console.log(dim('  Part of create-backlist v7.0 — Polyglot Backend Engine'));
  console.log(dim('  ─────────────────────────────────────────────────────────────'));
  console.log('');
}

// ── Main QA CLI ──────────────────────────────────────────────────────────
async function main() {
  printQABanner();
  await initQASystem();

  p.intro(chalk.hex('#00F5FF').bold(' Backlist QA — Testing & Quality Assurance '));

  const mode = await p.select({
    message: 'Select QA mode:',
    options: [
      {
        value: 'manual',
        label: '🧪 Manual QA Testing',
        hint: 'Interactive — create, execute & track test cases with bug reports',
      },
      {
        value: 'auto',
        label: '🤖 Automated QA Testing',
        hint: 'One-time run — test suites against your project',
      },
      {
        value: 'auto-continuous',
        label: '⚡ Live Continuous Automated QA',
        hint: 'Runs every 30s — real-time monitoring',
      },
      {
        value: 'history',
        label: '📜 View QA History',
        hint: 'See past QA run summaries',
      },
    ],
  });

  if (p.isCancel(mode)) {
    p.cancel('QA session cancelled.');
    process.exit(0);
  }

  switch (mode) {
    case 'manual':
      await runManualQA();
      break;

    case 'auto':
      await runAutomatedQA({ continuous: false });
      break;

    case 'auto-continuous':
      await runAutomatedQA({ continuous: true });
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

main().catch((err) => {
  console.error(chalk.red.bold(`\n  QA Error: ${err.message || err}`));
  if (err.stack) console.error(chalk.gray(err.stack));
  process.exit(1);
});

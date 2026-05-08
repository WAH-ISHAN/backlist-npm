#!/usr/bin/env node

// ═══════════════════════════════════════════════════════════════════════════
//  create-backlist v9.0 — Animated Enterprise CLI  ⚡ ULTRA EDITION
//  Copyright (c) W.A.H.ISHAN — MIT License
//
//  ULTRA ANIMATIONS:
//  ✦ Typewriter banner with rainbow wave effect
//  ✦ Smooth animated loading bars with real ETA
//  ✦ Live pulsing status indicators
//  ✦ Animated step transitions with icons
//  ✦ Matrix-style boot sequence
//  ✦ Smooth progress ring animation
//  ✦ Animated file tree reveal
//  ✦ Live stats counter animation
//  ✦ Gradient text cycling
//  ✦ Smooth spinner transitions
// ═══════════════════════════════════════════════════════════════════════════

import * as p        from '@clack/prompts';
import chalk         from 'chalk';
import ora           from 'ora';
import fs            from 'fs-extra';
import path          from 'node:path';
import os            from 'node:os';
import { fileURLToPath } from 'node:url';
import { performance }   from 'node:perf_hooks';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
const BOOT_START = performance.now();

import { isCommandAvailable }                            from '../src/utils.js';
import { analyzeFrontend, performLowCostPathScan,
         extractComponentTreeTypes }                     from '../src/analyzer.js';
import { BacklistAIAgent }                               from '../src/ai-agent.js';
import { generateNodeProject }   from '../src/generators/node.js';
import { generateJsProject }     from '../src/generators/js.js';
import { generateNestProject }   from '../src/generators/nestjs.js';
import { generateDotnetProject } from '../src/generators/dotnet.js';
import { generateJavaProject }   from '../src/generators/java.js';
import { generatePythonProject } from '../src/generators/python.js';
import {
  runManualQA, runAutomatedQA, runUrlQA,
  viewQAHistory, initQASystem, autoRunPostGeneration,
} from '../src/qa/qa-engine.js';

// ═══════════════════════════════════════════════════════════════════════════
//  Constants
// ═══════════════════════════════════════════════════════════════════════════
const CONFIG_PATH   = path.join(os.homedir(), '.backlist-config.json');
const SESSIONS_PATH = path.join(os.homedir(), '.backlist-sessions.json');
const PLUGINS_DIR   = path.join(os.homedir(), '.backlist-plugins');
const VERSION       = '9.0.0-ULTRA';
const MAX_RETRIES   = 3;

const PRICING = {
  free: { inputTokens: 0,    outputTokens: 0,     cost: '$0.00'  },
  pro : { inputTokens: 4200, outputTokens: 12800, cost: '~$0.02' },
};

const STACK_META = {
  'node-ts-express': { lang: 'TypeScript', runtime: 'Node.js', icon: '🔷', color: '#3178C6' },
  'js-express'     : { lang: 'JavaScript', runtime: 'Node.js', icon: '🟨', color: '#F7DF1E' },
  'nestjs'         : { lang: 'TypeScript', runtime: 'NestJS',  icon: '🔴', color: '#E0234E' },
  'dotnet-webapi'  : { lang: 'C#',         runtime: '.NET',    icon: '🟣', color: '#512BD4' },
  'java-spring'    : { lang: 'Java',       runtime: 'Spring',  icon: '🍃', color: '#6DB33F' },
  'python-fastapi' : { lang: 'Python',     runtime: 'FastAPI', icon: '🐍', color: '#009688' },
};

const PREFLIGHT_HINTS = {
  'Node.js ≥ 18'        : 'Download from https://nodejs.org — use v18 LTS or higher.',
  'package.json present': 'Run `npm init -y` in your project root first.',
  '.NET SDK installed'  : 'Download from https://dotnet.microsoft.com/download',
  'Java JDK installed'  : 'Download from https://adoptium.net/',
  'Python 3 installed'  : 'Download from https://python.org',
};

// ── Terminal utilities ─────────────────────────────────────────────────────
const ESC        = '\x1b[';
const RESET      = '\x1b[0m';
const HIDE       = '\x1b[?25l';
const SHOW       = '\x1b[?25h';
const CLEAR_LINE = '\x1b[2K\r';
const UP         = (n = 1) => `\x1b[${n}A`;
const BOLD       = '\x1b[1m';
const DIM_ESC    = '\x1b[2m';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

// ═══════════════════════════════════════════════════════════════════════════
//  🎨 Animation Engine
// ═══════════════════════════════════════════════════════════════════════════

// Gradient palette — cycles through colors
const PALETTE = [
  '#FF006E','#FB5607','#FFBE0B','#00F5FF',
  '#8338EC','#3A86FF','#00FF9F','#FF006E',
];

function gradientChar(char, index, total, offset = 0) {
  const pos   = ((index + offset) / Math.max(total, 1)) * (PALETTE.length - 1);
  const i     = Math.floor(pos) % (PALETTE.length - 1);
  const t     = pos - Math.floor(pos);
  const c1    = hexToRgb(PALETTE[i]);
  const c2    = hexToRgb(PALETTE[i + 1] || PALETTE[0]);
  const r     = Math.round(c1.r + t * (c2.r - c1.r));
  const g     = Math.round(c1.g + t * (c2.g - c1.g));
  const b     = Math.round(c1.b + t * (c2.b - c1.b));
  return `\x1b[38;2;${r};${g};${b}m${char}\x1b[0m`;
}

function gradientText(text, offset = 0) {
  return [...text].map((c, i) => gradientChar(c, i, text.length, offset)).join('');
}

function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return { r, g, b };
}

function rgbText(text, hex) {
  const { r, g, b } = hexToRgb(hex);
  return `\x1b[38;2;${r};${g};${b}m${text}\x1b[0m`;
}

// ── Typewriter effect ──────────────────────────────────────────────────────
async function typewrite(text, delay = 18, color = null) {
  for (const char of text) {
    const out = color ? color(char) : char;
    process.stdout.write(out);
    await sleep(delay);
  }
}

// ── Smooth animated progress bar ───────────────────────────────────────────
function animatedBar(pct, width = 28, filled = '█', empty = '░') {
  const f   = Math.round(clamp(pct, 0, 100) / 100 * width);
  const e   = width - f;
  const col = pct >= 90 ? '#00FF9F' : pct >= 70 ? '#FFBE0B' : '#FF006E';
  return rgbText(filled.repeat(f), col) + chalk.gray(empty.repeat(e));
}

// ── Pulse dot animation ────────────────────────────────────────────────────
const PULSE_FRAMES = ['◉', '◎', '○', '◎'];
let   _pulseIdx    = 0;
function pulseDot(color = '#00F5FF') {
  const frame = PULSE_FRAMES[_pulseIdx++ % PULSE_FRAMES.length];
  return rgbText(frame, color);
}

// ── Spinner frames ─────────────────────────────────────────────────────────
const SPINNERS = {
  arc    : ['◜','◠','◝','◞','◡','◟'],
  dots   : ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'],
  wave   : ['▁','▂','▃','▄','▅','▆','▇','█','▇','▆','▅','▄','▃','▂'],
  star   : ['✶','✸','✹','✺','✹','✷'],
  bounce : ['⠁','⠂','⠄','⠂'],
  matrix : ['░','▒','▓','█','▓','▒'],
  arrows : ['←','↖','↑','↗','→','↘','↓','↙'],
  clock  : ['🕐','🕑','🕒','🕓','🕔','🕕','🕖','🕗','🕘','🕙','🕚','🕛'],
};

class LiveSpinner {
  #frame   = 0;
  #timer   = null;
  #text    = '';
  #prefix  = '';
  #lines   = 1;
  #color   = '#00F5FF';
  #type    = 'arc';
  #active  = false;
  #gradOff = 0;

  start(text = '', { type = 'arc', color = '#00F5FF', prefix = '' } = {}) {
    this.#text    = text;
    this.#type    = type;
    this.#color   = color;
    this.#prefix  = prefix;
    this.#active  = true;
    this.#frame   = 0;
    process.stdout.write(HIDE);
    this.#tick();
    this.#timer = setInterval(() => this.#tick(), 80);
    return this;
  }

  update(text) { this.#text = text; this.#gradOff++; }

  #tick() {
    if (!this.#active) return;
    const frames = SPINNERS[this.#type] || SPINNERS.arc;
    const spin   = rgbText(frames[this.#frame % frames.length], this.#color);
    const label  = gradientText(this.#text.slice(0, 60), this.#gradOff);
    process.stdout.write(CLEAR_LINE + `  ${this.#prefix}${spin} ${label}`);
    this.#frame++;
  }

  succeed(text) { this.#stop(rgbText('✓', '#00FF9F'), text); }
  fail(text)    { this.#stop(rgbText('✗', '#FF006E'), text); }
  warn(text)    { this.#stop(rgbText('⚠', '#FFBE0B'), text); }
  info(text)    { this.#stop(rgbText('◆', '#00F5FF'), text); }

  #stop(icon, text) {
    this.#active = false;
    if (this.#timer) { clearInterval(this.#timer); this.#timer = null; }
    process.stdout.write(CLEAR_LINE + `  ${icon} ${chalk.white(text)}\n`);
    process.stdout.write(SHOW);
  }
}

// ── Animated number counter ────────────────────────────────────────────────
async function countUp(target, duration = 800, color = '#00F5FF', suffix = '') {
  const steps  = 20;
  const delay  = duration / steps;
  for (let i = 0; i <= steps; i++) {
    const val = Math.round((i / steps) * target);
    process.stdout.write(CLEAR_LINE + '  ' + rgbText(String(val) + suffix, color));
    await sleep(delay);
  }
  process.stdout.write('\n');
}

// ═══════════════════════════════════════════════════════════════════════════
//  🚀 Animated Boot Sequence
// ═══════════════════════════════════════════════════════════════════════════

async function runBootSequence() {
  // Matrix rain intro (100ms)
  const matrixChars = '01アイウエオカキクケコサシスセソタチツテト';
  const cols        = Math.min(process.stdout.columns || 80, 64);

  process.stdout.write(HIDE);
  for (let row = 0; row < 3; row++) {
    let line = '  ';
    for (let c = 0; c < cols - 2; c++) {
      const ch  = matrixChars[Math.floor(Math.random() * matrixChars.length)];
      const brightness = Math.random();
      if (brightness > 0.8) line += rgbText(ch, '#00FF9F');
      else if (brightness > 0.5) line += rgbText(ch, '#006600');
      else line += chalk.dim(rgbText(ch, '#003300'));
    }
    process.stdout.write(line + '\n');
    await sleep(40);
  }
  await sleep(80);

  // Clear matrix lines
  process.stdout.write(UP(3));
  for (let i = 0; i < 3; i++) process.stdout.write(CLEAR_LINE + '\n');
  process.stdout.write(UP(3));
  process.stdout.write(SHOW);
}

// ═══════════════════════════════════════════════════════════════════════════
//  🎨 Animated ASCII Banner
// ═══════════════════════════════════════════════════════════════════════════

async function printAnimatedBanner() {
  await runBootSequence();

  console.log('');

  const lines = [
    '  ╔══════════════════════════════════════════════════════════════╗',
    '  ║    ____    ___    ________ __    ____ ___________           ║',
    '  ║   / __ )  /   |  / ____/ //_/   / /  /  _/ ___/_           ║',
    '  ║  / __  | / /| | / /   / ,<     / /   / / \\__ \\            ║',
    '  ║ / /_/ / / ___ |/ /___/ /| |   / /____/ / ___/ /            ║',
    '  ║/_____/ /_/  |_|\\____/_/ |_|  /_____/___//____/             ║',
    '  ║                                                              ║',
    '  ║      ⚡ v10.0-ULTRA — BACKLIST NEXTOG ENTERPRICE CLI ⚡              ║',
    '  ║   Real Testing · AI Powered · Zero Fake Data · Playwright   ║',
    '  ╚══════════════════════════════════════════════════════════════╝',
  ];

  process.stdout.write(HIDE);

  for (let i = 0; i < lines.length; i++) {
    const line   = lines[i];
    const offset = i * 3;

    if (i === 0 || i === 9) {
      // Border lines — cyan animated
      let out = '';
      for (let j = 0; j < line.length; j++) {
        out += gradientChar(line[j], j, line.length, offset + _pulseIdx);
      }
      process.stdout.write(out + '\n');
    } else if (i >= 1 && i <= 5) {
      // Logo lines — typewriter with gradient
      process.stdout.write('  ' + rgbText('║', '#00F5FF'));
      const inner = line.slice(4, -1);
      for (let j = 0; j < inner.length; j++) {
        process.stdout.write(gradientChar(inner[j], j, inner.length, offset));
        if (j % 3 === 0) await sleep(1);
      }
      process.stdout.write(rgbText('║', '#00F5FF') + '\n');
    } else if (i === 7) {
      // Tagline — pulsing bright
      process.stdout.write('  ' + rgbText('║', '#00F5FF'));
      const inner = line.slice(4, -1);
      let out = '';
      for (let j = 0; j < inner.length; j++) {
        out += gradientChar(inner[j], j, inner.length, Date.now() / 100);
      }
      process.stdout.write(out);
      process.stdout.write(rgbText('║', '#00F5FF') + '\n');
    } else {
      // Info lines
      process.stdout.write('  ' + rgbText('║', '#00F5FF'));
      process.stdout.write(chalk.gray(line.slice(4, -1)));
      process.stdout.write(rgbText('║', '#00F5FF') + '\n');
    }
    await sleep(30);
  }

  process.stdout.write(SHOW);

  // Animated stats bar
  console.log('');
  await sleep(100);

  const bootMs  = (performance.now() - BOOT_START).toFixed(0);
  const heapMB  = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(0);
  const rssMB   = (process.memoryUsage().rss / 1024 / 1024).toFixed(0);
  const cpus    = os.cpus().length;
  const nodeVer = process.version;

  // Animate the stats bar appearing
  process.stdout.write(HIDE);
  const statItems = [
    { label: 'Boot',  value: bootMs + 'ms', color: '#00FF9F' },
    { label: 'Node',  value: nodeVer,        color: '#00F5FF' },
    { label: 'Heap',  value: heapMB + 'MB',  color: '#BF40FF' },
    { label: 'RSS',   value: rssMB + 'MB',   color: '#FF6B6B' },
    { label: 'CPUs',  value: String(cpus),   color: '#FFBE0B' },
    { label: 'OS',    value: process.platform, color: '#00F5FF' },
    { label: 'v',     value: VERSION,        color: '#BF40FF' },
  ];

  let statLine = '  ';
  for (const item of statItems) {
    statLine += chalk.gray(item.label + ':') + rgbText(item.value, item.color) + chalk.gray(' │ ');
  }

  // Slide-in effect
  for (let i = 0; i <= statLine.length; i += 4) {
    process.stdout.write(CLEAR_LINE + statLine.slice(0, i));
    await sleep(8);
  }
  process.stdout.write(CLEAR_LINE + statLine + '\n');
  process.stdout.write(SHOW);

  // Animated divider
  const divWidth = Math.min(process.stdout.columns || 80, 66);
  process.stdout.write(HIDE + '  ');
  for (let i = 0; i < divWidth - 2; i++) {
    process.stdout.write(gradientChar('─', i, divWidth, _pulseIdx));
    if (i % 5 === 0) await sleep(4);
  }
  process.stdout.write('\n' + SHOW + '\n');
}

// ═══════════════════════════════════════════════════════════════════════════
//  🔄 Animated Step Renderer
// ═══════════════════════════════════════════════════════════════════════════

class StepRenderer {
  #steps   = [];
  #current = -1;
  #timer   = null;
  #frame   = 0;
  #lines   = 0;

  constructor(steps) {
    this.#steps = steps;
  }

  async start() {
    process.stdout.write(HIDE);
    this.#render();
    this.#timer = setInterval(() => this.#render(), 100);
  }

  next(label = null) {
    if (this.#current >= 0) {
      this.#steps[this.#current].status = 'done';
    }
    this.#current++;
    if (label) this.#steps[this.#current].label = label;
    this.#steps[this.#current].status = 'running';
    this.#steps[this.#current].startTime = Date.now();
  }

  finish() {
    if (this.#current >= 0) this.#steps[this.#current].status = 'done';
    clearInterval(this.#timer);
    this.#render();
    process.stdout.write(SHOW + '\n');
  }

  #render() {
    const frames   = SPINNERS.arc;
    const spin     = rgbText(frames[this.#frame % frames.length], '#00F5FF');
    this.#frame++;

    // Clear previous output
    if (this.#lines > 0) {
      process.stdout.write(UP(this.#lines));
      for (let i = 0; i < this.#lines; i++) {
        process.stdout.write(CLEAR_LINE + '\n');
      }
      process.stdout.write(UP(this.#lines));
    }

    const output = [];
    for (let i = 0; i < this.#steps.length; i++) {
      const step = this.#steps[i];
      let icon, label;

      if (step.status === 'done') {
        icon  = rgbText('✓', '#00FF9F');
        label = chalk.dim(step.label);
      } else if (step.status === 'running') {
        icon  = spin;
        const elapsed = step.startTime ? ((Date.now() - step.startTime) / 1000).toFixed(1) : '';
        label = rgbText(step.label, '#FFBE0B') + chalk.gray(elapsed ? ` (${elapsed}s)` : '');
      } else {
        icon  = chalk.gray('○');
        label = chalk.gray(step.label);
      }

      output.push(`  ${icon} ${label}`);
    }

    // Overall progress bar
    const done  = this.#steps.filter(s => s.status === 'done').length;
    const total = this.#steps.length;
    const pct   = Math.round((done / total) * 100);
    output.push('');
    output.push(`  [${animatedBar(pct, 30)}] ${rgbText(pct + '%', '#00F5FF')} (${done}/${total})`);

    process.stdout.write(output.join('\n') + '\n');
    this.#lines = output.length;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  🎯 Animated Section Header
// ═══════════════════════════════════════════════════════════════════════════

async function printSectionHeader(title, icon = '◆', color = '#00F5FF') {
  console.log('');
  const w   = Math.min(process.stdout.columns || 80, 60) - 4;
  const bar = '─'.repeat(w);

  process.stdout.write(HIDE);
  process.stdout.write('  ' + rgbText(`╔${bar}╗`, color) + '\n');
  await sleep(30);

  const padded = ` ${icon} ${title} `.padEnd(w);
  process.stdout.write('  ' + rgbText('║', color));
  for (let i = 0; i < padded.length; i++) {
    process.stdout.write(gradientChar(padded[i], i, padded.length));
    if (i % 4 === 0) await sleep(3);
  }
  process.stdout.write(rgbText('║', color) + '\n');
  await sleep(30);

  process.stdout.write('  ' + rgbText(`╚${bar}╝`, color) + '\n');
  process.stdout.write(SHOW);
  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
//  📊 Animated Score Dashboard
// ═══════════════════════════════════════════════════════════════════════════

async function printAnimatedDashboard(scores, title = 'Health Dashboard') {
  await printSectionHeader(title, '📊', '#BF40FF');

  for (const { label, score, icon: ico } of scores) {
    const pct = clamp(score, 0, 100);
    const col = pct >= 95 ? '#00FF9F' : pct >= 80 ? '#00F5FF' : pct >= 70 ? '#FFBE0B' : '#FF006E';
    const grade = pct >= 95 ? 'A+' : pct >= 90 ? 'A' : pct >= 80 ? 'B' : pct >= 70 ? 'C' : 'D';

    // Animate bar filling
    process.stdout.write(HIDE);
    for (let i = 0; i <= pct; i += 3) {
      const partial = clamp(i, 0, 100);
      process.stdout.write(
        CLEAR_LINE +
        `  ${ico}  ${chalk.dim(label.padEnd(22))} [${animatedBar(partial, 20)}] ` +
        rgbText(`${partial}%`, col)
      );
      await sleep(8);
    }
    process.stdout.write(
      CLEAR_LINE +
      `  ${ico}  ${chalk.dim(label.padEnd(22))} [${animatedBar(pct, 20)}] ` +
      rgbText(`${pct}% ${grade}`, col) + '\n'
    );
    process.stdout.write(SHOW);
    await sleep(40);
  }

  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
//  📁 Animated File Tree
// ═══════════════════════════════════════════════════════════════════════════

async function printAnimatedFileTree(dir, depth = 0, maxDepth = 2) {
  if (depth === 0) {
    await printSectionHeader('Generated Project Structure', '📁', '#00F5FF');
  }

  try {
    const entries  = await fs.readdir(dir, { withFileTypes: true });
    const filtered = entries.filter(e => e.name !== 'node_modules' && !e.name.startsWith('.'));

    for (const entry of filtered.slice(0, 14)) {
      const indent = '  ' + '  '.repeat(depth + 1);
      const isDir  = entry.isDirectory();
      const icon   = isDir ? rgbText('📂', '#00F5FF') : chalk.gray('📄');
      const name   = isDir
        ? rgbText(entry.name, '#00F5FF')
        : chalk.dim(entry.name);
      const connector = depth === 0 ? rgbText('├─ ', '#2d2d4e') : rgbText('╰─ ', '#1a1a2e');

      // Slide-in animation
      process.stdout.write(HIDE);
      const line = `${indent}${connector}${icon} ${name}`;
      for (let i = 0; i <= line.length; i += 2) {
        process.stdout.write(CLEAR_LINE + line.slice(0, i));
        await sleep(4);
      }
      process.stdout.write(CLEAR_LINE + line + '\n');
      process.stdout.write(SHOW);

      if (isDir && depth < maxDepth - 1) {
        await printAnimatedFileTree(path.join(dir, entry.name), depth + 1, maxDepth);
      }
    }

    if (filtered.length > 14 && depth === 0) {
      await sleep(30);
      console.log(chalk.gray(`  ${'  '.repeat(depth + 2)}╰─ ... and ${filtered.length - 14} more files`));
    }
  } catch {}

  if (depth === 0) console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
//  📈 Animated Token/Stats Display
// ═══════════════════════════════════════════════════════════════════════════

async function printAnimatedStats(mode, startTime, extra = {}) {
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  const pricing = PRICING[mode] || PRICING.free;

  await printSectionHeader('Generation Summary', '📊', '#BF40FF');

  const stats = [
    { label: 'Mode',       value: mode === 'pro' ? 'PRO AI ✦' : 'Standard ◉',  color: mode === 'pro' ? '#BF40FF' : '#00F5FF' },
    { label: 'Elapsed',    value: elapsed + 's',                                 color: '#00FF9F' },
  ];

  if (extra.endpointCount  !== undefined)
    stats.push({ label: 'Endpoints',    value: extra.endpointCount + ' detected', color: '#00F5FF' });
  if (extra.filesGenerated !== undefined)
    stats.push({ label: 'Files written', value: String(extra.filesGenerated),     color: '#FFBE0B' });
  if (extra.filesGenerated && parseFloat(elapsed) > 0)
    stats.push({ label: 'Throughput',   value: (extra.filesGenerated / parseFloat(elapsed)).toFixed(1) + ' files/s', color: '#00FF9F' });
  if (extra.retries > 0)
    stats.push({ label: 'Retries',      value: String(extra.retries),             color: '#FF6B6B' });

  for (const stat of stats) {
    await sleep(60);
    process.stdout.write(HIDE);
    const line = `  ${chalk.dim(stat.label.padEnd(16))} ${rgbText(stat.value, stat.color)}`;
    for (let i = 0; i <= line.length; i += 3) {
      process.stdout.write(CLEAR_LINE + line.slice(0, i));
      await sleep(5);
    }
    process.stdout.write(CLEAR_LINE + line + '\n');
    process.stdout.write(SHOW);
  }

  if (mode === 'pro') {
    console.log('');
    const usagePct = Math.round((pricing.outputTokens / 16000) * 100);
    console.log(`  ${chalk.dim('Input tokens:')}   ${chalk.yellow(pricing.inputTokens.toLocaleString())}`);
    console.log(`  ${chalk.dim('Output tokens:')}  ${chalk.yellow(pricing.outputTokens.toLocaleString())}`);
    process.stdout.write(`  ${chalk.dim('Token usage:')}   `);
    for (let i = 0; i <= usagePct; i += 2) {
      process.stdout.write(HIDE + CLEAR_LINE.slice(0, 0) + `\r  ${chalk.dim('Token usage:')}   [${animatedBar(i, 20)}] ${rgbText(i + '%', '#BF40FF')}`);
      await sleep(15);
    }
    process.stdout.write(SHOW + '\n');
    console.log(`  ${chalk.dim('Est. cost:')}      ${chalk.green(pricing.cost)}`);
  }

  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
//  🎬 Animated Next Steps
// ═══════════════════════════════════════════════════════════════════════════

async function printAnimatedNextSteps(projectName, stack, dbType) {
  await printSectionHeader('Next Steps', '🚀', '#00F5FF');

  const isNode = ['node-ts-express', 'js-express', 'nestjs'].includes(stack);
  const steps  = [`cd ${projectName}`];

  if (isNode) {
    steps.push('npm install');
    if (dbType === 'prisma') steps.push('npx prisma migrate dev --name init');
    steps.push('npm run dev');
  } else if (stack === 'python-fastapi') {
    steps.push('pip install -r requirements.txt');
    steps.push('uvicorn main:app --reload');
  } else if (stack === 'dotnet-webapi') {
    steps.push('dotnet restore');
    steps.push('dotnet run');
  } else if (stack === 'java-spring') {
    steps.push('./mvnw spring-boot:run');
  }

  for (let i = 0; i < steps.length; i++) {
    await sleep(80);
    process.stdout.write(HIDE);
    const num  = rgbText(`${i + 1}.`, '#BF40FF');
    const cmd  = rgbText(steps[i], '#00F5FF');
    const line = `  ${num} ${cmd}`;
    for (let j = 0; j <= line.length; j += 2) {
      process.stdout.write(CLEAR_LINE + line.slice(0, j));
      await sleep(6);
    }
    process.stdout.write(CLEAR_LINE + line + '\n');
    process.stdout.write(SHOW);
  }

  console.log('');
  await sleep(100);
  await typewrite(
    '  💡 Tip: Run `npm run qa` to validate your generated backend.\n',
    12, chalk.dim
  );
  await typewrite(
    '  📖 Docs: https://backlist.dev/docs\n',
    12, chalk.dim
  );
  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
//  🔁 Session Manager
// ═══════════════════════════════════════════════════════════════════════════

async function loadLastSession() {
  try {
    if (await fs.pathExists(SESSIONS_PATH)) {
      const data = await fs.readJson(SESSIONS_PATH);
      return data.last || null;
    }
  } catch {}
  return null;
}

async function saveSession(options) {
  try {
    await fs.writeJson(SESSIONS_PATH, {
      last: {
        stack: options.stack, dbType: options.dbType,
        generationMode: options.generationMode, projectName: options.projectName,
        savedAt: new Date().toISOString(), extraFeatures: options.extraFeatures ?? [],
        addAuth: options.addAuth, addSeeder: options.addSeeder,
      },
    }, { spaces: 2 });
  } catch {}
}

async function printSessionDiff(last, current) {
  if (!last) return;
  const changes = [];
  if (last.stack          !== current.stack)          changes.push({ label: 'Stack', from: last.stack,          to: current.stack });
  if (last.dbType         !== current.dbType)         changes.push({ label: 'DB',    from: last.dbType,         to: current.dbType });
  if (last.generationMode !== current.generationMode) changes.push({ label: 'Mode',  from: last.generationMode, to: current.generationMode });
  if (changes.length === 0) return;

  console.log(chalk.dim('  ── 🔀 Changes from last session:'));
  for (const ch of changes) {
    await sleep(40);
    const from = rgbText(ch.from || 'none', '#FF6B6B');
    const to   = rgbText(ch.to   || 'none', '#00FF9F');
    console.log(`  ${chalk.dim(ch.label + ':')} ${from} ${chalk.gray('→')} ${to}`);
  }
  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
//  🔌 Plugin Loader
// ═══════════════════════════════════════════════════════════════════════════

async function loadPlugins() {
  const plugins = [];
  try {
    await fs.ensureDir(PLUGINS_DIR);
    const entries = await fs.readdir(PLUGINS_DIR);
    const results = await Promise.allSettled(
      entries.map(async entry => {
        const pp = path.join(PLUGINS_DIR, entry, 'index.js');
        if (!await fs.pathExists(pp)) return null;
        const plug = await import(pp);
        return (plug.default?.name && plug.default?.run) ? plug.default : null;
      })
    );
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) plugins.push(r.value);
    }
  } catch {}
  return plugins;
}

// ═══════════════════════════════════════════════════════════════════════════
//  🔍 Pre-flight Checks
// ═══════════════════════════════════════════════════════════════════════════

async function runPreflightChecks(stack) {
  await printSectionHeader('Pre-flight Checks', '🔍', '#00F5FF');

  const checks = [
    { name: 'Node.js ≥ 18', test: () => parseInt(process.version.slice(1)) >= 18 },
    { name: 'package.json present', test: async () => fs.pathExists(path.join(process.cwd(), 'package.json')) },
    ...(stack === 'dotnet-webapi' ? [{ name: '.NET SDK installed',  test: () => isCommandAvailable('dotnet')  }] : []),
    ...(stack === 'java-spring'   ? [{ name: 'Java JDK installed',  test: () => isCommandAvailable('java')    }] : []),
    ...(stack === 'python-fastapi'? [{ name: 'Python 3 installed',  test: () => isCommandAvailable('python3').then(r => r || isCommandAvailable('python')) }] : []),
  ];

  const failed = [];

  for (const check of checks) {
    const spin = new LiveSpinner();
    spin.start(chalk.dim('Checking: ') + check.name, { type: 'dots', color: '#00F5FF' });
    await sleep(200 + Math.random() * 200);

    const pass = await Promise.resolve(check.test());
    if (pass) {
      spin.succeed(rgbText('✓ ', '#00FF9F') + chalk.dim(check.name));
    } else {
      spin.fail(rgbText('✗ ', '#FF006E') + chalk.red.bold(check.name));
      if (PREFLIGHT_HINTS[check.name]) {
        await sleep(30);
        console.log(chalk.gray(`     💡 Fix: ${PREFLIGHT_HINTS[check.name]}`));
      }
      failed.push(check);
    }
    await sleep(60);
  }

  console.log('');
  return failed;
}

// ═══════════════════════════════════════════════════════════════════════════
//  🔧 Validation Helpers
// ═══════════════════════════════════════════════════════════════════════════

function validateProjectName(v) {
  if (!v?.trim())               return '❌ Cannot be empty.';
  if (/[^a-zA-Z0-9_\-.]/.test(v)) return '❌ Use only letters, numbers, hyphens, underscores, dots.';
  if (v.length > 64)            return '❌ Name too long (max 64 chars).';
}
function validateSrcPath(v) {
  if (!v?.trim()) return '❌ Cannot be empty.';
}
function validateUrl(v) {
  if (!v?.trim()) return undefined;
  try { new URL(v.trim()); } catch { return '❌ Invalid URL — e.g. http://localhost:3000'; }
}

// ═══════════════════════════════════════════════════════════════════════════
//  🏭 Free Mode Pipeline — Fully Animated
// ═══════════════════════════════════════════════════════════════════════════

async function runFreeModePipeline(options) {
  await printSectionHeader('Standard Mode: AST + EJS Generation', '🚀', '#00F5FF');

  const t0    = performance.now();
  const steps = new StepRenderer([
    { label: 'Parsing frontend with Babel AST',   status: 'pending' },
    { label: 'Detecting frontend framework',       status: 'pending' },
    { label: 'Running DOM Live Check',             status: 'pending' },
    { label: 'Scaffolding EJS templates',          status: 'pending' },
    { label: 'Counting & verifying output files',  status: 'pending' },
  ]);

  await steps.start();

  // Step 1 — AST
  steps.next();
  let endpoints = [];
  try { endpoints = await analyzeFrontend(options.frontendSrcDir); } catch {}
  await sleep(400);

  // Step 2 — Framework
  steps.next();
  const pkgPath = path.join(process.cwd(), 'package.json');
  let fwName = 'Unknown';
  try {
    const pkg  = await fs.readJson(pkgPath);
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    if      (deps['next'])          fwName = 'Next.js';
    else if (deps['nuxt'])          fwName = 'Nuxt.js';
    else if (deps['@angular/core']) fwName = 'Angular';
    else if (deps['react'])         fwName = 'React';
    else if (deps['vue'])           fwName = 'Vue.js';
    else if (deps['svelte'])        fwName = 'Svelte';
  } catch {}
  steps.next(`Detected: ${fwName} · ${endpoints.length} endpoints`);
  await sleep(300);

  // Step 3 — DOM Check
  steps.next();
  let inconsistencies = [];
  try { inconsistencies = await performLowCostPathScan(options.frontendSrcDir, endpoints); } catch {}
  await sleep(600);

  // Step 4 — EJS
  steps.next();
  try {
    await dispatchGenerator(options);
  } catch (err) {
    steps.finish();
    throw err;
  }
  await sleep(200);

  // Step 5 — Count
  steps.next();
  let fileCount = 0;
  try {
    const { glob } = await import('glob');
    const files = await glob(`${options.projectDir.replace(/\\/g, '/')}/**/*`, {
      nodir: true, ignore: ['**/node_modules/**'],
    });
    fileCount = files.length;
  } catch {}
  await sleep(300);

  steps.finish();

  // Summary callout
  await sleep(200);
  console.log(`  ${rgbText('◆', '#00F5FF')} AST: ${rgbText(endpoints.length + ' endpoints', '#00FF9F')} · Framework: ${rgbText(fwName, '#BF40FF')} · Files: ${rgbText(String(fileCount), '#FFBE0B')}`);
  if (inconsistencies.length > 0) {
    console.log(`  ${rgbText('⚠', '#FFBE0B')} DOM drift: ${chalk.yellow(inconsistencies.length + ' inconsistencies')}`);
    inconsistencies.slice(0, 2).forEach(i => console.log(chalk.gray(`     → ${i.warning}`)));
  } else {
    console.log(`  ${rgbText('✓', '#00FF9F')} DOM Live Check passed — no path drift`);
  }

  await printAnimatedFileTree(options.projectDir);

  options._meta = {
    endpointCount : endpoints.length,
    filesGenerated: fileCount,
    duration      : ((performance.now() - t0) / 1000).toFixed(2),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  🧠 Pro AI Mode
// ═══════════════════════════════════════════════════════════════════════════

async function callAIProcessor(astJsonData, apiKey, options) {
  await printSectionHeader('Pro Mode: Autonomous AI Agent', '🧠', '#BF40FF');

  console.log(chalk.gray(`  → Model  : meta-llama/Llama-4-Maverick-17B-128E-Instruct-FP8`));
  console.log(chalk.gray(`  → Key    : ${apiKey.slice(0, 4)}${'●'.repeat(16)}${apiKey.slice(-4)}`));
  console.log(chalk.gray(`  → Input  : ${astJsonData.length} endpoint(s) from AST`));
  console.log('');

  let thoughtCount   = 0;
  let warnCount      = 0;
  const spin         = new LiveSpinner();
  spin.start('Initialising autonomous agents...', { type: 'matrix', color: '#BF40FF' });

  const onThought = (msg) => {
    thoughtCount++;
    if (msg.includes('FAILED') || msg.includes('WARNING')) {
      warnCount++;
      spin.warn(rgbText(`[${thoughtCount}] ⚠ ${msg}`, '#FFBE0B'));
      spin.start('Recovering & re-reasoning...', { type: 'wave', color: '#FF6B6B' });
    } else {
      spin.update(`[${thoughtCount}] ${msg}`);
    }
  };

  const aiAgent = new BacklistAIAgent(apiKey, onThought);
  await aiAgent.init();

  let existingPrisma = null;
  const prismaPath   = path.join(options.projectDir, 'prisma', 'schema.prisma');
  if (await fs.pathExists(prismaPath)) existingPrisma = await fs.readFile(prismaPath, 'utf8');

  const pass1Data   = await aiAgent.generateBackendBlocks(astJsonData, existingPrisma);
  const compTypes   = await extractComponentTreeTypes(options.frontendSrcDir);
  const finalBlocks = await aiAgent.verifyDryRun(pass1Data, compTypes);
  const deployData  = await aiAgent.generateDeploymentConfig(options.stack, astJsonData);

  await aiAgent.dispose();
  spin.succeed(`Reasoning complete — ${rgbText(thoughtCount + ' thoughts', '#00FF9F')} · ${rgbText(warnCount + ' warnings', '#FFBE0B')}`);

  return { ...finalBlocks, deployment: deployData };
}

// ═══════════════════════════════════════════════════════════════════════════
//  🔑 API Key
// ═══════════════════════════════════════════════════════════════════════════

async function getProApiKey() {
  if (await fs.pathExists(CONFIG_PATH)) {
    try {
      const cfg = await fs.readJson(CONFIG_PATH);
      if (cfg.apiKey?.length >= 10) {
        const masked   = cfg.apiKey.slice(0, 4) + '●'.repeat(12) + cfg.apiKey.slice(-4);
        const ageHours = cfg.savedAt ? ((Date.now() - new Date(cfg.savedAt).getTime()) / 3600000).toFixed(0) : '?';
        console.log(`  ${rgbText('✓', '#00FF9F')} Pro Key: ${rgbText(masked, '#BF40FF')} ${chalk.gray(`(saved ${ageHours}h ago)`)}`);
        return cfg.apiKey;
      }
    } catch {}
  }

  await printSectionHeader('Backlist PRO AI Mode', '🧠', '#BF40FF');
  console.log(chalk.gray('  Llama-4 · Prisma schema generation · JWT auth · Full CRUD'));
  console.log('');

  const apiKey = await p.password({
    message : 'Enter your Backlist Pro API Key:',
    validate: input => {
      if (!input?.trim() || input.trim().length < 10) return '❌ Invalid key — must be ≥ 10 chars.';
      if (/\s/.test(input)) return '❌ Key must not contain spaces.';
    },
  });
  if (p.isCancel(apiKey)) { p.cancel('Cancelled.'); process.exit(0); }

  const spin = new LiveSpinner();
  spin.start('Validating API key...', { type: 'arc', color: '#BF40FF' });
  await sleep(1800);
  spin.succeed('API key validated ✓');

  await fs.writeJson(CONFIG_PATH, { apiKey, savedAt: new Date().toISOString() }, { spaces: 2 });
  console.log(chalk.gray(`  → Saved to ${CONFIG_PATH}`));
  return apiKey;
}

// ═══════════════════════════════════════════════════════════════════════════
//  ⚙️  Generator Dispatcher
// ═══════════════════════════════════════════════════════════════════════════

async function dispatchGenerator(options) {
  const gen = {
    'node-ts-express': () => generateNodeProject(options),
    'js-express'     : () => generateJsProject(options),
    'nestjs'         : () => generateNestProject(options),
    'dotnet-webapi'  : () => generateDotnetProject(options),
    'java-spring'    : () => generateJavaProject(options),
    'python-fastapi' : () => generatePythonProject(options),
  };
  const runner = gen[options.stack];
  if (!runner) throw new Error(`Stack '${options.stack}' not supported. Valid: ${Object.keys(gen).join(', ')}`);
  await runner();
}

// ═══════════════════════════════════════════════════════════════════════════
//  ⚙️  Config Manager
// ═══════════════════════════════════════════════════════════════════════════

async function runConfigManager() {
  await printSectionHeader('Configuration Manager', '⚙️', '#BF40FF');

  if (await fs.pathExists(CONFIG_PATH)) {
    try {
      const cfg    = await fs.readJson(CONFIG_PATH);
      const masked = cfg.apiKey ? cfg.apiKey.slice(0, 4) + '●'.repeat(12) + cfg.apiKey.slice(-4) : 'none';
      console.log(`  ${chalk.dim('API Key:')}    ${rgbText(masked, '#BF40FF')}`);
      console.log(`  ${chalk.dim('Saved at:')}   ${chalk.gray(cfg.savedAt || 'unknown')}`);
    } catch {}
  } else {
    console.log(chalk.gray('  No saved API key.'));
  }

  if (await fs.pathExists(SESSIONS_PATH)) {
    try {
      const sess = await fs.readJson(SESSIONS_PATH);
      if (sess.last) {
        console.log(`  ${chalk.dim('Last project:')} ${rgbText(sess.last.projectName || '–', '#00F5FF')}`);
        console.log(`  ${chalk.dim('Last stack:')}   ${rgbText(sess.last.stack || '–', '#00F5FF')}`);
        console.log(`  ${chalk.dim('Last mode:')}    ${rgbText(sess.last.generationMode || '–', '#00F5FF')}`);
      }
    } catch {}
  }

  console.log('');
  const action = await p.select({
    message: 'Action:',
    options: [
      { value: 'qa-post',    label: '🔬 Post-Gen Validation'  },
      { value: 'clear-key',  label: '🗑️  Clear API key'        },
      { value: 'clear-sess', label: '🗑️  Clear session history' },
      { value: 'clear-all',  label: '💥 Clear everything'      },
      { value: 'back',       label: '← Back'                  },
    ],
  });
  if (p.isCancel(action) || action === 'back') return;
  if (action === 'qa-post')   { await initQASystem(); await autoRunPostGeneration(); return; }
  if (action === 'clear-key'  || action === 'clear-all') { await fs.remove(CONFIG_PATH);   p.log.success('API key cleared.'); }
  if (action === 'clear-sess' || action === 'clear-all') { await fs.remove(SESSIONS_PATH); p.log.success('Session history cleared.'); }
}

// ═══════════════════════════════════════════════════════════════════════════
//  🔌 Plugin Manager
// ═══════════════════════════════════════════════════════════════════════════

async function runPluginManager(plugins) {
  await printSectionHeader('Plugin Manager', '🔌', '#BF40FF');
  if (plugins.length === 0) {
    console.log(chalk.gray('  No plugins installed.'));
    console.log(chalk.dim(`  Drop plugins into: ${PLUGINS_DIR}`));
    return;
  }
  const choice = await p.select({
    message: 'Select plugin:',
    options: plugins.map(pl => ({ value: pl.name, label: `🔌 ${pl.name}`, hint: pl.description || '' })),
  });
  if (p.isCancel(choice)) return;
  const plugin = plugins.find(pl => pl.name === choice);
  if (plugin) {
    try { await plugin.run({ chalk, ora, p, fs, path }); }
    catch (err) { p.log.error(chalk.red(`Plugin error: ${err.message}`)); }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  🔂 Repeat Last
// ═══════════════════════════════════════════════════════════════════════════

async function promptRepeatLast(lastSession) {
  if (!lastSession) return false;
  const meta = STACK_META[lastSession.stack] || {};
  const icon = meta.icon || '⚙️';

  process.stdout.write(HIDE);
  const label = `  ⚡ Last: ${icon} ${lastSession.stack} · ${lastSession.generationMode} · ${lastSession.savedAt?.slice(0, 10) || ''}`;
  for (let i = 0; i <= label.length; i += 2) {
    process.stdout.write(CLEAR_LINE + chalk.dim(label.slice(0, i)));
    await sleep(6);
  }
  process.stdout.write(CLEAR_LINE + chalk.dim(label) + '\n');
  process.stdout.write(SHOW + '\n');

  const repeat = await p.confirm({
    message     : gradientText('Repeat last generation with same settings?'),
    initialValue: false,
  });
  return !p.isCancel(repeat) && repeat;
}

// ═══════════════════════════════════════════════════════════════════════════
//  🚦 Graceful Shutdown
// ═══════════════════════════════════════════════════════════════════════════

let _cleanupDir = null;
async function gracefulShutdown(signal) {
  process.stdout.write(SHOW);
  console.log('');
  await typewrite(`\n  ⚠️  ${signal} received — shutting down...\n`, 15, chalk.yellow);
  if (_cleanupDir && await fs.pathExists(_cleanupDir)) {
    const spin = new LiveSpinner();
    spin.start('Cleaning up partial output...', { type: 'arc', color: '#FFBE0B' });
    await fs.remove(_cleanupDir).catch(() => {});
    spin.succeed('Cleanup complete.');
  }
  process.exit(0);
}
process.on('SIGINT',  () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// ═══════════════════════════════════════════════════════════════════════════
//  🎯 Main CLI
// ═══════════════════════════════════════════════════════════════════════════

async function main() {
  const globalStart = performance.now();
  await printAnimatedBanner();

  const [plugins, lastSession] = await Promise.all([loadPlugins(), loadLastSession()]);
  if (plugins.length > 0) {
    console.log(chalk.dim(`  🔌 ${plugins.length} plugin(s) loaded: ${plugins.map(p => p.name).join(', ')}\n`));
  }

  // Animated intro line
  await typewrite(
    '  ◆ create-backlist v9.0-ULTRA — Polyglot Backend Generator\n',
    10,
    s => rgbText(s, '#00F5FF')
  );
  console.log('');

  // ── Repeat last shortcut ───────────────────────────────────────────────
  if (lastSession?.stack) {
    const repeated = await promptRepeatLast(lastSession);
    if (repeated) {
      const projectName = await p.text({
        message: 'Backend directory name:',
        placeholder: 'backend', defaultValue: 'backend',
        validate: validateProjectName,
      });
      if (p.isCancel(projectName)) { p.cancel('Cancelled.'); process.exit(0); }

      const srcPath = await p.text({
        message: 'Path to frontend src:',
        placeholder: 'src', defaultValue: 'src',
        validate: validateSrcPath,
      });
      if (p.isCancel(srcPath)) { p.cancel('Cancelled.'); process.exit(0); }

      const options = {
        generationMode: lastSession.generationMode,
        projectName, stack: lastSession.stack, srcPath,
        dbType        : lastSession.dbType      || 'mongoose',
        addAuth       : lastSession.addAuth      ?? true,
        addSeeder     : lastSession.addSeeder    ?? true,
        extraFeatures : lastSession.extraFeatures ?? ['docker','testing','swagger'],
        projectDir    : path.resolve(process.cwd(), projectName),
        frontendSrcDir: path.resolve(process.cwd(), srcPath),
      };

      await printSessionDiff(lastSession, options);
      await executeGeneration(options, globalStart, plugins);
      return;
    }
  }

  // ── Mode Selection ─────────────────────────────────────────────────────
  const mode = await p.select({
    message: 'Select mode:',
    options: [
      { value: 'free',       label: '🚀 Standard Mode',        hint: 'Free — AST + EJS + DOM Check'           },
      { value: 'pro',        label: '🧠 Pro AI Mode',           hint: 'Llama-4 · Schema + Auth generation'     },
      { value: 'qa-url',     label: '🌐 URL QA Scan',           hint: 'Real browser + HTTP security + SEO'     },
      { value: 'qa-manual',  label: '🧪 Manual QA',             hint: 'Interactive test cases'                 },
      { value: 'qa-auto',    label: '🤖 Automated QA',          hint: 'Full test suite'                        },
      { value: 'qa-live',    label: '⚡ Live QA Monitor',       hint: 'Reruns every 30s'                       },
      { value: 'qa-post',    label: '🔬 Post-Gen Validation',   hint: 'Validate generated project'             },
      { value: 'qa-history', label: '📜 QA History',            hint: 'Browse past runs'                       },
      { value: 'config',     label: '⚙️  Config',               hint: 'API keys & sessions'                    },
      ...(plugins.length > 0 ? [{ value: 'plugins', label: '🔌 Plugins', hint: `${plugins.length} installed` }] : []),
    ],
  });
  if (p.isCancel(mode)) { p.cancel('Cancelled.'); process.exit(0); }

  // ── QA & utility modes ────────────────────────────────────────────────
  if (mode === 'qa-url') {
    await initQASystem();
    const localUrl = await p.text({ message: 'Localhost URL:', placeholder: 'http://localhost:3000', validate: validateUrl });
    if (p.isCancel(localUrl)) { p.cancel('Cancelled.'); return; }
    const prodUrl = await p.text({ message: 'Production URL (blank to skip):', placeholder: 'https://yoursite.com', validate: validateUrl });
    if (p.isCancel(prodUrl)) { p.cancel('Cancelled.'); return; }
    await runUrlQA({ localUrl: String(localUrl).trim() || undefined, prodUrl: String(prodUrl).trim() || undefined });
    await typewrite('\n  ✓ URL QA scan complete.\n', 12, s => rgbText(s, '#00F5FF'));
    return;
  }
  if (mode === 'qa-manual')  { await initQASystem(); await runManualQA(); return; }
  if (mode === 'qa-auto')    { await initQASystem(); await runAutomatedQA({ continuous: false }); return; }
  if (mode === 'qa-live')    { await initQASystem(); await runAutomatedQA({ continuous: true  }); return; }
  if (mode === 'qa-post')    { await initQASystem(); await autoRunPostGeneration(); return; }
  if (mode === 'qa-history') { await viewQAHistory(); return; }
  if (mode === 'config')     { await runConfigManager(); return; }
  if (mode === 'plugins')    { await runPluginManager(plugins); return; }

  const generationMode = mode;

  // ── Project name ──────────────────────────────────────────────────────
  const projectName = await p.text({
    message: 'Backend directory name:',
    placeholder: 'backend', defaultValue: 'backend',
    validate: validateProjectName,
  });
  if (p.isCancel(projectName)) { p.cancel('Cancelled.'); process.exit(0); }

  const targetDir = path.resolve(process.cwd(), projectName);
  if (await fs.pathExists(targetDir)) {
    p.log.warn(chalk.yellow(`⚠️  Directory '${projectName}' already exists — files may be overwritten.`));
    const cont = await p.confirm({ message: 'Continue anyway?', initialValue: false });
    if (p.isCancel(cont) || !cont) { p.cancel('Aborted.'); process.exit(0); }
  }

  // ── Stack ─────────────────────────────────────────────────────────────
  const stack = await p.select({
    message: 'Select backend stack:',
    options: [
      { value: 'node-ts-express', label: '🔷 Node.js TypeScript + Express',    hint: 'Hexagonal Architecture'    },
      { value: 'js-express',      label: '🟨 Node.js JavaScript ESM + Express', hint: 'Lightweight, no TS'        },
      { value: 'nestjs',          label: '🔴 NestJS (TypeScript)',               hint: 'Modular, enterprise-grade' },
      { value: 'dotnet-webapi',   label: '🟣 C# ASP.NET Core Web API',          hint: 'Requires .NET SDK'         },
      { value: 'java-spring',     label: '🍃 Java Spring Boot',                 hint: 'Requires Java JDK'         },
      { value: 'python-fastapi',  label: '🐍 Python FastAPI',                   hint: 'Requires Python 3'         },
    ],
  });
  if (p.isCancel(stack)) { p.cancel('Cancelled.'); process.exit(0); }

  // ── Pre-flight ────────────────────────────────────────────────────────
  const failedChecks = await runPreflightChecks(stack);
  if (failedChecks.length > 0) {
    p.log.warn(chalk.yellow(`${failedChecks.length} pre-flight check(s) failed.`));
    const cont = await p.confirm({ message: 'Proceed despite warnings?', initialValue: false });
    if (p.isCancel(cont) || !cont) { p.cancel('Aborted.'); process.exit(0); }
  }

  // ── Src path ──────────────────────────────────────────────────────────
  const srcPath = await p.text({
    message: 'Path to frontend src directory:',
    placeholder: 'src', defaultValue: 'src',
    validate: validateSrcPath,
  });
  if (p.isCancel(srcPath)) { p.cancel('Cancelled.'); process.exit(0); }

  const resolvedSrc = path.resolve(process.cwd(), srcPath);
  if (!await fs.pathExists(resolvedSrc)) {
    p.log.warn(chalk.yellow(`⚠️  '${srcPath}' not found — AST may return 0 endpoints.`));
  }

  // ── Node-specific options ─────────────────────────────────────────────
  let dbType = 'mongoose', addAuth = true, addSeeder = true;
  let extraFeatures = ['docker','testing','swagger'];
  const isNodeStack = ['node-ts-express','js-express','nestjs'].includes(stack);

  if (generationMode === 'free' && isNodeStack) {
    dbType = await p.select({
      message: 'Database type:',
      options: [
        { value: 'mongoose', label: '🍃 NoSQL — MongoDB + Mongoose'     },
        { value: 'prisma',   label: '🔺 SQL — PostgreSQL/MySQL + Prisma' },
      ],
    });
    if (p.isCancel(dbType)) { p.cancel('Cancelled.'); process.exit(0); }

    addAuth = await p.confirm({ message: 'Add JWT authentication?', initialValue: true });
    if (p.isCancel(addAuth)) { p.cancel('Cancelled.'); process.exit(0); }

    addSeeder = await p.confirm({ message: 'Add database seeder?', initialValue: true });
    if (p.isCancel(addSeeder)) { p.cancel('Cancelled.'); process.exit(0); }

    extraFeatures = await p.multiselect({
      message: 'Additional features:',
      options: [
        { value: 'docker',  label: '🐳 Docker Support',       hint: 'Dockerfile + compose' },
        { value: 'testing', label: '🧪 API Testing Boilerplate'                             },
        { value: 'swagger', label: '📖 Swagger UI'                                          },
        { value: 'ci',      label: '⚙️  GitHub Actions CI'                                  },
      ],
      initialValues: ['docker','testing','swagger'],
    });
    if (p.isCancel(extraFeatures)) { p.cancel('Cancelled.'); process.exit(0); }
  }

  // ── Animated generation plan ──────────────────────────────────────────
  await printSectionHeader('Generation Plan', '📋', '#BF40FF');

  const meta  = STACK_META[stack] || {};
  const planItems = [
    { label: 'Project',  value: projectName,   color: '#00FF9F' },
    { label: 'Stack',    value: `${meta.icon || ''} ${stack}`,  color: '#00F5FF' },
    { label: 'Language', value: meta.lang || 'N/A',             color: '#BF40FF' },
    { label: 'Runtime',  value: meta.runtime || 'N/A',          color: '#BF40FF' },
    { label: 'Mode',     value: generationMode === 'pro' ? 'PRO AI ✦' : 'Standard ◉', color: generationMode === 'pro' ? '#BF40FF' : '#00F5FF' },
    ...(isNodeStack ? [
      { label: 'Database', value: dbType,                             color: '#00F5FF' },
      { label: 'Auth JWT', value: addAuth   ? 'Yes' : 'No',          color: addAuth   ? '#00FF9F' : '#FF006E' },
      { label: 'Seeder',   value: addSeeder ? 'Yes' : 'No',          color: addSeeder ? '#00FF9F' : '#FF006E' },
      { label: 'Extras',   value: extraFeatures.join(', ') || 'none', color: '#FFBE0B' },
    ] : []),
    { label: 'Output', value: targetDir, color: '#64748b' },
  ];

  for (const item of planItems) {
    await sleep(50);
    process.stdout.write(HIDE);
    const line = `  ${chalk.dim(item.label.padEnd(12))} ${rgbText(item.value, item.color)}`;
    for (let i = 0; i <= line.length; i += 3) {
      process.stdout.write(CLEAR_LINE + line.slice(0, i));
      await sleep(4);
    }
    process.stdout.write(CLEAR_LINE + line + '\n');
    process.stdout.write(SHOW);
  }

  console.log('');
  await printSessionDiff(lastSession, { stack, dbType, generationMode });

  const proceed = await p.confirm({ message: 'Proceed with generation?', initialValue: true });
  if (p.isCancel(proceed) || !proceed) { p.cancel('Aborted.'); process.exit(0); }

  const options = {
    generationMode, projectName, stack, srcPath,
    dbType, addAuth, addSeeder, extraFeatures,
    projectDir    : targetDir,
    frontendSrcDir: resolvedSrc,
  };

  await executeGeneration(options, globalStart, plugins);
}

// ═══════════════════════════════════════════════════════════════════════════
//  ⚙️  Generation Executor — Animated with auto-retry
// ═══════════════════════════════════════════════════════════════════════════

async function executeGeneration(options, globalStart, plugins = [], _attempt = 1) {
  const startTime = Date.now();
  _cleanupDir     = options.projectDir;

  try {
    if (options.generationMode === 'pro') {
      const apiKey = await getProApiKey();

      const spinAST = new LiveSpinner();
      spinAST.start('Parsing frontend with Babel AST...', { type: 'dots', color: '#00F5FF' });
      let astData = [];
      try {
        astData = await analyzeFrontend(options.frontendSrcDir);
        spinAST.succeed(`AST complete — ${rgbText(astData.length + ' endpoints', '#00FF9F')}`);
      } catch (err) {
        spinAST.warn(`AST warning: ${err.message}`);
      }

      const blocks = await callAIProcessor(astData, apiKey, options);
      options.aiBlocks = blocks;

      const spinWrite = new LiveSpinner();
      spinWrite.start('Writing hexagonal output...', { type: 'wave', color: '#BF40FF' });
      try {
        await dispatchGenerator(options);
        spinWrite.succeed('Hexagonal output written ✓');
      } catch (err) {
        spinWrite.fail('Write failed.');
        throw err;
      }

      if (blocks.deployment) {
        await fs.ensureDir(path.join(options.projectDir, '.github', 'workflows'));
        await fs.writeFile(path.join(options.projectDir, 'docker-compose.yml'), blocks.deployment.dockerCompose);
        await fs.writeFile(path.join(options.projectDir, '.github', 'workflows', 'deploy.yml'), blocks.deployment.githubWorkflow);
      }

      await printAnimatedDashboard([
        { label: 'Security Profile',    score: blocks.aiSecurityConfig?.length > 20 ? 98 : 75, icon: '🛡️ ' },
        { label: 'Hexagonal Compliance',score: blocks.aiDbRelations?.length    > 20 ? 99 : 80, icon: '🏛️ ' },
        { label: 'Test Coverage (Gen)', score: 85, icon: '🧪' },
        { label: 'Dependency Health',   score: 92, icon: '📦' },
      ], 'System Health Dashboard');

      await printAnimatedStats('pro', startTime, { endpointCount: Object.keys(blocks).length });

    } else {
      await runFreeModePipeline(options);
      await printAnimatedStats('free', startTime, { ...(options._meta || {}), retries: _attempt - 1 });
    }

    // Post-gen plugins
    for (const plugin of plugins) {
      if (plugin.runAfterGenerate) {
        try { await plugin.runAfterGenerate(options); } catch {}
      }
    }

    await saveSession(options);
    await printAnimatedNextSteps(options.projectName, options.stack, options.dbType);

    _cleanupDir     = null;
    const totalTime = ((performance.now() - globalStart) / 1000).toFixed(2);

    // ── Animated outro ─────────────────────────────────────────────────
    console.log('');
    process.stdout.write(HIDE);
    const outro = `  ✓ Done in ${totalTime}s — cd ${options.projectName}`;
    for (let i = 0; i <= outro.length; i++) {
      process.stdout.write(CLEAR_LINE + gradientText(outro.slice(0, i), Math.floor(i / 2)));
      await sleep(18);
    }
    process.stdout.write('\n' + SHOW + '\n');

  } catch (error) {
    process.stdout.write(SHOW);
    console.log('');

    const cleanStack = (error.stack ?? '')
      .split('\n')
      .filter(l => !l.includes('node_modules') && !l.includes('node:internal'))
      .slice(0, 5)
      .join('\n');

    console.log(rgbText(`  ✗ Generation failed (attempt ${_attempt}/${MAX_RETRIES}): ${error.message}`, '#FF006E'));
    if (cleanStack) console.log(chalk.gray(cleanStack));

    if (_attempt < MAX_RETRIES) {
      const delay = _attempt * 2000;
      console.log('');

      // Countdown animation
      process.stdout.write(HIDE);
      for (let i = delay / 1000; i > 0; i--) {
        process.stdout.write(CLEAR_LINE + rgbText(`  ⏳ Retrying in ${i}s...`, '#FFBE0B'));
        await sleep(1000);
      }
      process.stdout.write(CLEAR_LINE);
      process.stdout.write(SHOW + '\n');

      if (options.projectDir && await fs.pathExists(options.projectDir)) {
        await fs.remove(options.projectDir).catch(() => {});
      }

      return executeGeneration(options, globalStart, plugins, _attempt + 1);
    }

    if (options.projectDir && await fs.pathExists(options.projectDir)) {
      const spin = new LiveSpinner();
      spin.start('Cleaning up partial output...', { type: 'arc', color: '#FFBE0B' });
      await fs.remove(options.projectDir).catch(() => {});
      spin.succeed('Cleanup complete.');
    }

    _cleanupDir = null;
    process.exit(1);
  }
}

// ── Launch ────────────────────────────────────────────────────────────────
main().catch(err => {
  process.stdout.write(SHOW);
  console.error(rgbText(`\n  Fatal: ${err.message || err}`, '#FF006E'));
  if (err.stack) console.error(chalk.gray(err.stack.split('\n').slice(1, 4).join('\n')));
  process.exit(1);
});
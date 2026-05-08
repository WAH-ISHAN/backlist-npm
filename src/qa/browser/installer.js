// ═══════════════════════════════════════════════════════════════════════════
//  Playwright Auto-Installer & Browser Manager
//  Handles missing browsers gracefully with auto-install
// ═══════════════════════════════════════════════════════════════════════════

import { execSync, spawn }  from 'node:child_process';
import path                 from 'node:path';
import fs                   from 'fs-extra';
import chalk                from 'chalk';
import ora                  from 'ora';

// ── Browser executable paths per platform ────────────────────────────────
function getPlaywrightCacheDir() {
  const home = process.env.HOME || process.env.USERPROFILE || '';
  switch (process.platform) {
    case 'win32':  return path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'ms-playwright');
    case 'darwin': return path.join(home, 'Library', 'Caches', 'ms-playwright');
    default:       return path.join(home, '.cache', 'ms-playwright');
  }
}

function findChromiumExecutable() {
  const cacheDir = getPlaywrightCacheDir();

  try {
    if (!fs.existsSync(cacheDir)) return null;

    const entries = fs.readdirSync(cacheDir);

    // Look for any chromium variant folder
    const chromiumDirs = entries
      .filter(e => e.startsWith('chromium') || e.startsWith('chrome'))
      .sort()
      .reverse(); // prefer newest

    for (const dir of chromiumDirs) {
      const candidates = [
        // Headless shell (newer Playwright)
        path.join(cacheDir, dir, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
        path.join(cacheDir, dir, 'chrome-headless-shell-linux', 'chrome-headless-shell'),
        path.join(cacheDir, dir, 'chrome-headless-shell-mac_arm', 'chrome-headless-shell'),
        path.join(cacheDir, dir, 'chrome-headless-shell-mac_x64', 'chrome-headless-shell'),
        // Regular chromium
        path.join(cacheDir, dir, 'chrome-win64',       'chrome.exe'),
        path.join(cacheDir, dir, 'chrome-linux',        'chrome'),
        path.join(cacheDir, dir, 'chrome-mac',          'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        path.join(cacheDir, dir, 'chrome-mac_arm',      'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        path.join(cacheDir, dir, 'chromium-linux',      'chrome-linux', 'chrome'),
        path.join(cacheDir, dir, 'chromium-win64',      'chrome.exe'),
        path.join(cacheDir, dir, 'chromium-mac',        'chrome-mac',   'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
      ];

      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  } catch {}

  return null;
}

// ── Check system Chrome/Chromium ──────────────────────────────────────────
function findSystemChrome() {
  const candidates = {
    win32: [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      path.join(process.env.PROGRAMFILES || '', 'Microsoft\\Edge\\Application\\msedge.exe'),
    ],
    darwin: [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ],
    linux: [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/snap/bin/chromium',
    ],
  };

  const platform = process.platform;
  const paths    = candidates[platform] || candidates.linux;

  for (const p of paths) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }

  return null;
}

// ── Install Playwright browsers ───────────────────────────────────────────
export async function installPlaywrightBrowsers() {
  const spinner = ora({
    text   : chalk.cyan('Installing Playwright Chromium browser...'),
    spinner: 'dots12',
    color  : 'cyan',
  }).start();

  return new Promise((resolve) => {
    const proc = spawn(
      process.execPath,        // use same node binary
      ['node_modules/.bin/playwright', 'install', 'chromium', '--with-deps'],
      {
        cwd   : process.cwd(),
        stdio : ['ignore', 'pipe', 'pipe'],
        shell : process.platform === 'win32',
        env   : { ...process.env },
      }
    );

    let output = '';
    proc.stdout?.on('data', d => { output += d.toString(); });
    proc.stderr?.on('data', d => { output += d.toString(); });

    proc.on('close', (code) => {
      if (code === 0) {
        spinner.succeed(chalk.green('Chromium installed successfully ✓'));
        resolve({ success: true });
      } else {
        spinner.fail(chalk.red(`Chromium install failed (code ${code})`));
        resolve({ success: false, output });
      }
    });

    proc.on('error', (err) => {
      spinner.fail(chalk.red(`Install process error: ${err.message}`));
      resolve({ success: false, error: err.message });
    });

    // Timeout after 3 minutes
    setTimeout(() => {
      proc.kill();
      spinner.fail(chalk.red('Browser install timed out (3 min)'));
      resolve({ success: false, error: 'timeout' });
    }, 180_000);
  });
}

// ── Main browser check & setup ────────────────────────────────────────────
export async function ensureBrowser() {
  // 1. Check Playwright-managed Chromium
  const playwrightChrome = findChromiumExecutable();
  if (playwrightChrome) {
    return { executablePath: playwrightChrome, source: 'playwright-managed' };
  }

  // 2. Check system Chrome/Edge/Chromium
  const systemChrome = findSystemChrome();
  if (systemChrome) {
    console.log(chalk.gray(`  Using system browser: ${systemChrome}`));
    return { executablePath: systemChrome, source: 'system' };
  }

  // 3. Try to auto-install
  console.log('');
  console.log(chalk.yellow('  ⚠  Playwright browser not found.'));
  console.log(chalk.gray('  Attempting automatic installation...\n'));

  const result = await installPlaywrightBrowsers();

  if (result.success) {
    const newPath = findChromiumExecutable();
    if (newPath) {
      return { executablePath: newPath, source: 'auto-installed' };
    }
  }

  // 4. Return null — caller will use HTTP-only fallback
  return { executablePath: null, source: 'unavailable', error: result?.error };
}

// ── Check if browser is available (fast check) ───────────────────────────
export function isBrowserAvailable() {
  return !!(findChromiumExecutable() || findSystemChrome());
}

// ── Get launch options with correct executable ────────────────────────────
export async function getBrowserLaunchOptions() {
  const browser = await ensureBrowser();

  const baseArgs = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
  ];

  if (!browser.executablePath) {
    return { available: false, source: 'unavailable' };
  }

  return {
    available      : true,
    source         : browser.source,
    executablePath : browser.executablePath,
    headless       : true,
    args           : baseArgs,
  };
}
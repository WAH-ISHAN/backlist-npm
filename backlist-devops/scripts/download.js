#!/usr/bin/env node

/**
 * Download DevOps CLI binary
 * 
 * Downloads the pre-built Go binary for the current platform.
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createWriteStream } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';
import http from 'node:http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');

// Detect platform
const platform = process.platform;
const arch = process.arch;
const ext = platform === 'win32' ? '.exe' : '';

// Map platform to download name
const platformMap = {
  'linux-x64': { name: 'linux-amd64', ext: '' },
  'darwin-x64': { name: 'darwin-amd64', ext: '' },
  'darwin-arm64': { name: 'darwin-arm64', ext: '' },
  'win32-x64': { name: 'windows-amd64', ext: '.exe' },
};

const target = platformMap[`${platform}-${arch}`] || platformMap['linux-x64'];

const VERSION = 'v1.0.0';
const REPO = 'WAH-ISHAN/backlist-npm';
const BIN_NAME = `devops-${target.name}${target.ext}`;
const DOWNLOAD_URL = `https://github.com/${REPO}/releases/download/${VERSION}/${BIN_NAME}`;

const BINARY_PATH = resolve(ROOT, 'bin', `devops${ext}`);

console.log(`Downloading DevOps CLI for ${platform}-${arch}...`);
console.log(`URL: ${DOWNLOAD_URL}`);
console.log(`Target: ${BINARY_PATH}`);

// Create bin directory
mkdirSync(resolve(ROOT, 'bin'), { recursive: true });

// Download function
function download(url, dest) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;
    
    protocol.get(url, (response) => {
      // Handle redirects
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        console.log(`Redirecting to: ${response.headers.location}`);
        download(response.headers.location, dest).then(resolve).catch(reject);
        return;
      }
      
      if (response.statusCode !== 200) {
        reject(new Error(`HTTP ${response.statusCode}`));
        return;
      }
      
      const file = createWriteStream(dest);
      response.pipe(file);
      
      file.on('finish', () => {
        file.close();
        resolve();
      });
      
      file.on('error', reject);
    }).on('error', reject);
  });
}

// Fallback: create placeholder
async function createPlaceholder() {
  console.log('\nNote: Pre-built binary not available for this platform.');
  console.log('The Node.js implementation will be used instead.');
  
  // Create a marker file
  const marker = `# DevOps CLI Placeholder
# This file indicates the Node.js fallback should be used
NODE_IMPL=1
`;
  
  const markerPath = resolve(ROOT, 'bin', '.node-impl');
  writeFileSync(markerPath, marker);
  console.log(`Created marker at ${markerPath}`);
}

async function main() {
  try {
    // Check if already downloaded
    if (existsSync(BINARY_PATH)) {
      console.log('Binary already exists, skipping download.');
      return;
    }
    
    await download(DOWNLOAD_URL, BINARY_PATH);
    
    // Make executable (Unix only)
    if (platform !== 'win32') {
      const { execSync } = await import('node:child_process');
      execSync(`chmod +x "${BINARY_PATH}"`);
    }
    
    console.log(`\n✓ Downloaded to ${BINARY_PATH}`);
  } catch (err) {
    console.log(`\n✗ Download failed: ${err.message}`);
    await createPlaceholder();
  }
}

main();

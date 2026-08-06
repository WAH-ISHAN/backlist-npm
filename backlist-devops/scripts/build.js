#!/usr/bin/env node

/**
 * Build DevOps CLI
 * 
 * Builds the Go binary for distribution.
 */

import { existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');
const DEV_OPS_DIR = resolve(ROOT, '..', 'devops');

console.log('Building DevOps CLI...');
console.log(`DevOps dir: ${DEV_OPS_DIR}`);

// Check if Go is available
try {
  execSync('go version', { stdio: 'ignore' });
  console.log('Go is available ✓');
} catch {
  console.error('Error: Go is not installed.');
  console.error('Install Go from: https://go.dev/dl/');
  process.exit(1);
}

// Check if devops directory exists
if (!existsSync(DEV_OPS_DIR)) {
  console.error(`Error: DevOps directory not found at ${DEV_OPS_DIR}`);
  process.exit(1);
}

// Create bin directory
mkdirSync(resolve(ROOT, 'bin'), { recursive: true });

// Build function
function build(platform, arch, outputName) {
  return new Promise((resolve, reject) => {
    console.log(`\nBuilding ${outputName}...`);
    
    const env = {
      ...process.env,
      GOOS: platform,
      GOARCH: arch,
      CGO_ENABLED: '0',
    };
    
    const proc = spawn('go', ['build', '-ldflags=-s -w', '-o', `bin/${outputName}`, './cmd/devops'], {
      cwd: DEV_OPS_DIR,
      env,
      stdio: 'inherit',
    });
    
    proc.on('close', (code) => {
      if (code === 0) {
        console.log(`✓ Built ${outputName}`);
        resolve();
      } else {
        reject(new Error(`Build failed with code ${code}`));
      }
    });
  });
}

async function main() {
  try {
    // Download Go dependencies
    console.log('Downloading dependencies...');
    execSync('go mod download', { cwd: DEV_OPS_DIR, stdio: 'inherit' });
    
    // Build for multiple platforms
    const builds = [
      ['linux', 'amd64', 'devops-linux-amd64'],
      ['linux', 'arm64', 'devops-linux-arm64'],
      ['darwin', 'amd64', 'devops-darwin-amd64'],
      ['darwin', 'arm64', 'devops-darwin-arm64'],
      ['windows', 'amd64', 'devops-windows-amd64.exe'],
    ];
    
    for (const [platform, arch, name] of builds) {
      try {
        await build(platform, arch, name);
      } catch (err) {
        console.warn(`Warning: ${name} build failed (${err.message})`);
      }
    }
    
    console.log('\n✓ Build complete!');
    console.log('Binaries are in the bin/ directory.');
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

main();

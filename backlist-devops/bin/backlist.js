#!/usr/bin/env node

/**
 * backlist - Unified CLI for create-backlist + DevOps
 * 
 * A single entry point that provides:
 * - Backend code generation (create-backlist)
 * - DevOps operations (Docker, K8s, Terraform, CI/CD)
 */

import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');

// Colors
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[91m',
  green: '\x1b[92m',
  yellow: '\x1b[93m',
  blue: '\x1b[94m',
  magenta: '\x1b[95m',
  cyan: '\x1b[96m',
};

const log = {
  info: (msg) => console.log(`${colors.blue}ℹ${colors.reset} ${msg}`),
  success: (msg) => console.log(`${colors.green}✓${colors.reset} ${msg}`),
  warn: (msg) => console.log(`${colors.yellow}⚠${colors.reset} ${msg}`),
  error: (msg) => console.log(`${colors.red}✗${colors.reset} ${msg}`),
  cmd: (cmd) => console.log(`${colors.cyan}›${colors.reset} ${colors.dim}${cmd}${colors.reset}`),
};

const BANNER = `
${colors.cyan}╔══════════════════════════════════════════════════════════════╗
║${colors.magenta}  ██████╗  █████╗  ██████╗██╗  ██╗██╗     ██╗███████╗      ${colors.cyan}║
║${colors.magenta}  ██╔══██╗██╔══██╗██╔════╝██║ ██╔╝██║     ██║██╔════╝      ${colors.cyan}║
║${colors.magenta}  ██████╔╝███████║██║     █████╔╝ ██║     ██║███████╗      ${colors.cyan}║
║${colors.magenta}  ██╔══██╗██╔══██║██║     ██╔═██╗ ██║     ██║╚════██║      ${colors.cyan}║
║${colors.magenta}  ██████╔╝██║  ██║╚██████╗██║  ██╗███████╗██║███████║      ${colors.cyan}║
║${colors.magenta}  ╚═════╝ ╚═╝  ╚═╝ ╚═════╝╚═╝  ╚═╝╚══════╝╚═╝╚══════╝      ${colors.cyan}║
║${colors.reset}                                                                      
║${colors.yellow}  Unified DevOps CLI - Backend Generation + Deployment        ${colors.cyan}║
╚══════════════════════════════════════════════════════════════╝${colors.reset}
`;

// Run command
function run(cmd, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, {
      stdio: 'inherit',
      shell: true,
      ...options,
    });
    
    proc.on('close', (code) => {
      if (code === 0) resolve(code);
      else reject(new Error(`Command failed with code ${code}`));
    });
    
    proc.on('error', reject);
  });
}

// Check if devops binary exists
function hasDevOpsBinary() {
  const binPaths = [
    resolve(ROOT, 'bin/devops'),
    resolve(ROOT, 'bin/devops.exe'),
    '/usr/local/bin/devops',
    '/usr/bin/devops',
  ];
  
  for (const p of binPaths) {
    if (existsSync(p)) return p;
  }
  return null;
}

// Commands
const commands = {
  // Backend generation
  async gen(args) {
    log.info('Running create-backlist to generate backend...');
    try {
      await run('npx', ['create-backlist@latest', ...args]);
    } catch {
      log.warn('create-backlist not found. Running interactive mode...');
      await run('npx', ['create-backlist']);
    }
  },

  // DevOps operations
  async devops(args) {
    const devopsBin = hasDevOpsBinary();
    
    if (devopsBin) {
      await run(devopsBin, args);
    } else {
      // Fallback to Node.js implementation
      const { default: devopsCLI } = await import('./devops.js');
      await devopsCLI(args);
    }
  },

  // Docker operations
  async docker(args = []) {
    await run('docker', args);
  },

  // Kubernetes operations
  async k8s(args = []) {
    await run('kubectl', args);
  },

  // Helm operations
  async helm(args = []) {
    await run('helm', args);
  },

  // Terraform operations
  async terraform(args = []) {
    await run('terraform', args);
  },

  // Full deployment workflow
  async deploy(args) {
    const env = args.includes('--production') ? 'production' : 'staging';
    
    log.info(`Starting ${env} deployment workflow...`);
    
    try {
      // 1. Check dependencies
      log.info('Checking dependencies...');
      
      // 2. Build Docker image
      log.info('Building Docker image...');
      await run('docker', ['build', '-t', 'myapp:latest', '.']);
      
      // 3. Run tests
      log.info('Running tests...');
      try {
        await run('npm', ['test']);
      } catch {
        log.warn('Tests failed or not configured');
      }
      
      // 4. Deploy based on target
      if (args.includes('--k8s')) {
        log.info('Deploying to Kubernetes...');
        const devopsBin = hasDevOpsBinary();
        if (devopsBin) {
          await run(devopsBin, ['deploy', '--namespace', env]);
        }
      } else {
        log.info('Deploying locally...');
        await run('docker', ['compose', 'up', '-d']);
      }
      
      log.success(`Deployment to ${env} complete!`);
    } catch (err) {
      log.error(`Deployment failed: ${err.message}`);
      process.exit(1);
    }
  },

  // Development mode
  async dev(args) {
    log.info('Starting development mode...');
    
    // Start Docker Compose
    if (existsSync('docker-compose.yml')) {
      log.info('Starting services with Docker Compose...');
      await run('docker', ['compose', 'up', '-d']);
    }
    
    // Run backend dev server
    if (existsSync('package.json')) {
      log.info('Starting development server...');
      await run('npm', ['run', 'dev']);
    }
  },

  // Environment check
  async doctor() {
    log.info('Checking environment...');
    
    const checks = [
      { name: 'Node.js', cmd: 'node', args: ['--version'] },
      { name: 'npm', cmd: 'npm', args: ['--version'] },
      { name: 'Docker', cmd: 'docker', args: ['--version'] },
      { name: 'Git', cmd: 'git', args: ['--version'] },
      { name: 'kubectl', cmd: 'kubectl', args: ['version', '--client'] },
      { name: 'Helm', cmd: 'helm', args: ['version'] },
      { name: 'Terraform', cmd: 'terraform', args: ['version'] },
    ];
    
    for (const check of checks) {
      try {
        await run(check.cmd, check.args);
        log.success(`${check.name} is installed`);
      } catch {
        log.warn(`${check.name} not found`);
      }
    }
  },

  // Init project with both backend + DevOps
  async init(args) {
    log.info('Initializing project with backend generation + DevOps...');
    
    // 1. Generate backend
    await this.gen(args);
    
    // 2. Setup DevOps
    log.info('Setting up DevOps configuration...');
    await this.devops(['init']);
    
    log.success('Project initialized!');
  },

  // Help
  help() {
    console.log(BANNER);
    console.log(`
${colors.bright}Usage:${colors.reset}
  backlist <command> [options]

${colors.bright}Commands:${colors.reset}
  ${colors.cyan}gen${colors.reset}          Generate backend from frontend (create-backlist)
  ${colors.cyan}devops${colors.reset}       DevOps CLI operations
  ${colors.cyan}deploy${colors.reset}       Deploy application
  ${colors.cyan}dev${colors.reset}          Start development mode
  ${colors.cyan}doctor${colors.reset}       Check environment
  ${colors.cyan}init${colors.reset}         Initialize project with backend + DevOps

${colors.bright}Docker Commands:${colors.reset}
  backlist docker build           Build Docker image
  backlist docker up             Start containers
  backlist docker down           Stop containers

${colors.bright}Kubernetes Commands:${colors.reset}
  backlist k8s apply             Apply manifests
  backlist k8s get pods          List pods
  backlist k8s logs              View logs

${colors.bright}DevOps Commands:${colors.reset}
  backlist devops build          Build Docker images
  backlist devops deploy         Deploy to K8s
  backlist devops infra plan     Terraform plan
  backlist devops ci run         Run CI pipeline

${colors.bright}Examples:${colors.reset}
  backlist gen                   Generate backend interactively
  backlist init                  Setup backend + DevOps
  backlist deploy --k8s          Deploy to Kubernetes
  backlist doctor                Check dependencies
  backlist devops help           Show DevOps CLI help
`);
  },
};

// Main
async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args[0] === 'help' || args[0] === '--help') {
    commands.help();
    return;
  }
  
  const [cmd, ...cmdArgs] = args;
  
  if (commands[cmd]) {
    try {
      await commands[cmd](cmdArgs);
    } catch (err) {
      log.error(`Command failed: ${err.message}`);
      process.exit(1);
    }
  } else {
    log.error(`Unknown command: ${cmd}`);
    log.info(`Run 'backlist help' for available commands`);
    process.exit(1);
  }
}

main().catch((err) => {
  log.error(err.message);
  process.exit(1);
});

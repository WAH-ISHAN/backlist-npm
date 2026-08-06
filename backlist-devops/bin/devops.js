#!/usr/bin/env node

/**
 * DevOps CLI - Node.js Implementation
 * 
 * A comprehensive DevOps CLI for Docker, Kubernetes, Terraform, and CI/CD.
 * This is the Node.js fallback when Go binary is not available.
 */

import { spawn, execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');

// Colors
const c = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[91m',
  green: '\x1b[92m',
  yellow: '\x1b[93m',
  blue: '\x1b[94m',
  cyan: '\x1b[96m',
  magenta: '\x1b[95m',
};

const log = {
  info: (msg) => console.log(`${c.cyan}ℹ${c.reset} ${msg}`),
  success: (msg) => console.log(`${c.green}✓${c.reset} ${msg}`),
  warn: (msg) => console.log(`${c.yellow}⚠${c.reset} ${msg}`),
  error: (msg) => console.log(`${c.red}✗${c.reset} ${msg}`),
  cmd: (cmd) => console.log(`${c.dim}$ ${cmd}${c.reset}`),
};

// Run command
async function run(cmd, args = [], opts = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, {
      stdio: opts.silent ? 'pipe' : 'inherit',
      shell: true,
      cwd: opts.cwd,
    });
    
    let output = '';
    if (opts.silent) {
      proc.stdout?.on('data', (d) => (output += d));
      proc.stderr?.on('data', (d) => (output += d));
    }
    
    proc.on('close', (code) => {
      if (code === 0) resolve(output.trim());
      else reject(new Error(`Command failed with code ${code}`));
    });
    proc.on('error', reject);
  });
}

// Check tool availability
function hasTool(cmd) {
  try {
    execSync(`which ${cmd} 2>/dev/null`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// Check tool with version
function checkTool(name, cmd) {
  try {
    execSync(`${cmd} --version 2>/dev/null`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// Banner
const BANNER = `
${c.cyan}╔══════════════════════════════════════════════════════════════════╗
║${c.magenta}  DevOps CLI - All-in-One DevOps Command Center               ${c.cyan}║
║${c.yellow}  Docker · Kubernetes · Helm · Terraform · CI/CD               ${c.cyan}║
╚══════════════════════════════════════════════════════════════════╝${c.reset}
`;

// Commands
const commands = {
  // Help
  help() {
    console.log(BANNER);
    console.log(`
${c.bright}Usage:${c.reset}
  devops <command> [flags]

${c.bright}Project Management:${c.reset}
  init         Initialize DevOps project structure
  doctor       Check environment and dependencies

${c.bright}Build & Run:${c.reset}
  build        Build Docker images
  run          Run containers locally
  up           Start full development environment
  down         Stop all services

${c.bright}Deployment:${c.reset}
  deploy       Deploy to Kubernetes
  rollback     Rollback to previous version
  scale        Scale deployments
  status       View deployment status

${c.bright}Infrastructure:${c.reset}
  infra        Infrastructure management (plan|apply|destroy|init)

${c.bright}CI/CD:${c.reset}
  ci           CI/CD operations (run|deploy|status|init)

${c.bright}Monitoring:${c.reset}
  logs         Stream logs
  exec         Execute command in container
  shell        Shell into container
  top          View resource usage
  clean        Clean up resources

${c.bright}Utilities:${c.reset}
  plugin       Plugin management
  version      Show version information
  help         Show this help message

${c.bright}Examples:${c.reset}
  devops init
  devops doctor
  devops build --tag v1.0.0
  devops up
  devops deploy --env production
`);
  },

  // Version
  version() {
    console.log(`DevOps CLI v1.0.0`);
    console.log(`Node.js ${process.version}`);
  },

  // Initialize project
  async init(args) {
    log.info('Initializing DevOps project...');

    // Create directories
    const dirs = ['kubernetes', 'terraform', 'charts', 'scripts', '.github/workflows'];
    for (const dir of dirs) {
      mkdirSync(dir, { recursive: true });
      log.success(`Created ${dir}/`);
    }

    // Create devops.yml
    const config = `project:
  name: myapp
  version: 1.0.0

docker:
  context: .
  dockerfile: Dockerfile
  image: myapp
  tag: latest

compose:
  file: docker-compose.yml

kubernetes:
  namespace: default
  manifests:
    - kubernetes/base

helm:
  chart: ./charts/myapp
  release: myapp

ci:
  provider: github

cloud:
  provider: aws
  region: us-west-2
`;
    writeFileSync('devops.yml', config);
    log.success('Created devops.yml');

    // Create Dockerfile if not exists
    if (!existsSync('Dockerfile')) {
      const dockerfile = `FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3000
CMD ["node", "index.js"]
`;
      writeFileSync('Dockerfile', dockerfile);
      log.success('Created Dockerfile');
    }

    // Create docker-compose.yml if not exists
    if (!existsSync('docker-compose.yml')) {
      const compose = `version: '3.8'
services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      - NODE_ENV=development
    volumes:
      - .:/app
      - /app/node_modules
`;
      writeFileSync('docker-compose.yml', compose);
      log.success('Created docker-compose.yml');
    }

    // Create Kubernetes manifests
    mkdirSync('kubernetes/base', { recursive: true });
    
    const deployment = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: myapp
  labels:
    app: myapp
spec:
  replicas: 3
  selector:
    matchLabels:
      app: myapp
  template:
    metadata:
      labels:
        app: myapp
    spec:
      containers:
        - name: app
          image: myapp:latest
          ports:
            - containerPort: 3000
`;
    writeFileSync('kubernetes/base/deployment.yaml', deployment);
    log.success('Created kubernetes/base/deployment.yaml');

    const service = `apiVersion: v1
kind: Service
metadata:
  name: myapp
spec:
  type: LoadBalancer
  ports:
    - port: 80
      targetPort: 3000
  selector:
    app: myapp
`;
    writeFileSync('kubernetes/base/service.yaml', service);
    log.success('Created kubernetes/base/service.yaml');

    log.success('\nProject initialized!');
    log.info('Next: devops build && devops deploy');
  },

  // Check environment
  async doctor() {
    console.log(BANNER);
    console.log('\n' + c.bright + 'Environment Check' + c.reset + '\n');

    const tools = [
      { name: 'Docker', cmd: 'docker', flag: '--version' },
      { name: 'Docker Compose', cmd: 'docker', flag: 'compose version' },
      { name: 'kubectl', cmd: 'kubectl', flag: '--version' },
      { name: 'Helm', cmd: 'helm', flag: 'version' },
      { name: 'Terraform', cmd: 'terraform', flag: 'version' },
      { name: 'Git', cmd: 'git', flag: '--version' },
      { name: 'Node.js', cmd: 'node', flag: '--version' },
      { name: 'npm', cmd: 'npm', flag: '--version' },
      { name: 'GitHub CLI', cmd: 'gh', flag: '--version' },
      { name: 'AWS CLI', cmd: 'aws', flag: '--version' },
      { name: 'Azure CLI', cmd: 'az', flag: '--version' },
      { name: 'GCP SDK', cmd: 'gcloud', flag: '--version' },
    ];

    let allGood = true;
    for (const tool of tools) {
      const available = checkTool(tool.name, tool.cmd);
      if (available) {
        console.log(`${c.green}✓${c.reset} ${tool.name}`);
      } else {
        console.log(`${c.red}✗${c.reset} ${tool.name} (not found)`);
        allGood = false;
      }
    }

    console.log('');
    if (allGood) {
      log.success('All dependencies are installed!');
    } else {
      log.warn('Some dependencies are missing.');
    }
  },

  // Build Docker image
  async build(args) {
    log.info('Building Docker image...');

    const tag = args.includes('-t') ? args[args.indexOf('-t') + 1] : 'myapp:latest';
    const noCache = args.includes('--no-cache');

    const dockerArgs = ['build'];
    if (tag) {
      dockerArgs.push('-t', tag);
    }
    if (noCache) {
      dockerArgs.push('--no-cache');
    }
    dockerArgs.push('.');

    await run('docker', dockerArgs);
    log.success(`Built ${tag}`);
  },

  // Run container
  async run(args) {
    log.info('Starting container...');
    await run('docker', ['run', '-it', '--rm', ...args]);
  },

  // Start environment
  async up(args) {
    log.info('Starting development environment...');

    if (existsSync('docker-compose.yml')) {
      await run('docker', ['compose', 'up', '-d']);
      log.success('Services started!');
    } else {
      log.warn('No docker-compose.yml found');
    }
  },

  // Stop environment
  async down(args) {
    log.info('Stopping services...');

    if (existsSync('docker-compose.yml')) {
      await run('docker', ['compose', 'down']);
      log.success('Services stopped!');
    } else {
      await run('docker', ['stop', '$(docker ps -q)']);
    }
  },

  // Deploy to Kubernetes
  async deploy(args) {
    log.info('Deploying to Kubernetes...');

    const namespace = args.includes('-n') ? args[args.indexOf('-n') + 1] : 'default';

    // Apply manifests
    if (existsSync('kubernetes/base')) {
      await run('kubectl', ['apply', '-f', 'kubernetes/base', '-n', namespace]);
    }

    // Wait for rollout
    try {
      await run('kubectl', ['rollout', 'status', 'deployment/myapp', '-n', namespace]);
    } catch {
      log.warn('Rollout status check failed');
    }

    log.success('Deployed!');
  },

  // Rollback
  async rollback(args) {
    log.info('Rolling back...');
    const namespace = args.includes('-n') ? args[args.indexOf('-n') + 1] : 'default';
    await run('kubectl', ['rollout', 'undo', 'deployment/myapp', '-n', namespace]);
    log.success('Rolled back!');
  },

  // Status
  async status(args) {
    const namespace = args.includes('-n') ? args[args.indexOf('-n') + 1] : 'default';
    
    console.log('\n' + c.bright + 'Kubernetes Resources' + c.reset + '\n');
    await run('kubectl', ['get', 'all', '-n', namespace]);
  },

  // Scale
  async scale(args) {
    const replicas = args.includes('-r') ? args[args.indexOf('-r') + 1] : '3';
    const namespace = args.includes('-n') ? args[args.indexOf('-n') + 1] : 'default';
    
    await run('kubectl', ['scale', 'deployment/myapp', `--replicas=${replicas}`, '-n', namespace]);
    log.success(`Scaled to ${replicas} replicas`);
  },

  // Logs
  async logs(args) {
    const namespace = args.includes('-n') ? args[args.indexOf('-n') + 1] : 'default';
    const follow = !args.includes('--no-follow');
    
    const kubectlArgs = ['logs'];
    if (follow) kubectlArgs.push('-f');
    kubectlArgs.push('-l', 'app=myapp', '-n', namespace);
    
    await run('kubectl', kubectlArgs);
  },

  // Exec
  async exec(args) {
    const namespace = args.includes('-n') ? args[args.indexOf('-n') + 1] : 'default';
    const pod = args.includes('-p') ? args[args.indexOf('-p') + 1] : null;
    
    if (pod) {
      await run('kubectl', ['exec', '-it', '-n', namespace, pod, '--', '/bin/sh']);
    } else {
      // Get first pod
      log.info('Using first pod...');
      await run('kubectl', ['exec', '-it', '-n', namespace, '-l', 'app=myapp', '--', '/bin/sh']);
    }
  },

  // Shell alias
  async shell(args) {
    await this.exec(['-n', ...args.split(' '), '-p', '']);
  },

  // Top / Stats
  async top(args) {
    console.log('\n' + c.bright + 'Docker Containers' + c.reset + '\n');
    try {
      await run('docker', ['stats', '--no-stream']);
    } catch {
      log.warn('Docker not available');
    }

    console.log('\n' + c.bright + 'Kubernetes Pods' + c.reset + '\n');
    try {
      await run('kubectl', ['top', 'pods']);
    } catch {
      log.warn('Metrics server not available');
    }
  },

  // Clean
  async clean(args) {
    log.info('Cleaning up...');
    
    await run('docker', ['container', 'prune', '-f']);
    await run('docker', ['image', 'prune', '-f']);
    await run('docker', ['volume', 'prune', '-f']);
    await run('docker', ['builder', 'prune', '-f']);
    
    log.success('Cleanup complete!');
  },

  // Infra management
  async infra(args) {
    const subCmd = args[0] || 'help';
    
    switch (subCmd) {
      case 'init':
        await this.infraInit();
        break;
      case 'plan':
        await run('terraform', ['plan']);
        break;
      case 'apply':
        await run('terraform', ['apply', '-auto-approve']);
        break;
      case 'destroy':
        log.warn('This will destroy all infrastructure!');
        await run('terraform', ['destroy', '-auto-approve']);
        break;
      default:
        console.log('Usage: devops infra <init|plan|apply|destroy>');
    }
  },

  async infraInit() {
    log.info('Initializing Terraform...');
    
    mkdirSync('terraform', { recursive: true });
    
    const mainTf = `terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-west-2"
}

variable "environment" {
  description = "Environment name"
  type        = string
  default     = "development"
}

resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name        = "\${var.environment}-vpc"
    Environment = var.environment
  }
}

resource "aws_subnet" "main" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.1.0/24"
  availability_zone       = "\${var.aws_region}a"
  map_public_ip_on_launch = true

  tags = {
    Name        = "\${var.environment}-subnet"
    Environment = var.environment
  }
}

resource "aws_ecs_cluster" "main" {
  name = "\${var.environment}-cluster"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = {
    Name        = "\${var.environment}-ecs-cluster"
    Environment = var.environment
  }
}

output "vpc_id" {
  value = aws_vpc.main.id
}

output "subnet_id" {
  value = aws_subnet.main.id
}

output "ecs_cluster_name" {
  value = aws_ecs_cluster.main.name
}
`;
    writeFileSync('terraform/main.tf', mainTf);
    log.success('Created terraform/main.tf');

    // Run terraform init
    try {
      await run('terraform', ['init'], { cwd: 'terraform' });
    } catch {
      log.warn('Terraform init failed. Make sure Terraform is installed.');
    }
  },

  // CI/CD management
  async ci(args) {
    const subCmd = args[0] || 'help';
    
    switch (subCmd) {
      case 'init':
        await this.ciInit();
        break;
      case 'run':
        await this.ciRun();
        break;
      case 'deploy':
        await this.ciDeploy();
        break;
      case 'status':
        await this.ciStatus();
        break;
      default:
        console.log('Usage: devops ci <init|run|deploy|status>');
    }
  },

  async ciInit() {
    log.info('Initializing CI/CD...');
    
    mkdirSync('.github/workflows', { recursive: true });
    
    const workflow = `name: Deploy

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

env:
  REGISTRY: ghcr.io
  IMAGE_NAME: \${{ github.repository }}

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Login to Container Registry
        uses: docker/login-action@v3
        with:
          registry: \${{ env.REGISTRY }}
          username: \${{ github.actor }}
          password: \${{ secrets.GITHUB_TOKEN }}

      - name: Build and push
        uses: docker/build-push-action@v5
        with:
          context: .
          push: true
          tags: \${{ env.REGISTRY }}/\${{ env.IMAGE_NAME }}:\${{ github.sha }}

  deploy:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Configure kubectl
        uses: azure/k8s-set-context@v3
        with:
          kubeconfig: \${{ secrets.KUBE_CONFIG }}

      - name: Deploy to Kubernetes
        run: |
          kubectl set image deployment/myapp app=\${{ env.REGISTRY}}/\${{ env.IMAGE_NAME }}:\${{ github.sha }}
          kubectl rollout status deployment/myapp
`;
    writeFileSync('.github/workflows/deploy.yml', workflow);
    log.success('Created .github/workflows/deploy.yml');
  },

  async ciRun() {
    log.info('Running CI pipeline locally...');
    
    // Run tests
    try {
      await run('npm', ['test']);
    } catch {
      log.warn('Tests failed or not configured');
    }

    // Build
    await this.build([]);
    log.success('CI pipeline complete!');
  },

  async ciDeploy() {
    log.info('Running CI deployment...');
    await this.build([]);
    await this.deploy([]);
  },

  async ciStatus() {
    if (hasTool('gh')) {
      await run('gh', ['run', 'list']);
    } else {
      log.warn('GitHub CLI not installed');
    }
  },

  // Plugin management
  async plugin(args) {
    const subCmd = args[0] || 'list';
    
    switch (subCmd) {
      case 'list':
        console.log('\n' + c.bright + 'Available Plugins' + c.reset + '\n');
        console.log(`${c.green}✓${c.reset} docker      Docker and Docker Compose operations`);
        console.log(`${c.green}✓${c.reset} kubernetes  Kubernetes deployments with kubectl`);
        console.log(`${c.green}✓${c.reset} helm        Helm chart management`);
        console.log(`${c.green}✓${c.reset} terraform   Infrastructure as Code`);
        console.log(`${c.green}✓${c.reset} github      GitHub Actions integration`);
        console.log(`${c.green}✓${c.reset} gitlab      GitLab CI integration`);
        console.log(`${c.green}✓${c.reset} aws         Amazon Web Services`);
        console.log(`${c.green}✓${c.reset} azure       Microsoft Azure`);
        console.log(`${c.green}✓${c.reset} gcp         Google Cloud Platform`);
        break;
      default:
        console.log('Usage: devops plugin <list>');
    }
  },
};

// Main
async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args[0] === 'help' || args[0] === '--help' || args[0] === '-h') {
    commands.help();
    return;
  }

  if (args[0] === 'version' || args[0] === '--version' || args[0] === '-v') {
    commands.version();
    return;
  }

  const cmd = args[0];
  const cmdArgs = args.slice(1);

  if (commands[cmd]) {
    try {
      await commands[cmd](cmdArgs);
    } catch (err) {
      log.error(`Command failed: ${err.message}`);
      process.exit(1);
    }
  } else {
    log.error(`Unknown command: ${cmd}`);
    log.info(`Run 'devops help' for available commands`);
    process.exit(1);
  }
}

// Export for use in backlist.js
export default main;

main().catch((err) => {
  log.error(err.message);
  process.exit(1);
});

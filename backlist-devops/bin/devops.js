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
║${c.yellow}  Docker · Kubernetes · Helm · Terraform · CI/CD · Cloud       ${c.cyan}║
║${c.yellow}  Monitoring · QA · Backend Generation                         ${c.cyan}║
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

${c.bright}Helm Charts:${c.reset}
  helm         Helm chart operations (create|install|upgrade|list|package)

${c.bright}Infrastructure:${c.reset}
  infra        Infrastructure management (plan|apply|destroy|init)

${c.bright}CI/CD:${c.reset}
  ci           CI/CD operations (run|deploy|status|init)
  pipeline     Full local pipeline (test -> build -> deploy)

${c.bright}Multi-Cloud:${c.reset}
  cloud        Cloud operations (status|aws|azure|gcp|eks|aks|gke|login)

${c.bright}Monitoring:${c.reset}
  monitor      Observability stack (up|down|status|logs|init) — Prometheus + Grafana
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
  devops helm create myapp
  devops cloud status
  devops monitor up
`);
  },

  // Version
  version() {
    console.log(`DevOps CLI v2.0.0 (All-in-One Engine)`);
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

  // Full local pipeline: test -> build -> deploy
  async pipeline(args) {
    log.info('Running full pipeline: test → build → deploy');

    // 1. Tests
    if (existsSync('package.json')) {
      log.info('Step 1/3 — Running tests...');
      try {
        await run('npm', ['test']);
        log.success('Tests passed');
      } catch {
        log.warn('Tests failed or not configured — continuing');
      }
    }

    // 2. Build
    log.info('Step 2/3 — Building Docker image...');
    await this.build([]);

    // 3. Deploy
    log.info('Step 3/3 — Deploying...');
    if (args.includes('--helm')) {
      await this.helm(['upgrade']);
    } else {
      await this.deploy([]);
    }

    log.success('Pipeline complete!');
  },

  // ── Helm chart management ────────────────────────────────────────────
  async helm(args) {
    const sub = args[0] || 'help';

    switch (sub) {
      case 'create': {
        const name = args[1] || 'myapp';
        await this.helmCreate(name);
        break;
      }
      case 'install': {
        const name     = args.includes('-n') ? args[args.indexOf('-n') + 1] : 'myapp';
        const ns       = args.includes('--namespace') ? args[args.indexOf('--namespace') + 1] : 'default';
        const chart    = args.includes('-c') ? args[args.indexOf('-c') + 1] : `./charts/${name}`;
        await run('helm', ['install', name, chart, '--namespace', ns, '--create-namespace']);
        log.success(`Helm release '${name}' installed`);
        break;
      }
      case 'upgrade': {
        const name  = args.includes('-n') ? args[args.indexOf('-n') + 1] : 'myapp';
        const ns    = args.includes('--namespace') ? args[args.indexOf('--namespace') + 1] : 'default';
        const chart = args.includes('-c') ? args[args.indexOf('-c') + 1] : `./charts/${name}`;
        await run('helm', ['upgrade', name, chart, '--namespace', ns, '--install']);
        log.success(`Helm release '${name}' upgraded`);
        break;
      }
      case 'list':
        await run('helm', ['list', '-A']);
        break;
      case 'status': {
        const name = args[1] || 'myapp';
        await run('helm', ['status', name]);
        break;
      }
      case 'uninstall': {
        const name = args[1] || 'myapp';
        const ns   = args.includes('--namespace') ? args[args.indexOf('--namespace') + 1] : 'default';
        await run('helm', ['uninstall', name, '--namespace', ns]);
        break;
      }
      case 'package': {
        const name = args[1] || 'myapp';
        await run('helm', ['package', `./charts/${name}`]);
        break;
      }
      case 'template': {
        const name = args[1] || 'myapp';
        await run('helm', ['template', name, `./charts/${name}`]);
        break;
      }
      case 'repo': {
        const repoCmd = args[1] || 'list';
        if (repoCmd === 'add') {
          const repoName = args[2];
          const repoUrl  = args[3];
          if (!repoName || !repoUrl) {
            log.error('Usage: devops helm repo add <name> <url>');
            break;
          }
          await run('helm', ['repo', 'add', repoName, repoUrl]);
        } else {
          await run('helm', ['repo', repoCmd]);
        }
        break;
      }
      default:
        console.log(`
${c.bright}Helm Chart Commands:${c.reset}
  helm create <name>            Scaffold a new Helm chart
  helm install [--namespace]    Install release (default: myapp)
  helm upgrade [--namespace]    Upgrade/install release
  helm list                     List releases (all namespaces)
  helm status <release>         Release status
  helm uninstall <release>      Remove a release
  helm package <name>           Package chart into .tgz
  helm template <name>          Render chart templates
  helm repo <add|list|update>   Manage Helm repositories
`);
    }
  },

  async helmCreate(name) {
    log.info(`Scaffolding Helm chart '${name}'...`);
    mkdirSync(`charts/${name}/templates`, { recursive: true });

    const chartYaml = `apiVersion: v2
name: ${name}
description: A Helm chart for ${name} generated by Backlist DevOps CLI
type: application
version: 0.1.0
appVersion: "1.0.0"
`;
    writeFileSync(`charts/${name}/Chart.yaml`, chartYaml);
    log.success(`Created charts/${name}/Chart.yaml`);

    const valuesYaml = `replicaCount: 3

image:
  repository: myapp
  tag: latest
  pullPolicy: IfNotPresent

service:
  type: ClusterIP
  port: 80
  targetPort: 3000

ingress:
  enabled: false
  className: ""
  hosts:
    - host: myapp.local
      paths:
        - path: /
          pathType: Prefix

resources:
  limits:
    cpu: 500m
    memory: 512Mi
  requests:
    cpu: 250m
    memory: 256Mi

autoscaling:
  enabled: false
  minReplicas: 1
  maxReplicas: 10
  targetCPUUtilizationPercentage: 80
`;
    writeFileSync(`charts/${name}/values.yaml`, valuesYaml);
    log.success(`Created charts/${name}/values.yaml`);

    const deploymentYaml = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "${name}.fullname" . }}
  labels:
    app.kubernetes.io/name: {{ include "${name}.name" . }}
    app.kubernetes.io/instance: {{ .Release.Name }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app.kubernetes.io/name: {{ include "${name}.name" . }}
      app.kubernetes.io/instance: {{ .Release.Name }}
  template:
    metadata:
      labels:
        app.kubernetes.io/name: {{ include "${name}.name" . }}
        app.kubernetes.io/instance: {{ .Release.Name }}
    spec:
      containers:
        - name: {{ .Chart.Name }}
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          imagePullPolicy: {{ .Values.image.pullPolicy }}
          ports:
            - name: http
              containerPort: {{ .Values.service.targetPort }}
              protocol: TCP
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
`;
    writeFileSync(`charts/${name}/templates/deployment.yaml`, deploymentYaml);
    log.success(`Created charts/${name}/templates/deployment.yaml`);

    const serviceYaml = `apiVersion: v1
kind: Service
metadata:
  name: {{ include "${name}.fullname" . }}
  labels:
    app.kubernetes.io/name: {{ include "${name}.name" . }}
    app.kubernetes.io/instance: {{ .Release.Name }}
spec:
  type: {{ .Values.service.type }}
  ports:
    - port: {{ .Values.service.port }}
      targetPort: {{ .Values.service.targetPort }}
      protocol: TCP
      name: http
  selector:
    app.kubernetes.io/name: {{ include "${name}.name" . }}
    app.kubernetes.io/instance: {{ .Release.Name }}
`;
    writeFileSync(`charts/${name}/templates/service.yaml`, serviceYaml);
    log.success(`Created charts/${name}/templates/service.yaml`);

    const helpers = `{{- define "${name}.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "${name}.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}
`;
    writeFileSync(`charts/${name}/templates/_helpers.tpl`, helpers);
    log.success(`Created charts/${name}/templates/_helpers.tpl`);

    log.success(`Helm chart '${name}' created! Next: helm install -n ${name} -c ./charts/${name}`);
  },

  // ── Multi-cloud operations ───────────────────────────────────────────
  async cloud(args) {
    const sub = args[0] || 'status';

    switch (sub) {
      case 'status':
        await this.cloudStatus();
        break;
      case 'aws':
        await run('aws', args.slice(1));
        break;
      case 'azure':
      case 'az':
        await run('az', args.slice(1));
        break;
      case 'gcp':
      case 'gcloud':
        await run('gcloud', args.slice(1));
        break;
      case 'login': {
        const provider = args[1] || '';
        if (provider === 'aws')      await run('aws', ['sso', 'login']);
        else if (provider === 'azure' || provider === 'az') await run('az', ['login']);
        else if (provider === 'gcp' || provider === 'gcloud') await run('gcloud', ['auth', 'login']);
        else {
          log.info('Login commands:');
          log.info('  devops cloud login aws    → aws sso login');
          log.info('  devops cloud login azure  → az login');
          log.info('  devops cloud login gcp    → gcloud auth login');
        }
        break;
      }
      case 'eks': {
        const name   = args[1] || 'myapp-cluster';
        const region = args.includes('--region') ? args[args.indexOf('--region') + 1] : 'us-west-2';
        log.info(`Creating EKS cluster '${name}' in ${region}...`);
        if (hasTool('eksctl')) {
          await run('eksctl', ['create', 'cluster', '--name', name, '--region', region]);
        } else {
          log.warn('eksctl not found. Install: https://eksctl.io/');
        }
        break;
      }
      case 'aks': {
        const name = args[1] || 'myapp-cluster';
        const rg   = args.includes('--rg') ? args[args.indexOf('--rg') + 1] : 'backlist-rg';
        log.info(`Creating AKS cluster '${name}' in resource group '${rg}'...`);
        if (hasTool('az')) {
          await run('az', ['group', 'create', '--name', rg, '--location', 'eastus']);
          await run('az', ['aks', 'create', '--resource-group', rg, '--name', name, '--node-count', '3', '--enable-addons', 'monitoring']);
          await run('az', ['aks', 'get-credentials', '--resource-group', rg, '--name', name]);
        } else {
          log.warn('Azure CLI not found. Install: https://aka.ms/installazurecliwindows');
        }
        break;
      }
      case 'gke': {
        const name = args[1] || 'myapp-cluster';
        const zone = args.includes('--zone') ? args[args.indexOf('--zone') + 1] : 'us-central1-a';
        log.info(`Creating GKE cluster '${name}' in ${zone}...`);
        if (hasTool('gcloud')) {
          await run('gcloud', ['container', 'clusters', 'create', name, '--zone', zone, '--num-nodes', '3']);
          await run('gcloud', ['container', 'clusters', 'get-credentials', name, '--zone', zone]);
        } else {
          log.warn('gcloud SDK not found. Install: https://cloud.google.com/sdk/docs/install');
        }
        break;
      }
      default:
        console.log(`
${c.bright}Cloud Commands:${c.reset}
  cloud status                 Check cloud CLIs + current contexts
  cloud login <aws|azure|gcp>  Authenticate with a provider
  cloud aws <cmd...>           Run any AWS CLI command
  cloud azure <cmd...>         Run any Azure CLI command
  cloud gcp <cmd...>           Run any GCP SDK command
  cloud eks <name>             Create AWS EKS cluster (eksctl)
  cloud aks <name>             Create Azure AKS cluster (az)
  cloud gke <name>             Create Google GKE cluster (gcloud)
`);
    }
  },

  async cloudStatus() {
    console.log('\n' + c.bright + 'Cloud Provider Status' + c.reset + '\n');

    const providers = [
      { name: 'AWS',       cmd: 'aws',    check: ['--version'] },
      { name: 'Azure',     cmd: 'az',     check: ['version'] },
      { name: 'GCP',       cmd: 'gcloud', check: ['--version'] },
      { name: 'AWS (eksctl)', cmd: 'eksctl', check: ['version'] },
    ];

    for (const p of providers) {
      if (hasTool(p.cmd)) {
        console.log(`${c.green}✓${c.reset} ${p.name} CLI installed`);
      } else {
        console.log(`${c.red}✗${c.reset} ${p.name} CLI not found`);
      }
    }

    // Current contexts
    if (hasTool('aws')) {
      try {
        const whoami = execSync('aws sts get-caller-identity --output text 2>/dev/null', { encoding: 'utf8' }).trim().split('\t');
        console.log(`${c.cyan}↳${c.reset} AWS identity: ${whoami[0] || 'unknown'} (${whoami[1] || 'unknown'})`);
      } catch {
        console.log(`${c.yellow}↳${c.reset} AWS: not authenticated (run: devops cloud login aws)`);
      }
    }
    if (hasTool('az')) {
      try {
        const account = execSync('az account show --query "{name:name, id:id}" -o tsv 2>/dev/null', { encoding: 'utf8' }).trim().split('\t');
        console.log(`${c.cyan}↳${c.reset} Azure account: ${account[0] || 'unknown'} (${account[1] || 'unknown'})`);
      } catch {
        console.log(`${c.yellow}↳${c.reset} Azure: not authenticated (run: devops cloud login azure)`);
      }
    }
    if (hasTool('gcloud')) {
      try {
        const acct = execSync('gcloud config get-value account 2>/dev/null', { encoding: 'utf8' }).trim();
        console.log(`${c.cyan}↳${c.reset} GCP account: ${acct || 'not authenticated'} (run: devops cloud login gcp)`);
      } catch {
        console.log(`${c.yellow}↳${c.reset} GCP: not authenticated (run: devops cloud login gcp)`);
      }
    }

    // Kubernetes contexts
    if (hasTool('kubectl')) {
      try {
        const ctx = execSync('kubectl config current-context 2>/dev/null', { encoding: 'utf8' }).trim();
        console.log(`${c.cyan}↳${c.reset} Current k8s context: ${ctx || 'none'}`);
      } catch {
        console.log(`${c.yellow}↳${c.reset} No active k8s context`);
      }
    }
    console.log('');
  },

  // ── Monitoring stack (Prometheus + Grafana) ──────────────────────────
  async monitor(args) {
    const sub = args[0] || 'status';

    switch (sub) {
      case 'init':
        this.monitorInit();
        break;
      case 'up':
        this.monitorInit();
        log.info('Starting monitoring stack (Prometheus + Grafana)...');
        try {
          await run('docker', ['compose', '-f', 'docker-compose.monitoring.yml', 'up', '-d']);
          log.success('Monitoring stack is running!');
          log.info('  Prometheus: http://localhost:9090');
          log.info('  Grafana:    http://localhost:3001  (admin / admin)');
        } catch {
          log.error('Failed to start monitoring. Is Docker running?');
        }
        break;
      case 'down':
        log.info('Stopping monitoring stack...');
        await run('docker', ['compose', '-f', 'docker-compose.monitoring.yml', 'down']);
        log.success('Monitoring stack stopped');
        break;
      case 'status':
        await this.monitorStatus();
        break;
      case 'logs':
        await run('docker', ['compose', '-f', 'docker-compose.monitoring.yml', 'logs', '--tail=100', '-f']);
        break;
      default:
        console.log(`
${c.bright}Monitoring Commands:${c.reset}
  monitor init      Generate Prometheus + Grafana configs
  monitor up        Start the observability stack (Docker)
  monitor down      Stop the observability stack
  monitor status    Check stack health + scrape targets
  monitor logs      Stream Prometheus/Grafana logs
`);
    }
  },

  monitorInit() {
    log.info('Generating monitoring configuration...');
    mkdirSync('monitoring', { recursive: true });

    const prometheusYml = `global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'prometheus'
    static_configs:
      - targets: ['localhost:9090']

  - job_name: 'app'
    metrics_path: /metrics
    static_configs:
      - targets: ['host.docker.internal:3000']

  - job_name: 'node'
    static_configs:
      - targets: ['node-exporter:9100']

  - job_name: 'cadvisor'
    static_configs:
      - targets: ['cadvisor:8080']
`;
    writeFileSync('monitoring/prometheus.yml', prometheusYml);
    log.success('Created monitoring/prometheus.yml');

    const composeYml = `services:
  prometheus:
    image: prom/prometheus:latest
    container_name: backlist-prometheus
    ports:
      - "9090:9090"
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
    restart: unless-stopped

  grafana:
    image: grafana/grafana:latest
    container_name: backlist-grafana
    ports:
      - "3001:3000"
    environment:
      - GF_SECURITY_ADMIN_USER=admin
      - GF_SECURITY_ADMIN_PASSWORD=admin
    volumes:
      - grafana-data:/var/lib/grafana
    depends_on:
      - prometheus
    restart: unless-stopped

  node-exporter:
    image: prom/node-exporter:latest
    container_name: backlist-node-exporter
    ports:
      - "9100:9100"
    restart: unless-stopped

  cadvisor:
    image: gcr.io/cadvisor/cadvisor:latest
    container_name: backlist-cadvisor
    ports:
      - "8080:8080"
    volumes:
      - /:/rootfs:ro
      - /var/run:/var/run:ro
      - /sys:/sys:ro
      - /var/lib/docker/:/var/lib/docker:ro
    restart: unless-stopped

volumes:
  grafana-data:
`;
    writeFileSync('docker-compose.monitoring.yml', composeYml);
    log.success('Created docker-compose.monitoring.yml');
  },

  async monitorStatus() {
    console.log('\n' + c.bright + 'Monitoring Stack Status' + c.reset + '\n');

    try {
      await run('docker', ['compose', '-f', 'docker-compose.monitoring.yml', 'ps']);
    } catch {
      log.warn('Monitoring stack not running (docker compose ps failed)');
    }

    // Prometheus targets health
    try {
      const out = execSync('curl -s http://localhost:9090/api/v1/targets 2>/dev/null || echo ""', { encoding: 'utf8' });
      if (out) {
        const targets = JSON.parse(out).data?.activeTargets || [];
        console.log('\n' + c.bright + 'Scrape Targets' + c.reset + '\n');
        for (const t of targets) {
          const state = t.health === 'up' ? `${c.green}✓${c.reset}` : `${c.red}✗${c.reset}`;
          console.log(`  ${state} ${t.scrapePool} → ${t.scrapeUrl}`);
        }
      }
    } catch {
      log.warn('Prometheus not reachable at http://localhost:9090');
    }
    console.log('');
  },

  // Plugin management
  async plugin(args) {
    const subCmd = args[0] || 'list';
    
    switch (subCmd) {
      case 'list':
        console.log('\n' + c.bright + 'Available Plugins' + c.reset + '\n');
        console.log(`${c.green}✓${c.reset} docker      Docker and Docker Compose operations`);
        console.log(`${c.green}✓${c.reset} kubernetes  Kubernetes deployments with kubectl`);
        console.log(`${c.green}✓${c.reset} helm        Helm chart creation and releases`);
        console.log(`${c.green}✓${c.reset} terraform   Infrastructure as Code`);
        console.log(`${c.green}✓${c.reset} ci          CI/CD pipelines (GitHub Actions, GitLab CI)`);
        console.log(`${c.green}✓${c.reset} cloud       Multi-cloud: AWS, Azure, GCP (EKS/AKS/GKE)`);
        console.log(`${c.green}✓${c.reset} monitor     Observability: Prometheus + Grafana stack`);
        console.log(`${c.green}✓${c.reset} qa          Backend QA engine (Playwright browser testing)`);
        console.log(`${c.green}✓${c.reset} gen         AST-powered backend generation (18+ stacks)`);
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

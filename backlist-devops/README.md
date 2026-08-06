# backlist-devops

**Unified DevOps CLI for create-backlist**

A comprehensive DevOps CLI that combines backend code generation (`create-backlist`) with production-grade deployment infrastructure (Docker, Kubernetes, Terraform, CI/CD).

## Features

### Backend Generation (create-backlist)
- AST-powered analysis of frontend code
- Support for 18+ backend stacks (Node.js, Python, Go, Rust, Java, C#, etc.)
- Auto-generated Prisma/TypeORM schemas
- Docker and CI/CD configuration

### DevOps Operations
- **Docker**: Build, run, compose
- **Kubernetes**: Deploy, scale, rollback, logs
- **Helm**: Chart management
- **Terraform**: Infrastructure as Code
- **CI/CD**: GitHub Actions, GitLab CI, Jenkins
- **Cloud**: AWS, Azure, GCP support

## Installation

### Option 1: NPM Package (Recommended)

```bash
npm install -g backlist-devops
```

### Option 2: From Source

```bash
# Clone repository
git clone https://github.com/WAH-ISHAN/backlist-npm.git
cd backlist-npm/backlist-devops

# Build Go binary (optional)
npm run build

# Link globally
npm link
```

## Quick Start

```bash
# Initialize project with backend + DevOps
backlist init

# Generate backend from frontend
backlist gen

# Check environment
backlist doctor

# Build and deploy
backlist deploy --k8s
```

## Unified CLI

### Single Entry Point

```bash
backlist <command> [options]
```

### Commands

| Command | Description |
|---------|-------------|
| `backlist gen` | Generate backend (create-backlist) |
| `backlist init` | Initialize project with backend + DevOps |
| `backlist deploy` | Deploy application |
| `backlist dev` | Start development mode |
| `backlist doctor` | Check environment |

### Docker Commands

```bash
backlist docker build           # Build image
backlist docker up             # Start containers
backlist docker down           # Stop containers
```

### Kubernetes Commands

```bash
backlist k8s apply             # Apply manifests
backlist k8s get pods          # List pods
backlist k8s logs              # View logs
```

### DevOps Commands

```bash
backlist devops build          # Build Docker images
backlist devops deploy         # Deploy to K8s
backlist devops infra plan     # Terraform plan
backlist devops ci run         # Run CI pipeline
```

## DevOps CLI (Standalone)

You can also use the DevOps CLI standalone:

```bash
# Using NPM package
npx backlist-devops devops --help

# Or link directly
npm link
devops --help
```

### DevOps Commands

| Command | Description |
|---------|-------------|
| `devops init` | Initialize DevOps project structure |
| `devops doctor` | Check environment dependencies |
| `devops build` | Build Docker images |
| `devops up` | Start development environment |
| `devops down` | Stop all services |
| `devops deploy` | Deploy to Kubernetes |
| `devops rollback` | Rollback to previous version |
| `devops status` | View deployment status |
| `devops logs` | Stream logs |
| `devops exec` | Execute command in container |
| `devops shell` | Shell into container |
| `devops clean` | Clean up resources |
| `devops infra` | Terraform operations |
| `devops ci` | CI/CD operations |
| `devops plugin` | Plugin management |

## Workflows

### 1. Full Stack Development

```bash
# 1. Analyze frontend and generate backend
backlist gen

# 2. Start local environment
backlist dev

# 3. Make changes to frontend
# 4. Regenerate backend if needed
backlist gen

# 5. Deploy
backlist deploy --production
```

### 2. Kubernetes Deployment

```bash
# 1. Initialize project
backlist init

# 2. Check environment
backlist doctor

# 3. Build and push image
devops build --tag myapp:v1.0.0

# 4. Deploy to Kubernetes
devops deploy --namespace production

# 5. Monitor
devops logs -f
devops status
```

### 3. Infrastructure as Code

```bash
# 1. Initialize Terraform
devops infra init

# 2. Plan changes
devops infra plan

# 3. Apply changes
devops infra apply

# 4. Deploy application
devops deploy
```

### 4. CI/CD Pipeline

```bash
# 1. Initialize CI/CD
devops ci init

# 2. Run pipeline locally
devops ci run

# 3. Deploy
devops ci deploy
```

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    backlist CLI (npm)                   │
├─────────────────────────────────────────────────────────┤
│  backlist gen        → create-backlist (AST engine)    │
│  backlist deploy     → DevOps CLI (Go/Node.js)          │
│  backlist monitor    → DevOps CLI (logs, metrics)      │
│  backlist infra      → DevOps CLI (Terraform)           │
└─────────────────────────────────────────────────────────┘
                         │
         ┌───────────────┼───────────────┐
         ▼               ▼               ▼
    ┌─────────┐     ┌─────────┐     ┌─────────┐
    │ Docker  │     │ K8s     │     │Terraform│
    └─────────┘     └─────────┘     └─────────┘
```

## Configuration

Create `devops.yml` in your project root:

```yaml
project:
  name: myapp
  version: 1.0.0

docker:
  context: .
  dockerfile: Dockerfile
  image: myapp
  tag: latest
  registry: ghcr.io/username

kubernetes:
  namespace: production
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
```

## Comparison

| Feature | create-backlist | DevOps CLI | backlist-devops |
|---------|----------------|------------|-----------------|
| Backend Generation | ✅ | ❌ | ✅ |
| Docker Build | ✅ | ✅ | ✅ |
| Kubernetes Deploy | ❌ | ✅ | ✅ |
| Helm Charts | ❌ | ✅ | ✅ |
| Terraform IaC | ❌ | ✅ | ✅ |
| CI/CD Pipeline | ✅ | ✅ | ✅ |
| Multi-Cloud | ❌ | ✅ | ✅ |
| Monitoring | ❌ | ✅ | ✅ |
| QA Testing | ✅ | ❌ | ✅ |

## License

MIT - Built with ❤️ by W.A.H. ISHAN

# 🚀 Backlist — All-in-One Multi-Platform CLI

[![NPM Version](https://img.shields.io/npm/v/create-backlist.svg?style=flat-square&color=blue)](https://www.npmjs.com/package/create-backlist)
[![Downloads](https://img.shields.io/npm/dt/create-backlist.svg?style=flat-square&color=green)](https://www.npmjs.com/package/create-backlist)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](https://opensource.org/licenses/MIT)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-blue?style=flat-square)](#)
[![Maintenance](https://img.shields.io/badge/Maintained%3F-yes-green.svg?style=flat-square)](https://github.com/WAH-ISHAN/backlist-npm/graphs/commit-activity)

> **ONE tool. The entire software lifecycle.** AST-powered backend generation → real-browser QA → Docker → Kubernetes → Helm → Terraform → CI/CD → Multi-Cloud → Monitoring — all in one cross-platform CLI.

---

## 📚 Table of Contents

1. [What is Backlist?](#-what-is-backlist)
2. [Feature Comparison](#-feature-comparison)
3. [Installation](#-installation)
4. [Quick Start](#-quick-start)
5. [The 3-Phase System Panel](#-the-3-phase-system-panel)
6. [Autopilot — Zero-Prompt Full-System Run](#-autopilot--zero-prompt-full-system-run)
7. [Command Reference](#-command-reference)
8. [Configuration (`.backlist.yml`)](#-configuration-backlistyml)
9. [Tools Deep-Dive](#-tools-deep-dive)
   - [Backend Generation](#-backend-generation)
   - [QA & Testing](#-qa--testing)
   - [Docker](#-docker)
   - [Kubernetes](#-kubernetes)
   - [Helm Charts](#-helm-charts)
   - [Terraform IaC](#-terraform-iac)
   - [CI/CD Pipelines](#-cicd-pipelines)
   - [Multi-Cloud](#-multi-cloud)
   - [Monitoring](#-monitoring)
10. [Git & Release Workflow](#-git--release-workflow)
11. [End-to-End Workflows](#-end-to-end-workflows)
12. [Troubleshooting](#-troubleshooting)
13. [Roadmap](#-roadmap)
14. [Contributing](#-contributing)

---

## 🧠 What is Backlist?

**Backlist** merges two worlds into one binary:

- **create-backlist** — an **AST-powered polyglot backend generator**. It reverse-engineers your frontend source code (React, Vue, Next.js, etc.), understands its structure (not just text), and generates a production-ready backend in **18+ stacks**.
- **DevOps Command Center** — Docker, Kubernetes, Helm, Terraform, CI/CD, multi-cloud (AWS/Azure/GCP), and Prometheus+Grafana monitoring, all orchestrated through a unified interface.

It works on **Windows, macOS, and Linux** with **zero native dependencies** (a built-in Node.js engine that falls back gracefully when optional tools like kubectl or terraform are missing).

---

## 📊 Feature Comparison

| Feature | create-backlist | DevOps CLI | **backlist (All-in-One)** |
| --- | :---: | :---: | :---: |
| Backend Generation (AST, 18+ stacks) | ✅ | ❌ | ✅ |
| QA Testing (real-browser Playwright) | ✅ | ❌ | ✅ |
| Docker Build & Compose | ✅ | ✅ | ✅ |
| Kubernetes Deploy | ❌ | ✅ | ✅ |
| Helm Charts | ❌ | ✅ | ✅ |
| Terraform IaC | ❌ | ✅ | ✅ |
| CI/CD Pipelines | ✅ | ✅ | ✅ |
| Multi-Cloud (AWS/Azure/GCP) | ❌ | ✅ | ✅ |
| Monitoring (Prometheus + Grafana) | ❌ | ✅ | ✅ |
| Interactive 3-Phase Panel | ❌ | ❌ | ✅ |
| Autopilot (zero-prompt full run) | ❌ | ❌ | ✅ |
| Unified `.backlist.yml` config | ❌ | ❌ | ✅ |

---

## 📦 Installation

Requires **Node.js ≥ 18**.

```bash
# Global install (recommended)
npm install -g create-backlist

# Or run without installing
npx create-backlist@latest
```

This installs **4 commands**:

| Command | Purpose |
| --- | --- |
| `backlist` | 🎯 The All-in-One CLI (everything below) |
| `create-backlist` | Backend generator directly |
| `backlist-qa` | QA engine directly |
| `devops` | DevOps engine directly |

> 💡 Always check the version you're running:
> ```bash
> backlist version
> ```

---

## ⚡ Quick Start

```bash
# THE main workflow — inside any frontend project:
backlist panel          # 3-phase panel: overview → deps & run → all tools

# Or fully hands-free:
backlist auto           # auto-detect → AST scan → generate → install → run everything

# Classic interactive generation:
backlist gen

# One-liners for each tool:
backlist qa auto --url=http://localhost:3000
backlist docker build --tag myapp:v1
backlist k8s deploy --namespace staging
backlist helm create myapp
backlist tf plan
backlist ci init
backlist cloud status
backlist monitor up
```

---

## 🖥️ The 3-Phase System Panel

`backlist panel` is the tool's main interactive workflow:

```
PHASE 1 · SYSTEM BASE        PHASE 2 · DEPENDENCIES & RUN     PHASE 3 · INTERNAL PANEL
┌─────────────────────┐     ┌──────────────────────────┐     ┌───────────────────────┐
│ Project  /my/app    │     │ ✓ Node.js  ✓ npm  ✓ Git   │     │ › 🔍 QA & Testing     │
│ Framework Vite React│     │ ⚠ Docker (optional)       │     │   🐳 Docker           │
│ Files     42        │     │ ✓ Backend generated       │     │   ☸️  Kubernetes       │
│ Endpoints 5 (AST)   │     │ ✓ Dependencies installed  │     │   ⛵ Helm Charts       │
│ Models    2         │     │ ✓ .env + Prisma sqlite    │     │   🏗️  Terraform        │
│ Stack     auto      │     │ ✓ Backend UP :8000        │     │   ⚙️  CI/CD            │
│ Tools     8/12 ✓    │     │ ✓ Frontend UP :5173       │     │   ☁️  Cloud            │
└─────────────────────┘     └──────────────────────────┘     │   📊 Monitoring       │
                                                              │   🧾 Configuration    │
                                                              │   📡 Service Logs     │
                                                              └───────────────────────┘
```

**Phase 1 — System Base:** shows every file, framework, AST-detected endpoints/models, stack, and the full toolchain grid (Node/npm/Docker/kubectl/Helm/Terraform/cloud CLIs).

**Phase 2 — Dependencies & Run:** verifies all dependencies, generates the backend if missing, installs packages, creates `.env`, pushes the database schema, then **starts backend + frontend** and confirms each port is live.

**Phase 3 — Internal Tool Panel:** with servers running in the background, operate **every tool from one menu** — each runs in-place and returns to the menu. `📡 Service Logs` tails backend/frontend output. `🚪 Exit Panel` stops all services.

```bash
backlist panel              # full 3-phase interactive panel
backlist panel --overview   # phase 1 only (system base report)
backlist panel --no-menu    # phases 1-2, keep services running (CI/scripting)
```

---

## 🤖 Autopilot — Zero-Prompt Full-System Run

`backlist auto` turns the whole toolchain into a single hands-free command:

1. **Auto-detects the project** — finds the real root (cwd, or `frontend/`, `client/`, `web/` subdirs)
2. **Auto-locates frontend source** — framework-aware via `project-detector` (React `src/`, Next.js `app`/`pages`, Vue, Svelte…)
3. **AST-scans** every source dir in parallel — endpoints, models, auth, forms, security
4. **Auto-picks the stack** — bun → `bun-elysia`, TypeScript → `node-ts-express`, JS → `js-express` (or `--stack=` to override)
5. **Generates the backend** with zero-config **Prisma + SQLite** (runs instantly, no external DB)
6. **Installs dependencies** with your detected package manager (npm/bun/pnpm/yarn)
7. **Creates `.env`**, runs `prisma generate` + `prisma db push`
8. **Starts the backend** (default port 8000) **and the frontend** dev server (real port parsed from its output)
9. **Shows a live dashboard** with both URLs, endpoint count, OpenAPI link
10. **Ctrl+C** stops both servers cleanly

```bash
backlist auto                        # full autopilot
backlist auto --stack=nestjs         # with a specific stack
backlist auto --port=9000            # custom backend port
backlist auto --no-run               # generate only (no install/start)
backlist auto --no-frontend          # skip frontend dev server
```

---

## 🗂️ Command Reference

```
backlist <command> [options]

Backend & Quality:
  gen            Generate backend from frontend (AST, 18+ stacks)
  auto           🤖 Autopilot — zero prompts: auto-detect, generate, install & run
  qa             Run QA: auto | scan | manual | history | post-gen

Build & Run:
  docker         Docker: build | up | down | ps | logs | clean | push
  dev            Start local dev environment

Deploy:
  k8s            Kubernetes: deploy | rollback | scale | status | logs | top
  helm           Helm: create | install | upgrade | list | package | template
  deploy         Full deploy workflow [--k8s|--helm|--compose] [--qa] [--production]
  rollback       Roll back the last deployment

Infrastructure:
  tf             Terraform IaC: init | plan | apply | destroy (alias: terraform, infra)

CI/CD & Automation:
  ci             Pipelines: init | run | deploy | status
  pipeline       Full pipeline: [--gen] [--qa] → test → build → deploy

Cloud & Observability:
  cloud          Multi-cloud: status | login | aws | azure | gcp | eks | aks | gke
  monitor        Observability: init | up | down | status | logs

Project:
  init           Scaffold backend + full DevOps setup
  panel          🖥️  3-Phase System Panel — overview → deps & run → all tools
  config         Show effective config · init → create .backlist.yml
  doctor         Check environment toolchain
  version        Show version information
  help           Show this help
```

---

## ⚙️ Configuration (`.backlist.yml`)

All settings live in **one unified YAML config** — no scattered flags.

| Source | Location | Priority |
| --- | --- | --- |
| CLI flags | `backlist auto --stack=nestjs` | 🔺 highest |
| Project config | `.backlist.yml` (searched from cwd upward) | medium |
| Global config | `~/.backlist.yml` | low |
| Built-in defaults | — | lowest |

```bash
backlist config          # show the effective merged configuration
backlist config init     # create .backlist.yml in the current project
backlist config path     # show where config files live
```

```yaml
project:
  backendDir: api-server        # generated backend folder name
  stack: node-ts-express        # auto | node-ts-express | js-express | nestjs | bun-elysia | python-fastapi | …
  port: 9000                    # backend port
  database: sqlite              # sqlite | postgres | mysql | mongodb
  orm: prisma                   # prisma | mongoose
  auth: true
  seeder: true
  features: [docker, testing, swagger]

autopilot:
  install: true                 # auto-install dependencies
  runBackend: true              # start the backend server
  runFrontend: true             # start the frontend dev server
  qa: false                     # false | true | http://url — run QA after boot

qa:
  localUrl: http://localhost:3000
  continuous: false

devops:
  kubernetes:
    namespace: default
  cloud:
    provider: aws
    region: us-west-2

ai:
  provider: together            # together | openai | anthropic
  model: auto
```

Environment variables also work: `BACKLIST_STACK`, `BACKLIST_PORT`. CLI flags always win.

> Related configs: `devops.yml` (generated by `backlist devops init` for the DevOps engine), `~/.backlist-config.json` (Pro AI API key), and `.env` (generated backend secrets).

---

## 🛠️ Tools Deep-Dive

### 🧠 Backend Generation

The AST engine reverse-engineers your frontend and generates a backend in **18+ stacks**: Node.js (Express TS/JS), NestJS, Bun+Elysia, Python (FastAPI/Django), Java Spring, Kotlin Ktor, Go (Fiber/Gin), Rust (Actix/Axum), C# (.NET 8), Deno Oak, PHP Laravel, Elixir Phoenix.

```mermaid
graph LR
    A["Frontend Files"] -->|AST Parsing| B("Scanner Engine")
    B -->|Extracts Endpoints| C{"JSON IR Bridge"}
    C -->|Transpiles| D["Node.js (Express)"]
    C -->|Transpiles| E["Python (FastAPI)"]
    C -->|Transpiles| F["Java (Spring Boot)"]
    C -->|Transpiles| G["C# (.NET Core)"]
```

It also auto-generates: database schemas (Prisma), JWT auth, OpenAPI/Swagger contracts, unit/API/E2E tests, Dockerfile + docker-compose, and CI/CD workflows.

```bash
backlist gen                    # interactive wizard
backlist auto                   # zero-prompt generation
```

### 🔍 QA & Testing

Real-browser QA powered by **Playwright** — zero fake data:

```bash
backlist qa auto --url=http://localhost:3000    # full suite
backlist qa scan --url=http://localhost:3000    # quick scan
backlist qa manual                              # pick scan types
backlist qa history                             # past runs
backlist qa post-gen                            # validate a generated backend
```

Scans: security (XSS/CSRF/headers), performance, accessibility (axe-core), SEO, API contracts — with HTML + JSON reports.

### 🐳 Docker

```bash
backlist docker build --tag myapp:v1
backlist docker up / down / ps / logs / clean / push
backlist devops init          # generates Dockerfile + docker-compose.yml
```

### ☸️ Kubernetes

```bash
backlist k8s deploy --namespace staging
backlist k8s status / rollback / scale -r 5 / logs / top
```

### ⛵ Helm Charts

```bash
backlist helm create myapp        # scaffold charts/myapp/
backlist helm install --namespace staging
backlist helm upgrade / list / package / template / repo
```

### 🏗️ Terraform IaC

```bash
backlist tf init                  # creates terraform/main.tf (AWS VPC + ECS)
backlist tf plan / apply / destroy
```

### ⚙️ CI/CD Pipelines

```bash
backlist ci init                  # generates .github/workflows/deploy.yml
backlist ci run                   # run locally (test + build)
backlist ci deploy / status
backlist pipeline                 # full: test → build → deploy
```

### ☁️ Multi-Cloud

```bash
backlist cloud status                 # CLIs + identities + k8s context
backlist cloud login aws              # authenticate
backlist cloud eks myapp-cluster      # create AWS EKS cluster
backlist cloud aks myapp-cluster      # create Azure AKS cluster
backlist cloud gke myapp-cluster      # create Google GKE cluster
backlist cloud aws s3 ls              # any provider CLI passthrough
```

### 📊 Monitoring

```bash
backlist monitor init      # generate prometheus.yml + compose file
backlist monitor up        # Prometheus :9090 · Grafana :3001 · node-exporter · cAdvisor
backlist monitor status    # container health + scrape targets
backlist monitor logs / down
```

---

## 🔀 Git & Release Workflow

This repo (`WAH-ISHAN/backlist-npm`) is developed on branches and released to npm. Here's the full workflow:

### 1. Working on a feature branch

```bash
git checkout -b my-feature
git add -A
git commit -m "feat: my change"
git push origin my-feature        # push to GitHub
```

### 2. Merging a branch into main

```bash
# Fetch the latest branch
git fetch origin
git checkout main
git pull origin main

# Option A — merge commit
git merge origin/my-feature
git push origin main

# Option B — squash into one commit (clean linear history)
git merge --squash origin/my-feature
git commit -m "feat: my change"
git push origin main
```

> ⚠️ If histories are unrelated (rewritten main), use:
> `git merge origin/my-feature --allow-unrelated-histories`
> then resolve conflicts, `git add .`, and commit.

### 3. Publishing a release to npm

```bash
# 1. Make sure the version is bumped (semver)
node -p "require('./package.json').version"

# 2. Publish (must be logged in: npm login)
npm publish

# 3. Install it globally and verify
npm i -g create-backlist
backlist version
```

> Versioning tips:
> - `npm version patch` → `12.3.1` (bug fixes)
> - `npm version minor` → `12.4.0` (new features)
> - `npm version major` → `13.0.0` (breaking changes)
> - You can **never re-publish the same version** — always bump first.
> - To flag a broken release: `npm deprecate create-backlist@12.1.0 "bug — use 12.2.0+"`

### 4. Quick release checklist

```bash
git status                 # clean tree
git log --oneline -5       # review commits
node -p "require('./package.json').version"   # bumped?
npm pack --dry-run         # verify tarball contents
npm publish
npm i -g create-backlist   # reinstall + test
backlist help
```

---

## 🚀 End-to-End Workflows

```bash
# 🤖 Full system in one command
backlist auto

# 🖥️ Interactive 3-phase panel
backlist panel

# From zero to deployed:
backlist init                                   # backend + Dockerfile + compose + k8s + terraform + CI
backlist qa auto --url=http://localhost:3000    # validate
backlist docker build --tag myapp:v1            # build image
backlist k8s deploy --namespace staging         # deploy
backlist monitor up                             # observe

# Ship with a QA gate
backlist deploy --k8s --qa --url=http://localhost:3000

# Full pipeline (generate → QA → test → build → deploy)
backlist pipeline --gen --qa
```

---

## 🧰 Troubleshooting

| Problem | Solution |
| --- | --- |
| `Unknown command: auto/panel/config` | Your global CLI is outdated — `npm i -g create-backlist@latest` |
| `You cannot publish over the previously published versions` | Version already exists on npm — bump it (`npm version patch`) |
| `not something we can merge` | Branch not fetched — `git fetch origin` and use `origin/<branch>` |
| `Route.get() requires a callback` in generated backend | Delete the stale backend (`rm -rf backend`) and regenerate with the latest version |
| `@prisma/client did not initialize` | Run `npx prisma generate` in the backend folder (or rerun `backlist auto`) |
| `prisma generate` network failure | The Prisma engine download is blocked (some sandboxes/CI) — retry on a normal network; the CLI still completes |
| Docker/kubectl/terraform missing | Optional tools are detected and skipped — the built-in Node engine covers the rest |
| Interactive prompts hang in CI | Use flags: `backlist auto --no-run`, `backlist panel --no-menu` |

---

## 🗺️ Roadmap

- [x] **Phase 1: Core Engine** — AST parsing & Node.js support
- [x] **Phase 2: Polyglot Architecture** — Python, Java, C#, Go, Rust + Docker
- [x] **Phase 3: All-in-One Integration** — QA + DevOps in one CLI
- [x] **Phase 4: Autopilot + Panel + Unified Config**
- [ ] **Phase 5: Intelligent Data Modeling** — auto Prisma/TypeORM schemas from request bodies
- [ ] **Phase 6: Security Automation** — auto JWT auth + security headers
- [ ] **Phase 7: Team Edition** — shared config, org-wide pipelines, SLO dashboards

---

## 🤝 Contributing

Open-source and built for the developer community!

1. **Fork** the repo → create a branch → make changes
2. Run `npm install` and `npm link` for local development
3. Test with `backlist doctor` + a demo project
4. **Submit a Pull Request** to `main`

* Found a bug? [Open an Issue](https://github.com/WAH-ISHAN/create-backlist/issues)
* Want to contribute? [Submit a Pull Request](https://github.com/WAH-ISHAN/create-backlist/pulls)
* Standalone modules: [devops/](devops/) (Go engine) · [backlist-devops/](backlist-devops/) (Node engine + unified CLI)

Give us a ⭐ on GitHub if this saved you time!

---

## 📄 License

**MIT** — Built with ❤️ for builders by [W.A.H. ISHAN](https://github.com/WAH-ISHAN).

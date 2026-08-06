# 🚀 Create Backlist CLI

[![NPM Version](https://img.shields.io/npm/v/create-backlist.svg?style=flat-square&color=blue)](https://www.npmjs.com/package/create-backlist)
[![Downloads](https://img.shields.io/npm/dt/create-backlist.svg?style=flat-square&color=green)](https://www.npmjs.com/package/create-backlist)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](https://opensource.org/licenses/MIT)
[![Maintenance](https://img.shields.io/badge/Maintained%3F-yes-green.svg?style=flat-square)](https://github.com/WAH-ISHAN/create-backlist/graphs/commit-activity)

> **The World's First AST-Powered Polyglot Backend Generator — 100% local, no AI API required.**

**`create-backlist`** is an intelligent CLI tool that **Reverse Engineers** your frontend source code to automatically generate production-ready backends.

It uses **Abstract Syntax Tree (AST) Analysis** to deep-scan your code (React, Vue, etc.), understand your API intent, and generate a custom backend in **Node.js (TypeScript/JavaScript/NestJS), Python (FastAPI), Java (Spring Boot), or C# (.NET)** with full **Docker support**.

Everything — analysis, reasoning, generation, verification — runs **on your machine**. There is no external AI API, no API key, no network dependency, and no token billing.

---

## 🧠 The Core Technology (AST Analysis)

Why is this tool unique? It doesn't just "read" text; it "understands" structure.

We use an **Abstract Syntax Tree (AST)** engine to break down your frontend code into its fundamental components. This allows us to ignore comments, spacing, and formatting, focusing purely on the logic.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': { 'primaryColor': '#007ACC', 'edgeLabelBackground':'#ffffff', 'tertiaryColor': '#f4f4f4'}}}%%
graph TD
    subgraph Frontend Source
        Code["fetch('/api/users', { method: 'POST' })"]
    end
    
    Code -->|Parser| AST[AST Node: CallExpression]
    
    subgraph AST Logic Engine
        AST -->|Detect| Type[Callee: fetch]
        AST -->|Extract| Arg1[Arg 0: '/api/users']
        AST -->|Extract| Arg2[Prop: method = 'POST']
    end

    subgraph Backend Generation
        Arg1 & Arg2 -->|Map to| Route["Route: POST /api/users"]
        Route -->|Generate| Controller["Controller: createUser()"]
    end
    
    style AST fill:#ffcc00,color:black
    style Route fill:#00cc66,color:white
```

---

## 🧠 Local Reasoning Engine (replaces any external AI)

The former "Pro AI Mode" has been replaced by a **deterministic, on-device reasoning pipeline** that follows a Claude-style thinking loop in plain code:

```
OBSERVE  → collect raw AST signals (endpoints, forms, payloads, auth flows)
ANALYZE  → infer models, field types, relations, security needs
PLAN     → decide what to generate (schema, validation, relations)
EXECUTE  → emit deterministic code blocks for every decision
VERIFY   → cross-check output against the observed AST, self-heal gaps
REFLECT  → architecture review + recommendations
```

Every step emits a `thought` event so the CLI shows its reasoning trail — with zero API keys, zero tokens, zero network.

- No `together-ai`, no OpenAI, no API keys
- Deterministic output: same frontend → same backend
- `verifyDryRun` self-heals missing models/relations before writing files
- Works offline

---

## 🏗️ System Architecture

Our **3-Stage Compilation Process** ensures that one frontend codebase can generate backends in multiple languages.

```mermaid
graph LR
    subgraph Input [Stage 1: Analysis]
        A["Frontend Files"] -->|AST Parsing| B("Scanner Engine")
    end
    subgraph Core [Stage 2: Abstraction]
        B -->|Extracts Endpoints| C{"Intermediate JSON Bridge"}
    end
    subgraph Output [Stage 3: Generation]
        C -->|Transpiles| D["Node.js (Express)"]
        C -->|Transpiles| E["Python (FastAPI)"]
        C -->|Transpiles| F["Java (Spring Boot)"]
        C -->|Transpiles| G["C# (.NET Core)"]
    end
    style C fill:#ff9900,stroke:#333,stroke-width:2px,color:white
```

1. **Stage 1 (Analysis):** The engine scans source files (prioritizing active editor context) to build an AST.
2. **Stage 2 (Abstraction):** Extracted logic is converted into a universal **JSON Intermediate Representation (IR)**. This acts as a "Bridge" between languages.
3. **Stage 3 (Generation):** Language-specific compilers read the JSON IR and write production-ready code.

---

## ⚡ Real-World Example

See how `create-backlist` transforms your code instantly.

### 1️⃣ Input (Your Frontend Code)

Imagine you have this simple API call in your React component:

```javascript
// user-profile.jsx
axios.post('/api/v1/users', { name: "Ishan", role: "Admin" });
```

### 2️⃣ Output (Generated Backend)

Running `npx create-backlist` automatically detects the route and body, generating:

```typescript
// Generated Controller (Node.js/Express)
import { Request, Response } from 'express';

export const createUsers = async (req: Request, res: Response) => {
    try {
        // Logic for POST /api/v1/users
        const { name, role } = req.body; 
        res.status(201).json({ message: "Resource created successfully" });
    } catch (error) {
        res.status(500).json({ error: "Internal Server Error" });
    }
};
```

*It also automatically updates `routes.ts` and creates a `Dockerfile`!*

---

## ✨ Key Features & Innovation

| Feature | Description |
| --- | --- |
| **🤖 AST-Powered Engine** | Uses advanced static analysis to detect endpoints dynamically. Superior to Regex because it understands code structure. |
| **🌐 Polyglot Support** | **One Tool, Six Bundled Stacks.** ✅ Node.js (TS + Express), 🟨 Node.js (JS + Express), 🔴 NestJS, 🐍 Python (FastAPI), 🍃 Java (Spring Boot), 🟣 C# (.NET Core). |
| **🧠 Local Reasoning** | Deterministic thinking pipeline (observe → analyze → plan → execute → verify). No AI API, no API key, works offline. |
| **🐳 Auto-Dockerization** | Instantly generates optimized `Dockerfile` and `docker-compose.yml` for zero-config deployment. |
| **🧠 Active Context Analysis** | Smartly prioritizes scanning the file currently open in your VS Code editor to capture complex endpoints missed by global scans. |
| **⚡ Zero-Config Boilerplate** | No manual setup. It scaffolds folders, installs dependencies (`package.json`, `pom.xml`, `requirements.txt`), and starts the server. |
| **🔍 Live QA Engine** | Real Playwright browser testing, HTTP security scan, SEO, a11y, performance — with a **local** bug classifier. |

---

## 📦 Installation & Usage

No global installation needed. Just run this command inside your existing frontend project's root:

```bash
npx create-backlist@latest
```

### 🚀 Interactive Walkthrough

The CLI will guide you through **3 Simple Steps**:

1. **Select Stack:** Choose between Node.js (TS/JS/NestJS), Python, Java, or C#.
2. **Name Backend:** Choose a folder name (e.g., `my-server`).
3. **Locate Source:** Point to your frontend folder (e.g., `src`).

### 🧠 Deep Reasoning Mode

Select **"Deep Reasoning Mode"** in the mode picker to run the full local reasoning pipeline:

- Infers Prisma schemas / validation rules / security helpers from the AST
- Runs a verification pass and self-heals missing models
- Produces an architecture review with a score and recommendations
- **No API key is requested — ever.**

---

## 🧪 Smoke Test

The repository ships a headless smoke test that validates the entire base pipeline (AST scan → reasoning engine → static generators → generator module resolution) without interactive prompts or network:

```bash
npm install
npm run smoke
```

---

## 🗺️ Roadmap & Research Goals

This tool is an ongoing research project aimed at automating software infrastructure.

* [x] **Phase 1: Core Engine** (AST Parsing & Node.js Support) - *Completed*
* [x] **Phase 2: Polyglot Architecture** (Python, Java, C# Support & Docker) - *Completed*
* [ ] **Phase 3: Intelligent Data Modeling** (Auto-generate Prisma/TypeORM schemas from request bodies)
* [ ] **Phase 4: Security Automation** (Auto-generate JWT auth and basic security headers)
* [ ] **Phase 5: More bundled stacks** (Bun, Go, Rust, PHP, Elixir generators on the roadmap)

---

## 🤝 Contributing & Feedback

This is an open-source project built for the developer community. We welcome contributions!

* Found a bug? [Open an Issue](https://github.com/WAH-ISHAN/create-backlist/issues).
* Want to contribute? [Submit a Pull Request](https://www.google.com/search?q=https://github.com/WAH-ISHAN/create-backlist/pulls).

Give us a ⭐ on GitHub if this saved you time!

---

*Built with ❤️ for builders by [W.A.H. ISHAN](https://github.com/WAH-ISHAN).*

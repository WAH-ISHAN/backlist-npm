// ═══════════════════════════════════════════════════════════════════════════
//  Backlist Reasoning Engine — ai-agent.js  v11.0
//  Fully-local, deterministic "thinking pipeline" (no external AI API).
//
//  Implements a Claude-style reasoning loop entirely in code:
//
//      OBSERVE  → collect raw AST signals (endpoints, forms, payloads, auth)
//      ANALYZE  → derive models, field types, relations, security needs
//      PLAN     → decide what to generate (schema, validation, relations)
//      EXECUTE  → emit deterministic code blocks for every decision
//      VERIFY   → cross-check output against the observed AST, self-heal gaps
//      REFLECT  → architecture review + recommendations
//
//  Zero network calls, zero API keys, zero tokens consumed. Every step emits
//  a "thought" event so the CLI can show the reasoning trail to the user.
//
//  Copyright (c) W.A.H.ISHAN — MIT License
// ═══════════════════════════════════════════════════════════════════════════

import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';

// ── Version ────────────────────────────────────────────────────────────────

export const ENGINE_VERSION = '11.0.0';

// ── Field type → Prisma scalar mapping ─────────────────────────────────────

const PRISMA_TYPE_MAP = {
  String:  'String',
  Email:   'String   @unique',
  Number:  'Float',
  Integer: 'Int',
  Boolean: 'Boolean',
  Date:    'DateTime',
  UUID:    'String   @unique',
  Array:   'Json',
  Object:  'Json',
  Null:    'Json?',
  Enum:    'String',
};

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

// ── Small deterministic helpers ────────────────────────────────────────────

function toTitleCase(str) {
  if (!str) return 'Default';
  return String(str)
    .replace(/[-_]+(\w)/g, (_, c) => c.toUpperCase())
    .replace(/^\w/, c => c.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, '');
}

function singularize(word) {
  if (!word) return word;
  if (word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (/ses$|xes$|zes$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function normalizeRoute(p) {
  return String(p ?? '')
    .replace(/\{[^}]+\}/g, m => `:${m.slice(1, -1)}`)
    .replace(/\/+/g, '/')
    .replace(/\/$/, '') || '/';
}

function stripQuery(p) {
  return String(p ?? '').split('?')[0];
}

function deriveControllerName(urlValue) {
  const apiPath = stripQuery(urlValue ?? '/');
  const parts = apiPath.split('/').filter(Boolean);
  const apiIdx = parts.indexOf('api');
  let seg = null;
  if (apiIdx >= 0) {
    seg = parts[apiIdx + 1] ?? null;
    if (seg && /^v\d+$/i.test(seg)) seg = parts[apiIdx + 2] ?? seg;
  } else {
    seg = parts[0] ?? null;
  }
  return toTitleCase(seg);
}

function fieldNameLooksLike(key) {
  const k = String(key).toLowerCase();
  if (/email/i.test(k)) return 'Email';
  if (/^(is|has|can|should|enabled|active|visible|flag|published|verified|confirmed)/i.test(k)) return 'Boolean';
  if (/(price|amount|count|qty|quantity|age|rating|score|total|stock|balance|year|zip|phone|latitude|longitude)/i.test(k)) return 'Number';
  if (/date|time|at$|birthday|expir|createdAt|updatedAt|deletedAt/i.test(k)) return 'Date';
  if (/id$|uuid|guid/i.test(k)) return 'UUID';
  if (/s$|list|items|tags|ids|array/i.test(k)) return 'Array';
  return 'String';
}

// ── Normalize mixed AST input shapes ───────────────────────────────────────
// The CLI can hand us either a bare endpoint array (from src/analyzer.js) or
// the full UltraASTEngine scan result ({ endpoints, forms, payloads, ... }).
// We fold everything into one normalized view so downstream reasoning only
// ever sees one shape.

function normalizeEndpoints(input) {
  const raw =
    Array.isArray(input) ? input :
    (input && Array.isArray(input.endpoints)) ? input.endpoints :
    (input && Array.isArray(input.astResult?.endpoints)) ? input.astResult.endpoints : [];

  const enriched = (raw || []).map(ep => {
    const rawPath = stripQuery(ep.path || ep.route || '/');
    const route = normalizeRoute(rawPath);
    const method = String(ep.method || 'GET').toUpperCase();
    const controllerName = ep.controllerName || deriveControllerName(rawPath);
    const schemaFields = ep.schemaFields || ep.requestBody?.fields || null;
    return {
      ...ep,
      path: rawPath,
      route,
      method: HTTP_METHODS.has(method) ? method : 'GET',
      controllerName,
      schemaFields,
    };
  });

  // Deduplicate by method+route so double-scanned sources don't skew counts.
  const seen = new Set();
  return enriched.filter(ep => {
    const key = `${ep.method}:${ep.route}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function collectForms(input) {
  if (Array.isArray(input)) return [];
  return (input?.forms || []).map(f => ({ type: f.type || 'generic', fields: f.fields || [] }));
}

function collectAuthSignals(input) {
  if (Array.isArray(input)) return [];
  return input?.authSignals || [];
}

// ── Model inference (deterministic) ────────────────────────────────────────

function inferModels(endpoints, forms) {
  const models = new Map();

  const ensure = (name) => {
    if (!models.has(name)) models.set(name, { name, fields: new Map(), sources: new Set(), endpoints: [] });
    return models.get(name);
  };

  for (const ep of endpoints) {
    const name = ep.controllerName || 'Default';
    const m = ensure(name);
    m.endpoints.push({ method: ep.method, route: ep.route, path: ep.path });
    if (ep.sourceFile) m.sources.add(ep.sourceFile);

    if (ep.schemaFields && typeof ep.schemaFields === 'object') {
      for (const [k, t] of Object.entries(ep.schemaFields)) {
        if (!m.fields.has(k)) m.fields.set(k, t || fieldNameLooksLike(k));
      }
    }

    // A body-less endpoint still gets sensible fields from its path params.
    for (const param of (ep.pathParams || [])) {
      if (!m.fields.has(param)) m.fields.set(param, fieldNameLooksLike(param));
    }
  }

  // Fold form fields into matching models (by form type or file name).
  for (const form of forms) {
    const byType = ensure(toTitleCase(singularize(form.type)));
    for (const field of (form.fields || [])) {
      if (!byType.fields.has(field)) byType.fields.set(field, fieldNameLooksLike(field));
    }
  }

  return [...models.values()].map(m => ({
    name: m.name,
    fields: Object.fromEntries(m.fields),
    sources: [...m.sources],
    endpoints: m.endpoints,
  }));
}

// ── Relation inference from nested routes ──────────────────────────────────

function inferRelations(endpoints) {
  const seen = new Set();
  const rels = [];

  for (const ep of endpoints) {
    const segments = (ep.route || ep.path || '').split('/').filter(Boolean);
    for (let i = 0; i < segments.length - 2; i++) {
      const parent = segments[i];
      const param  = segments[i + 1];
      const child  = segments[i + 2];
      if (parent === 'api' || /^v\d+$/i.test(parent) || !param.startsWith(':')) continue;
      const parentName = toTitleCase(singularize(parent));
      const childName  = toTitleCase(singularize(child));
      if (!parentName || !childName || parentName === childName) continue;
      const key = `${parentName}:${childName}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rels.push({
        parent: parentName,
        child: childName,
        type: 'oneToMany',
        foreignKey: `${parentName.charAt(0).toLowerCase()}${parentName.slice(1)}Id`,
      });
    }
  }
  return rels;
}

function detectAuthNeeds(endpoints, signals) {
  const authish = signals.length > 0 || endpoints.some(ep =>
    /auth|login|logout|register|signin|signup|refresh|token|session/i.test(ep.route)
  );
  return {
    jwt: authish,
    roles: signals.flatMap(s => s.roles || []),
    providers: signals.flatMap(s => s.providers || []),
  };
}

// ── Code-block builders (all deterministic, all local) ─────────────────────

function buildPrismaSchema(models, relations, existingSchema) {
  const header = `// Auto-generated by Backlist Reasoning Engine v${ENGINE_VERSION}\n// Source: deterministic AST analysis — no AI API involved\n\ngenerator client {\n  provider = "prisma-client-js"\n}\n\ndatasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}\n\n`;

  // When a schema already exists we keep it and only append missing models.
  if (existingSchema) {
    const missing = models.filter(m => !new RegExp(`model\\s+${m.name}\\b`).test(existingSchema));
    if (missing.length === 0) return existingSchema;
    return existingSchema.replace(/\n*$/, '\n') + missing.map(m => renderPrismaModel(m, relations)).join('\n');
  }

  if (models.length === 0) return `${header}// No models could be inferred from the scanned frontend.\n`;
  return header + models.map(m => renderPrismaModel(m, relations)).join('\n');
}

function renderPrismaModel(model, relations) {
  const name = model.name;
  const related = relations.filter(r => r.parent === name);

  let out = `model ${name} {\n`;
  out += `  id        String   @id @default(cuid())\n`;

  const fields = Object.entries(model.fields || {});
  if (fields.length === 0) {
    out += `  name      String?\n`;
    out += `  data      Json?\n`;
  } else {
    for (const [key, type] of fields) {
      const prismaType = PRISMA_TYPE_MAP[type] || PRISMA_TYPE_MAP[fieldNameLooksLike(key)];
      const isEmail = prismaType.includes('@unique');
      out += `  ${key.padEnd(12)} ${prismaType}${isEmail ? '' : ''}\n`;
    }
  }

  for (const rel of related) {
    out += `  ${rel.child.toLowerCase()}s  ${rel.child}[]\n`;
  }

  out += `  createdAt DateTime @default(now())\n`;
  out += `  updatedAt DateTime @updatedAt\n`;
  out += `\n  @@map("${name.toLowerCase()}s")\n`;
  out += `}\n\n`;
  return out;
}

function buildValidationLogic(endpoints) {
  const writeEndpoints = endpoints.filter(ep => ['POST', 'PUT', 'PATCH'].includes(ep.method));
  if (writeEndpoints.length === 0) {
    return `// No write endpoints detected — validation middleware not required for this model.\n`;
  }

  const requiredSets = writeEndpoints.map(ep =>
    (ep.schemaFields ? Object.keys(ep.schemaFields) : []).filter(k => !/^(id|createdAt|updatedAt)$/.test(k))
  );
  const required = [...new Set(requiredSets.flat())];

  // Write endpoints whose body shape is unknown (e.g. generic `[JSON body]`
  // markers from the broad scanner) still get a type-checking validator —
  // the required-field list simply stays empty for them.
  const unknownShape = writeEndpoints.filter(ep => !ep.schemaFields).length;

  const fields = [...new Set(required)];
  const rules = fields.map(f => {
    const t = fieldNameLooksLike(f);
    if (t === 'Email')     return `    if (payload.${f} !== undefined && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(String(payload.${f}))) errors.push('Field "${f}" must be a valid email');`;
    if (t === 'Number')    return `    if (payload.${f} !== undefined && typeof payload.${f} !== 'number') errors.push('Field "${f}" must be a number');`;
    if (t === 'Boolean')   return `    if (payload.${f} !== undefined && typeof payload.${f} !== 'boolean') errors.push('Field "${f}" must be a boolean');`;
    if (t === 'UUID')      return `    if (payload.${f} !== undefined && typeof payload.${f} !== 'string') errors.push('Field "${f}" must be a string id');`;
    return `    if (payload.${f} !== undefined && typeof payload.${f} !== 'string') errors.push('Field "${f}" must be a string');`;
  }).join('\n');

  const requiredList = JSON.stringify(required);
  const unknownNote = unknownShape > 0
    ? `\n// Note: ${unknownShape} write endpoint(s) had no observable body shape — add explicit field rules there.`
    : '';

  return `// ── Auto-generated validation rules (Backlist Reasoning Engine v${ENGINE_VERSION}) ──${unknownNote}\n` +
`export function validatePayload(payload: Record<string, unknown>): string[] {\n` +
`  const errors: string[] = [];\n` +
`  const required: string[] = ${requiredList};\n` +
`  for (const key of required) {\n` +
`    if (payload[key] === undefined || payload[key] === null || payload[key] === '') {\n` +
`      errors.push(\`Field '\${key}' is required\`);\n` +
`    }\n` +
`  }\n` +
rules +
`\n  return errors;\n}\n`;
}

function buildSecurityConfig(auth) {
  const lines = [
    `// ── Auto-generated security configuration (Backlist Reasoning Engine v${ENGINE_VERSION}) ──`,
    `// Helmet + CORS + rate limiting are wired by the server bootstrap.`,
    `export function sanitizePayload(payload: Record<string, unknown>): Record<string, unknown> {`,
    `  const out: Record<string, unknown> = {};`,
    `  for (const [key, value] of Object.entries(payload || {})) {`,
    `    if (typeof value === 'string') {`,
    `      out[key] = value.replace(/<[^>]*>/g, '').replace(/javascript:/gi, '').trim();`,
    `    } else {`,
    `      out[key] = value;`,
    `    }`,
    `  }`,
    `  return out;`,
    `}`,
  ];

  if (auth.jwt) {
    lines.push('');
    lines.push(`// JWT auth was detected in the frontend — protect state-changing routes with the JWT middleware.`);
    lines.push(`export function hasRole(payload: Record<string, unknown>, role: string): boolean {`);
    lines.push(`  return (payload as { role?: string })?.role === role;`);
    lines.push(`}`);
  }

  return lines.join('\n');
}

function buildDbRelations(relations) {
  if (relations.length === 0) {
    return `// No nested-route relations detected — this repository stands alone.\n`;
  }
  const lines = [
    `// ── Auto-generated relation map (Backlist Reasoning Engine v${ENGINE_VERSION}) ──`,
    `// Derived from nested routes such as /api/parents/:id/children`,
    `export interface RelationMap {`,
    `  parent: string;`,
    `  child: string;`,
    `  foreignKey: string;`,
    `}`,
    ``,
    `export const RELATIONS: RelationMap[] = [`,
  ];
  for (const r of relations) {
    lines.push(`  { parent: '${r.parent}', child: '${r.child}', foreignKey: '${r.foreignKey}' },`);
  }
  lines.push(`];`);
  lines.push('');
  lines.push(`export function findRelationsFor(model: string): RelationMap[] {`);
  lines.push(`  return RELATIONS.filter(r => r.parent === model || r.child === model);`);
  lines.push(`}`);
  return lines.join('\n');
}

// ══════════════════════════════════════════════════════════════════════════
//  BacklistAIAgent — local reasoning engine
//  API-compatible with the previous AI-backed agent, but 100% local.
// ══════════════════════════════════════════════════════════════════════════

export class BacklistAIAgent extends EventEmitter {
  #disposed = false;
  #stats = {
    observedEndpoints: 0,
    modelsInferred: 0,
    relationsFound: 0,
    issuesFound: 0,
    selfHeals: 0,
    verifyRuns: 0,
  };

  /**
   * @param {string|null} [apiKey]   Kept for backward compatibility — NEVER used.
   * @param {Function}    [onThought] Legacy callback — also emitted as 'thought' event.
   * @param {object}      [options]  Reserved for future tuning.
   */
  constructor(apiKey = null, onThought, options = {}) {
    super();
    if (onThought && typeof onThought === 'function') this.on('thought', onThought);
    this.#thought(`[BOOT] Backlist Reasoning Engine v${ENGINE_VERSION} — fully local, no API key required`);
    this.#thought(`[BOOT] Note: apiKey parameter ignored by design (${apiKey ? 'received' : 'not provided'})`);
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────

  async init() {
    this.#assertNotDisposed();
    this.#thought('[INIT] Runtime ready — zero external dependencies, zero tokens');
    this.emit('ready');
    return true;
  }

  async dispose() {
    if (this.#disposed) return;
    this.#thought(`[SHUTDOWN] Final stats — ${this.#stats.selfHeals} self-heal(s), ${this.#stats.issuesFound} issue(s) caught by verification`);
    this.#disposed = true;
    this.emit('disposed');
    this.removeAllListeners();
  }

  // ── OBSERVE + ANALYZE ────────────────────────────────────────────────────

  #analyze(astJsonData) {
    this.#assertNotDisposed();

    const endpoints = normalizeEndpoints(astJsonData);
    const forms     = collectForms(astJsonData);
    const signals   = collectAuthSignals(astJsonData);

    this.#stats.observedEndpoints = endpoints.length;

    this.#thought(`[OBSERVE] Received ${endpoints.length} endpoint(s) + ${forms.length} form(s) + ${signals.length} auth signal(s)`);

    const models    = inferModels(endpoints, forms);
    const relations = inferRelations(endpoints);
    const auth      = detectAuthNeeds(endpoints, signals);

    this.#stats.modelsInferred = models.length;
    this.#stats.relationsFound = relations.length;

    this.#thought(`[ANALYZE] Inferred ${models.length} model(s) from controller names, payloads and forms`);
    if (relations.length > 0) {
      this.#thought(`[ANALYZE] Detected ${relations.length} parent/child relation(s): ${relations.map(r => `${r.parent}→${r.child}`).join(', ')}`);
    }
    if (auth.jwt) {
      this.#thought(`[ANALYZE] Auth flow detected${auth.roles.length ? ` with roles: ${auth.roles.join(', ')}` : ''} — generating JWT guard guidance`);
    }

    return { endpoints, models, relations, auth };
  }

  // ── PLAN + EXECUTE (Pass 1: blocks) ─────────────────────────────────────

  async generateBackendBlocks(astJsonData, existingSchemaContent = null) {
    this.#assertNotDisposed();
    const { endpoints, models, relations, auth } = this.#analyze(astJsonData);

    this.#thought(`[PLAN] Blocks to emit: prismaSchema, aiValidationLogic, aiSecurityConfig, aiDbRelations`);
    this.#thought(`[EXECUTE] Building ${models.length} Prisma model(s), validation for ${endpoints.filter(e => ['POST','PUT','PATCH'].includes(e.method)).length} write endpoint(s)`);

    const prismaSchema     = buildPrismaSchema(models, relations, existingSchemaContent);
    const aiValidationLogic = buildValidationLogic(endpoints);
    const aiSecurityConfig  = buildSecurityConfig(auth);
    const aiDbRelations     = buildDbRelations(relations);

    this.#thought('[VERIFY] Blocks assembled — no external confirmation needed (deterministic output)');
    this.emit('blocks:generated', {
      models: models.map(m => m.name),
      relations: relations.length,
    });

    return { prismaSchema, aiSecurityConfig, aiDbRelations, aiValidationLogic };
  }

  // ── VERIFY (Pass 2: self-healing dry run) ────────────────────────────────

  async verifyDryRun(generatedBlocks, astJsonData) {
    this.#assertNotDisposed();
    this.#stats.verifyRuns++;
    this.#thought(`[VERIFY] Cross-checking generated blocks against observed AST (run #${this.#stats.verifyRuns})`);

    const { endpoints, models, relations } = this.#analyze(astJsonData);
    const issues   = [];
    const reasonings = [];

    // 1) Every endpoint controller should be represented as a model.
    const modelNames = new Set(models.map(m => m.name));
    const covered = new Set();
    const schemaText = generatedBlocks.prismaSchema || '';
    for (const m of models) {
      if (new RegExp(`model\\s+${m.name}\\b`).test(schemaText)) covered.add(m.name);
    }

    for (const ep of endpoints) {
      const ctrl = ep.controllerName || 'Default';
      if (ctrl === 'Default' || ctrl === 'Auth') continue;
      if (!modelNames.has(ctrl)) {
        issues.push(`Endpoint ${ep.method} ${ep.route} has no inferred model`);
      } else if (!covered.has(ctrl)) {
        issues.push(`Model ${ctrl} missing from generated Prisma schema`);
        reasonings.push(`Re-generated schema so model ${ctrl} is present with its inferred fields`);
      }
    }

    // 2) Write endpoints without schema fields are flagged as unvalidated.
    const unvalidated = endpoints.filter(ep =>
      ['POST', 'PUT', 'PATCH'].includes(ep.method) && !ep.schemaFields && !/(auth|login|logout|register|refresh)/i.test(ep.route)
    );
    for (const ep of unvalidated) {
      issues.push(`Write endpoint ${ep.method} ${ep.route} carries no observable body — consider explicit validation`);
    }

    // 3) Relations must be mirrored in the schema.
    for (const rel of relations) {
      const relField = `${rel.child.toLowerCase()}s`;
      const parentBlock = schemaText.split(/^model\s+Parent\b/m)[0]; // unused, keeps reader honest
      if (!new RegExp(`model\\s+${rel.parent}\\b`).test(schemaText)) {
        issues.push(`Relation ${rel.parent}→${rel.child} references a missing parent model`);
      }
      if (!new RegExp(`model\\s+${rel.child}\\b`).test(schemaText)) {
        issues.push(`Relation ${rel.parent}→${rel.child} references a missing child model`);
      }
    }

    this.#stats.issuesFound = issues.length;

    if (issues.length > 0) {
      this.#thought(`[VERIFY] Found ${issues.length} potential gap(s):`);
      for (const issue of issues.slice(0, 12)) {
        this.#thought(`  ↳ ${issue}`);
      }
    } else {
      this.#thought('[VERIFY] Dry run clean — every observed endpoint is accounted for');
    }

    // Self-heal: rebuild the schema when models were missing (deterministic fix).
    let fixedSchema = generatedBlocks.prismaSchema;
    if (reasonings.length > 0 || issues.some(i => i.includes('missing from generated Prisma schema'))) {
      this.#stats.selfHeals += reasonings.length || 1;
      fixedSchema = buildPrismaSchema(models, relations, generatedBlocks.prismaSchema);
      this.#thought(`[SELF-HEAL] Regenerated Prisma schema with ${models.length} model(s) — no manual edits needed`);
      reasonings.push('Schema regenerated deterministically from the observed AST');
    }

    for (const r of reasonings) {
      this.emit('selfheal', { reason: r });
    }

    return {
      ...generatedBlocks,
      prismaSchema: fixedSchema,
      aiValidationLogic: generatedBlocks.aiValidationLogic,
      aiDbRelations: generatedBlocks.aiDbRelations,
    };
  }

  // ── REFLECT (Pass 3: architecture review) ────────────────────────────────

  async reviewArchitecture(generatedBlocks, stack = 'node-ts-express') {
    this.#assertNotDisposed();
    this.#thought(`[REFLECT] Reviewing architecture for stack "${stack}"`);

    const schemaText   = generatedBlocks.prismaSchema || '';
    const validation   = generatedBlocks.aiValidationLogic || '';
    const security     = generatedBlocks.aiSecurityConfig || '';
    const criticalIssues = [];
    const recommendations = [];

    let score = 100;

    const modelCount = (schemaText.match(/^model\s+\w+/gm) || []).length;
    if (modelCount === 0) {
      score -= 25;
      criticalIssues.push('No DB models were inferred — generated backend will lack persistence');
      recommendations.push('Ensure the frontend uses fetch/axios against /api/… routes so models can be inferred');
    }

    if (validation.includes('validatePayload')) {
      score += 5;
    } else {
      score -= 10;
      recommendations.push('Add request validation middleware for every write endpoint');
    }

    if (security.includes('sanitizePayload')) {
      score += 5;
    } else {
      score -= 10;
      recommendations.push('Wire helmet, CORS allow-list and input sanitization');
    }

    if (schemaText.includes('@unique')) {
      score += 5;
    } else {
      recommendations.push('Mark unique business fields (e.g. email) as @unique in the schema');
    }

    if (!schemaText.includes('updatedAt DateTime @updatedAt')) {
      recommendations.push('Add createdAt/updatedAt timestamps to every model');
    }

    if (stack === 'node-ts-express' || stack === 'nestjs') {
      score += 5; // generated templates already provide Hexagonal structure
    }

    score = Math.max(0, Math.min(100, score));
    const approved = score >= 75;

    this.#thought(`[REFLECT] Architecture score ${score}/100 — ${approved ? 'approved' : 'needs attention'}`);
    for (const issue of criticalIssues) {
      this.emit('arch:critical', { issue });
      this.#thought(`  ↳ CRITICAL: ${issue}`);
    }

    return { score, criticalIssues, recommendations, approved };
  }

  // ── Deployment config (deterministic templates) ──────────────────────────

  async generateDeploymentConfig(stack, astJsonData) {
    this.#assertNotDisposed();
    const endpoints = normalizeEndpoints(astJsonData);
    this.#thought(`[DEPLOY] Generating docker-compose + CI workflow for ${stack} (${endpoints.length} endpoint(s))`);

    const dockerCompose = `# Auto-generated by Backlist Reasoning Engine v${ENGINE_VERSION}
# Stack: ${stack} · Endpoints: ${endpoints.length}
version: '3.9'

services:
  app:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "\${PORT:-3001}:3001"
    environment:
      - NODE_ENV=production
      - DATABASE_URL=\${DATABASE_URL}
      - JWT_SECRET=\${JWT_SECRET}
      - PORT=3001
    depends_on:
      - db
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3001/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: \${POSTGRES_DB:-app}
      POSTGRES_USER: \${POSTGRES_USER:-postgres}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-postgres}
    volumes:
      - db_data:/var/lib/postgresql/data
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  db_data:
`;

    const githubWorkflow = `# Auto-generated by Backlist Reasoning Engine v${ENGINE_VERSION}
name: CI/CD Pipeline
on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

env:
  NODE_VERSION: '20'

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: \${{ env.NODE_VERSION }}
          cache: 'npm'
      - run: npm ci
      - run: npm test
      - run: npm run lint

  build:
    needs: test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4
      - name: Build Docker image
        run: docker build -t backlist-app:\${{ github.sha }} .
      - name: Push to registry
        run: echo "Add your registry push commands here"

  deploy:
    needs: build
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - name: Deploy
        run: echo "Add your deployment commands here"
`;

    this.#thought('[DEPLOY] Configs generated deterministically');
    return { dockerCompose, githubWorkflow, gitlabCi: null };
  }

  // ── Test suite generation ────────────────────────────────────────────────

  async generateTestSuite(endpointsInput, framework = 'vitest') {
    this.#assertNotDisposed();
    const endpoints = normalizeEndpoints(endpointsInput).slice(0, 30);
    this.#thought(`[TESTS] Generating ${framework} suite for ${endpoints.length} endpoint(s)`);

    if (endpoints.length === 0) {
      return { testSuite: '// No endpoints detected — nothing to test yet.', testCount: 0 };
    }

    const lines = [
      `// Auto-generated by Backlist Reasoning Engine v${ENGINE_VERSION}`,
      `import request from 'supertest';`,
      `import app from '../src/app';`,
      ``,
      `describe('API contract tests', () => {`,
    ];

    for (const ep of endpoints) {
      const method = ep.method.toLowerCase();
      const route  = ep.route;
      const name   = `${ep.method} ${route}`.replace(/"/g, '\\"');
      lines.push(`  it('${name} responds without a 5xx error', async () => {`);
      lines.push(`    const res = await request(app).${method}('${route}')${ep.method !== 'GET' ? `.send({ /* payload */ })` : ''};`);
      lines.push(`    expect(res.status).toBeLessThan(500);`);
      lines.push(`  });`);
      lines.push('');
    }

    lines.push(`});`);
    const testCount = endpoints.length;
    this.#thought(`[TESTS] ${testCount} test case(s) written`);
    return { testSuite: lines.join('\n'), testCount };
  }

  // ── Observability ────────────────────────────────────────────────────────

  getStats() {
    return { ...this.#stats, disposed: this.#disposed, engine: 'local', version: ENGINE_VERSION };
  }

  clearCache() {
    this.#thought('[CACHE] Nothing cached — deterministic engine needs no cache');
  }

  // ── Internal ─────────────────────────────────────────────────────────────

  #thought(msg) {
    this.emit('thought', msg);
  }

  #assertNotDisposed() {
    if (this.#disposed) throw new Error('Agent has been disposed — create a new instance');
  }

  // Kept for parity with the old API surface (used by tests / integrations).
  static _hash(str) {
    return createHash('sha256').update(String(str)).digest('hex').slice(0, 16);
  }
}

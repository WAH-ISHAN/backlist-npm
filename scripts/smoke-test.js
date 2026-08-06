#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
//  Backlist Smoke Test — validates the real base of the CLI without any
//  interactive prompts, external AI APIs, or generated-project installs.
//
//  Coverage:
//    [1] UltraASTEngine 30-point scan on a fixture frontend
//    [2] src/analyzer.js endpoint extraction
//    [3] Local reasoning engine (ai-agent.js):
//        generateBackendBlocks → verifyDryRun → reviewArchitecture →
//        generateDeploymentConfig → generateTestSuite
//    [4] Every bundled generator module resolves its public entry point
//    [5] Static JSON/OpenAPI/Prisma/DevOps generation from scan results
//
//  Run: npm run smoke   (or: node scripts/smoke-test.js)
// ═══════════════════════════════════════════════════════════════════════════

import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;
const failures = [];

function ok(name) { passed++; console.log(`  \x1b[32m✓\x1b[0m ${name}`); }
function bad(name, detail) {
  failed++;
  failures.push({ name, detail });
  console.log(`  \x1b[31m✗ ${name}\x1b[0m`);
  if (detail) console.log(`      ${String(detail).split('\n').slice(0, 6).join('\n      ')}`);
}
function section(title) { console.log(`\n\x1b[36m── ${title} ──\x1b[0m`); }

// ── Fixture frontend ────────────────────────────────────────────────────────
async function buildFixture() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'backlist-smoke-'));
  await fs.ensureDir(path.join(dir, 'src', 'pages'));
  await fs.ensureDir(path.join(dir, 'src', 'app', 'api', 'users'));

  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({
    name: 'smoke-frontend', dependencies: { next: '14.0.0', react: '18.2.0' },
  }, null, 2));

  await fs.writeFile(path.join(dir, 'src', 'pages', 'users.tsx'), `
import axios from 'axios';

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

export default function UsersPage() {
  const list = () => axios.get('/api/users');
  const create = () => axios.post('/api/users', { name: 'Ishan', email: 'i@x.com', role: 'admin' });
  const update = (id: string) => axios.put('/api/users/' + id, { name: 'New' });
  const remove = (id: string) => axios.delete('/api/users/' + id);
  return <div onClick={list}>users</div>;
}
`);

  await fs.writeFile(path.join(dir, 'src', 'pages', 'posts.tsx'), `
export interface Post {
  id: string;
  title: string;
  published: boolean;
}

export default function PostsPage() {
  const load = async () => {
    const res = await fetch('/api/users/' + 'id' + '/posts', { method: 'GET' });
    return res.json();
  };
  const create = async () => {
    await fetch('/api/users/:userId/posts', { method: 'POST', body: JSON.stringify({ title: 'Hi', published: true }) });
  };
  return <div onClick={load}>posts</div>;
}
`);

  await fs.writeFile(path.join(dir, 'src', 'pages', 'login.tsx'), `
export default function Login() {
  const submit = async (e: any) => {
    e.preventDefault();
    const res = await fetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'a@b.c', password: 'x' }) });
    return res;
  };
  return <form onSubmit={submit}><input name="email" type="email" /><input name="password" type="password" /></form>;
}
`);

  await fs.writeFile(path.join(dir, 'src', 'app', 'api', 'users', 'route.ts'), `
export async function GET() { return Response.json({ ok: true }); }
export async function POST() { return Response.json({ ok: true }); }
`);

  return dir;
}

// ── Main ────────────────────────────────────────────────────────────────────
async function main() {
  console.log('\x1b[1mBacklist Smoke Test — local base pipeline\x1b[0m');
  const fixture = await buildFixture();

  try {
    // [1] UltraASTEngine scan
    section('[1] UltraASTEngine 30-point scan');
    const { AST_ENGINE, enrichScanEndpoints } = await import(path.join(ROOT, 'bin', 'index.js'));
    const scan = await AST_ENGINE.scan(path.join(fixture, 'src'));
    scan.endpoints.length >= 3
      ? ok(`scan found ${scan.endpoints.length} endpoint(s), ${scan.models?.length ?? 0} model(s), ${scan.files} file(s)`)
      : bad('scan found too few endpoints', `got ${scan.endpoints.length}`);

    // [2] Analyzer extraction + schema enrichment (same flow as Deep Reasoning mode)
    section('[2] src/analyzer.js extraction');
    const { analyzeFrontend } = await import(path.join(ROOT, 'src', 'analyzer.js'));
    const endpoints = await analyzeFrontend(path.join(fixture, 'src'));
    endpoints.length >= 3
      ? ok(`analyzer found ${endpoints.length} endpoint(s) with schema inference`)
      : bad('analyzer found too few endpoints', `got ${endpoints.length}`);

    const hasSchema = endpoints.some(ep => ep.schemaFields && Object.keys(ep.schemaFields).length >= 2);
    hasSchema
      ? ok('schema fields inferred from request bodies')
      : bad('no schema fields inferred', JSON.stringify(endpoints.map(e => e.schemaFields)));

    enrichScanEndpoints(scan, endpoints);
    const enriched = scan.endpoints.some(ep => ep.schemaFields);
    enriched
      ? ok('scan endpoints enriched with analyzer schema fields (shared helper)')
      : bad('enrichScanEndpoints merged nothing', JSON.stringify(scan.endpoints.map(e => e.schemaFields)));

    // [3] Local reasoning engine
    section('[3] Local reasoning engine (ai-agent.js)');
    const { BacklistAIAgent } = await import(path.join(ROOT, 'src', 'ai-agent.js'));
    const thoughts = [];
    const agent = new BacklistAIAgent(null, m => thoughts.push(m));
    await agent.init();

    const blocks = await agent.generateBackendBlocks(scan);
    const hasPrisma = /^model\s+\w+/m.test(blocks.prismaSchema);
    hasPrisma
      ? ok(`prisma schema with ${(blocks.prismaSchema.match(/^model\s+\w+/gm) || []).length} model(s)`)
      : bad('prisma schema missing models', blocks.prismaSchema);

    blocks.aiValidationLogic.includes('validatePayload')
      ? ok('validation logic emitted (validatePayload)')
      : bad('validation logic missing validatePayload', blocks.aiValidationLogic);

    blocks.aiSecurityConfig.includes('sanitizePayload')
      ? ok('security config emitted (sanitizePayload)')
      : bad('security config missing sanitizePayload', blocks.aiSecurityConfig);

    blocks.aiDbRelations.includes('RELATIONS')
      ? ok('db relations emitted (RELATIONS map)')
      : bad('db relations missing RELATIONS map', blocks.aiDbRelations);

    const verified = await agent.verifyDryRun(blocks, scan);
    /^model\s+\w+/m.test(verified.prismaSchema)
      ? ok('verifyDryRun kept/regenerated a valid schema')
      : bad('verifyDryRun broke the schema', verified.prismaSchema);

    const review = await agent.reviewArchitecture(verified, 'node-ts-express');
    typeof review.score === 'number' && review.score >= 0 && review.score <= 100
      ? ok(`architecture review scored ${review.score}/100 (approved: ${review.approved})`)
      : bad('architecture review failed', JSON.stringify(review));

    const deploy = await agent.generateDeploymentConfig('node-ts-express', scan.endpoints);
    deploy.dockerCompose.includes('services:') && deploy.githubWorkflow.includes('jobs:')
      ? ok('deployment configs generated (docker-compose + CI)')
      : bad('deployment configs incomplete', JSON.stringify(Object.keys(deploy)));

    const tests = await agent.generateTestSuite(scan.endpoints, 'vitest');
    tests.testCount > 0 && tests.testSuite.includes('describe(')
      ? ok(`${tests.testCount} test case(s) generated`)
      : bad('test suite generation failed', tests.testSuite);

    const stats = agent.getStats();
    stats.engine === 'local'
      ? ok('agent reports local engine, no tokens/cache used')
      : bad('agent engine identity wrong', JSON.stringify(stats));

    thoughts.length > 5
      ? ok(`${thoughts.length} thinking steps emitted (observe→analyze→plan→execute→verify)`)
      : bad('too few thinking steps', thoughts.join(' | '));

    await agent.dispose();

    // [4] Generator module resolution
    section('[4] Bundled generator modules resolve');
    const expected = {
      'node-ts-express': ['generateNodeProject'],
      'js-express': ['generateJsProject'],
      'nestjs': ['generateNestProject'],
      'dotnet-webapi': ['generateDotnetProject'],
      'java-spring': ['generateJavaProject'],
      'python-fastapi': ['generatePythonProject'],
    };
    for (const [stack, fns] of Object.entries(expected)) {
      const file = path.join(ROOT, 'src', 'generators', {
        'node-ts-express': 'node.js',
        'js-express': 'js.js',
        'nestjs': 'nestjs.js',
        'dotnet-webapi': 'dotnet.js',
        'java-spring': 'java.js',
        'python-fastapi': 'python.js',
      }[stack]);
      try {
        const mod = await import(file);
        const missing = fns.filter(fn => typeof mod[fn] !== 'function');
        missing.length === 0
          ? ok(`${stack} → ${path.basename(file)} exports ${fns.join(', ')}`)
          : bad(`${stack} missing exports`, missing.join(', '));
      } catch (err) {
        bad(`${stack} module failed to load`, err.message);
      }
    }

    // [5] Static generators
    section('[5] Static generators (OpenAPI / Prisma / DevOps / QA tests)');
    const { AST_ENGINE: Engine } = await import(path.join(ROOT, 'bin', 'index.js'));
    const spec = Engine.generateOpenAPISpec(scan.endpoints, 'smoke', '1.0.0', scan);
    spec.openapi === '3.1.0' && Object.keys(spec.paths).length > 0
      ? ok(`OpenAPI 3.1 spec with ${Object.keys(spec.paths).length} path(s)`)
      : bad('OpenAPI spec invalid', JSON.stringify(spec).slice(0, 200));

    const prisma = Engine.generatePrismaSchema(scan, 'postgresql');
    prisma === null && scan.models?.length === 0
      ? ok('Prisma schema: no models inferred — null is the correct result')
      : prisma && prisma.includes('model ')
        ? ok(`Prisma schema generated with ${scan.models?.length ?? 0} model(s)`)
        : bad('Prisma schema generation failed', prisma);

    const devops = Engine.generateDevOpsConfig('node-ts-express', 'smoke', scan);
    devops.dockerCompose.includes('services:')
      ? ok('DevOps config generated (compose + Dockerfile + workflow)')
      : bad('DevOps config generation failed', JSON.stringify(Object.keys(devops)));

    const qa = Engine.generateQATests(scan, 'smoke');
    qa.length > 0
      ? ok(`${qa.length} QA test(s) generated from endpoints`)
      : bad('QA test generation failed');

    const bugs = Engine.generateBugReport(scan);
    Array.isArray(bugs)
      ? ok(`bug report generator produced ${bugs.length} finding(s)`)
      : bad('bug report generation failed');
  } finally {
    await fs.remove(fixture);
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log('\n' + '─'.repeat(46));
  console.log(`\x1b[1mResult:\x1b[0m ${passed} passed, ${failed} failed`);
  if (failures.length) {
    console.log('\nFailures:');
    for (const f of failures) console.log(`  • ${f.name}: ${f.detail}`);
    process.exit(1);
  }
  console.log('\x1b[32m✓ Base pipeline is healthy — fully local, no AI API.\x1b[0m\n');
}

main().catch(err => {
  console.error('\x1b[31mSmoke test crashed:\x1b[0m', err.message);
  console.error(err.stack?.split('\n').slice(1, 5).join('\n'));
  process.exit(1);
});

// ═══════════════════════════════════════════════════════════════════════════
//  Backlist Enterprise QA Engine v12.0 — FIXED COMPLETE EDITION
//  100% Real Runtime Testing · No Fake Data · Live Demo Support
// ═══════════════════════════════════════════════════════════════════════════

import * as p          from '@clack/prompts';
import chalk           from 'chalk';
import fs              from 'fs-extra';
import path            from 'node:path';
import os              from 'node:os';
import readline        from 'node:readline';
import { performance } from 'node:perf_hooks';
import { EventEmitter } from 'node:events';

// ── Constants ─────────────────────────────────────────────────────────────
export const VERSION        = '12.0.0';
export const QA_DIR         = path.join(process.cwd(), '.backlist', 'qa');
export const REPORT_DIR     = path.join(QA_DIR, 'reports');
export const HISTORY_FILE   = path.join(QA_DIR, 'history.json');
export const SCREENSHOT_DIR = path.join(REPORT_DIR, 'screenshots');

// ── Utilities ─────────────────────────────────────────────────────────────
export const timestamp     = ()   => new Date().toISOString();
export const shortId       = ()   => Math.random().toString(36).slice(2, 9);
export const sleep         = (ms) => new Promise(r => setTimeout(r, ms));
export const formatDuration = (ms) => {
  if (!ms || ms < 0) return '0ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
};
export const formatBytes = (b) => {
  if (!b || b < 0)     return '0B';
  if (b < 1024)         return `${b}B`;
  if (b < 1024 * 1024)  return `${(b / 1024).toFixed(1)}KB`;
  return `${(b / 1024 / 1024).toFixed(1)}MB`;
};

// ── Safe readline prompt (fixes: await inside non-async Promise) ──────────
function askYesNo(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const timer = setTimeout(() => { rl.close(); resolve(false); }, 10_000);
    rl.question(question, (ans) => {
      clearTimeout(timer);
      rl.close();
      resolve(ans.toLowerCase().trim() === 'y');
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
//  QA Session — stores ALL real runtime data
// ═══════════════════════════════════════════════════════════════════════════
export class QASession {
  id;
  startedAt;
  urls          = {};
  results       = [];
  bugs          = [];
  screenshots   = [];
  consoleErrors = [];
  networkLog    = [];
  apiLog        = [];
  routeMap      = [];
  perfMetrics   = {};
  secFindings   = [];
  a11yResults   = [];
  seoResults    = [];

  constructor(urls = {}) {
    this.id        = `QA-${shortId().toUpperCase()}`;
    this.startedAt = timestamp();
    this.urls      = urls;
  }

  addResult(r)  { this.results.push(r); }
  addBug(bug)   { this.bugs.push({ ...bug, id: `BUG-${shortId().toUpperCase()}`, createdAt: timestamp() }); }

  getSummary() {
    const passed  = this.results.filter(r => r.status === 'PASS').length;
    const failed  = this.results.filter(r => r.status === 'FAIL').length;
    const skipped = this.results.filter(r => r.status === 'SKIP').length;
    const flaky   = this.results.filter(r => r.status === 'FLAKY').length;
    const total   = this.results.length;
    return {
      total, passed, failed, skipped, flaky,
      passRate: total > 0 ? ((passed + flaky) / total * 100).toFixed(1) : '0.0',
      duration: Date.now() - new Date(this.startedAt).getTime(),
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  HTTP Probe — real HTTP requests, no mocking
// ═══════════════════════════════════════════════════════════════════════════
async function httpProbe(url, { method = 'GET', timeout = 12000, headers = {} } = {}) {
  const t0 = Date.now();
  try {
    const ctrl  = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    const res   = await fetch(url, {
      method,
      signal  : ctrl.signal,
      headers : { 'User-Agent': 'Backlist-QA/12.0', Accept: '*/*', ...headers },
      redirect: 'follow',
    });
    clearTimeout(timer);

    const rt          = Date.now() - t0;
    const contentType = res.headers.get('content-type') || '';
    const hdrs        = {};
    res.headers.forEach((v, k) => { hdrs[k] = v; });

    let body = '', bodySize = 0;
    try { body = await res.text(); bodySize = new TextEncoder().encode(body).length; } catch {}

    let parsed = null;
    if (contentType.includes('json')) { try { parsed = JSON.parse(body); } catch {} }

    return {
      ok: res.status >= 200 && res.status < 400,
      status: res.status, contentType, headers: hdrs,
      body: body.slice(0, 3000), parsed, bodySize,
      responseTime: rt, url, method,
      error: null,
    };
  } catch (err) {
    return {
      ok: false, status: 0, contentType: '', headers: {},
      body: '', parsed: null, bodySize: 0,
      responseTime: Date.now() - t0, url, method,
      error: err.message,
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  Route Crawler — real HTTP crawl, discovers all pages & APIs
// ═══════════════════════════════════════════════════════════════════════════
async function crawlSite(baseUrl, { maxPages = 50, onRoute } = {}) {
  const visited = new Set();
  const queue   = [{ url: baseUrl, depth: 0 }];
  const routes  = [];

  const norm = (u) => { try { const x = new URL(u); x.hash = ''; return x.toString(); } catch { return null; } };
  const sameOrigin = (u) => { try { return new URL(u).origin === new URL(baseUrl).origin; } catch { return false; } };

  while (queue.length > 0 && routes.length < maxPages) {
    const { url, depth } = queue.shift();
    const n = norm(url);
    if (!n || visited.has(n) || !sameOrigin(n) || depth > 3) continue;
    visited.add(n);

    const r = await httpProbe(n, { timeout: 10000 });
    const type = (() => {
      if (r.status >= 400)               return 'error-page';
      if (r.contentType.includes('json') || n.includes('/api/')) return 'api';
      if (n.endsWith('.xml') || n.endsWith('.txt')) return 'resource';
      if (/\/(login|signin|auth)/i.test(n)) return 'auth';
      if (/\/(admin)/i.test(n))             return 'admin';
      return 'page';
    })();

    // Extract links from HTML
    const links = [];
    if (r.contentType.includes('text/html')) {
      const re = /href=["']([^"'#?][^"']*?)["']/gi;
      let m;
      while ((m = re.exec(r.body)) !== null) {
        try { links.push(new URL(m[1], n).toString()); } catch {}
      }
    }

    // Extract forms
    const forms = [];
    const formRe = /<form([^>]*)>([\s\S]*?)<\/form>/gi;
    let fm;
    while ((fm = formRe.exec(r.body)) !== null) {
      const action = (fm[1].match(/action=["']([^"']+)["']/) || [])[1] || '';
      const method = (fm[1].match(/method=["']([^"']+)["']/) || [])[1] || 'GET';
      const fields = [];
      const ir = /<input([^>]*)>/gi; let inp;
      while ((inp = ir.exec(fm[2])) !== null) {
        const name = (inp[1].match(/name=["']([^"']+)["']/) || [])[1];
        const type2 = (inp[1].match(/type=["']([^"']+)["']/) || [])[1] || 'text';
        if (name) fields.push({ name, type: type2, required: /required/i.test(inp[1]) });
      }
      forms.push({ action, method, fields });
    }

    const route = { id: shortId(), url: n, type, status: r.status, depth, links, forms, contentType: r.contentType, error: r.error };
    routes.push(route);
    if (onRoute) onRoute(route);

    for (const link of links.slice(0, 20)) {
      const ln = norm(link);
      if (ln && !visited.has(ln) && sameOrigin(ln)) queue.push({ url: ln, depth: depth + 1 });
    }
  }

  // Probe common API endpoints
  const commonPaths = ['/api/health','/health','/api/status','/api/v1/health','/api/docs','/robots.txt','/sitemap.xml'];
  for (const p2 of commonPaths) {
    try {
      const u = new URL(p2, baseUrl).toString();
      const n = norm(u);
      if (visited.has(n)) continue;
      visited.add(n);
      const r = await httpProbe(u, { timeout: 5000 });
      if (r.status > 0 && r.status < 500) {
        const route = { id: shortId(), url: u, type: p2.includes('/api') ? 'api' : 'resource', status: r.status, depth: 0, links: [], forms: [] };
        routes.push(route);
        if (onRoute) onRoute(route);
      }
    } catch {}
  }

  return routes;
}

// ═══════════════════════════════════════════════════════════════════════════
//  Security Scanner — real HTTP header analysis
// ═══════════════════════════════════════════════════════════════════════════
async function runSecurityScan(url) {
  const findings = [];
  const r = await httpProbe(url);

  if (!r.ok && r.status === 0) {
    return [{ check: 'Server reachable', pass: false, severity: 'P0', category: 'connectivity',
      detail: `Cannot reach ${url}: ${r.error}`, recommendation: 'Ensure server is running' }];
  }

  const h = r.headers;

  const headerChecks = [
    { id: 'csp',    name: 'Content-Security-Policy',  header: 'content-security-policy', sev: 'P1',
      validate: v => !!v, rec: 'Add CSP header to prevent XSS' },
    { id: 'hsts',   name: 'HSTS',  header: 'strict-transport-security', sev: 'P1',
      validate: v => !!v, rec: 'Add HSTS to enforce HTTPS' },
    { id: 'xframe', name: 'X-Frame-Options', header: 'x-frame-options', sev: 'P1',
      validate: v => v && ['DENY','SAMEORIGIN'].includes(v.toUpperCase()), rec: 'Set X-Frame-Options: DENY' },
    { id: 'xcto',   name: 'X-Content-Type-Options', header: 'x-content-type-options', sev: 'P2',
      validate: v => v === 'nosniff', rec: 'Set X-Content-Type-Options: nosniff' },
    { id: 'rp',     name: 'Referrer-Policy', header: 'referrer-policy', sev: 'P2',
      validate: v => !!v, rec: 'Add Referrer-Policy header' },
    { id: 'server', name: 'Server version hidden', header: 'server', sev: 'P2',
      validate: v => !v || (!v.includes('/') && !/\d+\.\d+/.test(v)), rec: 'Genericize Server header' },
    { id: 'xpb',    name: 'X-Powered-By hidden', header: 'x-powered-by', sev: 'P2',
      validate: v => !v, rec: 'Remove X-Powered-By (app.disable("x-powered-by"))' },
  ];

  for (const c of headerChecks) {
    const val  = h[c.header] || '';
    const pass = c.validate(val);
    findings.push({ check: c.name, pass, severity: pass ? 'INFO' : c.sev,
      category: 'headers', detail: pass ? `${c.header}: ${val || '(present)'}` : `Missing: ${c.header}`,
      recommendation: c.rec, evidence: { header: c.header, value: val || null } });
  }

  // HTTPS check
  const isHTTPS = url.startsWith('https://');
  findings.push({ check: 'HTTPS enforced', pass: isHTTPS, severity: isHTTPS ? 'INFO' : 'P1',
    category: 'encryption', detail: isHTTPS ? 'HTTPS in use' : 'HTTP — unencrypted traffic',
    recommendation: 'Use HTTPS with valid SSL', evidence: { protocol: new URL(url).protocol } });

  // CORS wildcard check
  const corsOrigin = h['access-control-allow-origin'];
  const corsCreds  = h['access-control-allow-credentials'];
  const corsPass   = !(corsOrigin === '*' && corsCreds === 'true');
  findings.push({ check: 'CORS wildcard + credentials', pass: corsPass,
    severity: corsPass ? 'INFO' : 'P0', category: 'cors',
    detail: corsPass ? 'CORS config safe' : 'Wildcard CORS + credentials = critical vulnerability',
    recommendation: 'Never combine CORS * with allow-credentials',
    evidence: { 'access-control-allow-origin': corsOrigin, 'access-control-allow-credentials': corsCreds } });

  // Probe sensitive paths
  const base = new URL(url).origin;
  const sensitives = [
    { path: '/.env',          name: '.env exposed' },
    { path: '/.git/config',   name: 'Git config exposed' },
    { path: '/phpinfo.php',   name: 'phpinfo exposed' },
    { path: '/server-status', name: 'Apache server-status' },
    { path: '/actuator',      name: 'Spring actuator exposed' },
    { path: '/graphql',       name: 'GraphQL introspection' },
  ];
  for (const s of sensitives) {
    try {
      const ctrl  = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      const res   = await fetch(`${base}${s.path}`, { signal: ctrl.signal, redirect: 'manual' });
      clearTimeout(timer);
      const exposed = res.status === 200;
      findings.push({ check: s.name, pass: !exposed, severity: exposed ? 'P0' : 'INFO',
        category: 'information-disclosure',
        detail: exposed ? `EXPOSED at ${base}${s.path}` : `Not exposed: ${s.path}`,
        recommendation: exposed ? `Block access to ${s.path} immediately` : null,
        evidence: { url: `${base}${s.path}`, status: res.status } });
    } catch {}
  }

  return findings;
}

// ═══════════════════════════════════════════════════════════════════════════
//  SEO Scanner — real HTML parsing with Googlebot UA
// ═══════════════════════════════════════════════════════════════════════════
async function runSEOScan(url) {
  const t0  = Date.now();
  const r   = await httpProbe(url, { headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' } });
  const html = r.body || '';
  const rt  = Date.now() - t0;
  const checks = [];

  const has = (p) => p.test(html);
  const get = (p) => (html.match(p) || [])[1]?.trim() || null;

  const title = get(/<title[^>]*>([^<]+)<\/title>/i);
  checks.push({ name: 'Title tag', pass: !!title, severity: 'P1', category: 'meta',
    detail: title ? `"${title.slice(0,60)}"` : 'Missing <title>', data: { title, length: title?.length },
    recommendation: 'Add unique title (50-60 chars)' });

  if (title) checks.push({ name: 'Title length', pass: title.length >= 30 && title.length <= 60,
    severity: 'P2', category: 'meta', detail: `${title.length} chars (optimal 30-60)`,
    recommendation: 'Keep title 30-60 chars' });

  const desc = get(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
            || get(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  checks.push({ name: 'Meta description', pass: !!desc, severity: 'P1', category: 'meta',
    detail: desc ? `"${desc.slice(0,80)}"` : 'Missing meta description',
    recommendation: 'Add meta description (120-160 chars)' });

  const h1Count = (html.match(/<h1[^>]*>/gi) || []).length;
  checks.push({ name: 'H1 tag', pass: h1Count === 1, severity: 'P1', category: 'structure',
    detail: h1Count === 0 ? 'No H1' : h1Count > 1 ? `${h1Count} H1 tags (should be 1)` : '1 H1 ✓',
    recommendation: 'Use exactly one H1 per page' });

  const hasVP = has(/<meta[^>]+name=["']viewport["']/i);
  checks.push({ name: 'Viewport meta', pass: hasVP, severity: 'P1', category: 'mobile',
    detail: hasVP ? 'Viewport found' : 'Missing viewport meta',
    recommendation: 'Add <meta name="viewport" content="width=device-width,initial-scale=1">' });

  const lang = get(/<html[^>]+lang=["']([^"']+)["']/i);
  checks.push({ name: 'HTML lang', pass: !!lang, severity: 'P1', category: 'accessibility-seo',
    detail: lang ? `lang="${lang}"` : 'Missing lang attribute', recommendation: 'Add lang to <html>' });

  const canonical = get(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  checks.push({ name: 'Canonical link', pass: !!canonical, severity: 'P2', category: 'technical-seo',
    detail: canonical ? `Canonical: ${canonical}` : 'Missing canonical',
    recommendation: 'Add <link rel="canonical">' });

  const ogOk = has(/<meta[^>]+property=["']og:title["']/i) && has(/<meta[^>]+property=["']og:description["']/i);
  checks.push({ name: 'Open Graph tags', pass: ogOk, severity: 'P2', category: 'social',
    detail: ogOk ? 'OG tags present' : 'Missing og:title or og:description',
    recommendation: 'Add og:title, og:description, og:image' });

  const imgTotal  = (html.match(/<img[^>]*>/gi) || []).length;
  const imgNoAlt  = (html.match(/<img(?![^>]*\balt=)[^>]*>/gi) || []).length;
  checks.push({ name: 'Images alt text', pass: imgNoAlt === 0, severity: 'P2', category: 'accessibility-seo',
    detail: imgNoAlt === 0 ? `All ${imgTotal} images have alt` : `${imgNoAlt}/${imgTotal} missing alt`,
    recommendation: 'Add alt text to all images' });

  checks.push({ name: 'Server response time', pass: rt < 800, severity: rt > 2000 ? 'P1' : 'P2',
    category: 'performance-seo', detail: `TTFB: ${rt}ms (Google: <800ms)`,
    recommendation: 'Optimize TTFB with CDN and caching' });

  // robots.txt & sitemap
  const base = new URL(url).origin;
  for (const [file, name] of [['/robots.txt','robots.txt'],['/sitemap.xml','sitemap.xml']]) {
    try {
      const rr = await httpProbe(`${base}${file}`, { timeout: 4000 });
      checks.push({ name, pass: rr.ok, severity: 'P1', category: 'crawling',
        detail: rr.ok ? `${name} accessible` : `${name} returned ${rr.status}`,
        recommendation: `Ensure ${name} exists` });
    } catch {
      checks.push({ name, pass: false, severity: 'P2', category: 'crawling', detail: `${name} unreachable` });
    }
  }

  return { pass: checks.filter(c=>!c.pass && c.severity !== 'P3').length === 0, checks, url, responseTime: rt };
}

// ═══════════════════════════════════════════════════════════════════════════
//  Performance Profiler — real HTTP TTFB + resource timing
// ═══════════════════════════════════════════════════════════════════════════
async function runPerfProfile(url) {
  const t0  = Date.now();
  const r   = await httpProbe(url, { timeout: 15000 });
  const ttfb = Date.now() - t0;

  const slowResources = [];
  if (ttfb > 3000) slowResources.push({ url, duration: ttfb, size: r.bodySize, type: 'document' });

  // Parse resource hints from HTML
  const resourceUrls = [];
  if (r.contentType.includes('text/html')) {
    const scriptRe = /src=["']([^"']+\.(?:js|css))["']/gi;
    let m;
    while ((m = scriptRe.exec(r.body)) !== null) {
      try { resourceUrls.push(new URL(m[1], url).toString()); } catch {}
    }
    for (const ru of resourceUrls.slice(0, 5)) {
      const t1  = Date.now();
      const rr  = await httpProbe(ru, { timeout: 8000 });
      const dur = Date.now() - t1;
      if (dur > 1000) slowResources.push({ url: ru, duration: dur, size: rr.bodySize, type: ru.endsWith('.css') ? 'stylesheet' : 'script' });
    }
  }

  return {
    ttfb, totalTime: ttfb, bodySize: r.bodySize,
    statusCode: r.status, slowResources,
    lcp: null, fcp: null, cls: null, fid: null, tbt: null,
    resourceTimings: [],
    url, mode: 'http',
    note: 'LCP/FCP/CLS require Playwright — run: npx playwright install chromium',
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  Accessibility Scanner — real HTML analysis + axe-core hint
// ═══════════════════════════════════════════════════════════════════════════
async function runA11yScan(url) {
  const r    = await httpProbe(url, { timeout: 12000 });
  const html = r.body || '';
  const violations = [], passes = [];

  const checks = [
    { id: 'html-lang',      impact: 'serious',  test: () => !/<html[^>]+lang=["'][^"']+["']/i.test(html), pass: 'HTML lang present',        desc: 'HTML must have lang attribute' },
    { id: 'img-alt',        impact: 'critical', test: () => /<img(?![^>]*\balt=)[^>]*>/i.test(html),       pass: 'Images have alt text',     desc: 'Images must have alternate text' },
    { id: 'document-title', impact: 'serious',  test: () => !/<title[^>]*>[^<]+<\/title>/i.test(html),    pass: 'Document has title',        desc: 'Document must have title' },
    { id: 'viewport',       impact: 'critical', test: () => /user-scalable=no|maximum-scale=1/i.test(html), pass: 'Viewport allows scaling',  desc: 'Viewport must not disable scaling' },
    { id: 'main-landmark',  impact: 'moderate', test: () => !/<main[^>]*>/i.test(html),                    pass: 'Main landmark present',     desc: 'Page should have <main>' },
    { id: 'h1-present',     impact: 'moderate', test: () => !/<h1[^>]*>/i.test(html),                      pass: 'H1 heading present',        desc: 'Page should have H1' },
    { id: 'link-text',      impact: 'serious',  test: () => /<a[^>]*>\s*<\/a>/i.test(html),                pass: 'Links have text',           desc: 'Links must have discernible text' },
    { id: 'form-labels',    impact: 'critical', test: () => /<input(?![^>]*(?:aria-label|aria-labelledby|id=))[^>]*type=(?!"hidden")[^>]*>/i.test(html), pass: 'Form inputs have labels', desc: 'Form elements must have labels' },
  ];

  for (const c of checks) {
    if (c.test()) {
      violations.push({ id: c.id, description: c.desc, help: c.desc, impact: c.impact,
        tags: ['wcag2a'], category: 'wcag2a', nodes: 1, affectedNodes: [],
        helpUrl: `https://dequeuniversity.com/rules/axe/4.9/${c.id}` });
    } else {
      passes.push({ id: c.id, description: c.pass, nodes: 1 });
    }
  }

  const score = passes.length > 0 ? Math.round(passes.length / (passes.length + violations.length) * 100) : 0;
  return { pass: violations.length === 0, violations, passes, incomplete: [], score, url, mode: 'http-html-analysis' };
}

// ═══════════════════════════════════════════════════════════════════════════
//  AI Bug Classifier — local pattern matching (no external API needed)
// ═══════════════════════════════════════════════════════════════════════════
const SEV_PATTERNS = {
  P0: [/security|auth.*bypass|sql.inject|xss|rce|exposed.*secret|password.*leak|critical/i, /crash|fatal|500|server.*down|data.*loss/i],
  P1: [/login.*fail|auth.*error|jwt|token.*invalid|api.*timeout|cors.*error/i, /lcp|performance.*poor|wcag.*critical|a11y.*serious/i],
  P2: [/console.*error|js.*error|network.*fail|404|missing.*meta|seo.*issue/i],
  P3: [/warning|minor|style|typo|cosmetic/i],
};
const CAT_PATTERNS = {
  security: /security|csp|hsts|cors|xss|injection|auth|token/i,
  performance: /lcp|fcp|cls|ttfb|slow|timeout|render/i,
  accessibility: /wcag|a11y|aria|alt.*text|contrast|keyboard/i,
  seo: /title|meta|description|canonical|sitemap|robots/i,
  api: /api|endpoint|status.*code|response|rest/i,
  javascript: /js.*error|console.*error|uncaught|undefined|null/i,
  network: /network|fetch|connection|request.*fail/i,
};
function classifyBug(bug) {
  const text = `${bug.title} ${bug.description || ''}`;
  let severity = bug.severity || 'P3', confidence = 0.7;
  for (const [sev, pats] of Object.entries(SEV_PATTERNS)) {
    if (pats.some(p => p.test(text))) { severity = sev; confidence = 0.85; break; }
  }
  let category = bug.type || 'general';
  for (const [cat, pat] of Object.entries(CAT_PATTERNS)) {
    if (pat.test(text)) { category = cat; break; }
  }
  const recs = {
    security: 'Review security config and run penetration test',
    performance: 'Run Lighthouse and optimize assets/server',
    accessibility: 'Fix WCAG 2.1 AA violations with aXe DevTools',
    seo: 'Fix meta tags and submit sitemap to Search Console',
    api: 'Check API contract and add proper error handling',
    javascript: 'Debug in browser DevTools, add error boundaries',
    network: 'Check CDN, server logs, network config',
  };
  return { severity, category, recommendation: recs[category] || 'Review error details', confidence };
}

// ═══════════════════════════════════════════════════════════════════════════
//  Terminal Dashboard — live real-time display
// ═══════════════════════════════════════════════════════════════════════════
class TerminalDashboard {
  #session; #lines = 0; #active = false; #timer = null;
  #phase = 'Initializing...'; #currentTest = ''; #log = []; #startTime = Date.now();

  constructor(s) { this.#session = s; }

  start() {
    this.#active = true; this.#startTime = Date.now();
    process.stdout.write('\x1b[?25l');
    this.#render();
    this.#timer = setInterval(() => this.#render(), 600);
  }

  stop() {
    this.#active = false;
    if (this.#timer) { clearInterval(this.#timer); this.#timer = null; }
    this.#clear();
    process.stdout.write('\x1b[?25h');
    this.#printFinal();
  }

  setPhase(p)      { this.#phase = p; this.log(chalk.cyan(p)); }
  setCurrentTest(t) { this.#currentTest = t; }
  addResult()      { this.#currentTest = ''; }
  log(msg) {
    this.#log.push(`${chalk.gray(new Date().toLocaleTimeString())} ${msg}`);
    if (this.#log.length > 8) this.#log.shift();
  }

  #render() {
    if (!this.#active) return;
    this.#clear();
    const lines = this.#build();
    this.#lines = lines.length;
    process.stdout.write(lines.join('\n') + '\n');
  }

  #clear() {
    if (this.#lines > 0) {
      process.stdout.write(`\x1b[${this.#lines}A`);
      for (let i = 0; i < this.#lines; i++) process.stdout.write('\x1b[2K\n');
      process.stdout.write(`\x1b[${this.#lines}A`);
    }
    this.#lines = 0;
  }

  #build() {
    const s       = this.#session;
    const elapsed = ((Date.now() - this.#startTime) / 1000).toFixed(1);
    const passed  = s.results.filter(r => r.status === 'PASS' || r.status === 'FLAKY').length;
    const failed  = s.results.filter(r => r.status === 'FAIL').length;
    const total   = s.results.length;
    const rate    = total > 0 ? Math.round(passed / total * 100) : 0;
    const heapMB  = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(0);
    const w       = Math.min(process.stdout.columns || 80, 88);
    const bar     = '─'.repeat(w - 2);
    const c1      = chalk.hex('#00F5FF');
    const c2      = chalk.hex('#BF40FF');
    const pad     = (s, n = w - 2) => String(s).slice(0, n).padEnd(n);

    const pBar = (() => {
      const f = Math.min(Math.round(rate / 100 * 26), 26);
      const col = rate >= 90 ? chalk.green : rate >= 70 ? chalk.yellow : chalk.red;
      return col('█'.repeat(f)) + chalk.gray('░'.repeat(26 - f));
    })();

    const out = [
      c1(`┌${bar}┐`),
      c1('│') + c2.bold(pad(`  ⚡ BACKLIST ENTERPRISE QA v${VERSION} — REAL RUNTIME TESTING`)) + c1('│'),
      c1(`├${bar}┤`),
      c1('│') + pad(`  ${chalk.cyan('Phase:')} ${chalk.white(this.#phase.slice(0, w - 14))}`) + c1('│'),
      c1(`├${bar}┤`),
      c1('│') + pad(`  ${chalk.green('✓')} ${chalk.bold(passed)} passed  ${chalk.red('✗')} ${chalk.bold(failed)} failed  ${chalk.cyan('🐛')} ${chalk.bold(s.bugs.length)} bugs  ${chalk.gray('⏱')} ${chalk.white(elapsed + 's')}  ${chalk.gray('Heap')} ${chalk.white(heapMB + 'MB')}`) + c1('│'),
      c1('│') + pad(`  [${pBar}] ${chalk.bold(rate + '%')} (${total} tests)`) + c1('│'),
      c1(`├${bar}┤`),
      c1('│') + pad(this.#currentTest ? `  ${chalk.yellow('⟳')} ${chalk.yellow(this.#currentTest.slice(0, w - 8))}` : `  ${chalk.gray('⊙  Running...')}`) + c1('│'),
      c1(`├${bar}┤`),
      c1('│') + pad(`  ${chalk.cyan('Routes:')} ${chalk.white(s.routeMap.length)}  ${chalk.cyan('APIs:')} ${chalk.white(s.apiLog.length)}  ${chalk.cyan('Bugs:')} ${chalk.white(s.bugs.length)}  ${chalk.cyan('Screenshots:')} ${chalk.white(s.screenshots.length)}`) + c1('│'),
      c1(`├${bar}┤`),
    ];

    const recent = s.results.slice(-5);
    for (const r of recent) {
      const icon = r.status === 'PASS' ? chalk.green('✓') : r.status === 'FAIL' ? chalk.red('✗') : chalk.yellow('⚠');
      out.push(c1('│') + pad(`  ${icon} ${chalk.gray('[' + (r.type||'').padEnd(12) + ']')} ${chalk.white((r.name||'').slice(0, w - 30))}`) + c1('│'));
    }
    for (let i = recent.length; i < 5; i++) out.push(c1('│') + pad('') + c1('│'));

    out.push(c1(`├${bar}┤`));
    for (const entry of this.#log.slice(-4)) {
      out.push(c1('│') + ('  ' + entry).slice(0, w - 2).padEnd(w - 2) + c1('│'));
    }
    for (let i = this.#log.length; i < 4; i++) out.push(c1('│') + pad('') + c1('│'));
    out.push(c1(`└${bar}┘`));
    out.push(chalk.dim(`  Real runtime data · ${total} tests · ${s.bugs.length} bugs · Ctrl+C to stop`));

    return out;
  }

  #printFinal() {
    const s = this.#session.getSummary();
    const col = Number(s.passRate) >= 90 ? chalk.green : Number(s.passRate) >= 70 ? chalk.yellow : chalk.red;
    console.log('');
    console.log(chalk.hex('#00F5FF').bold('  ── QA Complete ──────────────────────────────────────'));
    console.log(`  Tests:      ${chalk.white.bold(s.total)}`);
    console.log(`  Passed:     ${chalk.green.bold(s.passed)}`);
    console.log(`  Failed:     ${chalk.red.bold(s.failed)}`);
    console.log(`  Pass rate:  ${col.bold(s.passRate + '%')}`);
    console.log(`  Bugs found: ${chalk.cyan.bold(this.#session.bugs.length)}`);
    console.log(`  Duration:   ${chalk.white(formatDuration(s.duration))}`);
    console.log(`  Routes:     ${chalk.white(this.#session.routeMap.length)} discovered`);
    console.log('');
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  HTML Report Builder — stunning dark theme, 100% real data
// ═══════════════════════════════════════════════════════════════════════════
function buildHTMLReport(session) {
  const summary    = session.getSummary();
  const passRate   = Number(summary.passRate);
  const rateColor  = passRate >= 90 ? '#22c55e' : passRate >= 70 ? '#f59e0b' : '#ef4444';

  const sevCounts  = { P0: 0, P1: 0, P2: 0, P3: 0 };
  session.bugs.forEach(b => { if (sevCounts[(b.aiSeverity||b.severity)] !== undefined) sevCounts[b.aiSeverity||b.severity]++; });

  const coverage = {};
  for (const r of session.results) {
    if (!coverage[r.type]) coverage[r.type] = { pass: 0, fail: 0 };
    if (r.status === 'PASS' || r.status === 'FLAKY') coverage[r.type].pass++;
    else if (r.status === 'FAIL') coverage[r.type].fail++;
  }

  const esc = (s) => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

  const testRows = session.results.map(r => `
    <tr class="result-row" data-type="${r.type}" data-status="${r.status}">
      <td>${esc(r.name)}</td>
      <td><span class="badge">${r.type}</span></td>
      <td><span class="status status-${(r.status||'').toLowerCase()}">${r.status}</span></td>
      <td>${r.severity ? `<span class="sev sev-${(r.severity||'').toLowerCase()}">${r.severity}</span>` : '–'}</td>
      <td>${r.duration ? formatDuration(r.duration) : '–'}</td>
      <td class="err-cell">${r.message ? `<details><summary>Details</summary><pre>${esc(String(r.message).slice(0,500))}</pre></details>` : '✓'}</td>
    </tr>`).join('');

  const bugCards = session.bugs.length ? session.bugs.map(b => `
    <div class="bug-card sev-border-${(b.aiSeverity||b.severity||'p3').toLowerCase()}">
      <div class="bug-header">
        <span class="bug-id">${esc(b.id)}</span>
        <span class="sev sev-${(b.aiSeverity||b.severity||'p3').toLowerCase()}">${b.aiSeverity||b.severity}</span>
        <span class="badge">${b.type||'general'}</span>
        ${b.aiConfidence ? `<span class="ai-badge">🤖 ${Math.round((b.aiConfidence||0)*100)}%</span>` : ''}
      </div>
      <div class="bug-title">${esc(b.title)}</div>
      ${b.url ? `<div class="bug-url"><a href="${esc(b.url)}" target="_blank">${esc(b.url)}</a></div>` : ''}
      ${b.aiRecommendation ? `<div class="bug-rec">💡 ${esc(b.aiRecommendation)}</div>` : ''}
      ${b.evidence ? `<details><summary>Evidence</summary><pre>${esc(JSON.stringify(b.evidence,null,2).slice(0,800))}</pre></details>` : ''}
    </div>`).join('') : '<p class="no-data">No bugs detected 🎉</p>';

  const routeRows = session.routeMap.map(r => `
    <tr>
      <td><code class="url">${esc(r.url)}</code></td>
      <td><span class="badge">${r.type}</span></td>
      <td class="${r.status >= 400 ? 'fail' : 'pass'}">${r.status || '–'}</td>
      <td>${r.forms?.length || 0}</td>
      <td>${r.error ? `<span class="fail">${esc(r.error)}</span>` : '✓'}</td>
    </tr>`).join('');

  const secRows = session.secFindings.map(f => `
    <tr class="${f.pass ? '' : 'fail-row'}">
      <td>${esc(f.check)}</td>
      <td><span class="badge">${f.category}</span></td>
      <td><span class="status ${f.pass ? 'status-pass' : 'status-fail'}">${f.pass?'PASS':'FAIL'}</span></td>
      <td>${f.severity !== 'INFO' ? `<span class="sev sev-${(f.severity||'').toLowerCase()}">${f.severity}</span>` : '–'}</td>
      <td>${esc((f.detail||'').slice(0,120))}</td>
      <td>${f.recommendation ? `<span class="rec">${esc(f.recommendation)}</span>` : '–'}</td>
    </tr>`).join('');

  const seoSection = session.seoResults.map(r => `
    <div class="seo-page">
      <div class="seo-header"><a href="${esc(r.url)}" target="_blank">${esc(r.url)}</a>
        <span>${r.checks.filter(c=>c.pass).length}/${r.checks.length} passed</span></div>
      <table>
        <thead><tr><th>Check</th><th>Category</th><th>Status</th><th>Detail</th></tr></thead>
        <tbody>${(r.checks||[]).map(c => `<tr><td>${esc(c.name)}</td><td>${c.category||'–'}</td>
          <td><span class="status ${c.pass?'status-pass':'status-fail'}">${c.pass?'PASS':'FAIL'}</span></td>
          <td>${esc((c.detail||'').slice(0,100))}</td></tr>`).join('')}</tbody>
      </table>
    </div>`).join('') || '<p class="no-data">No SEO scans</p>';

  const a11ySection = session.a11yResults.map(r => `
    <div class="a11y-page">
      <div class="a11y-header"><a href="${esc(r.url)}" target="_blank">${esc(r.url)}</a>
        <span>Score: <strong>${r.score??'–'}%</strong></span>
        <span class="${r.pass?'pass':'fail'}">${r.violations?.length||0} violations</span></div>
      ${(r.violations||[]).map(v => `
        <div class="violation impact-${v.impact}">
          <div class="violation-header"><span class="impact-badge">${v.impact}</span>
            <strong>${esc(v.description)}</strong></div>
          <p>${esc(v.help)}</p>
        </div>`).join('') || '<p class="no-data">No violations ✓</p>'}
    </div>`).join('') || '<p class="no-data">No accessibility scans</p>';

  const perfSection = Object.entries(session.perfMetrics).map(([label, m]) => `
    <div class="perf-card">
      <h3>${esc(label)}</h3>
      <div class="vitals-grid">
        ${vitalCard('TTFB', m.ttfb, 800, 'ms')}
        ${vitalCard('LCP',  m.lcp,  2500, 'ms')}
        ${vitalCard('FCP',  m.fcp,  1800, 'ms')}
        ${vitalCard('CLS',  m.cls,  0.1, '')}
        ${vitalCard('TBT',  m.tbt,  200, 'ms')}
      </div>
      ${m.note ? `<p class="perf-note">ℹ️ ${esc(m.note)}</p>` : ''}
      ${(m.slowResources||[]).length ? `<h4 style="color:#f87171;margin-top:1rem">Slow Resources</h4>
        <table><thead><tr><th>URL</th><th>Time</th><th>Size</th></tr></thead>
        <tbody>${m.slowResources.map(r => `<tr>
          <td class="url">${esc((r.url||'').split('/').pop())}</td>
          <td class="fail">${r.duration}ms</td>
          <td>${formatBytes(r.size)}</td>
        </tr>`).join('')}</tbody></table>` : ''}
    </div>`).join('') || '<p class="no-data">No performance data</p>';

  function vitalCard(name, value, threshold, unit) {
    const na    = value === null || value === undefined;
    const pass2 = !na && value <= threshold;
    const cls   = na ? 'vital-na' : pass2 ? 'vital-pass' : 'vital-fail';
    const color = na ? '#64748b' : pass2 ? '#22c55e' : '#ef4444';
    const disp  = na ? 'N/A' : `${Number(value).toFixed(name==='CLS'?3:0)}${unit}`;
    return `<div class="vital-card ${cls}">
      <div class="vital-label">${name}</div>
      <div class="vital-value" style="color:${color}">${disp}</div>
      <div class="vital-threshold">≤${threshold}${unit}</div>
    </div>`;
  }

  const urlsStr = Object.entries(session.urls).filter(([,v])=>v)
    .map(([k,v]) => `<div class="url-card"><span class="url-label">${k}</span><a href="${esc(v)}" target="_blank">${esc(v)}</a></div>`).join('');

  const chartTypes = JSON.stringify(Object.keys(coverage));
  const chartPass2 = JSON.stringify(Object.values(coverage).map(c=>c.pass));
  const chartFail2 = JSON.stringify(Object.values(coverage).map(c=>c.fail));
  const bugSevData = JSON.stringify([sevCounts.P0, sevCounts.P1, sevCounts.P2, sevCounts.P3]);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Backlist QA Report — ${esc(session.id)}</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js"></script>
<style>
@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&family=Syne:wght@400;600;700;800&display=swap');
:root{--bg:#060610;--surface:#0f0f1e;--border:#1e1e3a;--text:#e2e8f0;--dim:#4a5568;--cyan:#00f5ff;--purple:#bf40ff;--green:#22c55e;--red:#ef4444;--yellow:#f59e0b}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Syne',sans-serif;background:var(--bg);color:var(--text);font-size:14px;line-height:1.6;min-height:100vh}
a{color:var(--cyan);text-decoration:none}a:hover{text-decoration:underline}
header{background:linear-gradient(135deg,#0a0a1a,#12122a);border-bottom:1px solid #00f5ff22;padding:1.5rem 2rem;display:flex;justify-content:space-between;align-items:flex-start;position:sticky;top:0;z-index:100;backdrop-filter:blur(10px)}
.logo{font-size:1.4rem;font-weight:800;background:linear-gradient(135deg,var(--cyan),var(--purple));-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
.header-meta{font-family:'JetBrains Mono',monospace;font-size:.75rem;color:var(--dim);margin-top:.25rem}
.version-badge{font-size:.7rem;padding:3px 10px;border-radius:20px;border:1px solid var(--purple);color:var(--purple)}
nav{background:var(--surface);border-bottom:1px solid var(--border);padding:0 2rem;display:flex;overflow-x:auto;gap:0}
.nav-tab{padding:.75rem 1.25rem;border:none;background:none;color:var(--dim);cursor:pointer;font-size:.82rem;border-bottom:2px solid transparent;white-space:nowrap;transition:.2s;font-family:'Syne',sans-serif}
.nav-tab.active,.nav-tab:hover{color:var(--cyan);border-bottom-color:var(--cyan)}
.container{max-width:1400px;margin:0 auto;padding:2rem}
.tab-panel{display:none}.tab-panel.active{display:block}
.real-banner{background:rgba(0,245,255,.06);border:1px solid #00f5ff33;border-radius:8px;padding:.75rem 1rem;margin-bottom:1.5rem;font-size:.83rem;color:var(--cyan);display:flex;align-items:center;gap:.5rem}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:.75rem;margin-bottom:1.5rem}
.mc{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:1rem;transition:.2s;cursor:default}
.mc:hover{border-color:var(--cyan);transform:translateY(-2px)}
.ml{font-size:.65rem;color:var(--dim);text-transform:uppercase;letter-spacing:.08em}
.mv{font-size:1.8rem;font-weight:800;margin-top:4px;font-family:'JetBrains Mono',monospace}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem}
.card{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:1.5rem;margin-bottom:1rem}
.card-title{font-size:.9rem;font-weight:700;color:#cbd5e1;border-bottom:1px solid var(--border);padding-bottom:.75rem;margin-bottom:1rem;display:flex;justify-content:space-between;align-items:center}
.chart-wrap{position:relative;height:240px}
.search-bar{display:flex;gap:.75rem;margin-bottom:1.25rem}
.search-bar input,.search-bar select{background:var(--surface);border:1px solid var(--border);color:var(--text);padding:.5rem .75rem;border-radius:6px;font-size:.83rem;flex:1;font-family:'Syne',sans-serif}
table{width:100%;border-collapse:collapse;font-size:.8rem}
th{text-align:left;color:var(--dim);font-weight:600;padding:.5rem .75rem;border-bottom:1px solid var(--border);font-size:.72rem;text-transform:uppercase;letter-spacing:.05em}
td{padding:.45rem .75rem;border-bottom:1px solid #0f0f1e;vertical-align:top;word-break:break-word}
tr.fail-row td{background:rgba(239,68,68,.04)}
.pass{color:var(--green)}.fail{color:var(--red)}
.status{display:inline-block;padding:2px 8px;border-radius:4px;font-size:.7rem;font-weight:700;font-family:'JetBrains Mono',monospace}
.status-pass{background:#064e3b;color:#34d399}.status-fail{background:#450a0a;color:#f87171}.status-flaky{background:#422006;color:#fbbf24}.status-skip{background:#1e293b;color:#94a3b8}
.sev{padding:2px 7px;border-radius:3px;font-size:.7rem;font-weight:800}
.sev-p0{background:#450a0a;color:#f87171}.sev-p1{background:#422006;color:#fbbf24}.sev-p2{background:#1e3a5f;color:#60a5fa}.sev-p3{background:#1e293b;color:#94a3b8}
.badge{display:inline-block;padding:1px 7px;border-radius:3px;font-size:.7rem;background:#1e293b;color:#94a3b8}
.url{font-family:'JetBrains Mono',monospace;font-size:.75rem;color:var(--cyan);word-break:break-all}
code{font-family:'JetBrains Mono',monospace;font-size:.75rem;background:#0f1a2e;padding:2px 6px;border-radius:3px;color:#93c5fd}
pre{white-space:pre-wrap;word-break:break-all;font-size:.73rem;padding:.75rem;background:#080814;border-radius:6px;overflow-x:auto;max-height:300px;font-family:'JetBrains Mono',monospace}
details summary{cursor:pointer;color:var(--cyan);font-size:.78rem;user-select:none}
.bug-card{border-radius:8px;padding:1rem 1.25rem;margin-bottom:.75rem;background:var(--surface);border-left:3px solid var(--border);transition:.2s}
.bug-card:hover{border-left-color:var(--cyan)}
.sev-border-p0{border-left-color:#ef4444;background:rgba(239,68,68,.05)}
.sev-border-p1{border-left-color:#f59e0b;background:rgba(245,158,11,.04)}
.sev-border-p2{border-left-color:#3b82f6;background:rgba(59,130,246,.04)}
.bug-header{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-bottom:.5rem}
.bug-id{font-family:'JetBrains Mono',monospace;font-size:.7rem;color:var(--dim)}
.bug-title{font-weight:700;margin-bottom:.3rem}
.bug-url{font-size:.75rem;margin-bottom:.3rem}
.bug-rec{font-size:.78rem;color:#86efac;padding:.5rem;background:rgba(134,239,172,.06);border-radius:4px;margin-top:.5rem}
.ai-badge{font-size:.68rem;padding:2px 7px;border-radius:10px;background:#1a1a3b;color:#c084fc;border:1px solid #bf40ff44}
.rec{font-size:.75rem;color:#86efac}
.no-data{color:var(--dim);font-style:italic;padding:1.5rem 0;text-align:center}
.url-card{display:flex;justify-content:space-between;align-items:center;padding:.75rem 1rem;background:#0f0f1e;border-radius:6px;margin-bottom:.5rem}
.url-label{font-size:.7rem;color:var(--dim);text-transform:uppercase;min-width:90px}
.vitals-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:.75rem;margin:.75rem 0}
.vital-card{border-radius:8px;padding:1rem;text-align:center;border:1px solid var(--border)}
.vital-value{font-size:1.5rem;font-weight:800;margin:.25rem 0;font-family:'JetBrains Mono',monospace}
.vital-label{font-size:.65rem;color:var(--dim);text-transform:uppercase;letter-spacing:.08em}
.vital-threshold{font-size:.68rem;color:var(--dim);margin-top:2px}
.vital-pass{background:rgba(34,197,94,.08);border-color:#22c55e}
.vital-fail{background:rgba(239,68,68,.08);border-color:#ef4444}
.vital-na{background:var(--surface)}
.perf-card{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:1.5rem;margin-bottom:1rem}
.perf-card h3{color:var(--cyan);margin-bottom:.5rem}
.perf-note{font-size:.78rem;color:var(--dim);font-style:italic;margin-top:.75rem}
.seo-page,.a11y-page{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:1rem;margin-bottom:1rem}
.seo-header,.a11y-header{display:flex;justify-content:space-between;flex-wrap:wrap;gap:.5rem;margin-bottom:.75rem;font-size:.85rem}
.violation{border-radius:6px;padding:.75rem;margin-bottom:.5rem;border-left:3px solid var(--border)}
.impact-critical{border-left-color:#ef4444;background:rgba(239,68,68,.06)}
.impact-serious{border-left-color:#f59e0b;background:rgba(245,158,11,.05)}
.impact-moderate{border-left-color:#3b82f6;background:rgba(59,130,246,.05)}
.violation-header{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;margin-bottom:.25rem}
.impact-badge{font-size:.7rem;padding:2px 6px;border-radius:4px;background:#1e293b;color:#94a3b8}
.err-cell details{font-size:.78rem}
footer{text-align:center;color:var(--dim);font-size:.7rem;padding:2rem;border-top:1px solid var(--border);margin-top:2rem;font-family:'JetBrains Mono',monospace}
@media(max-width:768px){.grid2{grid-template-columns:1fr}.metrics{grid-template-columns:repeat(2,1fr)}}
</style>
</head>
<body>
<header>
  <div>
    <div class="logo">⚡ Backlist Enterprise QA</div>
    <div class="header-meta">
      Run: ${esc(session.id)} · ${new Date(session.startedAt).toLocaleString()} · ${formatDuration(summary.duration)} · v${VERSION}
    </div>
  </div>
  <span class="version-badge">v${VERSION}</span>
</header>

<nav>
  <button class="nav-tab active" onclick="showTab('overview',this)">📊 Overview</button>
  <button class="nav-tab" onclick="showTab('tests',this)">🧪 Tests (${summary.total})</button>
  <button class="nav-tab" onclick="showTab('bugs',this)">🐛 Bugs (${session.bugs.length})</button>
  <button class="nav-tab" onclick="showTab('routes',this)">🗺️ Routes (${session.routeMap.length})</button>
  <button class="nav-tab" onclick="showTab('security',this)">🛡️ Security (${session.secFindings.length})</button>
  <button class="nav-tab" onclick="showTab('performance',this)">⚡ Performance</button>
  <button class="nav-tab" onclick="showTab('a11y',this)">♿ A11y</button>
  <button class="nav-tab" onclick="showTab('seo',this)">🔎 SEO</button>
</nav>

<div class="container">
<div class="real-banner">✅ <strong>100% Real Runtime Data</strong> — All results from actual HTTP requests and live application testing. No mocked or simulated values.</div>

<!-- OVERVIEW -->
<div id="tab-overview" class="tab-panel active">
  ${urlsStr ? `<div class="card"><div class="card-title">Target URLs</div>${urlsStr}</div>` : ''}
  <div class="metrics">
    <div class="mc"><div class="ml">Pass Rate</div><div class="mv" style="color:${rateColor}">${summary.passRate}%</div></div>
    <div class="mc"><div class="ml">Total Tests</div><div class="mv">${summary.total}</div></div>
    <div class="mc"><div class="ml">Passed</div><div class="mv" style="color:var(--green)">${summary.passed}</div></div>
    <div class="mc"><div class="ml">Failed</div><div class="mv" style="color:var(--red)">${summary.failed}</div></div>
    <div class="mc"><div class="ml">Bugs Found</div><div class="mv" style="color:#c084fc">${session.bugs.length}</div></div>
    <div class="mc"><div class="ml">P0 Critical</div><div class="mv" style="color:var(--red)">${sevCounts.P0}</div></div>
    <div class="mc"><div class="ml">P1 High</div><div class="mv" style="color:var(--yellow)">${sevCounts.P1}</div></div>
    <div class="mc"><div class="ml">Routes Found</div><div class="mv">${session.routeMap.length}</div></div>
    <div class="mc"><div class="ml">APIs Tested</div><div class="mv">${session.apiLog.length}</div></div>
    <div class="mc"><div class="ml">Sec Checks</div><div class="mv">${session.secFindings.length}</div></div>
    <div class="mc"><div class="ml">SEO Checks</div><div class="mv">${session.seoResults.reduce((a,r)=>a+(r.checks?.length||0),0)}</div></div>
    <div class="mc"><div class="ml">Duration</div><div class="mv" style="font-size:1rem;padding-top:.4rem">${formatDuration(summary.duration)}</div></div>
  </div>
  <div class="grid2">
    <div class="card"><div class="card-title">Tests by Category</div><div class="chart-wrap"><canvas id="coverageChart"></canvas></div></div>
    <div class="card"><div class="card-title">Bug Severity</div><div class="chart-wrap"><canvas id="bugChart"></canvas></div></div>
  </div>
</div>

<!-- TESTS -->
<div id="tab-tests" class="tab-panel">
  <div class="search-bar">
    <input type="text" id="testSearch" placeholder="Search tests..." onkeyup="filterTests()">
    <select id="testStatus" onchange="filterTests()">
      <option value="">All statuses</option>
      <option value="FAIL">Failed only</option>
      <option value="PASS">Passed only</option>
    </select>
    <select id="testType" onchange="filterTests()">
      <option value="">All types</option>
      ${[...new Set(session.results.map(r=>r.type))].map(t=>`<option value="${esc(t)}">${t}</option>`).join('')}
    </select>
  </div>
  <div class="card">
    <div class="card-title">All Test Results <span>${summary.total} tests</span></div>
    <table id="testTable">
      <thead><tr><th>Name</th><th>Type</th><th>Status</th><th>Severity</th><th>Duration</th><th>Details</th></tr></thead>
      <tbody>${testRows || '<tr><td colspan="6" class="no-data">No tests run yet</td></tr>'}</tbody>
    </table>
  </div>
</div>

<!-- BUGS -->
<div id="tab-bugs" class="tab-panel">
  <div class="search-bar">
    <input type="text" id="bugSearch" placeholder="Search bugs..." onkeyup="filterBugs()">
    <select id="bugSev" onchange="filterBugs()">
      <option value="">All severities</option>
      <option value="P0">P0 Critical</option><option value="P1">P1 High</option>
      <option value="P2">P2 Medium</option><option value="P3">P3 Low</option>
    </select>
  </div>
  <div id="bugList">${bugCards}</div>
</div>

<!-- ROUTES -->
<div id="tab-routes" class="tab-panel">
  <div class="card">
    <div class="card-title">Discovered Routes <span>${session.routeMap.length} real pages/APIs</span></div>
    <table>
      <thead><tr><th>URL</th><th>Type</th><th>Status</th><th>Forms</th><th>Result</th></tr></thead>
      <tbody>${routeRows || '<tr><td colspan="5" class="no-data">No routes discovered</td></tr>'}</tbody>
    </table>
  </div>
</div>

<!-- SECURITY -->
<div id="tab-security" class="tab-panel">
  <div class="card">
    <div class="card-title">Security Scan Results <span>${session.secFindings.length} checks</span></div>
    <table>
      <thead><tr><th>Check</th><th>Category</th><th>Result</th><th>Severity</th><th>Detail</th><th>Fix</th></tr></thead>
      <tbody>${secRows || '<tr><td colspan="6" class="no-data">No security scans</td></tr>'}</tbody>
    </table>
  </div>
</div>

<!-- PERFORMANCE -->
<div id="tab-performance" class="tab-panel">
  <div class="card-title" style="padding:.5rem 0 1rem">Real Performance Metrics — HTTP TTFB + Resource Analysis</div>
  ${perfSection}
</div>

<!-- ACCESSIBILITY -->
<div id="tab-a11y" class="tab-panel">
  <div class="card-title" style="padding:.5rem 0 1rem">Accessibility Analysis — Real HTML WCAG Checks</div>
  ${a11ySection}
</div>

<!-- SEO -->
<div id="tab-seo" class="tab-panel">
  <div class="card-title" style="padding:.5rem 0 1rem">SEO Analysis — Fetched with Googlebot User-Agent</div>
  ${seoSection}
</div>

</div>

<footer>Backlist Enterprise QA v${VERSION} · ${summary.total} tests · ${session.bugs.length} bugs · ${session.routeMap.length} routes · ${new Date().toLocaleString()}</footer>

<script>
function showTab(name, el) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('tab-' + name)?.classList.add('active');
  el?.classList.add('active');
}
function filterTests() {
  const s = (document.getElementById('testSearch')?.value||'').toLowerCase();
  const st = document.getElementById('testStatus')?.value||'';
  const ty = document.getElementById('testType')?.value||'';
  document.querySelectorAll('#testTable tbody .result-row').forEach(row => {
    const show = row.textContent.toLowerCase().includes(s)
              && (!st || row.dataset.status === st)
              && (!ty || row.dataset.type === ty);
    row.style.display = show ? '' : 'none';
  });
}
function filterBugs() {
  const s  = (document.getElementById('bugSearch')?.value||'').toLowerCase();
  const sv = document.getElementById('bugSev')?.value||'';
  document.querySelectorAll('#bugList .bug-card').forEach(card => {
    const show = card.textContent.toLowerCase().includes(s)
              && (!sv || card.dataset.severity === sv);
    card.style.display = show ? '' : 'none';
  });
}
const chartCfg = {
  plugins:{legend:{labels:{color:'#94a3b8',font:{size:11}}}},
  scales:{x:{ticks:{color:'#64748b'},grid:{color:'#1e293b'}},y:{ticks:{color:'#64748b',stepSize:1},grid:{color:'#1e293b'},beginAtZero:true}}
};
new Chart(document.getElementById('coverageChart'),{type:'bar',data:{labels:${chartTypes},datasets:[
  {label:'Passed',data:${chartPass2},backgroundColor:'#34d399',borderRadius:3},
  {label:'Failed',data:${chartFail2},backgroundColor:'#f87171',borderRadius:3}
]},options:{responsive:true,maintainAspectRatio:false,...chartCfg,scales:{...chartCfg.scales,x:{...chartCfg.scales.x,stacked:true},y:{...chartCfg.scales.y,stacked:true}}}});
new Chart(document.getElementById('bugChart'),{type:'doughnut',data:{labels:['P0 Critical','P1 High','P2 Medium','P3 Low'],datasets:[{data:${bugSevData},backgroundColor:['#ef4444','#f59e0b','#3b82f6','#64748b'],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:'#94a3b8',font:{size:11}}}}}});
</script>
</body>
</html>`;
}

// ═══════════════════════════════════════════════════════════════════════════
//  Main QA Runner
// ═══════════════════════════════════════════════════════════════════════════
async function runQAEngine(session) {
  const dash = new TerminalDashboard(session);
  dash.start();

  const addResult = (r) => {
    const result = { id: shortId(), timestamp: timestamp(), duration: 0, ...r };
    session.addResult(result);
    dash.addResult(result);
    return result;
  };

  try {
    // ── Phase 1: Discovery ───────────────────────────────────────────────
    dash.setPhase('🔍 Phase 1: Route Discovery & Crawling');
    for (const [label, url] of Object.entries(session.urls)) {
      if (!url) continue;
      dash.log(`Crawling ${label}: ${url}`);
      const t0 = Date.now();
      const routes = await crawlSite(url, {
        maxPages: 50,
        onRoute: (route) => {
          session.routeMap.push(route);
          dash.log(`  Found: ${route.url} (${route.type})`);
        },
      });
      addResult({ name: `[${label}] Route Discovery`, type: 'discovery', category: 'crawl',
        status: routes.length > 0 ? 'PASS' : 'FAIL',
        message: `Discovered ${routes.length} routes in ${Date.now()-t0}ms`, url, label });
    }

    // ── Phase 2: API Validation ──────────────────────────────────────────
    dash.setPhase('📡 Phase 2: API Validation');
    const apiRoutes = session.routeMap.filter(r => r.type === 'api' || r.url?.includes('/api/'));
    dash.log(`Validating ${apiRoutes.length} API endpoints...`);
    for (const route of apiRoutes) {
      dash.setCurrentTest(`API: ${route.url}`);
      const r = await httpProbe(route.url);
      session.apiLog.push({ ...r, id: shortId() });
      addResult({ name: `API: ${route.url}`, type: 'api', category: 'api',
        status: r.ok ? 'PASS' : 'FAIL',
        message: `${r.status} ${r.ok ? 'OK' : 'FAIL'} (${r.responseTime}ms)`,
        url: route.url, duration: r.responseTime });
      if (!r.ok) session.addBug({ title: `API Failure: ${route.url}`,
        severity: r.status >= 500 ? 'P0' : 'P1', type: 'api',
        description: r.error || `HTTP ${r.status}`, evidence: { status: r.status, error: r.error } });
    }

    // ── Phase 3: Security ────────────────────────────────────────────────
    dash.setPhase('🛡️  Phase 3: Security Scan');
    for (const [label, url] of Object.entries(session.urls)) {
      if (!url) continue;
      dash.setCurrentTest(`Security: ${url}`);
      const findings = await runSecurityScan(url);
      session.secFindings.push(...findings);
      for (const f of findings) {
        addResult({ name: `Security: ${f.check}`, type: 'security', category: f.category,
          status: f.pass ? 'PASS' : 'FAIL', message: f.detail, severity: f.severity, url, label });
        if (!f.pass && ['P0','P1'].includes(f.severity)) {
          session.addBug({ title: `Security: ${f.check}`, severity: f.severity, type: 'security',
            description: f.detail, url, evidence: f.evidence, recommendation: f.recommendation });
        }
      }
    }

    // ── Phase 4: Performance ─────────────────────────────────────────────
    dash.setPhase('⚡ Phase 4: Performance Profiling');
    for (const [label, url] of Object.entries(session.urls)) {
      if (!url) continue;
      dash.setCurrentTest(`Perf: ${url}`);
      const m = await runPerfProfile(url);
      session.perfMetrics[label] = m;
      addResult({ name: `[${label}] TTFB`, type: 'performance', category: 'web-vitals',
        status: m.ttfb <= 800 ? 'PASS' : 'FAIL',
        message: `TTFB: ${m.ttfb}ms (threshold: ≤800ms)`, url, label, duration: m.ttfb });
      if (m.ttfb > 800) session.addBug({ title: `Slow TTFB: ${m.ttfb}ms`, severity: m.ttfb > 2000 ? 'P1' : 'P2',
        type: 'performance', url, evidence: { ttfb: m.ttfb }, recommendation: 'Optimize server response time' });
      for (const res of (m.slowResources || [])) {
        addResult({ name: `Slow resource: ${res.url?.split('/').pop()}`, type: 'performance',
          category: 'resource', status: 'FAIL', message: `${res.duration}ms (${formatBytes(res.size)})`, url, label });
      }
    }

    // ── Phase 5: Accessibility ───────────────────────────────────────────
    dash.setPhase('♿ Phase 5: Accessibility Check');
    const pageRoutes = session.routeMap.filter(r => r.type === 'page' || r.type === 'auth').slice(0, 10);
    for (const route of pageRoutes) {
      dash.setCurrentTest(`A11y: ${route.url}`);
      const result = await runA11yScan(route.url);
      session.a11yResults.push({ url: route.url, ...result });
      for (const v of result.violations) {
        addResult({ name: `A11y [${v.impact}]: ${v.description}`, type: 'accessibility', category: 'wcag',
          status: 'FAIL', message: v.help, severity: v.impact === 'critical' ? 'P0' : v.impact === 'serious' ? 'P1' : 'P2',
          url: route.url });
        if (['critical','serious'].includes(v.impact)) session.addBug({
          title: `A11y: ${v.description}`, severity: v.impact === 'critical' ? 'P0' : 'P1',
          type: 'accessibility', description: v.help, url: route.url,
          recommendation: v.helpUrl });
      }
      for (const pass of result.passes.slice(0, 3)) {
        addResult({ name: `A11y ✓: ${pass.description}`, type: 'accessibility', status: 'PASS', url: route.url });
      }
    }

    // ── Phase 6: SEO ─────────────────────────────────────────────────────
    dash.setPhase('🔎 Phase 6: SEO Validation');
    const seoRoutes = session.routeMap.filter(r => r.type === 'page').slice(0, 10);
    for (const route of seoRoutes) {
      dash.setCurrentTest(`SEO: ${route.url}`);
      const result = await runSEOScan(route.url);
      session.seoResults.push({ url: route.url, ...result });
      for (const c of result.checks) {
        addResult({ name: `SEO: ${c.name}`, type: 'seo', category: c.category,
          status: c.pass ? 'PASS' : 'FAIL', message: c.detail, severity: c.severity, url: route.url });
        if (!c.pass && ['P0','P1'].includes(c.severity)) session.addBug({
          title: `SEO: ${c.name}`, severity: c.severity, type: 'seo',
          description: c.detail, url: route.url, recommendation: c.recommendation });
      }
    }

    // ── Phase 7: AI Classification ───────────────────────────────────────
    dash.setPhase('🤖 Phase 7: AI Bug Classification');
    dash.log(`Classifying ${session.bugs.length} bugs...`);
    for (const bug of session.bugs) {
      const cls = classifyBug(bug);
      bug.aiSeverity      = cls.severity;
      bug.aiCategory      = cls.category;
      bug.aiRecommendation = cls.recommendation;
      bug.aiConfidence    = cls.confidence;
    }
    session.bugs.sort((a, b) => {
      const o = { P0: 0, P1: 1, P2: 2, P3: 3 };
      return (o[a.aiSeverity||a.severity]||3) - (o[b.aiSeverity||b.severity]||3);
    });

  } finally {
    dash.stop();
  }

  return session;
}

// ═══════════════════════════════════════════════════════════════════════════
//  Report Generation
// ═══════════════════════════════════════════════════════════════════════════
async function generateReports(session) {
  await fs.ensureDir(REPORT_DIR);
  const base      = session.id.toLowerCase();
  const htmlPath  = path.join(REPORT_DIR, `${base}.html`);
  const jsonPath  = path.join(REPORT_DIR, `${base}.json`);
  const summary   = session.getSummary();

  await fs.writeFile(htmlPath, buildHTMLReport(session), 'utf8');
  await fs.writeJson(jsonPath, {
    meta: { version: VERSION, runId: session.id, generatedAt: new Date().toISOString(), dataSource: 'real-runtime' },
    urls: session.urls, summary, results: session.results, bugs: session.bugs,
    routeMap: session.routeMap, apiLog: session.apiLog, secFindings: session.secFindings,
    perfMetrics: session.perfMetrics, a11yResults: session.a11yResults, seoResults: session.seoResults,
    ci: {
      exitCode  : summary.failed > 0 || session.bugs.some(b => b.severity === 'P0') ? 1 : 0,
      p0Bugs    : session.bugs.filter(b => b.severity === 'P0').length,
      p1Bugs    : session.bugs.filter(b => b.severity === 'P1').length,
      passRate  : summary.passRate,
    },
  }, { spaces: 2 });

  return { htmlPath, jsonPath };
}

// ═══════════════════════════════════════════════════════════════════════════
//  History
// ═══════════════════════════════════════════════════════════════════════════
export async function initQASystem() {
  await fs.ensureDir(QA_DIR);
  await fs.ensureDir(REPORT_DIR);
  await fs.ensureDir(SCREENSHOT_DIR);
  if (!await fs.pathExists(HISTORY_FILE)) {
    await fs.writeJson(HISTORY_FILE, { runs: [], version: VERSION }, { spaces: 2 });
  }
}

async function saveToHistory(session, htmlPath, jsonPath) {
  let history = { runs: [] };
  try { history = await fs.readJson(HISTORY_FILE); } catch {}
  const summary = session.getSummary();
  history.runs.unshift({
    id: session.id, startedAt: session.startedAt, urls: session.urls,
    summary, version: VERSION, bugCount: session.bugs.length,
    htmlPath, jsonPath,
  });
  if (history.runs.length > 100) history.runs = history.runs.slice(0, 100);
  await fs.writeJson(HISTORY_FILE, history, { spaces: 2 });
}

// ═══════════════════════════════════════════════════════════════════════════
//  Public API
// ═══════════════════════════════════════════════════════════════════════════

export async function runUrlQA({ localUrl, stagingUrl, prodUrl } = {}) {
  const urls = {};
  if (localUrl)   urls.localhost  = localUrl;
  if (stagingUrl) urls.staging    = stagingUrl;
  if (prodUrl)    urls.production = prodUrl;

  if (!Object.keys(urls).length) { console.log(chalk.red('  No URLs provided.')); return null; }

  const session = new QASession(urls);
  await runQAEngine(session);
  const { htmlPath, jsonPath } = await generateReports(session);
  await saveToHistory(session, htmlPath, jsonPath);

  const summary = session.getSummary();
  console.log(chalk.hex('#00F5FF').bold(`  ✓ ${session.id} — ${summary.total} tests · ${summary.failed} failed · ${session.bugs.length} bugs`));
  console.log(chalk.gray(`  📄 HTML: ${htmlPath}`));
  console.log(chalk.gray(`  📋 JSON: ${jsonPath}`));

  // Auto-open report
  try {
    const { exec } = await import('node:child_process');
    const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
    exec(`${cmd} "${htmlPath}"`);
    console.log(chalk.green('  🌐 Report opened in browser!'));
  } catch {}

  return { session, htmlPath, jsonPath };
}

export async function runAutomatedQA({ continuous = false, localUrl, stagingUrl, prodUrl } = {}) {
  const run = async () => {
    const urls = {};
    if (localUrl)   urls.localhost  = localUrl;
    if (stagingUrl) urls.staging    = stagingUrl;
    if (prodUrl)    urls.production = prodUrl;
    const session = new QASession(urls);
    await runQAEngine(session);
    const { htmlPath, jsonPath } = await generateReports(session);
    await saveToHistory(session, htmlPath, jsonPath);
    console.log(chalk.gray(`  📄 Report: ${htmlPath}`));
    return session;
  };

  if (!continuous) return run();
  console.log(chalk.cyan('  ⚡ Continuous mode — every 60s. Ctrl+C to stop.\n'));
  let i = 0;
  while (true) {
    console.log(chalk.gray(`\n  ── Run #${++i} @ ${new Date().toLocaleTimeString()} ──`));
    await run();
    await sleep(60_000);
  }
}

export async function runManualQA() {
  const action = await p.select({
    message: 'Manual QA mode:',
    options: [
      { value: 'full',     label: '🌐 Full Scan (All phases)' },
      { value: 'security', label: '🛡️  Security only' },
      { value: 'seo',      label: '🔎 SEO only' },
      { value: 'a11y',     label: '♿ Accessibility only' },
      { value: 'perf',     label: '⚡ Performance only' },
    ],
  });
  if (p.isCancel(action)) { p.cancel('Cancelled.'); return; }

  const localUrl = await p.text({ message: 'URL to test:', placeholder: 'http://localhost:3000' });
  if (p.isCancel(localUrl)) { p.cancel('Cancelled.'); return; }

  const url  = String(localUrl).trim();
  const sess = new QASession({ localhost: url });

  if (action === 'full') {
    await runQAEngine(sess);
  } else {
    const dash = new TerminalDashboard(sess);
    dash.start();
    try {
      if (action === 'security') {
        const f = await runSecurityScan(url);
        sess.secFindings.push(...f);
        f.forEach(finding => sess.addResult({ id: shortId(), name: `Security: ${finding.check}`, type: 'security',
          status: finding.pass ? 'PASS' : 'FAIL', message: finding.detail, timestamp: timestamp() }));
      } else if (action === 'seo') {
        const r = await runSEOScan(url);
        sess.seoResults.push({ url, ...r });
        r.checks.forEach(c => sess.addResult({ id: shortId(), name: `SEO: ${c.name}`, type: 'seo',
          status: c.pass ? 'PASS' : 'FAIL', message: c.detail, timestamp: timestamp() }));
      } else if (action === 'a11y') {
        const r = await runA11yScan(url);
        sess.a11yResults.push({ url, ...r });
        r.violations.forEach(v => sess.addResult({ id: shortId(), name: `A11y: ${v.description}`, type: 'accessibility',
          status: 'FAIL', message: v.help, timestamp: timestamp() }));
      } else if (action === 'perf') {
        const m = await runPerfProfile(url);
        sess.perfMetrics.localhost = m;
        sess.addResult({ id: shortId(), name: `TTFB: ${m.ttfb}ms`, type: 'performance',
          status: m.ttfb <= 800 ? 'PASS' : 'FAIL', message: `${m.ttfb}ms`, timestamp: timestamp() });
      }
    } finally { dash.stop(); }
  }

  const { htmlPath } = await generateReports(sess);
  await saveToHistory(sess, htmlPath, '');
  p.outro(chalk.hex('#00F5FF').bold('✓ QA complete'));
  console.log(chalk.gray(`  📄 Report: ${htmlPath}`));
  try {
    const { exec } = await import('node:child_process');
    const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
    exec(`${cmd} "${htmlPath}"`);
  } catch {}
}

export async function autoRunPostGeneration() {
  console.log('');
  console.log(chalk.hex('#00F5FF').bold(`  ── 🔬 Post-Generation QA v${VERSION} ──`));
  const url = await p.text({ message: 'Server URL:', placeholder: 'http://localhost:3000', defaultValue: 'http://localhost:3000' });
  if (p.isCancel(url)) { p.cancel('Cancelled.'); return; }
  await runUrlQA({ localUrl: String(url).trim() });
}

export async function viewQAHistory() {
  let history = { runs: [] };
  try { history = await fs.readJson(HISTORY_FILE); } catch {}

  if (!history.runs?.length) { console.log(chalk.yellow('\n  No QA history found.\n')); return; }

  console.log('');
  console.log(chalk.hex('#00F5FF').bold('  QA History'));
  console.log(chalk.gray('  ──────────────────────────────────────────────────'));
  for (const run of history.runs.slice(0, 15)) {
    const rate = run.summary?.passRate ?? '–';
    const col  = Number(rate) >= 90 ? chalk.green : Number(rate) >= 70 ? chalk.yellow : chalk.red;
    const urls = Object.values(run.urls||{}).filter(Boolean).join(', ');
    console.log(`  ${chalk.gray(run.id.padEnd(16))} ${chalk.gray(new Date(run.startedAt).toLocaleString().padEnd(22))} ${col((rate+'%').padStart(7))} ${chalk.cyan((run.bugCount||0)+' bugs')} ${chalk.dim(urls.slice(0,40))}`);
  }
  console.log('');

  const chosen = await p.select({
    message: 'Open a report?',
    options: [
      ...history.runs.slice(0, 8).map(r => ({
        value: r.htmlPath || r.id,
        label: `${r.id} — ${new Date(r.startedAt).toLocaleString()} — ${r.bugCount} bugs`,
      })),
      { value: '__back', label: '↩ Back' },
    ],
  });
  if (p.isCancel(chosen) || chosen === '__back') return;

  const reportPath = chosen.endsWith('.html') ? chosen : path.join(REPORT_DIR, `${chosen.toLowerCase()}.html`);
  if (await fs.pathExists(reportPath)) {
    console.log(chalk.green(`  📄 Report: ${reportPath}`));
    try {
      const { exec } = await import('node:child_process');
      const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
      exec(`${cmd} "${reportPath}"`);
    } catch {}
  } else {
    console.log(chalk.yellow('  Report file not found.'));
  }
}
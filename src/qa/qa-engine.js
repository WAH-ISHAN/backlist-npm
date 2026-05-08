// ═══════════════════════════════════════════════════════════════════════════
//  Backlist Enterprise AI QA Platform — qa-engine.js  v12.0
//  Copyright (c) W.A.H.ISHAN — MIT License
//
//  REAL RUNTIME TESTING — NO FAKE DATA
//  Every result is collected from actual browser execution
// ═══════════════════════════════════════════════════════════════════════════

import * as p           from '@clack/prompts';
import chalk            from 'chalk';
import fs               from 'fs-extra';
import path             from 'node:path';
import os               from 'node:os';
import { performance }  from 'node:perf_hooks';
import { EventEmitter } from 'node:events';
import readline         from 'node:readline';

import { SmartCrawler }        from './browser/crawler.js';
import { BrowserInteractor }   from './browser/interactions.js';
import { ScreenshotCapture }   from './browser/screenshot.js';
import { RealAPIValidator }    from './analyzers/api.js';
import { SecurityScanner }     from './analyzers/security.js';
import { PerformanceProfiler } from './analyzers/performance.js';
import { AccessibilityChecker} from './analyzers/accessibility.js';
import { SEOScanner }          from './analyzers/seo.js';
import { HTMLReporter }        from './reporters/html.js';
import { TerminalDashboard }   from './reporters/terminal.js';
import { JSONReporter }        from './reporters/json.js';
import { AIClassifier }        from './utils/ai-classifier.js';

// ── Constants ─────────────────────────────────────────────────────────────
export const VERSION        = '12.0.0';
export const QA_DIR         = path.join(process.cwd(), '.backlist', 'qa');
export const REPORT_DIR     = path.join(QA_DIR, 'reports');
export const HISTORY_FILE   = path.join(QA_DIR, 'history.json');
export const SCREENSHOT_DIR = path.join(REPORT_DIR, 'screenshots');

// ── Utilities ─────────────────────────────────────────────────────────────
export function timestamp()        { return new Date().toISOString(); }
export function shortId()          { return Math.random().toString(36).slice(2, 9); }
export function sleep(ms)          { return new Promise(r => setTimeout(r, ms)); }
export function formatDuration(ms) {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}
export function formatBytes(b) {
  if (!b || b < 0)      return '0B';
  if (b < 1024)          return `${b}B`;
  if (b < 1024 * 1024)   return `${(b / 1024).toFixed(1)}KB`;
  return `${(b / 1024 / 1024).toFixed(1)}MB`;
}

// ── Ask yes/no in terminal without async-inside-Promise issue ─────────────
function askQuestion(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input : process.stdin,
      output: process.stdout,
    });
    // Auto-resolve after 10s if no input
    const timer = setTimeout(() => {
      rl.close();
      resolve(false);
    }, 10_000);

    rl.question(question, (answer) => {
      clearTimeout(timer);
      rl.close();
      resolve(answer.toLowerCase().trim() === 'y');
    });
  });
}

// ── QA Session ────────────────────────────────────────────────────────────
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

  constructor(urls) {
    this.id        = `QA-${shortId()}`;
    this.startedAt = timestamp();
    this.urls      = urls;
  }

  addResult(result) { this.results.push(result); }

  addBug(bug) {
    this.bugs.push({ ...bug, id: `BUG-${shortId()}`, createdAt: timestamp() });
  }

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

// ── Main QA Engine ────────────────────────────────────────────────────────
export class QAEngine extends EventEmitter {
  #session;
  #terminal;
  #crawler;
  #interactor;
  #screenshotter;
  #apiValidator;
  #security;
  #performance;
  #a11y;
  #seo;
  #aiClassifier;
  #aborted = false;

  constructor(session, options = {}) {
    super();
    this.#session       = session;
    this.#terminal      = new TerminalDashboard(session);
    this.#screenshotter = new ScreenshotCapture(SCREENSHOT_DIR);
    this.#aiClassifier  = new AIClassifier();
  }

  // ── FIX: init() — no await inside non-async callbacks ─────────────────
  async init() {
    // Dynamic import Playwright — optional dependency
    let playwright = null;
    try {
      playwright = await import('playwright');
    } catch {
      // Will use HTTP fallback throughout — playwright is optional
    }

    // Resolve browser launch options (handles all detection logic)
    const { getBrowserLaunchOptions, installPlaywrightBrowsers } = await import('./browser/installer.js');
    const launchOpts = await getBrowserLaunchOptions();

    if (!launchOpts.available) {
      console.log(chalk.yellow('\n  ⚠  Playwright browser not found.'));
      console.log(chalk.gray('  The QA engine will run in HTTP-only mode.'));
      console.log(chalk.gray('  Browser-based tests (JS errors, screenshots, real Web Vitals)'));
      console.log(chalk.gray('  will be skipped. All HTTP-based tests will still run.\n'));
      console.log(chalk.dim('  To enable full browser testing:'));
      console.log(chalk.white('    npx playwright install chromium\n'));

      // ── FIX: use the extracted askQuestion() helper — no await in Promise ──
      const shouldInstall = await askQuestion(
        chalk.cyan('  Install Playwright browser now? (y/N): ')
      );

      if (shouldInstall) {
        const result = await installPlaywrightBrowsers();
        if (!result.success) {
          console.log(chalk.yellow('  Auto-install failed. Continuing in HTTP-only mode.\n'));
        }
      }
    } else {
      const exeName = launchOpts.executablePath?.split(/[/\\]/).pop() ?? 'chromium';
      console.log(chalk.gray(`  ✓ Browser ready (${launchOpts.source}: ${exeName})`));
    }

    // Initialise all subsystems
    this.#crawler       = new SmartCrawler(playwright);
    this.#interactor    = new BrowserInteractor(playwright, this.#session);
    this.#apiValidator  = new RealAPIValidator(this.#session);
    this.#security      = new SecurityScanner(this.#session);
    this.#performance   = new PerformanceProfiler(this.#session);
    this.#a11y          = new AccessibilityChecker(playwright, this.#session);
    this.#seo           = new SEOScanner(this.#session);
    this.#screenshotter = new ScreenshotCapture(SCREENSHOT_DIR);
    this.#aiClassifier  = new AIClassifier();

    await this.#interactor.launch();
    await this.#screenshotter.init();
  }

  async run() {
    this.#terminal.start();
    this.emit('session:start', this.#session);

    try {
      this.#terminal.setPhase('🔍 Phase 1: Route Discovery & Crawling');
      await this.#phaseDiscovery();

      this.#terminal.setPhase('📡 Phase 2: Real API Validation');
      await this.#phaseAPIValidation();

      this.#terminal.setPhase('🖱️  Phase 3: Browser Interaction Testing');
      await this.#phaseBrowserInteractions();

      this.#terminal.setPhase('🛡️  Phase 4: Security Deep Scan');
      await this.#phaseSecurityScan();

      this.#terminal.setPhase('⚡ Phase 5: Performance Profiling');
      await this.#phasePerformance();

      this.#terminal.setPhase('♿ Phase 6: Accessibility Testing');
      await this.#phaseAccessibility();

      this.#terminal.setPhase('🔎 Phase 7: SEO Validation');
      await this.#phaseSEO();

      this.#terminal.setPhase('🤖 Phase 8: AI Bug Classification');
      await this.#phaseAIClassification();

    } catch (err) {
      this.emit('engine:error', err);
      throw err;
    } finally {
      this.#terminal.stop();
      await this.#interactor.close().catch(() => {});
    }

    return this.#session;
  }

  // Run a single named phase (used by manual QA)
  async runPhase(name) {
    this.#terminal.start();
    try {
      switch (name) {
        case 'full-url':
          await this.#phaseDiscovery();
          await this.#phaseAPIValidation();
          await this.#phaseBrowserInteractions();
          await this.#phaseSecurityScan();
          await this.#phasePerformance();
          await this.#phaseAccessibility();
          await this.#phaseSEO();
          await this.#phaseAIClassification();
          break;
        case 'security':    await this.#phaseSecurityScan();    break;
        case 'perf':        await this.#phasePerformance();     break;
        case 'a11y':        await this.#phaseAccessibility();   break;
        case 'seo':         await this.#phaseSEO();             break;
        case 'api':         await this.#phaseAPIValidation();   break;
        default:
          await this.run();
      }
    } finally {
      this.#terminal.stop();
      await this.#interactor.close().catch(() => {});
    }
    return this.#session;
  }

  abort() {
    this.#aborted = true;
    this.#terminal.stop();
    this.#interactor.close().catch(() => {});
  }

  // ── Phase 1: Discovery ─────────────────────────────────────────────────
  async #phaseDiscovery() {
    for (const [label, url] of Object.entries(this.#session.urls)) {
      if (!url) continue;
      this.#terminal.log(`Crawling ${label}: ${url}`);

      const routes = await this.#crawler.crawl(url, {
        maxPages: 60,
        maxDepth: 4,
        onRoute : (route) => {
          this.#session.routeMap.push(route);
          this.#terminal.log(`  Found: ${route.url} (${route.type})`);
        },
      });

      this.#addResult({
        name    : `[${label}] Route Discovery`,
        type    : 'discovery',
        category: 'crawl',
        status  : routes.length > 0 ? 'PASS' : 'FAIL',
        message : routes.length > 0
          ? `Discovered ${routes.length} routes`
          : 'No routes discovered — site may be unreachable',
        data    : { routeCount: routes.length },
        url, label,
      });
    }
  }

  // ── Phase 2: API Validation ────────────────────────────────────────────
  async #phaseAPIValidation() {
    const apiRoutes = this.#session.routeMap.filter(r =>
      r.type === 'api' || r.url?.includes('/api/')
    );

    this.#terminal.log(`Validating ${apiRoutes.length} API endpoints...`);

    for (const route of apiRoutes) {
      if (this.#aborted) break;
      this.#terminal.setCurrentTest(`API: ${route.url}`);

      const result = await this.#apiValidator.probe(route.url);
      this.#session.apiLog.push(result);

      this.#addResult({
        name    : `API: ${route.url}`,
        type    : 'api',
        category: 'api-validation',
        status  : result.pass ? 'PASS' : 'FAIL',
        message : result.message,
        data    : {
          statusCode  : result.statusCode,
          responseTime: result.responseTime,
          contentType : result.contentType,
          body        : result.body?.slice(0, 500),
          headers     : result.headers,
        },
        url     : route.url,
        duration: result.responseTime,
      });

      if (!result.pass) {
        this.#session.addBug({
          title      : `API Failure: ${route.url}`,
          severity   : result.statusCode >= 500 ? 'P0' : 'P1',
          type       : 'api',
          description: result.message,
          evidence   : result,
        });
      }
    }

    const discoveredAPIs = await this.#apiValidator.discoverFromNetworkLog(
      this.#session.networkLog
    );
    for (const api of discoveredAPIs) {
      if (!apiRoutes.find(r => r.url === api.url)) {
        this.#session.apiLog.push(api);
      }
    }
  }

  // ── Phase 3: Browser Interactions ─────────────────────────────────────
  async #phaseBrowserInteractions() {
    const pageRoutes = this.#session.routeMap.filter(r =>
      r.type === 'page' || r.type === 'unknown'
    );

    for (const route of pageRoutes.slice(0, 25)) {
      if (this.#aborted) break;
      this.#terminal.setCurrentTest(`Browser: ${route.url}`);

      const result = await this.#interactor.testPage(route.url, {
        onConsoleError: (err) => {
          this.#session.consoleErrors.push({ url: route.url, ...err });
        },
        onNetworkEvent: (event) => {
          this.#session.networkLog.push({ url: route.url, ...event });
        },
      });

      if (!result.pass || result.consoleErrors.length > 0) {
        const screenshot = await this.#screenshotter.capture(
          result.page,
          `fail-${shortId()}`
        );
        if (screenshot) {
          result.screenshotPath = screenshot;
          this.#session.screenshots.push({
            url   : route.url,
            path  : screenshot,
            reason: result.failReason,
          });
        }
      }

      this.#addResult({
        name    : `Page: ${route.url}`,
        type    : 'browser',
        category: 'interaction',
        status  : result.pass
          ? (result.consoleErrors.length > 0 ? 'FLAKY' : 'PASS')
          : 'FAIL',
        message : result.message,
        data    : {
          loadTime          : result.loadTime,
          consoleErrors     : result.consoleErrors,
          networkErrors     : result.networkErrors,
          interactedElements: result.interactedElements,
          screenshotPath    : result.screenshotPath,
          jsErrors          : result.jsErrors,
          resourcesFailed   : result.resourcesFailed,
          renderTime        : result.renderTime,
          domContentLoaded  : result.domContentLoaded,
        },
        url          : route.url,
        duration     : result.loadTime,
        screenshotPath: result.screenshotPath,
      });

      for (const err of (result.consoleErrors || [])) {
        this.#session.addBug({
          title      : `JS Error: ${err.text?.slice(0, 80)}`,
          severity   : err.type === 'error' ? 'P1' : 'P2',
          type       : 'javascript',
          description: err.text,
          url        : route.url,
          evidence   : err,
        });
      }

      for (const nErr of (result.networkErrors || [])) {
        this.#session.addBug({
          title      : `Network Failure: ${nErr.url}`,
          severity   : 'P2',
          type       : 'network',
          description: `${nErr.method} ${nErr.url} → ${nErr.failure}`,
          url        : route.url,
          evidence   : nErr,
        });
      }

      if (result.forms?.length > 0) {
        await this.#testForms(route.url, result.forms, result.page);
      }

      if (this.#isAuthPage(route.url)) {
        await this.#testAuthFlow(route.url, result.page);
      }
    }
  }

  // ── Phase 4: Security ─────────────────────────────────────────────────
  async #phaseSecurityScan() {
    for (const [label, url] of Object.entries(this.#session.urls)) {
      if (!url) continue;

      const findings = await this.#security.scan(url);
      this.#session.secFindings.push(...findings);

      for (const finding of findings) {
        this.#addResult({
          name    : `Security: ${finding.check}`,
          type    : 'security',
          category: finding.category,
          status  : finding.pass ? 'PASS' : 'FAIL',
          message : finding.detail,
          data    : finding.evidence,
          url, label,
          severity: finding.severity,
        });

        if (!finding.pass && (finding.severity === 'P0' || finding.severity === 'P1')) {
          this.#session.addBug({
            title         : `Security: ${finding.check}`,
            severity      : finding.severity,
            type          : 'security',
            description   : finding.detail,
            url,
            evidence      : finding.evidence,
            recommendation: finding.recommendation,
          });
        }
      }
    }
  }

  // ── Phase 5: Performance ──────────────────────────────────────────────
  async #phasePerformance() {
    for (const [label, url] of Object.entries(this.#session.urls)) {
      if (!url) continue;

      const metrics = await this.#performance.profile(url);
      this.#session.perfMetrics[label] = metrics;

      const vitals = [
        { name: 'LCP',  value: metrics.lcp,  threshold: 2500, unit: 'ms' },
        { name: 'FID',  value: metrics.fid,  threshold: 100,  unit: 'ms' },
        { name: 'CLS',  value: metrics.cls,  threshold: 0.1,  unit: ''   },
        { name: 'FCP',  value: metrics.fcp,  threshold: 1800, unit: 'ms' },
        { name: 'TTFB', value: metrics.ttfb, threshold: 800,  unit: 'ms' },
        { name: 'TBT',  value: metrics.tbt,  threshold: 200,  unit: 'ms' },
      ];

      for (const vital of vitals) {
        const na   = vital.value === null || vital.value === undefined;
        const pass = !na && vital.value <= vital.threshold;

        this.#addResult({
          name    : `[${label}] ${vital.name} — Core Web Vital`,
          type    : 'performance',
          category: 'web-vitals',
          status  : na ? 'SKIP' : (pass ? 'PASS' : 'FAIL'),
          message : na
            ? `${vital.name} not measurable (HTTP-only mode)`
            : `${vital.name}: ${vital.value}${vital.unit} (threshold: ≤${vital.threshold}${vital.unit})`,
          data    : { value: vital.value, threshold: vital.threshold },
          url, label,
          duration: vital.value,
        });

        if (!na && !pass) {
          this.#session.addBug({
            title         : `Poor ${vital.name}: ${vital.value}${vital.unit} (>${vital.threshold}${vital.unit})`,
            severity      : (vital.name === 'LCP' || vital.name === 'CLS') ? 'P1' : 'P2',
            type          : 'performance',
            description   : `${vital.name} exceeds threshold on ${label}`,
            url,
            evidence      : { value: vital.value, threshold: vital.threshold },
            recommendation: `Optimize ${vital.name} — see https://web.dev/vitals`,
          });
        }
      }

      for (const resource of (metrics.slowResources || [])) {
        this.#addResult({
          name    : `[${label}] Slow resource: ${resource.url?.split('/').pop()}`,
          type    : 'performance',
          category: 'resource',
          status  : 'FAIL',
          message : `${resource.url} took ${resource.duration}ms (${formatBytes(resource.size)})`,
          data    : resource,
          url, label,
          duration: resource.duration,
        });
      }
    }
  }

  // ── Phase 6: Accessibility ────────────────────────────────────────────
  async #phaseAccessibility() {
    const pageRoutes = this.#session.routeMap
      .filter(r => r.type === 'page' || r.type === 'unknown')
      .slice(0, 15);

    for (const route of pageRoutes) {
      if (this.#aborted) break;
      this.#terminal.setCurrentTest(`A11y: ${route.url}`);

      const result = await this.#a11y.check(route.url);
      this.#session.a11yResults.push({ url: route.url, ...result });

      for (const violation of (result.violations || [])) {
        this.#addResult({
          name    : `A11y [${violation.impact}]: ${violation.description}`,
          type    : 'accessibility',
          category: violation.category || 'wcag',
          status  : 'FAIL',
          message : `${violation.nodes} element(s) affected — ${violation.help}`,
          data    : {
            impact  : violation.impact,
            wcagTags: violation.tags,
            nodes   : violation.affectedNodes,
            helpUrl : violation.helpUrl,
          },
          url     : route.url,
          severity: violation.impact === 'critical' ? 'P0'
                  : violation.impact === 'serious'  ? 'P1'
                  : violation.impact === 'moderate' ? 'P2' : 'P3',
        });

        if (violation.impact === 'critical' || violation.impact === 'serious') {
          this.#session.addBug({
            title         : `A11y: ${violation.description}`,
            severity      : violation.impact === 'critical' ? 'P0' : 'P1',
            type          : 'accessibility',
            description   : `${violation.nodes} element(s): ${violation.help}`,
            url           : route.url,
            evidence      : violation.affectedNodes,
            recommendation: violation.helpUrl,
          });
        }
      }

      for (const pass of (result.passes || []).slice(0, 5)) {
        this.#addResult({
          name    : `A11y Pass: ${pass.description}`,
          type    : 'accessibility',
          category: 'wcag',
          status  : 'PASS',
          message : `${pass.nodes} element(s) verified`,
          data    : pass,
          url     : route.url,
        });
      }
    }
  }

  // ── Phase 7: SEO ──────────────────────────────────────────────────────
  async #phaseSEO() {
    const pageRoutes = this.#session.routeMap
      .filter(r => r.type === 'page' || r.type === 'unknown')
      .slice(0, 20);

    for (const route of pageRoutes) {
      if (this.#aborted) break;
      this.#terminal.setCurrentTest(`SEO: ${route.url}`);

      const result = await this.#seo.scan(route.url);
      this.#session.seoResults.push({ url: route.url, ...result });

      for (const check of (result.checks || [])) {
        this.#addResult({
          name    : `SEO: ${check.name} — ${new URL(route.url).pathname}`,
          type    : 'seo',
          category: check.category,
          status  : check.pass ? 'PASS' : 'FAIL',
          message : check.detail,
          data    : check.data,
          url     : route.url,
          severity: check.severity,
        });

        if (!check.pass && (check.severity === 'P0' || check.severity === 'P1')) {
          this.#session.addBug({
            title         : `SEO: ${check.name}`,
            severity      : check.severity,
            type          : 'seo',
            description   : check.detail,
            url           : route.url,
            recommendation: check.recommendation,
          });
        }
      }
    }
  }

  // ── Phase 8: AI Classification ────────────────────────────────────────
  async #phaseAIClassification() {
    this.#terminal.log(`AI classifying ${this.#session.bugs.length} bugs...`);

    for (const bug of this.#session.bugs) {
      const classification = await this.#aiClassifier.classify(bug, this.#session);
      bug.aiSeverity       = classification.severity;
      bug.aiCategory       = classification.category;
      bug.aiRecommendation = classification.recommendation;
      bug.aiConfidence     = classification.confidence;
    }

    this.#session.bugs.sort((a, b) => {
      const order = { P0: 0, P1: 1, P2: 2, P3: 3 };
      return (order[a.aiSeverity || a.severity] || 3)
           - (order[b.aiSeverity || b.severity] || 3);
    });
  }

  // ── Form Testing ──────────────────────────────────────────────────────
  async #testForms(url, forms, page) {
    for (const form of forms.slice(0, 3)) {
      this.#terminal.setCurrentTest(`Form: ${url} — ${form.action || 'unknown'}`);

      const result = await this.#interactor.testForm(page, form);

      this.#addResult({
        name    : `Form test: ${url} → ${form.action || 'inline'}`,
        type    : 'form',
        category: 'user-flow',
        status  : result.pass ? 'PASS' : 'FAIL',
        message : result.message,
        data    : {
          fields      : form.fields,
          action      : form.action,
          method      : form.method,
          validationOk: result.validationOk,
          submissionOk: result.submissionOk,
          errors      : result.errors,
        },
        url,
        duration: result.duration,
      });

      if (!result.pass) {
        this.#session.addBug({
          title      : `Form broken: ${form.action || url}`,
          severity   : 'P1',
          type       : 'form',
          description: result.message,
          url,
          evidence   : result.errors,
        });
      }
    }
  }

  // ── Auth Flow Testing ─────────────────────────────────────────────────
  async #testAuthFlow(url, page) {
    this.#terminal.setCurrentTest(`Auth flow: ${url}`);

    const result = await this.#interactor.testAuthFlow(page, url, {
      testCredentials: [
        { username: 'test@example.com', password: 'wrong-password-test', expectFail: true },
        { username: 'invalid@test.com', password: 'wrong123',            expectFail: true },
        { username: '',                 password: '',                    expectFail: true },
      ],
    });

    this.#addResult({
      name    : `Auth flow: ${url}`,
      type    : 'auth',
      category: 'authentication',
      status  : result.pass ? 'PASS' : 'FAIL',
      message : result.message,
      data    : result.details,
      url,
      duration: result.duration,
    });

    if (!result.pass) {
      this.#session.addBug({
        title      : `Auth flow issue: ${url}`,
        severity   : 'P0',
        type       : 'auth',
        description: result.message,
        url,
        evidence   : result.details,
      });
    }
  }

  #isAuthPage(url) {
    return /\/(login|signin|auth|register|signup)/i.test(url);
  }

  #addResult(result) {
    const r = {
      id       : shortId(),
      timestamp: timestamp(),
      duration : result.duration || 0,
      ...result,
    };
    this.#session.addResult(r);
    this.#terminal.addResult(r);
    this.emit('result', r);
    return r;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  Public API — exported functions
// ═══════════════════════════════════════════════════════════════════════════

export async function initQASystem() {
  await fs.ensureDir(QA_DIR);
  await fs.ensureDir(REPORT_DIR);
  await fs.ensureDir(SCREENSHOT_DIR);
  if (!await fs.pathExists(HISTORY_FILE)) {
    await fs.writeJson(HISTORY_FILE, { runs: [], version: VERSION }, { spaces: 2 });
  }
}

export async function saveSession(session) {
  const history = await loadHistory();
  const summary = session.getSummary();
  history.runs.unshift({
    id             : session.id,
    startedAt      : session.startedAt,
    urls           : session.urls,
    summary,
    version        : VERSION,
    bugCount       : session.bugs.length,
    screenshotCount: session.screenshots.length,
  });
  if (history.runs.length > 100) history.runs = history.runs.slice(0, 100);
  await fs.writeJson(HISTORY_FILE, history, { spaces: 2 });
}

export async function loadHistory() {
  try { return await fs.readJson(HISTORY_FILE); }
  catch { return { runs: [], version: VERSION }; }
}

// ── URL QA entry point ────────────────────────────────────────────────────
export async function runUrlQA({ localUrl, stagingUrl, prodUrl, options = {} } = {}) {
  const urls = {};
  if (localUrl)   urls.localhost  = localUrl;
  if (stagingUrl) urls.staging    = stagingUrl;
  if (prodUrl)    urls.production = prodUrl;

  if (Object.keys(urls).length === 0) {
    console.log(chalk.red('  No URLs provided.'));
    return null;
  }

  const session = new QASession(urls);
  const engine  = new QAEngine(session, options);

  await engine.init();
  await engine.run();
  await saveSession(session);

  const htmlPath = await new HTMLReporter(session).generate(REPORT_DIR);
  const jsonPath = await new JSONReporter(session).generate(REPORT_DIR);

  return { session, htmlPath, jsonPath };
}

// ── Automated QA entry point ──────────────────────────────────────────────
export async function runAutomatedQA({ continuous = false, localUrl, prodUrl, stagingUrl } = {}) {
  const runOnce = async () => {
    const urls = {};
    if (localUrl)   urls.localhost  = localUrl;
    if (stagingUrl) urls.staging    = stagingUrl;
    if (prodUrl)    urls.production = prodUrl;

    if (Object.keys(urls).length === 0) {
      console.log(chalk.yellow('  No URLs configured. Skipping URL-based tests.'));
    }

    const session = new QASession(urls);
    const engine  = new QAEngine(session);

    await engine.init();
    await engine.run();
    await saveSession(session);

    const htmlPath = await new HTMLReporter(session).generate(REPORT_DIR);
    const jsonPath = await new JSONReporter(session).generate(REPORT_DIR);

    const summary = session.getSummary();
    console.log(chalk.hex('#00F5FF').bold(
      `\n  ✓ Run ${session.id} — ${summary.total} tests · ${summary.failed} failed · ` +
      `${session.bugs.length} bugs · ${formatDuration(summary.duration)}`
    ));
    if (htmlPath) console.log(chalk.gray(`  📄 Report: ${htmlPath}`));
    return session;
  };

  if (!continuous) return runOnce();

  console.log(chalk.cyan('  ⚡ Continuous mode — re-runs every 60s. Ctrl+C to stop.\n'));
  let i = 0;
  while (true) {
    console.log(chalk.gray(`\n  ── Run #${++i} ── ${new Date().toLocaleTimeString()}`));
    await runOnce();
    await sleep(60_000);
  }
}

// ── Manual QA ─────────────────────────────────────────────────────────────
export async function runManualQA() {
  console.log('');

  const action = await p.select({
    message: 'Manual QA — what to run?',
    options: [
      { value: 'full-url', label: '🌐 Full URL-Based Real Scan', hint: 'Browser + API + Security + Perf + SEO + A11y' },
      { value: 'security', label: '🛡️  Security Only',           hint: 'Real HTTP security header + vuln scan'        },
      { value: 'perf',     label: '⚡ Performance Only',          hint: 'Real Core Web Vitals measurement'            },
      { value: 'a11y',     label: '♿ Accessibility Only',        hint: 'Real axe-core WCAG scan'                     },
      { value: 'seo',      label: '🔎 SEO Only',                  hint: 'Real meta, og, robots, sitemap scan'         },
      { value: 'api',      label: '📡 API Only',                  hint: 'Real endpoint probe + contract validation'   },
    ],
  });
  if (p.isCancel(action)) { p.cancel('Cancelled.'); return; }

  const localUrl = await p.text({
    message    : 'Localhost URL:',
    placeholder: 'http://localhost:3000',
  });
  if (p.isCancel(localUrl)) { p.cancel('Cancelled.'); return; }

  const prodUrl = await p.text({
    message    : 'Production URL (blank to skip):',
    placeholder: 'https://yoursite.com',
  });

  const urls = {
    localhost : String(localUrl).trim() || undefined,
    production: !p.isCancel(prodUrl) ? String(prodUrl).trim() || undefined : undefined,
  };

  const session = new QASession(urls);
  const engine  = new QAEngine(session);
  await engine.init();
  await engine.runPhase(action);

  await saveSession(session);
  const htmlPath = await new HTMLReporter(session).generate(REPORT_DIR);
  if (htmlPath) {
    p.outro(chalk.hex('#00F5FF').bold('✓ QA complete'));
    console.log(chalk.gray(`  📄 Report: ${htmlPath}`));
  }
}

// ── Post-generation validation ────────────────────────────────────────────
export async function autoRunPostGeneration(options = {}) {
  console.log('');
  console.log(chalk.hex('#00F5FF').bold(`  ── 🔬 Post-Generation Real QA v${VERSION} ──`));
  console.log(chalk.gray('  Note: Start your server first, then provide its URL'));
  console.log('');

  const url = await p.text({
    message     : 'Server URL to validate:',
    placeholder : 'http://localhost:3000',
    defaultValue: 'http://localhost:3000',
  });
  if (p.isCancel(url)) { p.cancel('Cancelled.'); return; }

  const result = await runUrlQA({ localUrl: String(url).trim() });
  if (result?.htmlPath) {
    console.log(chalk.gray(`  📄 Report: ${result.htmlPath}`));
  }
}

// ── View History ──────────────────────────────────────────────────────────
export async function viewQAHistory() {
  const history = await loadHistory();
  if (!history.runs?.length) {
    console.log(chalk.yellow('\n  No QA history found.\n'));
    return;
  }

  console.log('');
  console.log(chalk.hex('#00F5FF').bold('  QA History (real runs only)'));
  console.log(chalk.gray('  ──────────────────────────────────────────────────────'));

  for (const run of history.runs.slice(0, 15)) {
    const rate   = run.summary?.passRate ?? '–';
    const color  = Number(rate) >= 90 ? chalk.green
                 : Number(rate) >= 70 ? chalk.yellow : chalk.red;
    const bugs   = run.bugCount ?? 0;
    const shots  = run.screenshotCount ?? 0;
    const urlStr = Object.values(run.urls || {}).filter(Boolean).join(', ');

    console.log(
      `  ${chalk.gray(run.id.padEnd(14))} ` +
      `${chalk.gray(new Date(run.startedAt).toLocaleString().padEnd(24))} ` +
      `${color(String(rate + '%').padStart(6))} ` +
      `${chalk.gray(String(run.summary?.total || 0) + ' tests')} ` +
      `${chalk.cyan(bugs + ' bugs')} ` +
      `${chalk.gray(shots + ' shots')} ` +
      `${chalk.dim(urlStr.slice(0, 40))}`
    );
  }
  console.log('');

  const chosen = await p.select({
    message: 'Open a report?',
    options: [
      ...history.runs.slice(0, 8).map(r => ({
        value: r.id,
        label: `${r.id} — ${new Date(r.startedAt).toLocaleString()} — ${r.bugCount} bugs`,
      })),
      { value: '__back', label: '↩ Back' },
    ],
  });
  if (p.isCancel(chosen) || chosen === '__back') return;

  const reportPath = path.join(REPORT_DIR, `${chosen.toLowerCase()}.html`);
  if (await fs.pathExists(reportPath)) {
    console.log(chalk.green(`  📄 Report: ${reportPath}`));
    try {
      const { exec } = await import('node:child_process');
      const cmd = process.platform === 'darwin' ? 'open'
                : process.platform === 'win32'  ? 'start'
                : 'xdg-open';
      exec(`${cmd} "${reportPath}"`);
    } catch {}
  } else {
    console.log(chalk.yellow('  Report file not found — may have been deleted.'));
  }
}
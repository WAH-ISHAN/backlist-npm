// Performance profiler with HTTP fallback
import { getBrowserLaunchOptions } from '../browser/installer.js';
import { formatBytes }             from '../qa-engine.js';

export class PerformanceProfiler {
  #session;

  constructor(session) { this.#session = session; }

  async profile(url) {
    const launchOpts = await getBrowserLaunchOptions();

    if (!launchOpts.available) {
      return this.#httpFallback(url);
    }

    let playwright;
    try { playwright = await import('playwright'); }
    catch { return this.#httpFallback(url); }

    const { executablePath, headless, args } = launchOpts;
    let browser;

    try {
      browser = await playwright.chromium.launch({ executablePath, headless, args });
    } catch {
      return this.#httpFallback(url);
    }

    const context       = await browser.newContext({ ignoreHTTPSErrors: true });
    const page          = await context.newPage();
    const slowResources = [];
    const resourceTimings = [];

    page.on('response', async res => {
      try {
        const timing   = res.timing();
        if (!timing || timing.responseEnd <= 0) return;
        const duration = Math.round(timing.responseEnd - timing.requestStart);
        const entry    = { url: res.url(), type: res.request().resourceType(), status: res.status(), duration, size: 0 };
        try { const body = await res.body(); entry.size = body?.length || 0; } catch {}
        resourceTimings.push(entry);
        if (duration > 2000) slowResources.push(entry);
      } catch {}
    });

    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });

      const metrics = await page.evaluate(() => new Promise(resolve => {
        const result = { lcp: null, fcp: null, cls: null, fid: null, ttfb: null, tbt: null, memoryUsed: null, domNodes: document.querySelectorAll('*').length };

        try {
          new PerformanceObserver(list => {
            for (const e of list.getEntries()) {
              if (e.entryType === 'paint' && e.name === 'first-contentful-paint') result.fcp = Math.round(e.startTime);
              if (e.entryType === 'largest-contentful-paint') result.lcp = Math.round(e.startTime);
            }
          }).observe({ entryTypes: ['paint','largest-contentful-paint'] });
        } catch {}

        let cls = 0;
        try {
          new PerformanceObserver(list => {
            for (const e of list.getEntries()) if (!e.hadRecentInput) cls += e.value;
          }).observe({ entryTypes: ['layout-shift'] });
        } catch {}

        const nav = performance.getEntriesByType('navigation')[0];
        if (nav) result.ttfb = Math.round(nav.responseStart);
        if (performance.memory) result.memoryUsed = performance.memory.usedJSHeapSize;

        setTimeout(() => { result.cls = parseFloat(cls.toFixed(4)); resolve(result); }, 5000);
      }));

      return { ...metrics, slowResources, resourceTimings: resourceTimings.slice(0, 50), url, mode: 'browser' };

    } catch (err) {
      return { ...this.#emptyMetrics(), error: err.message, url, mode: 'browser-error' };
    } finally {
      await page.close().catch(() => {});
      await context.close().catch(() => {});
      await browser.close().catch(() => {});
    }
  }

  // HTTP-only fallback: measures real TTFB + response time
  async #httpFallback(url) {
    const t0 = Date.now();
    try {
      const controller = new AbortController();
      const timer      = setTimeout(() => controller.abort(), 15_000);
      const res        = await fetch(url, { signal: controller.signal, redirect: 'follow' });
      clearTimeout(timer);
      const ttfb       = Date.now() - t0;
      const body       = await res.text().catch(() => '');
      const totalTime  = Date.now() - t0;
      const bodySize   = new TextEncoder().encode(body).length;

      return {
        lcp          : null,  // requires browser
        fcp          : null,
        cls          : null,
        fid          : null,
        tbt          : null,
        ttfb,                 // real TTFB from HTTP
        totalTime,            // real total response time
        bodySize,
        statusCode   : res.status,
        slowResources: totalTime > 3000 ? [{ url, duration: totalTime, size: bodySize, type: 'document' }] : [],
        resourceTimings: [],
        url,
        mode         : 'http-fallback',
        note         : 'LCP/FCP/CLS require Playwright browser — run: npx playwright install chromium',
      };
    } catch (err) {
      return { ...this.#emptyMetrics(), ttfb: null, error: err.message, url, mode: 'http-fallback' };
    }
  }

  #emptyMetrics() {
    return { lcp: null, fcp: null, cls: null, fid: null, ttfb: null, tbt: null, slowResources: [], resourceTimings: [] };
  }
}
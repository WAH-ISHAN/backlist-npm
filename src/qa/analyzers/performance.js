// Real performance profiler — Playwright + Performance API
export class PerformanceProfiler {
  #session;

  constructor(session) { this.#session = session; }

  async profile(url) {
    let playwright;
    try { playwright = await import('playwright'); }
    catch { return this.#empty(); }

    const browser = await playwright.chromium.launch({
      headless: true,
      args    : ['--no-sandbox'],
    });

    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
    });
    const page    = await context.newPage();

    const slowResources = [];
    const resourceTimings = [];

    page.on('response', async res => {
      const timing = res.timing();
      if (timing && timing.responseEnd > 0) {
        const duration = timing.responseEnd - timing.requestStart;
        const entry = {
          url     : res.url(),
          type    : res.request().resourceType(),
          status  : res.status(),
          duration: Math.round(duration),
          size    : 0,
        };
        try {
          const body  = await res.body().catch(() => null);
          entry.size  = body?.length || 0;
        } catch {}
        resourceTimings.push(entry);
        if (duration > 2000) slowResources.push(entry);
      }
    });

    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });

      // Real Web Vitals via Performance API
      const metrics = await page.evaluate(() => {
        return new Promise(resolve => {
          const result = {
            lcp : null, fcp : null, cls : null,
            fid : null, ttfb: null, tti : null, tbt: null,
            memoryUsed: null, domNodes: document.querySelectorAll('*').length,
          };

          // FCP + LCP
          const po = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
              if (entry.entryType === 'paint') {
                if (entry.name === 'first-contentful-paint') result.fcp = Math.round(entry.startTime);
              }
              if (entry.entryType === 'largest-contentful-paint') {
                result.lcp = Math.round(entry.startTime);
              }
            }
          });
          try { po.observe({ entryTypes: ['paint','largest-contentful-paint'] }); } catch {}

          // CLS
          let clsValue = 0;
          const clsPo  = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
              if (!entry.hadRecentInput) clsValue += entry.value;
            }
          });
          try { clsPo.observe({ entryTypes: ['layout-shift'] }); } catch {}

          // TTFB
          const nav = performance.getEntriesByType('navigation')[0];
          if (nav) result.ttfb = Math.round(nav.responseStart);

          // Memory
          if (performance.memory) {
            result.memoryUsed = performance.memory.usedJSHeapSize;
          }

          setTimeout(() => {
            result.cls = parseFloat(clsValue.toFixed(4));
            po.disconnect();
            clsPo.disconnect();
            resolve(result);
          }, 5000);
        });
      });

      // CPU timing via long task detection
      const longTasks = await page.evaluate(() => {
        const tasks = [];
        const po    = new PerformanceObserver(list => {
          tasks.push(...list.getEntries().map(e => ({
            duration : Math.round(e.duration),
            startTime: Math.round(e.startTime),
          })));
        });
        try { po.observe({ entryTypes: ['longtask'] }); } catch {}
        return new Promise(r => setTimeout(() => { po.disconnect(); r(tasks); }, 3000));
      }).catch(() => []);

      const tbt = longTasks.reduce((sum, t) => sum + Math.max(t.duration - 50, 0), 0);

      return {
        ...metrics,
        tbt          : Math.round(tbt),
        slowResources,
        resourceTimings: resourceTimings.slice(0, 50),
        longTasks,
        url,
      };

    } catch (err) {
      return { ...this.#empty(), error: err.message, url };
    } finally {
      await page.close().catch(() => {});
      await context.close().catch(() => {});
      await browser.close().catch(() => {});
    }
  }

  #empty() {
    return {
      lcp: null, fcp: null, cls: null, fid: null,
      ttfb: null, tti: null, tbt: null,
      slowResources: [], resourceTimings: [], longTasks: [],
    };
  }
}
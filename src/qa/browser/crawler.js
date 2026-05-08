// Real smart crawler — discovers all routes via Playwright
import { URL } from 'node:url';
import { shortId } from '../qa-engine.js';

export class SmartCrawler {
  #playwright;
  #visited = new Set();
  #queue   = [];
  #routes  = [];

  constructor(playwright) {
    this.#playwright = playwright;
  }

  async crawl(baseUrl, { maxPages = 60, maxDepth = 4, onRoute } = {}) {
    this.#visited.clear();
    this.#queue = [{ url: baseUrl, depth: 0 }];
    this.#routes = [];

    const browser = await this.#playwright.chromium.launch({ headless: true });
    const context = await browser.newContext({
      userAgent: 'Backlist-QA-Crawler/12.0',
      ignoreHTTPSErrors: true,
    });

    try {
      while (this.#queue.length > 0 && this.#routes.length < maxPages) {
        const { url, depth } = this.#queue.shift();
        const normalized = this.#normalizeUrl(url);

        if (!normalized || this.#visited.has(normalized)) continue;
        if (!this.#isSameOrigin(normalized, baseUrl))      continue;
        if (depth > maxDepth)                              continue;

        this.#visited.add(normalized);

        const route = await this.#probePage(context, normalized, depth, baseUrl);
        if (!route) continue;

        this.#routes.push(route);
        if (onRoute) onRoute(route);

        // Enqueue discovered links
        for (const link of route.links || []) {
          const linkUrl = this.#normalizeUrl(link);
          if (linkUrl && !this.#visited.has(linkUrl)) {
            this.#queue.push({ url: linkUrl, depth: depth + 1 });
          }
        }
      }
    } finally {
      await context.close();
      await browser.close();
    }

    // Also discover APIs from network intercepts
    const apiRoutes = await this.#discoverAPIs(baseUrl);
    for (const api of apiRoutes) {
      if (!this.#routes.find(r => r.url === api.url)) {
        this.#routes.push(api);
        if (onRoute) onRoute(api);
      }
    }

    return this.#routes;
  }

  async #probePage(context, url, depth, baseUrl) {
    const page = await context.newPage();
    const networkRequests = [];
    const links = new Set();

    page.on('request', req => {
      if (req.url().includes('/api/') || req.resourceType() === 'fetch') {
        networkRequests.push({
          url   : req.url(),
          method: req.method(),
          type  : 'api',
        });
      }
    });

    try {
      const response = await page.goto(url, {
        waitUntil: 'networkidle',
        timeout  : 15_000,
      });

      const status      = response?.status() || 0;
      const contentType = response?.headers()['content-type'] || '';

      // Skip non-HTML
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        const type = this.#detectResourceType(url, contentType);
        return { id: shortId(), url, type, status, depth, links: [], forms: [], apis: [] };
      }

      // Extract all links
      const hrefs = await page.$$eval('a[href]', els =>
        els.map(el => el.href).filter(Boolean)
      ).catch(() => []);
      hrefs.forEach(h => links.add(h));

      // Extract forms
      const forms = await page.$$eval('form', els => els.map(f => ({
        action: f.action,
        method: f.method || 'GET',
        fields : Array.from(f.elements).map(el => ({
          name    : el.name,
          type    : el.type,
          required: el.required,
        })).filter(f => f.name),
      }))).catch(() => []);

      // Detect page type
      const type = this.#detectPageType(url, status);

      // Add API routes discovered via network
      for (const req of networkRequests) {
        if (this.#isSameOrigin(req.url, baseUrl)) {
          links.add(req.url);
        }
      }

      return {
        id   : shortId(),
        url,
        type,
        status,
        depth,
        links: [...links],
        forms,
        apis : networkRequests,
        contentType,
      };

    } catch (err) {
      return {
        id   : shortId(),
        url,
        type : 'error',
        status: 0,
        depth,
        links: [],
        forms: [],
        error: err.message,
      };
    } finally {
      await page.close().catch(() => {});
    }
  }

  async #discoverAPIs(baseUrl) {
    const browser = await this.#playwright.chromium.launch({ headless: true });
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page    = await context.newPage();
    const apis    = new Set();

    page.on('request', req => {
      const url = req.url();
      if (
        (url.includes('/api/') || url.includes('/graphql') || url.includes('/rest/')) &&
        this.#isSameOrigin(url, baseUrl)
      ) {
        apis.add(JSON.stringify({ url, method: req.method() }));
      }
    });

    try {
      await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 20_000 });
      // Interact briefly to trigger more API calls
      await page.waitForTimeout(2000);
    } catch {}

    await page.close();
    await context.close();
    await browser.close();

    return [...apis].map(s => {
      const parsed = JSON.parse(s);
      return { id: shortId(), url: parsed.url, method: parsed.method, type: 'api' };
    });
  }

  #normalizeUrl(url) {
    try {
      const u = new URL(url);
      u.hash  = '';
      return u.toString().replace(/\/$/, '') || '/';
    } catch { return null; }
  }

  #isSameOrigin(url, base) {
    try {
      return new URL(url).origin === new URL(base).origin;
    } catch { return false; }
  }

  #detectPageType(url, status) {
    if (status === 0)   return 'error';
    if (status >= 400)  return 'error-page';
    const u = url.toLowerCase();
    if (u.includes('/api/'))       return 'api';
    if (u.includes('/graphql'))    return 'api';
    if (u.endsWith('.json'))       return 'api';
    if (u.endsWith('.xml'))        return 'resource';
    if (u.endsWith('.txt'))        return 'resource';
    if (/\/(login|signin|auth)/i.test(u))    return 'auth';
    if (/\/(register|signup)/i.test(u))      return 'auth';
    if (/\/(admin)/i.test(u))                return 'admin';
    if (/\/(dashboard)/i.test(u))            return 'dashboard';
    return 'page';
  }

  #detectResourceType(url, ct) {
    if (ct.includes('json'))       return 'api';
    if (ct.includes('javascript')) return 'script';
    if (ct.includes('css'))        return 'style';
    if (ct.includes('image'))      return 'image';
    if (url.endsWith('.xml'))      return 'resource';
    return 'unknown';
  }
}
// Smart crawler with HTTP fallback when browser unavailable
import chalk                    from 'chalk';
import { URL }                  from 'node:url';
import { shortId }              from '../qa-engine.js';
import { getBrowserLaunchOptions } from './installer.js';

const FETCH_TIMEOUT = 12_000;

// ── HTTP-only crawler (no browser needed) ─────────────────────────────────
export class HTTPCrawler {
  #visited = new Set();
  #baseUrl;

  async crawl(baseUrl, { maxPages = 40, onRoute } = {}) {
    this.#baseUrl = baseUrl;
    this.#visited.clear();
    const queue  = [{ url: baseUrl, depth: 0 }];
    const routes = [];

    while (queue.length > 0 && routes.length < maxPages) {
      const { url, depth } = queue.shift();
      const norm = this.#norm(url);
      if (!norm || this.#visited.has(norm))      continue;
      if (!this.#sameOrigin(norm, baseUrl))       continue;
      if (depth > 3)                              continue;

      this.#visited.add(norm);

      const route = await this.#probeURL(norm, depth);
      routes.push(route);
      if (onRoute) onRoute(route);

      for (const link of (route.links || [])) {
        const ln = this.#norm(link);
        if (ln && !this.#visited.has(ln) && this.#sameOrigin(ln, baseUrl)) {
          queue.push({ url: ln, depth: depth + 1 });
        }
      }
    }

    // Probe common API paths
    const apiPaths = [
      '/api/health', '/api/status', '/api/v1/health',
      '/api/v1/users', '/api/v1/products', '/health',
      '/api/docs', '/sitemap.xml', '/robots.txt',
    ];

    for (const p of apiPaths) {
      try {
        const url  = new URL(p, baseUrl).toString();
        const norm = this.#norm(url);
        if (this.#visited.has(norm)) continue;
        this.#visited.add(norm);
        const route = await this.#probeURL(url, 0);
        if (route.status > 0 && route.status < 500) {
          routes.push(route);
          if (onRoute) onRoute(route);
        }
      } catch {}
    }

    return routes;
  }

  async #probeURL(url, depth) {
    const t0 = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);

      const res = await fetch(url, {
        signal  : controller.signal,
        headers : { 'User-Agent': 'Backlist-QA/11.0', Accept: 'text/html,application/json,*/*' },
        redirect: 'follow',
      });
      clearTimeout(timer);

      const ct       = res.headers.get('content-type') || '';
      const duration = Date.now() - t0;
      const headers  = {};
      res.headers.forEach((v, k) => { headers[k] = v; });

      let text  = '';
      let links = [];
      let forms = [];

      if (ct.includes('text/html')) {
        try { text = await res.text(); } catch {}
        links = this.#extractLinks(text, url);
        forms = this.#extractForms(text);
      }

      const type = this.#detectType(url, ct, res.status);

      return {
        id: shortId(), url, type, status: res.status,
        duration, depth, links, forms, headers,
        contentType: ct,
        error: null,
      };
    } catch (err) {
      return {
        id: shortId(), url, type: 'error', status: 0,
        duration: Date.now() - t0, depth,
        links: [], forms: [], error: err.message,
      };
    }
  }

  #extractLinks(html, base) {
    const links = [];
    const re    = /href=["']([^"'#?][^"']*?)["']/gi;
    let   m;
    while ((m = re.exec(html)) !== null) {
      try { links.push(new URL(m[1], base).toString()); } catch {}
    }
    return [...new Set(links)].slice(0, 30);
  }

  #extractForms(html) {
    const forms = [];
    const re    = /<form([^>]*)>([\s\S]*?)<\/form>/gi;
    let   m;
    while ((m = re.exec(html)) !== null) {
      const attrs  = m[1];
      const body   = m[2];
      const action = (attrs.match(/action=["']([^"']+)["']/) || [])[1] || '';
      const method = (attrs.match(/method=["']([^"']+)["']/) || [])[1] || 'GET';
      const fields = [];
      const inpRe  = /<input([^>]*)>/gi;
      let   inp;
      while ((inp = inpRe.exec(body)) !== null) {
        const name     = (inp[1].match(/name=["']([^"']+)["']/)     || [])[1];
        const type     = (inp[1].match(/type=["']([^"']+)["']/)     || [])[1] || 'text';
        const required = /required/i.test(inp[1]);
        if (name) fields.push({ name, type, required });
      }
      forms.push({ action, method, fields });
    }
    return forms;
  }

  #norm(url) {
    try { const u = new URL(url); u.hash = ''; return u.toString(); }
    catch { return null; }
  }

  #sameOrigin(url, base) {
    try { return new URL(url).origin === new URL(base).origin; }
    catch { return false; }
  }

  #detectType(url, ct, status) {
    if (status >= 400)                                return 'error-page';
    if (ct.includes('json') || url.includes('/api/')) return 'api';
    if (url.endsWith('.xml') || url.endsWith('.txt')) return 'resource';
    if (/\/(login|signin|auth)/i.test(url))           return 'auth';
    if (/\/(admin)/i.test(url))                       return 'admin';
    if (/\/(dashboard)/i.test(url))                   return 'dashboard';
    return 'page';
  }
}

// ── Browser-powered crawler (Playwright) ──────────────────────────────────
export class SmartCrawler {
  #visited    = new Set();
  #launchOpts = null;

  constructor(_playwright) {}

  async crawl(baseUrl, { maxPages = 60, maxDepth = 4, onRoute } = {}) {
    if (!this.#launchOpts) {
      this.#launchOpts = await getBrowserLaunchOptions();
    }

    // If browser unavailable — delegate to HTTP crawler
    if (!this.#launchOpts.available) {
      const http = new HTTPCrawler();
      return http.crawl(baseUrl, { maxPages, onRoute });
    }

    this.#visited.clear();

    let playwright;
    try { playwright = await import('playwright'); }
    catch {
      const http = new HTTPCrawler();
      return http.crawl(baseUrl, { maxPages, onRoute });
    }

    const { executablePath, headless, args } = this.#launchOpts;

    let browser;
    try {
      browser = await playwright.chromium.launch({ executablePath, headless, args });
    } catch (err) {
      console.log(chalk.yellow(`  ⚠  Browser launch failed: ${err.message}`));
      console.log(chalk.gray('  Falling back to HTTP-only crawler...'));
      const http = new HTTPCrawler();
      return http.crawl(baseUrl, { maxPages, onRoute });
    }

    const context = await browser.newContext({
      userAgent        : 'Backlist-QA-Crawler/11.0',
      ignoreHTTPSErrors: true,
    });

    const routes = [];
    const queue  = [{ url: baseUrl, depth: 0 }];

    try {
      while (queue.length > 0 && routes.length < maxPages) {
        const { url, depth } = queue.shift();
        const norm = this.#norm(url);
        if (!norm || this.#visited.has(norm))   continue;
        if (!this.#sameOrigin(norm, baseUrl))    continue;
        if (depth > maxDepth)                    continue;
        this.#visited.add(norm);

        const route = await this.#probePage(context, norm, depth, baseUrl);
        if (!route) continue;

        routes.push(route);
        if (onRoute) onRoute(route);

        for (const link of (route.links || [])) {
          const ln = this.#norm(link);
          if (ln && !this.#visited.has(ln)) {
            queue.push({ url: ln, depth: depth + 1 });
          }
        }
      }
    } finally {
      await context.close().catch(() => {});
      await browser.close().catch(() => {});
    }

    return routes;
  }

  async #probePage(context, url, depth, baseUrl) {
    const page            = await context.newPage();
    const networkRequests = [];
    const links           = new Set();

    page.on('request', req => {
      const u = req.url();
      if ((u.includes('/api/') || req.resourceType() === 'fetch') && this.#sameOrigin(u, baseUrl)) {
        networkRequests.push({ url: u, method: req.method(), type: 'api' });
      }
    });

    try {
      const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 15_000 });
      const status   = response?.status() || 0;
      const ct       = response?.headers()['content-type'] || '';

      if (!ct.includes('text/html') && !ct.includes('application/xhtml')) {
        return {
          id: shortId(), url,
          type  : this.#detectType(url, ct, status),
          status, depth, links: [], forms: [],
        };
      }

      const hrefs = await page.$$eval('a[href]', els => els.map(e => e.href).filter(Boolean))
        .catch(() => []);
      hrefs.forEach(h => links.add(h));

      const forms = await page.$$eval('form', els => els.map(f => ({
        action: f.action,
        method: f.method || 'GET',
        fields: Array.from(f.elements).map(el => ({
          name   : el.name,
          type   : el.type,
          required: el.required,
        })).filter(f => f.name),
      }))).catch(() => []);

      networkRequests.forEach(r => {
        if (this.#sameOrigin(r.url, baseUrl)) links.add(r.url);
      });

      return {
        id: shortId(), url,
        type       : this.#detectType(url, ct, status),
        status, depth,
        links      : [...links],
        forms,
        contentType: ct,
      };
    } catch (err) {
      return {
        id: shortId(), url, type: 'error', status: 0,
        depth, links: [], forms: [], error: err.message,
      };
    } finally {
      await page.close().catch(() => {});
    }
  }

  #norm(url) {
    try { const u = new URL(url); u.hash = ''; return u.toString(); }
    catch { return null; }
  }

  #sameOrigin(url, base) {
    try { return new URL(url).origin === new URL(base).origin; }
    catch { return false; }
  }

  #detectType(url, ct, status) {
    if (status >= 400)                                return 'error-page';
    if (ct.includes('json') || url.includes('/api/')) return 'api';
    if (url.endsWith('.xml') || url.endsWith('.txt')) return 'resource';
    if (/\/(login|signin|auth)/i.test(url))           return 'auth';
    if (/\/(admin)/i.test(url))                       return 'admin';
    if (/\/(dashboard)/i.test(url))                   return 'dashboard';
    return 'page';
  }
}

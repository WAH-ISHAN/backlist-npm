// Accessibility checker with HTTP fallback
import { getBrowserLaunchOptions } from '../browser/installer.js';

export class AccessibilityChecker {
  #playwright;
  #session;

  constructor(playwright, session) {
    this.#playwright = playwright;
    this.#session    = session;
  }

  async check(url) {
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

    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page    = await context.newPage();

    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 20_000 });

      await page.addScriptTag({
        url: 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.9.1/axe.min.js',
      });

      const axeResults = await page.evaluate(async () => {
        return await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa','best-practice'] },
        });
      });

      const violations = axeResults.violations.map(v => ({
        id         : v.id,
        description: v.description,
        help       : v.help,
        helpUrl    : v.helpUrl,
        impact     : v.impact,
        tags       : v.tags,
        category   : v.tags.find(t => t.startsWith('wcag')) || 'best-practice',
        nodes      : v.nodes.length,
        affectedNodes: v.nodes.slice(0, 3).map(n => ({ html: n.html, target: n.target, message: n.failureSummary })),
      }));

      const passes = axeResults.passes.map(p => ({
        id: p.id, description: p.description, nodes: p.nodes.length,
      }));

      return {
        pass      : violations.length === 0,
        violations, passes,
        incomplete: axeResults.incomplete.map(i => ({ id: i.id, description: i.description, nodes: i.nodes.length })),
        score     : passes.length > 0 ? Math.round((passes.length / (passes.length + violations.length)) * 100) : 0,
        url, mode : 'browser-axe',
      };

    } catch (err) {
      return { pass: false, violations: [], passes: [], incomplete: [], error: err.message, url, mode: 'browser-error' };
    } finally {
      await page.close().catch(() => {});
      await context.close().catch(() => {});
      await browser.close().catch(() => {});
    }
  }

  // HTTP fallback — parses raw HTML for common a11y issues
  async #httpFallback(url) {
    try {
      const controller = new AbortController();
      const timer      = setTimeout(() => controller.abort(), 12_000);
      const res        = await fetch(url, { signal: controller.signal, redirect: 'follow' });
      clearTimeout(timer);

      if (!res.ok) {
        return { pass: false, violations: [], passes: [], url, mode: 'http-fallback', error: `HTTP ${res.status}` };
      }

      const html       = await res.text();
      const violations = [];
      const passes     = [];

      // Real HTML analysis checks
      const checks = [
        {
          id        : 'html-lang',
          desc      : 'HTML element must have a lang attribute',
          help      : 'Ensures every HTML document has a lang attribute',
          impact    : 'serious',
          test      : () => !/<html[^>]+lang=["'][^"']+["']/i.test(html),
          passMsg   : 'HTML lang attribute present',
        },
        {
          id        : 'img-alt',
          desc      : 'Images must have alternate text',
          help      : 'Ensures <img> elements have alternate text or a role of none/presentation',
          impact    : 'critical',
          test      : () => /<img(?![^>]*\balt=)[^>]*>/i.test(html),
          passMsg   : 'All images have alt attributes',
        },
        {
          id        : 'document-title',
          desc      : 'Documents must have <title>',
          help      : 'Ensures every HTML document has a non-empty title element',
          impact    : 'serious',
          test      : () => !/<title[^>]*>[^<]+<\/title>/i.test(html),
          passMsg   : 'Document has a title',
        },
        {
          id        : 'viewport',
          desc      : 'Zoom and scaling must not be disabled',
          help      : 'Ensures the viewport meta does not disable text scaling',
          impact    : 'critical',
          test      : () => /user-scalable=no|maximum-scale=1/i.test(html),
          passMsg   : 'Viewport allows scaling',
        },
        {
          id        : 'region',
          desc      : 'Page should have a main landmark',
          help      : 'Ensures the page has a <main> element',
          impact    : 'moderate',
          test      : () => !/<main[^>]*>/i.test(html),
          passMsg   : 'Main landmark found',
        },
        {
          id        : 'heading-order',
          desc      : 'Heading levels should not be skipped',
          help      : 'Ensures the order of headings is semantically correct',
          impact    : 'moderate',
          test      : () => !/<h1[^>]*>/i.test(html),
          passMsg   : 'H1 heading present',
        },
        {
          id        : 'label',
          desc      : 'Form elements must have labels',
          help      : 'Ensures every form element has a label',
          impact    : 'critical',
          test      : () => /<input(?![^>]*(?:aria-label|aria-labelledby|id=))[^>]*type=(?!"hidden")[^>]*>/i.test(html),
          passMsg   : 'Form inputs appear to have labels',
        },
        {
          id        : 'link-name',
          desc      : 'Links must have discernible text',
          help      : 'Ensures links have discernible text',
          impact    : 'serious',
          test      : () => /<a[^>]*>\s*<\/a>/i.test(html),
          passMsg   : 'Links appear to have text content',
        },
      ];

      for (const check of checks) {
        if (check.test()) {
          violations.push({
            id         : check.id,
            description: check.desc,
            help       : check.help,
            impact     : check.impact,
            tags       : ['wcag2a'],
            category   : 'wcag2a',
            nodes      : 1,
            affectedNodes: [],
            helpUrl    : `https://dequeuniversity.com/rules/axe/4.9/${check.id}`,
          });
        } else {
          passes.push({ id: check.id, description: check.passMsg, nodes: 1 });
        }
      }

      const score = passes.length > 0
        ? Math.round((passes.length / (passes.length + violations.length)) * 100)
        : 0;

      return {
        pass: violations.length === 0,
        violations, passes, incomplete: [],
        score, url, mode: 'http-html-analysis',
        note: 'Full axe-core WCAG scan requires Playwright browser — run: npx playwright install chromium',
      };

    } catch (err) {
      return { pass: false, violations: [], passes: [], url, mode: 'http-fallback', error: err.message };
    }
  }
}
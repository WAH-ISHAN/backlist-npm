// Real accessibility checker using axe-core via Playwright
export class AccessibilityChecker {
  #playwright;
  #session;

  constructor(playwright, session) {
    this.#playwright = playwright;
    this.#session    = session;
  }

  async check(url) {
    const browser = await this.#playwright.chromium.launch({ headless: true });
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page    = await context.newPage();

    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 20_000 });

      // Inject axe-core from CDN for real WCAG testing
      await page.addScriptTag({
        url: 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.9.1/axe.min.js',
      });

      // Run real axe analysis
      const axeResults = await page.evaluate(async () => {
        return await window.axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'],
          },
        });
      });

      const violations = axeResults.violations.map(v => ({
        id          : v.id,
        description : v.description,
        help        : v.help,
        helpUrl     : v.helpUrl,
        impact      : v.impact,
        tags        : v.tags,
        category    : v.tags.find(t => t.startsWith('wcag')) || 'best-practice',
        nodes       : v.nodes.length,
        affectedNodes: v.nodes.slice(0, 3).map(n => ({
          html   : n.html,
          target : n.target,
          message: n.failureSummary,
        })),
      }));

      const passes = axeResults.passes.map(p => ({
        id         : p.id,
        description: p.description,
        nodes      : p.nodes.length,
      }));

      const incomplete = axeResults.incomplete.map(i => ({
        id         : i.id,
        description: i.description,
        nodes      : i.nodes.length,
      }));

      return {
        pass       : violations.length === 0,
        violations,
        passes,
        incomplete,
        score      : passes.length > 0
          ? Math.round((passes.length / (passes.length + violations.length)) * 100)
          : 0,
        url,
      };

    } catch (err) {
      return { pass: false, violations: [], passes: [], incomplete: [], error: err.message, url };
    } finally {
      await page.close().catch(() => {});
      await context.close().catch(() => {});
      await browser.close().catch(() => {});
    }
  }
}
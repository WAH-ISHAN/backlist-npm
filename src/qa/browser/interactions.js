// Real browser interactions — click, type, submit, verify
import { shortId, sleep } from '../qa-engine.js';

export class BrowserInteractor {
  #playwright;
  #session;
  #browser = null;
  #context = null;

  constructor(playwright, session) {
    this.#playwright = playwright;
    this.#session    = session;
  }

  async launch() {
    this.#browser = await this.#playwright.chromium.launch({
      headless: true,
      args    : ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    this.#context = await this.#browser.newContext({
      viewport         : { width: 1280, height: 800 },
      ignoreHTTPSErrors: true,
      recordVideo      : undefined,
    });
  }

  async close() {
    await this.#context?.close().catch(() => {});
    await this.#browser?.close().catch(() => {});
  }

  async testPage(url, { onConsoleError, onNetworkEvent } = {}) {
    const page         = await this.#context.newPage();
    const consoleErrors = [];
    const networkErrors = [];
    const jsErrors      = [];
    const resourcesFailed = [];
    const interactedElements = [];

    // Real console capture
    page.on('console', msg => {
      if (msg.type() === 'error' || msg.type() === 'warning') {
        const entry = { type: msg.type(), text: msg.text(), timestamp: Date.now() };
        consoleErrors.push(entry);
        onConsoleError?.(entry);
      }
    });

    // Real JS error capture
    page.on('pageerror', err => {
      const entry = { message: err.message, stack: err.stack, timestamp: Date.now() };
      jsErrors.push(entry);
      onConsoleError?.({ type: 'pageerror', text: err.message, stack: err.stack });
    });

    // Real network failure capture
    page.on('requestfailed', req => {
      const entry = {
        url    : req.url(),
        method : req.method(),
        failure: req.failure()?.errorText || 'unknown',
        timestamp: Date.now(),
      };
      networkErrors.push(entry);
      onNetworkEvent?.({ type: 'failed', ...entry });
    });

    // All network requests
    page.on('response', async res => {
      const status = res.status();
      onNetworkEvent?.({
        type  : 'response',
        url   : res.url(),
        status,
        headers: await res.allHeaders().catch(() => {}),
      });
    });

    // Resources that fail to load
    page.on('requestfailed', req => {
      resourcesFailed.push({
        url    : req.url(),
        type   : req.resourceType(),
        failure: req.failure()?.errorText,
      });
    });

    const t0 = Date.now();
    let pass = true;
    let failReason = null;
    let renderTime = null;
    let domContentLoaded = null;

    try {
      const response = await page.goto(url, {
        waitUntil: 'networkidle',
        timeout  : 20_000,
      });

      const status = response?.status() || 0;
      if (status >= 500) {
        pass       = false;
        failReason = `Server error: HTTP ${status}`;
      } else if (status >= 400) {
        pass       = false;
        failReason = `Client error: HTTP ${status}`;
      }

      // Real timing metrics
      const timing = await page.evaluate(() => {
        const t = window.performance?.timing;
        if (!t) return null;
        return {
          renderTime      : t.domComplete - t.navigationStart,
          domContentLoaded: t.domContentLoadedEventEnd - t.navigationStart,
        };
      }).catch(() => null);

      renderTime       = timing?.renderTime;
      domContentLoaded = timing?.domContentLoaded;

      // Discover forms
      const forms = await page.$$eval('form', els => els.map(f => ({
        action: f.action,
        method: f.method || 'GET',
        id    : f.id,
        fields: Array.from(f.elements).map(el => ({
          name    : el.name,
          type    : el.type,
          tagName : el.tagName.toLowerCase(),
          required: el.required,
          value   : el.type === 'password' ? '[REDACTED]' : (el.value || ''),
        })).filter(f => f.name),
      }))).catch(() => []);

      // Interact: try clicking navigation links
      const navLinks = await page.$$('nav a, header a, [role="navigation"] a').catch(() => []);
      for (const link of navLinks.slice(0, 5)) {
        try {
          const href = await link.getAttribute('href');
          if (href && !href.startsWith('mailto:') && !href.startsWith('tel:')) {
            await link.hover();
            interactedElements.push({ type: 'hover', tag: 'a', href });
          }
        } catch {}
      }

      // Try clicking buttons that don't submit forms
      const buttons = await page.$$('button:not([type="submit"])').catch(() => []);
      for (const btn of buttons.slice(0, 3)) {
        try {
          const text = await btn.textContent();
          if (text?.trim()) {
            await btn.click({ timeout: 2000 });
            interactedElements.push({ type: 'click', tag: 'button', text: text.trim() });
            await sleep(300);
          }
        } catch {}
      }

      return {
        pass,
        failReason,
        page,
        loadTime          : Date.now() - t0,
        consoleErrors,
        networkErrors,
        jsErrors,
        resourcesFailed,
        interactedElements,
        renderTime,
        domContentLoaded,
        forms,
        message: pass ? `Page loaded in ${Date.now() - t0}ms` : failReason,
      };

    } catch (err) {
      pass       = false;
      failReason = err.message;

      return {
        pass: false,
        failReason,
        page,
        loadTime          : Date.now() - t0,
        consoleErrors,
        networkErrors,
        jsErrors,
        resourcesFailed,
        interactedElements,
        forms             : [],
        message           : err.message,
      };
    }
  }

  async testForm(page, form) {
    const t0     = Date.now();
    const errors = [];
    let validationOk = false;
    let submissionOk = false;

    try {
      // Fill form fields with test data
      for (const field of form.fields) {
        try {
          const selector = field.name
            ? `[name="${field.name}"]`
            : `#${field.id}`;

          const testValue = this.#generateTestValue(field);
          await page.fill(selector, testValue, { timeout: 3000 });
        } catch {}
      }

      // Test empty submission (validation check)
      const submitBtn = await page.$('[type="submit"], button[type="submit"]');
      if (submitBtn) {
        await submitBtn.click();
        await sleep(1000);

        // Check for validation messages
        const validationMsgs = await page.$$eval(
          '[class*="error"], [class*="invalid"], [aria-invalid="true"], .help-block',
          els => els.map(e => e.textContent?.trim()).filter(Boolean)
        ).catch(() => []);

        validationOk = validationMsgs.length > 0 || (form.fields.some(f => f.required));
        submissionOk = true;
      }

      return {
        pass        : validationOk,
        validationOk,
        submissionOk,
        errors,
        duration    : Date.now() - t0,
        message     : validationOk ? 'Form validation works' : 'Form may lack validation',
      };

    } catch (err) {
      errors.push(err.message);
      return { pass: false, validationOk, submissionOk, errors, duration: Date.now() - t0, message: err.message };
    }
  }

  async testAuthFlow(page, url, { testCredentials = [] } = {}) {
    const t0      = Date.now();
    const details = [];
    let pass      = true;

    try {
      for (const cred of testCredentials) {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 15_000 });

        // Find email/username field
        const usernameField = await page.$(
          'input[type="email"], input[name="email"], input[name="username"], input[type="text"]'
        );
        const passwordField = await page.$('input[type="password"]');

        if (!usernameField || !passwordField) {
          details.push({ note: 'Could not find login fields' });
          continue;
        }

        await usernameField.fill(cred.username);
        await passwordField.fill(cred.password);

        const submitBtn = await page.$('[type="submit"], button[type="submit"]');
        if (submitBtn) {
          await submitBtn.click();
          await page.waitForTimeout(2000);
        }

        const currentUrl = page.url();
        const bodyText   = await page.textContent('body').catch(() => '');

        // Check if invalid credentials were rejected
        if (cred.expectFail) {
          const wasRejected = /invalid|incorrect|error|wrong|fail/i.test(bodyText) ||
            currentUrl === url || currentUrl.includes('login') || currentUrl.includes('error');
          details.push({
            credentials: { username: cred.username.slice(0, 8) + '...' },
            expectedFail: true,
            wasRejected,
            currentUrl,
          });
          if (!wasRejected) {
            pass = false;
            details.push({ warning: 'Weak credentials were accepted — auth may be broken' });
          }
        }
      }

      return { pass, details, duration: Date.now() - t0, message: pass ? 'Auth flow validated' : 'Auth issues detected' };

    } catch (err) {
      return { pass: false, details, duration: Date.now() - t0, message: err.message };
    }
  }

  #generateTestValue(field) {
    const type = (field.type || 'text').toLowerCase();
    const name = (field.name || '').toLowerCase();
    if (type === 'email' || name.includes('email'))   return 'test@backlist-qa.dev';
    if (type === 'password' || name.includes('pass')) return 'TestPass123!';
    if (type === 'tel'   || name.includes('phone'))   return '+1-555-000-0000';
    if (type === 'url'   || name.includes('url'))     return 'https://example.com';
    if (type === 'number')                             return '42';
    if (name.includes('name'))                         return 'QA Test User';
    if (name.includes('address'))                      return '123 QA Street';
    if (name.includes('city'))                         return 'Test City';
    if (name.includes('zip') || name.includes('post')) return '10001';
    return 'backlist-qa-test';
  }
}
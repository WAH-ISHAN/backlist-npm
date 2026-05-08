// Real API validator — every result from actual HTTP calls
import { shortId, formatBytes } from '../qa-engine.js';

const HTTP_TIMEOUT = 12_000;

export class RealAPIValidator {
  #session;

  constructor(session) { this.#session = session; }

  async probe(url, method = 'GET', options = {}) {
    const t0 = Date.now();

    try {
      const controller = new AbortController();
      const timer      = setTimeout(() => controller.abort(), HTTP_TIMEOUT);

      const response = await fetch(url, {
        method,
        signal : controller.signal,
        headers: {
          'User-Agent': 'Backlist-QA/12.0',
          'Accept'    : 'application/json, text/html, */*',
          ...options.headers,
        },
        redirect: 'follow',
      });
      clearTimeout(timer);

      const responseTime  = Date.now() - t0;
      const contentType   = response.headers.get('content-type') || '';
      const headers       = {};
      response.headers.forEach((v, k) => { headers[k] = v; });

      let body = '';
      let bodySize = 0;
      try {
        body     = await response.text();
        bodySize = new TextEncoder().encode(body).length;
      } catch {}

      let parsedBody = null;
      if (contentType.includes('json')) {
        try { parsedBody = JSON.parse(body); } catch {}
      }

      const statusCode = response.status;
      const pass       = statusCode >= 200 && statusCode < 400;

      return {
        url,
        method,
        statusCode,
        pass,
        message    : pass
          ? `${method} ${url} → ${statusCode} (${responseTime}ms)`
          : `${method} ${url} → ${statusCode} FAIL`,
        responseTime,
        contentType,
        headers,
        body       : body.slice(0, 2000),
        parsedBody,
        bodySize,
        bodySizeStr: formatBytes(bodySize),
      };

    } catch (err) {
      const duration = Date.now() - t0;
      return {
        url,
        method,
        statusCode : 0,
        pass       : false,
        message    : `Connection failed: ${err.message}`,
        responseTime: duration,
        contentType: '',
        headers    : {},
        body       : '',
        error      : err.message,
      };
    }
  }

  async discoverFromNetworkLog(networkLog) {
    const seen = new Set();
    const apis = [];

    for (const entry of networkLog) {
      if (!entry.url || seen.has(entry.url)) continue;
      if (!entry.url.includes('/api/') && !entry.url.includes('/graphql')) continue;
      seen.add(entry.url);
      apis.push({
        id    : shortId(),
        url   : entry.url,
        method: entry.method || 'GET',
        type  : 'api',
        source: 'network-log',
      });
    }

    return apis;
  }

  // Validate API contract: response structure, required fields
  async validateContract(url, expectedSchema = {}) {
    const result = await this.probe(url);
    if (!result.pass || !result.parsedBody) return result;

    const violations = [];
    for (const [key, type] of Object.entries(expectedSchema)) {
      const val = result.parsedBody[key];
      if (val === undefined) {
        violations.push(`Missing field: ${key}`);
      } else if (type && typeof val !== type) {
        violations.push(`Field ${key}: expected ${type}, got ${typeof val}`);
      }
    }

    return {
      ...result,
      contractPass    : violations.length === 0,
      contractViolations: violations,
    };
  }
}
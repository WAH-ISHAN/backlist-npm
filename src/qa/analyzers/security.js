// Real security scanner — every result from actual HTTP responses
const SECURITY_CHECKS = [
  {
    id    : 'csp',
    name  : 'Content-Security-Policy',
    header: 'content-security-policy',
    sev   : 'P1',
    category: 'headers',
    validate: (v) => !!v,
    recommendation: 'Add CSP header to prevent XSS attacks',
  },
  {
    id    : 'hsts',
    name  : 'HSTS',
    header: 'strict-transport-security',
    sev   : 'P1',
    category: 'headers',
    validate: (v) => !!v,
    recommendation: 'Add HSTS to enforce HTTPS',
  },
  {
    id    : 'xframe',
    name  : 'X-Frame-Options',
    header: 'x-frame-options',
    sev   : 'P1',
    category: 'headers',
    validate: (v) => v && ['DENY','SAMEORIGIN'].includes(v.toUpperCase()),
    recommendation: 'Set X-Frame-Options: DENY or SAMEORIGIN',
  },
  {
    id    : 'xcto',
    name  : 'X-Content-Type-Options',
    header: 'x-content-type-options',
    sev   : 'P2',
    category: 'headers',
    validate: (v) => v === 'nosniff',
    recommendation: 'Set X-Content-Type-Options: nosniff',
  },
  {
    id    : 'rp',
    name  : 'Referrer-Policy',
    header: 'referrer-policy',
    sev   : 'P2',
    category: 'headers',
    validate: (v) => !!v,
    recommendation: 'Add Referrer-Policy header',
  },
  {
    id    : 'pp',
    name  : 'Permissions-Policy',
    header: 'permissions-policy',
    sev   : 'P3',
    category: 'headers',
    validate: (v) => !!v,
    recommendation: 'Add Permissions-Policy header',
  },
  {
    id    : 'server',
    name  : 'Server version not exposed',
    header: 'server',
    sev   : 'P2',
    category: 'information-disclosure',
    validate: (v) => !v || (!v.includes('/') && !(/\d+\.\d+/.test(v))),
    recommendation: 'Remove or genericize the Server header',
  },
  {
    id    : 'xpb',
    name  : 'X-Powered-By not exposed',
    header: 'x-powered-by',
    sev   : 'P2',
    category: 'information-disclosure',
    validate: (v) => !v,
    recommendation: 'Remove X-Powered-By header (app.disable("x-powered-by"))',
  },
];

const CORS_CHECKS = [
  {
    id    : 'cors-wildcard-creds',
    name  : 'CORS wildcard + credentials',
    sev   : 'P0',
    category: 'cors',
    check : (h) => !(h['access-control-allow-origin'] === '*' && h['access-control-allow-credentials'] === 'true'),
    recommendation: 'Never combine CORS wildcard with allow-credentials',
  },
];

const HTTPS_TIMEOUT = 10_000;

export class SecurityScanner {
  #session;

  constructor(session) { this.#session = session; }

  async scan(url) {
    const findings = [];

    // Real HTTP request to get actual headers
    let headers = {};
    let statusCode = 0;
    try {
      const controller = new AbortController();
      const timer      = setTimeout(() => controller.abort(), HTTPS_TIMEOUT);
      const res        = await fetch(url, {
        method : 'GET',
        signal : controller.signal,
        headers: { 'User-Agent': 'Backlist-SecurityScanner/12.0' },
        redirect: 'follow',
      });
      clearTimeout(timer);
      statusCode = res.status;
      res.headers.forEach((v, k) => { headers[k] = v; });
    } catch (err) {
      findings.push({
        check  : 'Server reachability',
        detail : `Cannot reach ${url}: ${err.message}`,
        pass   : false,
        severity: 'P0',
        category: 'connectivity',
        evidence: { error: err.message },
        recommendation: 'Ensure server is running and accessible',
      });
      return findings;
    }

    // Check all security headers against real response
    for (const check of SECURITY_CHECKS) {
      const value   = headers[check.header] || '';
      const pass    = check.validate(value);
      findings.push({
        check   : check.name,
        detail  : pass
          ? `${check.header}: ${value || '(present)'}`
          : `Missing or invalid ${check.header} — ${check.recommendation}`,
        pass,
        severity: pass ? 'INFO' : check.sev,
        category: check.category,
        evidence: { header: check.header, value: value || null, allHeaders: headers },
        recommendation: check.recommendation,
      });
    }

    // CORS checks on real headers
    for (const check of CORS_CHECKS) {
      const pass = check.check(headers);
      findings.push({
        check   : check.name,
        detail  : pass ? 'CORS configuration looks safe' : `CORS misconfiguration: ${check.recommendation}`,
        pass,
        severity: pass ? 'INFO' : check.sev,
        category: check.category,
        evidence: {
          'access-control-allow-origin'     : headers['access-control-allow-origin'],
          'access-control-allow-credentials': headers['access-control-allow-credentials'],
        },
        recommendation: check.recommendation,
      });
    }

    // HTTPS check
    const isHTTPS = url.startsWith('https://');
    findings.push({
      check   : 'HTTPS enforced',
      detail  : isHTTPS ? 'Site uses HTTPS' : 'Site is using HTTP — not encrypted',
      pass    : isHTTPS,
      severity: isHTTPS ? 'INFO' : 'P1',
      category: 'encryption',
      evidence: { url, protocol: new URL(url).protocol },
      recommendation: 'Enforce HTTPS with valid SSL certificate',
    });

    // Probe sensitive files
    const sensitiveProbes = [
      { path: '/.env',          name: '.env exposed' },
      { path: '/.git/config',   name: 'Git config exposed' },
      { path: '/wp-config.php', name: 'WP config exposed' },
      { path: '/phpinfo.php',   name: 'phpinfo exposed' },
      { path: '/server-status', name: 'Apache server-status' },
      { path: '/actuator',      name: 'Spring actuator exposed' },
      { path: '/graphql',       name: 'GraphQL introspection' },
    ];

    const base = new URL(url).origin;
    for (const probe of sensitiveProbes) {
      try {
        const controller = new AbortController();
        const timer      = setTimeout(() => controller.abort(), 5000);
        const r          = await fetch(`${base}${probe.path}`, { signal: controller.signal, redirect: 'manual' });
        clearTimeout(timer);
        const exposed    = r.status === 200;
        findings.push({
          check   : probe.name,
          detail  : exposed
            ? `EXPOSED at ${base}${probe.path} — critical security risk`
            : `Not exposed: ${probe.path}`,
          pass    : !exposed,
          severity: exposed ? 'P0' : 'INFO',
          category: 'information-disclosure',
          evidence: { url: `${base}${probe.path}`, status: r.status },
          recommendation: exposed ? `Immediately restrict access to ${probe.path}` : null,
        });
      } catch {}
    }

    return findings;
  }
}
// AI-assisted bug classification — pattern matching + heuristics
// (Works without external API — pure local intelligence)

const SEVERITY_PATTERNS = {
  P0: [
    /security|auth.*bypass|sql.inject|xss|rce|remote.code|exposed.*secret|password.*leak/i,
    /crash|fatal|500.*error|server.*down|database.*connect.*fail/i,
    /payment|transaction|data.*loss|corrupt/i,
  ],
  P1: [
    /login.*fail|auth.*error|jwt|token.*invalid/i,
    /api.*timeout|endpoint.*down|cors.*error/i,
    /form.*broken|submit.*fail|validation.*miss/i,
    /lcp|largest.*contentful|performance.*poor/i,
    /wcag|accessibility.*critical|a11y.*serious/i,
  ],
  P2: [
    /console.*error|js.*error|runtime.*error/i,
    /network.*fail|fetch.*error|404/i,
    /missing.*meta|seo.*issue|canonical/i,
    /slow.*resource|image.*size|bundle.*large/i,
  ],
  P3: [
    /warning|minor|style|layout|cosmetic/i,
    /todo|typo|label|placeholder/i,
    /p3|low.*priority/i,
  ],
};

const CATEGORY_PATTERNS = {
  'security'     : /security|csp|hsts|cors|xss|injection|auth|token|csrf/i,
  'performance'  : /lcp|fcp|cls|fid|ttfb|tbt|slow|timeout|load.*time|render/i,
  'accessibility': /wcag|a11y|aria|alt.*text|contrast|keyboard|screen.*reader/i,
  'seo'          : /title|meta|description|canonical|sitemap|robots|og:|h1/i,
  'api'          : /api|endpoint|status.*code|response|json|rest|graphql/i,
  'javascript'   : /js.*error|console.*error|uncaught|undefined|null.*reference/i,
  'network'      : /network|fetch|xhr|request.*fail|connection/i,
  'form'         : /form|input|submit|validation|field|required/i,
  'auth'         : /login|auth|token|session|password|credential|logout/i,
  'ui'           : /layout|render|visual|style|component|button|link/i,
};

const RECOMMENDATIONS = {
  'security'     : 'Review security configuration and conduct a penetration test',
  'performance'  : 'Run Lighthouse audit and optimize assets/server response times',
  'accessibility': 'Fix WCAG 2.1 AA violations — use aXe DevTools for details',
  'seo'          : 'Fix meta tags and submit updated sitemap to Search Console',
  'api'          : 'Check API contract, add proper error handling and status codes',
  'javascript'   : 'Debug JavaScript errors in browser DevTools — add error boundaries',
  'network'      : 'Check CDN, server logs, and network configuration',
  'form'         : 'Add client-side and server-side validation to all forms',
  'auth'         : 'Audit authentication flow — check JWT expiry and refresh logic',
  'ui'           : 'Test across browsers and screen sizes — check CSS specificity',
};

export class AIClassifier {
  async classify(bug, session) {
    const text = `${bug.title} ${bug.description || ''}`.toLowerCase();

    // Determine severity from patterns
    let severity   = bug.severity || 'P3';
    let confidence = 0.7;

    for (const [sev, patterns] of Object.entries(SEVERITY_PATTERNS)) {
      if (patterns.some(p => p.test(text))) {
        severity   = sev;
        confidence = 0.85;
        break;
      }
    }

    // Determine category
    let category = bug.type || 'general';
    for (const [cat, pattern] of Object.entries(CATEGORY_PATTERNS)) {
      if (pattern.test(text)) {
        category = cat;
        break;
      }
    }

    // Context from session
    const relatedBugs = session.bugs.filter(b =>
      b.id !== bug.id && b.type === bug.type
    ).length;

    if (relatedBugs > 3) {
      // Systemic issue — upgrade severity
      const order = ['P3','P2','P1','P0'];
      const idx   = order.indexOf(severity);
      if (idx > 0) { severity = order[idx - 1]; confidence = 0.9; }
    }

    const recommendation = RECOMMENDATIONS[category]
      || 'Investigate and fix based on error details';

    return { severity, category, recommendation, confidence };
  }
}
// Real SEO scanner — fetches and parses actual HTML
export class SEOScanner {
  #session;

  constructor(session) { this.#session = session; }

  async scan(url) {
    let html = '';
    let statusCode = 0;
    let headers    = {};
    let responseTime = 0;

    const t0 = Date.now();
    try {
      const controller = new AbortController();
      const timer      = setTimeout(() => controller.abort(), 12_000);
      const res        = await fetch(url, {
        headers : { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
        signal  : controller.signal,
        redirect: 'follow',
      });
      clearTimeout(timer);
      statusCode   = res.status;
      responseTime = Date.now() - t0;
      res.headers.forEach((v, k) => { headers[k] = v; });
      html = await res.text();
    } catch (err) {
      return {
        pass  : false,
        checks: [{ name: 'Page reachable', pass: false, detail: err.message, severity: 'P0' }],
        url,
      };
    }

    const checks = [];

    // Real HTML parsing checks
    const has  = (pattern) => pattern.test(html);
    const get  = (pattern) => (html.match(pattern) || [])[1]?.trim() || null;

    // Title
    const title = get(/<title[^>]*>([^<]+)<\/title>/i);
    checks.push({
      name    : 'Title tag',
      pass    : !!title,
      detail  : title ? `"${title.slice(0, 60)}"` : 'Missing <title> tag',
      category: 'meta',
      severity: 'P1',
      data    : { title, length: title?.length },
      recommendation: 'Add a unique, descriptive title (50-60 chars)',
    });

    if (title) {
      checks.push({
        name    : 'Title length optimal',
        pass    : title.length >= 30 && title.length <= 60,
        detail  : `Title is ${title.length} chars (optimal: 30-60)`,
        category: 'meta',
        severity: 'P2',
        data    : { length: title.length },
        recommendation: 'Keep title between 30-60 characters',
      });
    }

    // Meta description
    const desc = get(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
               || get(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    checks.push({
      name    : 'Meta description',
      pass    : !!desc,
      detail  : desc ? `"${desc.slice(0, 80)}..."` : 'Missing meta description',
      category: 'meta',
      severity: 'P1',
      data    : { description: desc, length: desc?.length },
      recommendation: 'Add meta description (120-160 chars)',
    });

    if (desc) {
      checks.push({
        name    : 'Meta description length',
        pass    : desc.length >= 120 && desc.length <= 160,
        detail  : `Description is ${desc.length} chars (optimal: 120-160)`,
        category: 'meta',
        severity: 'P2',
        data    : { length: desc.length },
        recommendation: 'Keep description between 120-160 characters',
      });
    }

    // H1
    const h1Count = (html.match(/<h1[^>]*>/gi) || []).length;
    checks.push({
      name    : 'H1 tag',
      pass    : h1Count === 1,
      detail  : h1Count === 0 ? 'No H1 found' : h1Count > 1 ? `${h1Count} H1 tags (should be 1)` : 'Exactly 1 H1',
      category: 'structure',
      severity: 'P1',
      data    : { count: h1Count },
      recommendation: 'Use exactly one H1 per page',
    });

    // Viewport
    const hasViewport = has(/<meta[^>]+name=["']viewport["']/i);
    checks.push({
      name    : 'Viewport meta',
      pass    : hasViewport,
      detail  : hasViewport ? 'Viewport meta found' : 'Missing viewport meta — mobile SEO broken',
      category: 'mobile',
      severity: 'P1',
      recommendation: 'Add <meta name="viewport" content="width=device-width,initial-scale=1">',
    });

    // Lang
    const lang = get(/<html[^>]+lang=["']([^"']+)["']/i);
    checks.push({
      name    : 'HTML lang attribute',
      pass    : !!lang,
      detail  : lang ? `lang="${lang}"` : 'Missing lang attribute on <html>',
      category: 'accessibility-seo',
      severity: 'P1',
      data    : { lang },
      recommendation: 'Add lang attribute to <html> element',
    });

    // Canonical
    const canonical = get(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
    checks.push({
      name    : 'Canonical link',
      pass    : !!canonical,
      detail  : canonical ? `Canonical: ${canonical}` : 'Missing canonical link',
      category: 'technical-seo',
      severity: 'P2',
      data    : { canonical },
      recommendation: 'Add <link rel="canonical"> to prevent duplicate content',
    });

    // OG tags
    const ogTitle = has(/<meta[^>]+property=["']og:title["']/i);
    const ogDesc  = has(/<meta[^>]+property=["']og:description["']/i);
    const ogImage = has(/<meta[^>]+property=["']og:image["']/i);
    const ogUrl   = has(/<meta[^>]+property=["']og:url["']/i);
    checks.push({
      name    : 'Open Graph tags',
      pass    : ogTitle && ogDesc && ogImage,
      detail  : `og:title=${ogTitle} og:description=${ogDesc} og:image=${ogImage} og:url=${ogUrl}`,
      category: 'social',
      severity: 'P2',
      data    : { ogTitle, ogDesc, ogImage, ogUrl },
      recommendation: 'Add og:title, og:description, og:image for social sharing',
    });

    // Twitter card
    const twitterCard = has(/<meta[^>]+name=["']twitter:card["']/i);
    checks.push({
      name    : 'Twitter Card',
      pass    : twitterCard,
      detail  : twitterCard ? 'Twitter card found' : 'No Twitter card meta',
      category: 'social',
      severity: 'P3',
      recommendation: 'Add twitter:card meta for Twitter sharing',
    });

    // Images with alt
    const imgTotal   = (html.match(/<img[^>]*>/gi) || []).length;
    const imgNoAlt   = (html.match(/<img(?![^>]*\balt=)[^>]*>/gi) || []).length;
    checks.push({
      name    : 'Images have alt text',
      pass    : imgNoAlt === 0,
      detail  : imgNoAlt === 0
        ? `All ${imgTotal} images have alt text`
        : `${imgNoAlt}/${imgTotal} images missing alt text`,
      category: 'accessibility-seo',
      severity: 'P2',
      data    : { total: imgTotal, missing: imgNoAlt },
      recommendation: 'Add descriptive alt text to all images',
    });

    // Structured data
    const hasStructuredData = has(/application\/ld\+json/i);
    checks.push({
      name    : 'Structured data (JSON-LD)',
      pass    : hasStructuredData,
      detail  : hasStructuredData ? 'JSON-LD structured data found' : 'No structured data',
      category: 'structured-data',
      severity: 'P3',
      recommendation: 'Add JSON-LD structured data for rich search results',
    });

    // robots.txt
    try {
      const base      = new URL(url).origin;
      const robotsRes = await fetch(`${base}/robots.txt`, { signal: AbortSignal.timeout(5000) });
      checks.push({
        name    : 'robots.txt',
        pass    : robotsRes.status === 200,
        detail  : robotsRes.status === 200 ? 'robots.txt accessible' : `robots.txt returned ${robotsRes.status}`,
        category: 'crawling',
        severity: 'P1',
        recommendation: 'Ensure robots.txt exists and is properly configured',
      });
    } catch {
      checks.push({ name: 'robots.txt', pass: false, detail: 'robots.txt unreachable', category: 'crawling', severity: 'P2' });
    }

    // sitemap.xml
    try {
      const base       = new URL(url).origin;
      const sitemapRes = await fetch(`${base}/sitemap.xml`, { signal: AbortSignal.timeout(5000) });
      const sitemapOk  = sitemapRes.status === 200;
      let sitemapValid = false;
      if (sitemapOk) {
        const sitemapText = await sitemapRes.text().catch(() => '');
        sitemapValid = sitemapText.includes('<urlset') || sitemapText.includes('<sitemapindex');
      }
      checks.push({
        name    : 'sitemap.xml',
        pass    : sitemapOk && sitemapValid,
        detail  : sitemapOk
          ? (sitemapValid ? 'Valid sitemap.xml found' : 'sitemap.xml present but invalid XML')
          : `sitemap.xml returned ${sitemapRes.status}`,
        category: 'crawling',
        severity: 'P1',
        recommendation: 'Add a valid sitemap.xml and submit to Google Search Console',
      });
    } catch {
      checks.push({ name: 'sitemap.xml', pass: false, detail: 'sitemap.xml unreachable', category: 'crawling', severity: 'P2' });
    }

    // Page speed (response time as SEO factor)
    checks.push({
      name    : 'Server response time',
      pass    : responseTime < 800,
      detail  : `TTFB: ${responseTime}ms (Google recommends < 800ms)`,
      category: 'performance-seo',
      severity: responseTime > 2000 ? 'P1' : 'P2',
      data    : { responseTime },
      recommendation: 'Optimize TTFB — use CDN, caching, or faster hosting',
    });

    return {
      pass    : checks.every(c => c.pass || c.severity === 'P3'),
      checks,
      url,
      statusCode,
      responseTime,
    };
  }
}
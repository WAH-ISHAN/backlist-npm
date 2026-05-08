// CI/CD JSON reporter — structured output for integrations
import fs   from 'fs-extra';
import path from 'node:path';
import { VERSION } from '../qa-engine.js';

export class JSONReporter {
  #session;

  constructor(session) { this.#session = session; }

  async generate(reportDir) {
    const summary  = this.#session.getSummary();
    const filename = `${this.#session.id.toLowerCase()}.json`;
    const filepath = path.join(reportDir, filename);

    const output = {
      meta: {
        version    : VERSION,
        runId      : this.#session.id,
        generatedAt: new Date().toISOString(),
        dataSource : 'real-runtime-testing',
      },
      urls      : this.#session.urls,
      summary,
      results   : this.#session.results,
      bugs      : this.#session.bugs,
      routeMap  : this.#session.routeMap,
      apiLog    : this.#session.apiLog,
      secFindings: this.#session.secFindings,
      perfMetrics: this.#session.perfMetrics,
      a11yResults: this.#session.a11yResults,
      seoResults : this.#session.seoResults,
      consoleErrors: this.#session.consoleErrors,
      networkLog : this.#session.networkLog.filter(e => e.type === 'failed'),
      screenshots: this.#session.screenshots,
      // CI-friendly exit signals
      ci: {
        exitCode   : summary.failed > 0 || this.#session.bugs.some(b => b.severity === 'P0') ? 1 : 0,
        p0BugCount : this.#session.bugs.filter(b => b.severity === 'P0').length,
        p1BugCount : this.#session.bugs.filter(b => b.severity === 'P1').length,
        passRate   : summary.passRate,
        passed     : summary.passed === summary.total,
      },
    };

    await fs.writeJson(filepath, output, { spaces: 2 });
    return filepath;
  }
}
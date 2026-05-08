import fs from 'fs-extra';
import ejs from 'ejs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Template Cache (avoids re-reading same file from disk) ───────────────────
const _templateCache = new Map();

async function readTemplateCached(templatePath) {
  if (_templateCache.has(templatePath)) return _templateCache.get(templatePath);
  const tpl = await fs.readFile(templatePath, 'utf-8');
  _templateCache.set(templatePath, tpl);
  return tpl;
}

export function clearTemplateCache() {
  _templateCache.clear();
}

// ─── Core render + write (now cached) ─────────────────────────────────────────
export async function renderAndWrite(templatePath, outPath, data) {
  try {
    const tpl = await readTemplateCached(templatePath);
    const code = ejs.render(tpl, data || {}, { filename: templatePath });
    await fs.outputFile(outPath, code);
  } catch (err) {
    console.error('EJS render failed for:', templatePath);
    console.error('Data keys:', Object.keys(data || {}));
    throw err;
  }
}

// ─── Parallel batch render: fire all templates simultaneously ─────────────────
/**
 * @param {Array<{templatePath: string, outPath: string, data: object}>} tasks
 * @param {number} concurrency  max simultaneous writes (default 8)
 */
export async function renderAndWriteAll(tasks, concurrency = 8) {
  const results = [];
  for (let i = 0; i < tasks.length; i += concurrency) {
    const batch = tasks.slice(i, i + concurrency);
    const batchResults = await Promise.allSettled(
      batch.map(({ templatePath, outPath, data }) =>
        renderAndWrite(templatePath, outPath, data)
      )
    );
    results.push(...batchResults);
  }

  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length > 0) {
    failed.forEach(f => console.error('  [WARN] Render failed:', f.reason?.message));
  }
  return results;
}

// ─── Template path helper ──────────────────────────────────────────────────────
export function getTemplatePath(subpath) {
  return path.join(__dirname, '..', 'templates', subpath);
}

// ─── Preload a set of templates into cache (call early in generation) ──────────
export async function preloadTemplates(subpaths) {
  await Promise.all(subpaths.map(sp => readTemplateCached(getTemplatePath(sp))));
}
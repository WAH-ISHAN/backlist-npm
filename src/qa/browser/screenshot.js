import fs   from 'fs-extra';
import path from 'node:path';
import { timestamp } from '../qa-engine.js';

export class ScreenshotCapture {
  #dir;

  constructor(dir) { this.#dir = dir; }

  async init() {
    await fs.ensureDir(this.#dir);
  }

  async capture(page, label = 'shot') {
    if (!page) return null;
    try {
      const filename = `${label}-${Date.now()}.png`;
      const filepath = path.join(this.#dir, filename);
      await page.screenshot({ path: filepath, fullPage: true, timeout: 8000 });
      return filepath;
    } catch { return null; }
  }

  async captureElement(page, selector, label) {
    try {
      const el       = await page.$(selector);
      if (!el) return null;
      const filename  = `${label}-element-${Date.now()}.png`;
      const filepath  = path.join(this.#dir, filename);
      await el.screenshot({ path: filepath });
      return filepath;
    } catch { return null; }
  }
}
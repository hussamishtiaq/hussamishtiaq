// Records Commit City with headless Chrome (the camera never moves):
//   - city-<key>-<mode>.png   a still for every calendar in data.json (last, 2026, 2025, ...), night and day
//   - frames/<mode>/NNN.png   one loop of blinking lights for the last 12 months, for the profile GIFs
// Usage: PPTR_DIR=<folder with node_modules/puppeteer-core> node city/record.mjs <url> <out-dir>
// Env: CHROME (browser path), FRAMES (default 36), W/H (size, default 960x540)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire((process.env.PPTR_DIR || process.cwd()) + '/');
const puppeteer = require('puppeteer-core');

const [url, out] = process.argv.slice(2);
const FRAMES = Number(process.env.FRAMES || 36);
const W = Number(process.env.W || 960), H = Number(process.env.H || 540);
const MODES = ['night', 'day'];
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 });
await page.waitForFunction('window.cityReady === true', { timeout: 120000 });
const keys = await page.evaluate(() => window.calendarKeys);

for (const key of keys) {
  for (const mode of MODES) {
    await page.evaluate((key, mode) => window.renderAt(0.1, mode, key), key, mode);
    await page.screenshot({ path: `${out}/city-${key}-${mode}.png` });
  }
}

for (const mode of MODES) {
  mkdirSync(`${out}/frames/${mode}`, { recursive: true });
  for (let i = 0; i < FRAMES; i++) {
    await page.evaluate((u, mode) => window.renderAt(u, mode, 'last'), i / FRAMES, mode);
    await page.screenshot({ path: `${out}/frames/${mode}/${String(i).padStart(3, '0')}.png` });
  }
}
await browser.close();
console.log(`stills for ${keys.join(', ')}; ${FRAMES} loop frames per mode at ${W}x${H}`);

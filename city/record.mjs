// Records the 3D city as PNG frames (one full orbit) plus still images, using headless Chrome.
//   PPTR_DIR=<folder with node_modules/puppeteer-core> node city/record.mjs <url> <out-dir>
// Env: CHROME (browser path), FRAMES (default 72), W/H (frame size, default 800x450)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire((process.env.PPTR_DIR || process.cwd()) + '/');
const puppeteer = require('puppeteer-core');

const [url, out] = process.argv.slice(2);
const FRAMES = Number(process.env.FRAMES || 72);
const W = Number(process.env.W || 800), H = Number(process.env.H || 450);
mkdirSync(`${out}/frames`, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });

async function open(w, h) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction('window.cityReady === true', { timeout: 120000 });
}

// stills first, at a larger size
await open(1600, 900);
for (const [mode, t] of [['night', 0.06], ['day', 0.06]]) {
  await page.evaluate((t, mode) => window.renderAt(t, mode), t, mode);
  await page.screenshot({ path: `${out}/city-${mode}.png` });
}

await open(W, H);
for (const mode of ['night', 'day']) {
  mkdirSync(`${out}/frames/${mode}`, { recursive: true });
  for (let i = 0; i < FRAMES; i++) {
    await page.evaluate((t, mode) => window.renderAt(t, mode), i / FRAMES, mode);
    await page.screenshot({ path: `${out}/frames/${mode}/${String(i).padStart(3, '0')}.png` });
  }
}
await browser.close();
console.log(`recorded ${FRAMES} night + ${FRAMES} day frames at ${W}x${H} and 2 stills`);

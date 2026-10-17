// Screenshot every dashboard tab in both themes at 1440 x 900 (spec 03 §6), plus the vehicle screen.
//   node e2e/shots.mjs <out dir> [--base http://localhost:5173] [--size 1440x900]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const out = process.argv[2];
if (!out) { console.error('usage: node e2e/shots.mjs <out dir>'); process.exit(2); }
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const [W, H] = arg('size', '1440x900').split('x').map(Number);
const TABS = ['overview', 'check', 'drive', 'signatures', 'insights', 'evidence'];
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
for (const theme of ['dark', 'light']) {
  await page.goto(`${BASE}/dashboard`);
  await page.evaluate((t) => localStorage.setItem('ap-theme', t), theme);
  for (const t of TABS) {
    await page.goto(`${BASE}/dashboard?page=${t}`);
    await page.waitForTimeout(t === 'signatures' ? 4500 : 3500);
    await page.screenshot({ path: join(out, `${t}-${theme}.png`) });
  }
  await page.goto(`${BASE}/vehicle.html`);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, `vehicle-${theme}.png`) });
}
await browser.close();
console.log(`shots: ${out}`);

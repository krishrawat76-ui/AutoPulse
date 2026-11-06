// release-final: a short clip of the rail's glass switch (RailLens), switching between all six tabs: down the rail by
// click, back up by the arrow keys, then a number key. Saved as webm in docs/5m.
//   node e2e/record-tabs.mjs [--base http://localhost:4173] [--theme dark] [--qs quality=high] [--name rail-lens-tabs]
import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:4173');
const THEME = arg('theme', 'dark');
const QS = arg('qs', 'quality=high');            // High: the lens bends while it moves (on battery the level is Balanced)
const NAME = arg('name', 'rail-lens-tabs');
const OUT = join(import.meta.dirname, '../../docs/5m');
const tmp = join(OUT, '.rec');
mkdirSync(tmp, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, recordVideo: { dir: tmp, size: { width: 1440, height: 900 } } });
await ctx.addInitScript((t) => { try { localStorage.setItem('ap-theme', t); } catch { /* */ } }, THEME);
const page = await ctx.newPage();
await mockLive(page, {});
await page.bringToFront();
await page.goto(`${BASE}/dashboard.html?page=overview&intro=0&debug${QS ? `&${QS}` : ''}`);
await page.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {});
await sleep(2500);
const icons = page.locator('.rail nav > button');
for (let i = 1; i < 6; i++) { await icons.nth(i).click(); await sleep(1600); }            // down, one by one
await icons.nth(0).click(); await sleep(1800);                                           // a long jump back to the top
await icons.nth(0).focus();
for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'End', 'ArrowUp', 'Home']) { await page.keyboard.press(key); await sleep(1300); }
await page.keyboard.press('6'); await sleep(1800);
const video = page.video();
await ctx.close();
const file = join(OUT, `${NAME}.webm`);
renameSync(await video.path(), file);
console.log(file);
await browser.close();
process.exit(0);

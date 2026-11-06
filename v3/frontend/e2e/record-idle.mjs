// Spec 5M step 6: a 30 s recording of the idle Cockpit with the ?perf=1 overlay (fps, frame times, the stage's draws,
// long tasks, the quality tier), saved as webm in docs/5m.
//   node e2e/record-idle.mjs [--base http://localhost:4173] [--secs 30] [--name 5m-idle-perf]
import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:4173');
const SECS = Number(arg('secs', 30));
const NAME = arg('name', '5m-idle-perf');
const OUT = join(import.meta.dirname, '../../docs/5m');
const tmp = join(OUT, '.rec');
mkdirSync(tmp, { recursive: true });

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, recordVideo: { dir: tmp, size: { width: 1440, height: 900 } } });
const page = await ctx.newPage();
await mockLive(page, {});
await page.bringToFront();
await page.goto(`${BASE}/dashboard.html?page=overview&intro=0&perf=1&debug`);
await page.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(SECS * 1000);
const video = page.video();
await ctx.close();
const file = join(OUT, `${NAME}.webm`);
renameSync(await video.path(), file);
console.log(file);
await browser.close();
process.exit(0);

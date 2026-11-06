// Spec 5I screenshots: the plain background, and the stage's floor pool and grid, with the 3-D car ON (software WebGL: slow, about
// 10 s a screenshot) and one page with ?nostage. The live socket is mocked (mock-live.mjs): the health changes through healthy,
// warning and critical on one page load, which also exercises the pool's tint easing.
//   PW_CHROMIUM=/opt/pw-browsers/chromium timeout 120 node e2e/5i-bg-shots.mjs --theme dark|light [--out ../docs/5i] [--page overview]
//   ... --nostage     only the ?nostage shots (the background alone: no car, no pool, no grid)
//   ... --states healthy,critical   which health states to shoot (default all three)
// 5i-<page>-<health>-<theme>.png and 5i-<page>-nostage-<health>-<theme>.png
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { mockLive, alert } from './mock-live.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const THEME = arg('theme', 'dark');
const PAGE = arg('page', 'overview');
const NOSTAGE = process.argv.includes('--nostage');
const STATES = arg('states', 'healthy,warning,critical').split(',');
const OUT = arg('out', fileURLToPath(new URL('../../docs/5i/', import.meta.url)));
const BASE = arg('base', 'http://localhost:5173');
mkdirSync(OUT, { recursive: true });
const t0 = Date.now(); const log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s  ${m}`);

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript((t) => localStorage.setItem('ap-theme', t), THEME);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
const mock = await mockLive(page, { alerts: [] });
await page.goto(`${BASE}/dashboard?page=${PAGE}&intro=0${NOSTAGE ? '&nostage' : ''}`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.bell');
log('loaded');
if (!NOSTAGE) {
  await page.waitForFunction(() => document.documentElement.dataset.car === 'on' && (window.__stageState?.opacity ?? 0) > 0.98, null, { timeout: 30000 }).catch(() => log('car not fully in after 30 s'));
  log('car in');
}
await page.waitForTimeout(NOSTAGE ? 2500 : 2500);

const WARN = alert('warning', 'Low pressure - front-left tyre', ['Inflate at the next stop.']);
const CRIT = alert('critical', 'Rapid pressure loss - front-left tyre', ['Slow down and stop safely.']);
const tag = NOSTAGE ? `${PAGE}-nostage` : PAGE;
for (const [name, alerts] of [['healthy', []], ['warning', [WARN]], ['critical', [CRIT]]].filter(([n]) => STATES.includes(n))) {
  mock.alerts = alerts; mock.push();
  await page.waitForTimeout(NOSTAGE ? 1500 : 3500);          // the pool eases over ~600 ms; the stage renders slowly here
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  await page.screenshot({ path: join(OUT, `5i-${tag}-${name}-${THEME}.png`) });
  log(`5i-${tag}-${name}-${THEME}.png`);
}
if (page.errs.length) console.log('PAGE ERRORS', page.errs.slice(0, 4));
process.exit(0);

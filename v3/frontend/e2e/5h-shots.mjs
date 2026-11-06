// Spec 5C §5 / 5H screenshots, to docs/5c/ (live socket mocked, ?nostage: no GPU). One theme per run; both sizes.
//   PW_CHROMIUM=/opt/pw-browsers/chromium timeout 120 node e2e/5h-shots.mjs --theme dark|light [--out ../docs/5c]
// 5h-critical-<WxH>-<theme>.png  four alarms: the critical one expanded, +3 chip, badge 4
// 5h-list-...                    the +3 chip opened: the others, each with its own Acknowledge
// 5h-folded-...                  after Esc: the card is back in the bell (badge still 4)
// 5h-compact-...                 a warning peeking compact
// 5h-diagnosis-card / -folded    the Signature lab: Diagnosis without its Acknowledge/Guidance while the card shows it, with after
// Also prints the rail check (six nav icons + two tools + the version never overlap) and the blur strip's geometry.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser.mjs';
import { mockLive, alert, FOUR } from './mock-live.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const THEME = arg('theme', 'dark');
const OUT = arg('out', fileURLToPath(new URL('../../docs/5c/', import.meta.url)));
const BASE = arg('base', 'http://localhost:5173');
mkdirSync(OUT, { recursive: true });
const browser = await launchChromium();

async function open(W, H, { alerts = [], qs = 'overview' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript((t) => localStorage.setItem('ap-theme', t), THEME);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  await mockLive(page, { alerts });
  await page.goto(`${BASE}/dashboard?page=${qs}&nostage&intro=0&debug`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.bell');
  await page.waitForTimeout(2200);
  return page;
}
const shot = async (page, name) => { await page.screenshot({ path: join(OUT, name) }); console.log(name); };

for (const [W, H] of [[1440, 900], [1280, 800]]) {
  const tag = `${W}x${H}-${THEME}`;
  let page = await open(W, H, { alerts: FOUR });
  await page.waitForSelector('.nt-card'); await page.waitForTimeout(900);
  await shot(page, `5h-critical-${tag}.png`);
  await page.click('.nt-chip'); await page.waitForSelector('.nt-list'); await page.mouse.move(700, 400); await page.waitForTimeout(600);
  await shot(page, `5h-list-${tag}.png`);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.nt-card')); await page.waitForTimeout(500);
  await shot(page, `5h-folded-${tag}.png`);
  if (page.errs.length) console.log('ERRORS', page.errs);
  if (W === 1280) {                                  // the rail, and the blur strip, at 1280 x 800
    const g = await page.evaluate(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; };
      const items = [...document.querySelectorAll('.rail > a, .rail nav button, .rail-tools button, .rail-foot')].map((el) => ({ n: el.getAttribute('aria-label') || el.textContent.trim() || el.className, ...r(el) }));
      const strip = r(document.querySelector('.top-blur')), bar = r(document.querySelector('.statusbar')), rail = r(document.querySelector('.rail'));
      const nav = document.querySelector('.rail nav');
      return { items, strip, bar, rail, navScrolls: nav.scrollHeight > nav.clientHeight };
    });
    let overlaps = 0;
    for (let i = 1; i < g.items.length; i++) if (g.items[i].top < g.items[i - 1].bottom - 0.5) { overlaps++; console.log('OVERLAP', g.items[i - 1].n, g.items[i].n); }
    console.log(`rail 1280x800: ${g.items.length} items, ${overlaps} overlaps, nav scrolls: ${g.navScrolls}; last item bottom ${g.items.at(-1).bottom} of ${g.rail.bottom}`);
    console.log(`blur strip: left ${g.strip.left} (rail right ${g.rail.right}), height ${g.strip.bottom - g.strip.top} (bar bottom ${g.bar.bottom})`);
    await page.screenshot({ path: join(OUT, `5h-rail-${tag}.png`), clip: { x: 0, y: 0, width: 360, height: H } }); console.log(`5h-rail-${tag}.png`);
  }
  await page.context().close();

  page = await open(W, H);
  await page.evaluate(() => window.__notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'));
  await page.waitForSelector('.nt-card'); await page.waitForTimeout(700);
  await shot(page, `5h-compact-${tag}.png`);
  await page.context().close();
}

{                                                     // §6 on the Signature lab (1440 x 900)
  const knock = alert('warning', 'Engine knock (detonation)', ['Ease off. Shift up.'], 'Engine knocking under load. Model confidence 93%.');
  const page = await open(1440, 900, { alerts: [knock], qs: 'signatures' });
  await page.waitForSelector('.nt-card'); await page.waitForTimeout(800);
  await shot(page, `5h-diagnosis-card-1440x900-${THEME}.png`);
  await page.waitForFunction(() => !document.querySelector('.nt-card'), null, { timeout: 12000 }); await page.waitForTimeout(600);
  await shot(page, `5h-diagnosis-folded-1440x900-${THEME}.png`);
  if (page.errs.length) console.log('ERRORS', page.errs);
  await page.context().close();
}
await browser.close();
process.exit(0);

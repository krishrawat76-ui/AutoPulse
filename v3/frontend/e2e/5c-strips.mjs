// Spec 5C §7: frame strips of the new motion, written to docs/5c/. Each frame re-runs the animation and freezes every
// running animation at that time (document.getAnimations(), currentTime), so a strip shows the motion exactly.
//   node e2e/5c-strips.mjs [--theme dark|light] [--out ../docs/5c]
// island-<id>-<theme>.png   a pill expanding at 0, 80, 160, 240, 360 ms (the bar row: the neighbours moving)
// notify-enter-<theme>.png  the notification card at 0, 60, 120, 200, 300, 450 ms   (added with §5)
// notify-exit-<theme>.png   and leaving at 0, 80, 160, 250 ms                         (added with §5)
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const THEME = arg('theme', 'dark');
const OUT = arg('out', fileURLToPath(new URL('../../docs/5c/', import.meta.url)));
const BASE = arg('base', 'http://localhost:5173');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript((t) => localStorage.setItem('ap-theme', t), THEME);
const page = await ctx.newPage();
await page.goto(`${BASE}/dashboard?page=overview`);
await page.waitForTimeout(5000);

/** Run `start` (in the page), wait for its animations to exist, then freeze all of them at t ms. */
async function frozenAt(start, t) {
  await page.evaluate(async ([src, ms]) => {
    document.getAnimations().forEach((a) => { if (a.animationName === undefined && a.transitionProperty === undefined) try { a.finish(); } catch { /* infinite */ } });
    (0, eval)(`(${src})`)();
    const t0 = performance.now();
    while (!document.querySelector('.island-card .island-bg')?.getAnimations().length && performance.now() - t0 < 1000) await new Promise(requestAnimationFrame);
    // only our WAAPI animations (CSS animations and transitions keep running: the car, spinners)
    for (const a of document.getAnimations()) { if (a.animationName !== undefined || a.transitionProperty !== undefined) continue; a.pause(); a.currentTime = ms; }
  }, [start.toString(), t]);
  await page.waitForTimeout(80);
}

async function strip(name, times, start, reset, clip) {
  const tiles = [];
  for (const t of times) {
    await page.evaluate(reset); await page.waitForTimeout(700);
    await frozenAt(start, t);
    const png = await page.screenshot({ clip });
    tiles.push(await sharp(png).extend({ top: 36, background: THEME === 'dark' ? '#000' : '#fff' })
      .composite([{ input: Buffer.from(`<svg width="400" height="36"><text x="12" y="26" font-family="Menlo" font-size="22" fill="${THEME === 'dark' ? '#ccc' : '#333'}">${t} ms</text></svg>`), top: 0, left: 0 }]).png().toBuffer());
  }
  const m = await sharp(tiles[0]).metadata();
  await sharp({ create: { width: m.width, height: m.height * tiles.length, channels: 3, background: '#888' } })
    .composite(tiles.map((input, i) => ({ input, top: i * m.height, left: 0 }))).png().toFile(join(OUT, name));
  console.log(`${name}: ${times.join(', ')} ms`);
}

for (const id of ['rpm', 'state', 'dev']) {
  if (!(await page.evaluate((i) => !!document.querySelector(`[data-island="${i}"]`), id))) { console.log(`island ${id}: not on screen`); continue; }
  await strip(`island-${id}-${THEME}.png`, [0, 80, 160, 240, 360],
    new Function(`window.__island.open('${id}')`), () => window.__island.close(), { x: 80, y: 0, width: 960, height: 210 });
}
await browser.close();

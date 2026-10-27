// Spec 5D §1: the look-dev loop's frames, against the target. Needs the dev server (run.bat / npm run dev).
//   node scripts/lookdev-compare.mjs --round N [--base http://localhost:5173]
// Writes into ../docs/5d/:
//   round-N.png, round-N-idle.png     ?lookdev=1&state=cranking / idle at 1440 x 900, DPR 1
//   compare-N.png                     ours (left) | ref-5d-03-target-page-only.png (right), the same height
//   lamps-N.png                       the left lamp at 3x, ours | target
//   rollin-N.png, compare-rollin-N.png  the real end of the roll-in (the clock running, lamps lit, final framing)
//   rollin-N-mid1.png, -mid2.png      two frames mid-roll (the lamps' depth while the car moves)
//   rollin-N-first.png                the roll-in's first frame (add-on 4 §4.4)
//   orbit-N-plus12.png, -minus12.png  the frozen cranking frame, the camera turned ±12° round the car (add-on 4 §4.4)
// --zone: lamp-zone-front[-N].png and the IoU / §0 numbers (add-on 4 §4.1-2)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const ROUND = arg('round', null);
const ZONE = process.argv.includes('--zone');
if (!ROUND && !ZONE) { console.error('usage: node scripts/lookdev-compare.mjs --round N | --zone [--round N]'); process.exit(2); }
const BASE = arg('base', 'http://localhost:5173');
const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', '..', 'docs', '5d');

// ---- add-on 4 §4.1: the opening front-on (orthographic) against the outlines and the kit's masks, and §0's table:
// lamp-zone-front.png (the opening white, the outline's edge green, the mask's edge magenta), the numbers on stdout
if (ZONE) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/dashboard?intro=ignition&lookdev=zone&ignRung=none`);
  await page.waitForFunction(() => window.__ignZone?.picture, null, { timeout: 30000 });
  const z = await page.evaluate(() => window.__ignZone);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, ROUND ? `lamp-zone-front-${ROUND}.png` : 'lamp-zone-front.png'), Buffer.from(z.picture.split(',')[1], 'base64'));
  console.log('zone:', JSON.stringify({ iou: z.iou, iouMask: z.iouMask, measures: z.measures }, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
  await browser.close();
  process.exit(0);
}
const TARGET = join(here, '..', '..', 'docs', '5d-reference', 'ref-5d-03-target-page-only.png');
// the target's left lamp (1440 x 691): its centre and a crop around it
const TARGET_LAMP = { x: 512, y: 345 };
const CROP = { w: 180, h: 90 };
mkdirSync(OUT, { recursive: true });

const dataUrl = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

/** A side-by-side of two images at one height, written to `file`. */
async function compose(left, right, file, height = 900) {
  const p = await browser.newPage({ viewport: { width: 3400, height }, deviceScaleFactor: 1 });
  await p.setContent(`<body style="margin:0;background:#000;display:flex;gap:8px">
    <img src="${dataUrl(left)}" style="height:${height}px"><img src="${dataUrl(right)}" style="height:${height}px"></body>`);
  const w = await p.evaluate(() => document.body.scrollWidth);
  await p.setViewportSize({ width: w, height });
  await p.screenshot({ path: file });
  await p.close();
}
/** Two lamp crops at 3x, side by side. */
async function lamps(ours, oursLamp, file) {
  const p = await browser.newPage({ viewport: { width: CROP.w * 6 + 8, height: CROP.h * 3 }, deviceScaleFactor: 1 });
  const cell = (src, c, W) => `<div style="width:${CROP.w * 3}px;height:${CROP.h * 3}px;background:url(${src}) no-repeat;
    background-size:${W * 3}px auto;background-position:${-(c.x - CROP.w / 2) * 3}px ${-(c.y - CROP.h / 2) * 3}px;image-rendering:auto"></div>`;
  await p.setContent(`<body style="margin:0;background:#000;display:flex;gap:8px">${cell(dataUrl(ours), oursLamp, 1440)}${cell(dataUrl(TARGET), TARGET_LAMP, 1440)}</body>`);
  await p.screenshot({ path: file });
  await p.close();
}
const ready = () => page.waitForFunction(() => window.__stage?.intro?.screen && window.__stage.intro.screen.lamps?.length === 2, null, { timeout: 30000 });

// ---- the frozen frames
for (const state of ['cranking', 'idle']) {
  // the target shows the white (healthy) state (5D §3)
  await page.goto(`${BASE}/dashboard?intro=ignition&lookdev=1&state=${state}&ignRung=none`);
  await ready();
  await page.waitForTimeout(2000);
  const file = join(OUT, state === 'cranking' ? `round-${ROUND}.png` : `round-${ROUND}-idle.png`);
  await page.screenshot({ path: file });
  if (state === 'cranking') {
    const s = await page.evaluate(() => window.__stage.intro.screen);
    await compose(file, TARGET, join(OUT, `compare-${ROUND}.png`));
    await lamps(file, s.lamps[0], join(OUT, `lamps-${ROUND}.png`));
    console.log('lamps on screen:', JSON.stringify(s));
  }
}

// ---- the lit lamp in every health colour, 3x (5D add-on §5): docs/5d/lamp-tints.png; and both lamps at 3x, white
// and red (add-on 3 §1d): lamps-N-white.png, lamps-N-red.png
{
  const crops = [];
  for (const rung of ['none', 'advisory', 'warning', 'critical']) {
    await page.goto(`${BASE}/dashboard?intro=ignition&lookdev=1&state=cranking&ignRung=${rung}`);
    await ready();
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => window.__stage.intro.screen);
    const p = s.lamps[0];
    const file = join(OUT, `.tint-${rung}.png`);
    await page.screenshot({ path: file, clip: { x: p.x - CROP.w / 2, y: p.y - CROP.h / 2, width: CROP.w, height: CROP.h } });
    crops.push(file);
    if (rung === 'none' || rung === 'critical') {
      const both = [];
      for (const [k, q] of s.lamps.entries()) {
        const f = join(OUT, `.both-${rung}-${k}.png`);
        await page.screenshot({ path: f, clip: { x: q.x - CROP.w / 2, y: q.y - CROP.h / 2, width: CROP.w, height: CROP.h } });
        both.push(f);
      }
      const pb = await browser.newPage({ viewport: { width: CROP.w * 6 + 8, height: CROP.h * 3 }, deviceScaleFactor: 1 });
      await pb.setContent(`<body style="margin:0;background:#000;display:flex;gap:8px">${both.map((f) => `<img src="${dataUrl(f)}" style="width:${CROP.w * 3}px">`).join('')}</body>`);
      await pb.screenshot({ path: join(OUT, `lamps-${ROUND}-${rung === 'none' ? 'white' : 'red'}.png`) });
      await pb.close();
    }
  }
  const p = await browser.newPage({ viewport: { width: CROP.w * 3 * 2 + 8, height: CROP.h * 3 * 2 + 8 }, deviceScaleFactor: 1 });
  await p.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(2,${CROP.w * 3}px);gap:8px">${crops.map((f) => `<img src="${dataUrl(f)}" style="width:${CROP.w * 3}px">`).join('')}</body>`);
  await p.screenshot({ path: join(OUT, 'lamp-tints.png') });
  await p.close();
}

// ---- the real roll-in, the clock running (dev ?ignEyes=1 wakes the lamps 1.2 s after the car is in)
await page.goto(`${BASE}/dashboard?intro=ignition&ignEyes=1&ignOff=1&ignRung=none`);
await page.waitForFunction(() => window.__stage?.intro?.eyesAt != null, null, { timeout: 30000 });
const at = (t) => page.waitForFunction((tt) => (performance.now() - window.__stage.intro.eyesAt) / 1000 >= tt, t, { timeout: 15000, polling: 'raf' });
await at(1.0); await page.screenshot({ path: join(OUT, `rollin-${ROUND}-first.png`) });
await at(2.3); await page.screenshot({ path: join(OUT, `rollin-${ROUND}-mid1.png`) });
await at(3.4); await page.screenshot({ path: join(OUT, `rollin-${ROUND}-mid2.png`) });
await at(5.8); await page.screenshot({ path: join(OUT, `rollin-${ROUND}.png`) });
await compose(join(OUT, `rollin-${ROUND}.png`), TARGET, join(OUT, `compare-rollin-${ROUND}.png`));
for (const [deg, name] of [[12, 'plus12'], [-12, 'minus12']]) {
  await page.goto(`${BASE}/dashboard?intro=ignition&lookdev=1&state=cranking&ignRung=none&orbit=${deg}`);
  await ready();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, `orbit-${ROUND}-${name}.png`) });
}
console.log(`round ${ROUND}: written to docs/5d/; page errors: ${errors.join(' | ') || 'none'}`);
await browser.close();

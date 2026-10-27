// Spec 5D add-on 3 §2: how much the smoke adds to the frame. The mean brightness of the whole frame (0..255) with the
// smoke and without it (dev ?smoke=0), on the frozen look-dev frames. Needs the dev server.
//   node scripts/smoke-amount.mjs [--smokeT 8] [--part bed|sprites] [--base http://localhost:5173]
import { launchChromium } from '../e2e/browser.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const SMOKE_T = arg('smokeT', '8');
const PART = arg('part', null);

const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

/** The mean of (r + g + b) / 3 over a PNG screenshot, decoded in the page. */
export async function meanOf(p, png, box = null) {
  return p.evaluate(async ({ b64, box }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const r = box ?? { x: 0, y: 0, w: img.width, h: img.height };
    const d = x.getImageData(r.x, r.y, r.w, r.h).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return s / (d.length / 4);
  }, { b64: png.toString('base64'), box });
}

const out = {};
for (const state of ['cranking', 'idle']) {
  for (const smoke of [true, false]) {
    await page.goto(`${BASE}/dashboard?intro=ignition&lookdev=1&state=${state}&ignRung=none&smokeT=${SMOKE_T}${smoke ? (PART ? `&smoke=${PART}` : '') : '&smoke=0'}`);
    await page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    out[`${state}-${smoke ? 'on' : 'off'}`] = await meanOf(page, await page.screenshot());
  }
  const added = out[`${state}-on`] - out[`${state}-off`];
  console.log(`${state}: with smoke ${out[`${state}-on`].toFixed(2)}, without ${out[`${state}-off`].toFixed(2)}, the smoke adds ${added.toFixed(2)}`);
}
await browser.close();

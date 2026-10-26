// Spec 5B §A2: the diagnostics behind docs/BLACKBOX_BISECT.md (run with the dev server up; nothing else heavy).
//   node e2e/blackbox-diag.mjs <out dir> [x,y ...]
// Writes gpu.txt (chrome://gpu rasterisation lines), layers.json (composited layer count), borders-*.png and
// paint-*.png (layer borders / paint flashing during a scroll), and elements.json: elementsFromPoint at each given
// point (default: the pin chips' centres and their halo, and the left panel's right edge) with the computed
// backdrop-filter, filter, mask-image, will-change, opacity and transform of every element there.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const pts = process.argv.slice(3).map((s) => s.split(',').map(Number));
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('ap-theme', 'dark'));
const page = await ctx.newPage();

// chrome://gpu
try {
  await page.goto('chrome://gpu'); await page.waitForTimeout(1500);
  const text = await page.evaluate(() => document.body.innerText);
  const keep = text.split('\n').filter((l) => /rasteri|compositing|software only|hardware accelerated|disabled|webgl|gpu process|skia|ANGLE/i.test(l)).slice(0, 60);
  writeFileSync(join(out, 'gpu.txt'), keep.join('\n'));
} catch (e) { writeFileSync(join(out, 'gpu.txt'), `chrome://gpu not readable: ${e}`); }

await page.goto('http://localhost:5173/dashboard?page=signatures'); await page.waitForTimeout(4500);
const cdp = await ctx.newCDPSession(page);

// layer count
const got = new Promise((res) => cdp.once('LayerTree.layerTreeDidChange', (e) => res(e.layers ?? [])));
await cdp.send('LayerTree.enable');
const layers = await got;
await cdp.send('LayerTree.disable');
writeFileSync(join(out, 'layers.json'), JSON.stringify({ count: layers.length, drawsContent: layers.filter((l) => l.drawsContent).length }));

// elementsFromPoint at the artefacts
const auto = await page.evaluate(() => {
  const p = [];
  for (const c of document.querySelectorAll('.car-chip')) { const r = c.getBoundingClientRect(); p.push([r.x + r.width / 2, r.y + r.height / 2, 'chip'], [r.x - 8, r.y + r.height / 2, 'chip halo']); }
  const s = document.querySelector('.lh-side'); if (s) { const r = s.getBoundingClientRect(); p.push([r.right - 30, r.y + 80, 'left panel, right edge, top'], [r.right - 30, r.y + 300, 'left panel, right edge, middle']); }
  const k = document.querySelectorAll('.kpi4')[1]; if (k) { const r = k.getBoundingClientRect(); p.push([r.right - 60, r.y + 20, 'Deviation KPI, top right']); }
  return p;
});
const points = pts.length ? pts.map(([x, y]) => [x, y, 'given']) : auto;
const elements = await page.evaluate((points) => points.map(([x, y, label]) => ({
  label, x: Math.round(x), y: Math.round(y),
  stack: document.elementsFromPoint(x, y).slice(0, 10).map((e) => {
    const s = getComputedStyle(e);
    return {
      el: e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : ''),
      backdropFilter: s.backdropFilter, filter: s.filter, mask: s.maskImage || s.webkitMaskImage, willChange: s.willChange, opacity: s.opacity, transform: s.transform,
    };
  }),
})), points);
writeFileSync(join(out, 'elements.json'), JSON.stringify(elements, null, 1));

// layer borders and paint flashing, mid-scroll
for (const [name, method, key] of [['borders', 'Overlay.setShowDebugBorders', 'show'], ['paint', 'Overlay.setShowPaintRects', 'result']]) {
  await cdp.send('DOM.enable');
  await cdp.send('Overlay.enable');
  await cdp.send(method, { [key]: true });
  await page.mouse.move(700, 500);
  for (let k = 0; k < 12; k++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(40); }
  await page.screenshot({ path: join(out, `${name}-scroll.png`) });
  await cdp.send(method, { [key]: false });
  await page.evaluate(() => { document.querySelector('.main').scrollTop = 0; });
  await page.waitForTimeout(500);
}
await browser.close();
console.log(`layers ${layers.length}; ${elements.length} points; written to ${out}`);

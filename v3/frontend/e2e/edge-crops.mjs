// Card edges (release-final, after 5M): before/after crops of the rail and the lowest cards, and how visible each edge is
// at the bottom of the page, where the backdrop is darkest (the wine/almond part of the gradient).
//   node e2e/edge-crops.mjs [--name edges] [--before http://localhost:4174] [--after http://localhost:4173]
//     [--pages overview,signatures,insights] [--themes dark,light] [--min 1.25]
// For each shot: the page scrolled to its foot, then for the lowest cards on screen and the rail, the contrast ratio
// (WCAG luminance) of the edge line against what is on both sides of it (the card 5 px inside, the page 5 px outside; the
// weaker of the two, for the best pixel in a 3 px band across the bottom border), median over 9 points along the edge. --min fails the run when an after edge is under it.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BEFORE = arg('before', 'http://localhost:4174');
const AFTER = arg('after', 'http://localhost:4173');
const NAME = arg('name', 'edges');
const PAGES = arg('pages', 'overview,signatures,insights').split(',');
const THEMES = arg('themes', 'dark,light').split(',');
const MIN = Number(arg('min', 0));
const OUT = resolve(arg('out', join(import.meta.dirname, '../../docs/5m')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
const failures = [];

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });

async function shot(base, page, theme) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('ap-theme', t); } catch { /* */ } }, theme);
  const p = await ctx.newPage();
  await mockLive(p, {});
  await p.bringToFront();
  await p.goto(`${base}/dashboard.html?page=${page}&intro=0&debug`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {});
  await sleep(2500);
  await p.evaluate(() => { const m = document.querySelector('.main'); m.scrollTop = m.scrollHeight; });
  await sleep(1200);
  // the lowest cards whose bottom edge is on screen (not under another card), and the rail
  const rects = await p.evaluate(() => {
    const vh = innerHeight;
    const box = (el, name) => { const r = el.getBoundingClientRect(); return { name, x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom }; };
    const cards = [...document.querySelectorAll('.main :is(.glass, .panel):not(.car-panel)')]
      .filter((el) => !el.parentElement.closest('.glass, .panel'))
      .map((el) => box(el, el.querySelector('h2, h3, .sect-h, .ph')?.textContent?.trim().slice(0, 28) || el.className.split(' ')[0]))
      .filter((r) => r.w > 80 && r.b > 120 && r.b < vh - 8)     // not under the top bar's blur, not cut by the window
      // and not under something else: the card's own edge is what is at its bottom edge
      .filter((r) => { const el = document.elementFromPoint(r.x + r.w / 2, r.b - 2); return !!el?.closest('.glass, .panel'); })
      .sort((a, b) => b.b - a.b).slice(0, 3);
    return [box(document.querySelector('.rail'), 'rail'), ...cards];
  });
  const png = await p.screenshot();
  await ctx.close();
  return { png, rects };
}

for (const page of PAGES) for (const theme of THEMES) {
  const shots = [await shot(BEFORE, page, theme), await shot(AFTER, page, theme)];
  const ctx = await browser.newContext({ viewport: { width: 1460, height: 600 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const src = (x) => `data:image/png;base64,${x.png.toString('base64')}`;
  // edge contrast per rect, in each shot
  const measured = [];
  for (const s of shots) {
    measured.push(await p.evaluate(async ([png, rects]) => {
      const i = new Image(); i.src = png; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
      const x = c.getContext('2d'); x.drawImage(i, 0, 0);
      const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const L = (d, o) => 0.2126 * lin(d[o]) + 0.7152 * lin(d[o + 1]) + 0.0722 * lin(d[o + 2]);
      const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      return rects.map((r) => {
        const yb = Math.round(r.b * 2);
        const out = [];
        for (let k = 1; k <= 9; k++) {
          const px = Math.round((r.x + (r.w * (0.1 + 0.08 * k))) * 2);
          const col = x.getImageData(px, yb - 10, 1, 22).data;         // y from yb-10 to yb+11
          const inside = L(col, 0), outside = L(col, 4 * 20);            // 5 css px inside the card, 5 css px below it
          // the line must stand out from both sides: the best pixel of the band yb-3 .. yb+2, by its weaker contrast
          let best = 1;
          for (let j = 7; j <= 12; j++) { const e = L(col, 4 * j); best = Math.max(best, Math.min(ratio(e, inside), ratio(e, outside))); }
          out.push(best);
        }
        out.sort((a, b) => a - b);
        return { name: r.name, ratio: +out[4].toFixed(2) };
      });
    }, [src(s), s.rects]));
  }
  const rows = measured[0].map((m, i) => `<tr><td>${m.name}</td><td>${m.ratio}</td><td>${measured[1][i]?.ratio ?? '-'}</td></tr>`).join('');
  console.log(`${page} ${theme}: ${measured[0].map((m, i) => `${m.name} ${m.ratio} -> ${measured[1][i]?.ratio}`).join(' · ')}`);
  for (const m of measured[1]) if (MIN && m.ratio < MIN) failures.push(`${page} ${theme}: ${m.name} edge ${m.ratio}:1 < ${MIN}`);
  // composite: the rail (left 108 px) and the bottom 380 px of the page, before over after, at 1:1 device pixels
  const rail = (x) => `<div class="c" style="width:216px;height:900px"><img src="${src(x)}" style="width:2880px;margin-top:-900px"></div>`;
  const foot = (x) => `<div class="c" style="width:1120px;height:440px"><img src="${src(x)}" style="width:2880px;margin:-1360px 0 0 -1760px"></div>`;
  await p.setContent(`<!doctype html><style>
    body{margin:0;padding:10px;background:#777;font:600 13px system-ui;color:#fff;display:grid;grid-template-columns:auto auto 1fr;gap:8px 10px;align-items:start}
    h2{margin:0;font-size:13px;grid-column:1/-1} .c{overflow:hidden;outline:1px solid #0006} .c img{display:block}
    table{border-collapse:collapse;font:500 12px system-ui} td{padding:2px 10px;border-bottom:1px solid #fff3}</style>
    <h2>${page} · ${theme} · before (release-final) / after (${NAME}) · 1:1 device pixels: the rail's foot and the page's foot</h2>
    ${rail(shots[0])}${rail(shots[1])}
    <div style="display:grid;gap:8px">${foot(shots[0])}${foot(shots[1])}
      <table><tr><td>edge line contrast (the weaker of: vs the card inside, vs the page outside)</td><td>before</td><td>after</td></tr>${rows}</table></div>`);
  await p.waitForLoadState('load');
  const file = join(OUT, `5m-${NAME}-${page}-${theme}.jpg`);
  await p.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 85 });
  await ctx.close();
  console.log(file);
}
await browser.close();
if (failures.length) { console.error(`FAIL\n${failures.join('\n')}`); process.exit(1); }
process.exit(0);

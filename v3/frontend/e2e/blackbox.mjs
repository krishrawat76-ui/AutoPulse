// Spec 5B Part A: the black-box repro, recorded and measured. Signature lab › Live engine, 1440 x 900, Chrome:
//   1 idle 20 s · 2 hover each 3-D pin label · 3 scroll top -> bottom -> top twice · 4 Cockpit <-> Signature lab twice
// recorded with the CDP screencast (every frame the compositor sends) while the page logs, every frame, the rects of
// the cards and pin chips. Each frame is then measured:
//   dark   a solid box (>= 36 blocks of 8 px, >= 48 px each way) more than 8 levels darker for one frame than both
//          neighbours (B15's detector)
//   soft   two or more still cards (same rect as the frame before) whose sharpness (Laplacian variance) drops
//          > 40 % together: the page going soft (one card alone is a live chart redrawing)
//   pins   how much darker the 16 px ring around each pin chip is than the ring 16-32 px out (a dark halo)
//   blob   the brightest detail-free 16 px patch inside any glass card, above the card's median (grey smudges)
// and frame times are taken in the page.
//   node e2e/blackbox.mjs [--theme dark|light] [--flag noglass] [--out <dir>] [--quick]
//   --quick: shorter idle (5 s) and one scroll pass, for bisecting
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const THEME = arg('theme', 'dark');
const FLAG = arg('flag', '');
const OUT = arg('out', null);
const QUICK = process.argv.includes('--quick');
const W = 1440, H = 900;

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
await ctx.addInitScript((th) => {
  localStorage.setItem('ap-theme', th);
  // every frame: when, and where the measured elements are
  window.__rects = [];
  window.__ft = [];
  let last = 0;
  const pick = (sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; });
  const tick = (t) => {
    if (last) window.__ft.push(t - last);
    last = t;
    if (window.__rec) {
      window.__rects.push({
        t: (performance.timeOrigin + performance.now()) / 1000,
        cards: pick('.main > .content:not(.leaving) .glass, .main > .content:not(.leaving) .panel, .rail'),
        chips: pick('.car-chip'),
        side: pick('.main > .content:not(.leaving) .lh-side')[0] ?? null,
        tips: pick('.chart-tip:not([hidden]), [role="tooltip"]'),
      });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, THEME);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const cdp = await ctx.newCDPSession(page);
const q = FLAG ? `&${FLAG}` : '';
await page.goto(`${BASE}/dashboard?page=signatures${q}`);
await page.waitForTimeout(4000);
const tabsReady = await page.evaluate(() => !!document.querySelector('.lh-side'));

const frames = [];
cdp.on('Page.screencastFrame', async (f) => {
  frames.push({ t: f.metadata.timestamp, data: f.data });
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
const phases = [];
const phase = async (name, run) => { const t0 = Date.now() / 1000; await run(); phases.push([name, t0, Date.now() / 1000]); };
await page.evaluate(() => { window.__rec = true; window.__ft.length = 0; });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1, maxWidth: W, maxHeight: H });
await phase('idle', () => page.waitForTimeout(QUICK ? 5000 : 20000));
await phase('hover', async () => {
  const n = await page.locator('.car-chip').count();
  for (let i = 0; i < n; i++) { await page.locator('.car-chip').nth(i).hover({ force: true }).catch(() => {}); await page.waitForTimeout(800); }
  await page.mouse.move(5, H - 5);
});
await phase('scroll', async () => {
  for (let pass = 0; pass < (QUICK ? 1 : 2); pass++) {
    const max = await page.evaluate(() => document.querySelector('.main').scrollHeight - document.querySelector('.main').clientHeight);
    for (const to of [max, 0]) {
      const from = await page.evaluate(() => document.querySelector('.main').scrollTop);
      for (let k = 1; k <= 36; k++) { await page.mouse.move(700, 500); await page.mouse.wheel(0, (to - from) / 36); await page.waitForTimeout(40); }
      await page.waitForTimeout(400);
    }
  }
});
await phase('tabs', async () => {
  for (let r = 0; r < 2; r++) for (const n of ['Cockpit', 'Signature lab']) {
    await page.getByRole('button', { name: n, exact: true }).click(); await page.waitForTimeout(2500);
  }
});
await cdp.send('Page.stopScreencast');
const { rects, ft } = await page.evaluate(() => ({ rects: window.__rects, ft: window.__ft }));
await browser.close();

// ---- measure every frame
const near = (t) => { let best = null; for (const r of rects) if (!best || Math.abs(r.t - t) < Math.abs(best.t - t)) best = r; return best && Math.abs(best.t - t) <= 0.010 ? best : null; };
const gray = async (b64) => {
  const img = sharp(Buffer.from(b64, 'base64'));
  const { width, height } = await img.metadata();
  return { g: await img.greyscale().raw().toBuffer(), w: width, h: height };
};
// screencast frames are the viewport at 1:1, cropped at the bottom (1440 x 813 for a 900-high window)
const sx = (f, x) => Math.round(x), sy = (f, y) => Math.round(y);
function meanIn(f, x0, y0, x1, y1) {
  let s = 0, n = 0;
  for (let y = Math.max(0, sy(f, y0)); y < Math.min(f.h, sy(f, y1)); y++) for (let x = Math.max(0, sx(f, x0)); x < Math.min(f.w, sx(f, x1)); x++) { s += f.g[y * f.w + x]; n++; }
  return n ? s / n : null;
}
function sharpness(f, [x, y, w, h]) {
  const x0 = Math.max(1, sx(f, x) + 4), y0 = Math.max(1, sy(f, y) + 4), x1 = Math.min(f.w - 1, sx(f, x + w) - 4), y1 = Math.min(f.h - 1, sy(f, y + h) - 4);
  if (x1 - x0 < 12 || y1 - y0 < 12) return null;
  let s = 0, s2 = 0, n = 0;
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
    const i = yy * f.w + xx;
    const l = 4 * f.g[i] - f.g[i - 1] - f.g[i + 1] - f.g[i - f.w] - f.g[i + f.w];
    s += l; s2 += l * l; n++;
  }
  return s2 / n - (s / n) ** 2;
}
const BW = 180, BH = 112;
const blocks = async (b64) => sharp(Buffer.from(b64, 'base64')).resize(BW, BH, { fit: 'fill' }).greyscale().raw().toBuffer();
function darkBox(a, b, c) {
  const m = new Uint8Array(b.length);
  for (let k = 0; k < b.length; k++) if (Math.abs(a[k] - c[k]) <= 4 && b[k] < Math.min(a[k], c[k]) - 8) m[k] = 1;
  const seen = new Uint8Array(b.length);
  for (let k = 0; k < m.length; k++) {
    if (!m[k] || seen[k]) continue;
    const st = [k]; seen[k] = 1; let n = 0, x0 = BW, x1 = 0, y0 = BH, y1 = 0;
    while (st.length) {
      const qq = st.pop(); n++; const x = qq % BW, y = (qq / BW) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= BW || ny >= BH) continue; const r = ny * BW + nx; if (m[r] && !seen[r]) { seen[r] = 1; st.push(r); } }
    }
    if (n >= 36 && n / ((x1 - x0 + 1) * (y1 - y0 + 1)) >= 0.6 && x1 - x0 >= 5 && y1 - y0 >= 5) return [x0 * 8, y0 * 8, (x1 + 1) * 8, (y1 + 1) * 8];
  }
  return null;
}

const phaseOf = (t) => phases.find(([, a, b]) => t >= a && t <= b)?.[0] ?? '-';
const rows = [];
let prev = null;
const B = [];
for (const fr of frames) B.push(await blocks(fr.data));
for (let i = 0; i < frames.length; i++) {
  const fr = frames[i];
  const f = await gray(fr.data);
  const R = near(fr.t);
  const row = { i, t: fr.t, phase: phaseOf(fr.t), dark: null, soft: [], pins: null, blob: null };
  if (i > 0 && i < frames.length - 1) row.dark = darkBox(B[i - 1], B[i], B[i + 1]);
  // a hover tooltip that appears for one frame under a moving pointer is a real dark card, not a compositing box
  // (any tooltip rect logged within 150 ms: it can show and hide between two samples)
  const overTip = (d) => rects.some((x) => Math.abs(x.t - fr.t) <= 0.15 && x.tips?.some(([x0, y0, w, h]) =>
    d[0] < x0 + w + 8 && d[2] > x0 - 8 && d[1] < y0 + h + 8 && d[3] > y0 - 8));
  if (row.dark && overTip(row.dark)) { row.tip = row.dark; row.dark = null; }
  // pins: inner ring vs outer ring
  if (R?.chips?.length) {
    const d = R.chips.map(([x, y, w, h]) => {
      const ring = (p) => {
        const outer = meanIn(f, x - p - 16, y - p - 16, x + w + p + 16, y + h + p + 16);
        const inner = meanIn(f, x - p, y - p, x + w + p, y + h + p);
        const aOut = (w + 2 * p + 32) * (h + 2 * p + 32), aIn = (w + 2 * p) * (h + 2 * p);
        return outer == null || inner == null ? null : (outer * aOut - inner * aIn) / (aOut - aIn);
      };
      const r1 = ring(0), r2 = ring(16);
      return r1 != null && r2 != null ? r2 - r1 : 0;           // > 0: the ring next to the chip is darker
    });
    row.pins = +Math.max(...d).toFixed(1);
  }
  // grey smudges: inside each glass card, 16 px blocks with no detail (no text, low Laplacian variance) that are
  // brighter than the card's median block: a blurred bright patch in the glass
  if (R?.cards?.length) {
    let worst = 0, where = null;
    for (const [x, y, w, h] of R.cards) {
      if (y < 0 || y + h > f.h || x < 0 || x + w > f.w || w < 64 || h < 64) continue;
      const vals = [];
      for (let by = y + 8; by + 16 <= y + h - 8; by += 16) for (let bx = x + 8; bx + 16 <= x + w - 8; bx += 16) {
        const m = meanIn(f, bx, by, bx + 16, by + 16);
        const sh = sharpness(f, [bx - 4, by - 4, 24, 24]) ?? 0;
        vals.push({ m, sh, bx, by });
      }
      if (vals.length < 8) continue;
      const med = [...vals].map((v) => v.m).sort((a, b) => a - b)[(vals.length / 2) | 0];
      for (const v of vals) if (v.sh < 40 && v.m - med > worst) { worst = v.m - med; where = [v.bx, v.by]; }
    }
    row.blob = +worst.toFixed(1);
    row.blobAt = where;
  }
  // soft: still cards losing sharpness
  if (prev && R && prev.R && row.phase !== 'tabs') {   // tab switches fade panels on purpose
    for (const rc of R.cards) {
      if (!prev.R.cards.some((p) => Math.abs(p[0] - rc[0]) <= 0.5 && Math.abs(p[1] - rc[1]) <= 0.5 && p[2] === rc[2] && p[3] === rc[3])) continue;
      if (rc[1] < 0 || rc[1] + rc[3] > f.h || rc[3] < 60) continue;
      const a = sharpness(prev.f, rc), b = sharpness(f, rc);
      if (a && b != null && a > 30 && b < a * 0.6) row.soft.push({ rect: rc, from: Math.round(a), to: Math.round(b) });
    }
  }
  rows.push(row);
  prev = { f, R };
}

const by = (ph) => rows.filter((r) => ph === 'all' || r.phase === ph);
const summary = {
  flag: FLAG || 'none', theme: THEME, frames: frames.length, tabsReady,
  dark: rows.filter((r) => r.dark).length,
  soft: rows.filter((r) => r.soft.length >= 2).length,
  softScroll: by('scroll').filter((r) => r.soft.length >= 2).length,
  pinHalo: +(Math.max(0, ...rows.map((r) => r.pins ?? 0))).toFixed(1),
  pinHaloMedian: (() => { const v = rows.map((r) => r.pins).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[(v.length / 2) | 0] : null; })(),
  blobMax: +(Math.max(0, ...rows.map((r) => r.blob ?? 0))).toFixed(1),
  blobMedian: (() => { const v = rows.map((r) => r.blob).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[(v.length / 2) | 0] : null; })(),
  frameMs: ft.length ? { avg: +(ft.reduce((a, b) => a + b, 0) / ft.length).toFixed(1), p95: +[...ft].sort((a, b) => a - b)[Math.floor(ft.length * 0.95)].toFixed(1), over20: ft.filter((x) => x > 20).length } : null,
  errors: errors.length,
};
if (OUT) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `rows-${FLAG || 'none'}-${THEME}.json`), JSON.stringify({ summary, phases, rows }));
  const flagged = rows.filter((r) => r.dark || r.soft.length >= 2).slice(0, 8);
  for (const r of flagged) writeFileSync(join(OUT, `${FLAG || 'none'}-${THEME}-${r.phase}-${r.i}.jpg`), Buffer.from(frames[r.i].data, 'base64'));
  // a few reference frames per phase
  for (const ph of ['idle', 'hover', 'scroll', 'tabs']) {
    const rs = by(ph); if (!rs.length) continue;
    const r = rs[(rs.length / 2) | 0];
    writeFileSync(join(OUT, `${FLAG || 'none'}-${THEME}-${ph}-mid.jpg`), Buffer.from(frames[r.i].data, 'base64'));
  }
}
console.log(JSON.stringify(summary));

// Spec 5B Part A in real Safari: the black and grey boxes are WebKit-only. Frames are Safari's composited window
// (Safari#capture, ~5 per second: what WebKit's compositor actually shows), cropped to the page.
//   safaridriver -p 4445 &   node e2e/blackbox-safari.mjs [--out <dir>] [--flags none,noglass,...] [--theme dark|light]
// The repro (spec A1) at 1440 x 780, the largest viewport that fits this display under Safari's toolbar:
//   idle · hover each pin label · scroll top -> bottom -> top twice · Cockpit <-> Signature lab twice
// Per frame, with the page's own rects:
//   smudge  brightest detail-free 16 px patch inside a glass card, above that card's median (grey blob)
//   tile    darkest detail-free 16 px patch inside a glass card, below that card's median (black tile)
//   halo    how much darker the 16 px ring around a pin chip is than the ring 16-32 px out (dark patch)
//   soft    while scrolling: the cards' text sharpness against the idle median (the page going soft)
// A frame counts as an artefact when smudge > 14, tile > 14, halo > 8 or soft < 0.6.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { Safari } from './safari.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const OUT = arg('out', null);
const THEME = arg('theme', 'dark');
const FLAGS = arg('flags', 'none,noglass,noblobs,nofilter,nocanvas,always,nopins,nomask,noanim').split(',');
const BASE = arg('base', 'http://localhost:5173');
const LIMIT = { smudge: 14, tile: 14, halo: 8, soft: 0.6 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function gray(png) {
  const img = sharp(png);
  const { width, height } = await img.metadata();
  return { g: await img.greyscale().raw().toBuffer(), w: width, h: height, k: width / 1440 };
}
function meanIn(f, x0, y0, x1, y1) {
  let s = 0, n = 0;
  const X0 = Math.max(0, Math.round(x0 * f.k)), Y0 = Math.max(0, Math.round(y0 * f.k)), X1 = Math.min(f.w, Math.round(x1 * f.k)), Y1 = Math.min(f.h, Math.round(y1 * f.k));
  for (let y = Y0; y < Y1; y += 2) for (let x = X0; x < X1; x += 2) { s += f.g[y * f.w + x]; n++; }
  return n ? s / n : null;
}
function lap(f, x, y, w, h) {
  const X0 = Math.max(1, Math.round(x * f.k)), Y0 = Math.max(1, Math.round(y * f.k)), X1 = Math.min(f.w - 1, Math.round((x + w) * f.k)), Y1 = Math.min(f.h - 1, Math.round((y + h) * f.k));
  let s = 0, s2 = 0, n = 0;
  for (let yy = Y0; yy < Y1; yy++) for (let xx = X0; xx < X1; xx++) { const i = yy * f.w + xx; const l = 4 * f.g[i] - f.g[i - 1] - f.g[i + 1] - f.g[i - f.w] - f.g[i + f.w]; s += l; s2 += l * l; n++; }
  return n ? s2 / n - (s / n) ** 2 : 0;
}
const inView = (f, [x, y, w, h]) => y >= 0 && x >= 0 && (y + h) * f.k <= f.h && w >= 64 && h >= 64;
function glassPatches(f, cards) {
  let up = 0, down = 0, upAt = null, downAt = null;
  for (const c of cards) {
    if (!inView(f, c)) continue;
    const [x, y, w, h] = c;
    const vals = [];
    for (let by = y + 8; by + 16 <= y + h - 8; by += 16) for (let bx = x + 8; bx + 16 <= x + w - 8; bx += 16) vals.push({ m: meanIn(f, bx, by, bx + 16, by + 16), sh: lap(f, bx - 4, by - 4, 24, 24), bx, by });
    if (vals.length < 8) continue;
    const med = vals.map((v) => v.m).sort((a, b) => a - b)[(vals.length / 2) | 0];
    for (const v of vals) {
      if (v.sh >= 40) continue;                                   // text and lines are not patches
      if (v.m - med > up) { up = v.m - med; upAt = [v.bx, v.by]; }
      if (med - v.m > down) { down = med - v.m; downAt = [v.bx, v.by]; }
    }
  }
  return { smudge: +up.toFixed(1), smudgeAt: upAt, tile: +down.toFixed(1), tileAt: downAt };
}
function halo(f, chips) {
  let worst = 0;
  for (const [x, y, w, h] of chips) {
    const ring = (p, q) => {
      const o = meanIn(f, x - q, y - q, x + w + q, y + h + q), i = meanIn(f, x - p, y - p, x + w + p, y + h + p);
      const aO = (w + 2 * q) * (h + 2 * q), aI = (w + 2 * p) * (h + 2 * p);
      return o == null || i == null ? null : (o * aO - i * aI) / (aO - aI);
    };
    const near = ring(0, 16), far = ring(16, 32);
    if (near != null && far != null) worst = Math.max(worst, far - near);
  }
  return +worst.toFixed(1);
}
const cardSharp = (f, cards) => { const v = cards.filter((c) => inView(f, c)).map(([x, y, w, h]) => lap(f, x + 6, y + 6, w - 12, h - 12)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

const RECTS = `const pick = (sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
  return { cards: pick('.main > .content:not(.leaving) .glass, .main > .content:not(.leaving) .panel'), chips: pick('.car-chip'), page: document.documentElement.dataset.page };`;

const s = await Safari.open({ viewport: [1440, 780] });
const results = [];
try {
  await s.go(`${BASE}/dashboard?page=signatures`);
  await s.exec(`localStorage.setItem('ap-theme', '${THEME}')`);
  for (const flag of FLAGS) {
    await s.go(`${BASE}/dashboard?page=signatures${flag === 'none' ? '' : `&${flag}`}`);
    await wait(6500);
    const frames = [];
    const grab = async (phase) => { const png = await s.capture(); const R = await s.exec(RECTS); frames.push({ phase, png, R, f: await gray(png) }); };
    // 1 idle
    for (let t0 = Date.now(); Date.now() - t0 < 8000;) await grab('idle');
    // 2 hover each pin label
    const chips = (await s.exec(RECTS)).chips;
    for (const [x, y, w, h] of chips) { await s.move(x + w / 2, y + h / 2); for (let k = 0; k < 4; k++) await grab('hover'); }
    await s.move(4, 700);
    // 3 scroll top -> bottom -> top, twice (wheel input: WebKit's own scrolling path)
    for (let pass = 0; pass < 2; pass++) for (const dir of [1, -1]) for (let k = 0; k < 14; k++) { await s.wheel(720, 420, dir * 140); await grab('scroll'); }
    // 4 Cockpit <-> Signature lab, twice
    for (let r = 0; r < 2; r++) for (const n of ['Cockpit', 'Signature lab']) {
      await s.exec(`document.querySelector('.rail nav button[aria-label="${n}"]').click()`);
      for (let k = 0; k < 8; k++) await grab('tabs');
    }
    // measure
    const idleSharp = frames.filter((x) => x.phase === 'idle').map((x) => cardSharp(x.f, x.R.cards)).filter((v) => v != null).sort((a, b) => a - b);
    const ref = idleSharp[(idleSharp.length / 2) | 0];
    const rows = frames.map((x, i) => {
      const g = glassPatches(x.f, x.R.cards);
      const soft = x.phase === 'scroll' && ref ? +((cardSharp(x.f, x.R.cards) ?? ref) / ref).toFixed(2) : null;
      const hl = x.R.page === 'signatures' ? halo(x.f, x.R.chips) : 0;
      const bad = g.smudge > LIMIT.smudge || g.tile > LIMIT.tile || hl > LIMIT.halo || (soft != null && soft < LIMIT.soft);
      return { i, phase: x.phase, ...g, halo: hl, soft, bad };
    });
    const count = (fn) => rows.filter(fn).length;
    const row = {
      flag, theme: THEME, frames: rows.length,
      greyBlob: count((r) => r.smudge > LIMIT.smudge), darkTile: count((r) => r.tile > LIMIT.tile), pinHalo: count((r) => r.halo > LIMIT.halo),
      softScroll: count((r) => r.soft != null && r.soft < LIMIT.soft),
      maxSmudge: Math.max(...rows.map((r) => r.smudge)), maxTile: Math.max(...rows.map((r) => r.tile)), maxHalo: Math.max(...rows.map((r) => r.halo)),
      minSoft: Math.min(...rows.filter((r) => r.soft != null).map((r) => r.soft), 9),
    };
    results.push(row);
    console.log(JSON.stringify(row));
    if (OUT) {
      const dir = join(OUT, `${THEME}-${flag}`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'rows.json'), JSON.stringify(rows));
      const worst = rows.filter((r) => r.bad).sort((a, b) => (b.smudge + b.tile + b.halo * 2) - (a.smudge + a.tile + a.halo * 2)).slice(0, 4);
      for (const r of worst) writeFileSync(join(dir, `${r.phase}-${r.i}.png`), frames[r.i].png);
      for (const ph of ['idle', 'hover', 'scroll', 'tabs']) { const fr = frames.find((x) => x.phase === ph); if (fr) writeFileSync(join(dir, `ref-${ph}.png`), fr.png); }
    }
  }
} finally { await s.quit(); }
if (OUT) writeFileSync(join(OUT, `results-${THEME}.json`), JSON.stringify(results, null, 1));

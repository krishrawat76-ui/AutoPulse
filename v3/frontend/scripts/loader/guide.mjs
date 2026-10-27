// Dev tool: builds the pen's guide path from the glyphs' own skeleton (no hand-typed coordinates).
//   node scripts/loader/glyphs.mjs && node scripts/loader/guide.mjs [--debug]
// 1. all glyphs are drawn together (2000 px wide), thinned (Zhang-Suen) to a one-pixel centreline;
// 2. a walker follows it the way a hand would: it keeps its heading through junctions (the smoothest
//    continuation), lifts the pen at dead ends and restarts at the leftmost loose end;
// 3. the A's crossbar and the t's cross are held back and written last, then the underline flourish;
// 4. strokes are smoothed, turned into cubic Beziers and written to src/landing/signature.js together
//    with the mask width that covers every glyph pixel.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { thin } from './skeleton.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEBUG = process.argv.includes('--debug');
const g = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/loader/glyphs.json'), 'utf8'));
const [VX, VY, VW, VH] = g.viewBox;
const RW = 2000;
const SCALE = RW / VW;
const RH = Math.round(VH * SCALE);
const toUnits = ([x, y]) => [x / SCALE + VX, y / SCALE + VY];

// Written after the rest ("then back for the A's crossbar and the t-cross"), source pixels: [x0, y0, x1, y1]
const DEFER = [
  { half: 6, line: [[352, 372], [500, 368], [650, 356], [700, 355]] }, // the A's crossbar
  { half: 7, line: [[790, 240], [880, 226], [970, 213], [1075, 210], [1190, 212]] }, // the t's cross
];
// Which loose end starts each pen-down after the first, from the left: prefer the leftmost end
const STEP = 5; // resampling step in px
const SPUR = 10; // loose pixels shorter than this, already under the pen, are not a stroke
const BRIDGE = 22; // how far the pen may run straight over ground it already covered

// 1. raster + skeleton -------------------------------------------------------------
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${g.viewBox.join(' ')}" width="${RW}" height="${RH}"><rect x="${VX}" y="${VY}" width="${VW}" height="${VH}" fill="#000"/>${g.glyphs.map((p) => `<path d="${p.d}" fill="#fff"/>`).join('')}</svg>`;
const { data } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
const fill = new Uint8Array(RW * RH);
for (let i = 0; i < fill.length; i++) fill[i] = data[i] > 127 ? 1 : 0;
const S = fill.slice();
thin(S, RW, RH);
const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const ix = (x, y) => y * RW + x;
const near = (x, y, r) => {
  for (let i = 0; i < r.line.length - 1; i++) {
    const [ax, ay] = r.line[i], [bx, by] = r.line[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) <= r.half) return true;
  }
  return false;
};
const inDefer = (x, y, rs) => rs.some((r) => near(x, y, r));
const held = new Uint8Array(RW * RH);
for (let y = 1; y < RH - 1; y++) for (let x = 1; x < RW - 1; x++) if (S[ix(x, y)] && inDefer(x, y, DEFER)) { held[ix(x, y)] = 1; }
const deg = (x, y, arr) => { let n = 0; for (const [dx, dy] of N8) if (arr[ix(x + dx, y + dy)]) n++; return n; };

// 2. the walker ------------------------------------------------------------------
const V = new Uint8Array(RW * RH); // pixels the pen has been over
const live = new Uint8Array(RW * RH); // pixels the pen may still go to
for (let i = 0; i < live.length; i++) live[i] = S[i] && !held[i] ? 1 : 0;

function walk(sx, sy, mask) {
  const pts = [[sx, sy]];
  V[ix(sx, sy)] = 1;
  let [x, y] = [sx, sy];
  for (;;) {
    const back = pts[Math.max(0, pts.length - 7)];
    let hx = x - back[0], hy = y - back[1];
    const hl = Math.hypot(hx, hy);
    if (hl > 0) { hx /= hl; hy /= hl; }
    let best = null, bs = -2;
    for (const [dx, dy] of N8) {
      const nx = x + dx, ny = y + dy;
      if (!mask[ix(nx, ny)] || V[ix(nx, ny)]) continue;
      const sc = hl > 0 ? (dx * hx + dy * hy) / Math.hypot(dx, dy) : 0;
      if (sc > bs) { bs = sc; best = [nx, ny]; }
    }
    if (best && bs > -0.4) { [x, y] = best; V[ix(x, y)] = 1; pts.push([x, y]); continue; }
    // dead end: run straight on over ground already covered (a crossing) and pick up beyond it
    let found = null;
    if (hl > 0) {
      for (let k = 3; k <= BRIDGE && !found; k++) {
        const qx = Math.round(x + hx * k), qy = Math.round(y + hy * k);
        for (let oy = -2; oy <= 2 && !found; oy++) for (let ox = -2; ox <= 2 && !found; ox++) {
          if (mask[ix(qx + ox, qy + oy)] && !V[ix(qx + ox, qy + oy)]) found = [qx + ox, qy + oy];
        }
      }
    }
    if (!found) break;
    [x, y] = found; V[ix(x, y)] = 1; pts.push([x, y]);
  }
  return pts;
}

// the pen's reach: pixels within `r` of a drawn stroke
function covered(strokes, r) {
  const c = new Uint8Array(RW * RH);
  for (const pts of strokes) for (const [px, py] of pts) {
    for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) if (ox * ox + oy * oy <= r * r) c[ix(px + ox, py + oy)] = 1;
  }
  return c;
}

function pickStart(mask) {
  // the leftmost unvisited loose end (a pixel with one neighbour); else the leftmost unvisited pixel
  let bestEnd = null, bestAny = null;
  for (let x = 1; x < RW - 1; x++) {
    for (let y = 1; y < RH - 1; y++) {
      if (!mask[ix(x, y)] || V[ix(x, y)]) continue;
      if (!bestAny) bestAny = [x, y];
      if (!bestEnd && deg(x, y, mask) <= 1) bestEnd = [x, y];
    }
    if (bestEnd) break;
  }
  return bestEnd || bestAny;
}

const strokes = [];
const phase = []; // 0 = main writing, 1 = the crossbars, 2 = fix-ups
function writeAll(mask, ph) {
  for (;;) {
    const s = pickStart(mask);
    if (!s) break;
    const pts = walk(s[0], s[1], mask);
    // a short stroke already under the pen is a spur of the thinning, not writing
    const cov = covered(strokes, 20);
    if (pts.length < SPUR * 6 && pts.every(([x, y]) => cov[ix(x, y)])) continue;
    strokes.push(pts);
    phase.push(ph);
  }
}
writeAll(live, 0);
// the held-back crossbars: written from their left end
const heldMask = new Uint8Array(RW * RH);
for (let i = 0; i < heldMask.length; i++) heldMask[i] = held[i];
for (const r of DEFER) {
  const m = new Uint8Array(RW * RH);
  for (let y = 1; y < RH - 1; y++) for (let x = 1; x < RW - 1; x++) if (held[ix(x, y)] && !V[ix(x, y)] && near(x, y, r)) m[ix(x, y)] = 1;
  writeAll(m, 1);
}
// anything left of the skeleton that the pen has not reached (and is not just a spur)
{
  const cov = covered(strokes, 14);
  const rest = new Uint8Array(RW * RH);
  let n = 0;
  for (let i = 0; i < rest.length; i++) if (S[i] && !V[i] && !cov[i]) { rest[i] = 1; n++; }
  if (n) { console.log('fix-up pixels', n); writeAll(rest, 2); }
}

// 2b. stitch: a stroke that ends where the next begins is one stroke; stubs lying under another stroke go
const JOIN = 60;
function stubs() {
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (strokes[i].length >= 60) continue;
    const others = strokes.filter((_, k) => k !== i);
    const c = covered(others, 20);
    if (strokes[i].every(([x, y]) => c[ix(x, y)])) { strokes.splice(i, 1); phase.splice(i, 1); }
  }
}
stubs();
function stitch() {
  const out = [], ph = [];
  const rem = strokes.map((s, i) => ({ s, p: phase[i] }));
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  while (rem.length) {
    let cur = rem.shift();
    for (;;) {
      const end = cur.s[cur.s.length - 1];
      let bi = -1, bd = JOIN + 1, rev = false;
      rem.forEach((r, i) => {
        if (r.p !== cur.p) return;
        const a = d(end, r.s[0]), b = d(end, r.s[r.s.length - 1]);
        if (a < bd) { bd = a; bi = i; rev = false; }
        if (b < bd) { bd = b; bi = i; rev = true; }
      });
      if (bi < 0) break;
      const nx = rem.splice(bi, 1)[0];
      cur = { s: cur.s.concat(rev ? nx.s.slice().reverse() : nx.s), p: cur.p };
    }
    out.push(cur.s); ph.push(cur.p);
  }
  strokes.length = 0; phase.length = 0;
  out.forEach((s, i) => { strokes.push(s); phase.push(ph[i]); });
}
stitch();
{
  // written left to right: a stroke that runs right-to-left is turned round, then by where each pen-down starts
  strokes.forEach((s, i) => { if (phase[i] === 0 && s[s.length - 1][0] < s[0][0] - 150) s.reverse(); });
  const order = strokes.map((s, i) => i).sort((a, b) => phase[a] - phase[b] || strokes[a][0][0] - strokes[b][0][0]);
  const ss = order.map((i) => strokes[i]), pp = order.map((i) => phase[i]);
  strokes.length = 0; phase.length = 0;
  ss.forEach((s, i) => { strokes.push(s); phase.push(pp[i]); });
}

// 3. smooth, resample, Beziers ------------------------------------------------
function resample(pts, step) {
  const out = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    acc += d;
    if (acc >= step) { out.push(pts[i]); acc = 0; }
  }
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out;
}
function smooth(pts, passes) {
  let p = pts.map((q) => q.slice());
  for (let k = 0; k < passes; k++) {
    const n = p.map((q) => q.slice());
    for (let i = 1; i < p.length - 1; i++) { n[i][0] = (p[i - 1][0] + 2 * p[i][0] + p[i + 1][0]) / 4; n[i][1] = (p[i - 1][1] + 2 * p[i][1] + p[i + 1][1]) / 4; }
    p = n;
  }
  return p;
}
const f = (v) => Math.round(v);
function bezier(pts) {
  // Catmull-Rom through the points, as cubic Beziers (in view-box units)
  const u = pts.map(toUnits);
  let d = `M${f(u[0][0])} ${f(u[0][1])}`;
  for (let i = 0; i < u.length - 1; i++) {
    const p0 = u[Math.max(0, i - 1)], p1 = u[i], p2 = u[i + 1], p3 = u[Math.min(u.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}
function rdp(pts, tol) {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1];
  const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
  let md = 0, mi = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / l;
    if (d > md) { md = d; mi = i; }
  }
  if (md <= tol) return [pts[0], pts[pts.length - 1]];
  return rdp(pts.slice(0, mi + 1), tol).slice(0, -1).concat(rdp(pts.slice(mi), tol));
}
// dense: the smoothed centreline (timing is read from it); guide: its few key points (the Beziers go through them)
const dense = strokes.map((pts) => smooth(resample(pts, STEP), 4));
const guide = dense.map((pts) => rdp(pts, 1.6));
// the curve the Beziers draw, sampled (Catmull-Rom), for the coverage check
function sampled(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < 8; k++) {
      const t = k / 8, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Time weights: straights x0.8, tight turns x1.3 (per ~60 px chunk of the stroke)
function chunks(pts) {
  const out = [];
  const per = Math.round(60 / STEP);
  for (let i = 0; i < pts.length - 1; i += per) {
    const seg = pts.slice(i, Math.min(pts.length, i + per + 1));
    let len = 0, turn = 0;
    for (let k = 1; k < seg.length; k++) len += Math.hypot(seg[k][0] - seg[k - 1][0], seg[k][1] - seg[k - 1][1]);
    for (let k = 1; k < seg.length - 1; k++) {
      const a1 = Math.atan2(seg[k][1] - seg[k - 1][1], seg[k][0] - seg[k - 1][0]);
      const a2 = Math.atan2(seg[k + 1][1] - seg[k][1], seg[k + 1][0] - seg[k][0]);
      let da = Math.abs(a2 - a1); if (da > Math.PI) da = 2 * Math.PI - da;
      turn += da;
    }
    out.push({ len, w: turn / Math.max(len, 1) > 0.012 ? 1.3 : 0.8 });
  }
  return out;
}

// 4. underline flourish (not part of the font): a thin tapering sweep from under the A to past the e
const FL = { from: [40, 536], c1: [600, 556], c2: [1500, 548], to: [1985, 440] };
const bez = (t) => {
  const m = 1 - t;
  return [0, 1].map((k) => m * m * m * FL.from[k] + 3 * m * m * t * FL.c1[k] + 3 * m * t * t * FL.c2[k] + t * t * t * FL.to[k]);
};
const flGuide = [];
for (let i = 0; i <= 60; i++) flGuide.push(bez(i / 60));

// 5. mask width: the smallest pen width that covers every glyph pixel
async function coverage(width) {
  const poly = (pts) => `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="${RW}" height="${RH}"><rect width="100%" height="100%" fill="#000"/>${guide.map((g2) => poly(sampled(g2))).join('')}</svg>`;
  const r = await sharp(Buffer.from(s)).greyscale().raw().toBuffer();
  let miss = 0;
  for (let i = 0; i < fill.length; i++) if (fill[i] && r[i] < 128) miss++;
  return miss;
}
let width = 12, miss = await coverage(width);
while (miss > 0 && width < 120) { width += 2; miss = await coverage(width); }
strokes.forEach((s, i) => console.log(i + 1, 'ph' + phase[i], 'len', s.length, 'from', s[0].join(','), 'to', s[s.length - 1].join(',')));
console.log('strokes', strokes.length, 'phases', phase.join(''), 'mask width px', width, 'uncovered', miss);

// 6. write src/landing/signature.js --------------------------------------------------
const EXTRA_BOTTOM = 40; // room for the flourish under the letters
const FL_MAX = 15; // the flourish is as thin as the script's hairlines (view-box units)
function flourishShape() {
  const pts = flGuide.map(toUnits);
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const t = i / (pts.length - 1);
    const w = (FL_MAX / 2) * Math.min(1, t / 0.12) * Math.pow(1 - t, 0.9);
    L.push([pts[i][0] - (dy / l) * w, pts[i][1] + (dx / l) * w]);
    R.push([pts[i][0] + (dy / l) * w, pts[i][1] - (dx / l) * w]);
  }
  const all = L.concat(R.reverse());
  return `M${all.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}Z`;
}
const lenOf = (pts) => pts.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
const STROKES = guide.map((pts, i) => ({
  d: bezier(pts),
  phase: phase[i],
  from: toUnits(pts[0]).map(f),
  to: toUnits(pts[pts.length - 1]).map(f),
  len: f(lenOf(dense[i]) / SCALE),
  chunks: chunks(dense[i]).map((c) =>  [f(c.len / SCALE), c.w]),
}));
const sig = {
  FONT_NAME: g.font,
  TEXT: g.text,
  VIEWBOX: [VX, VY, VW, VH + EXTRA_BOTTOM],
  GLYPHS: g.glyphs.map((p) => p.d),
  STROKES,
  MASK_WIDTH: f((width + 10) / SCALE),
  FLOURISH: { d: flourishShape(), guide: bezier(flGuide), len: f(lenOf(flGuide) / SCALE), maskWidth: FL_MAX * 1.6 },
};
const header = `// Generated by scripts/loader/glyphs.mjs + guide.mjs (font: ${g.font}, SIL OFL 1.1). Do not edit by hand.\n// GLYPHS: the filled letters. STROKES: the pen's guide, in writing order (one per pen-down); phase 0 is the\n// writing, 1 the A's crossbar and the t's cross. FLOURISH: the underline (a filled taper and its spine).\n`;
fs.writeFileSync(path.join(ROOT, 'src/landing/signature.js'), header + Object.entries(sig).map(([k, v]) => `export const ${k} = ${JSON.stringify(v)};\n`).join(''));
console.log('wrote src/landing/signature.js', fs.statSync(path.join(ROOT, 'src/landing/signature.js')).size, 'bytes');
if (DEBUG) {
  const cols = ['#ff5a5a', '#5ad1ff', '#ffd24a', '#7dff7d', '#d98cff', '#ff9a3c'];
  let ov = '';
  dense.forEach((pts, i) => {
    ov += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${cols[i % 6]}" stroke-width="3"/>`;
    ov += `<circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="7" fill="${cols[i % 6]}"/><text x="${pts[0][0] + 9}" y="${pts[0][1] - 8}" font-size="26" fill="#fff" font-family="sans-serif">${i + 1}</text>`;
    const e = pts[pts.length - 1];
    ov += `<rect x="${e[0] - 5}" y="${e[1] - 5}" width="10" height="10" fill="${cols[i % 6]}"/>`;
  });
  const dim = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${g.viewBox.join(' ')}" width="${RW}" height="${RH}"><rect x="${VX}" y="${VY}" width="${VW}" height="${VH}" fill="#111"/>${g.glyphs.map((p) => `<path d="${p.d}" fill="#2c2c34"/>`).join('')}</svg>`;
  const base = await sharp(Buffer.from(dim)).png().toBuffer();
  await sharp(base).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${RW}" height="${RH}">${ov}</svg>`) }]).png().toFile(path.join(ROOT, 'docs/loader/_guide-debug.png'));
}





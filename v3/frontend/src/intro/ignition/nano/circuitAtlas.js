// Spec 5F add-on 2 §3: the cubes' side faces (ref-5f-02-circuit-cube.png): dark smoky metal, a lighter metal frame with
// a bevel highlight top-left, and glowing right-angle circuit traces with round pads, vias and dead ends. Drawn once at
// startup: 8 variants of 256 px in one 1024 x 512 canvas; the metal in RGB, the trace mask in alpha (the shader tints
// only the traces with the health colour). Seeded: the same atlas every run.
import * as THREE from 'three';
import { rng } from './planCore.js';

export const ATLAS = { cols: 4, rows: 2, cell: 256 };

/** One variant into ctx (metal) and mask (traces, white on black), at (x0, y0). */
function variant(metal, mask, x0, y0, R) {
  const S = ATLAS.cell, F = Math.round(S * 0.07);
  // dark smoky metal: a soft diagonal gradient and grain
  const g = metal.createLinearGradient(x0, y0, x0 + S, y0 + S);
  g.addColorStop(0, '#1c1e22'); g.addColorStop(0.55, '#121316'); g.addColorStop(1, '#0b0c0e');
  metal.fillStyle = g;
  metal.fillRect(x0, y0, S, S);
  const img = metal.getImageData(x0, y0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (R() - 0.5) * 14;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  metal.putImageData(img, x0, y0);
  // a few faint smoky blotches
  for (let k = 0; k < 5; k++) {
    const cx = x0 + F + R() * (S - 2 * F), cy = y0 + F + R() * (S - 2 * F), r = 20 + R() * 60;
    const b = metal.createRadialGradient(cx, cy, 0, cx, cy, r);
    b.addColorStop(0, 'rgba(60,62,68,0.18)'); b.addColorStop(1, 'rgba(60,62,68,0)');
    metal.fillStyle = b;
    metal.fillRect(x0, y0, S, S);
  }
  // the lighter frame, its bevel lit top-left and shaded bottom-right
  metal.lineWidth = F;
  metal.strokeStyle = '#4a4d54';
  metal.strokeRect(x0 + F / 2, y0 + F / 2, S - F, S - F);
  metal.lineWidth = 2;
  metal.strokeStyle = 'rgba(210,214,222,0.55)';
  metal.beginPath(); metal.moveTo(x0 + 1, y0 + S - 1); metal.lineTo(x0 + 1, y0 + 1); metal.lineTo(x0 + S - 1, y0 + 1); metal.stroke();
  metal.strokeStyle = 'rgba(0,0,0,0.6)';
  metal.beginPath(); metal.moveTo(x0 + S - 1, y0 + 1); metal.lineTo(x0 + S - 1, y0 + S - 1); metal.lineTo(x0 + 1, y0 + S - 1); metal.stroke();
  metal.strokeStyle = 'rgba(0,0,0,0.5)';
  metal.lineWidth = 1.5;
  metal.strokeRect(x0 + F, y0 + F, S - 2 * F, S - 2 * F);

  // the traces: right-angle polylines on a coarse grid inside the frame, pads at the ends, vias on some bends. (Look-dev,
  // step 2: a cube is ~15-25 px on screen, so the traces are drawn bold, about a pixel there; finer ones vanished.)
  const inner = F + 14, grid = 32;
  const snap = (v) => Math.round(v / grid) * grid;
  const lo = inner, hi = S - inner;
  const count = 6 + Math.floor(R() * 5);
  mask.strokeStyle = '#fff';
  mask.fillStyle = '#fff';
  mask.lineCap = 'round';
  mask.lineJoin = 'miter';
  for (let t = 0; t < count; t++) {
    let x = snap(lo + R() * (hi - lo)), y = snap(lo + R() * (hi - lo));
    const pts = [[x, y]];
    let horiz = R() < 0.5;
    const turns = 1 + Math.floor(R() * 4);
    for (let k = 0; k < turns; k++) {
      const len = grid * (2 + Math.floor(R() * 6)) * (R() < 0.5 ? -1 : 1);
      if (horiz) x = Math.max(lo, Math.min(hi, x + len)); else y = Math.max(lo, Math.min(hi, y + len));
      pts.push([x, y]);
      horiz = !horiz;
    }
    mask.lineWidth = R() < 0.5 ? 9 : 12;
    mask.beginPath();
    pts.forEach(([px, py], i) => (i ? mask.lineTo(x0 + px, y0 + py) : mask.moveTo(x0 + px, y0 + py)));
    mask.stroke();
    // round pads at both ends (a dead end sometimes gets none), small vias on some corners
    const pad = (px, py, r) => { mask.beginPath(); mask.arc(x0 + px, y0 + py, r, 0, Math.PI * 2); mask.fill(); };
    pad(pts[0][0], pts[0][1], 14);
    if (R() < 0.75) pad(pts[pts.length - 1][0], pts[pts.length - 1][1], 14);
    for (let k = 1; k < pts.length - 1; k++) {
      if (R() < 0.35) {
        mask.lineWidth = 5;
        mask.beginPath(); mask.arc(x0 + pts[k][0], y0 + pts[k][1], 10, 0, Math.PI * 2); mask.stroke();
      }
    }
  }
}

/** The atlas as a texture (RGB metal, alpha traces). */
export function circuitAtlas(seed = 0x5f02) {
  const W = ATLAS.cols * ATLAS.cell, H = ATLAS.rows * ATLAS.cell;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const metal = c.getContext('2d', { willReadFrequently: true });
  const m = document.createElement('canvas');
  m.width = W; m.height = H;
  const mask = m.getContext('2d', { willReadFrequently: true });
  mask.fillStyle = '#000';
  mask.fillRect(0, 0, W, H);
  const R = rng(seed);
  for (let r = 0; r < ATLAS.rows; r++) for (let q = 0; q < ATLAS.cols; q++) variant(metal, mask, q * ATLAS.cell, r * ATLAS.cell, R);
  // the traces' mask into the alpha channel
  const a = metal.getImageData(0, 0, W, H), b = mask.getImageData(0, 0, W, H);
  for (let i = 0; i < a.data.length; i += 4) a.data[i + 3] = b.data[i];
  const tex = new THREE.DataTexture(new Uint8Array(a.data.buffer.slice(0)), W, H, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

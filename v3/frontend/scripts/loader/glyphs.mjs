// Dev tool: lays "AutoPulse" out in the signature font and writes the filled glyph outlines
// to scripts/loader/glyphs.json (consumed by skeleton.mjs, which writes src/landing/signature.js).
// Swap the font by changing FONT_FILE / FONT_NAME and re-running both scripts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FONT_NAME = 'Mrs Saint Delafield';
const FONT_FILE = 'node_modules/@fontsource/mrs-saint-delafield/files/mrs-saint-delafield-latin-400-normal.woff';
export const TEXT = 'AutoPulse';
const SIZE = 1000; // font units: one unit per 1/1000 em, so coordinates are small numbers
const PAD = 40;

const buf = fs.readFileSync(path.join(ROOT, FONT_FILE));
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

const glyphs = [];
let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
font.forEachGlyph(TEXT, 0, 0, SIZE, { kerning: true }, (glyph, x, y, size) => {
  const p = glyph.getPath(x, y, size);
  const b = p.getBoundingBox();
  if (!isFinite(b.x1)) return;
  x1 = Math.min(x1, b.x1); y1 = Math.min(y1, b.y1); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2);
  glyphs.push({ char: glyph.name, d: p.toPathData(1) });
});
const box = [Math.floor(x1 - PAD), Math.floor(y1 - PAD), Math.ceil(x2 - x1 + 2 * PAD), Math.ceil(y2 - y1 + 2 * PAD)];
fs.writeFileSync(path.join(ROOT, 'scripts/loader/glyphs.json'), JSON.stringify({ font: FONT_NAME, text: TEXT, viewBox: box, glyphs }, null, 1));
console.log('glyphs', glyphs.length, 'viewBox', box.join(' '), 'path bytes', glyphs.reduce((s, g) => s + g.d.length, 0));

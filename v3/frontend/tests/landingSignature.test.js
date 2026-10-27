// Spec 5E: the landing loader's signature. src/landing/signature.js is generated (scripts/loader/); index.html carries
// the same paths inline (scripts/loader/inline.mjs) so the pen can write before any bundle loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as sig from '../src/landing/signature.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the signature spells AutoPulse in nine glyphs, drawn by a few pen-downs', () => {
  assert.equal(sig.TEXT, 'AutoPulse');
  assert.equal(sig.GLYPHS.length, 9);
  assert.ok(sig.STROKES.length >= 8 && sig.STROKES.length <= 20, `${sig.STROKES.length} pen-downs`);
  for (const s of sig.STROKES) {
    assert.match(s.d, /^M[-\d. ]+C/);
    assert.ok(s.len > 0 && s.chunks.length > 0);
    assert.ok(s.chunks.every(([len, w]) => len > 0 && (w === 0.8 || w === 1.3)));
  }
});

test('the writing comes first, then the A crossbar and the t cross', () => {
  const phases = sig.STROKES.map((s) => s.phase);
  assert.deepEqual(phases, [...phases].sort((a, b) => a - b));
  assert.equal(phases.filter((p) => p === 1).length, 2);
  // left to right within the writing
  const w = sig.STROKES.filter((s) => s.phase === 0).map((s) => s.from[0]);
  assert.deepEqual(w, [...w].sort((a, b) => a - b));
});

test('the mask pen is wider than the thinnest stroke it must cover and the flourish is inside the view box', () => {
  assert.ok(sig.MASK_WIDTH > 40 && sig.MASK_WIDTH < 140, `${sig.MASK_WIDTH}`);
  const [, y, , h] = sig.VIEWBOX;
  const ys = [...sig.FLOURISH.d.matchAll(/[ML]-?\d+ (-?\d+)/g)].map((m) => +m[1]);
  assert.ok(Math.max(...ys) <= y + h && Math.min(...ys) >= y);
});

test('index.html carries exactly the generated signature (re-run scripts/loader/inline.mjs after guide.mjs)', () => {
  for (const d of sig.GLYPHS) assert.ok(html.includes(`d="${d}"`), 'a glyph path is missing or stale');
  sig.STROKES.forEach((s, i) => assert.ok(html.includes(`id="tt-s${i}" d="${s.d}"`), `stroke ${i} is missing or stale`));
  assert.ok(html.includes(`d="${sig.FLOURISH.d}"`));
  assert.ok(html.includes(`viewBox="${sig.VIEWBOX.join(' ')}"`));
  assert.ok(html.includes('stroke-width="' + sig.MASK_WIDTH + '"'));
});

test('the loader keeps its counter, its bar and the typeset fallback', () => {
  assert.ok(html.includes('id="tt-pre-count"') && html.includes('id="tt-pre-bar"'));
  assert.ok(html.includes('tt-pre__mark') && html.includes('tt-sigfail'));
  assert.ok(!/Calibrating signatures<\/span>\s*<span class="tt-pre__count"/.test(html), 'the old bottom-left caption is gone');
});

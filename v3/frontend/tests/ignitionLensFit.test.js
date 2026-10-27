// The lamp rig follows the model's own lens: its brow, its bottom, and rings cut only at the top (ref
// Headlight-lamp-light.png).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitLens, housingFor } from '../src/intro/ignition/lensfit.js';

/** A swept lens like the sedan's: 270 wide, its brow sloping down 12 deg towards the car's centre, ~90 tall. */
function sweptLens() {
  const xy = [];
  const slope = Math.tan((12 * Math.PI) / 180);
  for (let x = 0; x <= 270; x += 2) {
    const top = 200 + x * slope, bot = top + 90 - x * 0.05;
    for (let y = top; y <= bot; y += 3) xy.push(x, y);
  }
  return xy;
}

test('finds the lens range, brow and bottom', () => {
  const f = fitLens(sweptLens());
  assert.ok(Math.abs(f.x0 - 0) < 8 && Math.abs(f.x1 - 270) < 8);
  const slope = (f.top[3] - f.top[1]) / (f.top[2] - f.top[0]);
  assert.ok(Math.abs(slope - Math.tan((12 * Math.PI) / 180)) < 0.03, `brow slope ${slope}`);
  assert.ok(f.h > 70 && f.h < 100, `height ${f.h}`);
});

test('the rings are cut only at the top: bottom and sides inside the lens', () => {
  const f = fitLens(sweptLens());
  const yOn = (L, x) => L[1] + ((x - L[0]) * (L[3] - L[1])) / (L[2] - L[0]);
  for (const r of f.rings) {
    assert.ok(r.y - r.r < yOn(f.top, r.x), 'its top rises above the brow: cut');
    assert.ok(r.y + r.r < yOn(f.bot, r.x), 'its bottom stays inside the lens');
    assert.ok(r.x - r.r >= f.x0 && r.x + r.r <= f.x1, 'both sides inside the lens');
  }
  const [a, b] = f.rings;
  assert.ok(b.x - a.x > a.r + b.r, 'a gap between the two rings');
});

test('spec 5D housing: slanted down toward the grille, rings inside it, eyebrow along its top', () => {
  const f = fitLens(sweptLens());
  const { poly, rings, brow } = housingFor(f);
  const [oT, iT, iB, oB] = poly;
  assert.ok(iT[1] > oT[1], 'the top edge slopes down toward the inner end (y grows downward)');
  assert.ok((iB[1] - iT[1]) < 0.55 * (oB[1] - oT[1]), 'the inner end is under half as tall as the outer');
  const topAt = (x) => oT[1] + ((x - oT[0]) * (iT[1] - oT[1])) / (iT[0] - oT[0]);
  const [outer, inner] = rings;
  assert.ok(outer.r > inner.r, 'the outer ring is the larger');
  assert.ok(inner.x - outer.x > outer.r + inner.r, 'a gap between the rings');
  for (const r of rings) {
    assert.ok(r.y - r.r >= topAt(r.x) - 1e-9, 'below the housing top');
    assert.ok(r.x - r.r >= oT[0] && r.x + r.r <= iT[0], 'inside the housing ends');
  }
  assert.ok(brow[0][1] > brow[1][1], 'the eyebrow curves down at the outer end');
  assert.ok(brow[2][0] > brow[1][0] && brow[2][1] > brow[1][1], 'and runs down toward the grille along the top');
});

test('too few points: no fit', () => {
  assert.equal(fitLens([0, 0, 1, 1]), null);
});

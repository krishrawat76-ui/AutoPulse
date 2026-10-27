// The lamp rig follows the model's own lens: its brow, its bottom, and rings cut only at the top and bottom.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitLens } from '../src/intro/ignition/lensfit.js';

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

test('the rings are cut at the top and bottom, never at their sides', () => {
  const f = fitLens(sweptLens());
  const yOn = (L, x) => L[1] + ((x - L[0]) * (L[3] - L[1])) / (L[2] - L[0]);
  for (const r of f.rings) {
    const h = yOn(f.bot, r.x) - yOn(f.top, r.x);
    assert.ok(2 * r.r > h, 'taller than the lens: its top and bottom are cut');
    assert.ok(r.x - r.r >= f.x0 && r.x + r.r <= f.x1, 'both sides inside the lens');
    assert.ok(Math.abs(r.y - (yOn(f.top, r.x) + yOn(f.bot, r.x)) / 2) < 1e-9, 'centred between brow and bottom');
  }
  const [a, b] = f.rings;
  assert.ok(b.x - a.x > a.r + b.r, 'a gap between the two rings');
});

test('too few points: no fit', () => {
  assert.equal(fitLens([0, 0, 1, 1]), null);
});

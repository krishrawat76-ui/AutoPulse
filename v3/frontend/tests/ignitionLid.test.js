// Spec 5A §5: the villain blink's lid follows the spec's table, opens once, and the glare settles to 30 %.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLINK, beamAt, cubicBezier, flareAt, lidAt, lidOffset, litAt, swellAt } from '../src/intro/ignition/lid.js';

const near = (a, b, eps = 1e-3) => Math.abs(a - b) < eps;

test('cubicBezier matches the CSS curve at its ends and is monotone for ease-out', () => {
  const f = cubicBezier(0.16, 1, 0.3, 1);
  assert.equal(f(0), 0);
  assert.equal(f(1), 1);
  let prev = 0;
  for (let x = 0.05; x <= 1; x += 0.05) { const y = f(x); assert.ok(y >= prev - 1e-9); prev = y; }
  assert.ok(f(0.2) > 0.6, 'quick at first');
  assert.ok(near(cubicBezier(0, 0, 1, 1)(0.37), 0.37), 'linear');
});

test('the lid hits the spec table: sliver, hold, open, narrowed glare', () => {
  assert.equal(lidAt(0), 0);
  assert.ok(near(lidAt(0.45), 0.15));
  assert.ok(near(lidAt(0.7), 0.15) && near(lidAt(0.95), 0.15), 'a beat of menace');
  assert.ok(near(lidAt(1.8), 1));
  assert.ok(near(lidAt(BLINK), 0.95));
  assert.ok(near(lidAt(10), 0.95), 'stays narrowed');
});

test('one opening only: the lid never closes again before the glare', () => {
  let prev = 0;
  for (let t = 0; t <= 1.8; t += 0.01) { const l = lidAt(t); assert.ok(l >= prev - 1e-9, `t=${t.toFixed(2)}`); prev = l; }
  for (let t = 1.8; t <= BLINK; t += 0.01) assert.ok(lidAt(t) >= 0.95 - 1e-6);
});

test('the lid edge offsets match the mockup keyframes', () => {
  assert.equal(lidOffset(0), 84);
  assert.ok(near(lidOffset(0.15), 56));
  assert.ok(near(lidOffset(0.95), 4));
  assert.equal(lidOffset(1), -26);
  assert.equal(lidOffset(-1), 84);
  assert.equal(lidOffset(2), -26);
});

test('glare, swell, lit and beams', () => {
  assert.deepEqual(flareAt(1), { a: 0, sx: 0 });
  assert.deepEqual(flareAt(9), { a: 0.3, sx: 0.85 });
  const peak = Math.max(...Array.from({ length: 180 }, (_, i) => flareAt(1.8 + i / 100).a));
  assert.ok(near(peak, 0.9, 0.02));
  assert.equal(swellAt(0.5), 1);
  assert.ok(swellAt(1.375) > 1.2);
  assert.equal(litAt(0), 0.86);
  assert.ok(near(litAt(5), 1));
  assert.equal(beamAt(1), 0);
  assert.ok(near(beamAt(5), 1));
});

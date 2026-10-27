// Spec 5C §4c: the island's spring (400 / 29 / 1) overshoots about 3.5 % once; the neighbours' (320 / 30) is softer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ISLAND, NEIGHBOUR, spring } from '../src/lib/spring.js';

test('the island spring overshoots about 3.5 % and settles', () => {
  assert.ok(ISLAND.overshoot > 0.03 && ISLAND.overshoot < 0.042, `overshoot ${ISLAND.overshoot}`);
  assert.ok(ISLAND.duration > 300 && ISLAND.duration < 800, `duration ${ISLAND.duration}`);
  assert.equal(ISLAND.at(0), 0);
  assert.equal(ISLAND.at(1), 1);
});

test('one visible bounce: after the peak it never dips below 1 by more than 0.5 %', () => {
  let peaked = false, low = 1;
  for (let p = 0; p <= 1; p += 0.002) {
    const v = ISLAND.at(p);
    if (v > 1.01) peaked = true;
    if (peaked) low = Math.min(low, v);
  }
  assert.ok(peaked && low > 0.995, `second dip to ${low}`);
});

test('the neighbours are softer than the island', () => {
  assert.ok(NEIGHBOUR.overshoot < ISLAND.overshoot);
});

test('linear() easing starts at 0 and ends at 1', () => {
  const s = spring({ stiffness: 200, damping: 20 });
  assert.match(s.linear, /^linear\(0, .*, 1\)$/);
});

test('critically and over-damped springs never overshoot', () => {
  assert.ok(spring({ stiffness: 100, damping: 20 }).overshoot <= 1e-9);
  assert.ok(spring({ stiffness: 100, damping: 40 }).overshoot <= 1e-9);
});

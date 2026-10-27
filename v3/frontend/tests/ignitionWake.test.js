// Spec 5A rework: the lamps wake from the bottom (inner ring first), then the car rolls out of the dark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FILL, INNER_DIM, OUTER_DELAY, ROLL, ROLL_AT, approach, cubicBezier, emergeAt, glowAt, innerLevel, ringFill } from '../src/intro/ignition/wake.js';

const near = (a, b, eps = 1e-3) => Math.abs(a - b) < eps;

test('cubicBezier matches the CSS curve at its ends and is monotone', () => {
  const f = cubicBezier(0.42, 0, 0.18, 1);
  assert.equal(f(0), 0);
  assert.equal(f(1), 1);
  let prev = 0;
  for (let x = 0.02; x <= 1; x += 0.02) { const y = f(x); assert.ok(y >= prev - 1e-9); prev = y; }
  assert.ok(near(cubicBezier(0, 0, 1, 1)(0.37), 0.37), 'linear');
});

test('each ring fills once, from 0 to 1; the outer ring follows the inner one', () => {
  let prev = 0;
  for (let t = 0; t <= 2; t += 0.01) { const f = ringFill(t); assert.ok(f >= prev - 1e-9 && f <= 1); prev = f; }
  assert.equal(ringFill(0), 0);
  assert.equal(ringFill(FILL), 1);
  assert.equal(ringFill(OUTER_DELAY, OUTER_DELAY), 0);
  for (let t = 0.05; t < FILL; t += 0.05) assert.ok(ringFill(t) > ringFill(t, OUTER_DELAY), `inner leads at ${t.toFixed(2)}`);
  assert.equal(ringFill(FILL + OUTER_DELAY, OUTER_DELAY), 1);
});

test('the inner ring wakes at full brightness, then settles dim once the outer ring is lit', () => {
  assert.equal(innerLevel(0.2), 1);
  assert.equal(innerLevel(FILL + OUTER_DELAY), 1, 'full until the outer ring has woken');
  assert.ok(near(innerLevel(5), INNER_DIM));
  let prev = 1;
  for (let t = 0; t <= 3; t += 0.02) { const l = innerLevel(t); assert.ok(l <= prev + 1e-9 && l >= INNER_DIM - 1e-9); prev = l; }
});

test('the approach: still, then a gentle start, a long deceleration, stopped at 1', () => {
  assert.equal(approach(ROLL_AT), 0);
  assert.equal(approach(ROLL_AT + ROLL), 1);
  assert.equal(approach(99), 1);
  let prev = 0;
  for (let t = ROLL_AT; t <= ROLL_AT + ROLL; t += 0.02) { const a = approach(t); assert.ok(a >= prev - 1e-9 && a <= 1); prev = a; }
  const v = (t) => (approach(t + 0.01) - approach(t)) / 0.01;
  assert.ok(v(ROLL_AT + 0.05) < v(ROLL_AT + 0.8), 'it accelerates from rest');
  assert.ok(v(ROLL_AT + ROLL - 0.05) < 0.02, 'and arrives at almost no speed');
});

test('the floor glow and the body follow the wake and the approach', () => {
  assert.equal(glowAt(0), 0);
  assert.ok(glowAt(1.2) > 0.6);
  assert.ok(near(glowAt(ROLL_AT + ROLL), 1));
  assert.equal(emergeAt(0), 0);
  assert.ok(near(emergeAt(ROLL_AT + ROLL), 1));
});

// Krish's adaptive timing for the nano flip: one rate, eased (never a jump), two clocks (the wave at r, the turns at √r),
// the hold at the designed end while loading isn't done, and the readiness estimate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_RATE, RATE_MIN, createClock, targetRate } from '../src/intro/ignition/nano/clock.js';
import { createReadiness, ITEMS } from '../src/intro/ignition/nano/readiness.js';
import { TURN } from '../src/intro/ignition/nano/planCore.js';

test('the target rate: designed time left / loading time left, clamped to 0.4..1; loaded: 1', () => {
  assert.equal(targetRate(2, 0), 1);
  assert.equal(targetRate(2, 1), 1);
  assert.equal(targetRate(1, 2), 0.5);
  assert.equal(targetRate(0.2, 10), RATE_MIN);
  assert.equal(RATE_MIN, 0.4);
});

test('the rate eases toward its target and never jumps', () => {
  const c = createClock({ r: 1, base: 1 });
  let last = c.r;
  for (let i = 0; i < 120; i++) {
    c.step(1 / 60, 0.4);
    assert.ok(Math.abs(c.r - last) < 0.03, `step ${i}: ${last} -> ${c.r}`);
    last = c.r;
  }
  assert.ok(c.r < 0.45 && c.r > 0.4);            // ~2 s: nearly there (time constant 0.4 s)
});

test('ready early: the designed version plays at full speed', () => {
  const c = createClock({ r: targetRate(2, 0), base: 1 });
  for (let i = 0; i < 120; i++) c.step(1 / 60, targetRate(2 - c.W, 0));
  assert.equal(c.r, 1);
  assert.ok(Math.abs(c.W - 2) < 1e-9 && Math.abs(c.R - 2) < 1e-9);
});

test('stretching: the wave runs at r, a turn at √r, so a 0.24 s turn takes at most 0.38 s', () => {
  const c = createClock({ r: 0.4, base: 1 });
  for (let i = 0; i < 600; i++) c.step(1 / 600, 0.4);       // one real second at r = 0.4
  assert.ok(Math.abs(c.W - 0.4) < 1e-6);
  assert.ok(Math.abs(c.R - Math.sqrt(0.4)) < 1e-6);
  // a cube starting at W = 0.2: its turn (0.24 on the turn clock) lasts 0.24 / √0.4 real seconds
  const real = TURN.single / Math.sqrt(RATE_MIN);
  assert.ok(real <= 0.38 && real > 0.37, `${real}`);
  assert.ok(Math.abs(c.rAt(0.2) - 0.5 * Math.sqrt(0.4)) < 0.01);
});

test('a turn in flight never runs backwards when the rate changes', () => {
  const c = createClock({ r: 1, base: 1 });
  const start = 0.3;
  let last = -Infinity;
  for (let i = 0; i < 300; i++) {
    c.step(1 / 60, i < 40 ? 1 : i < 90 ? 0.4 : 1);           // fast, slow, fast
    if (c.W < start) continue;
    const progress = c.R - c.rAt(start);
    assert.ok(progress >= last - 1e-9, `frame ${i}: ${progress} < ${last}`);
    last = progress;
  }
});

test('the hold: the wave clock stops at the designed end while loading isn\'t done; the turn clock runs on; then it resumes', () => {
  const c = createClock({ r: 1, base: 1 });
  for (let i = 0; i < 300; i++) c.step(1 / 60, 0.4, 1.6);
  assert.equal(c.W, 1.6);
  assert.equal(c.holding, true);
  const R = c.R;
  c.step(1 / 60, 1, 1.6);
  assert.ok(c.R > R);
  for (let i = 0; i < 30; i++) c.step(1 / 60, 1, null);
  assert.equal(c.holding, false);
  assert.ok(c.W > 1.6);
});

test('a seek is a steady clock: W = r t, R = √r t, the table consistent with them', () => {
  const c = createClock({ base: 1 }).seek(3, 0.5);
  assert.ok(Math.abs(c.W - 1.5) < 1e-12 && Math.abs(c.R - 3 * Math.sqrt(0.5)) < 1e-12);
  assert.ok(Math.abs(c.rAt(1.0) - 1.0 / Math.sqrt(0.5)) < 0.02);
});

test('the default pace is the calmer 4 s version: the wave at 0.5, a turn 0.34 s; a slow load stretches it further', () => {
  assert.equal(BASE_RATE, 0.5);
  const c = createClock({ r: 1 });                         // the base pace: 0.5
  for (let i = 0; i < 600; i++) c.step(1 / 600, 1);        // one real second, everything loaded
  assert.ok(Math.abs(c.W - 0.5) < 1e-9);                   // the designed ~2 s transform takes ~4 s
  assert.ok(Math.abs(TURN.single / Math.sqrt(BASE_RATE) - 0.339) < 0.001);
  assert.ok(TURN.single / Math.sqrt(BASE_RATE * RATE_MIN) < 0.54);
});

test('readiness: ready once every item is in; the loading left never claims an overdue item is about to arrive', () => {
  const R = createReadiness(0, { xray: 1000, plan: 500, atlas: 100, cockpit: 2000, live: 1500 });
  assert.equal(R.ready(), false);
  assert.ok(Math.abs(R.left(500) - 1.5) < 1e-9);          // the cockpit's 2 s, 0.5 s in
  for (const k of ITEMS) if (k !== 'live') R.mark(k, 300);
  assert.ok(Math.abs(R.left(1000) - 0.5) < 1e-9);
  assert.equal(R.left(4000), 0.75);                        // overdue: another 0.75 s, every time
  R.mark('live', 4100);
  assert.equal(R.ready(), true);
  assert.equal(R.left(4200), 0);
  assert.deepEqual(Object.keys(R.report()), ITEMS);
});

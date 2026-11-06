// Spec 5M §1f: the quality controller (src/lib/quality.js), on a fake clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOWN_AFTER, UP_AFTER, createQuality, overrideFrom } from '../src/lib/quality.js';

function run(q, from, to, ms, expected) {          // frames every `ms` from `from` to `to` (ms)
  for (let t = from; t <= to; t += ms) q.frame(t, ms, expected);
  return to;
}
const fake = () => { const c = { t: 0 }; return { c, now: () => c.t }; };

test('starts Balanced on battery and High plugged in; follows the charger', () => {
  const q = createQuality();
  assert.equal(q.tier, 'balanced');
  q.setPower(true);
  assert.equal(q.tier, 'high');
  q.setPower(false);
  assert.equal(q.tier, 'balanced');
});

test('steps down after 3 s of p95 over 20 ms, not before', () => {
  const { c, now } = fake();
  const q = createQuality({ now });
  q.setPower(true);
  c.t = run(q, 0, 5000, 16.7);                      // good frames
  assert.equal(q.tier, 'high');
  c.t = run(q, 5000, 5000 + DOWN_AFTER + 1500, 30); // 30 ms frames (scheduled for 16.7)
  assert.equal(q.tier, 'balanced');
});

test('a frame late on purpose (the 30 fps idle motion) is not a slow frame', () => {
  const { now } = fake();
  const q = createQuality({ now });
  q.setPower(true);
  run(q, 0, 10000, 33.3, 33.3);
  assert.equal(q.tier, 'high');
});

test('steps up after 30 s of good frames, only to the power ceiling', () => {
  const { c, now } = fake();
  const q = createQuality({ now });
  q.setPower(true);
  c.t = run(q, 0, 6000, 30);                        // down to balanced
  c.t = run(q, 6030, 12000, 30);                    // down to low
  assert.equal(q.tier, 'low');
  c.t = run(q, 12016, 12016 + UP_AFTER + 4000, 16.7);   // +3 s: the slow frames leave the window first
  assert.equal(q.tier, 'balanced');
  c.t = run(q, c.t + 16, c.t + UP_AFTER + 4000, 16.7);
  assert.equal(q.tier, 'high');
  // on battery the ceiling is Balanced: no step up past it
  const b = createQuality({ now });
  b.setPower(false);
  c.t = run(b, c.t, c.t + 6000, 30);
  assert.equal(b.tier, 'low');
  c.t = run(b, c.t + 16, c.t + 3 * UP_AFTER, 16.7);
  assert.equal(b.tier, 'balanced');
});

test('never changes during an intro or a notification animation; the change waits', () => {
  const { c, now } = fake();
  const q = createQuality({ now });
  q.setPower(true);
  q.setHold(true);
  c.t = run(q, 0, 8000, 40);                        // slow, but held: frames don't count
  assert.equal(q.tier, 'high');
  q.setPower(false);                                // unplugged mid-intro: waits
  assert.equal(q.tier, 'high');
  q.setHold(false);
  assert.equal(q.tier, 'balanced');
});

test('?quality= overrides and is remembered; auto forgets it', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.equal(overrideFrom('?quality=low', storage), 'low');
  assert.equal(overrideFrom('', storage), 'low');
  assert.equal(overrideFrom('?quality=auto', storage), null);
  assert.equal(overrideFrom('', storage), null);
  assert.equal(overrideFrom('?quality=nonsense', storage), null);
  const q = createQuality({ override: 'low' });
  q.setPower(true);
  run(q, 0, 40000, 16.7);
  assert.equal(q.tier, 'low');
});

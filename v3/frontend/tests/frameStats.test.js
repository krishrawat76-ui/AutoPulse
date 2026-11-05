// Spec 5M: the frame statistics behind the ?perf=1 overlay (and, later, the automatic quality levels).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrameStats, quantile } from '../src/lib/frameStats.js';

test('quantile is nearest-rank and copes with an empty list', () => {
  assert.equal(quantile([], 0.95), 0);
  assert.equal(quantile([5], 0.95), 5);
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);   // 1..100
  assert.equal(quantile(xs, 0.95), 95);
  assert.equal(quantile(xs, 0.5), 50);
  assert.equal(quantile([3, 1, 2], 1), 3);
});

test('a steady 60 Hz stream reads 60 fps and a 16.7 ms p95', () => {
  const s = createFrameStats();
  for (let i = 0; i <= 300; i++) s.frame(i * (1000 / 60));
  const r = s.summary();
  assert.equal(r.frames, 300);
  assert.ok(Math.abs(r.fps - 60) < 0.01);
  assert.ok(Math.abs(r.p95Ms - 16.667) < 0.01);
  assert.equal(r.over20, 0);
  assert.deepEqual(new Set(r.perSecond), new Set([60]));
});

test('a stall shows in p95, over20 and the lowest 1-second average', () => {
  const s = createFrameStats();
  let t = 0;
  for (let sec = 0; sec < 5; sec++) {
    const dt = sec === 2 ? 50 : 1000 / 60;            // second 2 runs at 20 fps
    for (let i = 0; i < 1000 / dt; i++) { s.frame(t); t += dt; }
  }
  const r = s.summary();
  assert.equal(r.min1s, 20);
  assert.ok(r.over20 >= 19);
  assert.ok(r.p95Ms >= 50 - 1e-9);
});

test('gaps over a second (a hidden tab) are not frames; reset starts a fresh window', () => {
  const s = createFrameStats();
  s.frame(0); s.frame(16); s.frame(5000); s.frame(5016);
  assert.equal(s.summary().frames, 2);
  s.reset(10000);
  s.frame(10016);
  assert.equal(s.summary().frames, 1);
  assert.equal(s.summary(1).frames, 1);
});

// Spec 5C §5a/b: the card's enter and exit are 450 ms and 250 ms, strong ease-out, no overshoot, from and back to the bell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cubicBezier, enterEase, enterFrames, exitFrames, path, S0, ENTER_MS, EXIT_MS, sizeFrames, BODY_AT, BODY_MS, bodyIn } from '../src/components/notify/motion.js';

const geom = { a: { x: 1300, y: 26 }, b: { x: 766, y: 118 }, h: 114 };
const num = (s, re) => Number(s.match(re)[1]);
const scaleOf = (f) => num(f.transform, /scale\(([\d.]+)\)/);
const blurOf = (f) => num(f.filter, /blur\(([\d.]+)px\)/);
const shift = (f) => ({ x: num(f.transform, /translate\((-?[\d.]+)px/), y: num(f.transform, /translate\(-?[\d.]+px, (-?[\d.]+)px/) });

test('the ease-out is strong and never overshoots', () => {
  const f = cubicBezier(0.22, 1, 0.36, 1);
  assert.equal(f(0), 0); assert.equal(f(1), 1);
  let prev = 0;
  for (let i = 1; i <= 200; i++) { const y = f(i / 200); assert.ok(y >= prev - 1e-9 && y <= 1 + 1e-9, `at ${i / 200}: ${y}`); prev = y; }
  assert.ok(f(0.25) > 0.6 && f(0.5) > 0.9, 'most of the growth happens early');
  assert.equal(enterEase(0.5), f(0.5));
});

test('enter: 450 ms, from the bell at scale .12 blurred, to rest sharp, no overshoot', () => {
  const { card, bg, duration } = enterFrames(geom);
  assert.equal(duration, ENTER_MS); assert.equal(ENTER_MS, 450);
  const first = card[0], last = card[card.length - 1];
  assert.equal(scaleOf(first), S0); assert.equal(blurOf(first), 12); assert.equal(first.opacity, 0);
  assert.equal(scaleOf(last), 1); assert.equal(blurOf(last), 0); assert.equal(last.opacity, 1);
  // the card's centre starts at the bell and ends at rest
  assert.deepEqual(shift(first), { x: geom.a.x - geom.b.x, y: geom.a.y - geom.b.y });
  assert.deepEqual(shift(last), { x: 0, y: 0 });
  let s = 0, bl = 99;
  for (const f of card) { assert.ok(scaleOf(f) >= s - 1e-9 && scaleOf(f) <= 1 + 1e-9); assert.ok(blurOf(f) <= bl + 1e-9); s = scaleOf(f); bl = blurOf(f); }
  const at40 = card.find((f) => f.offset >= 0.4);
  assert.equal(at40.opacity, 1, 'opaque after the first 40 %');
  assert.equal(bg[0].borderRadius, `${geom.h / 2}.00px`, 'fully round at the bell');
  assert.equal(bg[bg.length - 1].borderRadius, '16.00px');
});

test('the path leaves the bell and arrives at the card, smoothly (no jumps)', () => {
  const P = path(geom.a, geom.b);
  assert.deepEqual(P(0), geom.a); assert.deepEqual(P(1), geom.b);
  let prev = P(0);
  for (let i = 1; i <= 100; i++) { const p = P(i / 100); assert.ok(Math.hypot(p.x - prev.x, p.y - prev.y) < 30); prev = p; }
});

test('exit: 250 ms, the same path backwards into the bell, fading out', () => {
  const { card, duration } = exitFrames(geom);
  assert.equal(duration, EXIT_MS); assert.equal(EXIT_MS, 250);
  const first = card[0], last = card[card.length - 1];
  assert.deepEqual(shift(first), { x: 0, y: 0 }); assert.equal(scaleOf(first), 1); assert.equal(first.opacity, 1);
  assert.deepEqual(shift(last), { x: geom.a.x - geom.b.x, y: geom.a.y - geom.b.y });
  assert.equal(scaleOf(last), S0); assert.equal(last.opacity, 0);
  let o = 2; for (const f of card) { assert.ok(f.opacity <= o + 1e-9); o = f.opacity; }
});

test('the contents sharpen last: from 120 ms, over 200 ms', () => {
  const { frames, options } = bodyIn();
  assert.equal(BODY_AT, 120); assert.equal(BODY_MS, 200);
  assert.equal(options.delay, 120); assert.equal(options.duration, 200);
  assert.ok(options.delay + options.duration < ENTER_MS, 'sharp before the card has stopped');
  assert.equal(frames[0].filter, 'blur(6px)'); assert.equal(frames[1].filter, 'blur(0px)');
});

test('compact to expanded: the surface scales from its old box to its new one and the radius stays 16 px on screen', () => {
  const fr = sizeFrames({ w: 300, h: 40, left: 616 }, { w: 340, h: 114, left: 596 });
  const f0 = fr[0], f1 = fr[fr.length - 1];
  assert.match(f0.transform, /scale\(0\.8824, 0\.3509\)/);
  assert.match(f1.transform, /scale\(1\.0000, 1\.0000\)/);
  assert.match(f0.transform, /translate\(20\.00px/);
  assert.equal(f1.borderRadius, '16.00px / 16.00px');
  assert.equal(num(f0.borderRadius, /^([\d.]+)px/) * 0.8824 > 14.9, true);
});

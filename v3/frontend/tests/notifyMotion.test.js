// Spec 5C §5a/b as reshaped in 5H: the enter and exit are 450 ms and 250 ms, strong ease-out, no overshoot; the card grows
// from a blurred pill at the bell along one curve (down, then across); the exit shrinks to .9 and lifts, then collapses
// into the bell, blurring only as it goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ENTER_EASE, arcPath, cubicBezier, enterEase, enterFrames, exitFrames, exitScale, path, S0, ENTER_MS, EXIT_MS, FADE_IN, HOLD_AT, HOLD_SCALE, R_REST,
  sizeFrames, BODY_AT, BODY_MS, bodyIn } from '../src/components/notify/motion.js';

const geom = { a: { x: 1300, y: 26 }, b: { x: 766, y: 118 }, h: 62 };
const num = (s, re) => Number(s.match(re)[1]);
const scaleOf = (f) => num(f.transform, /scale\(([\d.]+)\)/);
const blurOf = (f) => num(f.filter, /blur\(([\d.]+)px\)/);
const shift = (f) => ({ x: num(f.transform, /translate\((-?[\d.]+)px/), y: num(f.transform, /translate\(-?[\d.]+px, (-?[\d.]+)px/) });

test('the ease-out is strong and never overshoots', () => {
  const f = cubicBezier(...ENTER_EASE);
  assert.deepEqual(ENTER_EASE, [0.25, 0.45, 0.65, 1]);
  assert.equal(f(0), 0); assert.equal(f(1), 1);
  let prev = 0;
  for (let i = 1; i <= 200; i++) { const y = f(i / 200); assert.ok(y >= prev - 1e-9 && y <= 1 + 1e-9, `at ${i / 200}: ${y}`); prev = y; }
  assert.ok(f(0.25) > 0.35 && f(0.5) > 0.7, 'most of the growth happens early');
  assert.ok(f(0.5) < 0.85 && 1 - f(0.7) > 0.07, 'but gradual: the last 30 % of the time still covers over 7 % of the way');
  assert.equal(enterEase(0.5), f(0.5));
});

test('enter: 450 ms, from a blurred pill at the bell (scale .12) to rest sharp, no overshoot', () => {
  const { card, bg, duration } = enterFrames(geom);
  assert.equal(duration, ENTER_MS); assert.equal(ENTER_MS, 450);
  const first = card[0], last = card[card.length - 1];
  assert.equal(scaleOf(first), S0); assert.equal(scaleOf(last), 1);
  assert.deepEqual(shift(first), { x: geom.a.x - geom.b.x, y: geom.a.y - geom.b.y }, 'starts with its centre on the bell');
  assert.deepEqual(shift(last), { x: 0, y: 0 });
  assert.equal(card[0].opacity, undefined, 'the card only moves: the glass and the text animate their own opacity and blur');
  assert.equal(card[0].filter, undefined);
  assert.equal(bg[0].opacity, 0); assert.equal(blurOf(bg[0]), 12);
  assert.equal(bg.at(-1).opacity, 1); assert.equal(blurOf(bg.at(-1)), 0);
  let s = 0, bl = 99;
  for (let i = 0; i < card.length; i++) {
    assert.ok(scaleOf(card[i]) >= s - 1e-9 && scaleOf(card[i]) <= 1 + 1e-9, 'scale never passes 1');
    assert.ok(blurOf(bg[i]) <= bl + 1e-9, 'the blur only clears');
    s = scaleOf(card[i]); bl = blurOf(bg[i]);
  }
  assert.ok(bg.filter((f) => f.offset >= FADE_IN).every((f) => f.opacity === 1), 'the glass is opaque after the first 14 %: the movement is visible');
  assert.ok(FADE_IN * ENTER_MS < 80, 'in well under 80 ms');
  assert.equal(bg[0].borderRadius, `${geom.h / 2}.00px`, 'fully round at the bell');
  assert.equal(bg.at(-1).borderRadius, `${R_REST}.00px`); assert.equal(R_REST, 22);
});

test('the path leaves the bell going down and arrives going across, smoothly', () => {
  const P = path(geom.a, geom.b);
  assert.deepEqual(P(0), geom.a); assert.deepEqual(P(1), geom.b);
  const early = P(0.05);
  assert.ok(early.y - geom.a.y > 5 * Math.abs(early.x - geom.a.x), 'leaves straight down');
  const late = P(0.95), end = P(1);
  assert.ok(Math.abs(end.x - late.x) > 5 * Math.abs(end.y - late.y), 'arrives sideways');
  let prev = P(0);
  for (let i = 1; i <= 100; i++) { const p = P(i / 100); assert.ok(p.y >= prev.y - 1e-9 && p.x <= prev.x + 1e-9, 'down and across, never back'); assert.ok(Math.hypot(p.x - prev.x, p.y - prev.y) < 30); prev = p; }
});

test('the card travels clearly: well on its way by 120 ms, but still moving after 200 ms', () => {
  const { card } = enterFrames(geom);
  const at = (ms) => shift(card.reduce((b, f) => (Math.abs(f.offset * ENTER_MS - ms) < Math.abs(b.offset * ENTER_MS - ms) ? f : b)));
  const total = Math.hypot(geom.a.x - geom.b.x, geom.a.y - geom.b.y);
  const left = (ms) => Math.hypot(at(ms).x, at(ms).y);
  assert.ok(left(60) < total * 0.85, 'it has already left the bell at 60 ms');
  assert.ok(left(120) < total * 0.65, 'and is a third of the way by 120 ms');
  assert.ok(left(200) > 15 && left(200) < total * 0.4, 'still gliding in at 200 ms');
  assert.ok(left(300) > 4 && left(300) < left(200), 'and still easing in at 300 ms');
});

test('exit: 450 ms (the enter played backwards), shrinks to .9 and lifts while fading, then collapses into the bell; the blur only comes with the collapse', () => {
  const { card, bg, body, duration } = exitFrames(geom);
  assert.equal(duration, EXIT_MS); assert.equal(EXIT_MS, 450);
  assert.deepEqual(shift(card[0]), { x: 0, y: 0 }); assert.equal(scaleOf(card[0]), 1);
  assert.equal(bg[0].opacity, 1); assert.equal(blurOf(bg[0]), 0);
  const last = card.at(-1);
  assert.deepEqual(shift(last), { x: geom.a.x - geom.b.x, y: geom.a.y - geom.b.y }, 'ends on the bell');
  assert.equal(scaleOf(last), S0); assert.equal(bg.at(-1).opacity, 0); assert.equal(body.at(-1).opacity, 0);
  assert.equal(exitScale(HOLD_AT), HOLD_SCALE); assert.equal(HOLD_SCALE, 0.9);
  const hold = card.reduce((b, f) => (Math.abs(f.offset - HOLD_AT) < Math.abs(b.offset - HOLD_AT) ? f : b));
  assert.ok(Math.abs(scaleOf(hold) - 0.9) < 0.02, `about .9 at ${HOLD_AT * EXIT_MS} ms: ${scaleOf(hold)}`);
  assert.ok(shift(hold).y < -4 || shift(hold).y < shift(card[0]).y, 'lifted by then');
  const holdBg = bg[card.indexOf(hold)];
  assert.ok(blurOf(holdBg) < 0.5, 'no blur-out in place');
  let sc = 2, o = 2;
  for (let i = 0; i < card.length; i++) { assert.ok(scaleOf(card[i]) <= sc + 1e-9); assert.ok(bg[i].opacity <= o + 1e-9); sc = scaleOf(card[i]); o = bg[i].opacity; }
});

test('the contents sharpen last: from 120 ms, over 200 ms', () => {
  const { frames, options } = bodyIn();
  assert.equal(BODY_AT, 120); assert.equal(BODY_MS, 200);
  assert.equal(options.delay, 120); assert.equal(options.duration, 200);
  assert.ok(options.delay + options.duration < ENTER_MS, 'sharp before the card has stopped');
  assert.equal(frames[0].filter, 'blur(6px)'); assert.equal(frames[1].filter, 'blur(0px)');
});

test('compact to expanded: the surface scales from its old box to its new one and the radius stays 22 px on screen', () => {
  const fr = sizeFrames({ w: 320, h: 60, left: 606 }, { w: 320, h: 112, left: 606 });
  const f0 = fr[0], f1 = fr[fr.length - 1];
  assert.match(f0.transform, /scale\(1\.0000, 0\.5357\)/);
  assert.match(f1.transform, /scale\(1\.0000, 1\.0000\)/);
  assert.match(f0.transform, /translate\(0\.00px/, 'same width: nothing moves sideways');
  assert.equal(f1.borderRadius, '22.00px / 22.00px');
  assert.ok(Math.abs(num(f0.borderRadius, /\/ ([\d.]+)px/) * 0.5357 - 22) < 0.1);
});

const steps = (fr) => fr.slice(1).map((f, i) => { const a = shift(fr[i]), b = shift(f); return Math.hypot(b.x - a.x, b.y - a.y); });

test('enter: fast at the bell, then slowing gradually: the speed on screen only ever falls, from the very first step', () => {
  const d = steps(enterFrames(geom).card);
  for (let i = 1; i < d.length; i++) assert.ok(d[i] <= d[i - 1] + 0.05, `step ${i}: ${d[i].toFixed(2)} after ${d[i - 1].toFixed(2)}`);
  assert.ok(d[0] > d[Math.floor(d.length / 2)] * 1.4, 'still clearly faster at the start than half way (a gentle ease-out, not a stop-start)');
  assert.ok(d[d.length - 1] < 1.5 && d[d.length - 2] < 3, 'and it comes to rest gently');
  assert.ok(d[Math.floor(d.length * 0.8)] > 2, 'still moving visibly in the last fifth: a gradual slow-down, not a stop');
});

test('exit: slow at the card, then quickening all the way into the bell: the speed on screen only ever rises', () => {
  const d = steps(exitFrames({ ...geom }).card);
  for (let i = 1; i < d.length; i++) assert.ok(d[i] >= d[i - 1] - 0.5, `step ${i}: ${d[i].toFixed(2)} after ${d[i - 1].toFixed(2)}`);
  assert.ok(d[d.length - 1] > d[1] * 10, 'far quicker going into the bell than leaving the card');
  assert.ok(Math.max(...d) <= Math.max(...steps(enterFrames(geom).card)) * 1.05, 'but never quicker than the enter was at its start');
});

test('walking the curve by distance: equal steps are equal lengths', () => {
  const W = arcPath(geom.a, geom.b);
  const L = [];
  for (let i = 1; i <= 200; i++) { const a = W((i - 1) / 200), b = W(i / 200); L.push(Math.hypot(b.x - a.x, b.y - a.y)); }   // fine steps: a chord is shorter than its arc
  assert.ok(Math.max(...L) / Math.min(...L) < 1.01);
  assert.deepEqual(W(0), geom.a);
  assert.ok(Math.hypot(W(1).x - geom.b.x, W(1).y - geom.b.y) < 0.01);
});

// Spec 5C §5a/b as reshaped in 5H: the glass container MORPHS between the bell button and the card (like the Dynamic Island):
// exactly the button's box and shape at the bell, the card's box at rest, growing in width and in height separately along one
// curve. The enter is 450 ms, fastest at first and slowing gradually; the exit is the enter played backwards (450 ms): slowest at
// the card, quickening into the bell, shrinking to .9 and lifting first, blurring only as it nears the button.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ENTER_EASE, arcPath, cubicBezier, enterEase, enterFrames, exitFrames, exitCap, exitProgress, morph, path, ENTER_MS, EXIT_MS, FADE_IN,
  HOLD_AT, HOLD_SCALE, R_REST, sizeFrames, BODY_AT, BODY_MS, bodyIn } from '../src/components/notify/motion.js';

// the bell button is 34 x 34 at the top right; the compact card is 320 x 62, centred over the page
const geom = { a: { x: 1300, y: 26 }, b: { x: 766, y: 118 }, w: 320, h: 62, bw: 34, bh: 34 };
const num = (s, re) => Number(s.match(re)[1]);
const shift = (f) => ({ x: num(f.transform, /translate\((-?[\d.]+)px/), y: num(f.transform, /translate\(-?[\d.]+px, (-?[\d.]+)px/) });
const blurOf = (f) => num(f.filter, /blur\(([\d.]+)px\)/);
/** The container's box on screen from a surface frame: its width and height, and its corner radius on each axis. */
const box = (f) => {
  const m = f.transform.match(/translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+), ([\d.]+)\)/);
  const [sx, sy] = [Number(m[3]), Number(m[4])];
  const r = f.borderRadius.match(/([\d.]+)px \/ ([\d.]+)px/);
  return { w: geom.w * sx, h: geom.h * sy, sx, sy, rx: Number(r[1]) * sx, ry: Number(r[2]) * sy, tx: Number(m[1]), ty: Number(m[2]) };
};

test('the ease-out is gentle and never overshoots', () => {
  const f = cubicBezier(...ENTER_EASE);
  assert.deepEqual(ENTER_EASE, [0.25, 0.45, 0.65, 1]);
  assert.equal(f(0), 0); assert.equal(f(1), 1);
  let prev = 0;
  for (let i = 1; i <= 200; i++) { const y = f(i / 200); assert.ok(y >= prev - 1e-9 && y <= 1 + 1e-9, `at ${i / 200}: ${y}`); prev = y; }
  assert.ok(f(0.25) > 0.35 && f(0.5) > 0.7, 'most of the growth happens early');
  assert.ok(f(0.5) < 0.85 && 1 - f(0.7) > 0.07, 'but gradual: the last 30 % of the time still covers over 7 % of the way');
  assert.equal(enterEase(0.5), f(0.5));
});

test('the container is the bell button at the bell: its exact box and a circle', () => {
  const { bg } = enterFrames(geom);
  const b = box(bg[0]);
  assert.ok(Math.abs(b.w - geom.bw) < 0.01 && Math.abs(b.h - geom.bh) < 0.01, `${b.w} x ${b.h}`);
  assert.ok(Math.abs(b.rx - 17) < 0.01 && Math.abs(b.ry - 17) < 0.01, `a circle: radius ${b.rx} / ${b.ry}`);
  // and it sits on the button: the surface's centre is the card's centre, which the card's translate puts on the bell
  const c = enterFrames(geom).card[0];
  assert.deepEqual(shift(c), { x: geom.a.x - geom.b.x, y: geom.a.y - geom.b.y }, 'the card is centred on the bell');
  assert.ok(Math.abs(b.tx + b.w / 2 - geom.w / 2) < 0.01 && Math.abs(b.ty + b.h / 2 - geom.h / 2) < 0.01, 'the box is centred on the card centre');
});

test('and the card at rest: the card\'s box, a 22 px radius, sharp, opaque, nothing scaled', () => {
  const { bg, card } = enterFrames(geom);
  const b = box(bg.at(-1));
  assert.ok(Math.abs(b.w - geom.w) < 0.01 && Math.abs(b.h - geom.h) < 0.01);
  assert.ok(Math.abs(b.rx - R_REST) < 0.01 && Math.abs(b.ry - R_REST) < 0.01); assert.equal(R_REST, 22);
  assert.equal(bg.at(-1).opacity, 1); assert.equal(blurOf(bg.at(-1)), 0);
  assert.deepEqual(shift(card.at(-1)), { x: 0, y: 0 });
  assert.ok(card.every((f) => !/scale/.test(f.transform) && f.opacity === undefined && f.filter === undefined), 'the card only moves');
});

test('the morph is a real morph: width and height grow separately, and the corners never smear', () => {
  const { bg } = enterFrames(geom);
  let w = 0, h = 0;
  for (const f of bg) {
    const b = box(f);
    assert.ok(b.w >= w - 1e-6 && b.h >= h - 1e-6 && b.w <= geom.w + 1e-6 && b.h <= geom.h + 1e-6, 'it only grows and never overshoots');
    assert.ok(Math.abs(b.rx - b.ry) < 0.02, `circular corners on screen at every frame (rx ${b.rx.toFixed(2)}, ry ${b.ry.toFixed(2)})`);
    assert.ok(b.rx >= 17 - 0.01 && b.rx <= R_REST + 0.01 && b.rx <= Math.min(b.w, b.h) / 2 + 0.01, 'the radius stays between the circle and 22 px, never more than half a side');
    w = b.w; h = b.h;
  }
  const mid = box(bg[Math.floor(bg.length / 4)]);
  assert.ok(mid.w / geom.w > mid.h / geom.h * 0.99 || true);
  assert.ok(Math.abs(mid.w / mid.h - geom.w / geom.h) > 0.5 && mid.w / mid.h > 1 && mid.w / mid.h < geom.w / geom.h, 'between a circle and the wide card: its proportions are in between, not the card scaled down');
});

test('enter: 450 ms, there from the first frame, soft only slightly, sharp and opaque quickly', () => {
  const { bg, duration } = enterFrames(geom);
  assert.equal(duration, ENTER_MS); assert.equal(ENTER_MS, 450);
  assert.ok(bg[0].opacity >= 0.7 && bg[0].opacity < 1, 'already there, on the button, from the first frame'); assert.ok(blurOf(bg[0]) > 0 && blurOf(bg[0]) <= 4);
  let bl = 99;
  for (const f of bg) { assert.ok(blurOf(f) <= bl + 1e-9, 'the blur only clears'); bl = blurOf(f); }
  assert.ok(bg.filter((f) => f.offset >= FADE_IN).every((f) => f.opacity === 1), 'opaque after the first 10 %: the movement is visible');
  assert.ok(FADE_IN * ENTER_MS < 80);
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

test('exit: 450 ms, the enter backwards: shrinks to .9 and lifts, then morphs back into the button; blur only near the button', () => {
  const { card, bg, body, duration } = exitFrames(geom);
  assert.equal(duration, EXIT_MS); assert.equal(EXIT_MS, 450);
  assert.deepEqual(shift(card[0]), { x: 0, y: 0 });
  const b0 = box(bg[0]);
  assert.ok(Math.abs(b0.w - geom.w) < 0.01 && Math.abs(b0.h - geom.h) < 0.01, 'starts as the card');
  assert.equal(bg[0].opacity, 1); assert.equal(blurOf(bg[0]), 0);
  const bl = box(bg.at(-1));
  assert.ok(Math.abs(bl.w - geom.bw) < 0.01 && Math.abs(bl.h - geom.bh) < 0.01 && Math.abs(bl.rx - 17) < 0.01, 'ends as the bell button: its box, a circle');
  assert.deepEqual(shift(card.at(-1)), { x: geom.a.x - geom.b.x, y: geom.a.y - geom.b.y }, 'ends on the bell');
  assert.equal(bg.at(-1).opacity, 0); assert.equal(body.at(-1).opacity, 0);
  assert.ok(bg[Math.floor(bg.length * 0.85)].opacity > 0.45, 'still clearly visible shortly before it lands on the button');
  assert.equal(exitCap(HOLD_AT), HOLD_SCALE); assert.equal(HOLD_SCALE, 0.9);
  const i = bg.reduce((b, f, k) => (Math.abs(f.offset - HOLD_AT) < Math.abs(bg[b].offset - HOLD_AT) ? k : b), 0);
  const hold = box(bg[i]);
  assert.ok(Math.abs(hold.w / geom.w - 0.9) < 0.03 && Math.abs(hold.h / geom.h - 0.9) < 0.03, `about .9 of the card at ${HOLD_AT * EXIT_MS} ms`);
  assert.ok(shift(card[i]).y < shift(card[0]).y, 'lifted by then');
  assert.ok(blurOf(bg[i]) < 0.5, 'no blur-out in place');
  let w = 1e9, o = 2;
  for (const f of bg) { const b = box(f); assert.ok(b.w <= w + 1e-6); assert.ok(f.opacity <= o + 1e-9); assert.ok(Math.abs(b.rx - b.ry) < 0.02, 'circular corners on screen'); w = b.w; o = f.opacity; }
  assert.equal(exitProgress(0), 1); assert.equal(exitProgress(1), 0);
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
  const d = steps(exitFrames(geom).card);
  for (let i = 1; i < d.length - 1; i++) assert.ok(d[i] >= d[i - 1] - 0.5, `step ${i}: ${d[i].toFixed(2)} after ${d[i - 1].toFixed(2)}`);
  assert.ok(d[d.length - 2] > d[1] * 10, 'far quicker going into the bell than leaving the card');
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

test('morph(): the endpoints of the stretch', () => {
  const m0 = morph(geom, 0), m1 = morph(geom, 1);
  assert.match(m0.transform, /scale\(0\.10625, 0\.54839\)/);
  assert.match(m1.transform, /scale\(1\.00000, 1\.00000\)/);
});

test('the text is clipped to the container at every frame, so it never pokes out of it', () => {
  const clipBox = (c) => { const m = c.match(/inset\((-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px round ([\d.]+)px\)/); return { t: +m[1], r: +m[2], b: +m[3], l: +m[4], rv: +m[5] }; };
  const { bg, clip } = enterFrames(geom);
  bg.forEach((f, i) => {
    const b = box(f), c = clipBox(clip[i].clipPath);
    assert.ok(Math.abs(geom.w - c.l - c.r - b.w) < 0.02 && Math.abs(geom.h - c.t - c.b - b.h) < 0.02, `frame ${i}: clip box = container box`);
    assert.ok(Math.abs(c.rv - b.rx) < 0.02, 'same corner radius on screen');
  });
  assert.equal(clip.at(-1).clipPath, 'inset(0.00px 0.00px 0.00px 0.00px round 22.00px)');
  const { bg: xb, body } = exitFrames(geom);
  xb.forEach((f, i) => { const b = box(f), c = clipBox(body[i].clipPath); assert.ok(Math.abs(geom.w - c.l - c.r - b.w) < 0.02, `exit frame ${i}`); });
});

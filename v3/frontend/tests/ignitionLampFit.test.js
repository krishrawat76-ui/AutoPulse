// Spec 5D add-on 3 §1: fitting the lamp image into the model's own lamp opening (lampFit.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { INTERIOR, affineFrom, applyAffine, distanceField, fitImage, fitLine, outline } from '../src/intro/ignition/lampFit.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

/** A slim slanted lozenge like the coupé's opening: top edge rising toward the outer end, a low grille-side tip. */
function lozenge(W = 200, H = 60) {
  const mask = new Uint8Array(W * H);
  for (let x = 10; x < 190; x++) {
    const s = (x - 10) / 180;
    const top = Math.round(22 - 14 * s + (s < 0.15 ? (0.15 - s) * 120 : 0));
    const bot = Math.round(52 - 16 * s);
    for (let y = top; y <= bot; y++) mask[y * W + x] = 1;
  }
  return { mask, W, H };
}

test('fitLine recovers a line', () => {
  const L = fitLine([[0, 3], [1, 5], [2, 7], [3, 9]]);
  near(L.k, 2); near(L.b, 3);
});

test('outline: the box, the top edge sloping up outboard, the widest column inside', () => {
  const { mask, W, H } = lozenge();
  const o = outline(mask, W, H);
  assert.equal(o.x0, 10);
  assert.equal(o.x1, 189);
  assert.ok(o.edge.k < 0, 'the top edge rises toward the outer end (y down)');
  assert.ok(o.widest > o.x0 && o.widest < o.x1);
  assert.ok(o.widestH > 20);
});

test('affineFrom maps three points exactly', () => {
  const src = [[0, 0], [10, 0], [0, 10]], dst = [[5, 5], [25, 7], [3, 30]];
  const m = affineFrom(src, dst);
  src.forEach((p, i) => { const q = applyAffine(m, p); near(q[0], dst[i][0]); near(q[1], dst[i][1]); });
});

test('fitImage: the opening\'s top edge lands on the image interior\'s top edge, the widest part inside the interior', () => {
  const { mask, W, H } = lozenge();
  const o = outline(mask, W, H);
  const m = fitImage(o);
  const yAt = (x) => o.edge.k * x + o.edge.b;
  const a = applyAffine(m, [o.x0, yAt(o.x0)]), b = applyAffine(m, [o.x1, yAt(o.x1)]);
  near(a[0], INTERIOR.innerTop[0], 1e-6); near(a[1], INTERIOR.innerTop[1], 1e-6);
  near(b[0], INTERIOR.outerTop[0], 1e-6); near(b[1], INTERIOR.outerTop[1], 1e-6);
  const c = applyAffine(m, [o.widest, o.bot[o.widest]]);
  assert.ok(c[1] > INTERIOR.outerTop[1] && c[1] < INTERIOR.tip[1], 'the bottom at the widest part is inside the interior');
});

test('distanceField: 0 outside, growing inward, capped', () => {
  const W = 21, H = 21, mask = new Uint8Array(W * H);
  for (let y = 2; y < 19; y++) for (let x = 2; x < 19; x++) mask[y * W + x] = 1;
  const d = distanceField(mask, W, H, 5);
  assert.equal(d[0], 0);
  near(d[2 * W + 2], 1, 1e-6);
  assert.ok(d[4 * W + 10] > d[3 * W + 10]);
  assert.equal(d[10 * W + 10], 5);
});

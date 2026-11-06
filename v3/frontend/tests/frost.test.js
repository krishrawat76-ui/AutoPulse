// Spec 5M step 3c: the frost the stage draws under the cards (stage/frost.js, stage/frostRects.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAP, KNEE, gaussTaps, softCap } from '../src/stage/frost.js';
import { MAX_RECTS, createFrostRects, roundedBoxSdf, selectRects } from '../src/stage/frostRects.js';

test('rounded-box distance: inside, outside, and the corner is cut round', () => {
  // a 200 x 100 box at (100, 50), radius 20
  assert.ok(roundedBoxSdf(100, 50, 100, 50, 100, 50, 20) < 0);
  assert.ok(roundedBoxSdf(5, 50, 100, 50, 100, 50, 20) < 0);           // just inside the left edge
  assert.ok(roundedBoxSdf(-5, 50, 100, 50, 100, 50, 20) > 0);
  assert.ok(roundedBoxSdf(1, 1, 100, 50, 100, 50, 20) > 0);            // the square corner is outside the round one
  assert.ok(roundedBoxSdf(10, 10, 100, 50, 100, 50, 20) < 0);
  assert.ok(Math.abs(roundedBoxSdf(200, 50, 100, 50, 100, 50, 20)) < 1e-9);   // on the right edge
  assert.ok(roundedBoxSdf(1, 1, 100, 50, 100, 50, 0) < 0);             // radius 0: a plain rect
});

test('Gaussian taps sum to 1 and reach about 3 sigma', () => {
  for (const sigma of [2, 4, 6, 8]) {
    const [off, w] = gaussTaps(sigma);
    const sum = w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `sigma ${sigma}: ${sum}`);
    assert.ok(off[off.length - 1] >= 3 * sigma - 1.5, `sigma ${sigma} reaches ${off[off.length - 1]}`);
    assert.ok(off.length <= 16);
  }
});

test('the brightness cap: untouched below the knee, never above the cap, rising throughout', () => {
  assert.equal(softCap(0.3), 0.3);
  assert.ok(softCap(1) < CAP && softCap(5) <= CAP);
  assert.ok(softCap(0.7) > softCap(0.6) && softCap(0.6) > KNEE);
});

const box = (x, y, w, h, r = 22) => ({ x, y, w, h, r });

test('rect selection: on screen only, nearest the car first, at most 16', () => {
  const slot = { x: 600, y: 200, w: 400, h: 300 };
  const far = box(1200, 700, 200, 150);
  const near = box(520, 180, 120, 300);
  const off = box(100, 2000, 300, 200);
  const sel = selectRects([far, off, near], 1440, 900, slot);
  assert.deepEqual(sel, [near, far]);
  const many = Array.from({ length: 30 }, (_, i) => box(i * 40, 100, 30, 30));
  assert.equal(selectRects(many, 1440, 900, slot).length, MAX_RECTS);
  assert.deepEqual(selectRects([box(0, 0, 0, 0)], 1440, 900, slot), []);
});

test('the tracker asks for a frame only when a rect really changed (a live number inside a card does nothing)', () => {
  let rect = { left: 10, top: 20, width: 300, height: 200 };
  const card = { getBoundingClientRect: () => rect };
  let frames = 0;
  const fr = createFrostRects({ observe: false, query: () => [card], radiusOf: () => 22, viewport: () => ({ w: 1440, h: 900 }),
    onChange: () => { frames++; } });
  fr.check();
  assert.equal(frames, 1);
  assert.equal(fr.n, 1);
  assert.deepEqual(fr.list[0], { x: 10, y: 20, w: 300, h: 200, r: 22 });
  fr.check();                                           // nothing moved (the card's text changed): no frame
  fr.check();
  assert.equal(frames, 1);
  rect = { ...rect, top: 0.3 + 20 };                    // sub-pixel: still the same
  fr.check();
  assert.equal(frames, 1);
  rect = { ...rect, top: -40 };                          // scrolled
  fr.check();
  assert.equal(frames, 2);
  assert.equal(fr.list[0].y, -40);
});

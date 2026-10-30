// Spec 5D add-on 4: the hero coupe's rebuilt lamp zone (lampZone.js) and the kit v2 lamp's lid (imageLamps.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inside, iou, zoneMeasures, zoneOutlines } from '../src/intro/ignition/lampZone.js';
import { lidEdge, topEdge } from '../src/intro/ignition/imageLamps.js';

const zone = JSON.parse(readFileSync(new URL('../public/models/paint/coupe-hero.json', import.meta.url)));
const outline = JSON.parse(readFileSync(new URL('../public/intro/lamp/lamp-outline.json', import.meta.url)));
const within = (v, target, tol = 0.1) => Math.abs(v - target) <= tol * target;

test('inside and iou', () => {
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1]];
  assert.ok(inside(sq, 0.5, 0.5));
  assert.ok(!inside(sq, 1.5, 0.5));
  assert.equal(iou([1, 1, 0, 0], [1, 1, 0, 0]), 1);
  assert.equal(iou([1, 1, 0, 0], [0, 1, 1, 0]), 1 / 3);
});

test('the built zone matches add-on 4 §0 within ±10 % (outer end near the side, Krish; the middle size)', () => {
  const m = zoneMeasures(zone);
  for (const side of ['left', 'right']) {
    const s = m[side];
    assert.ok(within(s.width, 0.2), `${side} width ${s.width}`);
    assert.ok(s.outerGap >= 0.02 && s.outerGap <= 0.03, `${side} outer gap ${s.outerGap}`);
    assert.ok(within(s.centre, 0.54), `${side} centre ${s.centre}`);
    assert.ok(within(s.aspect, 1.65), `${side} aspect ${s.aspect}`);
    assert.ok(s.brow >= 14 && s.brow <= 18, `${side} brow ${s.brow}`);
    assert.ok(s.outerOverInner > 1, `${side}: the outer end taller than the inner end`);
  }
  // mirror images of each other, left and right
  assert.ok(Math.abs(m.left.inner - m.right.inner) < 0.01);
});

test('the outlines: one closed curve per side, each on its own side of the centre line', () => {
  const o = zoneOutlines(zone);
  assert.equal(o.length, 2);
  for (const { side, poly, back } of o) {
    assert.ok(poly.length >= 80 && poly.length <= 120);
    assert.ok(poly.every(([r]) => (side === 'right' ? r > 0 : r < 0)), side);
    assert.ok(Number.isFinite(back));
  }
});

test('the lid runs parallel to the LED strip, from below the whole lamp to above it', () => {
  for (const side of ['left', 'right']) {
    const { k } = topEdge(outline[side].points);
    // the brow falls toward the centre line: on the right image the inner end is on the left (v grows as u falls)
    assert.ok(side === 'right' ? k < 0 : k > 0, `${side} slope ${k}`);
    for (const u of [0, 0.5, 1]) {
      assert.ok(k * u + lidEdge(k, 0) >= 1, 'shut: the edge below the lamp');
      assert.ok(k * u + lidEdge(k, 1) <= 0, 'open: the edge above it');
    }
  }
});

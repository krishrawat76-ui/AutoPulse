// The intro straightens the painted models' steered front wheels (spec 5A, Krish's review of phase 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { straightenAngle } from '../src/intro/ignition/wheels.js';

/** A tyre (radius r, half-width w) as points, its axle along z, then steered by `steer` about +Y. */
function tyre(r, w, steer) {
  const pts = [];
  const c = Math.cos(steer), s = Math.sin(steer);
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * 2 * Math.PI;
    for (const z of [-w, w]) {
      const x = r * Math.cos(t), y = r * Math.sin(t);
      pts.push(c * x + s * z, y, -s * x + c * z);
    }
  }
  return pts;
}

test('turns a steered wheel back to straight, either way', () => {
  const side = { x: 0, z: 1 };
  for (const steer of [25, -25, 12, 0].map((d) => (d * Math.PI) / 180)) {
    const a = straightenAngle(tyre(0.34, 0.13, steer), side);
    assert.ok(Math.abs(a + steer) < (0.6 * Math.PI) / 180, `steer ${((steer * 180) / Math.PI).toFixed(0)} -> ${((a * 180) / Math.PI).toFixed(2)}`);
  }
});

test('works for a car whose side axis is x', () => {
  const pts = tyre(0.34, 0.13, 0.4);
  const swapped = [];
  for (let i = 0; i < pts.length; i += 3) swapped.push(-pts[i + 2], pts[i + 1], pts[i]);   // the same tyre, turned 90 deg
  const a = straightenAngle(swapped, { x: 1, z: 0 });
  assert.ok(Math.abs(a + 0.4) < 0.011);
});

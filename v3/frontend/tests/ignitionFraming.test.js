// Spec 5A §3: the hold frames the car at a given share of the viewport's width.
import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceForWidth } from '../src/intro/ignition/framing.js';

test('the projected width at that distance is the asked share of the viewport', () => {
  for (const [W, H] of [[1440, 900], [1280, 800], [1920, 1080]]) {
    const d = distanceForWidth(2, 0.45, W, H, 30);
    const hfov = 2 * Math.atan(Math.tan((30 * Math.PI) / 360) * (W / H));
    const share = 2 / (2 * d * Math.tan(hfov / 2));
    assert.ok(Math.abs(share - 0.45) < 1e-9, `${W}x${H}`);
  }
  assert.ok(distanceForWidth(2, 0.45, 1440, 900) > distanceForWidth(2, 0.8, 1440, 900));   // smaller share: further away
});

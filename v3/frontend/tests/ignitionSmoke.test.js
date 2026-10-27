// Spec 5D add-on 3 §2: the smoke's hard limits (smoke.js). Round 8's bug: a sprite's allowed rise was fixed where it
// spawned and it then drifted across the whole frame; each sprite now wraps inside its own band.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BED, PLATFORM, RISE, SPRITES, bedTop, wrapInBand } from '../src/intro/ignition/smoke.js';

test('wrapInBand stays inside its band at any time, forward and back', () => {
  for (const t of [0, 0.5, 8, 60, 180, 3600, 86400, -5]) {
    for (const r0 of [-3.7, -3, -2.5]) {
      const r = wrapInBand(r0, -3.7, 1.2, 0.05, t);
      assert.ok(r >= -3.7 && r < -2.5 + 1e-9, `t=${t} r0=${r0} -> ${r}`);
    }
  }
});

test("the bed: a level top surface at 15 % of the frame's height above the ground (Krish)", () => {
  assert.equal(PLATFORM, 0.15);
  const frameH = 2.23;                           // the frame's height at the car, 1440 x 900 stop framing (m)
  assert.ok(Math.abs(bedTop(frameH) - 0.15 * frameH) < 1e-9);
  assert.ok(bedTop(0) > 0.25 && bedTop(0) < 0.4, 'a sensible top before the frame is known');
  assert.equal(Math.max(...BED.map((L) => L.f)), 1, 'the top layer is the top surface');
  assert.ok(BED.every((L) => L.f > 0 && L.f <= 1 && L.alpha <= 0.35));
});

test('sprites: a fixed count, low bands low, the side wisps at the edges, the haze faint', () => {
  assert.ok(SPRITES.reduce((s, B) => s + B.n, 0) <= 40);
  for (const B of SPRITES) {
    if (B.top === null) assert.ok(B.alpha[1] <= 0.03, `${B.name}: the high haze is faint`);
    else if (typeof B.top === 'number') assert.ok(B.top <= 0.35, `${B.name}: no higher than the bumper's lower edge`);
    else assert.ok(B.top === 'bumper' || B.top === 'rise', `${B.name}: a known band top`);
  }
  // Krish: the haze radiates only a little above the bed's top
  assert.ok(RISE <= 0.15);
  for (const B of SPRITES.filter((b) => /wisps/.test(b.name))) assert.ok(Math.min(...B.lat.map(Math.abs)) >= 2.4, `${B.name}: only at the edges`);
});

// Spec 5F: the HUD beats and the footprint match.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BEATS, HUD_END, beatMiddle, fogLevel, lampGlow, scanU } from '../src/intro/ignition/hud.js';
import { applyMatch, matchFootprint, xrayFrame } from '../src/intro/ignition/footprint.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('the beats are the spec 5F table, and the HUD ends at 3.0 s', () => {
  assert.deepEqual(BEATS.scan, [0, 0.8]);
  assert.deepEqual(BEATS.lock, [0.6, 1.6]);
  assert.deepEqual(BEATS.assemble, [1.4, 2.6]);
  assert.deepEqual(BEATS.verdict, [2.6, 3.0]);
  assert.equal(HUD_END, 3.0);
});

test('the scan line starts at the bonnet, ends past the rear, and never goes backwards', () => {
  assert.equal(scanU(-1), 0);
  assert.equal(scanU(0), 0);
  assert.equal(scanU(0.8), 1);
  assert.equal(scanU(5), 1);
  let last = 0;
  for (let t = 0; t <= 0.8; t += 0.02) { const u = scanU(t); assert.ok(u >= last); last = u; }
  near(scanU(0.4), 0.5);
});

test('the fog platform is untouched until the scan starts and gone by 1.4 s', () => {
  assert.equal(fogLevel(-1), 1);
  assert.equal(fogLevel(0), 1);
  assert.equal(fogLevel(1.4), 0);
  assert.equal(fogLevel(3), 0);
  assert.ok(fogLevel(0.7) > 0 && fogLevel(0.7) < 1);
});

test('a lamp glow waits for the line, holds until the assemble beat, and is out 0.4 s later', () => {
  assert.equal(lampGlow(0.1, false), 0);
  assert.equal(lampGlow(0.1, true), 1);
  assert.equal(lampGlow(1.4, true), 1);
  near(lampGlow(1.6, true), 0.5);
  assert.equal(lampGlow(1.8, true), 0);
  assert.equal(lampGlow(2.5, true), 0);
});

test('look-dev freezes each beat in its middle', () => {
  near(beatMiddle('scan'), 0.4);
  near(beatMiddle('lock'), 1.1);
  near(beatMiddle('assemble'), 2.0);
  near(beatMiddle('verdict'), 2.8);
  assert.equal(beatMiddle('nope'), null);
});

// a sedan-ish x-ray model facing +x, 4.6 x 1.8 m, centred off the origin; a coupé facing -z, 4.4 x 1.9 m
const sedan = { fwd: [1, 0], side: [0, 1], box: { min: [-1.0, 0, 0.3], max: [3.6, 1.45, 2.1] } };
const coupe = { fwd: [0, -1], width: 1.9, centre: [0.2, 0.8, -0.4], minY: 0.02 };

test('the x-ray model lands in the coupé\'s footprint: same centre on the ground, same width, same heading', () => {
  const m = matchFootprint(coupe, sedan);
  const X = xrayFrame(sedan);
  near(X.width, 1.8);
  near(m.scale, 1.9 / 1.8);
  // its plan centre and its lowest point
  const c = applyMatch(m, [X.centre[0], X.minY, X.centre[1]]);
  near(c[0], coupe.centre[0]);
  near(c[2], coupe.centre[2]);
  near(c[1], coupe.minY);
  // its width across the (turned) side axis is the coupé's
  const a = applyMatch(m, [X.centre[0], 0, X.centre[1] - 0.9]), b = applyMatch(m, [X.centre[0], 0, X.centre[1] + 0.9]);
  near(Math.hypot(a[0] - b[0], a[2] - b[2]), 1.9);
  // its forward axis now points where the coupé's does
  const o = applyMatch(m, [0, 0, 0]), f = applyMatch(m, [1, 0, 0]);
  const len = Math.hypot(f[0] - o[0], f[2] - o[2]);
  near((f[0] - o[0]) / len, coupe.fwd[0]);
  near((f[2] - o[2]) / len, coupe.fwd[1]);
});

test('the match keeps a model that already faces the same way unturned, and turns one that faces the other way by half a turn', () => {
  const same = matchFootprint({ ...coupe, fwd: [1, 0] }, sedan);
  near(same.yaw, 0);
  const back = matchFootprint({ ...coupe, fwd: [-1, 0] }, sedan);
  near(Math.abs(back.yaw), Math.PI);
  assert.equal(same.quat[1], 0);
});

test('the hand-off camera: a world pose read in the x-ray model\'s frame and back is the same pose', async () => {
  const { poseInCar, poseInWorld, unapplyMatch } = await import('../src/intro/ignition/footprint.js');
  const m = matchFootprint(coupe, sedan);
  const p = [1.3, 0.4, -2.2];
  unapplyMatch(m, applyMatch(m, p)).forEach((v, i) => near(v, p[i], 1e-9));
  const pos = [5.1, 1.6, 3.3], target = [0.2, 0.7, -0.4];
  const s = poseInCar(m, pos, target);
  const w = poseInWorld(m, s);
  w.pos.forEach((v, i) => near(v, pos[i], 1e-9));
  w.target.forEach((v, i) => near(v, target[i], 1e-9));
});

test('after the transform: lock 0-1.0, assemble 0.8-2.0, verdict 2.0-2.4 (nominal s); the swing eases on the spec curve', async () => {
  const H = await import('../src/intro/ignition/hud.js');
  assert.deepEqual(H.HUD.assemble, [0.8, 2.0]);
  assert.equal(H.HUD.end, 2.4);
  near(H.hudH(H.hudW(1.3, 1.6), 1.6), 1.3);
  near(H.assembleAt(1.6), 1.6 + 0.8 * 0.5);
  assert.equal(H.swingAt(0.5), 0);
  assert.equal(H.swingAt(2.0), 1);
  let last = 0;
  for (let h = 0.8; h <= 2.0; h += 0.01) { const u = H.swingAt(h); assert.ok(u >= last - 1e-12 && u <= 1); last = u; }
  near((await import('../src/intro/ignition/wake.js')).cubicBezier(0.25, 0.1, 0.25, 1)(0.5), 0.8024, 1e-3);   // CSS 'ease'
  // the lock-on drift starts and ends at rest: the swing starts from a still camera
  assert.equal(H.lockDrift(0), 0);
  near(H.lockDrift(0.8), H.LOCK_DRIFT);
  assert.ok(Math.abs(H.lockDrift(0.8) - H.lockDrift(0.79)) < 1e-4);
});

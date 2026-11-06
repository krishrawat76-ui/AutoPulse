// v4 camera director (src/stage/director.js): the tab-transition matrix (spec 01 §9.3), the dive and
// pull-out sweeps, continuity when a transition is interrupted, and the reduced-motion path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Director, RAIL, poseFor, transitionFor, tween, wrap } from '../src/stage/director.js';

const GEO = { fwd: [1, 0], side: [0, 1], engine: [1.4, 0.75, 0], radius: 2.6, centerY: 0.7,
  zones: { engine: [1.4, 0.75, 0], fuel: [-1.6, 0.4, 0.5], tyre_fl: [1.35, 0.33, 0.78] } };
const CTX = { geo: GEO, W: 1440, H: 900 };
const SLOT = { x: 356, y: 70, w: 748, h: 490 };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// spec 01 §9.3, row = from, column = to
const MATRIX = {
  overview: { check: 'glide', drive: 'lightsDown', signatures: 'dive', insights: 'lightsDown', evidence: 'lightsDown' },
  check: { overview: 'glide', drive: 'lightsDown', signatures: 'dive', insights: 'lightsDown', evidence: 'lightsDown' },
  drive: { overview: 'lightsUp', check: 'lightsUp', signatures: 'lightsUp', insights: 'slide', evidence: 'slide' },
  signatures: { overview: 'pullout', check: 'pullout', drive: 'lightsDown', insights: 'lightsDown', evidence: 'lightsDown' },
  insights: { overview: 'lightsUp', check: 'lightsUp', drive: 'slide', signatures: 'lightsUp', evidence: 'slide' },
  evidence: { overview: 'lightsUp', check: 'lightsUp', drive: 'slide', signatures: 'lightsUp', insights: 'slide' },
};

test('every one of the 30 tab pairs plays its named transition', () => {
  let n = 0;
  for (const from of RAIL) for (const to of RAIL) {
    const t = transitionFor(from, to);
    if (from === to) { assert.equal(t, null); continue; }
    assert.equal(t.kind, MATRIX[from][to], `${from} -> ${to}`);
    n++;
  }
  assert.equal(n, 30);
});

test('durations, sweeps and panel timing follow §9.2', () => {
  assert.deepEqual([transitionFor('overview', 'signatures').dur, transitionFor('overview', 'signatures').panelBase], [2300, 0.6]);
  assert.equal(transitionFor('check', 'signatures').dur, 2000);
  assert.equal(transitionFor('signatures', 'overview').dur, 1900);
  assert.equal(transitionFor('signatures', 'check').dur, 1700);
  assert.equal(transitionFor('overview', 'check').dur, 1200);
  assert.equal(transitionFor('overview', 'drive').dur, 700);
  assert.equal(transitionFor('overview', 'drive').panelBase, 0.1);
  const up = transitionFor('insights', 'signatures');
  assert.deepEqual([up.dur, up.dive, up.panelBase], [1800, true, 0.25]);
  assert.equal(transitionFor('drive', 'overview').dur, 900);
  assert.equal(transitionFor('drive', 'evidence').dir, 1);     // lower on the rail: rises from below
  assert.equal(transitionFor('evidence', 'drive').dir, -1);
});

test('B8: panel base delays, and the old panels cross-fade with the new ones', () => {
  const base = (a, b) => transitionFor(a, b).panelBase;
  assert.deepEqual([base('overview', 'signatures'), base('signatures', 'overview'), base('overview', 'check'),
    base('overview', 'drive'), base('drive', 'overview'), base('drive', 'insights')], [0.6, 0.35, 0.15, 0.1, 0.25, 0.05]);
  for (const [a, b] of [['overview', 'signatures'], ['overview', 'check'], ['drive', 'insights'], ['check', 'evidence']]) {
    const t = transitionFor(a, b);
    // the leave fade (0.18 s) starts no later than the first new panel and ends at least 0.1 s after it: the two
    // cross-fade, so there is no empty screen between them
    assert.ok(t.panelLeave >= 0 && t.panelLeave <= t.panelBase, `${a} -> ${b}: late`);
    assert.ok(t.panelLeave + 0.18 >= t.panelBase + 0.1, `${a} -> ${b}: gap`);
  }
  assert.equal(transitionFor('overview', 'drive', { reduced: true }).panelLeave, 0);
});

test('without a paired vehicle the car tabs behave like tabs without the car', () => {
  assert.equal(transitionFor('overview', 'signatures', { car: false }).kind, 'slide');
  assert.equal(transitionFor('insights', 'overview', { car: false }).kind, 'slide');
});

test('reduced motion: every car transition is a 0.25 s cross-fade', () => {
  for (const from of RAIL) for (const to of RAIL) {
    const t = transitionFor(from, to, { reduced: true });
    if (!t) continue;
    assert.ok(t.kind === 'fade' || t.kind === 'slide');
    assert.equal(t.dur, 250);
  }
  const s = tween('fade', { az: 0, el: 0, dist: 10, fov: 30, tx: 0, ty: 0, tz: 0, xray: 0, opacity: 1, sx: 0, sy: 0 },
    { az: 2, el: 1, dist: 3, fov: 34, tx: 1, ty: 1, tz: 1, xray: 1, opacity: 1, sx: 9, sy: 9 }, 0.25, 2);
  assert.equal(s.az, 0);                          // no camera move while fading out
  assert.ok(near(s.opacity, 0.5));
});

test('Cockpit -> Signature lab orbits the long way (>= 1.65 pi) and lands on the dive shot', () => {
  const d = new Director();
  d.set({ shot: 'turntable', rect: SLOT, anchor: 0.68 }, null, CTX, 0);
  const start = { ...d.state };
  d.set({ shot: 'engine-dive', rect: SLOT, anchor: 0.68 }, transitionFor('overview', 'signatures'), CTX, 0);
  assert.ok(d.anim.d >= 1.65 * Math.PI);
  const mid = d.update(1150, 0.016, CTX);
  assert.ok(mid.xray > 0 && mid.xray < 1);
  const end = d.update(2300, 0.016, CTX);
  const target = poseFor({ shot: 'engine-dive', rect: SLOT, anchor: 0.68 }, CTX, end);
  assert.ok(near(wrap(end.az - target.az), 0, 1e-9));
  assert.equal(end.xray, 1);
  assert.ok(end.dist < start.dist);
  assert.equal(d.anim, null);
});

test('Signature lab -> Cockpit pulls out the long way (>= 1.1 pi) and the x-ray clears', () => {
  const d = new Director();
  d.set({ shot: 'engine-dive', rect: SLOT, anchor: 0.68 }, null, CTX, 0);
  d.set({ shot: 'turntable', rect: SLOT, anchor: 0.68 }, transitionFor('signatures', 'overview'), CTX, 0);
  assert.ok(d.anim.d >= 1.1 * Math.PI);
  const end = d.update(1900, 0.016, CTX);
  assert.equal(end.xray, 0);
});

test('an interrupt starts from the current camera, never snaps', () => {
  const d = new Director();
  d.set({ shot: 'turntable', rect: SLOT, anchor: 0.68 }, null, CTX, 0);
  for (let i = 0; i < 3; i++) {                  // Cockpit -> Signature -> Cockpit, three times, quickly
    d.set({ shot: 'engine-dive', rect: SLOT, anchor: 0.68 }, transitionFor('overview', 'signatures'), CTX, i * 1600);
    const before = { ...d.update(i * 1600 + 700, 0.016, CTX) };
    d.set({ shot: 'turntable', rect: SLOT, anchor: 0.68 }, transitionFor('signatures', 'overview'), CTX, i * 1600 + 700);
    const after = d.update(i * 1600 + 700, 0.016, CTX);
    for (const f of ['az', 'el', 'dist', 'fov', 'xray', 'tx', 'ty', 'tz', 'sx', 'sy']) assert.ok(near(before[f], after[f], 1e-6), `${f} jumped`);
  }
  const end = d.update(10000, 0.016, CTX);
  assert.equal(end.xray, 0);                       // no stuck x-ray
});

test('lights down fades the car out and the stage goes idle; lights up brings it back', () => {
  const d = new Director();
  d.set({ shot: 'turntable', rect: SLOT, anchor: 0.68 }, null, CTX, 0);
  d.set({ shot: 'away' }, transitionFor('overview', 'insights'), CTX, 0);
  d.update(350, 0.016, CTX);
  assert.ok(d.active);
  const end = d.update(700, 0.016, CTX);
  assert.equal(end.opacity, 0);
  assert.equal(d.active, false);                   // nothing to draw: the stage stops rendering
  d.update(5000, 0.016, CTX);                      // paused at rest
  assert.equal(d.state.opacity, 0);
  d.set({ shot: 'turntable', rect: SLOT, anchor: 0.68 }, transitionFor('insights', 'overview'), CTX, 6000);
  assert.equal(d.update(6000, 0.016, CTX).opacity, 0);
  assert.ok(near(d.update(6900, 0.016, CTX).opacity, 1));
});

test('Health check focus keeps the target on the car centre and turns the zone towards the camera', () => {
  const rect = { x: 100, y: 80, w: 640, h: 720 };
  const p = poseFor({ shot: 'focus', zone: 'engine', rect }, CTX);
  assert.deepEqual([p.tx, p.ty, p.tz], [0, 0.7, 0]);
  assert.ok(near(p.az, Math.atan2(1.4, 0) + 0.35));
  assert.equal(p.xray, 0.35);
  const t = poseFor({ shot: 'inspect', rect }, CTX);
  assert.ok(p.dist >= 0.75 * t.dist - 1e-9);
});

// spec 5M: the idle motion stops 30 s after the last input, so a still dashboard draws nothing
test('5M: the turntable eases to a stop after IDLE_STOP without input, and starts again on input', async () => {
  const { IDLE_STOP } = await import('../src/stage/director.js');
  const d = new Director();
  d.set({ shot: 'turntable', rect: SLOT, anchor: 0.68 }, null, CTX, 0);
  let t = 0;
  const run = (ms) => { for (const end = t + ms; t < end; t += 16) d.update(t, 0.016, CTX); };
  run(1000);
  assert.ok(d.active && d.idleMoving);              // the user is around: it turns
  const az0 = d.state.az;
  run(IDLE_STOP + 5000);                            // nobody for 30 s: it eases out (~3.7 s)
  assert.equal(d.motion, 0);
  assert.equal(d.active, false);                    // a visible car standing still: the stage may rest
  const az1 = d.state.az;
  assert.ok(az1 > az0);
  run(2000);
  assert.equal(d.state.az, az1);                    // stopped, not drifting
  d.poke(t);                                        // any input
  run(3000);
  assert.ok(d.active && d.motion > 0.9 && d.state.az > az1);
});

test('5M: hold (tab hidden, window blurred, car scrolled away) stops the motion at once; the sway freezes in place', () => {
  const d = new Director();
  d.set({ shot: 'engine-dive', rect: SLOT, anchor: 0.68 }, null, CTX, 0);
  let t = 0;
  const run = (ms) => { for (const end = t + ms; t < end; t += 16) d.update(t, 0.016, CTX); };
  run(500);
  d.hold = true;
  run(6000);
  assert.equal(d.idleMoving, false);
  const az = d.state.az;
  run(1000);
  assert.equal(d.state.az, az);
  d.hold = false;
  d.poke(t);
  run(1500);
  assert.ok(d.idleMoving);
  assert.ok(Math.abs(d.state.az - az) < 0.2);      // picks up where it froze, no jump
});

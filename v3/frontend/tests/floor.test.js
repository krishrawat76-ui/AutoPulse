// Spec 5I: the stage's floor. A faint perspective grid (1 px lines, ~5 % at the car, nothing by 1.5 car lengths) and a soft pool
// tinted by health (neutral, amber, red; a glow in the dark theme and a shadow in the light theme) that eases over ~600 ms.
import test from 'node:test';
import assert from 'node:assert/strict';

// carModel.js draws two radial textures on canvases: a stand-in is enough here
globalThis.document = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillStyle: '' }), width: 0, height: 0 }) };
globalThis.window ??= globalThis;
const { makeFloor, FLOOR_MOODS, GRID, MOOD_MS, carLength } = await import('../src/stage/carModel.js');

const C = { ink: '#EEEAE3', part: '#A29B90', status: { ok: '#888', info: '#7aa', warning: '#E9B35A', critical: '#FF6A3D' } };
const pool = (f) => f.group.children[0].children.find((o) => o.isMesh && o.scale.x > 1.3);   // the pool (1.4 wide); the contact shadow is 1.22
const grid = (f) => f.group.children[0].children.find((o) => o.isLineSegments);

test('the grid: 1 px lines at about 5 %, fading to nothing within 1.5 car lengths', () => {
  assert.equal(GRID.alpha, 0.05); assert.equal(GRID.reach, 1.5);
  const f = makeFloor(C, 'dark');
  const g = grid(f), P = g.geometry.attributes.position, A = g.geometry.attributes.color;
  let peak = 0, farthest = 0, bad = 0;
  for (let i = 0; i < P.count; i++) {
    const a = A.getW(i), r = Math.hypot(P.getX(i), P.getZ(i));
    peak = Math.max(peak, a);
    if (a > 0.0005) farthest = Math.max(farthest, r);
    if (r >= GRID.reach - 1e-6 && a > 1e-6) bad++;
  }
  assert.ok(peak >= 0.04 && peak <= 0.06, `peak alpha ${peak}`);
  assert.ok(farthest < GRID.reach, `visible out to ${farthest} car lengths`);
  assert.equal(bad, 0, 'nothing drawn at or beyond 1.5 car lengths');
  assert.equal(g.material.linewidth, 1, '1 px');
  assert.ok(Math.abs(P.getY(0) - 0.002) < 1e-9, 'on the floor');
  f.dispose();
});

test('the pool: neutral when healthy, amber on a warning, red on critical; a light pool in the dark, a shadow in the light', () => {
  for (const theme of ['dark', 'light']) {
    const m = FLOOR_MOODS[theme];
    assert.equal(m.ok.colour, 'ink'); assert.equal(m.warning.colour, 'warning'); assert.equal(m.critical.colour, 'critical');
    assert.ok(m.ok.strength < m.warning.strength && m.warning.strength <= m.critical.strength && m.critical.strength <= 0.6, 'low opacity');
  }
  assert.equal(pool(makeFloor(C, 'dark')).material.blending, 2, 'additive: a glow');
  assert.equal(pool(makeFloor(C, 'light')).material.blending, 1, 'normal: a soft shadow');
});

test('the tint eases to a new health in about 600 ms, and the first value is taken at once', () => {
  const f = makeFloor(C, 'dark'); f.set(1);
  const p = pool(f);
  f.mood('ok');
  assert.equal(p.material.color.getHexString(), 'eeeae3'); assert.ok(Math.abs(p.material.opacity - FLOOR_MOODS.dark.ok.strength) < 1e-6, 'no fade-in from nothing on the first value');
  f.mood('critical');
  let t = 0, steps = 0;
  const share = () => (p.material.opacity - FLOOR_MOODS.dark.ok.strength) / (FLOOR_MOODS.dark.critical.strength - FLOOR_MOODS.dark.ok.strength);
  const marks = {};
  while (f.tick(1 / 60) && steps++ < 600) { t += 1000 / 60; if (marks.half === undefined && share() >= 0.5) marks.half = t; if (marks.most === undefined && share() >= 0.9) marks.most = t; }
  assert.ok(MOOD_MS === 600 && marks.most > 350 && marks.most < 750, `90 % there after ${Math.round(marks.most)} ms`);
  assert.ok(marks.half < marks.most);
  assert.equal(p.material.color.getHexString(), 'ff6a3d');
  assert.ok(Math.abs(p.material.opacity - FLOOR_MOODS.dark.critical.strength) < 1e-6);
  f.mood('critical'); assert.equal(f.tick(1 / 60), false, 'nothing moving: the stage may stop rendering');
});

test('the floor follows the stage\'s fade and the car\'s size', () => {
  const f = makeFloor(C, 'dark'); f.mood('warning');
  f.set(0); assert.equal(f.group.visible, false);
  f.set(0.5); assert.equal(f.group.visible, true);
  assert.ok(Math.abs(pool(f).material.opacity - 0.5 * FLOOR_MOODS.dark.warning.strength) < 1e-6);
  f.fitTo(4.98); assert.ok(Math.abs(f.group.children[0].scale.x - 4.98) < 1e-9);
  assert.ok(Math.abs(carLength({ box: { min: [-2.49, 0, -1.21], max: [2.49, 1.5, 1.21] } }) - 4.98) < 1e-9);
});

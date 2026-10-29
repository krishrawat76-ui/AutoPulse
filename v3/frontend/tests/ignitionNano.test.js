// Spec 5F add-on 2, the nano flip: the plan's rules (roles, roll paths, the wave, the reveal grid) and the built plans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  CUBE, F, FLY, MAX_STEPS, ROLE, ROLL_STEP, STRIDE, TURN, decodePlan, encodePlan, fillGrid, gridAt, growLanding, growsAt,
  poisson, revealAt, rng, roleOf, rollPath, turnTime, waveTime,
} from '../src/intro/ignition/nano/planCore.js';

test('roles: within one cube of the paired car a cube stays, beyond it (out or in) it folds; grow only past one cube', () => {
  const s = CUBE;
  assert.equal(roleOf(0, s), ROLE.stay);
  assert.equal(roleOf(0.99 * s, s), ROLE.stay);
  assert.equal(roleOf(-0.99 * s, s), ROLE.stay);
  assert.equal(roleOf(1.01 * s, s), ROLE.fold);
  assert.equal(roleOf(-1.5 * s, s), ROLE.fold);
  assert.equal(growsAt(1.01 * s, s), true);
  assert.equal(growsAt(0.99 * s, s), false);
});

test('a roll path steps one cube width at a time, ends exactly on the target, and flies past 8 steps', () => {
  const s = CUBE;
  const project = (p) => ({ p, n: [0, 1, 0] });
  const target = { p: [5 * s, 0, 0], n: [0, 1, 0] };
  const r = rollPath([0, 0, 0], target.p, target, s, project);
  assert.equal(r.fly, false);
  assert.equal(r.steps.length, 5);
  assert.deepEqual(r.steps[4], target);
  let prev = [0, 0, 0];
  for (const w of r.steps) {
    const d = Math.hypot(w.p[0] - prev[0], w.p[1] - prev[1], w.p[2] - prev[2]);
    assert.ok(d <= s * 1.0001 && d > 0.5 * s, `step ${d}`);
    prev = w.p;
  }
  const near = rollPath([0, 0, 0], [0.3 * s, 0, 0], { p: [0.3 * s, 0, 0], n: [0, 1, 0] }, s, project);
  assert.equal(near.steps.length, 1);
  const at8 = rollPath([0, 0, 0], [8 * s, 0, 0], { p: [8 * s, 0, 0], n: [0, 1, 0] }, s, project);
  assert.equal(at8.fly, false);
  assert.equal(at8.steps.length, MAX_STEPS);
  const far = rollPath([0, 0, 0], [8.5 * s, 0, 0], { p: [8.5 * s, 0, 0], n: [0, 1, 0] }, s, project);
  assert.equal(far.fly, true);
  assert.equal(far.steps.length, 1);
  assert.equal(growLanding(1, 5, false), 1 + 5 * ROLL_STEP);
  assert.equal(growLanding(1, 1, true), 1 + FLY);
});

test('the wave runs nose to tail in about 1.1 s, a little later higher up', () => {
  const nose = 2.36, length = 4.72;
  assert.equal(waveTime(nose, nose, length, 0, 0), 0.05);
  assert.ok(Math.abs(waveTime(nose - length, nose, length, 0, 0) - 1.05) < 1e-12);
  let last = -1;
  for (let x = nose; x >= nose - length; x -= 0.1) { const t = waveTime(x, nose, length, 0.5, 0); assert.ok(t > last); last = t; }
  assert.ok(waveTime(0, nose, length, 1, 0) > waveTime(0, nose, length, 0, 0));
  assert.ok(waveTime(nose - length, nose, length, 1, 1) <= 1.2);
});

test('the turns: one 180° move in 0.24 s, or two 90° steps of 0.13 s with a 0.08 s pause', () => {
  assert.equal(turnTime(0), TURN.single);
  assert.equal(turnTime(0), 0.24);
  assert.ok(Math.abs(turnTime(1) - 0.34) < 1e-12);
});

test('blue noise keeps every pair of cubes at least the spacing apart', () => {
  const r = rng(7);
  const pts = Array.from({ length: 4000 }, () => [r(), r() * 0.5, r() * 0.2]);
  const kept = poisson(pts, pts.map((_, i) => i), 0.05);
  assert.ok(kept.length > 100);
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
    const a = pts[kept[i]], b = pts[kept[j]];
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= 0.05 - 1e-12);
  }
});

test('the reveal grid: the nearest landing within reach; empty beyond it falls back to the wave + 0.3 s; forced at the dissolve', () => {
  const dims = [20, 10, 10], min = [0, 0, 0], max = [2, 1, 1];
  const grid = fillGrid(dims, min, max, [{ p: [0.05, 0.05, 0.05], t: 0.4 }, { p: [1.95, 0.95, 0.95], t: 1.2 }], 3);
  assert.equal(gridAt(grid, dims, min, max, [0.05, 0.05, 0.05]), 0.4);
  assert.equal(gridAt(grid, dims, min, max, [0.25, 0.05, 0.05]), 0.4);      // 2 voxels away: within reach
  assert.equal(gridAt(grid, dims, min, max, [1.95, 0.95, 0.85]), 1.2);
  assert.equal(gridAt(grid, dims, min, max, [1.0, 0.5, 0.5]), null);        // far from both: empty
  assert.equal(gridAt(grid, dims, min, max, [3, 0, 0]), null);              // outside the grid
  const wave = (p) => 0.05 + p[0] * 0.5;
  assert.equal(revealAt(grid, dims, min, max, [1.0, 0.5, 0.5], wave), wave([1.0, 0.5, 0.5]) + 0.3);
  assert.equal(revealAt(grid, dims, min, max, [0.05, 0.05, 0.05], wave), 0.4);
  // nothing can stay hidden: forced at the dissolve
  assert.equal(revealAt(grid, dims, min, max, [1.0, 0.5, 0.5], wave, true), 0);
});

test('a plan survives its file format', () => {
  const cubes = new Float32Array(2 * STRIDE).map((_, i) => i * 0.5);
  const paths = new Float32Array(48).map((_, i) => -i);
  const grid = new Uint16Array(3 * 2 * 1).map((_, i) => i * 7);
  const bin = encodePlan({ count: 2, paths: 1, grid: { dims: [3, 2, 1], min: [0, 0, 0], max: [1, 1, 1] } }, cubes, paths, grid);
  const back = decodePlan(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  assert.deepEqual(Array.from(back.cubes), Array.from(cubes));
  assert.deepEqual(Array.from(back.paths), Array.from(paths));
  assert.deepEqual(Array.from(back.grid), Array.from(grid));
  assert.equal(back.header.stride, STRIDE);
});

for (const paired of ['sedan', 'coupe']) {
  const file = new URL(`../public/intro/nano/plan-coupe-${paired}.bin`, import.meta.url);
  test(`the built plan coupe -> ${paired}: roles as the rules say, every cube lands by 2.1 s, grow cubes leave after their parent lands`, { skip: !existsSync(file) }, () => {
    const b = readFileSync(file);
    const { header, cubes } = decodePlan(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    let stay = 0, grow = 0, fold = 0;
    for (let i = 0; i < header.count; i++) {
      const c = (k) => cubes[i * STRIDE + F[k]];
      const role = c('role');
      if (role === ROLE.stay) stay++; else if (role === ROLE.grow) grow++; else fold++;
      assert.ok(c('landing') <= 2.1 + 1e-6, `cube ${i} lands at ${c('landing')}`);
      assert.ok(Math.abs(Math.hypot(c('nx'), c('ny'), c('nz')) - 1) < 1e-3);
      if (role === ROLE.grow) {
        const parent = c('fx');
        assert.equal(cubes[parent * STRIDE + F.role], ROLE.stay);
        assert.ok(c('start') >= cubes[parent * STRIDE + F.landing] - 1e-6);
        assert.ok(c('steps') === -1 || (c('steps') >= 1 && c('steps') <= MAX_STEPS));
      } else {
        assert.ok(Math.abs(c('landing') - c('start') - turnTime(c('turn'))) < 1e-5);
      }
    }
    assert.deepEqual({ stay, grow, fold }, { stay: header.counts.stay, grow: header.counts.grow, fold: header.counts.fold });
    if (paired === 'coupe') assert.deepEqual({ grow, fold }, { grow: 0, fold: 0 });
  });
}

// Spec 5F add-on 2, the nano flip: the plan's rules (roles, roll paths, the wave, the reveal grid) and the built plans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  CUBE, F, FLY, MAX_CHILDREN, MAX_STEPS, MOVE_SCALE, REST_SCALE, ROLE, ROLL_STEP, STAY_WIDTHS, STRIDE, TURN, decodePlan,
  encodePlan, facing, fillGrid, gridAt, growFront, growLanding, pairGreedy, poisson, revealAt, rng, roleOf, rollPath, spacingFor,
  turnTime, waveTime,
} from '../src/intro/ignition/nano/planCore.js';

test('roles: within 3 cube widths of the paired car a cube stays (and slides onto it); beyond, out or in, it is spare', () => {
  const s = CUBE;
  assert.equal(STAY_WIDTHS, 3);
  assert.equal(roleOf(0, s), ROLE.stay);
  assert.equal(roleOf(2.99 * s, s), ROLE.stay);
  assert.equal(roleOf(-2.99 * s, s), ROLE.stay);
  assert.equal(roleOf(3.01 * s, s), ROLE.fold);
  assert.equal(roleOf(-4 * s, s), ROLE.fold);
});

test('cubes are 1.15x at rest (no gaps at the blue-noise spacing), 0.85x while they turn or travel', () => {
  assert.equal(REST_SCALE, 1.15);
  assert.equal(MOVE_SCALE, 0.85);
  // a cube at rest covers a disc of half its drawn size; the spacing leaves the spec's 1.1 margin
  assert.ok(Math.abs((REST_SCALE * CUBE) / 2 / spacingFor(CUBE) - 1.1) < 1e-12);
});

test('spare cubes pair with places nearest pair first, each used once', () => {
  const pairs = pairGreedy([{ a: 0, b: 0, d: 5 }, { a: 0, b: 1, d: 1 }, { a: 1, b: 1, d: 2 }, { a: 1, b: 0, d: 3 }, { a: 2, b: 0, d: 4 }]);
  assert.equal(pairs.get(1), 0);       // the nearest pair goes first
  assert.equal(pairs.get(0), 1);       // then the nearest left for place 0
  assert.equal(pairs.size, 2);
});

test('growth spreads as a front: at most 3 children per cube, new cubes pass it on, nobody leaves before its parent lands', () => {
  // one landed cube at the end of a strip of 14 places 4 cm apart (a chain of 14 hops lands by 2.1 s)
  const targets = Array.from({ length: 14 }, (_, i) => ({ p: [0.04 * (i + 1), 0, 0] }));
  const plan = (from, t, rank) => {
    const start = from.landing + 0.02 * rank;
    const landing = start + 0.07;
    return landing > 2.1 ? null : { landing, start };
  };
  const res = growFront([{ p: [0, 0, 0], landing: 0.5 }], targets, { radius: 0.5, cell: 0.05, plan });
  assert.ok(res.every(Boolean), 'every place reached');
  const kids = new Map();
  for (const r of res) kids.set(r.parent, (kids.get(r.parent) ?? 0) + 1);
  assert.ok(Math.max(...kids.values()) <= MAX_CHILDREN);
  assert.ok([...kids.keys()].some((p) => p > 0), 'grown cubes became parents in turn');
  const landingOf = (node) => (node === 0 ? 0.5 : res.find((r) => r.node === node).landing);
  for (const r of res) assert.ok(r.start >= landingOf(r.parent) - 1e-12);
  // and a parent that already has 3 children takes no more
  const full = growFront([{ p: [0, 0, 0], landing: 0.5, kids: 3 }], targets.slice(0, 2), { radius: 0.5, cell: 0.05, plan });
  assert.ok(full.every((r) => r === null));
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

test('a cube turns monotonically to exactly 180° (no bounce, no overshoot), pauses on a side in the two-step turn, and shrinks while turning', async () => {
  const { scaleAt, turnProgress } = await import('../src/intro/ignition/nano/motion.js');
  for (const turn of [0, 1]) {
    let last = -1;
    for (let tau = -0.1; tau <= 0.5; tau += 0.002) {
      const k = turnProgress(tau, turn);
      assert.ok(k >= last - 1e-12 && k >= 0 && k <= 1, `turn ${turn} at ${tau}: ${k}`);
      last = k;
      const s = scaleAt(k);
      assert.ok(s >= MOVE_SCALE - 1e-12 && s <= REST_SCALE + 1e-12);
    }
    assert.equal(turnProgress(turnTime(turn) + 1e-6, turn), 1);
    assert.equal(turnProgress(0, turn), 0);
    assert.ok(Math.abs(scaleAt(1) - REST_SCALE) < 1e-12);
  }
  // the two-step turn holds on a circuit side through the pause
  assert.equal(turnProgress(TURN.step + 0.01, 1), 0.5);
  assert.equal(turnProgress(TURN.step + TURN.pause - 0.01, 1), 0.5);
  assert.ok(Math.abs(scaleAt(0.5) - MOVE_SCALE) < 1e-12);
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
  test(`the built plan coupe -> ${paired}: roles as the rules say, every cube lands by 2.1 s, travellers leave after they or their parent land`, { skip: !existsSync(file) }, () => {
    const b = readFileSync(file);
    const { header, cubes } = decodePlan(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const n = { stay: 0, grow: 0, fold: 0, move: 0 };
    const kids = new Map();
    for (let i = 0; i < header.count; i++) {
      const c = (k) => cubes[i * STRIDE + F[k]];
      const role = c('role');
      n[['stay', 'grow', 'fold', 'move'][role]]++;
      assert.ok(c('landing') <= 2.1 + 1e-6, `cube ${i} lands at ${c('landing')}`);
      assert.ok(Math.abs(Math.hypot(c('nx'), c('ny'), c('nz')) - 1) < 1e-3);
      assert.ok(c('steps') === -1 || (c('steps') >= 0 && c('steps') <= MAX_STEPS));
      if (role === ROLE.grow) {
        const parent = c('src');
        assert.ok(parent < i, 'a parent is listed before its child');
        const pr = cubes[parent * STRIDE + F.role];
        assert.ok(pr === ROLE.stay || pr === ROLE.move || pr === ROLE.grow);
        assert.ok(c('travel') >= cubes[parent * STRIDE + F.landing] - 1e-6);
        kids.set(parent, (kids.get(parent) ?? 0) + 1);
      } else if (role === ROLE.move) {
        assert.equal(c('src'), i);
        assert.ok(Math.abs(c('travel') - c('start') - turnTime(c('turn'))) < 1e-5, 'a move travels once its turn is done');
      } else {
        assert.ok(Math.abs(c('landing') - c('start') - turnTime(c('turn'))) < 1e-5);
        // a stay cube slides onto the paired skin: never further than 3 cube widths
        if (role === ROLE.stay && paired !== 'coupe') {
          const d = Math.hypot(c('lx') - c('px'), c('ly') - c('py'), c('lz') - c('pz'));
          // (three widths of the plan's cube size: a cube at the outline is drawn smaller, its rule is the same)
          assert.ok(d < STAY_WIDTHS * header.cubeSize + 1e-6, `stay ${i} slides ${d}`);
        }
      }
    }
    assert.deepEqual(n, { stay: header.counts.stay, grow: header.counts.grow, fold: header.counts.fold, move: header.counts.move });
    assert.ok(Math.max(0, ...kids.values()) <= MAX_CHILDREN);
    if (paired === 'coupe') assert.deepEqual({ grow: n.grow, fold: n.fold, move: n.move }, { grow: 0, fold: 0, move: 0 });
    else assert.ok(n.stay > 0.6 * (n.stay + n.fold + n.move), 'most of the coupé\'s cubes simply turn');
  });
}

test('a stay cube lands with the paired skin turned to its own side (no dark top facing out)', () => {
  assert.deepEqual(facing([0, 1, 0], [0, -0.8, 0.6]), [-0, 0.8, -0.6]);
  assert.deepEqual(facing([0, 1, 0], [0, 0.8, 0.6]), [0, 0.8, 0.6]);
  // and in every built plan: no stay cube lands facing against its own normal
  for (const car of ['coupe', 'sedan', 'suv', 'pickup', 'hatchback']) {
    const file = `public/intro/nano/plan-coupe-${car}.bin`;
    if (!existsSync(file)) continue;
    const b = readFileSync(file);
    const { header, cubes } = decodePlan(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    for (let i = 0; i < header.count; i++) {
      const g = (k) => cubes[i * STRIDE + F[k]];
      if (g('role') !== ROLE.stay) continue;
      assert.ok(g('nx') * g('lnx') + g('ny') * g('lny') + g('nz') * g('lnz') >= 0, `${car} cube ${i}`);
    }
  }
});

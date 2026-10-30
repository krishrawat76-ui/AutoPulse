// Spec 5F add-on 2, the nano flip: the plan's rules and its file format, as pure functions (no three.js, no DOM).
// Shared by the build-time script (scripts/nano/plan.mjs), the page (nano.js) and the tests.
//   - roles (Krish's rework after step 1: a clean wave of turning cubes, the car rebuilt from its own pieces):
//     a cube on the coupé's skin `stay`s where the paired car's skin is within 3 cube widths, sliding onto it during its
//     turn; further off it is spare: it `move`s to a place the paired car needs a cube (nearest first), or, if none is
//     left, `fold`s away; places still uncovered `grow` as a front from landed cubes (at most 3 children each);
//   - times: the wave nose -> tail; a turn is one 180° move or two 90° steps with a pause; a move travels after its
//     turn, a grow cube after its parent lands; both roll one cube width per step (more than 8 steps: they fly);
//   - cubes are 1.15x their size at rest (no gaps), 0.85x while turning or travelling (no two cut through each other);
//   - the reveal grid: per voxel, the landing time of the nearest landed cube (the x-ray shows there from then on).

/** Default cube size (m; Krish chose 7.5 cm on the step 2 strips: chunkier, closer to the film), and the look-dev range. */
export const CUBE = 0.075;
export const CUBE_RANGE = [0.04, 0.075];
/** A cube's scale at rest (no gaps between neighbours) and while it turns or travels (no two cut through each other). */
export const REST_SCALE = 1.15, MOVE_SCALE = 0.85;
/**
 * Blue-noise spacing with no gaps (spec §6.1: "1.1x overlap, so no gaps"). Dart throwing to saturation leaves every
 * surface point within the spacing of some cube's centre, and a cube at rest surely covers a disc of half its drawn
 * size round its centre, so the spacing is half the drawn size, with the spec's 1.1 margin.
 */
export const OVERLAP = 1.1;
export const spacingFor = (size) => (REST_SCALE * size) / (2 * OVERLAP);
/** A coupé cube stays (and slides onto the paired car's skin as it turns) within this many cube widths of it. */
export const STAY_WIDTHS = 3;
/** Growth spreads as a front: each landed cube passes it on to at most this many new cubes. */
export const MAX_CHILDREN = 3;

export const ROLE = { stay: 0, grow: 1, fold: 2, move: 3 };
export const ROLE_NAME = ['stay', 'grow', 'fold', 'move'];
/** The turn: 180° in one move (0.24 s), or two 90° steps (0.13 s each) with a 0.08 s pause on a circuit side. */
export const TURN = { single: 0.24, step: 0.13, pause: 0.08 };
export const ROLL_STEP = 0.07, FLY = 0.35, FOLD = 0.2, GROW_STAGGER = 0.02, MAX_STEPS = 8;
/** Zones a cube can belong to (the faulty one glows brighter), and how close to a zone's centre a cube must be (m). */
export const ZONES = ['engine', 'cooling', 'fuel', 'battery', 'tyre_fl', 'tyre_fr', 'tyre_rl', 'tyre_rr'];
export const ZONE_REACH = { engine: 0.6, cooling: 0.45, fuel: 0.4, battery: 0.35, tyre: 0.42 };
/** An empty reveal voxel (no landed cube within reach). */
export const GRID_EMPTY = 0xffff;

/**
 * Per-cube record (Float32), in this order. p/n/t: the rest pose (on the coupé; a grow cube: its landing pose);
 * l/ln: where it lands (stay: slid onto the paired skin; move, grow: its target; fold: where it is); src: the cube a grow
 * cube leaves from (a move: itself); travel: when a move or grow cube sets off; f: the edge a folding cube tips over.
 */
export const FIELDS = ['px', 'py', 'pz', 'nx', 'ny', 'nz', 'tx', 'ty', 'tz', 'size', 'role', 'start', 'turn', 'axis', 'zone',
  'landing', 'seed', 'path', 'steps', 'fx', 'fy', 'fz', 'lx', 'ly', 'lz', 'lnx', 'lny', 'lnz', 'src', 'travel'];
export const STRIDE = FIELDS.length;
export const F = Object.fromEntries(FIELDS.map((k, i) => [k, i]));
/** Per grow path: up to MAX_STEPS waypoints of [px, py, pz, nx, ny, nz]. */
export const PATH_STRIDE = MAX_STEPS * 6;

/** A small seeded random generator (mulberry32): the same plan every run. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * The wave's time at a point (spec §6.4): 0.05 + 1.0 · clamp((nose − along) / length) + 0.08 · height + 0.05 · noise.
 * `along`: the point along the car's forward axis; `nose`: the front's; `length`: the car's; `h`: height 0..1 from the
 * ground; `noise` 0..1. About 1.1 s from the nose to the tail.
 */
export function waveTime(along, nose, length, h, noise = 0) {
  return 0.05 + clamp01((nose - along) / length) + 0.08 * clamp01(h) + 0.05 * noise;
}

/**
 * The wave's time at a cube from its distance over the surface from the headlights (Krish's polish: the wave starts at
 * the two lamps and spreads across the front, then back along the sides and the roof): 0.05 + 1.0 · d / dMax + 0.03 ·
 * noise, so about 1.1 s on the designed clock from the lamps to the farthest cube.
 */
export function waveFromDistance(d, dMax, noise = 0) {
  return 0.05 + clamp01(d / dMax) + 0.03 * noise;
}

/**
 * The turn axis (Krish's polish: the turning band reads as a grid, not confetti): of the cube's two surface tangents
 * (t, and b = n × t) the one more nearly perpendicular to the wave's direction there, so every cube rolls over with the
 * wave; `sign` keeps the random direction. -> the axis code: bit 0 = b (else t), bit 1 = the other way round.
 */
export function axisAcrossWave(t, b, wave, sign) {
  const dt = Math.abs(t[0] * wave[0] + t[1] * wave[1] + t[2] * wave[2]);
  const db = Math.abs(b[0] * wave[0] + b[1] * wave[1] + b[2] * wave[2]);
  return (dt > db ? 1 : 0) + (sign < 0 ? 2 : 0);
}

/** How long a turn takes (0: one 180° move, 1: two 90° steps with a pause). */
export const turnTime = (turn) => (turn === 0 ? TURN.single : 2 * TURN.step + TURN.pause);

/**
 * A coupé cube's role from its distance to the paired car's skin (to the nearest point on it; a signed distance also
 * works, its sign doesn't matter): within STAY_WIDTHS cube widths it stays (and slides onto the paired skin during its
 * turn); further out or in it is spare (it moves to a place that needs a cube, or folds away: the plan decides which).
 */
export function roleOf(d, size) {
  return Math.abs(d) < STAY_WIDTHS * size ? ROLE.stay : ROLE.fold;
}

/**
 * The paired skin's normal at a stay cube's landing, turned to the cube's own side (`n`: the cube's outward normal). A
 * sample's normal is only "away from the car's middle", which a pillar, a windscreen or an inner panel gets backwards;
 * landed on it unturned, the cube's dark top (the coupé's paint) faced out and its glass in: a black block (step 4 fix).
 */
export function facing(n, qn) {
  return n[0] * qn[0] + n[1] * qn[1] + n[2] * qn[2] < 0 ? [-qn[0], -qn[1], -qn[2]] : qn;
}
/** A landing a stay cube prefers: its (turned) normal within 60° of the cube's own. */
export const AGREE = 0.5;

/** A paired-car point grows a cube when the paired car lies outside the coupé there by more than one cube. */
export const growsAt = (dOutside, size) => dOutside > size;

/**
 * The roll from a parent's position to a grow cube's target: one cube width per step along the surface. `project(p)`
 * puts a point back on the surface: -> { p: [x, y, z], n: [x, y, z] }. -> { fly, steps: [{ p, n }] } (the last step is
 * the target itself); more than MAX_STEPS steps: it flies there (one smooth curve) instead.
 */
export function rollPath(from, to, target, size, project) {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const n = Math.max(1, Math.ceil(d / size - 1e-9));
  if (n > MAX_STEPS) return { fly: true, steps: [target] };
  const steps = [];
  for (let i = 1; i < n; i++) {
    const k = i / n;
    steps.push(project([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k]));
  }
  steps.push(target);
  return { fly: false, steps };
}

/** When a grow cube lands: its start plus one roll step per waypoint, or the flight. */
export const growLanding = (start, steps, fly) => start + (fly ? FLY : steps * ROLL_STEP);

/** A uniform grid of points for nearest-neighbour queries (cell = the query radius you mostly use). */
export class SpatialHash {
  constructor(cell) { this.cell = cell; this.map = new Map(); this.pts = []; }
  key(x, y, z) { const c = this.cell; return `${Math.floor(x / c)},${Math.floor(y / c)},${Math.floor(z / c)}`; }
  add(i, x, y, z) {
    const k = this.key(x, y, z);
    let b = this.map.get(k);
    if (!b) this.map.set(k, (b = []));
    b.push(i);
    this.pts[i] = [x, y, z];
  }
  /** Is any point within r of (x, y, z)? */
  near(x, y, z, r) { return this.nearest(x, y, z, r) >= 0; }
  /** The nearest point's index within `maxR` (searched ring by ring) that `accept(index)` allows, or -1. */
  nearest(x, y, z, maxR = Infinity, accept = null) {
    const c = this.cell;
    const cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c);
    let best = -1, bd = maxR * maxR;
    const rings = Number.isFinite(maxR) ? Math.ceil(maxR / c) : 64;
    for (let r = 0; r <= rings; r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
        if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
        const b = this.map.get(`${cx + i},${cy + j},${cz + k}`);
        if (!b) continue;
        for (const id of b) {
          if (accept && !accept(id)) continue;
          const p = this.pts[id];
          const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2;
          if (d < bd) { bd = d; best = id; }
        }
      }
      // anything in a further ring is at least r * c away
      if (best >= 0 && bd <= (r * c) ** 2) break;
    }
    return best;
  }
}

/**
 * Spare cubes to places that need one, nearest pair first (greedy). `edges`: [{ a, b, d }] (spare a could fill place b,
 * d apart). -> Map place b -> spare a; each spare and each place used at most once.
 */
export function pairGreedy(edges) {
  const usedA = new Set(), out = new Map();
  for (const e of edges.slice().sort((x, y) => x.d - y.d)) {
    if (usedA.has(e.a) || out.has(e.b)) continue;
    usedA.add(e.a);
    out.set(e.b, e.a);
  }
  return out;
}

/** A binary min-heap on `.d`. */
export class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(x) {
    const a = this.a;
    a.push(x);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].d <= a[i].d) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].d < a[m].d) m = l;
        if (r < a.length && a[r].d < a[m].d) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * Growth as a front (Krish's rework): places to fill are taken nearest-first from cubes that have landed, each cube
 * passing the growth on to at most `maxChildren` new ones, and every new cube can pass it on in turn, so the new part
 * spreads over the surface instead of bursting out of one spot.
 *   parents: [{ p: [x, y, z], landing, kids? }]: the landed cubes the front starts from (kids: children they already have);
 *   targets: [{ p }]: the places to fill;
 *   plan(from, target, rank) -> { landing, ... } or null: how cube `from` ({ p, landing }) would fill `target` as its
 *     rank-th child (null: not in time);
 *   radius: how far a parent is looked for (m).
 * -> per target: { parent (index into the combined list: parents first, then targets in the order they were filled),
 *    rank, node (this target's index in the combined list), ...plan } or null (nobody could reach it in time).
 */
export function growFront(parents, targets, { maxChildren = MAX_CHILDREN, radius, cell, plan, tries = 6 }) {
  const nodes = parents.map((p) => ({ p: p.p, landing: p.landing, kids: p.kids ?? 0 }));
  const hash = new SpatialHash(cell ?? radius / 4);
  nodes.forEach((n, i) => hash.add(i, ...n.p));
  const result = new Array(targets.length).fill(null);
  const best = new Float64Array(targets.length).fill(Infinity);
  const heap = new Heap();
  const open = (i) => nodes[i].kids < maxChildren;
  /** The nearest node with room that can fill target t in time (tries the few nearest). */
  const candidate = (t) => {
    const [x, y, z] = targets[t].p;
    const tried = new Set();
    for (let k = 0; k < tries; k++) {
      const n = hash.nearest(x, y, z, radius, (i) => open(i) && !tried.has(i));
      if (n < 0) return null;
      tried.add(n);
      const r = plan(nodes[n], targets[t], nodes[n].kids);
      if (r) return { n, d: Math.hypot(nodes[n].p[0] - x, nodes[n].p[1] - y, nodes[n].p[2] - z), r };
    }
    return null;
  };
  const offer = (t) => {
    const c = candidate(t);
    if (c && c.d < best[t]) { best[t] = c.d; heap.push({ d: c.d, t, n: c.n, kids: nodes[c.n].kids, r: c.r }); }
  };
  for (let t = 0; t < targets.length; t++) offer(t);
  const near = new SpatialHash(cell ?? radius / 4);
  targets.forEach((t, i) => near.add(i, ...t.p));
  while (heap.size) {
    const e = heap.pop();
    if (result[e.t]) continue;
    // the parent filled up, or took another child since (its stagger changed): look again
    if (!open(e.n) || nodes[e.n].kids !== e.kids) { best[e.t] = Infinity; offer(e.t); continue; }
    const node = nodes.length;
    nodes.push({ p: targets[e.t].p, landing: e.r.landing, kids: 0 });
    hash.add(node, ...targets[e.t].p);
    result[e.t] = { parent: e.n, rank: nodes[e.n].kids, node, ...e.r };
    nodes[e.n].kids++;
    // the new cube may be a nearer parent for the places round it
    const [x, y, z] = targets[e.t].p;
    const seen = new Set();
    for (let k = 0; k < 24; k++) {
      const t = near.nearest(x, y, z, radius, (i) => !result[i] && !seen.has(i));
      if (t < 0) break;
      seen.add(t);
      const d = Math.hypot(targets[t].p[0] - x, targets[t].p[1] - y, targets[t].p[2] - z);
      if (d >= best[t]) continue;
      const r = plan(nodes[node], targets[t], 0);
      if (r) { best[t] = d; heap.push({ d, t, n: node, kids: 0, r }); }
    }
  }
  return result;
}

/**
 * Blue noise by dart throwing: walk `points` ([x, y, z] each) in `order` and keep one when nothing kept is within `r`.
 * -> the kept indices.
 */
export function poisson(points, order, r) {
  const h = new SpatialHash(r);
  const kept = [];
  for (const i of order) {
    const [x, y, z] = points[i];
    if (h.near(x, y, z, r)) continue;
    h.add(i, x, y, z);
    kept.push(i);
  }
  return kept;
}

/**
 * The reveal grid (spec §5, Krish: a 3-D grid, not screen space): each voxel holds the landing time (ms) of the nearest
 * seed ({ p: [x, y, z], t: seconds }) within `reach` voxels, or GRID_EMPTY. A breadth-first fill from every seed.
 */
export function fillGrid(dims, min, max, seeds, reach) {
  const [nx, ny, nz] = dims;
  const grid = new Uint16Array(nx * ny * nz).fill(GRID_EMPTY);
  const dist = new Uint8Array(nx * ny * nz).fill(255);
  const vox = (p) => [0, 1, 2].map((k) => Math.max(0, Math.min(dims[k] - 1, Math.floor(((p[k] - min[k]) / (max[k] - min[k])) * dims[k]))));
  const idx = (i, j, k) => i + nx * (j + ny * k);
  let front = [];
  for (const s of seeds) {
    const [i, j, k] = vox(s.p);
    const id = idx(i, j, k);
    const t = Math.min(GRID_EMPTY - 1, Math.round(s.t * 1000));
    // two seeds in one voxel: the earlier landing wins (the x-ray there shows as soon as either cube has landed)
    if (dist[id] === 0 && grid[id] <= t) continue;
    grid[id] = t; dist[id] = 0;
    front.push(id);
  }
  for (let r = 1; r <= reach && front.length; r++) {
    const next = [];
    for (const id of front) {
      const i = id % nx, j = Math.floor(id / nx) % ny, k = Math.floor(id / (nx * ny));
      for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const a = i + di, b = j + dj, c = k + dk;
        if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue;
        const n = idx(a, b, c);
        if (dist[n] < r) continue;
        if (dist[n] === r) { if (grid[id] < grid[n]) grid[n] = grid[id]; continue; }
        dist[n] = r; grid[n] = grid[id];
        next.push(n);
      }
    }
    front = next;
  }
  return grid;
}

/** The grid's value at a world point (seconds), or null where the voxel is empty (or outside the grid). */
export function gridAt(grid, dims, min, max, p) {
  const v = [0, 1, 2].map((k) => Math.floor(((p[k] - min[k]) / (max[k] - min[k])) * dims[k]));
  if (v.some((x, k) => x < 0 || x >= dims[k])) return null;
  const g = grid[v[0] + dims[0] * (v[1] + dims[1] * v[2])];
  return g === GRID_EMPTY ? null : g / 1000;
}

/**
 * When the x-ray shows at a point (the JS mirror of the shader's lookup): the grid's landing time, else the wave's time
 * there + 0.3 s; from the dissolve on (`forced`), at once. Nothing can stay hidden.
 */
export function revealAt(grid, dims, min, max, p, waveAt, forced = false) {
  if (forced) return 0;
  const g = gridAt(grid, dims, min, max, p);
  return g ?? waveAt(p) + 0.3;
}

// ------------------------------------------------------------------ the file: 'NANO', u32 header length, JSON, data
const MAGIC = 0x4f4e414e;   // 'NANO' little-endian
const align4 = (n) => (n + 3) & ~3;

/** header (JSON-able), cubes (Float32Array, STRIDE per cube), paths (Float32Array), grid (Uint16Array) -> Uint8Array. */
export function encodePlan(header, cubes, paths, grid) {
  const h = { ...header, stride: STRIDE, fields: FIELDS, pathStride: PATH_STRIDE };
  let json = new TextEncoder().encode(JSON.stringify(h));
  const pad = align4(json.length) - json.length;
  if (pad) { const j = new Uint8Array(json.length + pad).fill(32); j.set(json); json = j; }
  const off = 8 + json.length;
  const sizes = [cubes.byteLength, paths.byteLength, align4(grid.byteLength)];
  const out = new Uint8Array(off + sizes[0] + sizes[1] + sizes[2]);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, json.length, true);
  out.set(json, 8);
  out.set(new Uint8Array(cubes.buffer, cubes.byteOffset, cubes.byteLength), off);
  out.set(new Uint8Array(paths.buffer, paths.byteOffset, paths.byteLength), off + sizes[0]);
  out.set(new Uint8Array(grid.buffer, grid.byteOffset, grid.byteLength), off + sizes[0] + sizes[1]);
  return out;
}

/** An ArrayBuffer from encodePlan -> { header, cubes, paths, grid } (views on the buffer, no copies). */
export function decodePlan(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('not a nano plan');
  const n = dv.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  let off = 8 + n;
  const cubes = new Float32Array(buf, off, header.count * STRIDE);
  off += cubes.byteLength;
  const paths = new Float32Array(buf, off, header.paths * PATH_STRIDE);
  off += paths.byteLength;
  const [gx, gy, gz] = header.grid.dims;
  const grid = new Uint16Array(buf, off, gx * gy * gz);
  return { header, cubes, paths, grid };
}

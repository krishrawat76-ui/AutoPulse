// What the lab has learned in this browser, kept across reloads: the per-context normals (spectrum, envelope, orders,
// cycle, and the measured signals), the Speed map's averages, the operating-point coverage counts and the per-second
// model shares. One localStorage entry per car, versioned (a different version is dropped, never half-read), and every
// access is in try/catch (private windows, blocked storage and a full quota all just mean "nothing remembered").
// encode/decode are pure (typed arrays <-> plain JSON), so they are unit-tested without a browser.
import { newStats } from './charts/stats.js';
import { newSpeed, NROWS as SPEED_ROWS } from './charts/speedmap.js';
import { newCover } from './charts/coverage.js';

export const VERSION = 1;
const PREFIX = 'ap-lab:';
const INDEX = `${PREFIX}index`;
const MAX_CARS = 4;            // least recently used cars beyond this are forgotten

// significant digits, not decimals: a steady signal's variance is tiny, and fixed decimals would round it to zero
const round = (v) => (Number.isFinite(v) ? Number(v.toPrecision(7)) : null);
const arr = (a) => Array.from(a, round);
const typed = (a, T = Float64Array) => T.from(a, (v) => (v == null ? NaN : v));

const encStats = (s) => ({ n: Array.from(s.n), mean: arr(s.mean), m2: arr(s.m2) });
const decStats = (o, len) => {
  const s = newStats(len);
  if (!o || o.n?.length !== len) return s;
  s.n.set(o.n); s.mean.set(typed(o.mean)); s.m2.set(typed(o.m2));
  return s;
};

/** state -> plain JSON-able object (no car key, no frames: the signals themselves are not kept). */
export function encode(st) {
  const baselines = {};
  for (const [ctx, keys] of Object.entries(st.baselines)) {
    baselines[ctx] = {};
    for (const [k, b] of Object.entries(keys)) baselines[ctx][k] = { n: b.n, mean: arr(b.mean), m2: arr(b.m2) };
  }
  const featBase = {};
  for (const [ctx, s] of Object.entries(st.featBase)) featBase[ctx] = encStats(s);
  let speed = null;
  if (st.speed) {
    const rows = {};
    for (let r = 0; r < SPEED_ROWS; r++) {
      if (!st.speed.n[r]) continue;
      rows[r] = { n: st.speed.n[r], sum: arr(st.speed.sum.subarray(r * st.speed.nf, (r + 1) * st.speed.nf)) };
    }
    speed = { nf: st.speed.nf, rows };
  }
  return {
    v: VERSION,
    baselines, featBase, speed,
    cover: { ok: Array.from(st.cover.ok), fault: Array.from(st.cover.fault) },
    classes: st.classes,
    series: st.series.map((e) => ({ c: e.c, p: arr(e.p ?? []), v: arr(e.v ?? []) })),
  };
}

/** The reverse. Returns null for anything of another version or the wrong shape. */
export function decode(o, nfeat) {
  if (!o || o.v !== VERSION || typeof o !== 'object') return null;
  try {
    const baselines = {};
    for (const [ctx, keys] of Object.entries(o.baselines ?? {})) {
      baselines[ctx] = {};
      for (const [k, b] of Object.entries(keys)) baselines[ctx][k] = { n: b.n, mean: typed(b.mean), m2: typed(b.m2) };
    }
    const featBase = {};
    for (const [ctx, s] of Object.entries(o.featBase ?? {})) featBase[ctx] = decStats(s, nfeat);
    let speed = null;
    if (o.speed?.nf) {
      speed = newSpeed(o.speed.nf);
      for (const [r, row] of Object.entries(o.speed.rows ?? {})) {
        const ri = Number(r);
        if (!(ri >= 0 && ri < SPEED_ROWS) || row.sum?.length !== o.speed.nf) continue;
        speed.n[ri] = row.n; speed.sum.set(typed(row.sum), ri * o.speed.nf);
      }
    }
    const cover = newCover();
    if (o.cover?.ok?.length === cover.ok.length) { cover.ok.set(o.cover.ok); cover.fault.set(o.cover.fault); }
    const series = (o.series ?? []).filter((e) => Number.isFinite(e.c))
      .map((e) => ({ c: e.c, p: Array.isArray(e.p) ? e.p : [], v: (e.v ?? []).map((x) => (x == null ? NaN : x)) }));
    return { baselines, featBase, speed, cover, classes: o.classes ?? null, series };
  } catch {
    return null;
  }
}

const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const keyOf = (car) => `${PREFIX}${VERSION}:${car}`;

/** Remembered state for a car, or null. */
export function loadCar(car, nfeat, store = storage()) {
  if (!store || !car) return null;
  try {
    const raw = store.getItem(keyOf(car));
    return raw ? decode(JSON.parse(raw), nfeat) : null;
  } catch {
    return null;
  }
}

/** Remember a car's state (and forget the least recently used cars beyond MAX_CARS). Never throws. */
export function saveCar(car, st, store = storage()) {
  if (!store || !car) return false;
  try {
    store.setItem(keyOf(car), JSON.stringify(encode(st)));
    let idx = [];
    try { idx = JSON.parse(store.getItem(INDEX) ?? '[]'); } catch { idx = []; }
    idx = [car, ...idx.filter((c) => c !== car)];
    for (const old of idx.slice(MAX_CARS)) store.removeItem(keyOf(old));
    store.setItem(INDEX, JSON.stringify(idx.slice(0, MAX_CARS)));
    return true;
  } catch {
    return false;
  }
}

/** Forget one car's remembered state. */
export function forgetCar(car, store = storage()) {
  if (!store || !car) return;
  try { store.removeItem(keyOf(car)); } catch { /* storage blocked: nothing to forget */ }
}

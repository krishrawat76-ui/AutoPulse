// Running mean and spread per feature (Welford), skipping missing (NaN) values, so every feature has its own count.
// Mutates in place: the lab store keeps one per engine context and replaces the surrounding object on each emit.

export const newStats = (n) => ({ n: new Uint32Array(n), mean: new Float64Array(n), m2: new Float64Array(n) });

/** Fold one vector in. Returns the same object. */
export function addStats(s, vec) {
  for (let i = 0; i < s.n.length; i++) {
    const y = vec[i];
    if (!Number.isFinite(y)) continue;
    s.n[i] += 1;
    const d = y - s.mean[i];
    s.mean[i] += d / s.n[i];
    s.m2[i] += d * (y - s.mean[i]);
  }
  return s;
}

/** Spread of feature i, or NaN with fewer than `min` seconds. */
export const spreadOf = (s, i, min) => (s.n[i] >= min && s.n[i] > 1 ? Math.sqrt(s.m2[i] / (s.n[i] - 1)) : NaN);

/**
 * How far each feature is from this car's normal, in spreads: |x - mean| / spread (NaN until learned). The sign is kept in
 * `side` (+1 above, -1 below). A tiny floor on the spread stops a perfectly steady feature from reading as infinitely far.
 */
export function distances(s, vec, min, floor = 1e-6) {
  return Array.from(vec, (y, i) => {
    const sd = spreadOf(s, i, min);
    if (!Number.isFinite(y) || !Number.isFinite(sd)) return { z: NaN, side: 0 };
    const d = y - s.mean[i];
    return { z: Math.abs(d) / Math.max(sd, floor), side: Math.sign(d) };
  });
}

/** The plain word for a distance: normal under 1 spread, unusual up to 2.5, far off beyond. */
export function distanceWord(z) {
  if (!Number.isFinite(z)) return null;
  return z < 1 ? 'normal' : z <= 2.5 ? 'unusual' : 'far off';
}

/**
 * What a row says, with the direction: "a bit higher" / "a bit lower" from 1 to 2.5 spreads, "much higher" / "much lower"
 * beyond (side: +1 above this car's normal, -1 below). null inside normal.
 */
export function directionWord(z, side) {
  if (!Number.isFinite(z) || z < 1 || !side) return null;
  const dir = side > 0 ? 'higher' : 'lower';
  return z > 2.5 ? `much ${dir}` : `a bit ${dir}`;
}

// With ~22 signals, about a third of them are beyond one spread at any moment even on a healthy engine (measured: ~7 rows
// a second), so listing from "unusual" would never say "within normal". A signal is listed only when it is beyond
// LIST_MIN_Z spreads on two seconds running; the words still use the spec's cut-offs (1 and 2.5).
export const LIST_MIN_Z = 2;

/**
 * The rows the "furthest from normal" chart shows: up to `max`, furthest first. `prev` (the distances one second
 * earlier, or null after a gap) must also be at least `minZ`, so one noisy second is not a finding.
 */
export function furthest(dist, max = 5, { minZ = LIST_MIN_Z, prev = null } = {}) {
  return dist
    .map((d, i) => ({ i, ...d }))
    .filter((d) => Number.isFinite(d.z) && d.z >= minZ && (!prev || (Number.isFinite(prev[d.i]?.z) && prev[d.i].z >= minZ)))
    .sort((a, b) => b.z - a.z)
    .slice(0, max);
}

/** Seconds in a row, up to the latest, that feature i has been outside normal on the same side (series: [{ v }] oldest first). */
export function risingFor(series, i, s, min) {
  let run = 0, side = 0;
  for (let k = series.length - 1; k >= 0; k--) {
    if (k < series.length - 1 && series[k + 1].c - series[k].c > 2) break;      // a gap ends the run
    const y = series[k].v?.[i];
    const sd = spreadOf(s, i, min);
    if (!Number.isFinite(y) || !Number.isFinite(sd)) break;
    const d = y - s.mean[i];
    if (Math.abs(d) / Math.max(sd, 1e-6) < 1) break;
    const sg = Math.sign(d);
    if (side && sg !== side) break;
    side = sg; run++;
  }
  return run;
}

/** Where a value sits on its track: the track spans the normal range plus room on both sides, so the dot is always on it. */
export function trackOf(mean, sd, now) {
  const half = Math.max(3 * sd, Math.abs(now - mean) * 1.15);
  const pos = (v) => 50 + ((v - mean) / half) * 50;
  return { lo: pos(mean - sd), hi: pos(mean + sd), dot: Math.max(2, Math.min(98, pos(now))) };
}

/**
 * Calm ordering for the "furthest from normal" rows. `prevIds` is the order shown a second ago; `rows` are this second's
 * qualifying rows ({ id, z }), in any order. Rows that still qualify keep their place, newcomers join at the end
 * (furthest first), and a row moves above its neighbour only when it clearly overtakes it: z > above.z * ratio and
 * z - above.z > gap. Each swap removes an inversion of the true order, so the passes always end. Then cut to `max`, so
 * a newcomer only a little further than the last shown row stays out.
 */
export function stableRows(prevIds, rows, { max = 5, ratio = 1.2, gap = 0.5 } = {}) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const kept = (prevIds ?? []).filter((id) => byId.has(id)).map((id) => byId.get(id));
  const keptIds = new Set(kept.map((r) => r.id));
  const out = [...kept, ...rows.filter((r) => !keptIds.has(r.id)).sort((a, b) => b.z - a.z)];
  const clear = (below, above) => below.z > above.z * ratio && below.z - above.z > gap;
  for (let moved = true; moved;) {
    moved = false;
    for (let k = 1; k < out.length; k++) {
      if (clear(out[k], out[k - 1])) { [out[k - 1], out[k]] = [out[k], out[k - 1]]; moved = true; }
    }
  }
  return out.slice(0, max);
}

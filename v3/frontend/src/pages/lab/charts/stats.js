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

/** The rows the "furthest from normal" chart shows: up to `max`, only the ones outside normal, furthest first. */
export function furthest(dist, max = 5) {
  return dist
    .map((d, i) => ({ i, ...d }))
    .filter((d) => Number.isFinite(d.z) && d.z >= 1)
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

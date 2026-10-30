// The "What the models think" lane: the fused share each model class gets, second by second, stacked to 100 %.
// A gap of more than 2 s (engine off, a dropped link) breaks the area into separate pieces: nothing is interpolated.

export const GAP_S = 2;

/** The share each class gets this second: the mean over models of each model's per-class probability. */
export function fusedOf(votes) {
  const rows = Object.values(votes ?? {}).filter((p) => Array.isArray(p) && p.length);
  if (!rows.length) return null;
  const K = rows[0].length;
  if (rows.some((p) => p.length !== K)) return null;
  const out = new Array(K).fill(0);
  for (const p of rows) for (let k = 0; k < K; k++) out[k] += p[k] / rows.length;
  const sum = out.reduce((a, b) => a + b, 0);
  return sum > 0 ? out.map((v) => v / sum) : null;     // exactly 100 % in total, whatever the models' rounding
}

/**
 * Split a series [{ c: clock, p: number[K] }] (oldest first) into runs with no gap, each as stacked layers:
 * runs[r].pts[j] = { c, lo[K], hi[K] } with class 0 at the bottom. Entries outside [from, to] are dropped.
 */
export function stackRuns(series, K, from = -Infinity, to = Infinity) {
  const runs = [];
  let cur = null, prev = null;
  for (const e of series) {
    if (e.c < from || e.c > to || !e.p || e.p.length !== K) continue;
    if (!cur || (prev != null && e.c - prev > GAP_S)) { cur = { pts: [] }; runs.push(cur); }
    let acc = 0;
    const lo = new Array(K), hi = new Array(K);
    for (let k = 0; k < K; k++) { lo[k] = acc; acc += e.p[k]; hi[k] = acc; }
    cur.pts.push({ c: e.c, lo, hi });
    prev = e.c;
  }
  return runs;
}

/** The top `n` classes of one second, largest first: [{ k, p }]. */
export const topClasses = (p, n = 3) => p.map((v, k) => ({ k, p: v })).sort((a, b) => b.p - a.p).slice(0, n);

/** Share of the non-healthy classes (class 0 is healthy): what the 0.50 alarm line is measured against. */
export const faultShare = (p) => 1 - p[0];

// The signals the "What's furthest from normal right now" chart can honestly measure in the browser, from what the
// frontend already receives each second: the spectrum, the orders, the crank speed. (The backend's own deviation
// features need the raw 24 kHz signal and its per-feature scores, which are not sent: kurtosis, crest factor, RMS and
// the like are left out rather than approximated.) Pure functions: no React, no store.

export const BANDS = [[20, 200], [200, 500], [500, 1000], [1000, 2000], [2000, 3000], [3000, 4000], [4000, 5000], [5000, 6000], [6000, 7500], [7500, 10000]];
export const KNOCK_BAND = [5500, 8000];
export const ORDER_IDS = ['0.5', '1.0', '1.5', '2.0', '3.0', '4.0'];

/** Every id a chart can show, in a fixed order (the order of the vector computeFeatures returns). */
export const FEATURE_IDS = [
  'overall_vibration', 'knock_band_energy',
  ...BANDS.map(([a, b]) => `band_${a}_${b}`),
  'spectral_centroid_khz', 'spectral_flatness',
  ...ORDER_IDS.map((o) => `order_${o}`),
  'crank_irregularity', 'crank_min_dip',
];
export const NFEAT = FEATURE_IDS.length;

const LOG_FLOOR = 1e-12;
const log10 = (v) => Math.log10(Math.max(v, LOG_FLOOR));

/**
 * One second of signals -> the feature vector (NaN where a signal is missing, e.g. no crank speed in a replay).
 * @param {{ f:ArrayLike<number>, db:ArrayLike<number>, orders?:ArrayLike<number>, crank?:ArrayLike<number>, rpm?:number }} s
 *   f: frequency axis (Hz), db: spectrum level (dB), orders: amplitudes at 0.5x..4x, crank: rpm deviation per firing.
 */
export function computeFeatures({ f, db, orders, crank, rpm }) {
  const out = new Array(NFEAT).fill(NaN);
  const n = Math.min(f.length, db.length);
  if (n < 2) return out;
  const p = new Float64Array(n);
  let total = 0, wf = 0, logSum = 0;
  for (let i = 0; i < n; i++) {
    p[i] = 10 ** (db[i] / 10);
    total += p[i]; wf += f[i] * p[i]; logSum += Math.log(Math.max(p[i], LOG_FLOOR));
  }
  if (!(total > 0)) return out;
  const share = (lo, hi) => { let s = 0; for (let i = 0; i < n; i++) if (f[i] >= lo && f[i] < hi) s += p[i]; return s / total; };
  let k = 0;
  out[k++] = 10 * Math.log10(total);                                 // overall vibration, dB
  out[k++] = log10(share(KNOCK_BAND[0], KNOCK_BAND[1]));
  for (const [a, b] of BANDS) out[k++] = log10(share(a, b));
  out[k++] = wf / total / 1000;                                      // pitch of the sound, kHz
  out[k++] = Math.exp(logSum / n) / (total / n);                     // flatness: geometric over arithmetic mean
  for (let i = 0; i < ORDER_IDS.length; i++) out[k++] = orders && Number.isFinite(orders[i]) ? log10(Math.abs(orders[i])) : NaN;
  if (crank && crank.length > 2 && rpm > 0) {
    let m = 0, min = Infinity;
    for (const v of crank) { m += v; if (v < min) min = v; }
    m /= crank.length;
    let s = 0;
    for (const v of crank) s += (v - m) ** 2;
    out[k++] = (Math.sqrt(s / crank.length) / rpm) * 100;            // unevenness between firings, % of rpm
    out[k++] = min;                                                  // biggest slow-down, rpm
  }
  return out;
}

/** Index of an id in the vector. */
export const featureIndex = (id) => FEATURE_IDS.indexOf(id);

// The Speed map's memory: the average spectrum at every engine speed this session, 100 rpm per row. Each second adds its
// whole spectrum to one row; a row that was never visited stays empty (no invented values).

export const RPM_STEP = 100;
export const RPM_MAX = 7000;
export const NROWS = RPM_MAX / RPM_STEP;

/** Row of an rpm (the top row also takes anything faster). */
export const rpmRow = (rpm) => Math.max(0, Math.min(NROWS - 1, Math.floor(rpm / RPM_STEP)));
export const rowRpm = (row) => row * RPM_STEP;

export const newSpeed = (nf) => ({ nf, n: new Uint16Array(NROWS), sum: new Float64Array(NROWS * nf) });

/** Fold one second in. Returns the same object (a different frequency count means a different car: start over). */
export function addSpeed(sp, rpm, db) {
  const g = sp && sp.nf === db.length ? sp : newSpeed(db.length);
  if (!(rpm > 0)) return g;
  const r = rpmRow(rpm);
  g.n[r] += 1;
  const o = r * g.nf;
  for (let i = 0; i < g.nf; i++) g.sum[o + i] += db[i];
  return g;
}

/** Average level at (row, frequency bin), or NaN where this speed was never visited. */
export const speedMean = (sp, r, i) => (sp.n[r] ? sp.sum[r * sp.nf + i] / sp.n[r] : NaN);

/** Rows that have at least `min` seconds in them, lowest rpm first. */
export function visitedRows(sp, min = 1) {
  const out = [];
  if (sp) for (let r = 0; r < NROWS; r++) if (sp.n[r] >= min) out.push(r);
  return out;
}

export const RANGE_MIN_RPM = 500;
export const RANGE_MIN_SPAN = 3000;      // the axis is never narrower than 500..3,000 rpm
export const RANGE_MAX_RPM = 7000;

/**
 * The rpm range the plot shows: from about 500 rpm to the highest visited speed + 500, at least 3,000 and at most 7,000.
 * Derived from the per-car rows, which are remembered per car, so it survives a reload with the data.
 */
export function rpmRange(sp) {
  const rows = visitedRows(sp);
  const top = rows.length ? (rows[rows.length - 1] + 1) * RPM_STEP : 0;
  return [RANGE_MIN_RPM, Math.min(RANGE_MAX_RPM, Math.max(RANGE_MIN_SPAN, top + 500))];
}

/**
 * How filled in the speeds this car actually uses are: the rows from the lowest to the highest visited speed (a car never
 * idles below ~700 rpm, so 500-700 is not asked of it), a row counting once it has 3 s. { visited, span, share }.
 * Drives the "Drive through more speeds" note: it stays until at least two speeds are seen and 80 % of the span is filled.
 */
export function speedFill(sp, min = 3) {
  const seen = visitedRows(sp, 1);
  if (!seen.length) return { visited: 0, span: 0, share: 0, done: false };
  const lo = seen[0], hi = seen[seen.length - 1];
  let ok = 0;
  for (let r = lo; r <= hi; r++) if (sp.n[r] >= min) ok++;
  const span = hi - lo + 1;
  return { visited: seen.length, span, share: ok / span, done: seen.length >= 2 && ok / span >= 0.8 };
}

// ---- the plot's frequency axis: log, from 20 Hz to 10 kHz, so the engine-order lines (tens to hundreds of Hz) and the
// 5.5-8 kHz knock band both stay readable
export const F_MIN = 20;
export const F_MAX = 10000;
export const FREQ_TICKS = [100, 300, 1000, 3000, 10000];
/** 0 at F_MIN .. 1 at F_MAX. */
export const logPos = (hz) => (Math.log10(Math.max(hz, F_MIN)) - Math.log10(F_MIN)) / (Math.log10(F_MAX) - Math.log10(F_MIN));
export const logHz = (p) => 10 ** (Math.log10(F_MIN) + p * (Math.log10(F_MAX) - Math.log10(F_MIN)));

/** For each pixel row of a plot `ph` px tall (0 = top), the spectrum bins [lo, hi] it covers (bin i is at i * df Hz; bin 0 is skipped). */
export function pixelBins(ph, nf, df) {
  return Array.from({ length: ph }, (_, py) => {
    const top = logHz(1 - py / ph), bot = logHz(1 - (py + 1) / ph);       // the pixel's frequency span
    const hi = Math.min(nf - 1, Math.max(1, Math.round(top / df)));
    const lo = Math.min(hi, Math.max(1, Math.round(bot / df)));
    return [lo, hi];
  });
}

/** "quiet" / "moderate" / "strong" for a level's place (0..1) between the quietest and loudest visited cell. */
export const levelWord = (t) => (t < 1 / 3 ? 'quiet' : t < 2 / 3 ? 'moderate' : 'strong');

/**
 * Where a cell's level sits (0 = quietest, 1 = loudest) among the visited speeds at the same pitch. A pitch that is quiet
 * everywhere but rings at one speed (knock) is "strong" there, which a ranking against the whole map would call quiet.
 */
export function relativeLevel(sp, r, i) {
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < NROWS; k++) {
    if (!sp.n[k]) continue;
    const v = speedMean(sp, k, i);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!(hi > lo)) return 0.5;
  return (speedMean(sp, r, i) - lo) / (hi - lo);
}

/** The learned-normal contexts to try for an engine speed, the warm one first (the backend's cuts: 1000 / 1800 / 2600 rpm). */
export function contextsForRpm(rpm) {
  const band = rpm < 1000 ? 'idle' : rpm < 1800 ? 'low' : rpm < 2600 ? 'mid' : 'high';
  return [`warm_${band}`, `cold_${band}`];
}

/** True when a stretch of the spectrum (bins a..b at df Hz) sits on a line that follows engine speed at `rpm`. */
export function followsEngine(a, b, df, rpm, orders = [0.5, 1, 1.5, 2, 3, 4], tol = 47) {
  return orders.some((k) => { const hz = orderHz(rpm, k); return hz >= a * df - tol && hz <= b * df + tol; });
}

/**
 * Merge per-row stretches [{ r, a, b }] (rpm row, first and last bin) into boxes: stretches in neighbouring rows whose
 * frequencies overlap are one box { r0, r1, a, b }.
 */
export function clusterBoxes(items) {
  const boxes = [];
  for (const it of [...items].sort((x, y) => x.r - y.r || x.a - y.a)) {
    const hit = boxes.find((bx) => it.r - bx.r1 <= 1 && it.a <= bx.b && it.b >= bx.a);
    if (hit) { hit.r1 = Math.max(hit.r1, it.r); hit.a = Math.min(hit.a, it.a); hit.b = Math.max(hit.b, it.b); }
    else boxes.push({ r0: it.r, r1: it.r, a: it.a, b: it.b });
  }
  return boxes;
}

/** Engine speed in Hz for rpm (the 1x line); k times that is the k-th engine order. */
export const orderHz = (rpm, k) => (k * rpm) / 60;

/** True where a frequency sits on one of the engine-order lines (so it follows engine speed), within `tol` Hz. */
export function onOrderLine(hz, rpm, orders = [0.5, 1, 1.5, 2, 3, 4], tol = 47) {
  return orders.some((k) => Math.abs(hz - orderHz(rpm, k)) <= tol);
}

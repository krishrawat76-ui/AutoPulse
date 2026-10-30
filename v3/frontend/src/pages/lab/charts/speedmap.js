// The Speed map's memory: the average spectrum at every engine speed this session, 100 rpm per row. Each second adds its
// whole spectrum to one row; a row that was never visited stays empty (no invented values).

export const RPM_STEP = 100;
export const RPM_MAX = 6000;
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

/** How many of the rows between `lo` and `hi` rpm have been visited, as a share (drives the "drive through more speeds" note). */
export function speedCoverage(sp, lo = 600, hi = 3000) {
  let seen = 0, all = 0;
  for (let r = rpmRow(lo); r <= rpmRow(hi); r++) { all++; if (sp.n[r] >= 3) seen++; }
  return all ? seen / all : 0;
}

/** Engine speed in Hz for rpm (the 1x line); k times that is the k-th engine order. */
export const orderHz = (rpm, k) => (k * rpm) / 60;

/** True where a frequency sits on one of the engine-order lines (so it follows engine speed), within `tol` Hz. */
export function onOrderLine(hz, rpm, orders = [0.5, 1, 1.5, 2, 3, 4], tol = 47) {
  return orders.some((k) => Math.abs(hz - orderHz(rpm, k)) <= tol);
}

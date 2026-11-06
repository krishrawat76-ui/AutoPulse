// Where the lab has learned this car's normal: healthy seconds seen at each operating point (engine speed x throttle), and
// the seconds with a confirmed fault. A frontend count over this car's session; not the backend's per-context count (not sent).

export const RPM_STEP = 500;
export const RPM_MAX = 7000;
export const THR_STEP = 10;
export const NCOLS = RPM_MAX / RPM_STEP;      // engine speed along the bottom
export const NROWS = 100 / THR_STEP;          // throttle up the side
export const TARGET = 10;                     // healthy seconds that count as learned (the lab's BASELINE_MIN)

export const newCover = () => ({ ok: new Uint16Array(NCOLS * NROWS), fault: new Uint16Array(NCOLS * NROWS) });

/** Cell of an operating point: column (rpm), row (throttle), flat index. */
export function cellOf(rpm, thr) {
  const c = Math.max(0, Math.min(NCOLS - 1, Math.floor(rpm / RPM_STEP)));
  const r = Math.max(0, Math.min(NROWS - 1, Math.floor(thr / THR_STEP)));
  return { c, r, i: r * NCOLS + c };
}

/** Fold one second in (healthy: the lab's learn rule; fault: a confirmed fault). Returns the same object. */
export function addCover(g, rpm, thr, { healthy, fault }) {
  if (!(rpm > 0) || !Number.isFinite(thr)) return g;
  const { i } = cellOf(rpm, thr);
  if (healthy) g.ok[i] = Math.min(65535, g.ok[i] + 1);
  if (fault) g.fault[i] = Math.min(65535, g.fault[i] + 1);
  return g;
}

/** 0 (not seen) .. 1 (learned) */
export const shade = (n) => Math.max(0, Math.min(1, n / TARGET));
export const cellState = (n) => (n >= TARGET ? 'learned' : n > 0 ? 'learning' : 'empty');
export const cellRange = (c, r) => ({
  rpm: [c * RPM_STEP, (c + 1) * RPM_STEP],
  thr: [r * THR_STEP, (r + 1) * THR_STEP],
});

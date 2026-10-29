// The nano flip's clock (Krish: adaptive timing). Pure, tested in node.
//   - One rate r, eased toward a target (time constant 0.4 s, never a jump): the target is the designed time left
//     divided by the estimated loading time left, clamped to 0.4..1; loaded early: 1, the designed version as it is.
//   - Two clocks from it: the wave clock W advances at r (when each cube starts, the orbit, the reveal and paint grids,
//     the fog, the dissolve: everything time-based), the turn clock R at √r (a turn, once started: the wave stretches,
//     the turns only a little: 0.24 s becomes at most 0.24 / √0.4 = 0.38 s).
//   - A cube's turn runs on R from the value R had when W reached its start: a table R(W), filled as W advances, so a
//     turn in flight never jumps or runs backwards when r changes.
//   - W stops at `holdAt` (the designed transform's end) while loading isn't done: the car holds; R runs on.

export const RATE_MIN = 0.4;
export const RATE_SMOOTH = 0.4;
/**
 * The designed pace (Krish, after the step 2 strips: the calmer 4 s version is the default): the clocks run at this
 * times the adaptive rate, so the wave and the orbit take twice the designed ~2 s and a turn 0.24 / √0.5 = 0.34 s; a
 * slow load still stretches it further (a turn at most 0.24 / √(0.5 · 0.4) = 0.54 s).
 */
export const BASE_RATE = 0.5;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/**
 * The rate to head for: designed time left / loading time left (0: loaded), clamped to RATE_MIN..1. Both in real
 * seconds: the designed time left on the wave clock is divided by the base pace by the caller.
 */
export function targetRate(designedLeft, loadLeft) {
  if (!(loadLeft > 0)) return 1;
  return clamp(designedLeft / loadLeft, RATE_MIN, 1);
}

/**
 * -> { W, R, r, holding, table, wmax, step(dt, target, holdAt), seek(t, rate), rAt(w) }. `cells` entries of R(W) over
 * W in 0..wmax (the shader's lookup).
 */
export function createClock({ wmax = 6, cells = 512, r = 1, base = BASE_RATE } = {}) {
  const table = new Float32Array(cells);
  const c = { W: 0, R: 0, r, base, holding: false, table, wmax, cells };
  let filled = 0;                                    // table entries written so far (W has passed them)
  const cellW = (i) => (i / (cells - 1)) * wmax;
  /** Write R(W) for the entries W has just passed, interpolating between the last step and this one. */
  function fill(w0, r0, w1, r1) {
    while (filled < cells && cellW(filled) <= w1 + 1e-9) {
      const w = cellW(filled);
      table[filled] = w1 > w0 ? r0 + ((r1 - r0) * (w - w0)) / (w1 - w0) : r1;
      filled++;
    }
  }
  /** Advance by dt real seconds toward `target`; W stops at holdAt (null: no limit). */
  c.step = (dt, target, holdAt = null) => {
    if (!(dt > 0)) return c;
    c.r += (target - c.r) * (1 - Math.exp(-dt / RATE_SMOOTH));
    const w0 = c.W, r0 = c.R;
    let w1 = c.W + base * c.r * dt;
    c.holding = holdAt != null && w1 >= holdAt;
    if (c.holding) w1 = Math.max(c.W, holdAt);
    c.W = w1;
    c.R += Math.sqrt(base * c.r) * dt;
    fill(w0, r0, c.W, c.R);
    return c;
  };
  /** A frozen moment for look-dev and e2e: t real seconds at a steady rate (times the base pace). */
  c.seek = (t, rate = 1) => {
    const k = base * rate;
    c.r = rate;
    c.W = k * t;
    c.R = Math.sqrt(k) * t;
    c.holding = false;
    for (let i = 0; i < cells; i++) table[i] = cellW(i) / Math.sqrt(k);
    filled = cells;
    return c;
  };
  /**
   * The turn clock's value when W was w. Only entries W has passed are read: between two of them, interpolated; past the
   * last one, that one (a cube that has just started reads a value that is already fixed, so its turn never jumps or
   * runs back). The shader reads the entry at or below w (the same, without the interpolation).
   */
  c.rAt = (w) => {
    const x = clamp((w / wmax) * (cells - 1), 0, cells - 1);
    const i = Math.floor(x), f = x - i;
    if (i >= filled) return filled ? table[filled - 1] : 0;
    return i + 1 < filled ? table[i] * (1 - f) + table[i + 1] * f : table[i];
  };
  return c;
}

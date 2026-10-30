// The ignition intro's timing (spec 5A, Krish's rework after phase 2: "the wolf out of the dark"), as pure functions
// of the time since the lamps start waking. Pure, tested in node.
//   - the wake: per lamp, the ring nearest the car's centre lights first, filling from its bottom up both sides;
//     the outer ring follows a moment later, also from the bottom, so the lamp wakes diagonally; then the inner ring
//     settles a little dimmer than the outer one;
//   - the approach: the car rolls out of the dark toward the camera, a gentle start and a long deceleration;
//   - the light it brings: the floor pool and the body emerging from the dark.

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of progress 0..1 (Newton, then bisection). */
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (s) => ((ax * s + bx) * s + cx) * s;
  const dX = (s) => (3 * ax * s + 2 * bx) * s + cx;
  const Y = (s) => ((ay * s + by) * s + cy) * s;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let s = x;
    for (let i = 0; i < 8; i++) {
      const e = X(s) - x;
      if (Math.abs(e) < 1e-7) return Y(s);
      const d = dX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= e / d;
    }
    let lo = 0, hi = 1;
    s = x;
    for (let i = 0; i < 40; i++) {
      const e = X(s) - x;
      if (Math.abs(e) < 1e-7) break;
      if (e > 0) hi = s; else lo = s;
      s = (lo + hi) / 2;
    }
    return Y(s);
  };
}

const fillEase = cubicBezier(0.45, 0, 0.25, 1);
const rollEase = cubicBezier(0.42, 0, 0.18, 1);     // a gentle start, a long deceleration, no overshoot
const smooth = cubicBezier(0.42, 0, 0.58, 1);

/** How long one ring takes to fill, and how long the outer ring waits after the inner one (seconds). */
export const FILL = 0.7;
export const OUTER_DELAY = 0.09;
/** When the car starts rolling after the wake, and how long the roll takes (seconds). */
export const ROLL_AT = 0.9;
export const ROLL = 3.8;

/** A ring's fill 0..1 (the lit share of the way from its bottom up both sides to the top cut), `delay` s late. */
export function ringFill(t, delay = 0) {
  const k = (t - delay) / FILL;
  if (!(k > 0)) return 0;
  return k >= 1 ? 1 : fillEase(k);
}

/** How the inner ring settles (spec 5D §3: the outer ring slightly brighter than the inner). */
export const INNER_DIM = 0.8;

/** The inner ring's brightness: full while it wakes first, then, once the outer ring is lit, down to INNER_DIM. */
export function innerLevel(t) {
  const k = (t - (FILL + OUTER_DELAY)) / 0.6;
  if (!(k > 0)) return 1;
  return 1 - (1 - INNER_DIM) * smooth(Math.min(1, k));
}

/** The short version's roll-in (spec 5F §3, a second visit in the tab): the eyes already open, the car in 1.2 s. */
export const SHORT_ROLL = 1.2;
export function approachShort(t) {
  const k = t / SHORT_ROLL;
  if (!(k > 0)) return 0;
  return k >= 1 ? 1 : rollEase(k);
}
/** The wake's own time once it is done (rings filled, the inner one settled): the short version starts the lamps here. */
export const WAKE_DONE = 2;

/** The approach 0..1: 0 the car far back in the dark, 1 stopped close to the camera. */
export function approach(t) {
  const k = (t - ROLL_AT) / ROLL;
  if (!(k > 0)) return 0;
  return k >= 1 ? 1 : rollEase(k);
}

/** The light on the floor in front of the car: up with the rings, then a little more as the car comes close. */
export function glowAt(t) {
  const on = smooth(Math.min(1, Math.max(0, (t - 0.2) / 0.9)));
  return on * (0.7 + 0.3 * approach(t));
}

/** The body coming out of the dark (0 only catch-lights, 1 fully emerged): with the approach. */
export function emergeAt(t) {
  return smooth(Math.min(1, Math.max(0, approach(t) * 1.15)));
}

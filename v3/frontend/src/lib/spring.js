// Springs for UI motion without a motion library (spec 5C §2: none in the project, so WAAPI + FLIP). A damped spring
// from 0 to 1, solved in closed form, sampled into keyframes or into a CSS linear() easing.
//   const s = spring({ stiffness: 400, damping: 29 });   // the island morph: ~3.5 % overshoot, one visible bounce
//   el.animate(frames, { duration: s.duration, easing: s.linear });

/** x(t) for a unit step, t in seconds. Under-, critically and over-damped. */
function solve(k, c, m) {
  const w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m));
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return (t) => 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t));
  }
  if (z === 1) return (t) => 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const r1 = -w0 * (z - Math.sqrt(z * z - 1)), r2 = -w0 * (z + Math.sqrt(z * z - 1));
  return (t) => 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

/**
 * { duration (ms), at(p) (progress 0..1 of duration -> value), overshoot (0.035 = 3.5 %), linear (CSS easing) }.
 * The duration ends once the spring stays within `rest` of 1.
 */
export function spring({ stiffness = 400, damping = 29, mass = 1, rest = 0.001 } = {}) {
  const x = solve(stiffness, damping, mass);
  const dt = 1 / 600;
  let T = 0, settled = 0, peak = 0;
  for (let t = 0; t < 4; t += dt) {
    const v = x(t);
    peak = Math.max(peak, v);
    if (Math.abs(1 - v) < rest) { if (!settled) settled = t; } else settled = 0;
    if (settled && t - settled > 0.05) { T = settled; break; }
  }
  T ||= 4;
  const at = (p) => (p >= 1 ? 1 : x(p * T));
  const n = Math.max(12, Math.round(T * 60));
  const pts = Array.from({ length: n + 1 }, (_, i) => +at(i / n).toFixed(4));
  return { duration: Math.round(T * 1000), at, overshoot: peak - 1, linear: `linear(${pts.join(', ')})` };
}

export const ISLAND = spring({ stiffness: 400, damping: 29 });       // the container morph
export const NEIGHBOUR = spring({ stiffness: 320, damping: 30 });    // the pills it pushes aside, a little softer

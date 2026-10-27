// The eyes' timing (spec 5A §5): the villain blink, the glare streak and the lit layers' fade, as pure functions of
// the time since the engine caught. Values from the mockup (docs/intro-ref/ignition-mockup.dc.html, @keyframes
// villain / flare, .lit). Pure, tested in node.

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

const sliver = cubicBezier(0.3, 0, 0.2, 1);
const open = cubicBezier(0.16, 1, 0.3, 1);          // ease-out: quick at first, slowing as it finishes
const settle = cubicBezier(0.42, 0, 0.58, 1);       // ease-in-out
const flareEase = cubicBezier(0.2, 0.7, 0.2, 1);

/** The blink's length in seconds. */
export const BLINK = 2.4;

/** The spec's table as [t (s), lid, easing into it]. 0 = shut, 1 = open (past the lens top). */
const LID_KEYS = [[0, 0], [0.45, 0.15, sliver], [0.95, 0.15], [1.8, 1, open], [2.4, 0.95, settle]];

/** The lid (0 shut .. 1 open) `t` seconds after the eyes start opening. */
export function lidAt(t) {
  if (!(t > 0)) return 0;
  for (let i = 1; i < LID_KEYS.length; i++) {
    const [t1, v1, ease] = LID_KEYS[i];
    if (t <= t1) {
      const [t0, v0] = LID_KEYS[i - 1];
      const k = (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * (ease ? ease(k) : k);
    }
  }
  return LID_KEYS[LID_KEYS.length - 1][1];
}

/** Where the lid's edge sits, in the mockup lamp's units (its translateY): lid 0 -> 84, 0.15 -> 56, 0.95 -> 4, 1 -> -26. */
const OFFSET_KEYS = [[0, 84], [0.15, 56], [0.95, 4], [1, -26]];
export function lidOffset(lid) {
  const l = Math.min(1, Math.max(0, lid));
  for (let i = 1; i < OFFSET_KEYS.length; i++) {
    const [l1, o1] = OFFSET_KEYS[i];
    if (l <= l1) {
      const [l0, o0] = OFFSET_KEYS[i - 1];
      return o0 + (o1 - o0) * ((l - l0) / (l1 - l0));
    }
  }
  return OFFSET_KEYS[OFFSET_KEYS.length - 1][1];
}

/** A slight brightness swell while the opening lid passes the rings (1 = none). */
export function swellAt(t) {
  if (!(t > 0.95 && t < 1.8)) return 1;
  const k = (t - 0.95) / 0.85;
  return 1 + 0.22 * Math.sin(Math.PI * k) ** 2;
}

/** The glare streak at ~1.8 s: { a: opacity, sx: horizontal scale }, settling to 30 % (the mockup's flare). */
export function flareAt(t) {
  const k = (t - 1.8) / 1.8;
  if (!(k > 0)) return { a: 0, sx: 0 };
  if (k >= 1) return { a: 0.3, sx: 0.85 };
  const e = flareEase(k);
  if (e <= 0.3) { const u = e / 0.3; return { a: 0.9 * u, sx: u }; }
  const u = (e - 0.3) / 0.7;
  return { a: 0.9 - 0.6 * u, sx: 1 - 0.15 * u };
}

/** The lit layers' strength: 0.86 at first, up to 1 over 1.4 s after 0.5 s (the mockup's .lit). */
export function litAt(t) {
  if (!(t > 0.5)) return 0.86;
  const k = Math.min(1, (t - 0.5) / 1.4);
  return 0.86 + 0.14 * settle(k);
}

/** The beams and floor spill: off until 1.8 s, then in over 1.4 s (mockup .beam). */
export function beamAt(t) {
  if (!(t > 1.8)) return 0;
  return settle(Math.min(1, (t - 1.8) / 1.4));
}

// The notification card's motion (spec 5C §5a/b), as pure functions that return Web Animations keyframes, so the node
// tests can check the numbers. The card grows out of the bell, travelling along a smooth curve to the top centre of the
// page, and folds back along the same curve. Strong ease-out, no overshoot; the blur clears as it grows.

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of progress x in 0..1 (bisection: slow-start curves need no Newton). */
export function cubicBezier(x1, y1, x2, y2) {
  const c = (a, b) => (t) => 3 * a * (1 - t) * (1 - t) * t + 3 * b * (1 - t) * t * t + t * t * t;
  const X = c(x1, x2), Y = c(y1, y2);
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (X(m) < x) lo = m; else hi = m; }
    return Y((lo + hi) / 2);
  };
}

export const ENTER_MS = 450, EXIT_MS = 250, SIZE_MS = 180;
export const ENTER_EASE = [0.22, 1, 0.36, 1], EXIT_EASE = [0.4, 0, 1, 1];
export const enterEase = cubicBezier(...ENTER_EASE), exitEase = cubicBezier(...EXIT_EASE);
export const S0 = 0.12;           // the card starts at this scale, at the bell
export const BLUR0 = 12;          // px
export const R_REST = 16;         // px: the card's corner radius at rest
export const BODY_AT = 120, BODY_MS = 200, BODY_BLUR = 6;   // the contents sharpen last
export const FADE_IN = 0.4;       // the card is opaque after this share of the enter

/**
 * The curve from the bell's centre `a` to the card's resting centre `b`: a quadratic Bézier whose control point sits
 * level with the bell, 70 % of the way across, so it leaves sideways and settles downward. p in 0..1 -> { x, y }.
 */
export function path(a, b) {
  const c = { x: a.x + (b.x - a.x) * 0.7, y: a.y };
  return (p) => {
    const u = 1 - p;
    return { x: u * u * a.x + 2 * u * p * c.x + p * p * b.x, y: u * u * a.y + 2 * u * p * c.y + p * p * b.y };
  };
}

const N = 30;   // keyframes: the easing is baked in, the segments are linear

/**
 * `geom`: { a: bell centre, b: card's resting centre (both viewport px), h: the card's height }.
 * q is how far along the way (0 = at the bell, 1 = at rest); the exit plays it backwards.
 */
function frame(geom, q, offset, opacity) {
  const P = path(geom.a, geom.b)(q);
  const s = S0 + (1 - S0) * q;
  return {
    offset,
    transform: `translate(${(P.x - geom.b.x).toFixed(2)}px, ${(P.y - geom.b.y).toFixed(2)}px) scale(${s.toFixed(4)})`,
    filter: `blur(${(BLUR0 * (1 - q)).toFixed(2)}px)`,
    opacity: +opacity.toFixed(3),
  };
}

/** The surface's corner radius in its own (unscaled) pixels: fully round at the bell, R_REST at rest. */
export const radiusAt = (q, h) => `${(h / 2 + (R_REST - h / 2) * q).toFixed(2)}px`;

export function enterFrames(geom) {
  const card = [], bg = [];
  for (let i = 0; i <= N; i++) {
    const p = i / N, q = enterEase(p);
    card.push(frame(geom, q, p, Math.min(1, p / FADE_IN)));
    bg.push({ offset: p, borderRadius: radiusAt(q, geom.h) });
  }
  return { card, bg, duration: ENTER_MS };
}

export function exitFrames(geom) {
  const card = [], bg = [];
  for (let i = 0; i <= N; i++) {
    const p = i / N, q = 1 - exitEase(p);
    card.push(frame(geom, q, p, 1 - Math.pow(p, 1.6)));
    bg.push({ offset: p, borderRadius: radiusAt(q, geom.h) });
  }
  return { card, bg, duration: EXIT_MS };
}

/** The contents' own entrance: from 120 ms, blur 6 px to 0 and opacity 0 to 1 over 200 ms. */
export const bodyIn = () => ({
  frames: [{ opacity: 0, filter: `blur(${BODY_BLUR}px)` }, { opacity: 1, filter: 'blur(0px)' }],
  options: { duration: BODY_MS, delay: BODY_AT, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards' },
});

/** Compact <-> expanded (and the list opening): the surface scales from its old box to its new one, the corner radius
 *  corrected so a scaled surface never smears; `d` is how far its left edge moved (the card stays centred). */
export function sizeFrames(from, to) {
  const out = [];
  const sx = from.w / to.w, sy = from.h / to.h, dx = from.left - to.left;
  for (let i = 0; i <= 12; i++) {
    const p = i / 12, e = enterEase(p);
    const x = sx + (1 - sx) * e, y = sy + (1 - sy) * e;
    out.push({ offset: p, transform: `translate(${(dx * (1 - e)).toFixed(2)}px, 0) scale(${x.toFixed(4)}, ${y.toFixed(4)})`,
      borderRadius: `${(R_REST / x).toFixed(2)}px / ${(R_REST / y).toFixed(2)}px` });
  }
  return out;
}

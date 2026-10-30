// The notification card's motion (spec 5C §5a/b, reshaped in 5H to match the iPad reference), as pure functions that
// return Web Animations keyframes, so the node tests can check the numbers.
//
//   enter  450 ms  a small blurred pill at the bell (scale .12) grows and slides down and across, along one smooth curve, to
//                  the top centre of the page. Fastest at the bell, then slowing gradually (an ease-out on the distance
//                  travelled, so the speed on screen falls from the first frame). No bounce. The glass is visible from the first frames; its
//                  blur clears as it grows; the text sharpens last.
//   exit   250 ms  it shrinks to .9 and lifts a little while it starts to fade, then collapses into the bell along the same
//                  curve: slowest at the card, quickening all the way into the bell (an ease-in on the distance). The blur only comes with the collapse (never a blur-out in place).
//
// Three layers are animated apart, because an element with a filter or an opacity below 1 stops its descendants'
// backdrop blur from seeing the page: the card moves (transform only), the glass surface fades and un-blurs itself (its own
// backdrop-filter keeps working), and the text has its own entrance.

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

export const ENTER_MS = 450, EXIT_MS = 450, SIZE_MS = 180;
// a gentle ease-out: it starts at about 1.8x the average speed and its speed falls at every step from then on, smoothly, to a soft
// landing (the earlier .22/1/.36/1 started at 4.5x the average and was standing still for its last quarter)
export const ENTER_EASE = [0.25, 0.45, 0.65, 1];
export const enterEase = cubicBezier(...ENTER_EASE);
/** The exit is the enter in reverse: q (how far along the curve it still is, 1 at the card, 0 at the bell) at progress p. */
export const exitProgress = (p) => enterEase(1 - p);
export const S0 = 0.12;           // the card starts at this scale, at the bell
export const BLUR0 = 12;          // px: how blurred the little pill is at the bell
export const R_REST = 22;         // px: the card's corner radius at rest
export const BODY_AT = 120, BODY_MS = 200, BODY_BLUR = 6;   // the text sharpens last
export const FADE_IN = 0.14;      // the glass is fully opaque after this share of the enter (about 65 ms)
export const BLUR_CURVE = 1.5;    // the blur clears faster than the card grows, so the moving shape reads early
export const HOLD_SCALE = 0.9;    // the exit first shrinks to this, and lifts
export const HOLD_AT = 0.3;       // ... over this share of the exit
export const LIFT = 10;           // px it drifts up in that first part

/**
 * The curve from the bell's centre `a` to the card's resting centre `b`: a quadratic Bézier whose control point sits
 * straight below the bell, level with the card, so it leaves going down and arrives going across. p in 0..1 -> { x, y }.
 */
export function path(a, b) {
  const c = { x: a.x, y: b.y };
  return (p) => {
    const u = 1 - p;
    return { x: u * u * a.x + 2 * u * p * c.x + p * p * b.x, y: u * u * a.y + 2 * u * p * c.y + p * p * b.y };
  };
}

/**
 * The same curve, walked by distance instead of by Bézier parameter: s in 0..1 is the share of the curve's length. A Bézier
 * parameter does not move at an even speed (this one starts going straight down and is slow sideways at first), so easing it
 * would make the card pick up speed before slowing down. By distance, the card's speed on screen IS the easing's speed: the
 * fastest at the bell on the way in and slowing gradually, the slowest at the card on the way out and quickening into the bell.
 */
export function arcPath(a, b) {
  const P = path(a, b), n = 240, pts = [P(0)], len = [0];
  for (let i = 1; i <= n; i++) { const q = P(i / n), r = pts[i - 1]; pts.push(q); len.push(len[i - 1] + Math.hypot(q.x - r.x, q.y - r.y)); }
  const total = len[n];
  return (s) => {
    const d = Math.min(1, Math.max(0, s)) * total;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= d) lo = m; else hi = m; }
    const t = len[hi] === len[lo] ? 0 : (d - len[lo]) / (len[hi] - len[lo]);
    return { x: pts[lo].x + (pts[hi].x - pts[lo].x) * t, y: pts[lo].y + (pts[hi].y - pts[lo].y) * t };
  };
}

const N = 30;   // keyframes: the easing is baked in, the segments are linear
const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** `geom`: { a: bell centre, b: card's resting centre (both viewport px), h: the card's height }. q: 0 = at the bell, 1 = at rest. */
function place(geom, P, q, scale, lift = 0) {
  P = P(q);
  return `translate(${(P.x - geom.b.x).toFixed(2)}px, ${(P.y - geom.b.y + lift).toFixed(2)}px) scale(${scale.toFixed(4)})`;
}

/** The surface's corner radius in its own (unscaled) pixels: fully round at the bell, R_REST at rest. */
export const radiusAt = (q, h) => `${(h / 2 + (R_REST - h / 2) * q).toFixed(2)}px`;

export function enterFrames(geom) {
  const card = [], bg = [], walk = arcPath(geom.a, geom.b);
  for (let i = 0; i <= N; i++) {
    const p = i / N, q = enterEase(p);
    card.push({ offset: p, transform: place(geom, walk, q, S0 + (1 - S0) * q) });
    bg.push({ offset: p, opacity: +Math.min(1, p / FADE_IN).toFixed(3), filter: `blur(${(BLUR0 * (1 - q) ** BLUR_CURVE).toFixed(2)}px)`, borderRadius: radiusAt(q, geom.h) });
  }
  return { card, bg, duration: ENTER_MS };
}

/** The scale on the way out: .9 first (with the lift), then down to S0 as it follows the path into the bell. */
export function exitScale(p) {
  if (p <= HOLD_AT) return 1 - (1 - HOLD_SCALE) * smooth(p / HOLD_AT);
  const q = exitProgress(p), q0 = exitProgress(HOLD_AT);
  return S0 + (HOLD_SCALE - S0) * (q / q0);
}

export function exitFrames(geom) {
  const card = [], bg = [], body = [], walk = arcPath(geom.a, geom.b);
  for (let i = 0; i <= N; i++) {
    const p = i / N, q = exitProgress(p);
    const lift = -LIFT * smooth(p / HOLD_AT) * q;       // up first, then the path takes over
    card.push({ offset: p, transform: place(geom, walk, q, exitScale(p), lift) });
    bg.push({ offset: p, opacity: +(1 - Math.pow(p, 3.4)).toFixed(3), filter: `blur(${(BLUR0 * (1 - q) ** 2).toFixed(2)}px)`, borderRadius: radiusAt(q, geom.h) });
    body.push({ offset: p, opacity: +(1 - smooth((p - 0.1) / 0.6)).toFixed(3) });
  }
  return { card, bg, body, duration: EXIT_MS };
}

/** The text's own entrance: from 120 ms, blur 6 px to 0 and opacity 0 to 1 over 200 ms. */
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

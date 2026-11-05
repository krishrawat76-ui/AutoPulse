// The notification card's motion (spec 5C §5a/b, reshaped in 5H to match the iPad reference), as pure functions that
// return Web Animations keyframes, so the node tests can check the numbers.
//
// The glass container MORPHS between the bell button and the card (like the Dynamic Island): at the bell it is exactly the
// button's box and shape (a small circle); on the way in it grows, in width and in height separately, into the card's wide
// rounded rectangle while it travels along one smooth curve; on the way out it shrinks back into the button. Its corner radius
// is corrected for the stretch, so a stretched surface never smears.
//
//   enter  450 ms  from the button, down and across to the top centre of the page. Fastest at the bell, then slowing gradually
//                  (an ease-out on the distance travelled, so the speed on screen falls from the first frame, and the last third
//                  still glides). No bounce. The blur clears as it grows; the text sharpens last.
//   exit   450 ms  the enter played backwards: the container shrinks to .9 and lifts a little while it starts to fade, then
//                  collapses into the button along the same curve, slowest at the card and quickening gradually, never faster
//                  than the enter's first moments.
//
// Three layers are animated apart, because an element with a filter or an opacity below 1 stops its descendants'
// backdrop blur from seeing the page: the card moves (translate only), the glass surface changes shape, fades and un-blurs
// itself (its own backdrop-filter keeps working), and the text has its own entrance.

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
export const BLUR0 = 4;           // px: how soft the glass is while it is still the size of the button (the circle must still read)
export const R_REST = 22;         // px: the card's corner radius at rest
export const BODY_AT = 120, BODY_MS = 200, BODY_BLUR = 6;   // the text sharpens last
export const OPACITY0 = 0.75;     // the container is already there, on the button, from the first frame
export const FADE_IN = 0.1;       // ... and fully opaque after this share of the enter (about 45 ms)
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

/**
 * `geom`: { a: the bell button's centre, b: the card's resting centre (both viewport px), w, h: the card's size, bw, bh: the bell
 * button's size }. q: 0 = at the bell, 1 = at rest.
 */
function place(geom, P, q, lift = 0) {
  P = P(q);
  return `translate(${(P.x - geom.b.x).toFixed(2)}px, ${(P.y - geom.b.y + lift).toFixed(2)}px)`;
}

/**
 * The glass container's box between the button (k = 0) and the card (k = 1), scaled by `cap`: the transform that stretches the
 * card-sized surface into it (about its centre; the surface's origin is its top-left corner) and the corner radius that is 22 px
 * on screen at rest and half the button's side (a circle) at the button, corrected per axis for the stretch.
 */
export function morph(geom, k, cap = 1) {
  const fx = geom.bw / geom.w, fy = geom.bh / geom.h;
  const sx = fx + (cap - fx) * k, sy = fy + (cap - fy) * k;
  const r = Math.min(geom.bw, geom.bh) / 2, rv = r + (R_REST * cap - r) * k;
  const tx = (geom.w / 2 * (1 - sx)).toFixed(2), ty = (geom.h / 2 * (1 - sy)).toFixed(2);
  return {
    transform: `translate(${tx}px, ${ty}px) scale(${sx.toFixed(5)}, ${sy.toFixed(5)})`,
    borderRadius: `${(rv / sx).toFixed(2)}px / ${(rv / sy).toFixed(2)}px`,
    // the same box as a clip for the text (it is full size and is revealed by the container, never poking out of it)
    clip: `inset(${ty}px ${tx}px ${ty}px ${tx}px round ${rv.toFixed(2)}px)`,
  };
}

export function enterFrames(geom) {
  const card = [], bg = [], clip = [], walk = arcPath(geom.a, geom.b);
  for (let i = 0; i <= N; i++) {
    const p = i / N, q = enterEase(p), m = morph(geom, q);
    card.push({ offset: p, transform: place(geom, walk, q) });
    bg.push({ offset: p, transform: m.transform, borderRadius: m.borderRadius, opacity: +(OPACITY0 + (1 - OPACITY0) * Math.min(1, p / FADE_IN)).toFixed(3), filter: `blur(${(BLUR0 * (1 - q) ** BLUR_CURVE).toFixed(2)}px)` });
    clip.push({ offset: p, clipPath: m.clip });
  }
  return { card, bg, clip, duration: ENTER_MS };
}

/** The container's size on the way out: .9 first (with the lift), then from .9 down into the button as it follows the curve. */
export function exitCap(p) {
  return p <= HOLD_AT ? 1 - (1 - HOLD_SCALE) * smooth(p / HOLD_AT) : HOLD_SCALE;
}

export function exitFrames(geom) {
  const card = [], bg = [], body = [], walk = arcPath(geom.a, geom.b);
  const q0 = exitProgress(HOLD_AT);
  for (let i = 0; i <= N; i++) {
    const p = i / N, q = exitProgress(p);
    const lift = -LIFT * smooth(p / HOLD_AT) * q;       // up first, then the path takes over
    card.push({ offset: p, transform: place(geom, walk, q, lift) });
    const m = morph(geom, p <= HOLD_AT ? 1 : q / q0, exitCap(p));
    bg.push({ offset: p, transform: m.transform, borderRadius: m.borderRadius, opacity: +(1 - Math.pow(p, 5)).toFixed(3),            // visible until it lands on the button
      filter: `blur(${(BLUR0 * (1 - q) ** 2).toFixed(2)}px)` });
    body.push({ offset: p, opacity: +(1 - smooth((p - 0.1) / 0.6)).toFixed(3), clipPath: m.clip });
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

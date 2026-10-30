// Fitting the lamp rig to the model's own headlamp (Krish, after phase 2: the rings were cut at their ends because
// they followed the mockup's lens, not the model's). Pure, tested in node.
//
// fitLens(xy) takes the lamp meshes' vertices projected onto the lamp plane, in the rig's units (x from the lamp's
// outer end towards the car's centre, y down), and returns the lens outline as two lines (its brow and its bottom
// edge) over an x range, and where the two halo rings sit. As in ref Headlight-lamp-light.png: each ring complete
// at its bottom and sides (inside the lens, with a margin), only its top cut by the brow (about a third of r above
// it), with a gap between the two.

const pct = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

/** The lens's top and bottom (2nd / 98th percentile of y) in a vertical band around x. */
function column(xy, x, half) {
  for (let w = half; w < half * 8; w *= 2) {
    const ys = [];
    for (let i = 0; i < xy.length; i += 2) if (Math.abs(xy[i] - x) <= w) ys.push(xy[i + 1]);
    if (ys.length >= 6) { ys.sort((a, b) => a - b); return [pct(ys, 0.02), pct(ys, 0.98)]; }
  }
  return null;
}

export function fitLens(xy) {
  const xs = [];
  for (let i = 0; i < xy.length; i += 2) xs.push(xy[i]);
  if (xs.length < 12) return null;
  xs.sort((a, b) => a - b);
  const x0 = pct(xs, 0.02), x1 = pct(xs, 0.98);
  const W = x1 - x0;
  if (!(W > 0)) return null;
  const at = (u) => { const x = x0 + u * W; const c = column(xy, x, 0.04 * W); return c && { x, top: c[0], bot: c[1] }; };
  const a = at(0.12), b = at(0.9);
  if (!a || !b) return null;
  const line = (p, q, k) => [p.x, p[k], q.x, q[k]];
  const top = line(a, b, 'top'), bot = line(a, b, 'bot');
  const yOn = (L, x) => L[1] + ((x - L[0]) * (L[3] - L[1])) / (L[2] - L[0]);
  const ring = (u) => {
    const x = x0 + u * W;
    const t = yOn(top, x), btm = yOn(bot, x), h = btm - t;
    // big rings that fill the lamp, as in the target (Krish: "the shape of the lamp is still not right"): the bottom a
    // margin above the lens bottom, the top about 15 % of the diameter above the brow, cut straight by it. The two
    // nearly touch (a gap of ~5 % of the lens), never wider than the room on either side.
    const m = 0.07 * h;
    const r = Math.max(0.3 * h, Math.min((h - m) / 1.7, 0.22 * W));
    return { x, y: btm - m - r, r };
  };
  const h = ((a.bot - a.top) + (b.bot - b.top)) / 2;
  return { x0, x1, top, bot, h, rings: [ring(0.285), ring(0.715)] };
}

/**
 * Spec 5D §3: our own lamp unit inside the model's lamp opening (the fit above). A slim, slanted housing: the outer
 * end full height, the top edge sloping down toward the grille so the inner end is under half as tall (the angry
 * "eyebrow"); two rings sized to the housing's local height, the outer one larger; the LED eyebrow along the top
 * edge, curving down at the outer end. All in the rig's units (x from the outer end inwards, y down).
 * -> { poly: [[x, y] x4] (outer top, inner top, inner bottom, outer bottom), rings: [{x, y, r}] (outer, inner),
 *      brow: [[x, y] x3] (outer drop, outer top, inner top) }
 */
export function housingFor(fit) {
  const { x0, x1, top, bot, h } = fit;
  const W = x1 - x0;
  const yOn = (L, x) => L[1] + ((x - L[0]) * (L[3] - L[1])) / (L[2] - L[0]);
  const ox = x0 + 0.02 * W, ix = x1 - 0.02 * W;
  const oTop = yOn(top, ox) + 0.04 * h, oBot = yOn(bot, ox) - 0.04 * h;
  const iBot = yOn(bot, ix) - 0.06 * h;
  const iTop = iBot - 0.45 * (oBot - oTop);
  const poly = [[ox, oTop], [ix, iTop], [ix - 0.03 * W, iBot], [ox + 0.05 * W, oBot]];
  const topAt = (x) => oTop + ((x - ox) * (iTop - oTop)) / (ix - ox);
  const botAt = (x) => oBot + ((x - ox) * (iBot - oBot)) / (ix - ox);
  const ring = (u, cap) => {
    const x = ox + u * (ix - ox);
    const t = topAt(x), b = botAt(x), hl = b - t;
    const r = Math.min(0.47 * hl, cap * W);
    return { x, y: t + 0.52 * hl, r };
  };
  const rings = [ring(0.3, 0.2), ring(0.66, 0.17)];
  const hOut = oBot - oTop;
  const bx = ix - 0.03 * W;
  const brow = [[ox + 0.01 * W, oTop + 0.4 * hOut], [ox + 0.04 * W, oTop + 0.07 * hOut], [bx, topAt(bx) + 0.07 * hOut]];
  return { poly, rings, brow };
}

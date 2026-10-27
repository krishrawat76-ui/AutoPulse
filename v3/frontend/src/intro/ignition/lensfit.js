// Fitting the lamp rig to the model's own headlamp (Krish, after phase 2: the rings were cut at their ends because
// they followed the mockup's lens, not the model's). Pure, tested in node.
//
// fitLens(xy) takes the lamp meshes' vertices projected onto the lamp plane, in the rig's units (x from the lamp's
// outer end towards the car's centre, y down), and returns the lens outline as two lines (its brow and its bottom
// edge) over an x range, and where the two halo rings sit: centred between the lines, sized so the lens cuts only
// their tops and bottoms (the ")(" arcs of ref 01), never their sides.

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
    // a little taller than the lens (it cuts the top and bottom), never wider than the room on either side: the
    // rings sit at 27 % and 71 % of the lens, so up to 0.2 W fits between them and the ends with a gap
    const r = Math.max(0.35 * h, Math.min(0.58 * h, 0.2 * W));
    return { x, y: (t + btm) / 2, r };
  };
  const h = ((a.bot - a.top) + (b.bot - b.top)) / 2;
  return { x0, x1, top, bot, h, rings: [ring(0.27), ring(0.71)] };
}

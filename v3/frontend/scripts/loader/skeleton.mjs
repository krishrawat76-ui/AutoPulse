// Dev tool: per-glyph skeleton (Zhang-Suen thinning) -> graph of segments. Used by guide.mjs.
import sharp from 'sharp';

export const RASTER_W = 2000;

/** Rasterise one filled path (viewBox units) to a binary W x H mask. */
export async function rasterise(d, viewBox, width = RASTER_W) {
  const [x, y, w, h] = viewBox;
  const H = Math.round((width * h) / w);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}" width="${width}" height="${H}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#000"/><path d="${d}" fill="#fff"/></svg>`;
  const { data } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
  const m = new Uint8Array(width * H);
  for (let i = 0; i < m.length; i++) m[i] = data[i] > 127 ? 1 : 0;
  return { m, W: width, H, scale: width / w, ox: x, oy: y };
}

/** Zhang-Suen thinning, in place. */
export function thin(m, W, H) {
  const at = (x, y) => m[y * W + x];
  let changed = true;
  const del = [];
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          if (!at(x, y)) continue;
          const p2 = at(x, y - 1), p3 = at(x + 1, y - 1), p4 = at(x + 1, y), p5 = at(x + 1, y + 1);
          const p6 = at(x, y + 1), p7 = at(x - 1, y + 1), p8 = at(x - 1, y), p9 = at(x - 1, y - 1);
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let A = 0;
          for (let i = 0; i < 8; i++) if (!seq[i] && seq[i + 1]) A++;
          if (A !== 1) continue;
          if (pass === 0) { if (p2 * p4 * p6 || p4 * p6 * p8) continue; }
          else if (p2 * p4 * p8 || p2 * p6 * p8) continue;
          del.push(y * W + x);
        }
      }
      if (del.length) changed = true;
      for (const i of del) m[i] = 0;
    }
  }
}

const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/** Skeleton mask -> { segments: [{id, a, b, pts:[[x,y]...]}], nodes }. Spurs shorter than `spur` px are pruned. */
export function graph(m, W, H, spur = 14) {
  const deg = (x, y) => { let n = 0; for (const [dx, dy] of N8) if (m[(y + dy) * W + x + dx]) n++; return n; };
  for (let round = 0; round < 3; round++) {
    const g = build(m, W, H, deg);
    let pruned = false;
    for (const s of g.segments) {
      const endA = g.deg(s.pts[0]) === 1, endB = g.deg(s.pts[s.pts.length - 1]) === 1;
      if ((endA !== endB) && s.pts.length < spur) { for (const [x, y] of s.pts) if (g.deg([x, y]) <= 2) m[y * W + x] = 0; pruned = true; }
    }
    if (!pruned) break;
  }
  return build(m, W, H, deg);
}

function build(m, W, H, deg) {
  const idx = (x, y) => y * W + x;
  const degMap = new Map();
  const px = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (m[idx(x, y)]) { px.push([x, y]); degMap.set(idx(x, y), deg(x, y)); }
  const getDeg = ([x, y]) => degMap.get(idx(x, y)) ?? 0;
  const isNode = (x, y) => degMap.get(idx(x, y)) !== 2;
  // cluster adjacent junction pixels (degree >= 3) into one node
  const cluster = new Map();
  let cid = 0;
  for (const [x, y] of px) {
    if (degMap.get(idx(x, y)) < 3 || cluster.has(idx(x, y))) continue;
    const st = [[x, y]]; cluster.set(idx(x, y), cid);
    while (st.length) {
      const [cx, cy] = st.pop();
      for (const [dx, dy] of N8) { const nx = cx + dx, ny = cy + dy; if (m[idx(nx, ny)] && degMap.get(idx(nx, ny)) >= 3 && !cluster.has(idx(nx, ny))) { cluster.set(idx(nx, ny), cid); st.push([nx, ny]); } }
    }
    cid++;
  }
  const seen = new Set();
  const segments = [];
  const walk = (sx, sy, fx, fy) => {
    const pts = [[sx, sy]];
    let px_ = sx, py_ = sy, cx = fx, cy = fy;
    seen.add(idx(cx, cy));
    for (;;) {
      pts.push([cx, cy]);
      if (isNode(cx, cy)) break;
      let nxt = null;
      for (const [dx, dy] of N8) { const nx = cx + dx, ny = cy + dy; if (!m[idx(nx, ny)] || (nx === px_ && ny === py_) || seen.has(idx(nx, ny)) && !isNode(nx, ny)) continue; nxt = [nx, ny]; break; }
      if (!nxt) break;
      px_ = cx; py_ = cy; [cx, cy] = nxt; seen.add(idx(cx, cy));
    }
    return pts;
  };
  for (const [x, y] of px) {
    if (!isNode(x, y)) continue;
    for (const [dx, dy] of N8) {
      const nx = x + dx, ny = y + dy;
      if (!m[idx(nx, ny)] || seen.has(idx(nx, ny))) continue;
      if (isNode(nx, ny) && cluster.get(idx(nx, ny)) === cluster.get(idx(x, y)) && cluster.has(idx(x, y))) continue;
      const pts = walk(x, y, nx, ny);
      if (pts.length > 1) segments.push({ id: segments.length, pts });
    }
  }
  // pure cycles with no node
  for (const [x, y] of px) {
    if (seen.has(idx(x, y)) || isNode(x, y)) continue;
    const pts = walk(x, y, x, y);
    if (pts.length > 4) segments.push({ id: segments.length, pts });
  }
  return { segments, deg: getDeg };
}

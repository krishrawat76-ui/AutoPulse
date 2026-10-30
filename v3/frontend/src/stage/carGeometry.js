// The heavy geometry behind the x-ray car, as plain functions on typed arrays (no three.js), so it can run in a
// Web Worker off the main thread (v4 bug B6) and be unit-tested in node:
//   featureEdges  the edges three's EdgesGeometry would draw: creases sharper than an angle, and open borders
//   silhouetteData the silhouette's precomputed half: vertices merged across parts, face normals and centres,
//                  and edge adjacency (which two faces share each edge)

const key3 = (P, i, s) => `${Math.round(P[3 * i] * s)},${Math.round(P[3 * i + 1] * s)},${Math.round(P[3 * i + 2] * s)}`;

/**
 * Feature edges of a triangle mesh, as three.js EdgesGeometry computes them (positions hashed to 4 decimals).
 * pos: Float32Array (xyz), index: Uint32Array | null, angle: degrees. -> Float32Array of segments (6 floats each).
 */
export function featureEdges(pos, index, angle = 1) {
  const cosT = Math.cos((angle * Math.PI) / 180);
  const s = 1e4;
  const nv = pos.length / 3;
  const count = index ? index.length : nv;
  const idx = (k) => (index ? index[k] : k);
  const hash = new Array(nv);
  const out = [];
  const seen = new Map();
  const n = [0, 0, 0];
  for (let t = 0; t + 2 < count; t += 3) {
    const a = idx(t), b = idx(t + 1), c = idx(t + 2);
    const ax = pos[3 * a], ay = pos[3 * a + 1], az = pos[3 * a + 2];
    const ux = pos[3 * b] - ax, uy = pos[3 * b + 1] - ay, uz = pos[3 * b + 2] - az;
    const wx = pos[3 * c] - ax, wy = pos[3 * c + 1] - ay, wz = pos[3 * c + 2] - az;
    n[0] = uy * wz - uz * wy; n[1] = uz * wx - ux * wz; n[2] = ux * wy - uy * wx;
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len === 0) continue;                                  // degenerate triangle: no normal, no edges (as three)
    n[0] /= len; n[1] /= len; n[2] /= len;
    const tri = [a, b, c];
    const h = tri.map((v) => (hash[v] ??= key3(pos, v, s)));
    if (h[0] === h[1] || h[1] === h[2] || h[2] === h[0]) continue;
    for (let j = 0; j < 3; j++) {
      const p = tri[j], q = tri[(j + 1) % 3];
      const hp = h[j], hq = h[(j + 1) % 3];
      const k = `${hp}_${hq}`, rk = `${hq}_${hp}`;
      const prev = seen.get(rk);
      if (prev) {
        if (n[0] * prev.n[0] + n[1] * prev.n[1] + n[2] * prev.n[2] <= cosT) out.push(p, q);
        seen.delete(rk);
      } else if (!seen.has(k)) seen.set(k, { p, q, n: [n[0], n[1], n[2]] });
    }
  }
  for (const { p, q } of seen.values()) out.push(p, q);       // open borders
  const seg = new Float32Array(out.length * 3);
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    seg[3 * i] = pos[3 * v]; seg[3 * i + 1] = pos[3 * v + 1]; seg[3 * i + 2] = pos[3 * v + 2];
  }
  return seg;
}

/**
 * The silhouette's precomputed data for parts sharing one transform: vertices merged within 1e-4, then per
 * face its normal and centre, and per edge its two faces (f2 = -1 for an open edge).
 * parts: [{ pos: Float32Array, index: Uint32Array | null }]
 * -> { P: Float32Array, N: Float32Array, C: Float32Array, ea, eb, f1, f2: Int32Array, nf }
 */
export function silhouetteData(parts) {
  const s = 1e4;
  const map = new Map();
  const P = [];
  const I = [];
  for (const { pos, index } of parts) {
    const nv = pos.length / 3;
    const remap = new Int32Array(nv);
    for (let v = 0; v < nv; v++) {
      const k = key3(pos, v, s);
      let id = map.get(k);
      if (id === undefined) { id = P.length / 3; map.set(k, id); P.push(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]); }
      remap[v] = id;
    }
    const count = index ? index.length : nv;
    for (let t = 0; t < count; t++) I.push(remap[index ? index[t] : t]);
  }
  const Pf = new Float32Array(P);
  const nf = I.length / 3;
  const N = new Float32Array(nf * 3);
  const C = new Float32Array(nf * 3);
  const edges = new Map();
  const ea = [], eb = [], f1 = [], f2 = [];
  for (let f = 0; f < nf; f++) {
    const ia = I[3 * f], ib = I[3 * f + 1], ic = I[3 * f + 2];
    const ax = Pf[3 * ia], ay = Pf[3 * ia + 1], az = Pf[3 * ia + 2];
    const bx = Pf[3 * ib], by = Pf[3 * ib + 1], bz = Pf[3 * ib + 2];
    const cx = Pf[3 * ic], cy = Pf[3 * ic + 1], cz = Pf[3 * ic + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
    N[3 * f] = uy * wz - uz * wy; N[3 * f + 1] = uz * wx - ux * wz; N[3 * f + 2] = ux * wy - uy * wx;
    C[3 * f] = (ax + bx + cx) / 3; C[3 * f + 1] = (ay + by + cy) / 3; C[3 * f + 2] = (az + bz + cz) / 3;
    for (const [p, q] of [[ia, ib], [ib, ic], [ic, ia]]) {
      const k = p < q ? p * 4194304 + q : q * 4194304 + p;
      const e = edges.get(k);
      if (e === undefined) { edges.set(k, ea.length); ea.push(p); eb.push(q); f1.push(f); f2.push(-1); }
      else if (f2[e] === -1) f2[e] = f;
    }
  }
  return { P: Pf, N, C, ea: Int32Array.from(ea), eb: Int32Array.from(eb), f1: Int32Array.from(f1), f2: Int32Array.from(f2), nf };
}

/** Everything one car needs, in one go (the worker's job). jobs: { edges: [{ id, pos, index, angle }], sils: [{ id, parts }] } */
export function computeCar({ edges, sils }) {
  return {
    edges: edges.map((j) => ({ id: j.id, seg: featureEdges(j.pos, j.index, j.angle) })),
    sils: sils.map((j) => ({ id: j.id, ...silhouetteData(j.parts) })),
  };
}

/** The typed arrays to transfer back from the worker (no copies). */
export function transferables(result) {
  const t = [];
  for (const e of result.edges) t.push(e.seg.buffer);
  for (const s of result.sils) t.push(s.P.buffer, s.N.buffer, s.C.buffer, s.ea.buffer, s.eb.buffer, s.f1.buffer, s.f2.buffer);
  return t;
}

/**
 * The two front lamps' centres (the car's own coordinates), [nearest-side-first by `side` sign: -, +], each null when
 * that side has no lamp. `pts`: the LightFront meshes' vertices (flat xyz), so a mesh merged across both lamps (the
 * pickup's) still splits into two, and a lamp-material strip running the car's length (its blinkers) counts only where
 * it is at the front. Only vertices in the front 30 % of the car and off the centre line by 15 % of its width count.
 * No guess for a missing lamp (spec 5F: a glow floated beside the hatchback, which has no lamp meshes): the caller hides it.
 */
export function lampPair(pts, centre, size, fwd, side) {
  const half = 0.5 * (Math.abs(fwd[0]) * size[0] + Math.abs(fwd[1]) * size[2]);
  const wide = 0.5 * (Math.abs(side[0]) * size[0] + Math.abs(side[1]) * size[2]);
  const sums = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i + 2 < pts.length; i += 3) {
    const dx = pts[i] - centre[0], dz = pts[i + 2] - centre[2];
    const f = dx * fwd[0] + dz * fwd[1], s = dx * side[0] + dz * side[1];
    if (f < 0.7 * half || Math.abs(s) < 0.15 * wide) continue;
    const S = sums[s < 0 ? 0 : 1];
    S[0] += pts[i]; S[1] += pts[i + 1]; S[2] += pts[i + 2]; S[3]++;
  }
  return sums.map((S) => (S[3] ? [S[0] / S[3], S[1] / S[3], S[2] / S[3]] : null));
}

// Spec 5F add-on 2, the nano flip: build the plan for each pair (the intro's coupé -> each paired car) into
// public/intro/nano/plan-coupe-<paired>.bin. The page only loads and plays it.
//   node scripts/nano/plan.mjs [--size 0.055] [sedan coupe ...]
// Both models are loaded as the page sees them (scripts/nano/loadGlb.mjs: the same parse, dequantize and front-wheel
// straightening); the coupé's frame and the camera come from src/intro/ignition/frame.js, the x-ray car's placement from
// footprint.js, the rules and the file format from nano/planCore.js.
//   1. Cubes on the coupé's skin where the camera sees it at some point of the orbit (a software depth buffer per camera:
//      seats behind the glass get none), not facing away (n · to-camera < -0.2 everywhere), not the underside.
//   2. Each cube's signed distance to the paired car's skin: within 3 cube widths it stays (sliding onto it as it
//      turns), else it is spare.
//   3. The places the paired car still needs a cube: its visible skin not covered by a landed stay cube.
//   4. Spare cubes travel to the nearest such place (nearest pair first): the car rebuilt from its own pieces.
//   5. The places left grow as a front from the landed cubes (at most 3 children each, new cubes pass it on).
//   6. The spare cubes nobody needed fold away. Then the zones, the times and the reveal grid.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { loadGlb } from './loadGlb.mjs';
import { ORBIT_DEG, FOV, LAMP_LINE, cameraPose, heroFrame, orbitPose, orbitSignOf } from '../../src/intro/ignition/frame.js';
import { matchFootprint } from '../../src/intro/ignition/footprint.js';
import {
  AGREE, CUBE, F, FIELDS, GROW_STAGGER, Heap, MAX_STEPS, REST_SCALE, spacingFor, PATH_STRIDE, ROLE, ROLE_NAME, STRIDE, ZONES, ZONE_REACH,
  SpatialHash, axisAcrossWave, encodePlan, fillGrid, growFront, facing, growLanding, pairGreedy, poisson, rng, roleOf, rollPath, turnTime,
  waveFromDistance,
} from '../../src/intro/ignition/nano/planCore.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIZE = Number(arg('--size', CUBE));
/** --tag 75: write plan-coupe-<paired>-75.bin (a variant the page loads with ?nanoPlan=75; look-dev of the cube size). */
const TAG = arg('--tag', '');
const TYPES = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--size' && all[i - 1] !== '--tag');
const PAIRED = TYPES.length ? TYPES : ['sedan', 'coupe', 'hatchback', 'suv', 'pickup'];
const OUT = 'public/intro/nano';
const W = 1440, H = 900, ZW = 720, ZH = 450;   // the frame the camera path is planned for; the depth buffers' size
const CAMS = 9;                                // camera samples along the orbit
const FACING = -0.2;                           // n · to-camera below this at every camera: facing away
const UNDER = -0.6;                            // n.y below this: the underside
const GRID = [96, 32, 48];                     // voxels along (long axis, up, across)
const REACH = 6;                               // voxels a landing time spreads (6 x ~5 cm)
const LAND_CAP = 2.1;                          // every cube has landed by then (the lock-on waits at most until 2.2 s)
const REUSE_REACH = 1.2;                       // how far a spare cube may travel to a place that needs one (m)
const GROW_REACH = 1.2;                        // how far the growth front looks for a parent (m)

const v3 = (a) => new THREE.Vector3(...a);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Every triangle of the meshes under `root` that pass `keep`, in the world: Float32Array, 9 floats each. */
function triangles(root, keep = () => true) {
  const out = [];
  const a = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !keep(o)) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i++) {
      a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
      out.push(a.x, a.y, a.z);
    }
  });
  return new Float32Array(out);
}

/** Area-weighted random points on the triangles, about `perM2` per square metre: [{ p, n, tri }] (n: the face normal). */
function sample(tris, perM2, rand) {
  const count = tris.length / 9;
  const area = new Float64Array(count);
  let total = 0;
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < count; t++) {
    const o = t * 9;
    e1.set(tris[o + 3] - tris[o], tris[o + 4] - tris[o + 1], tris[o + 5] - tris[o + 2]);
    e2.set(tris[o + 6] - tris[o], tris[o + 7] - tris[o + 1], tris[o + 8] - tris[o + 2]);
    area[t] = c.crossVectors(e1, e2).length() / 2;
    total += area[t];
  }
  const out = [];
  for (let t = 0; t < count; t++) {
    let k = area[t] * perM2;
    const whole = Math.floor(k);
    k = whole + (rand() < k - whole ? 1 : 0);
    if (!k) continue;
    const o = t * 9;
    e1.set(tris[o + 3] - tris[o], tris[o + 4] - tris[o + 1], tris[o + 5] - tris[o + 2]);
    e2.set(tris[o + 6] - tris[o], tris[o + 7] - tris[o + 1], tris[o + 8] - tris[o + 2]);
    const n = c.crossVectors(e1, e2).normalize().toArray();
    for (let s = 0; s < k; s++) {
      let u = rand(), w = rand();
      if (u + w > 1) { u = 1 - u; w = 1 - w; }
      out.push({ p: [tris[o] + e1.x * u + e2.x * w, tris[o + 1] + e1.y * u + e2.y * w, tris[o + 2] + e1.z * u + e2.z * w], n });
    }
  }
  return { points: out, area: total };
}

/** A camera on the orbit (0..1 of the way), exactly as the page places it (setViewOffset with the lamp line at 57 %). */
function orbitCamera(Fr, lampY, sign, k) {
  const pose = orbitPose(Fr, lampY, W, H, k, sign);
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.05, 100);
  cam.setViewOffset(W, H, 0, H / 2 - LAMP_LINE * H, W, H);
  cam.position.copy(pose.pos);
  cam.lookAt(pose.target);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

/** A camera turned `deg` about the car and raised `up` m (the whole-car count's cameras). */
function orbitCameraAt(Fr, lampY, deg, up) {
  const pose = cameraPose(Fr, lampY, W, H, { orbitDeg: deg });
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.05, 100);
  cam.position.copy(pose.pos).setY(pose.pos.y + up);
  cam.lookAt(Fr.centre);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

/** A software depth buffer (distance along the view) of the triangles from one camera, ZW x ZH. */
function depthBuffer(tris, cam) {
  const buf = new Float32Array(ZW * ZH).fill(Infinity);
  const view = cam.matrixWorldInverse.elements, proj = cam.projectionMatrix.elements;
  const sx = new Float64Array(3), sy = new Float64Array(3), iz = new Float64Array(3);
  for (let t = 0; t < tris.length; t += 9) {
    let behind = false;
    for (let v = 0; v < 3; v++) {
      const x = tris[t + 3 * v], y = tris[t + 3 * v + 1], z = tris[t + 3 * v + 2];
      const vx = view[0] * x + view[4] * y + view[8] * z + view[12];
      const vy = view[1] * x + view[5] * y + view[9] * z + view[13];
      const vz = view[2] * x + view[6] * y + view[10] * z + view[14];
      if (-vz < 0.05) { behind = true; break; }
      const cx = proj[0] * vx + proj[4] * vy + proj[8] * vz + proj[12];
      const cy = proj[1] * vx + proj[5] * vy + proj[9] * vz + proj[13];
      const cw = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15];
      sx[v] = (cx / cw * 0.5 + 0.5) * ZW;
      sy[v] = (1 - (cy / cw * 0.5 + 0.5)) * ZH;
      iz[v] = 1 / -vz;
    }
    if (behind) continue;
    const x0 = Math.max(0, Math.floor(Math.min(sx[0], sx[1], sx[2]))), x1 = Math.min(ZW - 1, Math.ceil(Math.max(sx[0], sx[1], sx[2])));
    const y0 = Math.max(0, Math.floor(Math.min(sy[0], sy[1], sy[2]))), y1 = Math.min(ZH - 1, Math.ceil(Math.max(sy[0], sy[1], sy[2])));
    if (x0 > x1 || y0 > y1) continue;
    const d = (sy[1] - sy[2]) * (sx[0] - sx[2]) + (sx[2] - sx[1]) * (sy[0] - sy[2]);
    if (Math.abs(d) < 1e-12) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const a = ((sy[1] - sy[2]) * (px - sx[2]) + (sx[2] - sx[1]) * (py - sy[2])) / d;
      const b = ((sy[2] - sy[0]) * (px - sx[2]) + (sx[0] - sx[2]) * (py - sy[2])) / d;
      const c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) continue;
      const z = 1 / (a * iz[0] + b * iz[1] + c * iz[2]);
      const i = y * ZW + x;
      if (z < buf[i]) buf[i] = z;
    }
  }
  return buf;
}

/** Where a point lands in a camera's depth buffer: [pixel index, its distance], or null off screen / behind. */
function onBuffer(cam, p) {
  const v = v3(p).applyMatrix4(cam.matrixWorldInverse);
  if (-v.z < 0.05) return null;
  const c = v.clone().applyMatrix4(cam.projectionMatrix);
  const x = Math.floor((c.x * 0.5 + 0.5) * ZW), y = Math.floor((1 - (c.y * 0.5 + 0.5)) * ZH);
  if (x < 0 || y < 0 || x >= ZW || y >= ZH) return null;
  return [y * ZW + x, -v.z];
}

/**
 * Seen from the orbit: some camera sees the point (nearest surface there, within 2 cm; the 3 x 3 pixels round it, so a
 * thin edge isn't lost to the buffer's resolution) and the surface doesn't face away from it. -> the outward normal (the
 * face normal turned toward the first camera that sees it), or null.
 */
function seen(cams, bufs, s) {
  for (let k = 0; k < cams.length; k++) {
    const hit = onBuffer(cams[k], s.p);
    if (!hit) continue;
    const [i, z] = hit;
    let near = Infinity;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * ZW + dx; if (j >= 0 && j < bufs[k].length) near = Math.min(near, bufs[k][j]); }
    if (z > near + 0.02) continue;
    const to = cams[k].position.clone().sub(v3(s.p)).normalize();
    let n = v3(s.n);
    if (n.dot(to) < 0) n.negate();               // the face's own winding can't be trusted: the side the camera sees
    if (n.dot(to) < FACING) continue;
    return n.toArray();
  }
  return null;
}

/** Normals turned away from the car's middle (for surfaces nobody sees, whose side the camera can't settle). */
function outward(n, p, mid) {
  const d = (p[0] - mid[0]) * n[0] + (p[1] - mid[1]) * n[1] + (p[2] - mid[2]) * n[2];
  return d < 0 ? n.map((x) => -x) : n;
}

/** A unit tangent on the surface: the car's forward axis projected onto it (else across). */
function tangentOf(n, fwd) {
  const N = v3(n);
  let t = v3(fwd).addScaledVector(N, -N.dot(v3(fwd)));
  if (t.lengthSq() < 1e-4) t = new THREE.Vector3(0, 1, 0).addScaledVector(N, -N.y);
  return t.normalize().toArray();
}

/** The x-ray car's zone centres (its own coordinates), as carModel.js finds them: Zone / Tyre meshes under zone_* / tyre_*. */
function zoneCentres(root) {
  const zoneOf = (o) => {
    for (let x = o; x; x = x.parent) {
      const n = x.name || '';
      for (const z of ['engine', 'battery', 'cooling', 'fuel']) if (n.startsWith(`zone_${z}`)) return z;
      const m = n.match(/^tyre_(fl|fr|rl|rr)/);
      if (m) return `tyre_${m[1]}`;
    }
    return null;
  };
  const sums = {};
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mat = (Array.isArray(o.material) ? o.material[0] : o.material)?.name ?? '';
    if (!o.isMesh || (mat !== 'Zone' && mat !== 'Tyre')) return;
    const z = zoneOf(o);
    if (!z) return;
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    (sums[z] ??= []).push(c);
  });
  return Object.fromEntries(Object.entries(sums).map(([z, cs]) => [z, cs.reduce((a, c) => a.add(c), new THREE.Vector3()).multiplyScalar(1 / cs.length)]));
}

const EXTERIOR = /^(Body|Glass|Tyre|LightFront|LightRear)$/;
const matName = (o) => (Array.isArray(o.material) ? o.material[0] : o.material)?.name ?? '';

async function planPair(paired, coupe) {
  const t0 = performance.now();
  const rand = rng(0x5f2 + paired.length * 97);
  const { root: paint, Fr, lampY, sign, cams, coupeTris, coupeSamples, cubeSamples } = coupe;

  // the paired car's x-ray model, placed in the coupé's footprint exactly as the page does (placeXray)
  const xray = (await loadGlb(`public/models/${paired}.glb`)).root;
  const bb = new THREE.Box3().setFromObject(xray);
  const zonesLocal = zoneCentres(xray);
  const ctr = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3());
  const eng = zonesLocal.engine ?? new THREE.Vector3(ctr.x + size.x * 0.3, 0.7, ctr.z);
  const along = size.x >= size.z ? 'x' : 'z';
  const s = Math.sign(eng[along] - ctr[along]) || 1;
  const geo = { fwd: along === 'x' ? [s, 0] : [0, s], side: along === 'x' ? [0, 1] : [1, 0], box: { min: bb.min.toArray(), max: bb.max.toArray() } };
  const match = matchFootprint({ fwd: [Fr.fwd.x, Fr.fwd.z], width: Fr.width, centre: Fr.centre.toArray(), minY: Fr.min.y }, geo);
  xray.position.set(...match.position);
  xray.quaternion.set(...match.quat);
  xray.scale.setScalar(match.scale);
  xray.updateMatrixWorld(true);
  const zones = Object.fromEntries(Object.entries(zonesLocal).map(([z, c]) => [z, c.clone().applyMatrix4(xray.matrixWorld)]));

  // the paired car's skin: dense samples (normals out from its middle) for the signed distances and the roll paths
  const xTris = triangles(xray, (o) => EXTERIOR.test(matName(o)));
  const xbb = new THREE.Box3().setFromObject(xray);
  const xmid = xbb.getCenter(new THREE.Vector3()).toArray();
  const xs = sample(xTris, 9000, rand).points.map((q) => ({ p: q.p, n: outward(q.n, q.p, xmid) }));
  const xHash = new SpatialHash(0.06);
  xs.forEach((q, i) => xHash.add(i, ...q.p));
  const nearestOn = (hash, list, p) => { const i = hash.nearest(p[0], p[1], p[2], 0.6); return i >= 0 ? list[i] : null; };
  const signed = (p, q) => (p[0] - q.p[0]) * q.n[0] + (p[1] - q.p[1]) * q.n[1] + (p[2] - q.p[2]) * q.n[2];

  // 1-2. the coupé's cubes: within 3 cube widths of the paired car's skin a cube stays and slides onto it during its
  //      turn; further off it is spare (it moves to a place that needs a cube, or folds away: steps 4 and 6)
  const nose = Fr.centre.dot(Fr.fwd) + Fr.half, length = Fr.length;
  const alongOf = (p) => p[0] * Fr.fwd.x + p[2] * Fr.fwd.z;
  const hOf = (p) => (p[1] - Fr.min.y) / Fr.height;
  const fwd = Fr.fwd.toArray();
  const SP = spacingFor(SIZE);
  const project = (p, fallbackN) => { const q = nearestOn(xHash, xs, p); return q ? { p: q.p, n: q.n } : { p, n: fallbackN }; };
  const cubes = [];
  for (const c of cubeSamples) {
    const q = nearestOn(xHash, xs, c.p);
    // the distance to the paired car's skin (the nearest point on it: by its normal near a corner it can look closer)
    const d = q ? Math.hypot(c.p[0] - q.p[0], c.p[1] - q.p[1], c.p[2] - q.p[2]) : Infinity;
    const role = paired === 'coupe' ? ROLE.stay : roleOf(d, SIZE);
    // the wave from the headlights over the surface; a random 180° or 2 x 90° turn, a random direction, about the axis
    // across the wave (Krish's polish)
    const start = waveFromDistance(c.wave, coupe.dMax, rand());
    const turn = rand() < 0.5 ? 0 : 1;
    const B = new THREE.Vector3().crossVectors(v3(c.n), v3(c.t)).toArray();
    const axis = axisAcrossWave(c.t, B, c.waveDir, rand() < 0.5 ? 1 : -1);
    // a stay cube lands on the nearest paired skin facing its own way (within 3 widths), else the nearest; the normal
    // turned to its side either way (facing: a backwards normal put the coupé's dark paint face out, a black block)
    let landed = { p: c.p, n: c.n };
    if (role === ROLE.stay && q && d < 3 * SIZE) {
      const n = c.n;
      const j = xHash.nearest(...c.p, 3 * SIZE, (i) => Math.abs(n[0] * xs[i].n[0] + n[1] * xs[i].n[1] + n[2] * xs[i].n[2]) >= AGREE);
      const r = j >= 0 ? xs[j] : q;
      landed = { p: r.p, n: facing(c.n, r.n) };
    }
    cubes.push({ p: c.p, n: c.n, t: c.t, k: c.k, role, start, turn, axis, landing: start + turnTime(turn),
      seed: rand(), fdir: [0, 0, 0], d, l: landed, q, src: -1, travel: 0, path: null });
  }

  let reached = 0, unreached = 0, moved = 0;
  const grow = [];
  if (paired !== 'coupe') {
    // 3. the places the paired car still needs a cube: its visible skin with no landed stay cube within the spacing
    const xbufs = cams.map((cam) => depthBuffer(xTris, cam));
    const landedHash = new SpatialHash(0.1);
    cubes.forEach((c, i) => { if (c.role === ROLE.stay) landedHash.add(i, ...c.l.p); });
    const cand = [];
    for (const q of xs) {
      if (q.n[1] < UNDER) continue;
      const n = seen(cams, xbufs, q);
      if (n && !landedHash.near(...q.p, SP)) cand.push({ p: q.p, n });
    }
    const targets = poisson(cand.map((c) => c.p), cand.map((_, i) => i).sort(() => rand() - 0.5), SP).map((i) => cand[i]);
    const tHash = new SpatialHash(0.1);
    targets.forEach((t, i) => tHash.add(i, ...t.p));
    /** How cube `from` ({ p, landing }) would get to target t leaving at `leave`: a roll, a flight, or null (too late). */
    const route = (fromP, leave, t) => {
      let path = rollPath(fromP, t.p, { p: t.p, n: t.n }, SIZE, (p) => project(p, t.n));
      let landing = growLanding(leave, path.steps.length, path.fly);
      if (landing > LAND_CAP && !path.fly) { path = { fly: true, steps: [{ p: t.p, n: t.n }] }; landing = growLanding(leave, 1, true); }
      return landing > LAND_CAP ? null : { path, landing, travel: leave };
    };

    void tHash;
    // landed cubes the growth can start from: { cube (index; grow cubes after the coupé's), p, landing }
    const landedAt = (ci) => (ci < cubes.length ? { p: cubes[ci].l.p, landing: cubes[ci].landing } : { p: grow[ci - cubes.length].p, landing: grow[ci - cubes.length].landing });
    const childCount = () => { const m = new Map(); grow.forEach((g) => m.set(g.src, (m.get(g.src) ?? 0) + 1)); return m; };

    /**
     * 4. Spare cubes rebuild the paired car from its own pieces: each pairs with the nearest place that needs a cube
     *    (nearest pair first), turns, then travels there (a roll up to 8 steps, else a flight) instead of vanishing.
     *    -> the places still open.
     */
    const bySpares = (open, reach) => {
      const spare = cubes.map((_, i) => i).filter((i) => cubes[i].role === ROLE.fold);
      if (!open.length || !spare.length) return open;
      const h = new SpatialHash(Math.max(0.1, reach / 8));
      open.forEach((t, i) => h.add(i, ...t.p));
      const edges = [];
      for (const a of spare) {
        const c = cubes[a];
        const tried = new Set();
        for (let k = 0; k < 40; k++) {
          const b = h.nearest(...c.p, reach, (i) => !tried.has(i));
          if (b < 0) break;
          tried.add(b);
          const r = route(c.p, c.landing, open[b]);
          if (r) edges.push({ a, b, d: Math.hypot(...[0, 1, 2].map((k2) => open[b].p[k2] - c.p[k2])), r });
        }
      }
      const routes = new Map(edges.map((e) => [`${e.a}:${e.b}`, e.r]));
      const pairs = pairGreedy(edges);
      for (const [b, a] of pairs) {
        const t = open[b], r = routes.get(`${a}:${b}`);
        Object.assign(cubes[a], { role: ROLE.move, l: { p: t.p, n: t.n }, src: a, travel: r.travel, landing: r.landing, path: r.path });
        moved++; reached++;
      }
      return open.filter((_, i) => !pairs.has(i));
    };

    /**
     * 5. The places left grow as a front from every landed cube (stay, move, grow): at most 3 children each, and a new
     *    cube passes the growth on in turn, so a new part spreads over the surface rather than bursting out of one spot.
     *    -> the places still open.
     */
    const plan = (from, t, rank) => route(from.p, from.landing + GROW_STAGGER * rank, t);
    const byFront = (open, radius, tries) => {
      if (!open.length) return open;
      const ids = [];
      cubes.forEach((c, i) => { if (c.role === ROLE.stay || c.role === ROLE.move) ids.push(i); });
      for (let g = 0; g < grow.length; g++) ids.push(cubes.length + g);
      const kids = childCount();
      const front = growFront(ids.map((ci) => ({ ...landedAt(ci), kids: kids.get(ci) ?? 0 })), open, { radius, cell: Math.max(0.12, radius / 10), tries, plan });
      // grow cubes are numbered after the coupé's, in the order the front reached them (a parent always before its child)
      const nodeOf = ids.slice();
      const order = open.map((_, i) => i).filter((i) => front[i]).sort((x, y) => front[x].node - front[y].node);
      for (const i of order) {
        const f = front[i], t = open[i];
        nodeOf[f.node] = cubes.length + grow.length;
        grow.push({ p: t.p, n: t.n, src: nodeOf[f.parent], travel: f.travel, landing: f.landing, path: f.path });
        reached++;
      }
      return open.filter((_, i) => !front[i]);
    };

    // rounds, nearest first: spare cubes close by, the front; spare cubes further off (a few flown to where the growth
    // can't get in time, the far tail of a much bigger body), the front again from them; and once more further
    let open = bySpares(targets, REUSE_REACH);
    open = byFront(open, GROW_REACH, 6);
    for (const reach of [3, 5]) {
      if (!open.length) break;
      open = bySpares(open, reach);
      open = byFront(open, 2.5, 40);
    }
    unreached = open.length;
    if (process.argv.includes('--why') && open.length) {
      const hs = open.map((t) => hOf(t.p)), as = open.map((t) => (nose - alongOf(t.p)) / length);
      const q = (a, k) => a.slice().sort((x, y) => x - y)[Math.floor(k * (a.length - 1))]?.toFixed(2);
      console.log(`   unreached ${open.length}: height ${q(hs, 0.1)}..${q(hs, 0.9)}, along ${q(as, 0.1)}..${q(as, 0.9)}; ` +
        `spare left ${cubes.filter((c) => c.role === ROLE.fold).length}`);
    }
  }

  // 6. the spare cubes nobody needed fold away: they tip over the edge facing the paired car's nearest point
  for (const c of cubes) {
    if (c.role !== ROLE.fold) continue;
    const q = c.q;
    if (!q) { c.fdir = tangentOf(c.n, fwd); continue; }
    const v = v3(q.p).sub(v3(c.p)), N = v3(c.n);
    v.addScaledVector(N, -v.dot(N));
    c.fdir = (v.lengthSq() > 1e-8 ? v.normalize() : v3(tangentOf(c.n, fwd))).toArray();
  }

  // 5. zones (the faulty one glows brighter)
  const zoneOf = (p) => {
    let best = -1, bd = Infinity;
    for (const [z, c] of Object.entries(zones)) {
      const reach = z.startsWith('tyre') ? ZONE_REACH.tyre : ZONE_REACH[z];
      const d = c.distanceTo(v3(p));
      if (d < reach && d < bd) { bd = d; best = ZONES.indexOf(z); }
    }
    return best;
  };

  // the records (the paths: one row per moving or growing cube that rolls or flies)
  const all = cubes.length + grow.length;
  const data = new Float32Array(all * STRIDE);
  const travellers = [...cubes.filter((c) => c.path), ...grow];
  const paths = new Float32Array(travellers.length * PATH_STRIDE);
  const put = (i, rec) => { for (const [k, v] of Object.entries(rec)) data[i * STRIDE + F[k]] = v; };
  let row = 0;
  const putPath = (path) => {
    if (!path) return { path: -1, steps: 0 };
    path.steps.forEach((w, j) => { if (j < MAX_STEPS) paths.set([...w.p, ...w.n], row * PATH_STRIDE + j * 6); });
    return { path: row++, steps: path.fly ? -1 : path.steps.length };
  };
  cubes.forEach((c, i) => put(i, {
    px: c.p[0], py: c.p[1], pz: c.p[2], nx: c.n[0], ny: c.n[1], nz: c.n[2], tx: c.t[0], ty: c.t[1], tz: c.t[2], size: SIZE * (c.k ?? 1),
    role: c.role, start: c.start, turn: c.turn, axis: c.axis, zone: zoneOf(c.l.p), landing: c.landing, seed: c.seed,
    ...putPath(c.path), fx: c.fdir[0], fy: c.fdir[1], fz: c.fdir[2],
    lx: c.l.p[0], ly: c.l.p[1], lz: c.l.p[2], lnx: c.l.n[0], lny: c.l.n[1], lnz: c.l.n[2], src: c.src, travel: c.travel,
  }));
  grow.forEach((g, k) => {
    const t = coupe.fieldTangent(g.n);
    put(cubes.length + k, {
      px: g.p[0], py: g.p[1], pz: g.p[2], nx: g.n[0], ny: g.n[1], nz: g.n[2], tx: t[0], ty: t[1], tz: t[2], size: SIZE,
      role: ROLE.grow, start: g.travel, turn: 0, axis: Math.floor(rand() * 4), zone: zoneOf(g.p), landing: g.landing, seed: rand(),
      ...putPath(g.path), fx: 0, fy: 0, fz: 0,
      lx: g.p[0], ly: g.p[1], lz: g.p[2], lnx: g.n[0], lny: g.n[1], lnz: g.n[2], src: g.src, travel: g.travel,
    });
  });

  // the reveal grid over both cars (+ a margin): each voxel, the landing time of the nearest landed cube (stay, move,
  // grow, where it lands)
  const box = new THREE.Box3().setFromObject(paint).union(xbb).expandByScalar(0.15);
  const ext = box.getSize(new THREE.Vector3()).toArray();
  const longAxis = ext[0] >= ext[2] ? 0 : 2;
  const dims = [0, 0, 0];
  dims[longAxis] = GRID[0]; dims[1] = GRID[1]; dims[2 - longAxis] = GRID[2];
  const seeds = [
    ...cubes.filter((c) => c.role !== ROLE.fold).map((c) => ({ p: c.l.p, t: c.landing })),
    ...grow.map((g) => ({ p: g.p, t: g.landing })),
  ];
  const grid = fillGrid(dims, box.min.toArray(), box.max.toArray(), seeds, REACH);

  if (process.argv.includes('--why')) {
    // how far the coupé's skin is from the paired car's, in cm (10th, 25th, 50th, 75th, 90th percentile), by region
    const pct = (a) => { const s = a.slice().sort((x, y) => x - y); return [0.1, 0.25, 0.5, 0.75, 0.9].map((k) => Math.round(s[Math.floor(k * (s.length - 1))] * 100)); };
    const by = {};
    for (const c of cubes) {
      const h = hOf(c.p), a = (nose - alongOf(c.p)) / length;
      const key = c.n[1] > 0.6 ? (a < 0.35 ? 'bonnet' : a < 0.55 ? 'screen' : 'roof/boot') : Math.abs(c.n[1]) < 0.4 && a < 0.12 ? 'front' : h < 0.45 ? 'side low' : 'side high';
      (by[key] ??= []).push(c.d);
    }
    for (const [k, a] of Object.entries(by)) console.log(`   ${k.padEnd(10)} n ${String(a.length).padStart(4)}  d cm ${JSON.stringify(pct(a))}`);
  }
  const counts = { stay: 0, move: 0, grow: grow.length, fold: 0 };
  cubes.forEach((c) => { counts[ROLE_NAME[c.role]]++; });
  counts.moveFly = cubes.filter((c) => c.path?.fly).length;
  counts.growFly = grow.filter((g) => g.path.fly).length;
  counts.unreached = unreached;
  // the longest roll or flight, and how many children the busiest parent has (the front: at most 3)
  const kids = new Map();
  grow.forEach((g) => kids.set(g.src, (kids.get(g.src) ?? 0) + 1));
  counts.maxChildren = Math.max(0, ...kids.values());
  const reach = (from, to) => Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const srcPos = (i) => (i < cubes.length ? cubes[i].l.p : grow[i - cubes.length].p);
  counts.longestCm = Math.round(100 * Math.max(0, ...cubes.filter((c) => c.path).map((c) => reach(c.p, c.l.p)), ...grow.map((g) => reach(srcPos(g.src), g.p))));
  const end = Math.max(...cubes.map((c) => (c.role === ROLE.fold ? c.landing + 0.2 : c.landing)), ...grow.map((g) => g.landing));
  const header = {
    version: 2, intro: 'coupe-hero', paired, cubeSize: SIZE, count: all, paths: travellers.length, counts,
    lastLanding: Math.round(end * 1000) / 1000,
    wave: { nose, length, minY: Fr.min.y, height: Fr.height, fwd: [Fr.fwd.x, Fr.fwd.z] },
    orbit: { deg: ORBIT_DEG, sign },
    match, grid: { dims, min: box.min.toArray(), max: box.max.toArray(), reach: REACH },
    zones: ZONES, nearSide: coupe.nearSide, wholeCar: coupe.wholeCar,
  };
  const bin = encodePlan(header, data, paths, grid);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `plan-coupe-${paired}${TAG ? `-${TAG}` : ''}.bin`);
  fs.writeFileSync(file, bin);
  void moved; void reached;
  console.log(`coupe -> ${paired.padEnd(9)} ${all} cubes: stay ${counts.stay}, move ${counts.move} (fly ${counts.moveFly}), ` +
    `grow ${counts.grow} (fly ${counts.growFly}), fold ${counts.fold}; unreached ${counts.unreached}; max children ${counts.maxChildren}; ` +
    `longest ${counts.longestCm} cm; last landing ${header.lastLanding} s; ${(bin.length / 1024).toFixed(0)} KB; ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  return header;
}

// ------------------------------------------------------------------ the coupé (once for every pair)
const t0 = performance.now();
const { root: paint } = await loadGlb('public/models/paint/coupe-hero.glb');
const Fr = heroFrame(paint);
let lampY = 0, nl = 0;
paint.traverse((o) => { if (/^lamp_face_[LR]$/.test(o.name)) { lampY += new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).y; nl++; } });
lampY = nl ? lampY / nl : Fr.min.y + 0.55 * Fr.height;
const fl = paint.getObjectByName('tyre_fl');
const sign = orbitSignOf(Fr, fl ? fl.getWorldPosition(new THREE.Vector3()).toArray() : Fr.centre.toArray());
const cams = Array.from({ length: CAMS }, (_, k) => orbitCamera(Fr, lampY, sign, k / (CAMS - 1)));
const coupeTris = triangles(paint);
const bufs = cams.map((cam) => depthBuffer(coupeTris, cam));
const rand = rng(0xc0be);
const dense = sample(coupeTris, 12000, rand);
const mid = Fr.centre.toArray();
const coupeSamples = dense.points.map((q) => ({ p: q.p, n: q.n }));
const hash = new SpatialHash(0.06);
coupeSamples.forEach((q, i) => hash.add(i, ...q.p));
// the near side: seen from the orbit, not the underside
const visible = [];
let wholeCandidates = 0;
for (const q of coupeSamples) {
  const out = outward(q.n, q.p, mid);
  if (out[1] < UNDER) continue;
  wholeCandidates++;
  const n = seen(cams, bufs, q);
  if (n && n[1] >= UNDER) visible.push({ p: q.p, n });
}
const order = visible.map((_, i) => i).sort(() => rand() - 0.5);
const kept = poisson(visible.map((v) => v.p), order, spacingFor(SIZE));
const cubeSamples = kept.map((i) => visible[i]);
// the whole car's count for the report: the same rules with cameras all round it (12 round at lamp height, 4 above)
const round = [];
for (let k = 0; k < 12; k++) round.push(orbitCameraAt(Fr, lampY, k * 30, 0));
for (let k = 0; k < 4; k++) round.push(orbitCameraAt(Fr, lampY, k * 90 + 45, 2.2));
const roundBufs = round.map((cam) => depthBuffer(coupeTris, cam));
const allSeen = [];
for (const q of coupeSamples) {
  const n = seen(round, roundBufs, q);
  if (n && n[1] >= UNDER) allSeen.push(q.p);
}
const wholeCar = poisson(allSeen, allSeen.map((_, i) => i).sort(() => rand() - 0.5), spacingFor(SIZE)).length;

// ---- the wave over the surface (Krish's polish): from the two headlights, the distance over the coupé's visible skin
// (a graph of points 1.5 cm apart, joined within 4 cm; Dijkstra from the lamps), so the front shows a band travelling
// out from the lamps, then back along the sides and the roof to the tail
const lampCentres = [];
paint.traverse((o) => { if (/^lamp_face_[LR]$/.test(o.name)) lampCentres.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).toArray()); });
const nodes = poisson(allSeen, allSeen.map((_, i) => i).sort(() => rand() - 0.5), 0.015).map((i) => allSeen[i]);
const LINK = 0.04;
const nodeHash = new SpatialHash(LINK);
nodes.forEach((p, i) => nodeHash.add(i, ...p));
const dist = new Float64Array(nodes.length).fill(Infinity);
const pred = new Int32Array(nodes.length).fill(-1);
{
  const heap = new Heap();
  for (const L of lampCentres) {
    const j = nodeHash.nearest(...L, 0.5);
    if (j < 0) continue;
    const d = Math.hypot(nodes[j][0] - L[0], nodes[j][1] - L[1], nodes[j][2] - L[2]);
    if (d < dist[j]) { dist[j] = d; heap.push({ d, i: j }); }
  }
  const c = LINK;
  while (heap.size) {
    const { d, i } = heap.pop();
    if (d > dist[i]) continue;
    const [x, y, z] = nodes[i];
    const cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c);
    for (let a = -1; a <= 1; a++) for (let b2 = -1; b2 <= 1; b2++) for (let e = -1; e <= 1; e++) {
      const cell = nodeHash.map.get(`${cx + a},${cy + b2},${cz + e}`);
      if (!cell) continue;
      for (const j of cell) {
        const q = nodes[j];
        const w = Math.hypot(q[0] - x, q[1] - y, q[2] - z);
        if (w > LINK || d + w >= dist[j]) continue;
        dist[j] = d + w; pred[j] = i;
        heap.push({ d: dist[j], i: j });
      }
    }
  }
}
const nearestLamp = (p) => Math.min(...lampCentres.map((L) => Math.hypot(p[0] - L[0], p[1] - L[1], p[2] - L[2])));
/** The distance over the surface from the nearer headlight (a part the graph doesn't reach: 1.3x the straight line). */
function waveDistance(p) {
  const j = nodeHash.nearest(...p, 0.12);
  if (j < 0 || !Number.isFinite(dist[j])) return 1.3 * nearestLamp(p);
  return dist[j] + Math.hypot(p[0] - nodes[j][0], p[1] - nodes[j][1], p[2] - nodes[j][2]);
}
/** Which way the wave runs at p (the graph's step into its node; near a lamp, away from it). */
function waveDirection(p) {
  const j = nodeHash.nearest(...p, 0.12);
  if (j >= 0 && pred[j] >= 0) return v3(nodes[j]).sub(v3(nodes[pred[j]])).normalize().toArray();
  const L = lampCentres.reduce((a, b) => (Math.hypot(...p.map((v, k) => v - a[k])) < Math.hypot(...p.map((v, k) => v - b[k])) ? a : b), lampCentres[0] ?? Fr.centre.toArray());
  return v3(p).sub(v3(L)).normalize().toArray();
}
const reached = nodes.filter((_, i) => Number.isFinite(dist[i])).length;

// ---- ordered cubes (Krish's polish): every cube's tangent from one smooth direction field over the surface: the car's
// length direction projected onto it, turning to vertical across the front and the rear faces (where the length
// direction is the normal), so neighbours line up and the turning band reads as a grid
const UP = new THREE.Vector3(0, 1, 0);
function fieldTangent(n) {
  const N = v3(n);
  const along = N.dot(Fr.fwd);
  const w = smooth(0.55, 0.85, Math.abs(along));
  const V = Fr.fwd.clone().multiplyScalar(1 - w).addScaledVector(UP, -Math.sign(along) * w);
  let t = V.addScaledVector(N, -V.dot(N));
  if (t.lengthSq() < 1e-6) t = UP.clone().addScaledVector(N, -N.y);
  return t.normalize().toArray();
}

// ---- the silhouette (Krish's polish): a cube near the car's outline (the bottom of the bumper, the mirror's edge) shrinks
// until all four corners of its face (at its rest size) still lie on the paint, so none sticks out past the outline
function fitScale(c, t) {
  const N = v3(c.n), T = v3(t), B = new THREE.Vector3().crossVectors(N, T);
  const tol = 0.25 * SIZE;
  for (const k of [1, 0.85, 0.7, 0.55, 0.42]) {
    const h = 0.5 * REST_SCALE * SIZE * k;
    let ok = true;
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const q = v3(c.p).addScaledVector(T, a * h).addScaledVector(B, b * h);
      if (!hash.near(q.x, q.y, q.z, tol)) { ok = false; break; }
    }
    if (ok) return k;
  }
  return 0.42;
}
const dMax = Math.max(...cubeSamples.map((c) => waveDistance(c.p)));
for (const c of cubeSamples) {
  c.t = fieldTangent(c.n);
  c.k = fitScale(c, c.t);
  c.wave = waveDistance(c.p);
  c.waveDir = waveDirection(c.p);
}
const shrunk = cubeSamples.filter((c) => c.k < 1).length;
console.log(`wave: ${nodes.length} surface points (${reached} reached from the lamps), farthest cube ${dMax.toFixed(2)} m over the surface; ` +
  `${shrunk} cubes shrunk at the outline`);
console.log(`coupe-hero: ${(coupeTris.length / 9) | 0} triangles, ${coupeSamples.length} samples (${dense.area.toFixed(1)} m²); ` +
  `near side ${cubeSamples.length} cubes vs ${wholeCar} for the whole car at ${(SIZE * 100).toFixed(1)} cm; orbit ${ORBIT_DEG}° (sign ${sign}); ` +
  `${((performance.now() - t0) / 1000).toFixed(1)} s`);
const coupe = { root: paint, Fr, lampY, sign, cams, coupeTris, coupeSamples, cubeSamples, hash, mid, nearSide: cubeSamples.length, wholeCar,
  dMax, fieldTangent };
for (const p of PAIRED) await planPair(p, coupe);
void FIELDS;

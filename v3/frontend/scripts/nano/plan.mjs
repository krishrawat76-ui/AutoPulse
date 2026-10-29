// Spec 5F add-on 2, the nano flip: build the plan for each pair (the intro's coupé -> each paired car) into
// public/intro/nano/plan-coupe-<paired>.bin. The page only loads and plays it.
//   node scripts/nano/plan.mjs [--size 0.055] [sedan coupe ...]
// Both models are loaded as the page sees them (scripts/nano/loadGlb.mjs: the same parse, dequantize and front-wheel
// straightening); the coupé's frame and the camera come from src/intro/ignition/frame.js, the x-ray car's placement from
// footprint.js, the rules and the file format from nano/planCore.js.
//   1. Cubes on the coupé's skin where the camera sees it at some point of the orbit (a software depth buffer per camera:
//      seats behind the glass get none), not facing away (n · to-camera < -0.2 everywhere), not the underside.
//   2. Each cube's signed distance to the paired car's skin: stay (within a cube) or fold.
//   3. Where the paired car's visible skin is outside the coupé by more than a cube: grow cubes, each rolling from the
//      nearest stay cube (more than 8 steps: it flies).
//   4. Times: the wave nose -> tail; grow cubes when their parent lands. 5. Zones. 6. The reveal grid.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { loadGlb } from './loadGlb.mjs';
import { ORBIT_DEG, FOV, LAMP_LINE, cameraPose, heroFrame, orbitPose, orbitSignOf } from '../../src/intro/ignition/frame.js';
import { matchFootprint } from '../../src/intro/ignition/footprint.js';
import {
  CUBE, F, FIELDS, FLY, GROW_STAGGER, MAX_STEPS, spacingFor, PATH_STRIDE, ROLE, ROLE_NAME, STRIDE, ZONES, ZONE_REACH, SpatialHash,
  encodePlan, fillGrid, growLanding, growsAt, poisson, rng, roleOf, rollPath, turnTime, waveTime,
} from '../../src/intro/ignition/nano/planCore.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIZE = Number(arg('--size', CUBE));
const TYPES = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--size');
const PAIRED = TYPES.length ? TYPES : ['sedan', 'coupe', 'hatchback', 'suv', 'pickup'];
const OUT = 'public/intro/nano';
const W = 1440, H = 900, ZW = 720, ZH = 450;   // the frame the camera path is planned for; the depth buffers' size
const CAMS = 9;                                // camera samples along the orbit
const FACING = -0.2;                           // n · to-camera below this at every camera: facing away
const UNDER = -0.6;                            // n.y below this: the underside
const GRID = [96, 32, 48];                     // voxels along (long axis, up, across)
const REACH = 6;                               // voxels a landing time spreads (6 x ~5 cm)
const LAND_CAP = 2.1;                          // every cube has landed by then (the lock-on waits at most until 2.2 s)

const v3 = (a) => new THREE.Vector3(...a);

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
  const coupeHash = coupe.hash;
  const coupeMid = coupe.mid;
  const nearestOn = (hash, list, p) => { const i = hash.nearest(p[0], p[1], p[2], 0.6); return i >= 0 ? list[i] : null; };
  const signed = (p, q) => (p[0] - q.p[0]) * q.n[0] + (p[1] - q.p[1]) * q.n[1] + (p[2] - q.p[2]) * q.n[2];

  // 1-2. the coupé's cubes and their roles
  const nose = Fr.centre.dot(Fr.fwd) + Fr.half, length = Fr.length;
  const alongOf = (p) => p[0] * Fr.fwd.x + p[2] * Fr.fwd.z;
  const hOf = (p) => (p[1] - Fr.min.y) / Fr.height;
  const fwd = Fr.fwd.toArray();
  const cubes = [];
  for (const c of cubeSamples) {
    const q = nearestOn(xHash, xs, c.p);
    const d = q ? signed(c.p, q) : Infinity;
    const role = paired === 'coupe' ? ROLE.stay : roleOf(d, SIZE);
    const noise = rand();
    const start = waveTime(alongOf(c.p), nose, length, hOf(c.p), noise);
    const turn = rand() < 0.5 ? 0 : 1;
    // folding: the edge it tips over faces the paired car's nearest point, in the surface's plane
    let fdir = [0, 0, 0];
    if (role === ROLE.fold && q) {
      const v = v3(q.p).sub(v3(c.p)), N = v3(c.n);
      v.addScaledVector(N, -v.dot(N));
      fdir = (v.lengthSq() > 1e-8 ? v.normalize() : v3(tangentOf(c.n, fwd))).toArray();
    }
    cubes.push({ p: c.p, n: c.n, t: tangentOf(c.n, fwd), role, start, turn, axis: Math.floor(rand() * 4), landing: start + turnTime(turn),
      seed: rand(), fdir, d });
  }

  // 3. grow: wherever the paired car's visible skin is left uncovered: outside the coupé by more than a cube (the spec's
  //    case: the taller roof, the longer boot, the mirrors), and also inside it where the coupé's cubes fold away (its
  //    flanks stand ~10 cm outside the sedan's), or the folded area would leave a hole in the new skin (check 1)
  const grow = [];
  let outside = 0;
  if (paired !== 'coupe') {
    const xbufs = cams.map((cam) => depthBuffer(xTris, cam));
    const stays = new SpatialHash(0.1);
    cubes.forEach((c, i) => { if (c.role === ROLE.stay) stays.add(i, ...c.p); });
    const cand = [];
    for (const q of xs) {
      if (q.n[1] < UNDER) continue;
      const n = seen(cams, xbufs, q);
      if (!n) continue;
      const cq = nearestOn(coupeHash, coupeSamples, q.p);
      const dOut = cq ? signed(q.p, { p: cq.p, n: outward(cq.n, cq.p, coupeMid) }) : Infinity;
      const out = growsAt(dOut, SIZE);
      if (out || !stays.near(...q.p, SIZE)) { cand.push({ p: q.p, n }); if (out) outside++; }
    }
    const taken = new SpatialHash(spacingFor(SIZE));
    cubes.forEach((c, i) => { if (c.role === ROLE.stay) taken.add(i, ...c.p); });
    const order = cand.map((_, i) => i).sort(() => rand() - 0.5);
    for (const i of poisson(cand.map((c) => c.p), order, spacingFor(SIZE))) {
      const g = cand[i];
      if (taken.near(...g.p, spacingFor(SIZE))) continue;
      const parent = stays.nearest(...g.p);
      if (parent < 0) continue;
      const project = (p) => { const q = nearestOn(xHash, xs, p) ?? { p, n: g.n }; return { p: q.p, n: q.n }; };
      const path = rollPath(cubes[parent].p, g.p, { p: g.p, n: g.n }, SIZE, project);
      grow.push({ ...g, parent, path });
    }
    // 4. a grow cube starts when its parent lands; those leaving the same parent the same way (45° sectors in the
    //    parent's surface plane) roll in a staggered line, the nearer first. One that would land after LAND_CAP flies
    //    instead, leaving early enough to land by then (spec §8: lock-on waits for the last landing, capped at 2.2 s)
    const line = new Map();
    for (const g of grow) {
      const P = cubes[g.parent];
      const d = v3(g.p).sub(v3(P.p)), N = v3(P.n), T = v3(P.t), B = new THREE.Vector3().crossVectors(N, T);
      const sector = Math.round(Math.atan2(d.dot(B), d.dot(T)) / (Math.PI / 4)) & 7;
      const key = `${g.parent}:${sector}`;
      (line.get(key) ?? line.set(key, []).get(key)).push(g);
    }
    let capped = 0;
    for (const list of line.values()) {
      list.sort((a, b) => a.path.steps.length - b.path.steps.length);
      list.forEach((g, k) => {
        g.start = cubes[g.parent].landing + GROW_STAGGER * k;
        g.landing = growLanding(g.start, g.path.steps.length, g.path.fly);
        if (g.landing > LAND_CAP) {
          capped++;
          g.path = { fly: true, steps: [g.path.steps[g.path.steps.length - 1]] };
          g.start = Math.max(cubes[g.parent].landing, Math.min(g.start, LAND_CAP - FLY));
          g.landing = growLanding(g.start, 1, true);
        }
      });
    }
    if (capped) console.log(`   ${capped} grow cubes fly to land by ${LAND_CAP} s`);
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

  // the records
  const all = cubes.length + grow.length;
  const data = new Float32Array(all * STRIDE);
  const paths = new Float32Array(grow.length * PATH_STRIDE);
  const put = (i, rec) => { for (const [k, v] of Object.entries(rec)) data[i * STRIDE + F[k]] = v; };
  cubes.forEach((c, i) => put(i, {
    px: c.p[0], py: c.p[1], pz: c.p[2], nx: c.n[0], ny: c.n[1], nz: c.n[2], tx: c.t[0], ty: c.t[1], tz: c.t[2], size: SIZE,
    role: c.role, start: c.start, turn: c.turn, axis: c.axis, zone: zoneOf(c.p), landing: c.landing, seed: c.seed, path: -1,
    steps: 0, fx: c.fdir[0], fy: c.fdir[1], fz: c.fdir[2],
  }));
  grow.forEach((g, k) => {
    const t = tangentOf(g.n, fwd);
    put(cubes.length + k, {
      px: g.p[0], py: g.p[1], pz: g.p[2], nx: g.n[0], ny: g.n[1], nz: g.n[2], tx: t[0], ty: t[1], tz: t[2], size: SIZE,
      role: ROLE.grow, start: g.start, turn: 0, axis: Math.floor(rand() * 4), zone: zoneOf(g.p), landing: g.landing, seed: rand(),
      path: k, steps: g.path.fly ? -1 : g.path.steps.length, fx: g.parent, fy: 0, fz: 0,
    });
    g.path.steps.forEach((w, j) => { if (j < MAX_STEPS) paths.set([...w.p, ...w.n], k * PATH_STRIDE + j * 6); });
  });

  // 6. the reveal grid over both cars (+ a margin): each voxel, the landing time of the nearest stay or grow cube
  const box = new THREE.Box3().setFromObject(paint).union(xbb).expandByScalar(0.15);
  const ext = box.getSize(new THREE.Vector3()).toArray();
  const longAxis = ext[0] >= ext[2] ? 0 : 2;
  const dims = [0, 0, 0];
  dims[longAxis] = GRID[0]; dims[1] = GRID[1]; dims[2 - longAxis] = GRID[2];
  const seeds = [
    ...cubes.filter((c) => c.role === ROLE.stay).map((c) => ({ p: c.p, t: c.landing })),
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
  const counts = { stay: 0, grow: grow.length, fold: 0, fly: grow.filter((g) => g.path.fly).length };
  cubes.forEach((c) => { counts[ROLE_NAME[c.role]]++; });
  const end = Math.max(...cubes.map((c) => (c.role === ROLE.fold ? c.landing + 0.2 : c.landing)), ...grow.map((g) => g.landing));
  counts.growOutsideSamples = outside;
  const header = {
    version: 1, intro: 'coupe-hero', paired, cubeSize: SIZE, count: all, paths: grow.length, counts,
    lastLanding: Math.round(end * 1000) / 1000,
    wave: { nose, length, minY: Fr.min.y, height: Fr.height, fwd: [Fr.fwd.x, Fr.fwd.z] },
    orbit: { deg: ORBIT_DEG, sign },
    match, grid: { dims, min: box.min.toArray(), max: box.max.toArray(), reach: REACH },
    zones: ZONES, nearSide: coupe.nearSide, wholeCar: coupe.wholeCar,
  };
  const bin = encodePlan(header, data, paths, grid);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `plan-coupe-${paired}.bin`);
  fs.writeFileSync(file, bin);
  console.log(`coupe -> ${paired.padEnd(9)} ${all} cubes (stay ${counts.stay}, grow ${counts.grow} of which fly ${counts.fly}, fold ${counts.fold}); ` +
    `last landing ${header.lastLanding} s; ${(bin.length / 1024).toFixed(0)} KB; ${((performance.now() - t0) / 1000).toFixed(1)} s`);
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
console.log(`coupe-hero: ${(coupeTris.length / 9) | 0} triangles, ${coupeSamples.length} samples (${dense.area.toFixed(1)} m²); ` +
  `near side ${cubeSamples.length} cubes vs ${wholeCar} for the whole car at ${(SIZE * 100).toFixed(1)} cm; orbit ${ORBIT_DEG}° (sign ${sign}); ` +
  `${((performance.now() - t0) / 1000).toFixed(1)} s`);
const coupe = { root: paint, Fr, lampY, sign, cams, coupeTris, coupeSamples, cubeSamples, hash, mid, nearSide: cubeSamples.length, wholeCar };
for (const p of PAIRED) await planPair(p, coupe);
void FIELDS;

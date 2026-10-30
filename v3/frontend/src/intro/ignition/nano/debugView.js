// Dev ?nanodebug=1 (spec 5F add-on 2 §11): the plan drawn over the parked coupé, frozen: every cube at its rest pose
// tinted by role (stay grey, move blue, grow green at its landing pose, fold magenta) and the travellers' paths (a move
// from where it sits, a grow cube from where its parent lands, through the waypoints to the target; flights in yellow).
// ?nanodebug=2 also hides the paint, so the coverage and the grown parts show.
import * as THREE from 'three';
import { F, PATH_STRIDE, ROLE, STRIDE, decodePlan } from './planCore.js';

/** Dev ?nanoPlan=75: a look-dev variant of the plan (scripts/nano/plan.mjs --tag 75: the 7.5 cm cubes). */
const TAG = import.meta.env?.DEV && typeof location !== 'undefined' ? new URLSearchParams(location.search).get('nanoPlan') : null;
export const planUrl = (paired) => `/intro/nano/plan-coupe-${paired}${TAG ? `-${TAG}` : ''}.bin`;

const TINT = { [ROLE.stay]: '#9a9a9a', [ROLE.grow]: '#3ddc84', [ROLE.fold]: '#ff3dd6', [ROLE.move]: '#5aa0ff' };

/** -> { group, header, dispose } */
export async function nanoDebug(paired) {
  const res = await fetch(planUrl(paired));
  if (!res.ok) throw new Error(`${planUrl(paired)}: HTTP ${res.status}`);
  const { header, cubes, paths } = decodePlan(await res.arrayBuffer());
  const group = new THREE.Group();
  group.name = 'ignition-nano-debug';
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const mesh = new THREE.InstancedMesh(geo, mat, header.count);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  const n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3();
  const at = (i, k) => cubes[i * STRIDE + F[k]];
  for (let i = 0; i < header.count; i++) {
    const s = at(i, 'size');
    n.set(at(i, 'nx'), at(i, 'ny'), at(i, 'nz'));
    t.set(at(i, 'tx'), at(i, 'ty'), at(i, 'tz'));
    b.crossVectors(n, t);
    // flush: the top face on the surface (3 mm proud here, so it shows over the paint), the rest sunk; drawn at 0.9
    p.set(at(i, 'px'), at(i, 'py'), at(i, 'pz')).addScaledVector(n, -(s / 2 - 0.003));
    m.makeBasis(t, b, n).scale(new THREE.Vector3(s * 0.9, s * 0.9, s * 0.9)).setPosition(p);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.set(TINT[at(i, 'role')]));
  }
  mesh.renderOrder = 40;
  group.add(mesh);
  // the travellers' paths: a move from where it sits on the coupé, a grow cube from where its parent lands
  const roll = [], move = [], fly = [];
  for (let i = 0; i < header.count; i++) {
    const role = at(i, 'role');
    if (role !== ROLE.grow && role !== ROLE.move) continue;
    const k = at(i, 'path'), steps = at(i, 'steps');
    if (k < 0) continue;
    const src = at(i, 'src');
    let prev = role === ROLE.move
      ? [at(i, 'px'), at(i, 'py'), at(i, 'pz')]
      : [cubes[src * STRIDE + F.lx], cubes[src * STRIDE + F.ly], cubes[src * STRIDE + F.lz]];
    if (steps < 0) { fly.push(...prev, at(i, 'lx'), at(i, 'ly'), at(i, 'lz')); continue; }
    const out = role === ROLE.move ? move : roll;
    for (let j = 0; j < steps; j++) {
      const o = k * PATH_STRIDE + j * 6;
      const w = [paths[o], paths[o + 1], paths[o + 2]];
      out.push(...prev, ...w);
      prev = w;
    }
  }
  const lines = [];
  for (const [pts, c] of [[roll, '#3ddc84'], [move, '#5aa0ff'], [fly, '#ffe24a']]) {
    if (!pts.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.7, depthTest: false }));
    l.renderOrder = 41;
    group.add(l);
    lines.push(l);
  }
  function dispose() {
    geo.dispose(); mat.dispose(); mesh.dispose();
    lines.forEach((l) => { l.geometry.dispose(); l.material.dispose(); });
    group.removeFromParent();
  }
  return { group, header, dispose };
}

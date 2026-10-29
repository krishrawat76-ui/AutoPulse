// Dev ?nanodebug=1 (spec 5F add-on 2 §11): the plan drawn over the parked coupé, frozen: every cube at its rest pose
// tinted by role (stay grey, grow green at its landing pose, fold magenta) and the grow cubes' roll paths (parent ->
// waypoints -> target; a flight in yellow). ?nanodebug=2 also hides the paint, so the coverage and the grown parts show.
import * as THREE from 'three';
import { F, PATH_STRIDE, ROLE, STRIDE, decodePlan } from './planCore.js';

export const planUrl = (paired) => `/intro/nano/plan-coupe-${paired}.bin`;

const TINT = { [ROLE.stay]: '#9a9a9a', [ROLE.grow]: '#3ddc84', [ROLE.fold]: '#ff3dd6' };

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
  // the roll paths
  const roll = [], fly = [];
  for (let i = 0; i < header.count; i++) {
    if (at(i, 'role') !== ROLE.grow) continue;
    const parent = at(i, 'fx'), steps = at(i, 'steps'), k = at(i, 'path');
    let prev = [cubes[parent * STRIDE + F.px], cubes[parent * STRIDE + F.py], cubes[parent * STRIDE + F.pz]];
    if (steps < 0) { fly.push(...prev, at(i, 'px'), at(i, 'py'), at(i, 'pz')); continue; }
    for (let j = 0; j < steps; j++) {
      const o = k * PATH_STRIDE + j * 6;
      const w = [paths[o], paths[o + 1], paths[o + 2]];
      roll.push(...prev, ...w);
      prev = w;
    }
  }
  const lines = [];
  for (const [pts, c] of [[roll, '#3ddc84'], [fly, '#ffe24a']]) {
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

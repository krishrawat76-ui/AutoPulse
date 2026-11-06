// straighten.js applied to a three.js scene (no DOM: the browser and the node plan script share it). Spec 5F add-on 1.
import * as THREE from 'three';
import { FRONT_HUB, TYRE_MAT, centreOf, centred, fitStride, onHub, straightenAngle } from './straighten.js';

const matName = (o) => (Array.isArray(o.material) ? o.material[0] : o.material)?.name ?? '';

/**
 * A wheel group's tyre: its centre (the group's frame), its points relative to that centre (every fitStride-th vertex),
 * its radius, and the parts on its hub: the tyre, rim and brakes, as meshes or line sets (the x-ray models draw rims and
 * spokes as lines), not the arch liner or stray parts filed under the group.
 */
export function hubParts(g) {
  const parts = g.children.filter((o) => (o.isMesh || o.isLine) && o.geometry?.attributes?.position);
  const tyres = parts.filter((o) => o.isMesh && TYRE_MAT.test(matName(o)));
  if (!tyres.length) return null;
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const raw = [];
  for (const o of tyres) {
    const pos = o.geometry.attributes.position;
    m.multiplyMatrices(inv, o.matrixWorld);
    const every = fitStride(pos.count);
    for (let i = 0; i < pos.count; i += every) { v.fromBufferAttribute(pos, i).applyMatrix4(m); raw.push(v.x, v.y, v.z); }
  }
  const centre = centreOf(raw);
  const pts = centred(raw, centre);
  let r = 0;
  for (let i = 0; i < pts.length; i += 3) r = Math.max(r, Math.hypot(pts[i], pts[i + 1], pts[i + 2]));
  const c = new THREE.Vector3(...centre);
  const on = parts.filter((o) => {
    if (tyres.includes(o)) return true;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const bs = o.geometry.boundingSphere;
    return onHub(bs.center.clone().applyMatrix4(o.matrix).sub(c).toArray(), bs.radius * o.scale.x, r);
  });
  return { pts, centre, r, onHub: on };
}

/**
 * Straighten every front wheel group under `root`: the angle fitted on the tyre, only the parts on the hub turned, about
 * the vertical axis through the tyre's centre. `side` {x, z}: the car's side axis in the world. Returns the turns, by
 * name (degrees).
 */
export function straightenFront(root, side) {
  const done = {};
  root.updateMatrixWorld(true);
  const Y = new THREE.Vector3(0, 1, 0);
  root.traverse((g) => {
    if (!FRONT_HUB.test(g.name ?? '') || g.isMesh || g.isLine) return;
    const h = hubParts(g);
    if (!h) return;
    // the side axis in the group's own frame (the groups carry no rotation, but be safe)
    const q = g.getWorldQuaternion(new THREE.Quaternion()).invert();
    const s = new THREE.Vector3(side.x, 0, side.z).applyQuaternion(q);
    const a = straightenAngle(h.pts, { x: s.x, z: s.z });
    const turn = new THREE.Quaternion().setFromAxisAngle(Y, a);
    const c = new THREE.Vector3(...h.centre);
    for (const o of h.onHub) {
      o.position.sub(c).applyAxisAngle(Y, a).add(c);
      o.quaternion.premultiply(turn);
    }
    done[g.name] = Math.round((a * 180) / Math.PI * 10) / 10;
  });
  root.updateMatrixWorld(true);
  return done;
}

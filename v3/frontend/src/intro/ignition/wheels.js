// The painted models' front wheels are modelled steered (the sedan's by about 25 deg, baked into the meshes, no node
// rotation), which reads as tyres tilted to one side in a head-on shot. Straighten them for the intro: turn each front
// wheel group about its own vertical axis to the angle where the wheel is thinnest across the car. And turn all four
// wheels with the distance the car rolls on its approach (wheelSpinner).
import * as THREE from 'three';

const FRONT_WHEEL = /^(tyre|tire|wheel)s?[_-]?f[_-]?(l|r)$/i;

/**
 * The turn about +Y (radians, three.js rotation.y convention) that makes a wheel thinnest along `side`
 * ({x, z}, unit). `points` is a flat [x, y, z, ...] array in the wheel's own frame (pure, tested in node).
 */
export function straightenAngle(points, side, range = Math.PI / 4, step = Math.PI / 720) {
  let best = 0, bestW = Infinity;
  for (let a = -range; a <= range + 1e-9; a += step) {
    const c = Math.cos(a), s = Math.sin(a);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i], z = points[i + 2];
      const d = (c * x + s * z) * side.x + (-s * x + c * z) * side.z;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    if (hi - lo < bestW - 1e-9) { bestW = hi - lo; best = a; }
  }
  return best;
}

const TYRE_MAT = /tire|tyre/i;
const ANY_WHEEL = /^(tyre|tire|wheel)s?[_-]?[fr][_-]?(l|r)$/i;
const matName = (o) => (Array.isArray(o.material) ? o.material[0] : o.material)?.name ?? '';

/** A wheel group's tyre parts and the parts on its hub (tyre, rim, brakes: not the arch liner or stray parts). */
function hubParts(g, maxPoints = 3000) {
  const parts = g.children.filter((o) => o.isMesh && o.geometry?.attributes?.position);
  const tyres = parts.filter((o) => TYRE_MAT.test(matName(o)));
  if (!tyres.length) return null;
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const pts = [];
  for (const o of tyres) {
    const pos = o.geometry.attributes.position;
    m.multiplyMatrices(inv, o.matrixWorld);
    const every = Math.max(1, Math.floor(pos.count / maxPoints));
    for (let i = 0; i < pos.count; i += every) { v.fromBufferAttribute(pos, i).applyMatrix4(m); pts.push(v.x, v.y, v.z); }
  }
  let r = 0;
  for (let i = 0; i < pts.length; i += 3) r = Math.max(r, Math.hypot(pts[i], pts[i + 1], pts[i + 2]));
  const onHub = parts.filter((o) => {
    if (tyres.includes(o)) return true;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const bs = o.geometry.boundingSphere;
    return bs.center.clone().applyMatrix4(o.matrix).length() <= 0.5 * r && bs.radius * o.scale.x <= 1.05 * r;
  });
  return { pts, r, onHub };
}

/**
 * Spin all four wheels as the car rolls (spec 5A approach): `spin(distance)` turns each hub's on-axle parts about
 * the axle (up x fwd, so the top of the tyre moves forward) by distance / radius. Call after straightenFrontWheels.
 */
export function wheelSpinner(root, fwd) {
  root.updateMatrixWorld(true);
  const axle = new THREE.Vector3(0, 1, 0).cross(fwd).normalize();
  const wheels = [];
  root.traverse((g) => {
    if (!ANY_WHEEL.test(g.name ?? '') || g.isMesh) return;
    const h = hubParts(g);
    if (!h) return;
    // the axle in the hub's own frame (the hubs carry no rotation, but be safe)
    const local = axle.clone().applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    wheels.push({ r: h.r, local, at: g.getWorldPosition(new THREE.Vector3()), parts: h.onHub.map((o) => ({ o, p: o.position.clone(), q: o.quaternion.clone() })) });
  });
  const q = new THREE.Quaternion();
  function spin(distance) {
    for (const w of wheels) {
      q.setFromAxisAngle(w.local, distance / Math.max(w.r, 0.05));
      for (const s of w.parts) {
        s.o.position.copy(s.p).applyQuaternion(q);
        s.o.quaternion.copy(s.q).premultiply(q);
      }
    }
  }
  // the two front wheels' hub centres (in the root's parent frame at load: the car parked where its roll-in stops)
  const front = wheels.slice().sort((a, b) => b.at.dot(fwd) - a.at.dot(fwd)).slice(0, 2).map((w) => w.at.clone());
  return { count: wheels.length, spin, front };
}

/**
 * Straighten every front wheel group under `root`. The angle is fitted on the tyre itself (its material); only the
 * parts on the hub turn (the converter also filed the arch liner and stray interior parts under these groups).
 * Returns the turns applied, by name (degrees), for the dev log.
 */
export function straightenFrontWheels(root, side, maxPoints = 3000) {
  const done = {};
  root.updateMatrixWorld(true);
  const Y = new THREE.Vector3(0, 1, 0);
  root.traverse((g) => {
    if (!FRONT_WHEEL.test(g.name ?? '') || g.isMesh) return;
    // the tyre, rim and brakes sit on the hub; the arch liner (centred above and ahead of it, as tall as the wheel)
    // and the stray interior parts don't turn
    const h = hubParts(g, maxPoints);
    if (!h) return;
    const a = straightenAngle(h.pts, side);
    const q = new THREE.Quaternion().setFromAxisAngle(Y, a);
    for (const o of h.onHub) {
      o.position.applyAxisAngle(Y, a);
      o.quaternion.premultiply(q);
    }
    done[g.name] = Math.round((a * 180) / Math.PI * 10) / 10;
  });
  root.updateMatrixWorld(true);
  return done;
}

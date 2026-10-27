// The painted models' front wheels are modelled steered (the sedan's by about 25 deg, baked into the meshes, no node
// rotation), which reads as tyres tilted to one side in a head-on shot. Straighten them for the intro: turn each front
// wheel group about its own vertical axis to the angle where the wheel is thinnest across the car.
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
const matName = (o) => (Array.isArray(o.material) ? o.material[0] : o.material)?.name ?? '';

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
    const parts = g.children.filter((o) => o.isMesh && o.geometry?.attributes?.position);
    const tyres = parts.filter((o) => TYRE_MAT.test(matName(o)));
    if (!tyres.length) return;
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
    const a = straightenAngle(pts, side);
    const q = new THREE.Quaternion().setFromAxisAngle(Y, a);
    for (const o of parts) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const bs = o.geometry.boundingSphere;
      const c = bs.center.clone().applyMatrix4(o.matrix);
      const size = bs.radius * o.scale.x;
      // the tyre, rim and brakes sit on the hub; the arch liner (centred above and ahead of it, as tall as the
      // wheel) and the stray interior parts don't turn
      if (!tyres.includes(o) && (c.length() > 0.5 * r || size > 1.05 * r)) continue;
      o.position.applyAxisAngle(Y, a);
      o.quaternion.premultiply(q);
    }
    done[g.name] = Math.round((a * 180) / Math.PI * 10) / 10;
  });
  root.updateMatrixWorld(true);
  return done;
}

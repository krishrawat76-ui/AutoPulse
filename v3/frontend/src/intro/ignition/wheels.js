// The painted models' front wheels are modelled steered (the sedan's by about 25 deg, baked into the meshes, no node
// rotation), which reads as tyres tilted to one side in a head-on shot. Straighten them for the intro: turn each front
// wheel group about its own vertical axis to the angle where the wheel is thinnest across the car (the shared
// straightening, stage/straighten.js: the dashboard's x-ray car and the nano plan use the same). And turn all four
// wheels with the distance the car rolls on its approach (wheelSpinner).
import * as THREE from 'three';
import { ANY_HUB } from '../../stage/straighten.js';
import { hubParts, straightenFront } from '../../stage/straightenScene.js';

export { straightenAngle } from '../../stage/straighten.js';

/**
 * Spin all four wheels as the car rolls (spec 5A approach): `spin(distance)` turns each hub's on-axle parts about
 * the axle (up x fwd, so the top of the tyre moves forward) by distance / radius. Call after straightenFrontWheels.
 */
export function wheelSpinner(root, fwd) {
  root.updateMatrixWorld(true);
  const axle = new THREE.Vector3(0, 1, 0).cross(fwd).normalize();
  const wheels = [];
  root.traverse((g) => {
    if (!ANY_HUB.test(g.name ?? '') || g.isMesh) return;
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
export function straightenFrontWheels(root, side) {
  return straightenFront(root, { x: side.x, z: side.z });
}

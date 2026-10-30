// The painted coupé's frame (its box, forward and side axes) and where the intro's camera stands. Shared by the page
// (scene.js) and the nano-flip plan script (scripts/nano/plan.mjs), so both see the same car from the same place.
// three.js only (no DOM).
import * as THREE from 'three';
import { distanceForWidth } from './framing.js';

export const FOV = 30;
/** The car's width as a share of the viewport where the roll-in stops (5D §6). */
export const NEAR_WIDTH = 0.41;
/** Where the lamp line sits on screen (fraction of the height from the top), and the camera above it (m). */
export const LAMP_LINE = 0.57, CAMERA_ABOVE_LAMPS = 0.25;
/** Spec 5F add-on 2: the camera orbits from front-on this far toward the car's left (the front-left tyre's side). */
export const ORBIT_DEG = 40;

/** The car's frame from a box and its forward / side axes (as geometryOf in carModel.js). */
export function frameOf(box, fwdXZ, sideXZ) {
  const fwd = new THREE.Vector3(fwdXZ[0], 0, fwdXZ[1]);
  const side = new THREE.Vector3(sideXZ[0], 0, sideXZ[1]);
  const min = box.min.clone(), max = box.max.clone();
  const size = max.clone().sub(min);
  const centre = min.clone().add(max).multiplyScalar(0.5);
  const width = Math.abs(side.x) * size.x + Math.abs(side.z) * size.z;
  const length = Math.abs(fwd.x) * size.x + Math.abs(fwd.z) * size.z;
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(fwd.clone().negate(), up).normalize();
  return { fwd, side, right, min, max, size, centre, width, length, height: size.y, half: length / 2 };
}

/** The painted model's own frame: its box, the long axis forward, toward its front lamps. */
export function heroFrame(paint) {
  paint.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(paint);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const along = s.x >= s.z ? 'x' : 'z';
  let lampAt = 0, n = 0;
  paint.traverse((o) => { if (/^light_front_/.test(o.name ?? '')) { lampAt += o.getWorldPosition(new THREE.Vector3())[along]; n++; } });
  const sign = n ? Math.sign(lampAt / n - c[along]) || 1 : 1;
  return frameOf(box, along === 'x' ? [sign, 0] : [0, sign], along === 'x' ? [0, 1] : [1, 0]);
}

/**
 * The intro's camera (5D §6): at lamp height + 0.25 m, front-on, `dNear` from the car's widest part, aimed at the grille;
 * the car stands `back` m behind where its roll-in stops; turned `orbitDeg` about the car (positive: toward its left).
 * `orbitSign` (orbitSignOf) turns "toward the left" into the turn about +Y. -> { pos, target } (Vector3)
 */
export function cameraPose(F, lampY, W, H, { back = 0, orbitDeg = 0, orbitSign = 1 } = {}, out = { pos: new THREE.Vector3(), target: new THREE.Vector3() }) {
  const dNear = distanceForWidth(F.width, NEAR_WIDTH, W, H, FOV);
  const widest = F.centre.clone().addScaledVector(F.fwd, F.half * 0.45);
  out.pos.copy(widest).addScaledVector(F.fwd, dNear).setY(lampY + CAMERA_ABOVE_LAMPS);
  out.target.copy(F.centre).addScaledVector(F.fwd, F.half - back).setY(lampY - 0.04);
  if (orbitDeg) {
    const pivot = F.centre.clone().addScaledVector(F.fwd, -back);
    out.pos.sub(pivot).applyAxisAngle(new THREE.Vector3(0, 1, 0), (orbitDeg * orbitSign * Math.PI) / 180).add(pivot);
  }
  return out;
}

/** The orbit's end: the whole car (seen from 40°) at this share of the frame's width, the camera this much higher. */
export const ORBIT_END_SHARE = 0.6, ORBIT_RISE = 0.35;

/**
 * The nano flip's orbit (spec 5F add-on 2 §8), k 0..1 of the way from front-on to three-quarter: from exactly the
 * front-on pose (k = 0, the car where its roll-in stopped) the aim moves from the grille to the car's middle, the camera
 * swings `ORBIT_DEG` toward the car's left and backs off so the whole car stays in frame (at the end the car, seen from
 * 40°, spans ORBIT_END_SHARE of the width), rising a little. The page eases k in time; the plan script samples it.
 */
export function orbitPose(F, lampY, W, H, k, orbitSign = 1, out = { pos: new THREE.Vector3(), target: new THREE.Vector3() }) {
  cameraPose(F, lampY, W, H, {}, out);
  if (k <= 0) return out;
  const Y = new THREE.Vector3(0, 1, 0);
  const grille = out.target.clone(), middle = F.centre.clone().setY(lampY - 0.04);
  const d0 = Math.hypot(out.pos.x - grille.x, out.pos.z - grille.z);
  const th = (ORBIT_DEG * Math.PI) / 180;
  const across = F.width * Math.cos(th) + F.length * Math.sin(th);
  const d1 = distanceForWidth(across, ORBIT_END_SHARE, W, H, FOV) + F.width * 0.5;
  out.target.copy(grille).lerp(middle, k);
  const dir = F.fwd.clone().applyAxisAngle(Y, orbitSign * th * k);
  out.pos.copy(out.target).addScaledVector(dir, d0 + (d1 - d0) * k).setY(lampY + CAMERA_ABOVE_LAMPS + ORBIT_RISE * k);
  return out;
}

/**
 * Which way about +Y turns the camera toward the car's left: the side of its front-left wheel (`flCentre`, world). The
 * camera starts on the car's forward axis; a positive turn by the result swings it toward that wheel.
 */
export function orbitSignOf(F, flCentre) {
  const toWheel = new THREE.Vector3(flCentre[0], 0, flCentre[2]).sub(new THREE.Vector3(F.centre.x, 0, F.centre.z));
  const turned = F.fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.3);
  return Math.sign(turned.dot(toWheel) - F.fwd.dot(toWheel)) || 1;
}

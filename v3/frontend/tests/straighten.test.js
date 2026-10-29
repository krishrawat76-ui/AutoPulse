// Spec 5F add-on 1, Part 1: the x-ray models' front wheels are straightened by one shared function, used by buildCar
// (the dashboard and the intro) and by the nano plan script, so all of them see the same wheels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { dequantize } from '../src/lib/dequantize.js';
import { sideOfBox, straightenAngle, turnY } from '../src/stage/straighten.js';
import { hubParts, straightenFront } from '../src/stage/straightenScene.js';
import { loadGlb, pointsUnder } from '../scripts/nano/loadGlb.mjs';

const SEDAN = new URL('../public/models/sedan.glb', import.meta.url);

/** sedan.glb the way the page loads it (loadScene: GLTFLoader + meshopt, then dequantize), then straightened. */
async function runtimeSedan() {
  await MeshoptDecoder.ready;
  const b = readFileSync(SEDAN);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  const root = dequantize(gltf.scene).clone(true);
  const bb = new THREE.Box3().setFromObject(root);
  const turns = straightenFront(root, sideOfBox(bb.min.toArray(), bb.max.toArray()));
  return { root, turns };
}

/** How wide a front tyre is across the car (m), in the world. */
function tyreWidth(root, hub, side) {
  const g = root.getObjectByName(hub);
  const h = hubParts(g);
  const pts = pointsUnder(h.onHub.find((o) => o.isMesh));
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pts.length; i += 3) { const d = pts[i] * side.x + pts[i + 2] * side.z; lo = Math.min(lo, d); hi = Math.max(hi, d); }
  return hi - lo;
}

test('turnY is three.js\'s turn about +Y', () => {
  const a = 0.7;
  const v = new THREE.Vector3(0.3, 0.2, -0.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
  const [x, y, z] = turnY(0.3, 0.2, -0.5, a);
  assert.ok(Math.abs(x - v.x) < 1e-12 && Math.abs(y - v.y) < 1e-12 && Math.abs(z - v.z) < 1e-12);
});

/** The middle of a front tyre's box in the world. */
function tyreCentre(root, hub) {
  const box = new THREE.Box3().setFromObject(root.getObjectByName(`${hub}_tyre`));
  return box.getCenter(new THREE.Vector3());
}

test('the sedan\'s steered front wheels come out straight, in place, the rims (lines) turned with the tyres, the rear untouched', async () => {
  const before = (await loadGlb(SEDAN.pathname.replace(/^\/([A-Za-z]:)/, '$1'), { straighten: false })).root;
  const { root, turns } = await runtimeSedan();
  // turned about the tyre's own centre: the wheel stays in its arch (the hub groups sit at the car's origin)
  for (const hub of ['tyre_fl', 'tyre_fr']) {
    const d = tyreCentre(root, hub).distanceTo(tyreCentre(before, hub));
    assert.ok(d < 0.005, `${hub} moved ${(d * 1000).toFixed(1)} mm`);
  }
  assert.ok(Math.abs(Math.abs(turns.tyre_fl) - 26.5) < 1, JSON.stringify(turns));
  assert.ok(Math.abs(Math.abs(turns.tyre_fr) - 26.5) < 1, JSON.stringify(turns));
  assert.equal(turns.tyre_rl, undefined);
  const side = { x: 0, z: 1 };
  // straight: the tyre is now as thin across the car as a rear tyre (which was never steered)
  const front = tyreWidth(root, 'tyre_fl', side), rear = tyreWidth(root, 'tyre_rl', side);
  assert.ok(Math.abs(front - rear) < 0.01, `front ${front.toFixed(3)} m vs rear ${rear.toFixed(3)} m`);
  // the rim's lines were turned with it
  const h = hubParts(root.getObjectByName('tyre_fl'));
  assert.ok(h.onHub.some((o) => o.isLine), 'a line set (rim) is on the hub');
  for (const o of h.onHub) assert.ok(Math.abs(o.quaternion.y) > 0.1, `${o.name} turned`);
  // and fitting it again finds nothing left to turn
  const again = straightenAngle(hubParts(root.getObjectByName('tyre_fl')).pts, side);
  assert.ok(Math.abs(again) < (0.5 * Math.PI) / 180);
});

test('the plan script sees the same straightened wheels as the page (within 3 mm)', async () => {
  const page = await runtimeSedan();
  const plan = await loadGlb(SEDAN.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  assert.deepEqual(plan.straightened, page.turns);
  for (const hub of ['tyre_fl', 'tyre_fr']) {
    const a = pointsUnder(plan.root.getObjectByName(hub), 7), b = pointsUnder(page.root.getObjectByName(hub), 7);
    assert.equal(a.length, b.length);
    let worst = 0;
    for (let i = 0; i < a.length; i += 3) worst = Math.max(worst, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]));
    assert.ok(worst < 0.003, `${hub}: worst ${(worst * 1000).toFixed(2)} mm`);
  }
});

// v4 bug B6: the car's heavy geometry runs off the main thread as plain functions; they must match three.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { featureEdges, silhouetteData } from '../src/stage/carGeometry.js';

const arrays = (g) => ({ pos: Float32Array.from(g.attributes.position.array), index: g.index ? Uint32Array.from(g.index.array) : null });
const segCount = (f32) => f32.length / 6;

for (const [name, geo, angle] of [
  ['box', new THREE.BoxGeometry(1, 2, 3), 30],
  ['sphere', new THREE.SphereGeometry(1, 24, 16), 25],
  ['cylinder (open ends)', new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1, true), 30],
  ['torus knot', new THREE.TorusKnotGeometry(1, 0.3, 64, 8), 30],
]) {
  test(`featureEdges matches three.js EdgesGeometry: ${name}`, () => {
    const ref = new THREE.EdgesGeometry(geo, angle).attributes.position.count / 2;
    const { pos, index } = arrays(geo);
    assert.equal(segCount(featureEdges(pos, index, angle)), ref);
    const flat = geo.toNonIndexed();
    assert.equal(segCount(featureEdges(Float32Array.from(flat.attributes.position.array), null, angle)), ref);
  });
}

test('silhouetteData merges shared vertices and finds every interior edge twice', () => {
  const g = new THREE.BoxGeometry(1, 1, 1);          // 24 vertices (split per face), 8 unique corners
  const d = silhouetteData([arrays(g)]);
  assert.equal(d.P.length / 3, 8);
  assert.equal(d.nf, 12);
  assert.equal(d.ea.length, 18);                      // a closed cube: 12 edges + 6 face diagonals
  assert.ok([...d.f2].every((f) => f >= 0));         // closed: every edge has two faces
  // two parts that touch merge into one mesh
  const a = new THREE.PlaneGeometry(1, 1); const b = new THREE.PlaneGeometry(1, 1).translate(1, 0, 0);
  const two = silhouetteData([arrays(a), arrays(b)]);
  assert.equal(two.P.length / 3, 6);
});

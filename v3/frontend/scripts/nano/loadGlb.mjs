// A GLB as the page sees it, in node (spec 5F add-on 2: the nano plan script samples the same surfaces the page draws).
// gltf-transform reads it (meshopt decoded, textures dropped: node has no image decoder), three.js's GLTFLoader parses
// the result exactly as loadScene does, dequantize() as the page does, then the shared front-wheel straightening
// (stage/straightenScene.js) that buildCar and the intro's coupé use. -> { root, straightened }
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { dequantize } from '../../src/lib/dequantize.js';
import { sideOfBox } from '../../src/stage/straighten.js';
import { straightenFront } from '../../src/stage/straightenScene.js';

let io = null;
async function reader() {
  if (io) return io;
  await MeshoptDecoder.ready;
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  return io;
}

/** Load `file` (a path) and return its scene, front wheels straightened as on the page. */
export async function loadGlb(file, { straighten = true } = {}) {
  const r = await reader();
  const doc = await r.read(file);
  for (const t of doc.getRoot().listTextures()) t.dispose();
  // written back uncompressed (the decoded data), so GLTFLoader needs no meshopt decoder
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_meshopt_compression') e.dispose();
  const glb = await r.writeBinary(doc);
  const buf = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
  const gltf = await new GLTFLoader().parseAsync(buf, '');
  const root = dequantize(gltf.scene);
  root.updateMatrixWorld(true);
  let straightened = {};
  if (straighten) {
    const bb = new THREE.Box3().setFromObject(root);
    straightened = straightenFront(root, sideOfBox(bb.min.toArray(), bb.max.toArray()));
  }
  return { root, straightened };
}

/** World-space points of every mesh under `node` (every `stride`-th vertex). */
export function pointsUnder(node, stride = 1) {
  const out = [];
  const v = new THREE.Vector3();
  node.updateMatrixWorld(true);
  node.traverse((o) => {
    const p = o.isMesh && o.geometry?.attributes?.position;
    if (!p) return;
    for (let i = 0; i < p.count; i += stride) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); out.push(v.x, v.y, v.z); }
  });
  return out;
}

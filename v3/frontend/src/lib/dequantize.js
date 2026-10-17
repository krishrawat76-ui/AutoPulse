// The x-ray GLBs are meshopt-compressed with quantized positions (v4 bug B6): integer, normalized, interleaved
// attributes that the node transforms scale back. The car code reads position arrays directly (edges,
// silhouettes, centres), so it needs plain float positions: this converts them once, in place. Idempotent.
import * as THREE from 'three';

export function dequantize(root) {
  root.traverse((o) => {
    const a = o.geometry?.attributes?.position;
    if (!a || (a.array instanceof Float32Array && !a.normalized && !a.isInterleavedBufferAttribute)) return;
    const f = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) { f[3 * i] = a.getX(i); f[3 * i + 1] = a.getY(i); f[3 * i + 2] = a.getZ(i); }
    o.geometry.setAttribute('position', new THREE.BufferAttribute(f, 3));
  });
  return root;
}

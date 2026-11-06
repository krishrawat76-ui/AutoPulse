// dev: each x-ray model's LightFront meshes (name, parent, centre, size) and its box, in its own coordinates
import * as THREE from 'three';
import { loadGlb } from './loadGlb.mjs';
for (const car of process.argv.slice(2)) {
  const { root } = await loadGlb(`public/models/${car}.glb`);
  root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(root);
  console.log(car, 'box', bb.min.toArray().map((v) => v.toFixed(2)).join(','), '->', bb.max.toArray().map((v) => v.toFixed(2)).join(','));
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = (Array.isArray(o.material) ? o.material[0] : o.material)?.name ?? '';
    if (!/Light/.test(m)) return;
    const b = new THREE.Box3().setFromObject(o);
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    console.log(' ', m.padEnd(10), (o.name || '-').padEnd(28), (o.parent?.name || '-').padEnd(24), 'c', c.toArray().map((v) => v.toFixed(2)).join(','), 's', s.toArray().map((v) => v.toFixed(2)).join(','));
  });
}

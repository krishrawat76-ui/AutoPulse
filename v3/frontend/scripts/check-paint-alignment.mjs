// The painted car must sit exactly on its x-ray car (spec 02 §5): the launch intro's scan turns one into the
// other in place. For each type, compare public/models/paint/<type>.glb with public/models/<type>.glb:
//   - the body's world bounding box, every axis within 1 cm;
//   - the front lamps' centres, within 2 cm (when both models have them).
// node scripts/check-paint-alignment.mjs [type ...]       Exit code = number of failures.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';

const TYPES = process.argv.slice(2).length ? process.argv.slice(2) : ['hatchback', 'sedan', 'suv', 'pickup', 'coupe'];
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const under = (node, re) => { for (let n = node; n; n = n.getParentNode?.()) if (re.test(n.getName())) return true; return false; };
/** Union of the world bounds of the mesh nodes that pass `keep`. */
function boundsOf(doc, keep) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const n of doc.getRoot().listNodes()) {
    if (!n.getMesh() || !keep(n)) continue;
    const b = getBounds(n);
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b.min[i]); hi[i] = Math.max(hi[i], b.max[i]); }
  }
  return Number.isFinite(lo[0]) ? { min: lo, max: hi } : null;
}
const centre = (b) => b.min.map((v, i) => (v + b.max[i]) / 2);
const cm = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))) * 100;

let failures = 0;
for (const t of TYPES) {
  const xray = await io.read(`public/models/${t}.glb`);
  const paint = await io.read(`public/models/paint/${t}.glb`);
  // the body shell on both sides: under "body" in the x-ray, tagged body_* by convert_models.py --paint
  const xb = boundsOf(xray, (n) => under(n, /^body$/));
  const pb = boundsOf(paint, (n) => /^body_/.test(n.getName()));
  const dBody = Math.max(cm(xb.min, pb.min), cm(xb.max, pb.max));
  const lampsX = boundsOf(xray, (n) => n.getMesh().listPrimitives().some((p) => p.getMaterial()?.getName() === 'LightFront'));
  const lampsP = boundsOf(paint, (n) => /^light_front_/.test(n.getName()));
  const dLamp = lampsX && lampsP ? cm(centre(lampsX), centre(lampsP)) : null;
  const ok = dBody <= 1 && (dLamp == null || dLamp <= 2);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${t.padEnd(10)} body bounds within ${dBody.toFixed(2)} cm` +
    (dLamp == null ? ' · front lamps: not in both models' : ` · front lamps within ${dLamp.toFixed(2)} cm`));
  if (!ok) console.log(`      x-ray ${JSON.stringify(xb)}\n      paint ${JSON.stringify(pb)}`);
}
process.exit(failures);

// dev: per-role stats of a built plan (start, landing, slide distance, landings whose normal turns against the cube's)
import fs from 'node:fs';
import { F, ROLE_NAME, STRIDE, decodePlan } from '../../src/intro/ignition/nano/planCore.js';
for (const car of process.argv.slice(2)) {
  const buf = fs.readFileSync(`public/intro/nano/plan-coupe-${car}.bin`);
  const { header, cubes } = decodePlan(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const by = {};
  for (let i = 0; i < header.count; i++) {
    const g = (k) => cubes[i * STRIDE + F[k]];
    const r = ROLE_NAME[g('role')];
    const o = (by[r] ??= { n: 0, startMax: 0, landMax: 0, slideMax: 0, flipped: 0, sideways: 0 });
    o.n++;
    o.startMax = +Math.max(o.startMax, g('start')).toFixed(3);
    o.landMax = +Math.max(o.landMax, g('landing')).toFixed(3);
    o.slideMax = +Math.max(o.slideMax, Math.hypot(g('lx') - g('px'), g('ly') - g('py'), g('lz') - g('pz'))).toFixed(3);
    const dot = g('nx') * g('lnx') + g('ny') * g('lny') + g('nz') * g('lnz');
    if (dot < 0) o.flipped++; else if (dot < 0.5) o.sideways++;
  }
  console.log(car, JSON.stringify(header.counts), 'lastLanding', header.lastLanding);
  console.table(by);
}

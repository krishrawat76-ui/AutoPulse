// Spec 5F §4: leaving and re-entering the intro 10 times in one page must not grow memory.
//   node e2e/nano-reenter.mjs [--runs 10] [--car coupe] [--out ../docs/5f/nano-flip/step5]      (dev server)
// The short version (?ignShort=1: the same allocations: cubes, snapshots, composer, grids) played, then replayed in the
// same page with window.__ignReplay (dev); after each run (1 s after 'done', a forced GC) the renderer's geometries,
// textures and programs and the JS heap. Chrome runs with --expose-gc.
import fs from 'node:fs';
import path from 'node:path';
import { launchChromium } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const RUNS = Number(arg('--runs', 10)), CAR = arg('--car', 'coupe');
const OUT = path.resolve(arg('--out', '../docs/5f/nano-flip/step5'));
fs.mkdirSync(OUT, { recursive: true });
const b = await launchChromium({ args: ['--js-flags=--expose-gc'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.routeWebSocket(/\/api\/ws\/live/, (ws) => { const s = ws.connectToServer(); s.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${CAR}"`) : m)); ws.onMessage((m) => s.send(m)); });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5173/dashboard?intro=ignition&ignEyes=1&ignShort=1&ignRung=critical', { waitUntil: 'domcontentloaded' });
const measure = () => page.evaluate(async () => {
  window.gc?.();
  await new Promise((r) => setTimeout(r, 300));
  window.gc?.();
  const r = window.__stage.renderer;
  // (dev) the intros before this one still alive, by part (scene.js __ignRefs)
  const refs = window.__ignRefs ?? [];
  const alive = {};
  refs.slice(0, -1).forEach((x) => Object.entries(x).forEach(([k, w]) => { if (w?.deref()) alive[k] = (alive[k] ?? 0) + 1; }));
  return { ...r.info.memory, programs: r.info.programs?.length ?? null, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), oldAlive: JSON.stringify(alive) };
});
const rows = [];
for (let i = 0; i <= RUNS; i++) {
  if (i > 0) await page.waitForFunction(() => window.__ignReplay?.(), null, { timeout: 30000, polling: 200 });
  await page.waitForFunction(() => window.__stage?.intro && !window.__stage.intro.finished, null, { timeout: 30000 });
  await page.waitForFunction(() => window.__stage.intro.finished, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  rows.push({ run: i, ...(await measure()) });
}
console.table(rows);
const first = rows[1], last = rows[rows.length - 1];
const summary = { runs: RUNS, afterFirstReplay: first, afterLast: last, growth: { geometries: last.geometries - first.geometries, textures: last.textures - first.textures,
  programs: last.programs - first.programs, heapMB: +(last.heapMB - first.heapMB).toFixed(1) }, errors: errors.length };
console.log(JSON.stringify(summary));
fs.writeFileSync(path.join(OUT, 'reenter.json'), JSON.stringify({ summary, rows, errors }, null, 1));
await b.close();

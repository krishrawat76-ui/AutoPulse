// Spec 5F add-on 2: what draws the dark patches over the x-ray at the end of the flip on a non-coupé car.
//   node e2e/nano-diag.mjs [--car sedan ...] [--t 5.0] [--out ../docs/5f/nano-flip/diag]
// The flip's last frame (t real seconds after the roll-in stopped, at the base pace), then the same frame with
//   cubes off               -> a patch that goes is a cube (a)
//   cubes off + force       -> a patch that goes now is x-ray never revealed (b)
//   paint off               -> a patch that goes is paint left behind
// and ?nanodebug=1 (the plan's cubes at their rest poses, tinted by role), and the dashboard's own render of the car at
// the same camera (c). A sheet per car side by side.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5173');
const OUT = path.resolve(arg('--out', '../docs/5f/nano-flip/diag'));
const CARS = process.argv.includes('--car') ? process.argv.filter((_, i, a) => a[i - 1] === '--car') : ['sedan', 'suv', 'pickup', 'hatchback'];
const T = Number(arg('--t', 5.0));
const W = 1440, H = 900, ROLL_END = 4.7;
// only the canvas, on black (the DOM room, the shell and the dashboard's backdrop off), so the two renders compare
const HIDE = 'html,body{background:#000!important} body *:not(canvas):not(:has(canvas)){opacity:0!important} body *:has(canvas){background:transparent!important}';
fs.mkdirSync(OUT, { recursive: true });

const b = await launchChromium();
const settle = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
async function open(url, car) {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.routeWebSocket(/\/api\/ws\/live/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${car}"`) : m));
    ws.onMessage((m) => server.send(m));
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: HIDE });
  return { ctx, page, errors };
}
const READ = () => {
  const S = window.__stage;
  const cam = S.debug.camera, car = S.debug.car();
  car.built.root.updateMatrixWorld(true);
  cam.updateMatrixWorld();
  const d = cam.getWorldDirection(cam.position.clone());
  return { pos: cam.position.toArray(), dir: d.toArray(), fov: cam.fov, M: Array.from(car.built.root.matrixWorld.elements) };
};
function poseInCar(view) {
  const M = view.M;
  const s = Math.hypot(M[0], M[1], M[2]);
  const inv = (p) => { const q = [p[0] - M[12], p[1] - M[13], p[2] - M[14]]; return [0, 4, 8].map((k) => (M[k] * q[0] + M[k + 1] * q[1] + M[k + 2] * q[2]) / (s * s)); };
  const pos = inv(view.pos);
  const target = inv(view.pos.map((v, i) => v + view.dir[i] * 6));
  const d = pos.map((v, i) => v - target[i]);
  const dist = Math.hypot(...d);
  return { tx: target[0], ty: target[1], tz: target[2], dist, el: Math.asin(d[1] / dist), az: Math.atan2(d[0], d[2]), fov: view.fov, sx: W / 2, sy: 0.57 * H, xray: 0, opacity: 1 };
}

/**
 * The intro's last frame against the dashboard's render: over the pixels either draws (luma > 12), the mean absolute
 * difference (0-255, per channel) and the share differing by more than 32 in luma; and the dark blocks: pixels the
 * dashboard draws (luma > 40) that the intro leaves black (< 8), in 8 x 8 cells mostly black (a patch, not a line gap).
 */
async function diff(a, b) {
  const A = await sharp(a).removeAlpha().raw().toBuffer(), B = await sharp(b).removeAlpha().raw().toBuffer();
  const luma = (X, i) => 0.2126 * X[3 * i] + 0.7152 * X[3 * i + 1] + 0.0722 * X[3 * i + 2];
  let n = 0, sum = 0, big = 0;
  for (let i = 0; i < W * H; i++) {
    const la = luma(A, i), lb = luma(B, i);
    if (la < 12 && lb < 12) continue;
    n++;
    sum += (Math.abs(A[3 * i] - B[3 * i]) + Math.abs(A[3 * i + 1] - B[3 * i + 1]) + Math.abs(A[3 * i + 2] - B[3 * i + 2])) / 3;
    if (Math.abs(la - lb) > 32) big++;
  }
  let blocks = 0;
  for (let y = 0; y + 8 <= H; y += 8) for (let x = 0; x + 8 <= W; x += 8) {
    let lost = 0, drawn = 0;
    for (let dy = 0; dy < 8; dy++) for (let dx = 0; dx < 8; dx++) {
      const i = (y + dy) * W + x + dx;
      if (luma(B, i) > 40) { drawn++; if (luma(A, i) < 8) lost++; }
    }
    if (drawn >= 6 && lost >= 0.8 * drawn) blocks++;
  }
  return { px: n, meanDiff: +(sum / Math.max(1, n)).toFixed(2), over32Pct: +((100 * big) / Math.max(1, n)).toFixed(2), darkBlocks8px: blocks };
}
const report = [];
for (const car of CARS) {
  const shots = {};
  const I = await open('/dashboard?intro=ignition&lookdev=1&state=flip&ignRung=critical', car);
  await I.page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2 && window.__ignSeek && window.__nanoDiag, null, { timeout: 120000 });
  await I.page.evaluate((x) => window.__ignSeek(x), ROLL_END + T);
  await settle(I.page); await I.page.waitForTimeout(300);
  shots.final = await I.page.screenshot();
  const view = await I.page.evaluate(READ);
  const step = async (name, fn) => { await I.page.evaluate(fn); await settle(I.page); await I.page.waitForTimeout(200); shots[name] = await I.page.screenshot(); };
  await step('noCubes', () => window.__nanoDiag.cubes(false));
  await step('noCubesForce', () => window.__nanoDiag.force(true));
  await step('noPaint', () => { window.__nanoDiag.force(false); window.__nanoDiag.cubes(true); window.__nanoDiag.paint(false); });
  await I.ctx.close();
  const G = await open('/dashboard?intro=ignition&lookdev=1&state=flip&ignRung=critical&nanodebug=1', car);
  await G.page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2 && window.__ignSeek, null, { timeout: 120000 });
  await G.page.evaluate((x) => window.__ignSeek(x), ROLL_END + T);
  await settle(G.page); await G.page.waitForTimeout(600);
  shots.nanodebug = await G.page.screenshot();
  await G.ctx.close();
  const D = await open('/dashboard?always', car);
  await D.page.waitForFunction(() => window.__stage?.debug?.car()?.built?.phase2At > 0, null, { timeout: 120000 });
  await D.page.waitForTimeout(1200);
  await D.page.evaluate((p) => { window.__stage.debugPose = p; window.__stage.wake?.(); }, poseInCar(view));
  await settle(D.page); await D.page.waitForTimeout(600);
  shots.dashboard = await D.page.screenshot();
  await D.ctx.close();
  for (const [k, v] of Object.entries(shots)) fs.writeFileSync(path.join(OUT, `${car}-${k}.png`), v);
  const names = Object.keys(shots), tw = 720, th = 450;
  await sharp({ create: { width: 3 * tw, height: 2 * th, channels: 3, background: '#000' } })
    .composite(await Promise.all(names.map(async (k, i) => ({ input: await sharp(shots[k]).resize(tw, th).png().toBuffer(), left: (i % 3) * tw, top: Math.floor(i / 3) * th }))))
    .png().toFile(path.join(OUT, `${car}-sheet.png`));
  const d = await diff(shots.final, shots.dashboard);
  report.push({ car, ...d });
  if (I.errors.length || D.errors.length) console.log('errors', car, I.errors.slice(0, 3), D.errors.slice(0, 3));
  console.log(car, 'done');
}
console.table(report);
fs.writeFileSync(path.join(OUT, 'diff.json'), JSON.stringify(report, null, 1));
await b.close();

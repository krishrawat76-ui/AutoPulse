// Spec 5F add-on 1, Part 1: the x-ray car at the end of the intro's swap next to the dashboard's own x-ray car, from the
// same camera (front, three-quarter, side), and how far apart their front wheels' silhouettes are.
//   node e2e/wheels-compare.mjs [--car sedan|coupe ...] [--out ../docs/5f/wheels]       (dev server + live link running)
// The intro's camera is read in the page (stage.debug), turned into the x-ray car's own frame (the inverse of the
// footprint match: it is a similarity, so the picture is the same) and pinned on the dashboard's car (store.debugPose).
// --car coupe rewrites the live feed's car type in this browser only; the vehicle node is not touched.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5173');
const OUT = path.resolve(arg('--out', '../docs/5f/wheels'));
const CARS = process.argv.includes('--car') ? process.argv.filter((_, i, a) => a[i - 1] === '--car') : ['sedan', 'coupe'];
const VIEWS = [['front', 0], ['three-quarter', 40], ['side', 88]];
const W = 1440, H = 900;
const HIDE = '.ign-ui,.ign-front,.shell,.backdrop,.car-pins,.top-blur,.rail,.statusbar,.banner,.doorway{opacity:0!important}';
fs.mkdirSync(OUT, { recursive: true });

const b = await launchChromium();
const frames = () => (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
async function open(url, car) {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  if (car !== 'sedan') {
    await page.routeWebSocket(/\/api\/ws\/live/, (ws) => {
      const server = ws.connectToServer();
      const re = /"car_type"\s*:\s*"[a-z]+"/g;
      server.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(re, `"car_type":"${car}"`) : m));
      ws.onMessage((m) => server.send(m));
    });
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors };
}

/** In the page: the current camera, the x-ray car's root matrix, and the front wheels' centres on screen. */
const READ = () => {
  const S = window.__stage;
  const cam = S.debug.camera, car = S.debug.car();
  const root = car.built.root;
  root.updateMatrixWorld(true);
  const M = root.matrixWorld.elements;
  const mul = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14], m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]];
  const project = (w) => {
    const v = mul(cam.matrixWorldInverse.elements, w);
    const c = mul(cam.projectionMatrix.elements, v);
    return [(c[0] / c[3] * 0.5 + 0.5) * innerWidth, (-c[1] / c[3] * 0.5 + 0.5) * innerHeight];
  };
  const wheels = {};
  for (const z of ['tyre_fl', 'tyre_fr']) {
    const p = car.geo.zones[z];
    const w = mul(M, p), up = mul(M, [p[0], p[1] + 0.45, p[2]]);
    const a = project(w), u = project(up);
    wheels[z] = { x: a[0], y: a[1], r: Math.hypot(u[0] - a[0], u[1] - a[1]) };
  }
  cam.updateMatrixWorld();
  const d = cam.getWorldDirection(cam.position.clone());
  return { pos: cam.position.toArray(), dir: d.toArray(), fov: cam.fov, M: Array.from(M), wheels };
};

/** A camera pose in world terms -> the director's terms in the x-ray car's own frame (inverse of its root matrix). */
function poseInCar(view, W, H) {
  const M = view.M;
  // the root matrix is a similarity: R * s, then T
  const s = Math.hypot(M[0], M[1], M[2]);
  const inv = (p) => {
    const q = [p[0] - M[12], p[1] - M[13], p[2] - M[14]];
    // R^T q / s, with R's columns M[0..2]/s, M[4..6]/s, M[8..10]/s
    return [0, 4, 8].map((k) => (M[k] * q[0] + M[k + 1] * q[1] + M[k + 2] * q[2]) / (s * s));
  };
  const pos = inv(view.pos);
  const target = inv(view.pos.map((v, i) => v + view.dir[i] * 6));
  const d = pos.map((v, i) => v - target[i]);
  const dist = Math.hypot(...d);
  return { tx: target[0], ty: target[1], tz: target[2], dist, el: Math.asin(d[1] / dist), az: Math.atan2(d[0], d[2]),
    fov: view.fov, sx: W / 2, sy: 0.57 * H, xray: 0, opacity: 1 };
}

/** The bright line pixels round one wheel, as a mask. */
async function mask(buf, wheel, half) {
  const left = Math.max(0, Math.round(wheel.x - half)), top = Math.max(0, Math.round(wheel.y - half));
  const size = Math.round(2 * half);
  const { data, info } = await sharp(buf).extract({ left, top, width: Math.min(size, W - left), height: Math.min(size, H - top) })
    .greyscale().raw().toBuffer({ resolveWithObject: true });
  // (the intro draws the x-ray without the dashboard's depth fog and through bloom + ACES: brighter, so only the
  // clearly lit line pixels count, and the comparison is about where they are, not how bright)
  return { m: Uint8Array.from(data, (v) => (v > 120 ? 1 : 0)), w: info.width, h: info.height };
}
/** The box round a mask's lit pixels (its outermost lines: the tyre's outline). */
function box(A) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) if (A.m[y * A.w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}
const dilate = (a, w, h, r) => {
  const o = new Uint8Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!a[y * w + x]) continue;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) o[Y * w + X] = 1; }
  }
  return o;
};
/** How many px of A are further than `r` px from any px of B (and vice versa): the silhouettes' disagreement. */
function apart(A, B, r) {
  const dB = dilate(B.m, B.w, B.h, r), dA = dilate(A.m, A.w, A.h, r);
  let a = 0, b = 0, na = 0, nb = 0;
  for (let i = 0; i < A.m.length; i++) { if (A.m[i]) { na++; if (!dB[i]) a++; } if (B.m[i]) { nb++; if (!dA[i]) b++; } }
  return { introOnly: a, dashOnly: b, intro: na, dash: nb };
}

const report = [];
for (const car of CARS) {
  for (const [name, deg] of VIEWS) {
    // the intro, frozen after the swap (ht 2.0 s: the coupé gone, the lamp glows out)
    const I = await open(`/dashboard?intro=ignition&lookdev=1&state=scan&ignRung=none${deg ? `&orbit=${deg}` : ''}`, car);
    await I.page.addStyleTag({ content: HIDE });
    await I.page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2 && window.__stage.debug?.car(), null, { timeout: 90000 });
    await I.page.evaluate(() => window.__ignSeek(4.7 + 2.0));
    await frames()(I.page);
    await I.page.waitForTimeout(400);
    const view = await I.page.evaluate(READ);
    const a = await I.page.screenshot();
    await I.ctx.close();
    // the dashboard's own x-ray car, the same camera in its frame
    const D = await open('/dashboard?always', car);
    await D.page.addStyleTag({ content: HIDE });
    await D.page.waitForFunction(() => window.__stage?.debug?.car()?.built?.root?.visible, null, { timeout: 90000 });
    await D.page.waitForFunction(() => window.__stage.debug.car().built.phase2At > 0, null, { timeout: 90000 });
    await D.page.waitForTimeout(1200);
    await D.page.evaluate((p) => { window.__stage.debugPose = p; window.__stage.wake?.(); }, poseInCar(view, W, H));
    await frames()(D.page);
    await D.page.waitForTimeout(600);
    const dv = await D.page.evaluate(READ);
    const bshot = await D.page.screenshot();
    await D.ctx.close();
    fs.writeFileSync(path.join(OUT, `${car}-${name}-intro.png`), a);
    fs.writeFileSync(path.join(OUT, `${car}-${name}-dashboard.png`), bshot);
    // side by side
    await sharp({ create: { width: W, height: H / 2, channels: 3, background: '#000' } })
      .composite([{ input: await sharp(a).resize(W / 2, H / 2).png().toBuffer(), left: 0, top: 0 },
        { input: await sharp(bshot).resize(W / 2, H / 2).png().toBuffer(), left: W / 2, top: 0 }])
      .png().toFile(path.join(OUT, `${car}-${name}.png`));
    for (const z of ['tyre_fl', 'tyre_fr']) {
      const wi = view.wheels[z], wd = dv.wheels[z];
      const half = Math.max(40, wi.r * 1.6);
      const A = await mask(a, wi, half), B = await mask(bshot, wi, half);
      const r = apart(A, B, 3);
      const ba = box(A), bb = box(B);
      report.push({ car, view: name, wheel: z, centreOffPx: Math.round(Math.hypot(wi.x - wd.x, wi.y - wd.y) * 10) / 10,
        boxOffPx: Math.max(...ba.map((v, i) => Math.abs(v - bb[i]))),
        apartPct: Math.round(((r.introOnly + r.dashOnly) / Math.max(1, r.intro + r.dash)) * 1000) / 10, introPx: r.intro, dashPx: r.dash });
    }
    if (I.errors.length || D.errors.length) console.log('errors', car, name, I.errors, D.errors);
  }
}
console.table(report);
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
await b.close();

// Spec 5F add-on 2: the nano flip's frame strips and the no-holes check (§11, §12.1).
//   node e2e/nano-frames.mjs [--car coupe|sedan] [--plan 75] [--rung none|warning|critical] [--holes]
//                            [--from 0] [--to 2.0] [--step 0.1] [--out ../docs/5f/nano-flip] [--name strip]
// Frames come from the real page frozen with __ignSeek (t = seconds since the roll-in stopped), 1440 x 900.
// --holes: a flat magenta background (?nanoholes=1) and, at each frame, the car's silhouette (the painted coupé and the
// paired x-ray car's body, window.__nanoMask): a hole is a pixel inside the silhouette (eroded 2 px: no edge
// antialiasing) that still shows the background. Reports every frame and the worst; writes the worst frame's holes in red.
// --car rewrites the live feed's car type in this browser only (the vehicle node is untouched).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5173');
const CAR = arg('--car', 'coupe');
const PLAN = arg('--plan', '');
const RUNG = arg('--rung', 'none');
const HOLES = process.argv.includes('--holes');
const FROM = Number(arg('--from', 0)), TO = Number(arg('--to', 2.0)), STEP = Number(arg('--step', 0.1));
const OUT = path.resolve(arg('--out', '../docs/5f/nano-flip'));
/** Where the single frames go (--frames <dir>; default: next to the strip). */
const FRAMES = path.resolve(arg('--frames', OUT));
const NAME = arg('--name', `strip-${CAR}${PLAN ? `-${PLAN}` : ''}-${RUNG}${HOLES ? '-holes' : ''}`);
const W = 1440, H = 900, ROLL_END = 4.7;
fs.mkdirSync(OUT, { recursive: true });

const b = await launchChromium();
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
{
  // the paired car as this browser sees it, whatever the vehicle node is set to (the node itself is untouched)
  await page.routeWebSocket(/\/api\/ws\/live/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${CAR}"`) : m));
    ws.onMessage((m) => server.send(m));
  });
}
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
// --extra '&nanoRate=0.5': more dev parameters (a steady rate: the calmer base version)
const q = `intro=ignition&lookdev=1&state=flip&ignRung=${RUNG}${PLAN ? `&nanoPlan=${PLAN}` : ''}${HOLES ? '&nanoholes=1' : ''}${arg('--extra', '')}`;
await page.goto(`${BASE}/dashboard?${q}`, { waitUntil: 'domcontentloaded' });
await page.addStyleTag({ content: `.ign-ui,.ign-front${HOLES ? ',.ign-room,.ign-mist,body::before' : ''}{opacity:0!important}` });
await page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2 && window.__ignSeek, null, { timeout: 120000 });
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));

const times = [];
for (let t = FROM; t <= TO + 1e-9; t += STEP) times.push(Math.round(t * 1000) / 1000);
const shots = [], report = [];
let worst = null, worstImg = null;
for (const t of times) {
  await page.evaluate((x) => window.__ignSeek(x), ROLL_END + t);
  await settle();
  await page.waitForTimeout(150);
  const shot = await page.screenshot();
  shots.push(shot);
  fs.mkdirSync(FRAMES, { recursive: true });
  fs.writeFileSync(path.join(FRAMES, `${NAME}-${t.toFixed(1).replace('.', '_')}.png`), shot);
  if (!HOLES) continue;
  await page.evaluate(() => window.__nanoMask(true));
  await settle();
  const mask = await page.screenshot();
  await page.evaluate(() => window.__nanoMask(false));
  await settle();
  const A = await sharp(shot).removeAlpha().raw().toBuffer();
  const M = await sharp(mask).removeAlpha().greyscale().raw().toBuffer();
  const bg = [A[0], A[1], A[2]];
  // the silhouette, eroded 2 px
  const inside = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) inside[i] = M[i] > 128 ? 1 : 0;
  const er = new Uint8Array(W * H);
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    let all = 1;
    for (let dy = -2; dy <= 2 && all; dy++) for (let dx = -2; dx <= 2; dx++) if (!inside[(y + dy) * W + x + dx]) { all = 0; break; }
    er[y * W + x] = all;
  }
  let holes = 0, area = 0;
  const red = Buffer.from(A);
  for (let i = 0; i < W * H; i++) {
    if (!er[i]) continue;
    area++;
    const d = Math.abs(A[3 * i] - bg[0]) + Math.abs(A[3 * i + 1] - bg[1]) + Math.abs(A[3 * i + 2] - bg[2]);
    if (d < 18) { holes++; red[3 * i] = 255; red[3 * i + 1] = 0; red[3 * i + 2] = 0; }
  }
  const r = { t, holes, area, pct: Math.round((holes / Math.max(1, area)) * 10000) / 100 };
  report.push(r);
  if (!worst || r.holes > worst.holes) { worst = r; worstImg = red; }
}

// the strip: 7 frames a row
const cols = 7, tw = 360, th = 225;
const rows = Math.ceil(shots.length / cols);
await sharp({ create: { width: cols * tw, height: rows * th, channels: 3, background: '#000' } })
  .composite(await Promise.all(shots.map(async (s, i) => ({ input: await sharp(s).resize(tw, th).png().toBuffer(), left: (i % cols) * tw, top: Math.floor(i / cols) * th }))))
  .png().toFile(path.join(OUT, `${NAME}.png`));
if (HOLES) {
  console.table(report);
  console.log(`worst frame t = ${worst.t} s: ${worst.holes} px of ${worst.area} inside the silhouette (${worst.pct} %)`);
  await sharp(worstImg, { raw: { width: W, height: H, channels: 3 } }).png().toFile(path.join(OUT, `${NAME}-worst.png`));
  fs.writeFileSync(path.join(OUT, `${NAME}.json`), JSON.stringify({ car: CAR, plan: PLAN || '5.5', rung: RUNG, frames: report, worst: { t: worst.t, holes: worst.holes, area: worst.area, pct: worst.pct } }, null, 1));
}
if (errors.length) console.log('errors:', errors.slice(0, 6));
await b.close();

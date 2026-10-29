// Spec 5F add-on 2 step 4: the intro's last frame against the dashboard's own render of the car (Krish's hand-off check).
//   node e2e/nano-handoff.mjs [--car coupe ...] [--rung critical] [--out ../docs/5f/nano-flip/handoff]
// For each car: the intro frozen just before the hand-off (HUD time h = 1.999: the swing done to within a hair), the
// canvas only (the DOM hidden), the faulty parts' pulse pinned; then, both at the camera the stage hands over
// (S.handPose, the car's own frame: the footprint match is a similarity, so the picture is the same):
//   A. the dashboard's own render in a fresh page;
//   B. the same page just after the hand-off (h = 2.02: the dashboard drawing): what the eye sees at the switch.
// Reported per car: the mean absolute difference (0-255, over the pixels either draws) and the share of those differing
// by more than 16 and 32 in luma; a sheet (intro | dashboard | difference x4) per car; the punctured tyre cropped 3x.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5173');
const OUT = path.resolve(arg('--out', '../docs/5f/nano-flip/handoff'));
const CARS = process.argv.includes('--car') ? process.argv.filter((_, i, a) => a[i - 1] === '--car') : ['coupe', 'sedan', 'suv', 'pickup', 'hatchback'];
const RUNG = arg('--rung', 'critical');
const W = 1440, H = 900, ROLL_END = 4.7, BASE_RATE = 0.5;
// the canvas alone, on black
const CANVAS_ONLY = 'html,body{background:#000!important} body *:not(canvas):not(:has(canvas)){opacity:0!important} body *:has(canvas){background:transparent!important}';
fs.mkdirSync(OUT, { recursive: true });

const b = await launchChromium();
const settle = async (p, ms = 250) => { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); await p.waitForTimeout(ms); };
/**
 * A page whose live feed says `car`, and can be frozen (feed.frozen: nothing more reaches the page; feed.sent: the last
 * message it got), so the zone colours can't change between the frames compared (a running engine's status flickers).
 */
async function open(url, car) {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const feed = { frozen: false, sent: null, ws: null };
  await page.routeWebSocket(/\/api\/ws\/live/, (ws) => {
    const s = ws.connectToServer();
    feed.ws = ws;
    s.onMessage((m) => {
      const x = typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${car}"`) : m;
      if (feed.frozen) return;
      feed.sent = x;
      ws.send(x);
    });
    ws.onMessage((m) => s.send(m));
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
  return { ctx, page, errors, feed };
}
/** The difference, and the same over the frames blurred 1.5 px (the look, not where a 1-px line falls). */
async function diff(a, c) {
  const raw = await diffRaw(a, c);
  const blurred = await diffRaw(await sharp(a).blur(1.5).png().toBuffer(), await sharp(c).blur(1.5).png().toBuffer());
  return { stats: { ...raw.stats, blurredMeanDiff: blurred.stats.meanDiff, blurredOver16Pct: blurred.stats.over16Pct }, img: raw.img };
}
async function diffRaw(a, c) {
  const A = await sharp(a).removeAlpha().raw().toBuffer(), B = await sharp(c).removeAlpha().raw().toBuffer();
  const luma = (X, i) => 0.2126 * X[3 * i] + 0.7152 * X[3 * i + 1] + 0.0722 * X[3 * i + 2];
  const D = Buffer.alloc(W * H * 3);
  let n = 0, sum = 0, o16 = 0, o32 = 0;
  for (let i = 0; i < W * H; i++) {
    const la = luma(A, i), lb = luma(B, i);
    const d = (Math.abs(A[3 * i] - B[3 * i]) + Math.abs(A[3 * i + 1] - B[3 * i + 1]) + Math.abs(A[3 * i + 2] - B[3 * i + 2])) / 3;
    D[3 * i] = D[3 * i + 1] = D[3 * i + 2] = Math.min(255, d * 4);
    if (la < 8 && lb < 8) continue;
    n++; sum += d;
    if (Math.abs(la - lb) > 16) o16++;
    if (Math.abs(la - lb) > 32) o32++;
  }
  return { stats: { px: n, meanDiff: +(sum / Math.max(1, n)).toFixed(2), over16Pct: +((100 * o16) / Math.max(1, n)).toFixed(2), over32Pct: +((100 * o32) / Math.max(1, n)).toFixed(2) },
    img: await sharp(D, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer() };
}

const report = [];
for (const car of CARS) {
  const I = await open(`/dashboard?intro=ignition&lookdev=1&state=flip&ignRung=${RUNG}`, car);
  await I.page.addStyleTag({ content: CANVAS_ONLY });
  await I.page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2 && window.__ignSeek && window.__stage.debug?.car(), null, { timeout: 120000 });
  // where this car's lock-on starts (its plan's last landing): read back from one seek
  await I.page.evaluate((x) => window.__ignSeek(x), ROLL_END + 2);
  await settle(I.page);
  const hAt2 = await I.page.evaluate(() => window.__stage.intro.hudH);
  const lockAt = BASE_RATE * 2 - BASE_RATE * hAt2;
  const tOf = (h) => ROLL_END + (lockAt + h * BASE_RATE) / BASE_RATE;
  // the faulty parts' pulse pinned (it runs on the stage's clock) and the live feed frozen, so the frames compare
  I.feed.frozen = true;
  await I.page.evaluate(() => { window.__stage.debugPulse = 0.5; });
  await I.page.evaluate((x) => window.__ignSeek(x), tOf(1.999));
  await settle(I.page, 400);
  const intro = await I.page.screenshot();
  await I.page.evaluate((x) => window.__ignSeek(x), tOf(2.02));
  await settle(I.page, 60);
  // the dashboard's camera held where the stage handed it over (the turntable would otherwise have turned on)
  const hand = await I.page.evaluate(() => window.__stage.intro.handPose);
  await I.page.evaluate((p) => { window.__stage.debugPose = p; window.__stage.wake?.(); }, hand);
  await settle(I.page, 200);
  const after = await I.page.screenshot();
  const handed = await I.page.evaluate(() => window.__stage.intro.finished === false && document.documentElement.classList.contains('ign'));
  await I.ctx.close();
  const D = await open('/dashboard?always', car);
  await D.page.addStyleTag({ content: CANVAS_ONLY });
  await D.page.waitForFunction(() => window.__stage?.debug?.car()?.built?.phase2At > 0, null, { timeout: 120000 });
  // the very record the intro's page last had, then nothing more
  if (I.feed.sent && D.feed.ws) D.feed.ws.send(I.feed.sent);
  D.feed.frozen = true;
  await D.page.waitForTimeout(1200);
  await D.page.evaluate((p) => { window.__stage.debugPose = p; window.__stage.debugPulse = 0.5; window.__stage.wake?.(); }, hand);
  await settle(D.page, 600);
  const dash = await D.page.screenshot();
  await D.ctx.close();
  const A = await diff(intro, dash), B = await diff(intro, after);
  report.push({ car, lockAt: +lockAt.toFixed(3), vsDashboard: A.stats, vsAfterHandoff: B.stats, stillInHud: handed, errors: [...I.errors, ...D.errors].length });
  for (const [k, v] of Object.entries({ intro, dashboard: dash, after, diff: A.img })) fs.writeFileSync(path.join(OUT, `${car}-${k}.png`), v);
  const tw = 720, th = 450;
  await sharp({ create: { width: 3 * tw, height: th, channels: 3, background: '#000' } })
    .composite(await Promise.all([intro, dash, A.img].map(async (x, i) => ({ input: await sharp(x).resize(tw, th).png().toBuffer(), left: i * tw, top: 0 }))))
    .png().toFile(path.join(OUT, `${car}-sheet.png`));
  console.log(car, JSON.stringify(report[report.length - 1]));
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
await b.close();

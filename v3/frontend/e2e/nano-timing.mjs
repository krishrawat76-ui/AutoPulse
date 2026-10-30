// Krish's adaptive timing for the nano flip, measured on a real run (nothing seeked):
//   - when each thing the hand-off waits for is in (ms since the intro started): the x-ray car, the plan, the circuit
//     atlas, the cockpit mounted and measured, the first live data;
//   - the nano clock every 100 ms (the rate r, the wave clock W, holding or not), from the roll-in's stop;
//   - frames at a few moments, and whether "Connecting to the car…" shows.
//   - (step 4) the hand-off: when the stage hands over and the intro is done, where focus lands, what the live region
//     says, when the alarm banner alerts;
//   node e2e/nano-timing.mjs [--car coupe] [--rung none|warning|critical] [--slow 4000] [--secs 9] [--out ../docs/5f/nano-flip] [--name timing]
// --slow: ?nanoSlow (dev): the loading pretends to finish that long after the roll-in stops (the stretch and the hold).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5173');
const CAR = arg('--car', 'coupe');
const SLOW = Number(arg('--slow', 0));
const SECS = Number(arg('--secs', 9));
const RUNG = arg('--rung', 'none');
const OUT = path.resolve(arg('--out', '../docs/5f/nano-flip'));
const NAME = arg('--name', `timing-${CAR}${SLOW ? `-slow${SLOW}` : ''}`);
fs.mkdirSync(OUT, { recursive: true });

// --video <dir>: record the run (Playwright, 1440 x 900); --extra '&nanoRate=0.5': more dev parameters
const VIDEO = arg('--video', null);
const EXTRA = arg('--extra', '');
const b = await launchChromium();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1,
  ...(VIDEO ? { recordVideo: { dir: path.resolve(VIDEO), size: { width: 1440, height: 900 } } } : {}) });
const page = await ctx.newPage();
await page.routeWebSocket(/\/api\/ws\/live/, (ws) => {
  const server = ws.connectToServer();
  server.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${CAR}"`) : m));
  ws.onMessage((m) => server.send(m));
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const t0 = Date.now();
await page.goto(`${BASE}/dashboard?intro=ignition&ignEyes=1&ignRung=${RUNG}${SLOW ? `&nanoSlow=${SLOW}` : ''}${EXTRA}`, { waitUntil: 'domcontentloaded' });
// the HUD starts when the roll-in stops (the eyes open 1.2 s after the car is in, the roll-in takes 4.7 s)
await page.waitForFunction(() => window.__stage?.intro?.hud, null, { timeout: 120000 });
const log = [];
const shots = [];
const want = [0.3, 1.0, 1.8, 3.0, 6.0, 9.5, 13].filter((t) => t < SECS);
const start = Date.now();
while ((Date.now() - start) / 1000 < SECS) {
  const s = await page.evaluate(() => {
    const S = window.__stage.intro;
    const said = [...document.querySelectorAll('.sr-only[role="status"]')].map((e) => e.textContent).join('|');
    return { t: (performance.now() - S.hud.t0) / 1000, ...S.clockState, waiting: !!S.waiting,
      text: document.querySelector('.ign-waiting')?.textContent ?? '', hudH: S.hudH, handed: !!S.handPose, finished: !!S.finished,
      focus: document.activeElement?.matches?.('h1.ck-title') ? 'h1.ck-title' : document.activeElement?.tagName, said,
      alert: !!document.querySelector('.banner[role="alert"]'), ign: document.documentElement.classList.contains('ign'),
      // a cockpit chip showing before its HUD label has landed on it (during the intro)
      chipEarly: document.documentElement.classList.contains('ign') && [...document.querySelectorAll('.car-chip[data-chip]')].some((c) =>
        Number(getComputedStyle(c).opacity) > 0.05 && !(document.documentElement.dataset.ignLanded ?? '').split(' ').includes(c.dataset.chip)) };
  });
  log.push(s);
  if (want.length && s.t >= want[0]) { shots.push({ t: want.shift(), img: await page.screenshot() }); }
  await page.waitForTimeout(100);
}
const ready = await page.evaluate(() => window.__nanoReady?.());
const wall = (Date.now() - t0) / 1000;
const video = page.video();
await ctx.close();
if (VIDEO && video) {
  const src = await video.path();
  const dst = path.join(path.resolve(VIDEO), `${NAME}.webm`);
  fs.renameSync(src, dst);
  console.log('video', dst);
}
await b.close();

const rows = log.filter((_, i) => i % 3 === 0).map((s) => ({ t: s.t.toFixed(2), r: s.r?.toFixed(3), W: s.W?.toFixed(3), holding: s.holding, left: s.left?.toFixed(2), waiting: s.waiting }));
console.log('ready (ms after the intro started):', JSON.stringify(ready));
console.table(rows);
const firstHold = log.find((s) => s.holding), lastHold = [...log].reverse().find((s) => s.holding);
const minR = Math.min(...log.map((s) => s.r ?? 1));
const maxStep = Math.max(...log.slice(1).map((s, i) => Math.abs((s.r ?? 1) - (log[i].r ?? 1))));
const at = (f) => { const s = log.find(f); return s ? Math.round(s.t * 100) / 100 : null; };
const handoff = { handedAt: at((s) => s.handed), doneAt: at((s) => s.finished), focusOnHeadingAt: at((s) => s.focus === 'h1.ck-title'),
  dashboardReadyAt: at((s) => /Dashboard ready/.test(s.said)), alertBannerAt: at((s) => s.alert), alertDuringHud: log.some((s) => s.alert && !s.finished), chipBeforeLanding: log.some((s) => s.chipEarly) };
const summary = { car: CAR, rung: RUNG, slow: SLOW, handoff, ready, minRate: Math.round(minR * 1000) / 1000, maxRateStepPer100ms: Math.round(maxStep * 1000) / 1000,
  hold: firstHold ? { from: Math.round(firstHold.t * 100) / 100, to: Math.round(lastHold.t * 100) / 100 } : null,
  waitingShown: log.some((s) => s.waiting && /Connecting/.test(s.text)), wallSeconds: Math.round(wall) };
console.log(JSON.stringify(summary));
fs.writeFileSync(path.join(OUT, `${NAME}.json`), JSON.stringify({ summary, log }, null, 1));
if (shots.length) {
  const tw = 480, th = 300;
  await sharp({ create: { width: tw * shots.length, height: th, channels: 3, background: '#000' } })
    .composite(await Promise.all(shots.map(async (s, i) => ({ input: await sharp(s.img).resize(tw, th).png().toBuffer(), left: i * tw, top: 0 }))))
    .png().toFile(path.join(OUT, `${NAME}.png`));
  console.log('frames at', shots.map((s) => s.t).join(', '), 's');
  // the frames full size (--frames <dir>)
  const dir = arg('--frames', null);
  if (dir) { fs.mkdirSync(dir, { recursive: true }); shots.forEach((s) => fs.writeFileSync(path.join(dir, `${NAME}-${String(s.t).replace('.', '_')}.png`), s.img)); }
}
if (errors.length) console.log('errors:', errors.slice(0, 5));

// Spec 5D add-on 3 §2: the ignition screen's smoke left running (round 8's smoke filled the screen after a few
// minutes; the look-dev frames froze it at 8 s and never saw it). Against the dev server:
//   node e2e/smoke-longrun.mjs [--base http://localhost:5173] [--minutes 3]
// Two runs, the clock running: the idle screen (?intro=ignition&ignOff=1) and the lamps woken (?intro=ignition&ignEyes=1&ignOff=1,
// the samples from the moment the car has stopped). Frames at 0, 30, 60, 120 and 180 s. Measured: the mean brightness
// (0..255) of (a) the top 60 % of the frame and (b) the box round the lamps and the bonnet. Passes when both stay within
// ± 10 % of t = 0 at every sample and (a) stays below 14. Writes ../docs/5d/smoke-longrun.png and smoke-longrun-eyes.png.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const SCALE = Number(arg('minutes', 3)) / 3;
const AT = [0, 30, 60, 120, 180].map((s) => s * SCALE);
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', '5d');
mkdirSync(OUT, { recursive: true });
let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

const browser = await launchChromium();

/** Mean of (r + g + b) / 3 over a box of a PNG, decoded in a page. */
async function mean(page, png, box) {
  return page.evaluate(async ({ b64, box }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(box.x, box.y, box.w, box.h).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return s / (d.length / 4);
  }, { b64: png.toString('base64'), box });
}

async function run(name, query, file) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/dashboard?${query}`);
  await page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2, null, { timeout: 30000 });
  if (/ignEyes/.test(query)) {
    // the lamps wake 1.2 s after the car is in; the car stops ~4.7 s later: sample from there
    await page.waitForFunction(() => window.__stage.intro.eyesAt != null && (performance.now() - window.__stage.intro.eyesAt) / 1000 > 6.5, null, { timeout: 30000, polling: 250 });
  } else await page.waitForTimeout(1500);
  const s = await page.evaluate(() => window.__stage.intro.screen);
  const [l, r] = s.lamps;
  const box = { x: Math.round(l.x - 70), y: Math.round(l.y - 90), w: Math.round(r.x - l.x + 140), h: 120 };
  const top = { x: 0, y: 0, w: 1440, h: 540 };
  const t0 = Date.now();
  const frames = [];
  for (const at of AT) {
    await page.waitForTimeout(Math.max(0, t0 + at * 1000 - Date.now()));
    const png = await page.screenshot();
    frames.push({ at, png, a: await mean(page, png, top), b: await mean(page, png, box) });
    console.log(`${name} t=${String(Math.round(at)).padStart(3)} s: top 60 % ${frames.at(-1).a.toFixed(2)}, lamps + bonnet ${frames.at(-1).b.toFixed(2)}`);
  }
  const [f0] = frames;
  check(frames.every((f) => Math.abs(f.a - f0.a) <= 0.1 * f0.a), `${name}: the top 60 % stays within ±10 % of t = 0`);
  check(frames.every((f) => Math.abs(f.b - f0.b) <= 0.1 * f0.b), `${name}: the lamps and bonnet stay within ±10 % of t = 0`);
  check(frames.every((f) => f.a < 14), `${name}: the top 60 % stays below 14 / 255 (max ${Math.max(...frames.map((f) => f.a)).toFixed(2)})`);
  check(errors.length === 0, `${name}: no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  // the strip: the five frames side by side, labelled
  const W = 480, H = 300;
  const strip = await browser.newPage({ viewport: { width: W * 5 + 32, height: H + 28 }, deviceScaleFactor: 1 });
  await strip.setContent(`<body style="margin:0;background:#000;display:flex;gap:8px;font:12px monospace;color:#aaa">${frames.map((f) =>
    `<div><img src="data:image/png;base64,${f.png.toString('base64')}" style="width:${W}px;height:${H}px;display:block">
      <div style="padding:6px 4px">t = ${Math.round(f.at)} s · top ${f.a.toFixed(1)} · lamps ${f.b.toFixed(1)}</div></div>`).join('')}</body>`);
  await strip.screenshot({ path: join(OUT, file) });
  await strip.close();
  await page.close();
}

// (ignOff: the engine-off hold even while the vehicle runs; else a running engine wakes the lamps mid-run)
await run('idle', 'intro=ignition&ignOff=1&ignRung=none', 'smoke-longrun.png');
await run('lamps woken', 'intro=ignition&ignEyes=1&ignOff=1&ignRung=none', 'smoke-longrun-eyes.png');
await browser.close();
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);

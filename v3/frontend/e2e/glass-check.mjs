// v4 bug B15: dark boxes behind the glass. Records the dashboard (CDP screencast, every frame the compositor
// sends) while it (a) scrolls Signature lab top -> bottom -> top, (b) switches through all six tabs twice and (c)
// idles 20 s on Signature lab, in both themes, and flags:
//   dip      a solid box of 8 x 8 px blocks (>= 36 connected, >= 48 px each way, >= 60 % fill) that is more
//            than 8 levels darker in one frame than in both the frame before and after, where those two agree
//   hidden   the stage says the car is on screen (shot not away, opacity > 0.5) but the canvas is hidden
// It also prints the number of composited layers (CDP LayerTree) on Signature lab.
//   node e2e/glass-check.mjs [--base http://localhost:5173] [--out <dir>] [--flag noblur] [--inject] [--themes dark,light] [--size 1280x800]
// With --out, each flash is saved with the frames before and after it ({theme}-{scenario}-{frame}-{a|b|c}.jpg).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const OUT = arg('out', null);
const FLAG = arg('flag', null);                     // a kill switch to compare against (spec 5C: noblur, noisland, nonotif)
const THEMES = arg('themes', 'dark,light').split(',');
const [VW, VH] = arg('size', '1440x900').split('x').map(Number);   // --size 1280x800: the smaller laptop window
const INJECT = process.argv.includes('--inject');   // self-test: flash a dark 400 x 300 box once while idling (must be caught)
const RAIL_NAME = ['Cockpit', 'Health check', 'Live drive', 'Signature lab', 'Insights', 'Evidence'];
const BW = Math.round(VW / 8), BH = Math.round(VH / 8);   // the window in 8 x 8 blocks (180 x 112 at 1440 x 900)

let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

async function blocks(b64) {
  return sharp(Buffer.from(b64, 'base64')).resize(BW, BH, { fit: 'fill', kernel: 'cubic' }).greyscale().raw().toBuffer();
}

/**
 * Frames where a solid area dips dark for one frame: blocks more than 8 levels darker than in both neighbouring
 * frames, where those two agree; then only a connected group of >= 36 such blocks, at least 6 blocks (48 px) each
 * way and filling >= 60 % of its bounding box, counts (a box, as in B15: the recorded ones were ~485 x 310 px;
 * live data glyphs such as the 30 px Model agreement barcode redraw mid-switch and are not boxes). Moving edges (a morphing card, the orbiting car) give thin, scattered
 * dips and are not counted.
 */
function dips(frames) {
  const hits = [];
  for (let i = 1; i < frames.length - 1; i++) {
    const [a, b, c] = [frames[i - 1].g, frames[i].g, frames[i + 1].g];
    const m = new Uint8Array(b.length);
    for (let k = 0; k < b.length; k++) if (Math.abs(a[k] - c[k]) <= 4 && b[k] < Math.min(a[k], c[k]) - 8) m[k] = 1;
    let best = null;
    const seen = new Uint8Array(b.length);
    for (let k = 0; k < m.length; k++) {
      if (!m[k] || seen[k]) continue;
      const stack = [k]; seen[k] = 1;
      let n = 0, x0 = BW, x1 = 0, y0 = BH, y1 = 0;
      while (stack.length) {
        const q = stack.pop(); n++;
        const x = q % BW, y = (q / BW) | 0;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= BW || ny >= BH) continue;
          const r = ny * BW + nx;
          if (m[r] && !seen[r]) { seen[r] = 1; stack.push(r); }
        }
      }
      const fill = n / ((x1 - x0 + 1) * (y1 - y0 + 1));
      if (n >= 36 && fill >= 0.6 && x1 - x0 >= 5 && y1 - y0 >= 5 && (!best || n > best.blocks)) best = { blocks: n, fill: +fill.toFixed(2), box: [x0 * 8, y0 * 8, (x1 + 1) * 8, (y1 + 1) * 8] };
    }
    if (best) hits.push({ i, t: frames[i].t, ...best });
  }
  return hits;
}

async function layers(cdp) {
  const got = new Promise((res) => cdp.once('LayerTree.layerTreeDidChange', (e) => res(e.layers?.length ?? 0)));
  await cdp.send('LayerTree.enable');
  const n = await Promise.race([got, new Promise((r) => setTimeout(() => r(null), 3000))]);
  await cdp.send('LayerTree.disable');
  return n;
}

const browser = await chromium.launch({ channel: 'chrome' });
for (const theme of THEMES) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  await ctx.addInitScript((th) => {
    localStorage.setItem('ap-theme', th);
    // the logic check: sample every frame whether the canvas is hidden while the car should show
    window.__hiddenWhileShown = 0;
    const tick = () => {
      const s = window.__stage; const st = window.__stageState;
      const c = s?.renderer?.domElement;
      if (c && st && s.spec?.shot !== 'away' && st.opacity > 0.5 && getComputedStyle(c).visibility === 'hidden') window.__hiddenWhileShown++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, theme);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.goto(`${BASE}/dashboard?page=signatures${FLAG ? `&${FLAG}` : ''}`);
  await page.waitForTimeout(3500);
  const nLayers = await layers(cdp);

  const frames = [];
  let rec = false;
  cdp.on('Page.screencastFrame', async (f) => {
    if (rec) frames.push({ t: f.metadata.timestamp, data: f.data });
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  const scenarios = {
    scroll: async () => {
      const h = await page.evaluate(() => document.querySelector('.main').scrollHeight - innerHeight);
      for (const to of [h, 0]) {
        const from = await page.evaluate(() => document.querySelector('.main').scrollTop);
        for (let k = 1; k <= 30; k++) { await page.evaluate((y) => { document.querySelector('.main').scrollTop = y; }, from + ((to - from) * k) / 30); await page.waitForTimeout(50); }
      }
    },
    tabs: async () => {
      for (let r = 0; r < 2; r++) for (const n of RAIL_NAME) { await page.getByRole('button', { name: n, exact: true }).click(); await page.waitForTimeout(1500); }
      await page.getByRole('button', { name: 'Signature lab', exact: true }).click(); await page.waitForTimeout(2500);
    },
    idle: async () => {
      if (INJECT) {
        await page.waitForTimeout(3000);
        await page.evaluate(() => new Promise((done) => {
          const d = document.createElement('div');
          d.style.cssText = 'position:fixed;left:520px;top:300px;width:400px;height:300px;background:rgba(0,0,0,.5);z-index:99999';
          document.body.appendChild(d);
          requestAnimationFrame(() => requestAnimationFrame(() => { d.remove(); done(); }));
        }));
      }
      await page.waitForTimeout(INJECT ? 17000 : 20000);
    },
  };
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, everyNthFrame: 1, maxWidth: VW, maxHeight: VH });
  for (const [name, run] of Object.entries(scenarios)) {
    frames.length = 0; rec = true;
    await run();
    rec = false;
    const withG = [];
    for (const f of frames) withG.push({ t: f.t, g: await blocks(f.data), data: f.data });
    const hits = dips(withG);
    if (OUT && hits.length) {
      mkdirSync(OUT, { recursive: true });
      for (const h of hits.slice(0, 5)) ['a', 'b', 'c'].forEach((s, d) => writeFileSync(join(OUT, `${theme}-${name}-${h.i}-${s}.jpg`), Buffer.from(withG[h.i + d - 1].data, 'base64')));
    }
    const dur = withG.length ? (withG[withG.length - 1].t - withG[0].t).toFixed(1) : 0;
    check(hits.length === 0, `B15 (${theme}) ${name}: ${withG.length} frames over ${dur} s, ${hits.length} dark flashes${hits.length ? ` (first: frame ${hits[0].i}, ${hits[0].blocks} blocks at ${hits[0].box.join(',')})` : ''}`);
  }
  await cdp.send('Page.stopScreencast');
  const hidden = await page.evaluate(() => window.__hiddenWhileShown);
  check(hidden === 0, `B15 (${theme}): the canvas is never hidden while the car should show (${hidden} frames)`);
  console.log(`      composited layers on Signature lab (${theme}): ${nLayers ?? 'n/a'}`);
  await ctx.close();
}
await browser.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exitCode = failures ? 1 : 0;

// Records the launch intro as it really plays (v4 bug B7), at DPR 2, and checks every frame:
//   node e2e/intro-record.mjs <out dir> [full|short] [dark|light]
// Frames come from Chrome's screencast (CDP, every painted frame the compositor sends, ~30-60 fps), from the
// click-equivalent page load until the cockpit has settled. Each frame is checked for:
//   slab     a straight hard edge, at least 3 px deep on both sides (in a 240 x 150 thumbnail), between near-black
//            and lit pixels over 30 % of the frame: B7's black slab (77 % before the fix; under 15 % after)
//   lingers  0.7 s after D6, more near-black than the settled cockpit has (+10 % of the frame): the intro's black
//            background or floor still drawn over the page (B7's trapezoid)
// and the intro's beats are checked: full plays lamps -> caption (D4) -> scan -> D6 in order; short shows the x-ray
// car under the headlights before D6. Writes every frame, frames.json and a contact sheet (every 4th frame).
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const out = process.argv[2];
const mode = process.argv[3] || 'full';
const theme = process.argv[4] || 'dark';
mkdirSync(out, { recursive: true });

const b = await chromium.launch({ channel: 'chrome' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript((th) => {
  localStorage.setItem('ap-theme', th);
  window.__ev = [];
  const iv = setInterval(() => {
    const s = window.__stage;
    if (s?.intro && !s.intro.__w) { const e = s.intro.emit; s.intro.emit = (n) => { window.__ev.push([n, Date.now()]); e(n); }; s.intro.__w = 1; clearInterval(iv); }
  }, 2);
}, theme);
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async (f) => {
  frames.push({ t: f.metadata.timestamp, data: f.data });
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
await page.goto(`http://localhost:5173/dashboard?intro=${mode}`);
await page.waitForFunction(() => window.__stage?.intro?.finished, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1600);
const ev = await page.evaluate(() => window.__ev);
await cdp.send('Page.stopScreencast');
await b.close();

// ---- per-frame checks, on a 240 x 150 luminance thumbnail
const T0 = frames[0]?.t ?? 0;
const W = 240, H = 150;
const lum = (buf) => sharp(buf).resize(W, H, { fit: 'fill' }).greyscale().raw().toBuffer();
const at = (name) => { const e = ev.find(([n]) => n === name); return e ? e[1] / 1000 : null; };
const tLamps = at('lamps'), tD6 = at('d6');
const msOf = (t) => (t == null ? null : Math.round((t - T0) * 1000));
// a run of 3 px near-black facing 3 px lit across a row (or column) boundary: thin lit lines (the car) don't count
const thick = (v) => (v[0] < 8 && v[1] < 8 && v[2] < 8 && v[3] > 34 && v[4] > 34 && v[5] > 34)
  || (v[0] > 34 && v[1] > 34 && v[2] > 34 && v[3] < 8 && v[4] < 8 && v[5] < 8);
function edgeOf(g) {
  let m = 0;
  const px = (x, y) => g[y * W + x];
  for (let y = 3; y < H - 2; y++) for (let x = 0, r = 0; x < W; x++) {
    r = thick([px(x, y + 2), px(x, y + 1), px(x, y), px(x, y - 1), px(x, y - 2), px(x, y - 3)]) ? r + 1 : 0; m = Math.max(m, r / W);
  }
  for (let x = 3; x < W - 2; x++) for (let y = 0, r = 0; y < H; y++) {
    r = thick([px(x + 2, y), px(x + 1, y), px(x, y), px(x - 1, y), px(x - 2, y), px(x - 3, y)]) ? r + 1 : 0; m = Math.max(m, r / H);
  }
  return m;
}
const darkOf = (g) => g.reduce((n, v) => n + (v < 8), 0) / g.length;
// the car under the headlights: pixels in the middle of the frame that stand out from the top band (the garage's
// background), and, in the dark theme, a dark top band (not a haze over everything, B7's short-intro bug)
const carOf = (g) => {
  let top = 0;
  for (let i = 0; i < 20 * W; i++) top += g[i];
  top /= 20 * W;
  if (theme === 'dark' && top >= 20) return 0;
  let n = 0, c = 0;
  for (let y = 50; y < 115; y++) for (let x = 80; x < 160; x++) { c++; if (Math.abs(g[y * W + x] - top) > 40) n++; }
  return n / c;
};
const thumbs = [];
for (let i = 0; i < frames.length; i++) {
  const buf = Buffer.from(frames[i].data, 'base64');
  writeFileSync(`${out}/${String(i).padStart(4, '0')}.jpg`, buf);
  thumbs.push(await lum(buf));
}
const settledDark = thumbs.length ? darkOf(thumbs[thumbs.length - 1]) : 0;
let flagged = 0;
const rows = [];
let carSeen = 0;
for (let i = 0; i < frames.length; i++) {
  const g = thumbs[i], t = frames[i].t;
  const edge = edgeOf(g), dark = darkOf(g);
  const slab = edge >= 0.3;
  const lingers = tD6 != null && t > tD6 + 0.7 && dark > settledDark + 0.1;
  if (tLamps != null && tD6 != null && t > tLamps + 0.3 && t < tD6 && carOf(g) > 0.02) carSeen++;
  const ms = Math.round((t - T0) * 1000);
  rows.push({ i, ms, edge: +edge.toFixed(2), dark: +dark.toFixed(2), slab, lingers });
  if (slab || lingers) {
    flagged++;
    console.log(`frame ${i} @${ms} ms: ${slab ? `slab (a straight dark/lit edge ${Math.round(edge * 100)} % of the frame) ` : ''}${lingers ? `lingers (near-black ${Math.round(dark * 100)} %, settled ${Math.round(settledDark * 100)} %)` : ''}`);
  }
}
writeFileSync(`${out}/frames.json`, JSON.stringify({ ev: ev.map(([n, t]) => [n, msOf(t / 1000)]), rows }));
const order = ev.map(([n]) => n).filter((n) => ['lamps', 'caption', 'scan', 'd6'].includes(n)).join(' > ');
const beats = mode === 'full' ? order === 'lamps > caption > scan > d6' : carSeen >= 3;
console.log(`events: ${ev.map(([n, t]) => `${n}@${msOf(t / 1000)}`).join(' ')}`);
console.log(mode === 'full' ? `beats: ${order} ${beats ? 'ok' : 'WRONG'}` : `x-ray car under the headlights in ${carSeen} frames before D6 ${beats ? 'ok' : 'MISSING'}`);

// ---- contact sheet: every 4th frame, 6 across, labelled with its time
const pick = frames.map((f, i) => i).filter((i) => i % 4 === 0);
const tw = 360, th = 225, cols = 6;
const tiles = await Promise.all(pick.map(async (i) => {
  const label = Buffer.from(`<svg width="${tw}" height="${th}"><rect x="0" y="0" width="74" height="20" fill="#000a"/><text x="4" y="15" font-size="14" font-family="monospace" fill="#fff">${rows[i].ms}${rows[i].slab || rows[i].lingers ? ' !' : ''}</text></svg>`);
  return sharp(Buffer.from(frames[i].data, 'base64')).resize(tw, th, { fit: 'fill' }).composite([{ input: label }]).jpeg().toBuffer();
}));
const sheetRows = Math.ceil(tiles.length / cols);
await sharp({ create: { width: tw * cols, height: th * Math.max(1, sheetRows), channels: 3, background: '#222' } })
  .composite(tiles.map((input, k) => ({ input, left: (k % cols) * tw, top: Math.floor(k / cols) * th })))
  .jpeg({ quality: 70 }).toFile(`${out}/sheet.jpg`);

const dur = rows.length ? rows[rows.length - 1].ms : 0;
console.log(`${mode}/${theme}: ${frames.length} frames over ${dur} ms (${Math.round(frames.length / (dur / 1000 || 1))} fps), ${flagged} flagged${errs.length ? `; page errors: ${errs.join(' | ')}` : ''}`);
process.exitCode = flagged || errs.length || !beats ? 1 : 0;

// Spec 5M: before/after crops, so a performance change can be checked for the look. Two builds side by side (e.g. the
// step-1 commit served on :4174 from a worktree, and this branch on :4173), the same page, theme, data and camera pose
// (the before build's pose is pinned in both with the stage's debugPose), then one composite JPEG per page and theme:
// the whole frame of each, and a detail crop of each at 1:1.
//   node e2e/perf-crops.mjs --name step2 [--before http://localhost:4174] [--after http://localhost:4173]
//     [--pages overview,signatures] [--themes dark,light] [--detail 560,150,560,380] [--alerts] [--qs nostage] [--scroll 240]
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchChromium } from './browser.mjs';
import { alert, mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BEFORE = arg('before', 'http://localhost:4174');
const AFTER = arg('after', 'http://localhost:4173');
const NAME = arg('name', 'crops');
const PAGES = arg('pages', 'overview,signatures').split(',');
const THEMES = arg('themes', 'dark,light').split(',');
const [dx, dy, dw, dh] = arg('detail', '560,150,560,380').split(',').map(Number);
const QS = arg('qs', '');
const ALERTS = process.argv.includes('--alerts');
const SCROLL = Number(arg('scroll', 0));   // px the page is scrolled (content under the bar's blur)
const OUT = resolve(arg('out', join(import.meta.dirname, '../../docs/5m')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });

async function shot(base, page, theme, pose) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('ap-theme', t); } catch { /* */ } }, theme);
  const p = await ctx.newPage();
  await mockLive(p, { alerts: ALERTS ? [alert('critical', 'Rapid pressure loss - front-left tyre', ['Slow down and stop safely.'])] : [] });
  await p.bringToFront();
  await p.goto(`${base}/dashboard.html?page=${page}&intro=0&debug${QS ? `&${QS}` : ''}`, { waitUntil: 'domcontentloaded' });
  const stage = !QS.includes('nostage');
  if (stage) await p.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {});
  await sleep(2500);
  if (SCROLL) { await p.evaluate((y) => { document.querySelector('.main').scrollTop = y; }, SCROLL); await sleep(900); }
  let used = pose;
  if (stage) {
    used = pose ?? await p.evaluate(() => ({ ...window.__stageState }));
    await p.evaluate((ps) => { window.__stage.debugPose = ps; window.__stage.debugPulse = 0.5; window.__stage.wake(); }, used);
    await sleep(900);
  }
  const png = await p.screenshot();
  await ctx.close();
  return { png, pose: used };
}

for (const page of PAGES) for (const theme of THEMES) {
  const a = await shot(BEFORE, page, theme, null);
  const b = await shot(AFTER, page, theme, a.pose);
  // the composite: a page of its own, screenshotted
  const ctx = await browser.newContext({ viewport: { width: 1460, height: 600 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const src = (x) => `data:image/png;base64,${x.png.toString('base64')}`;
  const crop = (x) => `<div class="crop" style="width:${dw}px;height:${dh}px"><img src="${src(x)}" style="width:1440px;margin:-${dy}px 0 0 -${dx}px"></div>`;
  await p.setContent(`<!doctype html><style>
    body{margin:0;padding:10px;background:#777;font:600 13px system-ui;color:#fff;display:grid;grid-template-columns:1fr 1fr;gap:8px 10px}
    h2{margin:0;font-size:13px} img.full{width:100%;display:block} .crop{overflow:hidden;outline:1px solid #0006}
    .crop img{display:block}</style>
    <h2>before · ${page} · ${theme}</h2><h2>after (${NAME})</h2>
    <img class="full" src="${src(a)}"><img class="full" src="${src(b)}">
    <h2>detail 1:1 (${dx},${dy} ${dw}×${dh})</h2><h2>&nbsp;</h2>${crop(a)}${crop(b)}`);
  await p.waitForLoadState('load');
  const file = join(OUT, `5m-${NAME}-${page}-${theme}.jpg`);
  await p.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 82 });
  await ctx.close();
  console.log(file);
}
await browser.close();

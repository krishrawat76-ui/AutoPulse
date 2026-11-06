// Spec 5M: before/after crops, so a performance change can be checked for the look. Two builds side by side (e.g. the
// step-1 commit served on :4174 from a worktree, and this branch on :4173), the same page, theme, data and camera pose
// (the before build's pose is pinned in both with the stage's debugPose), then one composite JPEG per page and theme:
// the whole frame of each, and a detail crop of each at 1:1.
//   node e2e/perf-crops.mjs --name step2 [--before http://localhost:4174] [--after http://localhost:4173]
//     [--pages overview,signatures] [--themes dark,light] [--detail 560,150,560,380] [--alerts] [--qs nostage] [--scroll 240]
//     [--pose '{"dist":8.5,"sy":430}']  camera overrides on top of the before build's pose (both builds)
//     [--check-cards 2]  step 3c: fail unless the car is behind at least this many frosted cards in the after shot (the
//                        shot is compared with one without the stage canvas, inside each of __stage.frost's rects:
//                        the car changes over 3 % of a card's pixels)
//     [--after-qs glass=solid]  extra query for the after build only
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
const POSE = JSON.parse(arg('pose', 'null'));
const CHECK = Number(arg('check-cards', 0));
const AFTER_QS = arg('after-qs', '');
const failures = [];
const OUT = resolve(arg('out', join(import.meta.dirname, '../../docs/5m')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });

async function shot(base, page, theme, pose, after = false) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('ap-theme', t); } catch { /* */ } }, theme);
  const p = await ctx.newPage();
  await mockLive(p, { alerts: ALERTS ? [alert('critical', 'Rapid pressure loss - front-left tyre', ['Slow down and stop safely.'])] : [] });
  await p.bringToFront();
  const qs = [QS, after ? AFTER_QS : ''].filter(Boolean).join('&');
  await p.goto(`${base}/dashboard.html?page=${page}&intro=0&debug${qs ? `&${qs}` : ''}`, { waitUntil: 'domcontentloaded' });
  const stage = !QS.includes('nostage');
  if (stage) await p.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {});
  await sleep(2500);
  if (SCROLL) { await p.evaluate((y) => { document.querySelector('.main').scrollTop = y; }, SCROLL); await sleep(900); }
  let used = pose;
  if (stage) {
    used = pose ?? { ...await p.evaluate(() => ({ ...window.__stageState })), ...(POSE ?? {}) };
    await p.evaluate((ps) => { window.__stage.debugPose = ps; window.__stage.debugPulse = 0.5; window.__stage.wake(); }, used);
    await sleep(900);
  }
  const png = await p.screenshot();
  let bare = null, rects = [];
  if (after && CHECK && stage) {                 // the same frame without the stage: what the cards would show with no car
    rects = await p.evaluate(() => window.__stage?.frost?.list ?? []);
    await p.evaluate(() => { document.querySelector('.car-stage').style.visibility = 'hidden'; });
    await sleep(300);
    bare = await p.screenshot();
  }
  await ctx.close();
  return { png, pose: used, bare, rects };
}

for (const page of PAGES) for (const theme of THEMES) {
  const a = await shot(BEFORE, page, theme, null);
  const b = await shot(AFTER, page, theme, a.pose, true);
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
  if (b.bare) {
    // per frosted rect: the share (%) of its pixels the stage changes (by more than 6 per channel); over 3 %, the car is behind it
    const diffs = await p.evaluate(async ([with_, without, rects]) => {
      const img = async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas');
        c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x; };
      const A = await img(with_), B = await img(without);
      return rects.map((r) => {
        const x = Math.round((r.x + 6) * 2), y = Math.round((r.y + 6) * 2);
        const w = Math.max(1, Math.round((r.w - 12) * 2)), h = Math.max(1, Math.round((r.h - 12) * 2));
        const a = A.getImageData(x, y, w, h).data, bb = B.getImageData(x, y, w, h).data;
        let hit = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - bb[i]) + Math.abs(a[i + 1] - bb[i + 1]) + Math.abs(a[i + 2] - bb[i + 2]) > 18) hit++;
        return (100 * hit) / (a.length / 4);
      });
    }, [src(b), `data:image/png;base64,${b.bare.toString('base64')}`, b.rects]);
    const behind = diffs.filter((d) => d > 3).length;
    console.log(`${page} ${theme}: the car is behind ${behind} frosted card(s) (share of each card's pixels the car changes: ${diffs.map((d) => `${d.toFixed(0)} %`).join(', ')})`);
    if (behind < CHECK) failures.push(`${page} ${theme}: car behind ${behind} card(s), needs ${CHECK}`);
  }
  const file = join(OUT, `5m-${NAME}-${page}-${theme}.jpg`);
  await p.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 82 });
  await ctx.close();
  console.log(file);
}
await browser.close();
if (failures.length) { console.error(`FAIL\n${failures.join('\n')}`); process.exit(1); }
process.exit(0);

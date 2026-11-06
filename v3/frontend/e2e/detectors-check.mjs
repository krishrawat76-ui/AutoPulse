// The Detectors card (Signature lab) keeps one height whatever it shows, so nothing below it ever moves.
//   node e2e/detectors-check.mjs [--base http://localhost:4173] [--sizes 1440x900,1280x800] [--themes dark,light]
//     [--secs 30] [--video 1440x900:dark] [--deviation 1.7]
// For each size and theme: the lab with Why? open, on the live mock. It learns this car's normal (healthy seconds), then
// a knock is injected and for --secs seconds a rAF loop in the page records the rect of the card, Model votes, the
// Doorway and the first card below the fold, every frame. It fails when any of them moves or resizes by a pixel, when the
// card's height differs between its states (Why? closed, learning, healthy, knock), when a list scrolled down loses its
// place on an update, when Mark serviced or the card's top leaves the card, or when the first screen does not fit (the
// bottom cards off screen or clipped, fewer than two rows' room in the list). Screenshots of the card (open with rows,
// closed with its hint) go to docs/5m; one size and theme also gets a clip of the card.
import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:4173');
const SIZES = arg('sizes', '1440x900,1280x800').split(',').map((s) => s.split('x').map(Number));
const THEMES = arg('themes', 'dark,light').split(',');
const SECS = Number(arg('secs', 30));
const VIDEO = arg('video', '1440x900:dark');
const DEV = arg('deviation', '1.7');        // the knock's overall deviation: under the 3.5 line, as on the real stack ('' = the mock's own, over it)
const OUT = join(import.meta.dirname, '../../docs/5m');
const tmp = join(OUT, '.rec');
mkdirSync(tmp, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];
const fail = (tag, msg) => { failures.push(`${tag}: ${msg}`); console.log(`  FAIL ${msg}`); };

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });

/** The card's and its neighbours' rects, and how the first screen fits. */
const probe = () => {
  const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  const card = document.querySelector('.lab-detectors');
  const scroll = card?.querySelector('.why__scroll');
  const foot = card?.querySelector('.det-foot');
  const btn = foot?.querySelector('button');
  const top = card?.querySelector('.det-top');
  const votes = document.querySelector('.lh-votes');
  const door = document.querySelector('.doorway');
  const c = card?.getBoundingClientRect();
  return {
    card: r('.lab-detectors'), votes: r('.lh-votes'), door: r('.doorway'), below: r('.lab-below > *'), mid: r('.det-mid'),
    vh: innerHeight, open: !!card?.querySelector('.why.open'), rows: card?.querySelectorAll('.why__rows > li').length ?? 0,
    state: card?.querySelector('.why__rows') ? 'rows' : card?.querySelector('.why__note') ? 'note' : card?.querySelector('.why__hint') ? 'hint' : '?',
    scrollBox: scroll ? { top: scroll.scrollTop, h: scroll.clientHeight, sh: scroll.scrollHeight } : null,
    cardOverflow: card ? card.scrollHeight - card.clientHeight : 0,
    btnInside: !!(btn && c && btn.getBoundingClientRect().bottom <= c.bottom - 4 && btn.getBoundingClientRect().top >= c.top),
    topInside: !!(top && c && top.getBoundingClientRect().bottom <= c.bottom),
    votesClipped: votes ? votes.scrollHeight - votes.clientHeight : 0,
    doorClipped: door ? door.scrollHeight - door.clientHeight : 0,
    sentence: card?.querySelector('.lab-det__note')?.textContent ?? '',
  };
};

async function run([W, H], theme) {
  const tag = `${W}x${H} ${theme}`;
  console.log(tag);
  const video = VIDEO === `${W}x${H}:${theme}`;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2,
    ...(video ? { recordVideo: { dir: tmp, size: { width: W, height: H } } } : {}) });
  await ctx.addInitScript((t) => { try { localStorage.clear(); localStorage.setItem('ap-theme', t); localStorage.setItem('ap-lab-why-open', '1'); } catch { /* */ } }, theme);
  const t0 = Date.now();
  const page = await ctx.newPage();
  const mock = await mockLive(page, {});
  await page.bringToFront();
  await page.goto(`${BASE}/dashboard.html?page=signatures&intro=0&debug`);
  await page.waitForSelector('.lab-detectors .why__scroll', { timeout: 30000 });
  await sleep(1500);
  const heights = {};
  const learning = await page.evaluate(probe);
  heights[`learning (${learning.state})`] = learning.card.h;

  // learn this car's normal (10 healthy seconds and the two-second rule), then Why? closed and open again
  await page.waitForFunction(() => !document.querySelector('.lab-detectors .why__note')?.textContent.match(/learn/i), null, { timeout: 40000 }).catch(() => {});
  await sleep(2000);
  const healthy = await page.evaluate(probe);
  heights[`healthy (${healthy.state}, ${healthy.rows} rows)`] = healthy.card.h;
  const toggle = page.locator('.lab-detectors button[aria-controls="lab-why-panel"]');
  await toggle.click(); await sleep(500);
  const closed = await page.evaluate(probe);
  heights[`Why? closed (${closed.state})`] = closed.card.h;
  await page.locator('.lab-detectors').screenshot({ path: join(OUT, `5m-detectors-${W}x${H}-${theme}-closed.png`) });
  await toggle.click(); await sleep(500);

  // a knock, and every frame for SECS seconds: does anything move?
  mock.fault = 'knock';
  if (DEV) mock.knockAnomaly = Number(DEV);
  const knockAt = (Date.now() - t0) / 1000;
  await page.evaluate(() => {
    const sels = { card: '.lab-detectors', votes: '.lh-votes', door: '.doorway', below: '.lab-below > *', lh: '.lh-bottom' };
    const rec = window.__detRec = { frames: 0, max: {}, first: {}, orders: [], states: new Set(), rows: new Set(), sentences: new Set() };
    const tick = () => {
      rec.frames++;
      for (const [k, s] of Object.entries(sels)) {
        const el = document.querySelector(s); if (!el) continue;
        const b = el.getBoundingClientRect(), v = [b.x, b.y, b.width, b.height];
        if (!rec.first[k]) rec.first[k] = v;
        rec.max[k] = Math.max(rec.max[k] ?? 0, ...v.map((x, i) => Math.abs(x - rec.first[k][i])));
      }
      const names = [...document.querySelectorAll('.lab-detectors .why__name')].map((e) => e.textContent).join('|');
      if (rec.orders.at(-1)?.names !== names) rec.orders.push({ t: performance.now(), names });
      rec.rows.add(document.querySelectorAll('.lab-detectors .why__rows > li').length);
      rec.sentences.add(document.querySelector('.lab-detectors .lab-det__note')?.textContent);
      if (!rec.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  let shot = false, scrollChecked = null;
  for (let s = 0; s < SECS; s++) {
    await sleep(1000);
    const p = await page.evaluate(probe);
    heights[`knock (${p.state}, ${p.rows} rows)`] = p.card.h;
    if (!shot && p.rows >= 3 && s >= 6) { shot = true; await page.locator('.lab-detectors').screenshot({ path: join(OUT, `5m-detectors-${W}x${H}-${theme}-open.png`) }); }
    // scrolled down, the list keeps its place across updates
    if (scrollChecked == null && p.scrollBox && p.scrollBox.sh > p.scrollBox.h + 8 && s >= 8) {
      const at = await page.evaluate(() => { const el = document.querySelector('.lab-detectors .why__scroll'); el.scrollTop = el.scrollHeight; return el.scrollTop; });
      await sleep(3200);
      const now = await page.evaluate(() => document.querySelector('.lab-detectors .why__scroll').scrollTop);
      const max = await page.evaluate(() => { const el = document.querySelector('.lab-detectors .why__scroll'); return el.scrollHeight - el.clientHeight; });
      scrollChecked = { at, now, max };
      if (Math.abs(now - Math.min(at, max)) > 1) fail(tag, `the scrolled list moved from ${at} to ${now} on an update`);
      await page.evaluate(() => { document.querySelector('.lab-detectors .why__scroll').scrollTop = 0; });
      s += 3;
    }
  }
  const rec = await page.evaluate(() => { window.__detRec.stop = true; const r = window.__detRec; return { ...r, states: [...r.states], rows: [...r.rows], sentences: [...r.sentences] }; });
  const end = await page.evaluate(probe);
  if (!shot) await page.locator('.lab-detectors').screenshot({ path: join(OUT, `5m-detectors-${W}x${H}-${theme}-open.png`) });
  await page.screenshot({ path: join(OUT, `5m-detectors-${W}x${H}-${theme}-page.jpg`), type: 'jpeg', quality: 82 });

  // the verdicts
  const moved = Object.entries(rec.max).filter(([, v]) => v >= 1);
  console.log(`  ${rec.frames} frames over ${SECS} s; max movement px: ${Object.entries(rec.max).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`);
  for (const [k, v] of moved) fail(tag, `${k} moved or resized by ${v.toFixed(2)} px`);
  const hs = Object.values(heights);
  console.log(`  card height by state: ${Object.entries(heights).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ')}`);
  if (Math.max(...hs) - Math.min(...hs) >= 0.5) fail(tag, 'the card height differs between states');
  const reorders = rec.orders.filter((o, i) => i > 0 && o.names && rec.orders[i - 1].names
    && o.names.split('|').length === rec.orders[i - 1].names.split('|').length).length;
  console.log(`  row counts seen: ${rec.rows.sort().join(', ')}; list changes ${rec.orders.length - 1} (same-length re-orders ${reorders}) in ${SECS} s`);
  if (reorders > SECS / 4) fail(tag, `the rows re-ordered ${reorders} times in ${SECS} s`);
  console.log(`  sentences: ${rec.sentences.join(' / ')}`);
  console.log(`  list room ${end.scrollBox?.h ?? 0}px (content ${end.scrollBox?.sh ?? 0}px)${scrollChecked ? `; scroll kept ${scrollChecked.at} -> ${scrollChecked.now}` : '; list did not need to scroll'}`);
  if (!end.btnInside) fail(tag, 'Mark serviced is not inside the card');
  if (!end.topInside) fail(tag, 'the card\'s top zone runs past the card');
  if (end.cardOverflow > 1) fail(tag, `the card's content overflows it by ${end.cardOverflow}px`);
  if ((end.scrollBox?.h ?? 0) < 2 * 44 - 8) fail(tag, `the list has room for fewer than two rows (${end.scrollBox?.h}px)`);
  for (const k of ['votes', 'door']) {
    const b = end[k];
    if (b && b.y + b.h > end.vh + 0.5) fail(tag, `${k} ends below the window (${(b.y + b.h).toFixed(0)} > ${end.vh})`);
  }
  if (end.votesClipped > 1) fail(tag, `Model votes clips ${end.votesClipped}px of its content`);
  if (end.doorClipped > 1) fail(tag, `the Doorway clips ${end.doorClipped}px of its content`);

  const v = video ? page.video() : null;
  const cardBox = end.card;
  await ctx.close();
  if (v) {
    const raw = await v.path(), file = join(OUT, 'detectors-knock-30s.webm');
    try {
      const pad = 12, x = Math.max(0, Math.round(cardBox.x - pad)), y = Math.max(0, Math.round(cardBox.y - pad));
      const w = Math.round(cardBox.w + 2 * pad) & ~1, h = Math.round(cardBox.h + 2 * pad) & ~1;
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', knockAt.toFixed(2), '-t', String(SECS), '-i', raw, '-filter:v', `crop=${w}:${h}:${x}:${y}`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32', file]);
      rmSync(raw);
    } catch { renameSync(raw, file); }
    console.log(`  clip: ${file}`);
  }
}

for (const size of SIZES) for (const theme of THEMES) await run(size, theme);
await browser.close();
if (failures.length) { console.error(`FAIL\n${failures.join('\n')}`); process.exit(1); }
console.log('PASS');
process.exit(0);

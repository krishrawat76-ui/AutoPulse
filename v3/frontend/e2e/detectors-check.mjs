// The Detectors card (Signature lab) keeps one height whatever it shows, so nothing below it ever moves; its Why? pop-out
// shows every row whole.
//   node e2e/detectors-check.mjs [--base http://localhost:4173] [--sizes 1440x900,1280x800] [--themes dark,light]
//     [--secs 30] [--video 1440x900:dark] [--deviation 1.7]
// For each size and theme, on the live mock: the lab learns this car's normal (healthy seconds), then a knock is injected
// (overall deviation --deviation, under the 3.5 line as on the real stack). A rAF loop records the rect of the card,
// Model votes, the Doorway, the bottom row and the first card below the fold on every frame while the pop-out opens,
// stays open for --secs seconds and closes (Esc, a click outside, Why? again). It fails when any of them moves by a pixel,
// when the card's height differs between states, when the summary line is wrong, when the pop-out truncates a name,
// scrolls, leaves the window or covers the card, when focus does not move in and back to Why?, or when the first screen
// does not fit (the bottom cards off screen or clipped). Screenshots (the card healthy and with the knock, the pop-out
// open) go to docs/5m; one size and theme also gets a clip of the card and the pop-out.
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
const DEV = arg('deviation', '1.7');
const OUT = join(import.meta.dirname, '../../docs/5m');
const tmp = join(OUT, '.rec');
mkdirSync(tmp, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];
const results = [];
const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });

/** The card, its pop-out and its neighbours, as the page has them now. */
const probe = () => {
  const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const card = document.querySelector('.lab-detectors');
  const pop = document.querySelector('.why-pop');
  const btn = card?.querySelector('button[aria-controls="lab-why-pop"]');
  const foot = card?.querySelector('.det-foot button');
  const votes = document.querySelector('.lh-votes'), door = document.querySelector('.doorway');
  const c = card?.getBoundingClientRect();
  return {
    card: box(card), pop: box(pop), vw: innerWidth, vh: innerHeight,
    sum: card?.querySelector('.det-sum')?.textContent ?? '', sumKind: card?.querySelector('.det-sum')?.className.match(/is-(\w+)/)?.[1],
    expanded: btn?.getAttribute('aria-expanded'),
    focusInPop: !!(pop && pop.contains(document.activeElement)), focusOnWhy: document.activeElement === btn,
    rows: [...(pop?.querySelectorAll('.why__rows > li') ?? [])].length,
    names: [...(pop?.querySelectorAll('.why__name') ?? [])].map((e) => e.textContent),
    cut: [...(pop?.querySelectorAll('.why__name, .why__word, .why__title') ?? [])].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    popScroll: pop ? pop.scrollHeight - pop.clientHeight : 0,
    btnInside: !!(foot && c && foot.getBoundingClientRect().bottom <= c.bottom - 4),
    cardOverflow: card ? card.scrollHeight - card.clientHeight : 0,
    votes: box(votes), door: box(door),
    votesClipped: votes ? votes.scrollHeight - votes.clientHeight : 0, doorClipped: door ? door.scrollHeight - door.clientHeight : 0,
  };
};

async function run([W, H], theme) {
  const tag = `${W}x${H} ${theme}`;
  const fails = [];
  const fail = (msg) => { fails.push(msg); failures.push(`${tag}: ${msg}`); console.log(`  FAIL ${msg}`); };
  console.log(tag);
  const video = VIDEO === `${W}x${H}:${theme}`;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2,
    ...(video ? { recordVideo: { dir: tmp, size: { width: W, height: H } } } : {}) });
  await ctx.addInitScript((t) => { try { localStorage.clear(); localStorage.setItem('ap-theme', t); } catch { /* */ } }, theme);
  const t0 = Date.now();
  const page = await ctx.newPage();
  const mock = await mockLive(page, {});
  await page.bringToFront();
  await page.goto(`${BASE}/dashboard.html?page=signatures&intro=0&debug`);
  await page.waitForSelector('.lab-detectors .det-sum', { timeout: 30000 });
  await sleep(1500);
  const heights = {};
  const learning = await page.evaluate(probe);
  heights[`learning (${learning.sumKind})`] = learning.card.h;

  // healthy, learned
  await page.waitForFunction(() => !document.querySelector('.lab-detectors .det-sum.is-note'), null, { timeout: 40000 }).catch(() => {});
  await sleep(2500);
  const healthy = await page.evaluate(probe);
  heights[`healthy (${healthy.sumKind})`] = healthy.card.h;
  if (!/^All signals normal$|^Furthest from normal: /.test(healthy.sum)) fail(`healthy summary reads "${healthy.sum}"`);
  await page.locator('.lab-detectors').screenshot({ path: join(OUT, `5m-detectors-${W}x${H}-${theme}-healthy.png`) });

  // the knock
  mock.fault = 'knock';
  if (DEV) mock.knockAnomaly = Number(DEV);
  await page.waitForFunction(() => !!document.querySelector('.lab-detectors .det-sum.is-row'), null, { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  const knock = await page.evaluate(probe);
  heights[`knock (${knock.sumKind})`] = knock.card.h;
  if (!/^Furthest from normal: .+ · (much|a bit) (higher|lower)$/.test(knock.sum)) fail(`knock summary reads "${knock.sum}"`);
  await page.locator('.lab-detectors').screenshot({ path: join(OUT, `5m-detectors-${W}x${H}-${theme}-knock.png`) });

  // every frame from here: nothing on the page may move while the pop-out opens, stays and closes
  await page.evaluate(() => {
    const sels = { card: '.lab-detectors', votes: '.lh-votes', door: '.doorway', below: '.lab-below > *', lh: '.lh-bottom' };
    const rec = window.__detRec = { frames: 0, max: {}, first: {}, orders: [], sentences: new Set() };
    const tick = () => {
      rec.frames++;
      for (const [k, s] of Object.entries(sels)) {
        const el = document.querySelector(s); if (!el) continue;
        const b = el.getBoundingClientRect(), v = [b.x, b.y, b.width, b.height];
        if (!rec.first[k]) rec.first[k] = v;
        rec.max[k] = Math.max(rec.max[k] ?? 0, ...v.map((x, i) => Math.abs(x - rec.first[k][i])));
      }
      const names = [...document.querySelectorAll('.why-pop .why__name')].map((e) => e.textContent).join(', ');
      if (names && rec.orders.at(-1)?.names !== names) rec.orders.push({ t: performance.now(), names });
      rec.sentences.add(document.querySelector('.lab-detectors .lab-det__note')?.textContent);
      if (!rec.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const why = page.locator('.lab-detectors button[aria-controls="lab-why-pop"]');
  const knockAt = (Date.now() - t0) / 1000;
  await why.click();
  await sleep(800);
  let p = await page.evaluate(probe);
  heights['pop-out open'] = p.card.h;
  if (!p.pop) fail('Why? did not open the pop-out');
  else {
    if (p.expanded !== 'true') fail(`aria-expanded is ${p.expanded} while open`);
    if (!p.focusInPop) fail('focus did not move into the pop-out');
    if (p.cut.length) fail(`truncated in the pop-out: ${p.cut.join(', ')}`);
    if (p.popScroll > 1) fail(`the pop-out scrolls (${p.popScroll}px more than it shows)`);
    if (p.pop.x < 0 || p.pop.y < 0 || p.pop.r > p.vw || p.pop.b > p.vh) fail(`the pop-out leaves the window (${p.pop.x.toFixed(0)},${p.pop.y.toFixed(0)} – ${p.pop.r.toFixed(0)},${p.pop.b.toFixed(0)})`);
    if (p.pop.r > p.card.x + 0.5) fail(`the pop-out covers the card (its right ${p.pop.r.toFixed(0)} > card left ${p.card.x.toFixed(0)})`);
    if (p.rows < 1) fail('the knock shows no rows in the pop-out');
    const pad = 16, x = Math.max(0, p.pop.x - pad), y = Math.max(0, Math.min(p.pop.y, p.card.y) - pad);
    await page.screenshot({ path: join(OUT, `5m-detectors-${W}x${H}-${theme}-pop.png`),
      clip: { x, y, width: Math.min(W, p.card.r + pad) - x, height: Math.min(H, Math.max(p.pop.b, p.card.b) + pad) - y } });
  }
  const popBox = p.pop, cardBox = p.card;
  for (let s = 0; s < SECS; s++) {
    await sleep(1000);
    const q = await page.evaluate(probe);
    heights['pop-out open'] = Math.max(heights['pop-out open'], q.card.h);
    if (q.cut.length) fail(`truncated after ${s + 1} s: ${q.cut.join(', ')}`);
    if (!q.pop) { fail(`the pop-out closed by itself after ${s + 1} s`); break; }
  }
  // Esc closes it and focus returns to Why?
  await page.keyboard.press('Escape');
  await sleep(700);
  p = await page.evaluate(probe);
  if (p.pop) fail('Esc did not close the pop-out');
  if (p.expanded !== 'false') fail(`aria-expanded is ${p.expanded} after Esc`);
  if (!p.focusOnWhy) fail('focus did not return to Why? after Esc');
  // a click outside closes it
  await why.click(); await sleep(700);
  const spot = await page.evaluate(() => { const r = document.querySelector('.lh-slot').getBoundingClientRect(); return { x: r.x + 40, y: r.bottom - 40 }; });
  await page.mouse.click(spot.x, spot.y); await sleep(700);
  p = await page.evaluate(probe);
  if (p.pop) fail('a click outside did not close the pop-out');
  // Why? again closes it
  await why.click(); await sleep(700);
  await why.click(); await sleep(700);
  p = await page.evaluate(probe);
  if (p.pop) fail('Why? again did not close the pop-out');
  heights['pop-out closed'] = p.card.h;

  const rec = await page.evaluate(() => { const r = window.__detRec; r.stop = true; return { ...r, sentences: [...r.sentences] }; });
  const end = await page.evaluate(probe);
  await page.screenshot({ path: join(OUT, `5m-detectors-${W}x${H}-${theme}-page.jpg`), type: 'jpeg', quality: 82 });

  const moved = Object.entries(rec.max).filter(([, v]) => v >= 1);
  console.log(`  ${rec.frames} frames (opening, open ${SECS} s, closing three ways); max movement px: ${Object.entries(rec.max).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`);
  for (const [k, v] of moved) fail(`${k} moved or resized by ${v.toFixed(2)} px`);
  const hs = Object.values(heights);
  console.log(`  card height: ${Object.entries(heights).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ')}`);
  if (Math.max(...hs) - Math.min(...hs) >= 0.5) fail('the card height differs between states');
  console.log(`  summary: healthy "${healthy.sum}" · knock "${knock.sum}"`);
  console.log(`  pop-out ${popBox ? `${popBox.w.toFixed(0)}×${popBox.h.toFixed(0)} at ${popBox.x.toFixed(0)},${popBox.y.toFixed(0)}` : '-'}; rows: ${rec.orders.at(-1)?.names ?? '-'}; order changes while open: ${Math.max(0, rec.orders.length - 1)}`);
  console.log(`  sentences: ${rec.sentences.join(' / ')}`);
  if (!end.btnInside) fail('Mark serviced is not inside the card');
  if (end.cardOverflow > 1) fail(`the card's content overflows it by ${end.cardOverflow}px`);
  for (const k of ['votes', 'door']) if (end[k] && end[k].b > end.vh + 0.5) fail(`${k} ends below the window (${end[k].b.toFixed(0)} > ${end.vh})`);
  if (end.votesClipped > 1) fail(`Model votes clips ${end.votesClipped}px of its content`);
  if (end.doorClipped > 1) fail(`the Doorway clips ${end.doorClipped}px of its content`);
  results.push({ tag, ok: !fails.length, frames: rec.frames, moved: Math.max(0, ...Object.values(rec.max)) });

  const v = video ? page.video() : null;
  await ctx.close();
  if (v) {
    const raw = await v.path(), file = join(OUT, 'detectors-knock-30s.webm');
    try {
      const pad = 12, b = popBox ?? cardBox;
      const x = Math.max(0, Math.round(b.x - pad)), y = Math.max(0, Math.round(Math.min(b.y, cardBox.y) - pad));
      const w = (Math.round(cardBox.r + pad) - x) & ~1, h = (Math.round(Math.max(b.b, cardBox.b) + pad) - y) & ~1;
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', knockAt.toFixed(2), '-t', String(SECS + 6), '-i', raw,
        '-filter:v', `crop=${w}:${h}:${x}:${y}`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32', file]);
      rmSync(raw);
    } catch { renameSync(raw, file); }
    console.log(`  clip: ${file}`);
  }
}

for (const size of SIZES) for (const theme of THEMES) await run(size, theme);
await browser.close();
console.log(`\n${results.map((r) => `${r.ok ? 'PASS' : 'FAIL'}  ${r.tag} · ${r.frames} frames, largest move ${r.moved.toFixed(2)} px`).join('\n')}`);
if (failures.length) { console.error(`FAIL\n${failures.join('\n')}`); process.exit(1); }
console.log('PASS');
process.exit(0);

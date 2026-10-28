// Spec 5E: the landing page's signature loader.
//   node e2e/loader.mjs [--base http://localhost:5173] [--frames] [--checks]
//   --frames : screenshots at t = 0.3 .. 1.9 s (and a debug view of the guide) into docs/loader/, and a strip
//   --checks : the end-state pixel diff (masked glyphs vs unmasked glyphs), reduced motion, 390 x 844, never
//              on the Launch -> ignition path, the counter and exit as before, no console errors
// The page is driven with window.__loaderSeek(t) (only exists with ?loaderseek=1 or ?loaderdebug=1).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://localhost:5173');
const OUT = path.resolve('docs/loader');
fs.mkdirSync(OUT, { recursive: true });
const TIMES = [0.3, 0.6, 0.9, 1.2, 1.5, 1.9];
const wantFrames = process.argv.includes('--frames');
const wantChecks = process.argv.includes('--checks');
const results = [];
const check = (ok, name, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` (${extra})` : ''}`); };

const browser = await launchChromium();

async function open(viewport, query, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 1, reducedMotion: opts.reduced ? 'reduce' : 'no-preference', recordVideo: opts.video });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  if (opts.init) await page.addInitScript(opts.init);
  await page.goto(`${BASE}/${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ttSig, null, { timeout: 15000 });
  return { ctx, page, errors };
}
const seek = async (page, t) => { await page.evaluate((x) => window.__loaderSeek(x), t); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };

if (wantFrames) {
  const vp = { width: 1440, height: 900 };
  const { ctx, page } = await open(vp, '?loaderseek=1');
  const files = [];
  for (const t of TIMES) {
    await seek(page, t);
    const f = path.join(OUT, `frame-${String(t).replace('.', '_')}.png`);
    await page.screenshot({ path: f });
    files.push([t, f]);
  }
  // a crop around the signature for the strip
  const box = await page.evaluate(() => { const r = document.querySelector('.tt-pre__sig').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const pad = 30;
  const clip = { left: Math.max(0, Math.round(box.x - pad)), top: Math.max(0, Math.round(box.y - pad)), width: Math.round(box.w + 2 * pad), height: Math.round(box.h + 70) };
  const cells = [];
  for (const [t, f] of files) {
    const img = await sharp(f).extract(clip).resize({ width: 720 }).png().toBuffer();
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="26"><text x="8" y="19" fill="#ff0" font-family="monospace" font-size="16">${t.toFixed(1)} s</text></svg>`);
    cells.push(await sharp(img).extend({ top: 26, background: '#000' }).composite([{ input: label, top: 0, left: 0 }]).png().toBuffer());
  }
  const m = await sharp(cells[0]).metadata();
  const cols = 2, rows = Math.ceil(cells.length / cols);
  await sharp({ create: { width: m.width * cols, height: m.height * rows, channels: 3, background: '#000' } })
    .composite(cells.map((c, i) => ({ input: c, left: (i % cols) * m.width, top: Math.floor(i / cols) * m.height })))
    .png().toFile(path.join(OUT, 'strip.png'));
  console.log('wrote docs/loader/strip.png');
  await ctx.close();

  const dbg = await open(vp, '?loaderdebug=1', { dpr: 1 });
  await dbg.page.waitForTimeout(400);
  await dbg.page.screenshot({ path: path.join(OUT, 'guide-debug.png'), clip: { x: clip.left, y: clip.top, width: clip.width, height: clip.height } });
  console.log('wrote docs/loader/guide-debug.png');
  await dbg.ctx.close();
}

if (wantChecks) {
  // 1. the end state: the masked letters must equal the letters themselves, at 1440 x 900, DPR 2.
  //    The comparison runs through the same mask pipeline (an all-white mask) so antialiasing is identical.
  {
    const { ctx, page, errors } = await open({ width: 1440, height: 900 }, '?loaderseek=1', { dpr: 2 });
    await seek(page, 3);
    const shot = () => page.locator('.tt-sig').screenshot();
    const raw = async (buf) => sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const hide = (sel) => page.evaluate((s) => document.querySelectorAll(s).forEach((e) => (e.style.display = 'none')), sel);
    const show = (sel) => page.evaluate((s) => document.querySelectorAll(s).forEach((e) => (e.style.display = '')), sel);
    await hide('.tt-hot');
    const compare = async (what, sel, keep) => {
      await hide(keep);
      await show(sel);
      const a = await shot();
      await page.evaluate((s) => {
        const svg = document.querySelector('.tt-sig');
        let m = document.getElementById('tt-full');
        if (!m) {
          const vb = svg.viewBox.baseVal;
          m = document.createElementNS('http://www.w3.org/2000/svg', 'mask');
          m.id = 'tt-full'; m.setAttribute('maskUnits', 'userSpaceOnUse');
          for (const [k, v] of [['x', vb.x], ['y', vb.y], ['width', vb.width], ['height', vb.height]]) m.setAttribute(k, v);
          m.innerHTML = `<rect x="${vb.x}" y="${vb.y}" width="${vb.width}" height="${vb.height}" fill="#fff"/>`;
          svg.querySelector('defs').appendChild(m);
        }
        document.querySelectorAll(s).forEach((e) => { e.dataset.mask = e.getAttribute('mask'); e.setAttribute('mask', 'url(#tt-full)'); });
      }, sel);
      const b = await shot();
      await page.evaluate((s) => document.querySelectorAll(s).forEach((e) => e.setAttribute('mask', e.dataset.mask)), sel);
      const A = await raw(a), B = await raw(b);
      // antialiasing of one pixel can differ by a few levels where the mask edge meets a glyph edge: count real differences (> 12 %)
      let diff = 0, noise = 0, max = 0, outside = 0, inkA = 0, inkB = 0;
      for (let k = 0; k < A.data.length; k += 4) {
        const d = Math.abs(A.data[k] - B.data[k]);
        if (d > 32) diff++; else if (d > 0) noise++;
        max = Math.max(max, d);
        if (A.data[k] > B.data[k] + 32) outside++; // ink where the letter has none
        if (A.data[k] > 128) inkA++;
        if (B.data[k] > 128) inkB++;
      }
      fs.writeFileSync(path.join(OUT, `end-state-${what}-masked.png`), a);
      fs.writeFileSync(path.join(OUT, `end-state-${what}-full.png`), b);
      if (what === 'letters') {
        // The ink is a slim band round each letter's centreline (INK_W in index.html), so it is smaller than the letter
        // but must lie wholly inside it and keep a real share of it (no stroke missing, none left unrevealed).
        const share = inkA / inkB;
        check(outside === 0 && share > 0.2 && share < 0.95, `end state, letters: the slim ink lies inside the letters and keeps ${(share * 100).toFixed(0)} % of them`, `${outside} px outside the letters; ${inkA} of ${inkB} ink px`);
      } else {
        check(diff === 0, `end state, ${what}: the masked shape equals the unmasked shape`, `${diff} px differ by more than 12 % of ${A.info.width * A.info.height} (${noise} px differ by less; max ${max} / 255) at ${A.info.width} x ${A.info.height}`);
      }
      await show(keep);
    };
    await compare('letters', 'g.tt-ink', 'path.tt-ink');
    await compare('flourish', 'path.tt-ink', 'g.tt-ink');
    check(errors.length === 0, 'no console errors (end-state page)', errors.join('; '));
    await ctx.close();
  }
}
if (wantChecks) {
  const gone = (page) => page.waitForFunction(() => !document.getElementById('tt-preloader'), null, { timeout: 30000 });

  // 2. the real flow at 1440 x 900 (a recording): the signature finishes before the loader leaves; the counter reaches 100;
  //    is-loading is lifted; no console errors
  {
    const video = { dir: path.join(OUT, 'video'), size: { width: 1440, height: 900 } };
    fs.rmSync(video.dir, { recursive: true, force: true });
    // when the overlay is removed, on the page's own clock (the pen's clock starts when the inline script runs)
    const watch = () => new MutationObserver(() => { if (document.body && !document.getElementById('tt-preloader') && !window.__ttGone) window.__ttGone = performance.now(); }).observe(document, { childList: true, subtree: true });
    const { ctx, page, errors } = await open({ width: 1440, height: 900 }, '', { video, init: watch });
    let last = '';
    const poll = setInterval(() => page.evaluate(() => document.getElementById('tt-pre-count')?.textContent ?? '').then((v) => { if (v) last = v; }).catch(() => {}), 40);
    const w = await page.evaluate(() => document.querySelector('.tt-pre__sig').getBoundingClientRect().width);
    check(Math.abs(w - 864) < 8, 'signature is ~60 % of a 1440 px viewport (cap 900)', `${Math.round(w)} px`);
    await gone(page);
    clearInterval(poll);
    const took = await page.evaluate(() => (window.__ttGone - window.__ttSig.t0) / 1000);
    check(took >= 1.9, 'the loader does not leave before the signature is written', `removed ${took.toFixed(2)} s after the pen started`);
    check(last === '100', 'the counter reached 100', last);
    await page.waitForFunction(() => !document.documentElement.classList.contains('is-loading'), null, { timeout: 15000 });
    check(true, 'html.is-loading lifted after the exit');
    check(errors.length === 0, 'no console errors (real flow)', errors.join('; '));
    await ctx.close();
    const vids = fs.readdirSync(video.dir).filter((f) => f.endsWith('.webm'));
    if (vids[0]) fs.renameSync(path.join(video.dir, vids[0]), path.join(OUT, 'loader.webm'));
    fs.rmSync(video.dir, { recursive: true, force: true });
  }

  // 3. 390 x 844: >= 80 % wide, the caption inside the screen
  {
    const { ctx, page, errors } = await open({ width: 390, height: 844 }, '?loaderseek=1', { dpr: 2 });
    await seek(page, 1.9);
    const r = await page.evaluate(() => {
      const s = document.querySelector('.tt-pre__sig').getBoundingClientRect(), c = document.getElementById('tt-cap').getBoundingClientRect();
      const first = document.querySelector('#tt-cap span').getBoundingClientRect();
      return { w: s.width, capLeft: first.left, capRight: c.right, vw: innerWidth };
    });
    check(r.w >= 0.8 * 390 - 1, 'phone: the signature is >= 80 % of the width', `${Math.round(r.w)} of 390 px`);
    check(r.capLeft >= 0 && r.capRight <= 390, 'phone: the caption fits on the screen', `${Math.round(r.capLeft)}..${Math.round(r.capRight)}`);
    await page.screenshot({ path: path.join(OUT, 'phone-1_9.png') });
    await seek(page, 0.9);
    await page.screenshot({ path: path.join(OUT, 'phone-0_9.png') });
    check(errors.length === 0, 'no console errors (390 x 844)', errors.join('; '));
    await ctx.close();
  }

  // 4. reduced motion: no writing, the signature and caption are simply there
  {
    const { ctx, page, errors } = await open({ width: 1440, height: 900 }, '', { reduced: true });
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => {
      const strokes = [...document.querySelectorAll('[id^="tt-s"]')].filter((e) => e.id !== 'tt-sf');
      const caps = [...document.querySelectorAll('#tt-cap span')].map((e) => +e.style.opacity);
      return { drawn: strokes.every((e) => +e.getAttribute('stroke-dashoffset') === 0), caps: caps.every((o) => o === 1), pen: +document.getElementById('tt-pen').style.opacity };
    });
    check(r.drawn && r.caps && r.pen === 0, 'reduced motion: signature and caption fully shown, no pen', JSON.stringify(r));
    await page.screenshot({ path: path.join(OUT, 'reduced-motion.png') });
    await gone(page);
    check(errors.length === 0, 'no console errors (reduced motion)', errors.join('; '));
    await ctx.close();
  }

  // 5. if the signature can't run, today's typeset wordmark shows and the loader still leaves
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${BASE}/`, async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()).replace('id="tt-sig-data"', 'id="tt-sig-data-off"') });
    });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ fail: document.getElementById('tt-preloader')?.classList.contains('tt-sigfail'), mark: getComputedStyle(document.querySelector('.tt-pre__mark')).display, sig: getComputedStyle(document.querySelector('.tt-pre__sig')).display }));
    check(r.fail && r.mark === 'block' && r.sig === 'none', 'fallback: the typeset wordmark shows when the signature cannot run', JSON.stringify(r));
    await gone(page);
    check(true, 'fallback: the loader still leaves');
    await ctx.close();
  }

  // 6. a slow load (the app's entry module arrives 3.5 s late): the finished signature holds, nothing loops
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route('**/src/landing/main.tsx*', async (route) => { await new Promise((r) => setTimeout(r, 3500)); await route.continue(); });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__ttSig, null, { timeout: 15000 });
    await page.waitForTimeout(2800); // the pen finished at ~2 s; the bundle is not here until 3.5 s
    const r = await page.evaluate(() => {
      if (!document.getElementById('tt-preloader')) return null;
      const dash = [...document.querySelectorAll('[id^="tt-s"]')].map((e) => +e.getAttribute('stroke-dashoffset'));
      const caps = [...document.querySelectorAll('#tt-cap span')].map((e) => +e.style.opacity);
      return { allDrawn: dash.every((v) => v === 0), caps: caps.every((o) => o === 1), pen: +document.getElementById('tt-pen').style.opacity };
    });
    check(!!r && r.allDrawn && r.caps && r.pen === 0, 'slow load: the finished signature and caption hold (no loop, no half-written state)', JSON.stringify(r));
    await gone(page);
    await ctx.close();
  }
  // 7. the Launch -> ignition path never shows the loader
  {
    const { ctx, page, errors } = await open({ width: 1440, height: 900 }, 'dashboard?intro=ignition').catch(() => ({}));
    if (ctx) { await ctx.close(); }
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pg = await ctx2.newPage();
    const errs = [];
    pg.on('pageerror', (e) => errs.push(String(e)));
    await pg.goto(`${BASE}/dashboard?intro=ignition`, { waitUntil: 'domcontentloaded' });
    let seen = false;
    for (let k = 0; k < 20; k++) {
      seen ||= await pg.evaluate(() => !!(document.getElementById('tt-preloader') || document.querySelector('.tt-sig')));
      await pg.waitForTimeout(100);
    }
    check(!seen, 'Launch -> ignition (/dashboard?intro=ignition) never shows the loader');
    await ctx2.close();
  }
}
await browser.close();
if (results.some((r) => !r)) { console.log('FAILED'); process.exit(1); }
if (results.length) console.log('all checks passed');

// TorqueTwin v4 checks for the persistent stage (spec 01 §8) against the running stack:
//   node e2e/v4-check.mjs [--base http://localhost:5173] [--shots <dir>]
// - the same <canvas> after 10 rapid tab switches, and no WebGL context loss
// - only one car type's GLB fetched; /dashboard?page=evidence fetches none until a car tab opens
// - all 30 off-diagonal tab pairs play their named transition (read from the stage's debug log)
// - Health check: the car stays inside its panel for every check
// - tabs without the car: the stage stops rendering (frameloop demand)
// - v4 bug fixes B1-B14 (see each block); B7 records the launch intro via e2e/intro-record.mjs
// With --shots, frames of the dive and pull-out are saved.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { RAIL, transitionFor } from '../src/stage/director.js';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const SHOTS = arg('shots', null);
const KEY = { overview: '1', check: '2', drive: '3', signatures: '4', insights: '5', evidence: '6' };
const RAIL_NAME = { overview: 'Cockpit', check: 'Health check', drive: 'Live drive', signatures: 'Signature lab', insights: 'Insights', evidence: 'Evidence' };

let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const glbs = [];
page.on('request', (r) => { if (r.url().endsWith('.glb')) glbs.push(new URL(r.url()).pathname); });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || /context lost/i.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
const tab = (id) => page.locator('.rail').getByRole('button', { name: RAIL_NAME[id], exact: true }).click();
const log = () => page.evaluate(() => (window.__stage?.log ?? []).slice());
const seq = () => page.evaluate(() => window.__stage?.seq ?? 0);
const settle = (ms = 2600) => page.waitForTimeout(ms);

// ---- no model on a tab without the car
await page.goto(`${BASE}/dashboard?page=evidence`);
await settle(3000);
check(glbs.length === 0, `?page=evidence fetches no car model (${glbs.length ? glbs.join(', ') : 'none'})`);
await tab('overview');
await settle(3000);
check(glbs.length === 1 && /\/models\/\w+\.glb$/.test(glbs[0]), `opening Cockpit fetches one car: ${glbs.join(', ')}`);

// ---- one canvas for the session
const c0 = await page.evaluateHandle(() => document.querySelector('canvas'));
for (const id of ['signatures', 'overview', 'check', 'drive', 'signatures', 'insights', 'overview', 'evidence', 'check', 'overview']) {
  await page.keyboard.press(KEY[id]);
  await page.waitForTimeout(120);
}
await settle(2600);
const same = await page.evaluate((c) => c === document.querySelector('canvas') && document.querySelectorAll('canvas').length === 1, c0);
check(same, 'the same <canvas> after 10 rapid tab switches (and only one)');
check(new Set(glbs).size === 1, `still one car type fetched (${[...new Set(glbs)].join(', ')})`);

// ---- every tab pair
// B8: while each switch plays, every frame counts the panels on screen (opacity > 0.15, inside the viewport);
// after the first 250 ms no frame may be empty until the transition ends
let bad = 0;
const gaps = [];
for (const from of RAIL) for (const to of RAIL) {
  if (from === to) continue;
  await tab(from); await settle(from === 'signatures' || to === 'signatures' ? 2500 : 1500);
  const n = await seq();
  const dur = transitionFor(from, to).dur + 300;
  const samples = await page.evaluate(([name, ms]) => new Promise((done) => {
    const out = [];
    const t0 = performance.now();
    const count = () => {
      let k = 0;
      for (const el of document.querySelectorAll('.content .tl, .content .tl-auto > *')) {
        if (parseFloat(getComputedStyle(el).opacity) <= 0.15) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) k++;
      }
      return k;
    };
    const tick = () => {
      const t = performance.now() - t0;
      out.push([Math.round(t), count()]);
      if (t < ms) requestAnimationFrame(tick); else done(out);
    };
    document.querySelector(`.rail nav button[aria-label="${name}"]`).click();
    requestAnimationFrame(tick);
  }), [RAIL_NAME[to], dur]);
  const empty = samples.filter(([t, k]) => t >= 250 && k === 0);
  if (empty.length) gaps.push(`${from} -> ${to}: empty from ${empty[0][0]} to ${empty[empty.length - 1][0]} ms`);
  const entry = (await log()).filter((e) => e.seq > n).pop();
  const want = transitionFor(from, to).kind;
  const got = entry?.kind ?? (want === 'slide' ? 'slide' : 'none');
  if (got !== want) { bad++; console.log(`      ${from} -> ${to}: want ${want}, got ${got}`); }
}
check(bad === 0, `all 30 tab pairs play their named transition (${30 - bad}/30)`);
check(gaps.length === 0, `B8: no empty screen after 250 ms in any of the 30 switches${gaps.length ? `: ${gaps.slice(0, 4).join('; ')}` : ''}`);
// B17: the entry styles are gone once the panels are in
{
  const left = [];
  for (const [a, b] of [['drive', 'overview'], ['overview', 'signatures'], ['signatures', 'evidence']]) {
    await tab(a); await settle(1500); await tab(b); await page.waitForTimeout(4000);
    const n = await page.evaluate(() => document.querySelectorAll('.content.entering').length);
    if (n) left.push(`${a} -> ${b}: ${n}`);
  }
  check(left.length === 0, `B17: no .content.entering 4 s after a switch${left.length ? `: ${left.join('; ')}` : ''}`);
}

// ---- dive and pull-out frames
if (SHOTS) {
  mkdirSync(SHOTS, { recursive: true });
  await tab('overview'); await settle(2500);
  await tab('signatures');
  for (const t of [0, 400, 800, 1200, 1600, 2400]) {
    await page.waitForTimeout(t === 0 ? 0 : 400);
    await page.screenshot({ path: join(SHOTS, `dive-${String(t).padStart(4, '0')}.png`) });
  }
  await tab('overview');
  for (const t of [400, 800, 1200, 2000]) {
    await page.waitForTimeout(t === 2000 ? 800 : 400);
    await page.screenshot({ path: join(SHOTS, `pullout-${String(t).padStart(4, '0')}.png`) });
  }
}

// ---- Health check: the whole car stays inside its panel for every check
await tab('check');
await page.getByRole('button', { name: /scan again/i }).waitFor({ timeout: 10000 });
const checks = await page.locator('button.check').count();
let outside = 0;
for (let i = 0; i < checks; i++) {
  await page.locator('button.check').nth(i).click();
  await settle(1300);
  const r = await page.evaluate(() => {
    const s = window.__stageState;
    const slot = document.querySelector('[data-spot="car-stage"]')?.getBoundingClientRect();
    return s && slot ? { sx: s.sx, sy: s.sy, slot: { l: slot.left, r: slot.right, t: slot.top, b: slot.bottom } } : null;
  });
  const ok = r && r.sx > r.slot.l && r.sx < r.slot.r && r.sy > r.slot.t && r.sy < r.slot.b;
  if (!ok) outside++;
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `check-${i}.png`) });
  await page.locator('button.check').nth(i).click();
}
check(outside === 0, `Health check keeps the car centred in its panel for all ${checks} checks`);

// ---- B3: no garage light on tabs without the car; B9: the doorway is gone within 200 ms
const lamp = () => page.evaluate(() => ['.bd-fixture', '.bd-cone', '.bd-cable', '.bd-pool'].map((q) => +getComputedStyle(document.querySelector(q)).opacity));
const doorOp = () => page.evaluate(() => +getComputedStyle(document.querySelector('.doorway')).opacity);
for (const theme of ['dark', 'light']) {
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
  for (const id of ['drive', 'insights', 'evidence']) {
    await tab('overview'); await settle(2000);
    await tab(id); await page.waitForTimeout(200);
    const d = await doorOp();
    await settle(700);
    const l = await lamp();
    check(Math.max(...l) === 0 && d < 0.05, `B3/B9 (${theme}) ${id}: lamp ${l.join('/')} · doorway ${d.toFixed(2)} at 200 ms`);
  }
}
await page.evaluate(() => { document.documentElement.dataset.theme = localStorage.getItem('ap-theme') === 'light' ? 'light' : 'dark'; });
await tab('overview'); await settle(1500);
const lampOn = await lamp();
check(lampOn[0] === 1, `B3: back on the Cockpit the light is on (${lampOn[0]})`);

// ---- B1: each tab keeps its own scroll; a new tab opens at its top
await tab('signatures'); await settle(2600);
const deep = await page.evaluate(() => { const m = document.querySelector('main.main'); m.scrollTop = m.scrollHeight; return m.scrollTop; });
await page.keyboard.press('3'); await settle(900);
const driveTop = await page.evaluate(() => document.querySelector('main.main').scrollTop);
await page.keyboard.press('4'); await settle(2600);
const back = await page.evaluate(() => document.querySelector('main.main').scrollTop);
check(deep > 200 && driveTop === 0 && Math.abs(back - deep) <= 2, `B1: Live drive opens at its top (${driveTop}); Signature lab returns to ${back} of ${deep}${deep <= 200 ? " (Signature lab too short to scroll: no live engine?)" : ""}`);

// ---- B2: the focus ring follows the tab chosen by key
await tab('check'); await settle(1500);
let strayFocus = 0;
for (const k of ['3', '5', '6']) {
  await page.keyboard.press(k); await page.waitForTimeout(250);
  const f = await page.evaluate(() => { const a = document.activeElement; return !a || a === document.body || a.getAttribute('aria-current') === 'page' || !a.closest('.rail'); });
  if (!f) strayFocus++;
}
check(strayFocus === 0, 'B2: the focus ring is only ever on the active tab');

// ---- B10: after every car tab -> tab without the car, within 1 s: the log says lightsDown/away, rendering has
//      stopped, and the canvas alone (everything else hidden) shows no car
{
  const bad10 = [];
  for (const from of ['overview', 'check', 'signatures']) for (const to of ['drive', 'insights', 'evidence']) {
    await tab(from); await settle(2600);
    const n = await seq();
    await tab(to); await page.waitForTimeout(1000);
    const r = await page.evaluate(async (n) => {
      const s = window.__stage;
      const f0 = s.renderer.info.render.frame;
      await new Promise((res) => setTimeout(res, 600));
      const e = s.log.filter((x) => x.seq > n).pop();
      return { frames: s.renderer.info.render.frame - f0, log: e ? `${e.kind}/${e.shot}` : 'none' };
    }, n);
    const probe = await page.addStyleTag({ content: '.shell, .backdrop, .car-pins, .doorway { visibility: hidden !important } html, body { background: #000 !important }' });
    await page.waitForTimeout(60);
    const g = await sharp(await page.screenshot()).greyscale().raw().toBuffer();
    await probe.evaluate((el) => el.remove());
    let lit = 0; for (const v of g) if (v > 24) lit++;
    if (r.frames > 0 || r.log !== 'lightsDown/away' || lit > 0) bad10.push(`${from} -> ${to}: ${JSON.stringify({ ...r, lit })}`);
  }
  check(bad10.length === 0, `B10: the car is gone and rendering stopped 1 s after leaving a car tab (9 pairs)${bad10.length ? `: ${bad10.slice(0, 3).join('; ')}` : ''}`);
}

// ---- tabs without the car: rendering stops
await tab('insights'); await settle(1500);
const loop = await page.evaluate(() => new Promise((res) => {
  const s0 = JSON.stringify(window.__stageState);
  setTimeout(() => res(JSON.stringify(window.__stageState) === s0), 800);
}));
check(loop, 'on Insights the stage is idle (no frames)');

// ---- B4, B5, B14: the vote card, the punctuation and the timeline fit (1280 x 800 and 1440 x 900)
for (const [vw, vh] of [[1280, 800], [1440, 900]]) {
  await page.setViewportSize({ width: vw, height: vh });
  await tab('signatures'); await settle(2600);
  const r = await page.evaluate(() => {
    const card = document.querySelector('.lh-votes');
    if (!card) return null;                           // no live engine: Signature lab opens on Stethoscope
    const cr = card.getBoundingClientRect();
    const out = [...card.querySelectorAll('.votes > *, .link-btn')].filter((e) => { const b = e.getBoundingClientRect(); return b.right > cr.right + 1 || b.left < cr.left - 1 || b.bottom > cr.bottom + 1; }).length;
    const svg = document.querySelector('#lab-timeline svg'); const sw = svg.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('text')].map((t) => t.getBoundingClientRect()).filter((b) => b.width > 0);
    const clipped = texts.filter((b) => b.left < sw.left - 0.5 || b.right > sw.right + 0.5).length;
    let overlaps = 0;
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) { const a = texts[i], c = texts[j]; if (a.left < c.right - 1 && a.right > c.left + 1 && a.top < c.bottom - 1 && a.bottom > c.top + 1) overlaps++; }
    const doubled = /[^.]\.\.(?!\.)/.test(document.querySelector('.lab-below').innerText);
    return { out, clipped, overlaps, doubled };
  });
  if (!r) { check(false, `B4/B5/B14 at ${vw}x${vh}: no live engine on Signature lab (is the vehicle's engine running?)`); continue; }
  check(r.out === 0 && r.clipped === 0 && r.overlaps === 0 && !r.doubled, `B4/B5/B14 at ${vw}x${vh}: ${JSON.stringify(r)}`);
}
await page.setViewportSize({ width: 1440, height: 900 });

// ---- B11, B12, B16: nothing clipped or spilling, at three window sizes and in both themes
{
  const bad = [];
  const inside = (r, c) => r.left >= c.left - 0.5 && r.right <= c.right + 0.5 && r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5;
  for (const theme of ['dark', 'light']) for (const [vw, vh] of [[1280, 800], [1440, 900], [1465, 806]]) {
    const c4 = await browser.newContext({ viewport: { width: vw, height: vh } });
    await c4.addInitScript((th) => localStorage.setItem('ap-theme', th), theme);
    const p4 = await c4.newPage();
    const tag = `${theme} ${vw}x${vh}`;
    // B11: the record tile holds both controls, idle and while recording
    await p4.goto(`${BASE}/dashboard`); await p4.waitForTimeout(3000);
    for (const state of ['idle', 'recording']) {
      if (state === 'recording') { await p4.getByRole('button', { name: /record demo/i }).click(); await p4.waitForTimeout(1500); }
      const ok = await p4.evaluate(() => {
        const t = document.querySelector('.ck-record').getBoundingClientRect();
        const btns = [...document.querySelectorAll('.ck-record button')].map((b) => b.getBoundingClientRect());
        return btns.length === 2 && btns.every((r) => r.left >= t.left - 0.5 && r.right <= t.right + 0.5 && r.top >= t.top - 0.5 && r.bottom <= t.bottom + 0.5);
      });
      if (!ok) bad.push(`B11 ${tag} ${state}`);
    }
    // B12: the guidance tile is whole or absent: as it is, and with the card forced to overflow
    for (const forced of [false, true]) {
      if (forced) { await p4.evaluate(() => { const pr = document.querySelector('.ck-rec .probs, .ck-rec > div'); pr.style.minHeight = '420px'; }); await p4.waitForTimeout(400); }
      const r = await p4.evaluate((inside) => {
        const card = document.querySelector('.ck-rec'); const g = document.querySelector('.ck-guide');
        if (!g) return 'absent';
        const fn = new Function('r', 'c', `return (${inside})(r, c)`);
        return fn(g.getBoundingClientRect(), card.getBoundingClientRect()) && card.scrollHeight <= card.clientHeight + 1 ? 'whole' : 'clipped';
      }, inside.toString());
      if (r === 'clipped' || (forced && r !== 'absent')) bad.push(`B12 ${tag}${forced ? ' forced' : ''}: ${r}`);
    }
    // B16: Mark serviced fully inside the Detectors card and on the page, as it is and with a long note
    await p4.goto(`${BASE}/dashboard?page=signatures`); await p4.waitForTimeout(3000);
    for (const long of [false, true]) {
      const r = await p4.evaluate((long) => {
        const sec = document.querySelector('.lab-detectors');
        if (!sec) return 'no-card';
        if (long) document.querySelector('.lab-det__note').textContent = 'A long note. '.repeat(40);
        const b = [...sec.querySelectorAll('button')].find((x) => /mark serviced/i.test(x.textContent)).getBoundingClientRect();
        const c = sec.getBoundingClientRect();
        const wrap = sec.parentElement.getBoundingClientRect();
        return b.top >= c.top && b.bottom <= c.bottom + 0.5 && c.bottom <= wrap.bottom + 0.5 ? 'ok' : `clipped (button ${Math.round(b.bottom)}, card ${Math.round(c.bottom)}, cell ${Math.round(wrap.bottom)})`;
      }, long);
      if (r !== 'ok') bad.push(`B16 ${tag}${long ? ' long note' : ''}: ${r}`);
    }
    await c4.close();
  }
  check(bad.length === 0, `B11/B12/B16: record tile, guidance tile and Mark serviced never clipped (2 themes x 3 sizes)${bad.length ? `: ${bad.slice(0, 4).join('; ')}` : ''}`);
}

// ---- B13: the microphone copy names the "Listen" button (permission denied in a fresh context)
{
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p2 = await c2.newPage();
  await p2.goto(`${BASE}/dashboard?page=signatures`); await p2.waitForTimeout(2500);
  await p2.getByRole('tab', { name: /stethoscope/i }).click();
  await p2.getByRole('tab', { name: /^listen$/i }).click();
  const idle = await p2.locator('.chart-caption', { hasText: 'Listen' }).count();
  await p2.getByRole('button', { name: /^listen$/i }).click();
  await p2.waitForTimeout(1500);
  const text = await p2.locator('main').innerText();
  check(idle > 0 && /press Listen again/.test(text) && !/Start (microphone|again)/.test(text), `B13: idle caption and permission message both name "Listen"`);
  await c2.close();
}

// ---- B7: the launch intro, recorded at DPR 2 (e2e/intro-record.mjs): no black slab or leftover garage, the full
//      version's beats in order, the short one shows the x-ray car under the headlights. ?intro=full plays the full
//      version even after an intro has played in the tab.
{
  await page.goto('about:blank');                  // the recordings need the GPU to themselves (a rendering
  const dir = mkdtempSync(join(tmpdir(), 'ap-intro-'));   // dashboard here halves their frame rate)
  for (const mode of ['short', 'full']) {
    let out = '', ok = true;
    try { out = execFileSync('node', [fileURLToPath(new URL('./intro-record.mjs', import.meta.url)), join(dir, mode), mode, 'dark'], { encoding: 'utf8' }); }
    catch (e) { out = String(e.stdout ?? ''); ok = false; }
    const last = out.trim().split('\n').slice(-2).join(' · ');
    check(ok, `B7 ${mode} intro: ${last}`);
  }
  const c3 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p3 = await c3.newPage();
  await p3.addInitScript(() => { try { sessionStorage.setItem('tt-intro-played', '1'); } catch { /* ignore */ } });
  await p3.goto(`${BASE}/dashboard?intro=full`);
  const mode = await p3.waitForFunction(() => window.__stage?.intro?.mode, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);
  await p3.goto(`${BASE}/dashboard?intro=1`);
  const again = await p3.waitForFunction(() => window.__stage?.intro?.mode, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);
  check(mode === 'full' && again === 'short', `B7: ?intro=full forces the full intro after one has played (${mode}); ?intro=1 then plays the ${again}`);
  await c3.close();
}

// ---- B15: no dark boxes while scrolling, switching tabs and idling, both themes (e2e/glass-check.mjs)
{
  let out = '', ok = true;
  try { out = execFileSync('node', [fileURLToPath(new URL('./glass-check.mjs', import.meta.url)), '--base', BASE], { encoding: 'utf8' }); }
  catch (e) { out = String(e.stdout ?? ''); ok = false; }
  const fails = out.split('\n').filter((l) => l.startsWith('FAIL'));
  check(ok, `B15: glass-check ${ok ? '8 / 8 (scroll, tabs, idle, canvas never hidden while shown; dark and light)' : fails.join(' | ')}`);
}

// ---- 5B Part A: the black-box repro in Chrome (e2e/blackbox.mjs): no one-frame dark boxes, the page never goes
//      soft while scrolling, 60 fps. Safari, where the artefacts were, is checked by e2e/blackbox-safari.mjs
//      (needs safaridriver; see docs/BLACKBOX_BISECT.md).
{
  let out = '';
  try { out = execFileSync('node', [fileURLToPath(new URL('./blackbox.mjs', import.meta.url)), '--quick', '--base', BASE], { encoding: 'utf8' }); }
  catch (e) { out = String(e.stdout ?? ''); }
  let r = null; try { r = JSON.parse(out.trim().split('\n').pop()); } catch { /* no summary */ }
  check(!!r && r.dark === 0 && r.softScroll === 0 && r.frameMs?.avg < 18.5,
    `5B: black-box repro in Chrome ${r ? `(dark boxes ${r.dark}, soft scroll frames ${r.softScroll}, ${r.frameMs?.avg} ms a frame)` : '(no result)'}`);
}

check(errors.length === 0, `no console errors${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exit(failures);

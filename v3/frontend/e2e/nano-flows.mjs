// Spec 5F add-on 2 step 5: the intro's flows on real runs (nothing seeked), with their numbers.
//   node e2e/nano-flows.mjs [--car coupe] [--rung critical] [--flows full,short,reduced,fallback,skip] [--video dir]
//     full      the whole run: events and their times, the lowest 1 s average frame rate from the roll-in to 'done',
//               renderer.info.memory at the roll-in's end and 5 s after the hand-off (and a dashboard-only baseline)
//     short     a second visit in the tab (the session flag; dev also ?ignShort=1): its length from the roll-in to 'done'
// --base http://localhost:4173 runs it on the production build (vite preview): the dev hooks are off there, so the eyes
// wait for a real catch (an engine running on the vehicle node) and the colours are the live rung's.
//     reduced   prefers-reduced-motion: no HUD, a 0.3 s cross-fade picture, the cockpit
//     fallback  ?nanoFallbackAt=0.6 (dev): the cubes dropped mid-flip, the scan finishes the swap, the run still ends well
//     skip      Esc during the flip: a 0.25 s cross-fade picture, the cockpit
// Every run checks the end state: html.ign gone, focus on the cockpit's heading, "Dashboard ready", the notification card
// alerting, no console errors. The live feed's car type is rewritten in this browser only (the vehicle node untouched).
import fs from 'node:fs';
import path from 'node:path';
import { launchChromium } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:5173');
const CAR = arg('--car', 'coupe');
const RUNG = arg('--rung', 'critical');
const FLOWS = arg('--flows', 'full,short,reduced,fallback,skip').split(',');
const VIDEO = arg('--video', null);
const OUT = path.resolve(arg('--out', '../docs/5f/nano-flip/step5'));
fs.mkdirSync(OUT, { recursive: true });
const b = await launchChromium();

/** In the page: wrap the intro's events and count frames, from as soon as the intro registers. */
const INSTRUMENT = () => {
  const L = (window.__flow = { events: [], frames: [], fades: 0, mem: {} });
  const mem = () => { const r = window.__stage?.renderer; return r ? { ...r.info.memory, programs: r.info.programs?.length ?? null } : null; };
  const wrap = () => {
    const S = window.__stage?.intro;
    if (!S || S.__wrapped) return !!S;
    const e = S.emit;
    S.emit = (n) => {
      L.events.push([n, performance.now()]);
      if (n === 'rolled') L.mem.rolled = mem();
      if (n === 'done' || n === 'skipped') setTimeout(() => { L.mem.after5s = mem(); }, 5000);
      e?.(n);
    };
    S.__wrapped = true;
    return true;
  };
  const tick = (t) => { wrap(); L.frames.push(t); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList?.contains('ign-fade')) L.fades++; })))
    .observe(document, { childList: true, subtree: true });
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    L.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  } catch { L.gpu = 'unknown'; }
};
const END = () => ({
  ign: document.documentElement.classList.contains('ign'),
  focus: document.activeElement?.matches?.('h1.ck-title') ?? false,
  said: [...document.querySelectorAll('.sr-only[role="status"]')].map((e) => e.textContent).join('|'),
  alert: !!document.querySelector('.nt-card[role="alert"]'),
  card: !!document.querySelector('.nt-card'),
  fadeLeft: document.querySelectorAll('.ign-fade').length,
});

async function run(name, query, { reduced = false, skipAt = null, second = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: reduced ? 'reduce' : 'no-preference',
    ...(VIDEO ? { recordVideo: { dir: path.resolve(VIDEO), size: { width: 1440, height: 900 } } } : {}) });
  const page = await ctx.newPage();
  await page.routeWebSocket(/\/api\/ws\/live/, (ws) => { const s = ws.connectToServer(); s.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${CAR}"`) : m)); ws.onMessage((m) => s.send(m)); });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.addInitScript(INSTRUMENT);
  // --css '<rules>': extra page CSS (dev: what a part of the page costs)
  if (arg('--css', null)) await page.addInitScript((css) => { addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }); }, arg('--css', null));
  // a second visit in this tab (the production build has no ?ignShort): the flag the first run leaves
  if (second) await page.addInitScript(() => { try { sessionStorage.setItem('tt-intro-played', '1'); } catch { /* none */ } });
  // (&debug: the production build exposes the stage to the page's scripts only with it)
  await page.goto(`${BASE}/dashboard?intro=ignition&ignEyes=1&ignRung=${RUNG}&debug${query}`, { waitUntil: 'domcontentloaded' });
  if (skipAt) {
    await page.waitForFunction((ev) => window.__flow?.events.some(([n]) => n === ev), skipAt.event, { timeout: 120000 });
    await page.waitForTimeout(skipAt.ms);
    await page.keyboard.press('Escape');
  }
  await page.waitForFunction(() => window.__flow?.events.some(([n]) => n === 'done' || n === 'skipped'), null, { timeout: 120000 });
  await page.waitForTimeout(5600);
  const L = await page.evaluate(() => window.__flow);
  const end = await page.evaluate(END);
  const video = page.video();
  await ctx.close();
  if (VIDEO && video) fs.renameSync(await video.path(), path.join(path.resolve(VIDEO), `flow-${name}-${CAR}-${RUNG}.webm`));
  const at = (n) => L.events.find(([e]) => e === n)?.[1] ?? null;
  const t0 = at('roll'), tEnd = at('done') ?? at('skipped');
  // the lowest 1 s average frame rate from the roll-in's start to the end (frames counted in sliding 1 s windows)
  const fr = L.frames.filter((t) => t0 != null && t >= t0 && t <= tEnd);
  let lowest = Infinity, lowestAt = null;
  for (let i = 0, j = 0; i < fr.length; i++) {
    while (j < fr.length && fr[j] - fr[i] <= 1000) j++;
    if (fr[fr.length - 1] - fr[i] >= 1000 && j - i - 1 < lowest) { lowest = j - i - 1; lowestAt = +((fr[i] - t0) / 1000).toFixed(2); }
  }
  // frames in each whole second from the roll-in's start, and the longest frame
  const perSecond = [];
  fr.forEach((t) => { const k = Math.floor((t - t0) / 1000); perSecond[k] = (perSecond[k] ?? 0) + 1; });
  const gaps = fr.slice(1).map((t, i) => [t - fr[i], fr[i]]);
  const longest = Math.round(Math.max(0, ...gaps.map((g) => g[0])));
  // the long frames (> 50 ms) and when they start (s from the roll-in's start)
  const hitches = gaps.filter((g) => g[0] > 50).map((g) => `${Math.round(g[0])}ms@${((g[1] - t0) / 1000).toFixed(2)}`).join(' ');
  const rel = (n) => (at(n) != null && t0 != null ? +((at(n) - t0) / 1000).toFixed(2) : null);
  return { flow: name, events: L.events.map(([n]) => n).join(' > '), rolled: rel('rolled'), hud: rel('hud'), handed: rel('handed'),
    end: rel('done') ?? rel('skipped'), fades: L.fades, lowestFps1s: Number.isFinite(lowest) ? lowest : null, lowestAt, perSecond: perSecond.join(' '),
    longestFrameMs: longest, hitches, ...end,
    mem: L.mem, gpu: L.gpu, errors: errors.length, firstError: errors[0] ?? null };
}

const results = [];
for (const f of FLOWS) {
  if (f === 'full') results.push(await run('full', '&ignShort=0'));
  if (f === 'short') results.push(await run('short', '&ignShort=1', { second: true }));
  if (f === 'reduced') results.push(await run('reduced', '', { reduced: true }));
  if (f === 'fallback') results.push(await run('fallback', '&ignShort=0&nanoFallbackAt=0.6'));
  if (f === 'skip') results.push(await run('skip', '&ignShort=0', { skipAt: { event: 'hud', ms: 1500 } }));
}
// the dashboard alone, for the memory baseline
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.routeWebSocket(/\/api\/ws\/live/, (ws) => { const s = ws.connectToServer(); s.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${CAR}"`) : m)); ws.onMessage((m) => s.send(m)); });
  await page.goto(`${BASE}/dashboard?debug`, { waitUntil: 'domcontentloaded' });
  // (the car built and its outlines in: the dev hook; the production build has none, so a few seconds more)
  await page.waitForFunction(() => window.__stage?.renderer, null, { timeout: 120000 });
  await page.waitForFunction(() => !window.__stage.debug || window.__stage.debug.car()?.built?.phase2At > 0, null, { timeout: 120000 });
  await page.waitForTimeout(8000);
  results.push({ flow: 'dashboard only', mem: { after5s: await page.evaluate(() => { const r = window.__stage.renderer; return { ...r.info.memory, programs: r.info.programs?.length ?? null }; }) } });
  await ctx.close();
}
for (const r of results) console.log(JSON.stringify(r));
fs.writeFileSync(path.join(OUT, `flows-${CAR}-${RUNG}.json`), JSON.stringify(results, null, 1));
await b.close();

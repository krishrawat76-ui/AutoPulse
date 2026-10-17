// TorqueTwin v4 launch-intro checks (spec 02 §8) against the dev server:
//   node e2e/intro-check.mjs [--base http://localhost:5173] [--shots <dir>]
// - "Dashboard" in the nav, clicked from the middle of the landing, plays the exit and the dashboard intro
// - the landing's last dots and the dashboard's first dots are the same pixels (± 2 px), 1440x900 and 1280x800
// - full intro: click -> cockpit (D6) within 6.5 s; the second launch in the session is the short one (<= 1.8 s)
// - Esc skips; reduced motion fades straight in; ?intro=1 leaves the address; Back restores a working landing
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const SHOTS = arg('shots', null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

// record the stage's intro events with their wall-clock times (window.__stage exists on the dev server)
const recorder = () => {
  window.__ev = [];
  setInterval(() => {
    const s = window.__stage;
    if (s?.intro && !s.intro.__w) {
      const e = s.intro.emit;
      s.intro.emit = (n) => { window.__ev.push([n, Date.now()]); e(n); };
      s.intro.__w = 1;
    }
  }, 2);
};
const waitEvent = (page, name, timeout = 15000) => page.waitForFunction((n) => window.__ev?.some((e) => e[0] === n), name, { timeout })
  .catch(async (e) => {                              // say what the intro did instead
    const seen = await page.evaluate(() => ({ ev: window.__ev, url: location.href, intro: !!window.__stage?.intro, cls: document.documentElement.className })).catch(() => null);
    throw new Error(`no '${name}' event within ${timeout} ms: ${JSON.stringify(seen)}`, { cause: e });
  });
const eventAt = (page, name) => page.evaluate((n) => window.__ev.find((e) => e[0] === n)?.[1], name);

async function launchFromLanding(page, { scrollTo = 0.45 } = {}) {
  await page.goto(`${BASE}/`);
  await page.waitForFunction(() => !document.documentElement.classList.contains('is-loading'), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.evaluate((f) => window.scrollTo(0, document.documentElement.scrollHeight * f), scrollTo);
  await page.waitForTimeout(1200);
  // the landing's dots, measured at the moment they are drawn on top (0.6 s into the exit)
  // their positions are fixed when the layer is created (they fade in on top from 0.6 s)
  const dots = page.waitForFunction(() => {
    const d = [...document.querySelectorAll('.tt-exit-dots i')];
    return d.length === 2 ? d.map((i) => { const r = i.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }) : null;
  }, null, { timeout: 5000, polling: 'raf' }).then((h) => h.jsonValue()).catch(() => null);
  const clickedAt = Date.now();
  await page.locator('a.tt-navlink[href="/dashboard"]').first().click();
  return { clickedAt, landingDots: await dots };
}

for (const [W, H] of [[1440, 900], [1280, 800]]) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(recorder);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${e} @ ${page.url()} ${(e.stack ?? '').split('\n').slice(1, 4).join(' ')}`));

  // ---- first launch: full intro, from the middle of the page, through the nav link
  const { clickedAt, landingDots } = await launchFromLanding(page);
  await page.waitForURL(/\/dashboard/, { timeout: 5000 });
  const veil = await page.evaluate(() => [...document.querySelectorAll('#intro-veil .dot')].map((i) => { const r = i.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }));
  const dd = landingDots && veil.length === 2 ? Math.max(...landingDots.flatMap((p, i) => [Math.abs(p[0] - veil[i][0]), Math.abs(p[1] - veil[i][1])])) : Infinity;
  check(dd <= 2, `${W}x${H}: the dashboard's first dots sit on the landing's last dots (${Number.isFinite(dd) ? dd.toFixed(2) : 'n/a'} px)`);
  await waitEvent(page, 'lamps');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${W}-lamps.png`) });
  await waitEvent(page, 'scan', 15000);
  const memDuring = await page.evaluate(() => ({ ...window.__stage.renderer.info.memory }));
  await waitEvent(page, 'done', 20000);
  const short = await page.evaluate(() => window.__ev.some((e) => e[0] === 'short'));
  const total = (await eventAt(page, 'done')) - clickedAt;          // the cockpit is usable at the end of D6
  check(!short && total <= 6500, `${W}x${H}: full intro, click -> usable cockpit in ${(total / 1000).toFixed(2)} s (cap 6.5 s)${short ? ' — fell back to the short version' : ''}`);
  await page.waitForTimeout(300);
  check(!/[?&]intro=1/.test(page.url()), `${W}x${H}: ?intro=1 is gone from the address after the intro`);
  const memAfter = await page.evaluate(() => ({ ...window.__stage.renderer.info.memory }));
  check(memAfter.textures < memDuring.textures && memAfter.geometries < memDuring.geometries,
    `${W}x${H}: the painted car is freed after the intro (GPU textures ${memDuring.textures} -> ${memAfter.textures}, geometries ${memDuring.geometries} -> ${memAfter.geometries})`);
  const shell = await page.evaluate(() => getComputedStyle(document.querySelector('.shell')).opacity);
  check(shell === '1', `${W}x${H}: the cockpit is visible after the intro`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${W}-cockpit.png`) });

  // ---- Back to the landing: it works again (no stuck exit)
  await page.goBack();
  await page.waitForTimeout(1500);
  const landing = await page.evaluate(() => ({ exiting: document.documentElement.classList.contains('tt-exiting'),
    overflow: document.documentElement.style.overflow, dots: document.querySelectorAll('.tt-exit-dots').length,
    main: getComputedStyle(document.querySelector('.tt-main')).opacity }));
  check(!landing.exiting && !landing.overflow && landing.dots === 0 && landing.main === '1', `${W}x${H}: Back restores a working landing ${JSON.stringify(landing)}`);

  // ---- second launch in the session: the short version
  const second = await launchFromLanding(page, { scrollTo: 0.1 });
  await page.waitForURL(/\/dashboard/, { timeout: 5000 });
  await waitEvent(page, 'done', 15000);
  const start = await eventAt(page, 'start');
  const done = await eventAt(page, 'done');
  check(done - start <= 1800, `${W}x${H}: second launch is the short intro (${((done - start) / 1000).toFixed(2)} s, <= 1.8 s; click -> done ${((done - second.clickedAt) / 1000).toFixed(2)} s)`);

  // ---- skip with Esc
  await page.evaluate(() => sessionStorage.removeItem('tt-intro-played'));
  await page.goto(`${BASE}/dashboard?intro=1`);
  await waitEvent(page, 'lamps');
  await page.waitForTimeout(800);
  const skipAt = Date.now();
  await page.keyboard.press('Escape');
  await waitEvent(page, 'skipped', 3000).catch(() => {});
  const skipped = await eventAt(page, 'skipped');
  await page.waitForTimeout(450);
  const vis = await page.evaluate(() => getComputedStyle(document.querySelector('.shell')).opacity);
  check(skipped && skipped - skipAt < 600 && vis === '1', `${W}x${H}: Esc skips to the cockpit (${skipped ? skipped - skipAt : '—'} ms)`);

  // ---- a direct visit has no intro
  await page.goto(`${BASE}/dashboard`);
  await page.waitForTimeout(800);
  const direct = await page.evaluate(() => ({ veil: !!document.getElementById('intro-veil'), running: document.documentElement.classList.contains('intro-running') }));
  check(!direct.veil && !direct.running, `${W}x${H}: /dashboard without ?intro=1 plays no intro`);

  check(errors.length === 0, `${W}x${H}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await browser.close();
}

// ---- reduced motion: black, then the cockpit fades in; no flight
{
  const browser = await chromium.launch({ channel: 'chrome' });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/dashboard?intro=1`);
  await page.waitForTimeout(700);
  const st = await page.evaluate(() => ({ veil: !!document.getElementById('intro-veil'), running: document.documentElement.classList.contains('intro-running'),
    shell: getComputedStyle(document.querySelector('.shell')).opacity, url: location.search }));
  check(!st.veil && !st.running && st.shell === '1' && !/intro=1/.test(st.url), `reduced motion: the cockpit fades straight in ${JSON.stringify(st)}`);
  await browser.close();
}

console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exit(failures);

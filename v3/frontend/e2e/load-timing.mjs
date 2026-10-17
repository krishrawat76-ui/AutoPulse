// Car load timing (v4 bug B6): cold (cache disabled) and warm loads of /dashboard, on the dev server (:5173) and
// in single-port mode (:8000, the built frontend). Prints each mark from src/lib/timing.js relative to
// DOMContentLoaded, and the GLB requests (how many, and when the first started).
//   node e2e/load-timing.mjs [--runs 3] [--page overview] [--throttle]
// --throttle: 4x CPU slowdown and a 40 Mbit/s, 20 ms link (closer to a MacBook Air on Wi-Fi than localhost on an M4).
// Also measures the hitch of a re-style (a theme switch rebuilds the car the same way a zone change does):
// the longest main-thread task in the second after it.
import { chromium } from 'playwright';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const RUNS = Number(arg('runs', 3));
const PAGE = arg('page', 'overview');
const SERVERS = [['dev', 'http://localhost:5173'], ['single-port', 'http://localhost:8000']];
const THROTTLE = process.argv.includes('--throttle');
const KEYS = ['ws', 'glbStart', 'glbFetched', 'glbParsed', 'built', 'visible', 'full'];

async function once(browser, base, cold) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: cold });
  if (THROTTLE) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 40e6 / 8, uploadThroughput: 10e6 / 8 });
  }
  await page.addInitScript(() => {
    window.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true });
  });
  if (!cold) { await page.goto(`${base}/dashboard?page=${PAGE}`); await page.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {}); }
  await page.goto(`${base}/dashboard?page=${PAGE}`);
  await page.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {});
  const r = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const dcl = nav.domContentLoadedEventEnd;
    const glbs = performance.getEntriesByType('resource').filter((e) => e.name.endsWith('.glb'))
      .map((e) => ({ url: new URL(e.name).pathname, start: Math.round(e.startTime - dcl), end: Math.round(e.responseEnd - dcl), kb: Math.round((e.transferSize || e.encodedBodySize) / 1000) }));
    const t = Object.fromEntries(Object.entries(window.__apTiming ?? {}).map(([k, v]) => [k, Math.round(v - dcl)]));
    return { t, glbs, dcl: Math.round(dcl) };
  });
  // the re-style hitch: switch theme, take the longest task in the next second
  const t0 = await page.evaluate(() => { const t = performance.now(); document.querySelector('button[aria-label$="theme"]').click(); return t; });
  await page.waitForTimeout(1200);
  r.hitch = await page.evaluate((t) => Math.round(Math.max(0, ...window.__long.filter(([s]) => s >= t).map(([, d]) => d))), t0);
  await ctx.close();
  return r;
}

const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const browser = await chromium.launch({ channel: 'chrome' });
console.log(`| server | load | ${KEYS.join(' | ')} | re-style hitch | GLB requests (first start) |`);
console.log(`|${'---|'.repeat(KEYS.length + 4)}`);
for (const [name, base] of SERVERS) {
  for (const cold of [true, false]) {
    const rs = [];
    for (let i = 0; i < RUNS; i++) rs.push(await once(browser, base, cold));
    const cells = KEYS.map((k) => { const m = median(rs.map((r) => r.t[k])); return m == null ? '—' : `${m}`; });
    const g = rs[rs.length - 1].glbs;
    console.log(`| ${name} | ${cold ? 'cold' : 'warm'} | ${cells.join(' | ')} | ${median(rs.map((r) => r.hitch))} | ${g.length}: ${g.map((x) => `${x.url} @${x.start} (${x.kb} kB)`).join(', ')} |`);
  }
}
await browser.close();
console.log(`(median of ${RUNS} runs, ms from DOMContentLoaded; page=${PAGE}${THROTTLE ? '; throttled: 4x CPU, 40 Mbit/s' : ''})`);

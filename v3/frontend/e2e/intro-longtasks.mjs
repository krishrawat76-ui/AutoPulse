// Spec 5M step 4: what the ignition intro's long tasks (> 50 ms) are. Samples the V8 profiler through the intro and, for
// each long task, adds up the self time of the functions sampled inside it (and the frames per second, to see the lowest).
//   node e2e/intro-longtasks.mjs [--base http://localhost:4173] [--secs 14] [--top 12] [--qs nofrost]
//     [--path '/dashboard.html?page=overview&intro=0'] [--notify]   any page instead of the intro; --notify loops an alarm
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:4173');
const SECS = Number(arg('secs', 14));
const TOP = Number(arg('top', 12));

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => {
  window.__lt = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ s: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true });
  window.__fps = []; let last = 0;
  const f = (t) => { if (last) window.__fps.push([t, t - last]); last = t; requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
const p = await ctx.newPage();
const mock = await mockLive(p, {});
await p.bringToFront();
const cdp = await ctx.newCDPSession(p);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
await cdp.send('Profiler.start');
const navStart = Date.now();
const PATH = arg('path', '/dashboard.html?intro=ignition');
await p.goto(`${BASE}${PATH}&debug${arg('qs', '') ? `&${arg('qs')}` : ''}`);
if (process.argv.includes('--notify')) { await p.waitForTimeout(4000); mock.loopAlerts(2500); }
await p.waitForTimeout(SECS * 1000);
const { profile } = await cdp.send('Profiler.stop');
const { lt, fps, origin } = await p.evaluate(() => ({ lt: window.__lt, fps: window.__fps, origin: performance.timeOrigin }));

// profile sample times are in µs on the same monotonic clock as performance.now() * 1000 + timeOrigin offset; align on
// the profile's startTime and the page's timeOrigin
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const label = (n) => { const cf = n.callFrame; const file = (cf.url || '').split('/').pop().split('?')[0]; return `${cf.functionName || '(anon)'} ${file}:${cf.lineNumber + 1}`; };
const times = []; let t = profile.startTime;
for (const d of profile.timeDeltas) { t += d; times.push(t); }
// the page clock (ms since timeOrigin) of profile time x (µs): x/1000 - (timeOrigin - profile clock zero). Chrome's
// profile clock is the same monotonic base as performance.timeOrigin's (TimeTicks); estimate the offset from the first
// sample against navigation: use the samples' range to map onto [0, SECS*1000]
const pageMs = (x) => (x - profile.startTime) / 1000 - (performance.timeOrigin ? 0 : 0);
const offset = (origin - navStart);               // ms: page origin after we started the profiler (roughly navigation)
console.log(`long tasks: ${lt.length}${lt.length ? `, max ${Math.max(...lt.map((x) => x.d)).toFixed(0)} ms` : ''}`);
// lowest 1 s of fps
const perSec = new Map(); for (const [tt] of fps) { const k = Math.floor(tt / 1000); perSec.set(k, (perSec.get(k) ?? 0) + 1); }
const secsList = [...perSec].sort((a, b) => a[0] - b[0]).slice(1, -1);
console.log(`fps per second: ${secsList.map(([k, n]) => `${k}s:${n}`).join(' ')}`);
for (const task of lt.sort((a, b) => b.d - a.d)) {
  const self = new Map(); let n = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const ms = pageMs(times[i]) - offset;
    if (ms < task.s || ms > task.s + task.d) continue;
    n++;
    const node = byId.get(profile.samples[i]);
    const k = label(node);
    self.set(k, (self.get(k) ?? 0) + 1);
  }
  console.log(`\n${task.d.toFixed(0)} ms at ${(task.s / 1000).toFixed(2)} s (${n} samples):`);
  for (const [k, c] of [...self].sort((a, b) => b[1] - a[1]).slice(0, TOP)) console.log(`  ${(c * 0.25).toFixed(1).padStart(6)} ms  ${k}`);
}
await browser.close();
process.exit(0);

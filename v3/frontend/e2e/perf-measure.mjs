// Spec 5M §0: the measurement matrix, in real Chrome (a visible window, GPU on) on this Mac. One fresh browser per run,
// the mock live socket (e2e/mock-live.mjs) for the data, the ?perf=1 overlay (src/lib/perfOverlay.js) for the frame
// numbers. For each run it records:
//   fps, average / p95 frame time, long tasks          from window.__perf (rAF sampler, PerformanceObserver)
//   stage draws per second, calls and triangles         from renderer.info, via the overlay
//   elements with backdrop-filter / an SVG filter       from the overlay
//   CPU % of Chrome's renderer, GPU process and the rest  Δ(CPU time) ÷ wall time from `ps` (Chrome's Task Manager measure:
//                                                       100 % = one core)
//   GPU utilisation (whole machine)                     ioreg "Device Utilization %", sampled each second; the idle
//                                                       baseline is sampled during the cool-down before the run
//   power source and thermal state                      pmset
//
//   npx vite preview --port 4173 --strictPort &       (after npm run build)
//   node e2e/perf-measure.mjs --label baseline [--only cockpit,lab] [--secs 15] [--pause 20] [--trace] [--dev http://localhost:5173]
// Output: ../docs/5m/measure/<label>/<run>.json, summary.json and table.md. The trace (--trace) goes to --trace-dir
// (default: the system temp dir), it's too big to commit; e2e/perf-trace-summary.mjs reduces it.
import { exec, execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const sh = promisify(exec);
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const has = (name) => process.argv.includes(`--${name}`);
const BASE = arg('base', 'http://localhost:4173');
const DEV = arg('dev', null);
const LABEL = arg('label', 'baseline');
const SECS = Number(arg('secs', 15));
const PAUSE = Number(arg('pause', 20));
const ONLY = arg('only', null)?.split(',');
const OUT = resolve(arg('out', join(import.meta.dirname, '../../docs/5m/measure')), LABEL);
const TRACE_DIR = arg('trace-dir', tmpdir());
const IDLE_WAIT = has('idle-wait');
// --real: no mock socket, the page's own live data (step 6: ./run.command demo on :8000, a knock injected on the vehicle)
const REAL = has('real');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FLAGS = ['', 'glass=solid', 'noblur', 'nostage', 'noisland', 'nonotif', 'noblobs'];
const dash = (qs) => `/dashboard.html?${qs}&perf=1&debug`;
const RUNS = [
  // idle: measured once the stage has stopped drawing (5M step 2: the idle motion stops 30 s after the last input), at
  // most 45 s after load; 'turning' is the first seconds after load, with the turntable still going
  ...(has('turning') ? [{ id: 'cockpit-turning', group: 'turning', scenario: 'Cockpit, turntable turning', flag: 'none', path: dash('page=overview&intro=0'), turning: true }] : []),
  ...FLAGS.map((f) => ({ id: `cockpit${f ? `-${f.replace('=', '-')}` : ''}`, group: 'cockpit', scenario: 'Cockpit idle', flag: f || 'none', path: dash(`page=overview&intro=0${f ? `&${f}` : ''}`) })),
  ...FLAGS.map((f) => ({ id: `lab${f ? `-${f.replace('=', '-')}` : ''}`, group: 'lab', scenario: 'Signature lab idle', flag: f || 'none', path: dash(`page=signatures&intro=0${f ? `&${f}` : ''}`) })),
  { id: 'lab-knock', group: 'knock', scenario: 'Signature lab, knock', flag: 'none', path: dash('page=signatures&intro=0'), fault: 'knock' },
  { id: 'notify', group: 'notify', scenario: 'Notification card animating', flag: 'none', path: dash('page=overview&intro=0'), loop: 2500 },
  { id: 'intro', group: 'intro', scenario: 'Ignition intro + nano flip', flag: 'none', path: dash('intro=ignition'), intro: true },
  { id: 'landing', group: 'landing', scenario: 'Landing page scroll', flag: 'none', path: '/?perf=1&debug', landing: true },
  // §3 "interacting": tab switches between the Cockpit and the Signature lab every ~3 s, the pointer moving over the
  // page (hover on the charts, the pins, the cards) in between
  { id: 'interact', group: 'interact', scenario: 'Interacting (tabs, hover)', flag: 'none', path: dash('page=overview&intro=0'), interact: true },
  // --custom "id=qs;id=qs": extra Cockpit-idle runs with any query string (bisecting); 'nooverlay' in qs drops ?perf=1
  // (then only the CPU and GPU numbers are recorded: the overlay's own cost is ruled out)
  ...(arg('custom', '') ? arg('custom').split(';').map((x) => {
    // tokens: 'notify' (the looping alarm), 'knock' (the lab with a knock), 'turning' (the first seconds, turntable going), 'lab',
    // 'nooverlay'; the rest is the query string
    const cut = x.indexOf('=');                      // the id ends at the first '=' (the query string may have its own)
    const id = cut < 0 ? x : x.slice(0, cut), qs = cut < 0 ? '' : x.slice(cut + 1);
    const toks = qs.split('&').filter(Boolean);
    const bare = toks.includes('nooverlay'), notify = toks.includes('notify'), knock = toks.includes('knock'), turning = toks.includes('turning');
    const lab = toks.includes('lab');                // the Signature lab idle instead of the Cockpit
    const q = toks.filter((y) => !['nooverlay', 'notify', 'knock', 'turning', 'lab'].includes(y)).join('&');
    const page = knock || lab ? 'signatures' : 'overview';
    const what = notify ? 'Notification card animating' : knock ? 'Signature lab, knock' : turning ? 'Cockpit, turntable turning' : lab ? 'Signature lab idle' : 'Cockpit idle';
    return { id, group: 'custom', scenario: `${what} · ${q || 'baseline'}${bare ? ' · no overlay' : ''}`, flag: q || 'none', bare,
      loop: notify ? 2500 : undefined, fault: knock ? 'knock' : undefined, turning: turning || undefined,
      path: bare ? `/dashboard.html?page=${page}&intro=0&debug${q ? `&${q}` : ''}` : dash(`page=${page}&intro=0${q ? `&${q}` : ''}`) };
  }) : []),
  ...(DEV ? [{ id: 'cockpit-dev', group: 'dev', scenario: 'Cockpit idle (dev server)', flag: 'none', base: DEV, path: '/dashboard?page=overview&intro=0&perf=1' }] : []),
  // --only: a group or an id; '=id' matches that id alone (the group 'lab' and the run 'lab' share a name)
].filter((r) => !ONLY || ONLY.includes(r.group) || ONLY.includes(r.id) || ONLY.includes(`=${r.id}`));

// ---- machine probes -------------------------------------------------------------------------------------------------
const cpuSecs = (t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0);   // ps TIME: [[h:]m]:ss.cc

async function chromeTree(roots) {
  const { stdout } = await sh('ps -Ao pid=,ppid=,time=,command=', { maxBuffer: 1 << 24 });
  const all = new Map();
  for (const line of stdout.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
    if (m) all.set(+m[1], { pid: +m[1], ppid: +m[2], cpu: cpuSecs(m[3]), cmd: m[4] });
  }
  const tree = new Map();
  const add = (pid) => { const p = all.get(pid); if (!p || tree.has(pid)) return; tree.set(pid, p); for (const q of all.values()) if (q.ppid === pid) add(q.pid); };
  for (const r of [].concat(roots)) add(r);
  return tree;
}
/** Chrome's main process for this run: Playwright gives each launch a throwaway profile dir; the main process is the one
 *  carrying it without a --type= (helpers have one). New since `before`, so a leftover window can't be picked up. */
async function chromeRoots() {
  const { stdout } = await sh('ps -Ao pid=,command=', { maxBuffer: 1 << 24 });
  return stdout.split('\n').map((l) => l.trim().match(/^(\d+)\s+(.*)$/)).filter((m) => m && m[2].includes('playwright_chromiumdev_profile') && !m[2].includes('--type='))
    .map((m) => +m[1]);
}

const kind = (cmd) => (cmd.includes('--type=gpu-process') ? 'gpu' : cmd.includes('--type=renderer') ? 'renderer' : cmd.includes('--type=') ? 'utility' : 'browser');

function cpuDelta(a, b, secs) {
  if (process.env.PERF_DEBUG) for (const [pid, p] of b) console.log('  ', pid, p.ppid, kind(p.cmd), (a.get(pid)?.cpu ?? 'new'), '->', p.cpu);
  const out = { renderer: 0, gpu: 0, browser: 0, utility: 0 };
  for (const [pid, p] of b) {
    const before = a.get(pid)?.cpu ?? 0;
    out[kind(p.cmd)] += Math.max(0, p.cpu - before);
  }
  const pct = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, +((100 * v) / secs).toFixed(1)]));
  pct.total = +Object.values(pct).reduce((x, y) => x + y, 0).toFixed(1);
  return pct;
}

function gpuSampler() {
  const xs = [];
  let stop = false;
  (async () => {
    while (!stop) {
      try {
        const { stdout } = await sh('ioreg -r -d 1 -w 0 -c IOAccelerator');
        const m = stdout.match(/"Device Utilization %"=(\d+)/);
        if (m) xs.push(+m[1]);
      } catch { /* no reading */ }
      await sleep(1000);
    }
  })();
  return { stop() { stop = true; return xs; } };
}
const mean = (xs) => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : null);
const power = () => { try { return execSync('pmset -g batt').toString().split('\n').slice(0, 2).join(' ').replace(/\s+/g, ' ').trim(); } catch { return '?'; } };
const therm = () => { try { return execSync('pmset -g therm').toString().replace(/\s+/g, ' ').trim(); } catch { return '?'; } };

// ---- one run --------------------------------------------------------------------------------------------------------
async function run(r, { trace = false } = {}) {
  const base = r.base ?? BASE;
  const known = new Set(await chromeRoots());
  const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows', '--enable-precise-memory-info', '--window-position=0,0'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  try {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    const mock = r.landing || REAL ? null : await mockLive(page, { fault: r.fault ?? null });
    // every main process new since the launch (normally one); their trees together are this run's Chrome
    const rootPid = (await chromeRoots()).filter((p) => !known.has(p));
    if (!rootPid.length) throw new Error('could not find the Chrome main process');
    return await measure(r, { browser, page, mock, rootPid, base, errors, trace });
  } finally {
    await browser.close().catch(() => {});
  }
}

async function measure(r, { browser, page, mock, rootPid, base, errors, trace }) {
  const out = { id: r.id, scenario: r.scenario, flag: r.flag, url: base + r.path, label: LABEL, at: new Date().toISOString(), power: power() };

  await page.bringToFront();   // a focused window: the stage stops its idle motion in a blurred one (5M step 2)
  await page.goto(base + r.path, { waitUntil: 'domcontentloaded' });
  if (r.bare) {
    // no overlay: settle, then CPU and GPU only
    out.ready = await page.waitForFunction((car) => (car ? window.__apTiming?.full : window.__apTiming?.ws), !r.path.includes('nostage'), { timeout: 30000 }).then(() => true, () => false);
    await sleep(r.path.includes('nostage') ? 3000 : 40000);   // with the car: until its idle motion has stopped (30 s + ease)
    const before = await chromeTree(rootPid);
    const gpu = gpuSampler();
    const t0 = Date.now();
    await sleep(SECS * 1000);
    out.cpu = cpuDelta(before, await chromeTree(rootPid), (Date.now() - t0) / 1000);
    out.gpuUtil = { samples: gpu.stop() };
    out.perf = null;
    out.therm = therm();
    out.errors = errors;
    return out;
  }
  await page.waitForFunction(() => !!window.__perf, null, { timeout: 15000 });
  out.webgl = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'none';
  });

  if (r.intro) {
    // the intro starts at load: measure from now until it hands off (html.ign gone) + 1 s, at most 40 s
    await page.evaluate(() => window.__perf.reset());
    const before = await chromeTree(rootPid);
    const gpu = gpuSampler();
    const t0 = Date.now();
    const mem = [];
    let sawIgn = false, handoff = null;
    while (Date.now() - t0 < 40000) {
      const s = await page.evaluate(() => ({ ign: document.documentElement.classList.contains('ign'), m: window.__perf.glMemory()[0] ?? null }));
      if (s.ign) sawIgn = true;
      mem.push({ t: Date.now() - t0, ign: s.ign, ...s.m });
      if (sawIgn && !s.ign && handoff == null) handoff = Date.now() - t0;
      if (handoff != null && Date.now() - t0 > handoff + 1000) break;
      await sleep(250);
    }
    const secs = (Date.now() - t0) / 1000;
    out.perf = await page.evaluate(() => window.__perf.snapshot());
    out.cpu = cpuDelta(before, await chromeTree(rootPid), secs);
    out.gpuUtil = { samples: gpu.stop() };
    await sleep(4000);   // 5 s after the hand-off
    const after = await page.evaluate(() => window.__perf.glMemory()[0] ?? null);
    const peak = mem.reduce((p, x) => ((x.geometries ?? 0) + (x.textures ?? 0) > (p.geometries ?? 0) + (p.textures ?? 0) ? x : p), {});
    out.intro = { sawIgn, handoffMs: handoff, durationS: +secs.toFixed(1), memory: { start: mem[0], peak, after5s: after } };
  } else {
    if (r.landing) {
      await page.waitForFunction(() => !!window.__tt, null, { timeout: 20000 }).catch(() => {});
      await sleep(4000);
    } else {
      const needCar = !r.path.includes('nostage');
      out.ready = await page.waitForFunction((car) => (car ? window.__apTiming?.full : window.__apTiming?.ws), needCar, { timeout: 30000 }).then(() => true, () => false);
      await sleep(3000);
      // idle scenarios: wait for the stage to rest (no draw for 1.5 s), so "idle" means idle; before step 2 it never rested
      if (IDLE_WAIT && needCar && !r.turning && !r.loop && !r.fault && !r.interact) {
        const t = Date.now();
        out.restWaitS = await page.waitForFunction(() => window.__perf.sinceDraw() > 1500, null, { timeout: 45000, polling: 500 })
          .then(() => +((Date.now() - t) / 1000).toFixed(1), () => null);
      }
    }
    if (r.loop) mock.loopAlerts(r.loop);
    if (trace) await browser.startTracing(page, {
      path: join(TRACE_DIR, `5m-trace-${LABEL}-${r.id}.json`), screenshots: true,
      categories: ['-*', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame',
        'toplevel', 'v8.execute', 'blink.user_timing', 'latencyInfo', 'disabled-by-default-devtools.screenshot', 'gpu', 'viz', 'cc'],
    });
    const before = await chromeTree(rootPid);
    await page.evaluate(() => window.__perf.reset());
    const gpu = gpuSampler();
    const t0 = Date.now();
    if (r.landing) {
      // a scripted read: wheel down for half the window, back up for the rest
      const half = (SECS * 1000) / 2;
      while (Date.now() - t0 < SECS * 1000) { await page.mouse.wheel(0, Date.now() - t0 < half ? 220 : -220); await sleep(100); }
    } else if (r.interact) {
      const tabs = ['Signature lab', 'Cockpit'];
      let k = 0;
      while (Date.now() - t0 < SECS * 1000) {
        await page.click(`.rail nav button[aria-label="${tabs[k++ % 2]}"]`).catch(() => {});
        const t1 = Date.now();
        while (Date.now() - t1 < 2500 && Date.now() - t0 < SECS * 1000) {
          await page.mouse.move(380 + Math.random() * 1000, 140 + Math.random() * 700, { steps: 5 });
          await sleep(60);
        }
      }
    } else {
      await sleep((trace ? 10 : SECS) * 1000);
    }
    const secs = (Date.now() - t0) / 1000;
    out.perf = await page.evaluate(() => window.__perf.snapshot());
    out.cpu = cpuDelta(before, await chromeTree(rootPid), secs);
    out.gpuUtil = { samples: gpu.stop() };
    if (trace) { await browser.stopTracing(); out.trace = join(TRACE_DIR, `5m-trace-${LABEL}-${r.id}.json`); }
  }
  out.therm = therm();
  out.errors = errors;
  // a page that draws but reads almost no CPU means the sampling missed its processes (seen once or twice): say so
  const draws = out.perf?.gl?.[0]?.drawsPerSec ?? 0;
  if (out.cpu && draws > 10 && out.cpu.renderer < 3) out.cpuSuspect = true;
  return out;
}

// ---- the matrix -----------------------------------------------------------------------------------------------------
mkdirSync(OUT, { recursive: true });
const est = RUNS.length * (SECS + PAUSE + 12) + (has('trace') ? 45 : 0);
console.log(`[5m] ${RUNS.length} runs × (${SECS} s + ${PAUSE} s pause + ~12 s load)${has('trace') ? ' + trace' : ''} ≈ ${Math.round(est / 60)} min · ${LABEL} → ${OUT}`);
console.log(`[5m] ${power()}`);

const results = [];
let baseline = gpuSampler();
await sleep(5000);
for (const [i, r] of RUNS.entries()) {
  const idle = mean(baseline.stop());
  process.stdout.write(`[5m] ${i + 1}/${RUNS.length} ${r.id} … `);
  let res;
  try { res = await run(r); } catch (e) { res = { id: r.id, scenario: r.scenario, flag: r.flag, error: String(e.message).slice(0, 300) }; }
  if (res.gpuUtil) Object.assign(res.gpuUtil, { avg: mean(res.gpuUtil.samples), max: Math.max(...res.gpuUtil.samples, 0), idleBaseline: idle });
  results.push(res);
  writeFileSync(join(OUT, `${r.id}.json`), JSON.stringify(res, null, 1));
  const f = res.perf?.frames;
  console.log(res.error ? `ERROR ${res.error}` : !f ? `CPU r ${res.cpu.renderer}% gpu ${res.cpu.gpu}% · GPU ${res.gpuUtil.avg}% (idle ${idle}%) (no overlay)` : `fps ${f.fps.toFixed(1)} p95 ${f.p95Ms.toFixed(1)} ms · CPU r ${res.cpu.renderer}% gpu ${res.cpu.gpu}% · GPU ${res.gpuUtil.avg}% (idle ${idle}%) · draws/s ${res.perf.gl[0]?.drawsPerSec ?? '-'}`);
  // cool down; the idle GPU baseline for the next run is the last 8 s of the pause (the closed window's tail is gone)
  await sleep(Math.max(0, PAUSE - 8) * 1000);
  baseline = gpuSampler();
  await sleep(Math.min(PAUSE, 8) * 1000);
}
if (has('trace')) {
  const idle = mean(baseline.stop());
  process.stdout.write('[5m] trace: Cockpit idle, 10 s … ');
  const res = await run(RUNS.find((r) => r.id === 'cockpit') ?? RUNS[0], { trace: true });
  res.id = 'trace-cockpit';
  if (res.gpuUtil) Object.assign(res.gpuUtil, { avg: mean(res.gpuUtil.samples), idleBaseline: idle });
  writeFileSync(join(OUT, 'trace-cockpit.json'), JSON.stringify(res, null, 1));
  console.log(res.trace);
} else baseline.stop();

// ---- table ----------------------------------------------------------------------------------------------------------
const row = (x) => {
  if (x.error) return `| ${x.scenario} | ${x.flag} | error: ${x.error} |||||||||`;
  if (!x.perf) return `| ${x.scenario} | ${x.flag} | - | - | - | ${x.cpu.renderer} | ${x.cpu.gpu} | ${x.cpu.total} | ${x.gpuUtil.avg} (${x.gpuUtil.idleBaseline}) | - | - | - | - | - |`;
  const f = x.perf.frames, g = x.perf.gl[0], fl = x.perf.filters;
  const q = x.cpuSuspect ? ' ⚠' : '';
  return `| ${x.scenario} | ${x.flag} | ${f.fps.toFixed(1)} | ${f.p95Ms.toFixed(1)} | ${x.intro ? (f.min1s ?? '-') : f.over20} | ${x.cpu.renderer}${q} | ${x.cpu.gpu}${q} | ${x.cpu.total} | ${x.gpuUtil.avg} (${x.gpuUtil.idleBaseline}) | ${g ? g.drawsPerSec : '-'} | ${g ? `${g.callsPerDraw} / ${Math.round(g.trisPerDraw / 1000)}k` : '-'} | ${fl.backdropOnScreen}/${fl.backdrop} · ${fl.svgFilterOnScreen} | ${x.perf.longTasks.count} (${x.perf.longTasks.maxMs}) | ${x.perf.heapMB} |`;
};
const table = [
  `Label: ${LABEL} · ${new Date().toISOString()} · ${power()} · ${SECS} s per run, ${PAUSE} s pause · 1440×900 @2x · ${results.find((x) => x.webgl)?.webgl ?? ''}`,
  '',
  '| Scenario | Flag | fps | p95 ms | frames >20 ms (intro: min 1 s fps) | CPU renderer % | CPU GPU-proc % | CPU Chrome total % | GPU util % (idle) | stage draws/s | calls / tris per draw | backdrop on screen/all · svg filter | long tasks (max ms) | heap MB |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ...results.map(row),
].join('\n');
writeFileSync(join(OUT, 'summary.json'), JSON.stringify(results, null, 1));
writeFileSync(join(OUT, 'table.md'), table + '\n');
console.log('\n' + table);

process.exit(0);   // the mock sockets keep timers running after the browsers close

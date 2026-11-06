// Spec 5M §3, memory: no growth over 10 min idle, or after 10 intro replays.
//   node e2e/memory-check.mjs [--base http://localhost:4173] [--idle-min 10] [--replays 10] [--out <json>]
// Idle: the Cockpit with the mock live feed, sampled every minute: JS heap, the stage's GPU memory (geometries, textures,
// programs), the renderer's and the GPU process's resident memory. Replays: the ignition intro loaded again in the same
// tab (a launch from the landing is a page load too), sampled 5 s after each hand-off: a leak that outlives the page
// shows in the processes' memory.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:4173');
const IDLE_MIN = Number(arg('idle-min', 10));
const REPLAYS = Number(arg('replays', 10));
const OUT = arg('out', null);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// resident memory (MB) of this run's Chrome processes by type: the main process is found by its throwaway profile dir
function rss() {
  const lines = execSync('ps -Ao pid,ppid,rss,command', { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').slice(1);
  const procs = lines.map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean)
    .map(([, pid, ppid, kb, cmd]) => ({ pid: +pid, ppid: +ppid, mb: +kb / 1024, cmd }));
  const roots = procs.filter((p) => /playwright_chromiumdev_profile|chromium-profile|--user-data-dir=.*playwright/.test(p.cmd) && !/--type=/.test(p.cmd));
  const mine = new Set(roots.map((p) => p.pid));
  let grew = true;
  while (grew) { grew = false; for (const p of procs) if (!mine.has(p.pid) && mine.has(p.ppid)) { mine.add(p.pid); grew = true; } }
  const sum = (re) => +procs.filter((p) => mine.has(p.pid) && re.test(p.cmd)).reduce((a, p) => a + p.mb, 0).toFixed(0);
  return { renderer: sum(/--type=renderer/), gpu: sum(/--type=gpu-process/), total: sum(/./) };
}

const sample = (page) => page.evaluate(() => {
  const r = window.__stage?.renderer;
  return {
    heapMB: +(performance.memory?.usedJSHeapSize / 1048576 || 0).toFixed(1),
    gl: r ? { geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: r.info.programs?.length ?? 0 } : null,
  };
});

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows', '--enable-precise-memory-info'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await mockLive(page, {});
await page.bringToFront();
const result = { idle: [], replays: [] };

// ---- 10 min idle ------------------------------------------------------------------------------------------------
await page.goto(`${BASE}/dashboard.html?page=overview&intro=0&debug`);
await page.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {});
await sleep(5000);
for (let m = 0; m <= IDLE_MIN; m++) {
  if (m) await sleep(60000);
  // a GC first, so the heap reads what is kept, not what is waiting to be collected
  const cdp = await ctx.newCDPSession(page); await cdp.send('HeapProfiler.collectGarbage').catch(() => {}); await cdp.detach();
  const s = { min: m, ...(await sample(page)), rss: rss() };
  result.idle.push(s);
  console.log(`idle ${String(m).padStart(2)} min: heap ${s.heapMB} MB · gl ${JSON.stringify(s.gl)} · rss ${JSON.stringify(s.rss)}`);
}

// ---- intro replays ----------------------------------------------------------------------------------------------
for (let i = 1; i <= REPLAYS; i++) {
  await page.goto(`${BASE}/dashboard.html?intro=ignition&debug`);
  await page.waitForFunction(() => !document.documentElement.classList.contains('ign') && window.__stage?.intro?.finished, null, { timeout: 40000 }).catch(() => {});
  await sleep(5000);
  const cdp = await ctx.newCDPSession(page); await cdp.send('HeapProfiler.collectGarbage').catch(() => {}); await cdp.detach();
  const s = { replay: i, ...(await sample(page)), rss: rss() };
  result.replays.push(s);
  console.log(`replay ${String(i).padStart(2)}: heap ${s.heapMB} MB · gl ${JSON.stringify(s.gl)} · rss ${JSON.stringify(s.rss)}`);
}

const d = (a, b) => (b - a >= 0 ? '+' : '') + (b - a).toFixed(0);
const I = result.idle, R = result.replays;
if (I.length > 1) console.log(`idle: heap ${I[0].heapMB} -> ${I.at(-1).heapMB} MB, renderer ${d(I[0].rss.renderer, I.at(-1).rss.renderer)} MB, GPU process ${d(I[0].rss.gpu, I.at(-1).rss.gpu)} MB over ${IDLE_MIN} min`);
if (R.length > 1) console.log(`replays: renderer ${d(R[0].rss.renderer, R.at(-1).rss.renderer)} MB, GPU process ${d(R[0].rss.gpu, R.at(-1).rss.gpu)} MB from replay 1 to ${REPLAYS}`);
if (OUT) writeFileSync(OUT, JSON.stringify(result, null, 1));
await browser.close();
process.exit(0);

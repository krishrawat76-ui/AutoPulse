// Spec 5M §0.4: where the time goes in a Chrome Performance trace (from e2e/perf-measure.mjs --trace, or one saved from
// DevTools). Self time per event, per thread, bucketed the way the DevTools summary does: scripting, rendering (style,
// layout), painting (paint, raster), compositing (commit, layerize, the compositor threads) and GPU (the GPU process).
//   node e2e/perf-trace-summary.mjs <trace.json> [--top 15]
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) { console.error('usage: node e2e/perf-trace-summary.mjs <trace.json>'); process.exit(1); }
const TOP = Number(process.argv[process.argv.indexOf('--top') + 1]) || 15;
const raw = JSON.parse(readFileSync(file, 'utf8'));
const events = Array.isArray(raw) ? raw : raw.traceEvents;

const SCRIPT = /^(FunctionCall|EvaluateScript|v8\.|V8\.|TimerFire|FireAnimationFrame|EventDispatch|RunMicrotasks|MajorGC|MinorGC|GCEvent|BlinkGC|XHR|ParseHTML|CompileScript|CompileCode|CacheScript|ProfileCall|FireIdleCallback|RequestAnimationFrame|EvaluateModule|PerformanceObserver|ResizeObserver|IntersectionObserverController::computeIntersections)/;
const RENDER = /^(UpdateLayoutTree|Layout|RecalculateStyles|ScheduleStyleRecalculation|InvalidateLayout|HitTest|PrePaint|UpdateLayer|ParseAuthorStyleSheet|LayoutShift|ComputeIntersections|Document::|LocalFrameView::)/;
const PAINT = /^(Paint|PaintImage|Decode|ImageDecodeTask|RasterTask|Rasterize|GPURasterization|PaintSetup|DisplayItem|Draw LazyPixelRef)/;
const COMPOSITE = /^(CompositeLayers|Commit|Layerize|UpdateLayerTree|ActivateLayerTree|DrawFrame|BeginFrame|BeginMainThreadFrame|RequestMainThreadFrame|NeedsBeginFrameChanged|Graphics\.Pipeline|Scheduler::|ProxyMain|ProxyImpl|SingleThreadProxy|LayerTreeHost|Display::DrawAndSwap|SkiaOutputSurface)/;

const procName = new Map(), threadName = new Map();
for (const e of events) {
  if (e.ph !== 'M') continue;
  if (e.name === 'process_name') procName.set(e.pid, e.args?.name);
  if (e.name === 'thread_name') threadName.set(`${e.pid}:${e.tid}`, e.args?.name);
}

// complete events per thread (B/E pairs folded into X)
const byThread = new Map();
const open = new Map();
for (const e of events) {
  if (!e.ts) continue;
  const key = `${e.pid}:${e.tid}`;
  let ev = null;
  if (e.ph === 'X' && e.dur != null) ev = { name: e.name, ts: e.ts, end: e.ts + e.dur };
  else if (e.ph === 'B') { (open.get(key) ?? open.set(key, []).get(key)).push(e); continue; }
  else if (e.ph === 'E') { const b = open.get(key)?.pop(); if (b) ev = { name: b.name, ts: b.ts, end: e.ts }; }
  if (!ev) continue;
  (byThread.get(key) ?? byThread.set(key, []).get(key)).push(ev);
}

let firstTs = Infinity, lastTs = -Infinity;   // a loop: a 10 s trace has millions of events, too many to spread
for (const e of events) {
  if (!e.ts || e.ph === 'M') continue;
  if (e.ts < firstTs) firstTs = e.ts;
  if (e.ts + (e.dur ?? 0) > lastTs) lastTs = e.ts + (e.dur ?? 0);
}
const wall = (lastTs - firstTs) / 1000;   // ms

const buckets = { scripting: 0, rendering: 0, painting: 0, compositing: 0, gpu: 0, other: 0 };
const names = new Map();
const threads = [];

for (const [key, evs] of byThread) {
  const pid = +key.split(':')[0];
  const proc = procName.get(pid) ?? '?';
  const thread = threadName.get(key) ?? '?';
  evs.sort((a, b) => a.ts - b.ts || b.end - a.end);
  // self time: subtract direct children
  const stack = [];
  const self = evs.map((e) => ({ ...e, self: e.end - e.ts }));
  for (const e of self) {
    while (stack.length && stack[stack.length - 1].end <= e.ts) stack.pop();
    if (stack.length) stack[stack.length - 1].self -= Math.min(e.end, stack[stack.length - 1].end) - e.ts;
    stack.push(e);
  }
  let busy = 0;
  const isGpu = /GPU/i.test(proc);
  const isCompositor = /Compositor|VizCompositor/i.test(thread);
  const isRaster = /Raster/i.test(thread);
  for (const e of self) {
    const ms = Math.max(0, e.self) / 1000;
    if (!ms) continue;
    busy += ms;
    let b;
    if (isGpu && !isCompositor) b = 'gpu';
    else if (isCompositor) b = 'compositing';
    else if (isRaster) b = 'painting';
    else if (SCRIPT.test(e.name)) b = 'scripting';
    else if (RENDER.test(e.name)) b = 'rendering';
    else if (PAINT.test(e.name)) b = 'painting';
    else if (COMPOSITE.test(e.name)) b = 'compositing';
    else b = 'other';
    // thread-level wrappers (RunTask, ThreadControllerImpl...) count only their self time, which is mostly idle-free work
    buckets[b] += ms;
    const k = `${b} · ${e.name}`;
    names.set(k, (names.get(k) ?? 0) + ms);
  }
  threads.push({ proc, thread, busyMs: busy });
}

const pct = (ms) => `${((100 * ms) / wall).toFixed(1)} %`;
console.log(`Trace ${file}\nWall ${(wall / 1000).toFixed(1)} s (percentages are of wall time; 100 % = one core busy)\n`);
console.log('| Bucket | ms | % of wall |\n|---|---|---|');
for (const [b, ms] of Object.entries(buckets)) console.log(`| ${b} | ${ms.toFixed(0)} | ${pct(ms)} |`);
console.log('\nBusiest threads:\n| Process | Thread | busy ms | % |\n|---|---|---|---|');
for (const t of threads.sort((a, b) => b.busyMs - a.busyMs).slice(0, 8)) console.log(`| ${t.proc} | ${t.thread} | ${t.busyMs.toFixed(0)} | ${pct(t.busyMs)} |`);
console.log(`\nTop ${TOP} events by self time:\n| Bucket · event | ms | % |\n|---|---|---|`);
for (const [k, ms] of [...names].sort((a, b) => b[1] - a[1]).slice(0, TOP)) console.log(`| ${k} | ${ms.toFixed(0)} | ${pct(ms)} |`);

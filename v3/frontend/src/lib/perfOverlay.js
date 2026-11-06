// Spec 5M §0: the ?perf=1 performance overlay, for the dashboard and the landing page. Plain DOM (no React, no glass)
// so it costs next to nothing and doesn't re-render the app it's measuring. It shows:
//   fps and frame time (average, p95), long tasks over 50 ms in the last 10 s, the WebGL draws per frame and how many
//   frames per second actually drew, the elements using backdrop-filter or an SVG url() filter, and the JS heap.
// window.__perf exposes the same numbers to e2e/perf-measure.mjs: __perf.reset() starts a window, __perf.snapshot()
// returns it.
import { createFrameStats } from './frameStats.js';

const ON = typeof location !== 'undefined' && new URLSearchParams(location.search).get('perf') === '1';
const renderers = [];   // { gl, ownsReset, name }

/**
 * Hand a three.js renderer to the overlay (a no-op unless ?perf=1). `ownsReset`: the caller already resets
 * renderer.info once per frame (the landing engine does); otherwise the overlay turns autoReset off and resets it once
 * per animation frame, so an intro that renders several passes per frame is counted whole.
 */
export function registerRenderer(gl, { ownsReset = false, name = 'stage' } = {}) {
  if (!ON || !gl?.info) return;
  if (!ownsReset) gl.info.autoReset = false;
  renderers.push({ gl, ownsReset, name, drawn: 0, calls: 0, tris: 0, maxCalls: 0, frames: 0 });
}

const mb = (b) => (b / 1048576).toFixed(0);

/** Count the elements that use backdrop-filter or a url() filter; `onScreen` = their box meets the viewport. */
function countFilters() {
  const t = performance.now();
  const vw = innerWidth, vh = innerHeight;
  const out = { backdrop: 0, backdropOnScreen: 0, svgFilter: 0, svgFilterOnScreen: 0, refract: 0 };
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('#perf-overlay')) continue;
    const cs = getComputedStyle(el);
    const bd = cs.backdropFilter && cs.backdropFilter !== 'none';
    const fu = (cs.filter && cs.filter.includes('url(')) || (bd && cs.backdropFilter.includes('url('));
    if (!bd && !fu) continue;
    const r = el.getBoundingClientRect();
    const vis = r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh
      && cs.visibility !== 'hidden' && cs.display !== 'none';
    if (bd) { out.backdrop++; if (vis) out.backdropOnScreen++; }
    if (fu) { out.svgFilter++; if (vis) out.svgFilterOnScreen++; }
    if (bd && cs.backdropFilter.includes('url(')) out.refract++;
  }
  out.ms = +(performance.now() - t).toFixed(1);
  return out;
}

export function startPerfOverlay() {
  if (!ON || window.__perf) return;
  const stats = createFrameStats();
  const live = createFrameStats();          // the readout: never reset by the harness
  let long = [];                            // [startTime, duration]
  let winStart = performance.now();
  let filters = null;
  let overlayMs = 0;

  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push([e.startTime, e.duration]); })
      .observe({ type: 'longtask', buffered: true });
  } catch { /* not Chromium */ }

  const box = document.createElement('div');
  box.id = 'perf-overlay';
  box.setAttribute('aria-hidden', 'true');
  Object.assign(box.style, {
    position: 'fixed', right: '8px', bottom: '8px', zIndex: 2147483647, pointerEvents: 'none',
    font: '11px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace', color: '#d8f5d0', background: 'rgba(0,0,0,.82)',
    padding: '6px 8px', borderRadius: '6px', whiteSpace: 'pre', contain: 'layout paint',
  });
  document.body.appendChild(box);

  const tickGL = () => {
    for (const r of renderers) {
      const i = r.gl.info.render;
      r.frames++;
      if (i.calls > 0) { r.lastDrawAt = performance.now(); r.drawn++; r.calls += i.calls; r.tris += i.triangles; r.maxCalls = Math.max(r.maxCalls, i.calls); }
      r.last = { calls: i.calls, tris: i.triangles };
      if (!r.ownsReset) r.gl.info.reset();
    }
  };

  const glSummary = (secs) => renderers.map((r) => ({
    name: r.name,
    drawsPerSec: +(r.drawn / Math.max(secs, 0.001)).toFixed(1),
    drawnFrames: r.drawn,
    frames: r.frames,
    callsPerDraw: r.drawn ? Math.round(r.calls / r.drawn) : 0,
    trisPerDraw: r.drawn ? Math.round(r.tris / r.drawn) : 0,
    maxCalls: r.maxCalls,
    memory: { ...r.gl.info.memory },
    programs: r.gl.info.programs?.length ?? 0,
    pixelRatio: r.gl.getPixelRatio?.(),
  }));

  const loop = (now) => {
    stats.frame(now);
    live.frame(now);
    tickGL();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  const paint = () => {
    const t = performance.now();
    const s = live.summary(120);
    long = long.filter(([st]) => st > t - 60000);
    const l10 = long.filter(([st]) => st > t - 10000);
    const gl = renderers.map((r) => `${r.name}: ${r.last ? `${r.last.calls} calls · ${(r.last.tris / 1000).toFixed(0)}k tris` : '-'}`
      + ` · geo ${r.gl.info.memory.geometries} tex ${r.gl.info.memory.textures} prog ${r.gl.info.programs?.length ?? 0}`).join('\n');
    const heap = performance.memory ? `${mb(performance.memory.usedJSHeapSize)} MB` : 'n/a';
    const f = filters ? `backdrop ${filters.backdrop} (${filters.backdropOnScreen} on screen) · svg filter ${filters.svgFilter} (${filters.svgFilterOnScreen})` : '…';
    box.textContent = `fps ${s.fps.toFixed(1)} · avg ${s.avgMs.toFixed(1)} ms · p95 ${s.p95Ms.toFixed(1)} ms\n`
      + `long tasks >50 ms: ${l10.length} / 10 s${l10.length ? ` (max ${Math.max(...l10.map((x) => x[1])).toFixed(0)} ms)` : ''}\n`
      + `${gl || 'no WebGL renderer'}\n${f}\nheap ${heap}${window.__quality ? ` · tier ${window.__quality.tier}` : ''}`;
    overlayMs += performance.now() - t;
  };
  setInterval(paint, 500);
  const refreshFilters = () => { filters = countFilters(); overlayMs += filters.ms; };
  setTimeout(refreshFilters, 1500);
  setInterval(refreshFilters, 5000);

  window.__perf = {
    reset() {
      const now = performance.now();
      stats.reset(now);
      winStart = now;
      overlayMs = 0;
      for (const r of renderers) Object.assign(r, { drawn: 0, calls: 0, tris: 0, maxCalls: 0, frames: 0 });
    },
    snapshot() {
      const now = performance.now();
      const secs = (now - winStart) / 1000;
      const lt = long.filter(([st]) => st >= winStart);
      return {
        secs: +secs.toFixed(2),
        frames: stats.summary(),
        longTasks: { count: lt.length, maxMs: lt.length ? Math.round(Math.max(...lt.map((x) => x[1]))) : 0, totalMs: Math.round(lt.reduce((a, x) => a + x[1], 0)) },
        gl: glSummary(secs),
        filters: countFilters(),
        heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
        overlayMs: +overlayMs.toFixed(1),
        htmlClass: document.documentElement.className,
      };
    },
    /** ms since the given renderer last drew anything (Infinity if never): the harness waits for a resting stage. */
    sinceDraw: (name = 'stage') => { const r = renderers.find((x) => x.name === name); return r?.lastDrawAt ? performance.now() - r.lastDrawAt : Infinity; },
    glMemory: () => renderers.map((r) => ({ name: r.name, ...r.gl.info.memory, programs: r.gl.info.programs?.length ?? 0 })),
    filters: countFilters,
  };
}

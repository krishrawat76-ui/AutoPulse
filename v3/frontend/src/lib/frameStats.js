// Spec 5M: frame-time statistics shared by the ?perf=1 overlay (lib/perfOverlay.js) and, later, the automatic quality
// levels (lib/quality.js). Pure: feed it frame times (ms between requestAnimationFrame callbacks) and timestamps.

/** The q-quantile (0..1) of a list of numbers, nearest-rank. 0 for an empty list. */
export function quantile(values, q) {
  if (!values.length) return 0;
  const s = Float64Array.from(values).sort();
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1));
  return s[i];
}

/**
 * Collects frames over a measurement window: average and p95 frame time, fps, and the per-second fps buckets (the
 * lowest 1-second average is what the intro is judged on).
 */
export function createFrameStats() {
  let times = [];           // frame times in ms, this window
  let buckets = new Map();  // whole second since reset -> frames that ended in it
  let t0 = null;
  let last = null;

  return {
    reset(now) { times = []; buckets = new Map(); t0 = now ?? null; last = now ?? null; },
    /** Call once per animation frame with its timestamp (performance.now() or the rAF argument). */
    frame(now) {
      if (t0 == null) t0 = now;
      if (last != null) {
        const dt = now - last;
        if (dt > 0 && dt < 1000) times.push(dt);   // a gap over 1 s is a hidden tab, not a frame
      }
      last = now;
      const sec = Math.floor((now - t0) / 1000);
      buckets.set(sec, (buckets.get(sec) ?? 0) + 1);
    },
    /** The window's numbers. `recent` limits fps/p95 to the last n frames (the live overlay readout). */
    summary(recent = 0) {
      const ts = recent ? times.slice(-recent) : times;
      const sum = ts.reduce((a, b) => a + b, 0);
      const avg = ts.length ? sum / ts.length : 0;
      // complete seconds only: the first and the current one are partial
      const secs = [...buckets.keys()].sort((a, b) => a - b).slice(1, -1).map((k) => buckets.get(k));
      return {
        frames: ts.length,
        fps: avg ? 1000 / avg : 0,
        avgMs: avg,
        p95Ms: quantile(ts, 0.95),
        maxMs: ts.length ? Math.max(...ts) : 0,
        over20: ts.filter((t) => t > 20).length,
        min1s: secs.length ? Math.min(...secs) : null,
        perSecond: secs,
      };
    },
  };
}

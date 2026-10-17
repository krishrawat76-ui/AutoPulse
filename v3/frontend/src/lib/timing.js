// Load timing marks for the car (v4 bug B6): boot, first live frame, GLB fetch start / fetched / parsed, car
// built, first frame with the car visible, and fully faded in. Each is recorded once (ms since navigation
// start) as performance.mark('ap:<name>') and in window.__apTiming, which the e2e timing script reads.
const T = {};
if (typeof window !== 'undefined') window.__apTiming = T;

export function mark(name) {
  if (T[name] != null) return;
  T[name] = Math.round(performance.now());
  try { performance.mark(`ap:${name}`); } catch { /* old browsers */ }
  if (name === 'full' && import.meta.env?.DEV) console.info(`[car load] ${summary()}`);
}

/** One line: each mark relative to DOMContentLoaded. */
export function summary() {
  const nav = performance.getEntriesByType?.('navigation')?.[0];
  const dcl = nav ? Math.round(nav.domContentLoadedEventEnd) : 0;
  return Object.entries(T).map(([k, v]) => `${k} ${v - dcl >= 0 ? '+' : ''}${v - dcl}`).join(' · ') + ' (ms from DOMContentLoaded)';
}

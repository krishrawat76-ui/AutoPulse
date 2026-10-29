// What the nano flip waits for before the hand-off, and how long it is likely still to take (Krish: adaptive timing).
// Ready = the x-ray car built, the plan loaded (and the circuit atlas drawn), the cockpit mounted and measured, the
// first live data received. Each is marked with the time it arrived (ms since the intro started). Pure, tested in node.

/**
 * What is waited for, and how long each usually takes from the intro's start (ms): about twice what Krish's laptop
 * measured on 30 Oct (e2e/nano-timing.mjs, dev server: the x-ray car 554, the plan 121, the atlas 95, the cockpit 244,
 * the first live data 236).
 */
export const EXPECTED = { xray: 1100, plan: 300, atlas: 250, cockpit: 600, live: 600 };
export const ITEMS = Object.keys(EXPECTED);

/**
 * -> { mark(item, at), ready(), left(now), report() }. `t0`: the intro's start (performance.now()). left(now): the
 * loading time still expected, in seconds: for each item not in yet, what its usual time still leaves, and an item
 * already later than usual is given another 0.75 s each time it's asked (so the estimate keeps the flip slowed, never
 * claims it's about to arrive).
 */
export function createReadiness(t0, expected = EXPECTED) {
  const at = {};
  const r = {
    t0,
    at,
    mark(item, when) { if (at[item] == null) at[item] = when - t0; },
    has: (item) => at[item] != null,
    ready: () => ITEMS.every((k) => at[k] != null),
    left(now) {
      const el = now - t0;
      let worst = 0;
      for (const k of ITEMS) {
        if (at[k] != null) continue;
        const rest = expected[k] - el;
        worst = Math.max(worst, rest > 0 ? rest : 750);
      }
      return worst / 1000;
    },
    report: () => Object.fromEntries(ITEMS.map((k) => [k, at[k] == null ? null : Math.round(at[k])])),
  };
  return r;
}

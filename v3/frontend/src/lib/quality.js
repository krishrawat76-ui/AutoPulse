// Spec 5M §1f: automatic quality levels, so the dashboard never cooks the laptop again.
//
//   High      refraction on the notification card and the assistant drawer, the stage's frost, pixel ratio 1.5, all effects
//   Balanced  no refraction, pixel ratio 1.25, the turntable's idle spin off
//   Low       solid glass (no frost, no live blur), pixel ratio 1.0, the stage draws only on a change (no spin, no pulse)
//
// Start: Balanced on battery, High when plugged in (Battery API where available; High where it isn't, as a desktop).
// Step down when the p95 frame time stays over 20 ms for 3 s; step up after 30 s of good frames, but never above the
// power level's ceiling (Balanced on battery: going back up on battery is exactly the heat case this is here for).
// Never change during an intro or a notification animation (a change waits until it ends). ?quality=high|balanced|low
// overrides it all and is remembered in this browser; ?quality=auto forgets the override.
//
// Frame times come from the stage's own frames (StageCanvas), not from a sampler of its own: a resting stage draws nothing,
// and a 60 Hz rAF loop just to watch would cost more than it saves. A frame drawn on purpose late (the 30 fps idle motion)
// counts by how far it overran its slot, not by its interval.
export const TIERS = ['low', 'balanced', 'high'];
export const DPR = { high: 1.5, balanced: 1.25, low: 1 };
export const SLOW_MS = 20;             // p95 over this...
export const DOWN_AFTER = 3000;        // ...for this long: one tier down
export const UP_AFTER = 30000;         // this long with p95 at or under SLOW_MS: one tier up (to the ceiling)
const WINDOW = 3000;                   // the p95 is over the last 3 s of frames
const FRAME = 1000 / 60;
const KEY = 'ap-quality';

const rank = (t) => TIERS.indexOf(t);
const quantile = (xs, q) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

/** The tier asked for in the URL or remembered, or null (automatic). */
export function overrideFrom(search, storage) {
  const q = new URLSearchParams(search).get('quality');
  try {
    if (q === 'auto') { storage?.removeItem(KEY); return null; }
    if (TIERS.includes(q)) { storage?.setItem(KEY, q); return q; }
    const kept = storage?.getItem(KEY);
    return TIERS.includes(kept) ? kept : null;
  } catch { return TIERS.includes(q) ? q : null; }
}

/**
 * The controller, with no globals (tests drive it with a fake clock). frame(t, ms, expected) for each stage frame: its
 * time, its interval, the interval it was scheduled for. setPower(charging). setHold(on), or `held()` asked at each frame
 * and each change, while an intro or a notification animation runs: a change then waits for the first frame after it.
 */
export function createQuality({ override = null, now = () => performance.now(), held = () => false } = {}) {
  const listeners = new Set();
  let power = null;                    // null: not known yet; true: plugged in; false: on battery
  let ceiling = 'high';
  let tier = override ?? 'balanced';   // until the battery says otherwise
  let hold = false, pending = null;
  let samples = [];                    // [t, effective ms]
  let badSince = null, goodSince = null, lastChange = now();

  const emit = () => listeners.forEach((l) => l(tier));
  function change(next, why) {
    if (next === tier) return;
    if (hold || held()) { pending = { next, why }; return; }
    tier = next;
    q.why = why;
    lastChange = now();
    samples = []; badSince = null; goodSince = null;
    emit();
  }
  const q = {
    why: override ? 'override' : 'start',
    get tier() { return tier; },
    get override() { return override; },
    get ceiling() { return ceiling; },
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
    setPower(charging) {
      power = !!charging;
      ceiling = power ? 'high' : 'balanced';
      if (override) return;
      change(ceiling, power ? 'plugged in' : 'on battery');
    },
    setHold(on) {
      hold = !!on;
      if (!hold && pending) { const p = pending; pending = null; change(p.next, p.why); }
      if (hold) { samples = []; badSince = null; goodSince = null; }    // an intro's frames don't count
    },
    /** One stage frame: `ms` since the previous one, `expected` the interval it was scheduled for (16.7 or ~33). */
    frame(t, ms, expected = FRAME) {
      if (override || hold) return;
      if (held()) { samples = []; badSince = null; goodSince = null; return; }   // an intro's or a card's frames don't count
      if (pending) { const p = pending; pending = null; change(p.next, p.why); }
      if (ms > 250) return;                                // a pause (a resting stage waking), not a slow frame
      const eff = Math.max(0, ms - expected) + FRAME;
      samples.push([t, eff]);
      while (samples.length && samples[0][0] < t - WINDOW) samples.shift();
      if (t - samples[0][0] < WINDOW * 0.8 && samples.length < 30) return;   // not enough to judge yet
      const p95 = quantile(samples.map((s) => s[1]), 0.95);
      q.p95 = p95;
      if (p95 > SLOW_MS) {
        goodSince = null;
        badSince ??= t;
        if (t - badSince >= DOWN_AFTER && rank(tier) > 0) change(TIERS[rank(tier) - 1], `p95 ${p95.toFixed(1)} ms for 3 s`);
      } else {
        badSince = null;
        goodSince ??= t;
        if (t - goodSince >= UP_AFTER && t - lastChange >= UP_AFTER && rank(tier) < rank(ceiling)) change(TIERS[rank(tier) + 1], '30 s of good frames');
      }
    },
  };
  return q;
}

// Spec 5F §2: the HUD beats after the roll-in, as pure functions of the time since the roll-in stopped (ht, seconds).
// Pure, tested in node. The stage (StageCanvas.jsx) and the overlay (Hud.jsx) both read these.
//   scan      0.0-0.8  a thin line sweeps the car, bonnet to rear; behind it the coupé's paint is gone and the paired
//                      car's x-ray draws on; the fog platform fades (0 by 1.4)
//   lock-on   0.6-1.6  brackets snap onto engine, cooling, tyres, fuel; labels type in their live values
//   assemble  1.4-2.6  the labels fly into their cockpit panels, the camera swings to the turntable, the panels appear
//   verdict   2.6-3.0  the status headline types in last; the turntable starts
// Add-on 2 (the nano flip) replaces the scan: the lock-on starts once the cubes have landed (the plan's last landing
// + 0.1 s on the wave clock, 1.6-2.2 s), and the HUD after it runs on the same clock: HUD below, in nominal seconds h
// from the lock-on's start (at the base pace the real ones). Without a plan the scan line runs and the lock-on starts
// as it ends (0.8 s).
import { BASE_RATE } from './nano/clock.js';

export const BEATS = {
  scan: [0, 0.8],
  lock: [0.6, 1.6],
  assemble: [1.4, 2.6],
  verdict: [2.6, 3.0],
};
/** The whole HUD, from the roll-in's stop to the hand-off (seconds). */
export const HUD_END = 3.0;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeInOutQuad = (u) => (u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2);

/** The scan line's progress 0..1 (0: at the bonnet, 1: past the rear). Before the HUD starts (ht < 0) it is 0. */
export function scanU(ht) {
  const [a, b] = BEATS.scan;
  return easeInOutQuad(clamp01((ht - a) / (b - a)));
}

/** The fog platform's level 1..0: untouched until the scan starts, gone by 1.4 s. */
export function fogLevel(ht) {
  const u = clamp01(ht / 1.4);
  return 1 - u * u * (3 - 2 * u);
}

/**
 * One of the two lamp glows (at the x-ray model's lamps): off until the line has passed that lamp, on until the assemble
 * beat starts, then out over 0.4 s.
 */
export function lampGlow(ht, passed, assembleAt = BEATS.assemble[0]) {
  if (!passed) return 0;
  return 1 - clamp01((ht - assembleAt) / 0.4);
}

/** The nano flip's beats (add-on 2 §8): the wave, the grow/fold, the hold on the cube skin (look-dev freezes these too). */
export const NANO_BEATS = { flip: [0.05, 1.15], grow: [0.3, 1.6], hold: [1.6, 2.2] };

/** The time look-dev freezes each beat at: the middle of it (?lookdev=1&state=scan|lock|assemble|verdict|flip|grow|hold). */
export function beatMiddle(name) {
  const b = BEATS[name] ?? NANO_BEATS[name];
  return b ? (b[0] + b[1]) / 2 : null;
}

/** The nano flip's orbit 0..1 (front-on -> three-quarter) at time ht: 0.10-1.80 s, ease-in-out (cubic), no overshoot. */
export function orbitAt(ht) {
  const x = clamp01((ht - 0.1) / 1.7);
  return x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2;
}

/**
 * Spec 5F §2 after the transform, in nominal seconds h from the lock-on's start (h = (W - lockAt) / BASE_RATE):
 *   lock      0.0-1.0  brackets snap onto engine, cooling, tyres, fuel 120 ms apart; labels type in their live values
 *                      (the landed cube skin holds: circuits pulse under the glass, the camera drifts a little on)
 *   assemble  0.8-2.0  the cubes dissolve nose -> tail (DISSOLVE on the wave clock) over the fully revealed x-ray; the
 *                      camera swings to the cockpit's turntable while the look ramps to the dashboard's (fog, bloom,
 *                      exposure); the labels fly into their cockpit chips; the panels materialise 60 ms apart
 *   verdict   2.0-2.4  the status headline types in, in the rung colour; the dashboard has the camera (the turntable)
 *   end       2.4      the hand-off: 'done', focus on the cockpit's heading, "Dashboard ready", the alarm banner
 */
export const HUD = { lock: [0, 1.0], assemble: [0.8, 2.0], verdict: [2.0, 2.4], end: 2.4 };
/** The cubes' dissolve, nose -> tail, on the wave clock (designed seconds): add-on 2 §7d. */
export const DISSOLVE = 0.3;
/** Where the lock-on starts on the wave clock: after the landings (the nano flip), else after the scan line. */
export const lockAtOf = (holdAt, nano) => (nano ? holdAt : BEATS.scan[1]);
/** Nominal HUD seconds at wave-clock time W, and back. */
export const hudH = (W, lockAt) => (W - lockAt) / BASE_RATE;
export const hudW = (h, lockAt) => lockAt + h * BASE_RATE;
/** The wave-clock time the assemble beat (the dissolve, the swing) starts. */
export const assembleAt = (lockAt) => hudW(HUD.assemble[0], lockAt);

/** A CSS cubic-bezier(x1, y1, x2, y2) as a function of 0..1 (Newton on x, then bisection; monotone for these). */
export function cubicBezier(x1, y1, x2, y2) {
  const bx = (t) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
  const by = (t) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 30; i++) {
      const v = bx(t);
      if (Math.abs(v - x) < 1e-7) break;
      if (v < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return by(t);
  };
}
/** The spec's camera curve: cubic-bezier(.3, .05, .15, 1). */
export const swingEase = cubicBezier(0.3, 0.05, 0.15, 1);
/** The swing to the turntable 0..1 at HUD time h (it is also the hand-off look's ramp: fog, bloom, exposure). */
export const swingAt = (h) => swingEase(clamp01((h - HUD.assemble[0]) / (HUD.assemble[1] - HUD.assemble[0])));

/**
 * The cube skin's hold 0..1 through the lock-on (circuits pulsing under the glass): in over 0.2 s from its start, out
 * as the dissolve takes the cubes.
 */
export const holdAt = (h) => clamp01(h / 0.2);
/**
 * The camera's drift on through the lock-on (radians, about the car's vertical axis, the orbit's way): eased in and
 * out, so it starts and stops without a jerk and the swing starts from rest.
 */
export const LOCK_DRIFT = (2.5 * Math.PI) / 180;
export function lockDrift(h) {
  const u = clamp01(h / HUD.assemble[0]);
  return LOCK_DRIFT * u * u * (3 - 2 * u);
}

/** Look-dev (?lookdev=1&state=...): the HUD time each beat is frozen at. */
export const HUD_MIDDLE = { lock: 0.5, dissolve: 0.8 + DISSOLVE, assemble: 1.4, verdict: 2.2 };

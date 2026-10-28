// Spec 5F §2: the HUD beats after the roll-in, as pure functions of the time since the roll-in stopped (ht, seconds).
// Pure, tested in node. The stage (StageCanvas.jsx) and the overlay (Hud.jsx) both read these.
//   scan      0.0-0.8  a thin line sweeps the car, bonnet to rear; behind it the coupé's paint is gone and the paired
//                      car's x-ray draws on; the fog platform fades (0 by 1.4)
//   lock-on   0.6-1.6  brackets snap onto engine, cooling, tyres, fuel; labels type in their live values
//   assemble  1.4-2.6  the labels fly into their cockpit panels, the camera swings to the turntable, the panels appear
//   verdict   2.6-3.0  the status headline types in last; the turntable starts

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
export function lampGlow(ht, passed) {
  if (!passed) return 0;
  return 1 - clamp01((ht - BEATS.assemble[0]) / 0.4);
}

/** The time look-dev freezes each beat at: the middle of it (?lookdev=1&state=scan|lock|assemble|verdict). */
export function beatMiddle(name) {
  const b = BEATS[name];
  return b ? (b[0] + b[1]) / 2 : null;
}

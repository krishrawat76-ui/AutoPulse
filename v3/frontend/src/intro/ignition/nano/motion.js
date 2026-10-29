// Spec 5F add-on 2 §7a: a cube's turn, the JS mirror of nano.js's vertex shader (the same formulas; tests and the
// angle-against-time plot of check 5 use it). Pure.
import { MOVE_SCALE, REST_SCALE, TURN } from './planCore.js';

/** Ease-in-out (cubic), clamped: the shader's ease(). */
export function ease(x) {
  const t = Math.min(1, Math.max(0, x));
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

/**
 * How far through its turn a cube is, 0..1 (its angle is 180° times this), `tau` seconds after it starts. Turn type 0:
 * one 180° move in TURN.single; type 1: two 90° steps of TURN.step with a TURN.pause between, holding at 0.5.
 */
export function turnProgress(tau, turn) {
  if (turn === 0) return ease(tau / TURN.single);
  if (tau < TURN.step) return 0.5 * ease(tau / TURN.step);
  if (tau < TURN.step + TURN.pause) return 0.5;
  return 0.5 + 0.5 * ease((tau - TURN.step - TURN.pause) / TURN.step);
}

/** The cube's scale at progress k: 1.15x at rest and landed, 0.85x mid-turn. */
export const scaleAt = (k) => REST_SCALE + (MOVE_SCALE - REST_SCALE) * Math.sin(Math.PI * k);

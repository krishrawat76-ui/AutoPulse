// Start the nano flip's loading as soon as the intro starts (Krish: preload during the hold, crank, eyes and roll-in):
// the plan for the paired car and the circuit atlas. One load per paired car per page; the intro's scene takes them
// from here when its car is in. (The x-ray car is loaded by the stage as soon as the type is known; the cockpit is
// mounted under the intro by the shell: readiness.js marks both.)
import { loadPlan } from './nano.js';
import { circuitAtlas } from './circuitAtlas.js';

const cache = new Map();   // paired type -> { plan: Promise, atlas }
let atlas = null;

/** The plan's promise and the atlas for this paired car; `mark(item)` is told when each is in. */
export function preloadNano(type, mark = () => {}) {
  if (!type) return null;
  if (!atlas) { atlas = circuitAtlas(); mark('atlas'); }
  else mark('atlas');
  let e = cache.get(type);
  if (!e) {
    e = { plan: loadPlan(type) };
    e.plan.catch(() => cache.delete(type));
    cache.set(type, e);
  }
  e.plan.then(() => mark('plan'), () => {});
  return { plan: e.plan, atlas };
}

/** The atlas, taken by the cubes (they dispose of it); the next intro draws a new one. */
export function takeAtlas() {
  const a = atlas ?? circuitAtlas();
  atlas = null;
  return a;
}

/** Forget everything (the intro is over). */
export function clearPreload() { cache.clear(); atlas = null; }

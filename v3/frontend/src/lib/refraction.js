// Refracting glass (@zakisheriff/liquid-glass) across the app, on Chromium only: the library bends the backdrop with an SVG
// filter inside `backdrop-filter`, which only Chromium runs. Everywhere else the same cards and controls are plain frosted
// glass on the same tokens (glass.css; spec 5M 3c: WebKit too, no separate solid look). ?glass=solid, ?noglass and ?refract=off turn
// the refraction off in Chromium too (the last keeps the frosted glass: for comparing frame rates).
import { GLASS_MODE } from './engine.js';
import { DEBUG } from './debugFlags.js';

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;

export const REFRACTS = /Chrom(e|ium)\/|Edg\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
  && GLASS_MODE === 'frosted'
  && !DEBUG.noglass
  && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('refract') === 'off');

/**
 * The rail's glass switch (components/glass/RailLens.jsx), under spec 5M's cap of two refracting surfaces (the
 * notification card and the assistant drawer): `n` of them bend now. The lens may bend at all only on High, outside an
 * intro (`blocked`), while fewer than `max` surfaces bend, and then only while it moves. At rest it is frosted: on High
 * the stage's idle spin redraws behind it at 30 fps, and a bend at rest re-ran with every frame (+3-4 points of GPU-process
 * CPU, release-final measurements), for a bend of a flat rail tint that barely shows.
 *   can   the library's filter is baked for it (no cost until `bend`)
 *   bend  its backdrop-filter is on
 */
export function railLens({ refracts, tier, blocked, n, moving, max = 2 }) {
  const can = !!refracts && tier === 'high' && !blocked && n < max;
  return { can, bend: can && !!moving };
}

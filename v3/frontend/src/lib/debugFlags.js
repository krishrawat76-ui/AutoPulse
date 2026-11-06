// Spec 5B §A2: kill switches for bisecting rendering artefacts (dev builds, or any build with ?debug). Each URL flag
// removes one suspect; debug.css holds the overrides, keyed on html.dbg-<flag>.
//   ?noglass   every backdrop-filter        ?noblobs  the garage light and the grain (the colour blobs are gone)
//   ?nofilter  every CSS filter             ?nocanvas the 3-D stage canvas (display: none)
//   ?always    the stage renders every frame and never hides its canvas
//   ?nopins    the 3-D pins, leader lines and label chips
//   ?nomask    every mask-image             ?noanim   every CSS transition and animation
//   ?nostage   don't mount the 3-D stage at all (no WebGL: for screenshots and tests on machines without a GPU)
export const DEBUG_FLAGS = ['noglass', 'noblobs', 'nofilter', 'nocanvas', 'always', 'nopins', 'nomask', 'noanim', 'nostage'];

/** Dev builds, or any build with ?debug: the debug hooks (window.__island, __notify...) are exposed. (DEBUG below is an
 *  object of flags, always truthy: `if (DEBUG)` exposed them in every production build, spec 5M §2.) */
export const DEBUG_ON = !!(import.meta.env?.DEV || new URLSearchParams(typeof location === 'undefined' ? '' : location.search).has('debug'));

export const DEBUG = (() => {
  const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const on = import.meta.env?.DEV || q.has('debug');
  return Object.fromEntries(DEBUG_FLAGS.map((f) => [f, !!on && q.has(f)]));
})();

/** Tag <html> with the active flags (call once at boot, before the first paint). */
export function applyDebugFlags(root = document.documentElement) {
  for (const f of DEBUG_FLAGS) if (DEBUG[f]) root.classList.add(`dbg-${f}`);
}

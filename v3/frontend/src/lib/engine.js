// Spec 5B Part A: Safari (WebKit) mis-composites frosted glass over the live WebGL canvas: the backdrop blur
// re-samples the redrawing canvas (grey blobs bleeding in at panel edges), and the many big filtered layers strain its
// tighter GPU budget (stale or dropped tiles). Chromium is clean. So the glass mode follows the engine:
//   'frosted'  backdrop-filter glass (Chromium, Firefox)
//   'solid'    the same tint, border and highlight, opaque enough to stand alone, plus a 2 % noise (WebKit)
// ?glass=solid / ?glass=frosted forces either, in any browser.
const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;

/** True in Safari and every other WebKit browser that is not Chromium (Chrome, Edge, Opera, Android WebViews). */
export const IS_WEBKIT = /AppleWebKit/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android/.test(ua);

export const GLASS_MODE = (() => {
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('glass');
  if (q === 'solid' || q === 'frosted') return q;
  return IS_WEBKIT ? 'solid' : 'frosted';
})();

/** The canvas's pixel-ratio ceiling: 1.5 in WebKit (a smaller GPU buffer for its tighter budget), else 2. */
export const MAX_DPR = IS_WEBKIT ? 1.5 : 2;

// Spec 5M §1f: the dashboard's quality level (lib/quality.js), live. One controller per page:
//   - the tier as html.q-high | q-balanced | q-low (glass.css, v4.css) and window.__quality (the ?perf=1 overlay)
//   - the Battery API for the start and the charger coming and going (High where there is no Battery API)
//   - held while an intro plays (html.ign, html.intro-running) or the notification card animates
// The stage feeds it its frames (StageCanvas) and reads DPR[tier]; the Refractor and the frost read the tier too.
import { useSyncExternalStore } from 'react';
import { DPR, createQuality, overrideFrom } from './quality.js';

const html = typeof document !== 'undefined' ? document.documentElement : null;
const held = () => {
  if (!html) return false;
  const c = html.classList;
  if (c.contains('ign') || c.contains('intro-running')) return true;
  const card = document.querySelector('.nt-card');
  return !!card && card.getAnimations({ subtree: true }).length > 0;
};

let storage = null;
try { storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch { /* storage blocked */ }
export const quality = createQuality({
  override: typeof location !== 'undefined' ? overrideFrom(location.search, storage) : null,
  held,
});

function apply(tier) {
  if (!html) return;
  html.classList.remove('q-high', 'q-balanced', 'q-low');
  html.classList.add(`q-${tier}`);
  window.__quality = { tier, why: quality.why, override: quality.override, ceiling: quality.ceiling, dpr: DPR[tier] };
}
if (html) {
  apply(quality.tier);
  quality.subscribe(apply);
  if (!quality.override && typeof navigator !== 'undefined') {
    if (navigator.getBattery) {
      const power = (charging) => { quality.setPower(charging); apply(quality.tier); };   // the overlay shows the ceiling too
      navigator.getBattery().then((b) => {
        power(b.charging);
        b.addEventListener('chargingchange', () => power(b.charging));
      }, () => power(true));
    } else { quality.setPower(true); apply(quality.tier); }   // no Battery API (Safari, Firefox): treated as plugged in
  }
}

/** The tier, as React state. */
export const useQuality = () => useSyncExternalStore(quality.subscribe, () => quality.tier, () => quality.tier);
export { DPR };

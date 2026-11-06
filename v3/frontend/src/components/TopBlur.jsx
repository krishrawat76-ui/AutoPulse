// The progressive blur under the top bar (spec 5C §3): strongest at the top edge and fading to nothing at the bar's
// bottom, so the page, the charts and the car dissolve as they pass beneath instead of being cut off. Two stacked
// backdrop blurs (spec 5M: was six, 16 to 0.5 px; 12 px over the top band and 3 px fading out below it), each masked to its
// band with a soft overlap so no seam shows, and a tint in the page colour on top so the bar's icons keep their contrast
// over the bright 3-D view. ?noblur removes it.
// It also publishes the bar's real bottom edge as --topbar-h (the page scrolls under the bar by that much) and the rail's
// real right edge as --rail-edge (the strip starts there, so there is no blur under the rail) and the page's left edge
// as --page-left (the notification card is centred over the page from there).
import { useLayoutEffect } from 'react';
import { KILL } from '../lib/killSwitch.js';

const RADII = [3, 12];                        // bottom band to top band
const S = 100 / (RADII.length + 1);           // band step: each layer spans three steps, overlapping its neighbour

export default function TopBlur() {
  useLayoutEffect(() => {
    const bar = document.querySelector('.statusbar');
    const rail = document.querySelector('.rail');
    const main = document.querySelector('.main');
    if (!bar) return undefined;
    const root = document.documentElement.style;
    const set = () => {
      root.setProperty('--topbar-h', `${Math.round(bar.getBoundingClientRect().bottom)}px`);
      if (rail) root.setProperty('--rail-edge', `${Math.round(rail.getBoundingClientRect().right)}px`);
      if (main) root.setProperty('--page-left', `${Math.round(main.getBoundingClientRect().left)}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    if (rail) ro.observe(rail);
    if (main) ro.observe(main);
    const mo = new MutationObserver(set);
    mo.observe(bar.parentElement, { childList: true });
    addEventListener('resize', set);
    return () => { ro.disconnect(); mo.disconnect(); removeEventListener('resize', set); };
  }, []);
  if (KILL.blur) return null;
  return (
    <div className="top-blur" aria-hidden>
      {RADII.map((r, k) => {
        const g = `linear-gradient(to top, transparent ${k * S}%, #000 ${(k + 1) * S}%, #000 ${(k + 2) * S}%, transparent ${(k + 3) * S}%)`;
        return <i key={r} style={{ '--r': `${r}px`, '--m': g }} />;
      })}
      <b />
    </div>
  );
}

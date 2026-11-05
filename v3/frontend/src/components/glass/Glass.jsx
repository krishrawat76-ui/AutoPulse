// Liquid Glass for the whole app (@zakisheriff/liquid-glass), on the shared tokens in glass.css. Was the Signature lab's
// own (pages/lab/Glass.jsx, which now re-exports this); there is no lab-only gate any more.
//
//   <GlassTabs>   a tab row: the library's segmented control on Chromium, the app's <Tabs> elsewhere
//   <GButton>     a button: plain frosted glass by default; `refract` gives the library's refracting button (Chromium),
//                 kept for the main actions only (Acknowledge; the landing's Launch dashboard and the ignition Start
//                 refract through useRefract)
//   <GChip>       a pill over the car: frosted, no refraction
//   <GlassSurface> a large glass surface (card, chart, sheet); refracts on Chromium
//   <Refractor>   mounted once in the shell: finds the large glass surfaces on screen (cards, the rail, the doorway, the
//                 notification card, the assistant drawer) and gives each the library's refraction. Small things never refract.
//   useRefract(ref) the same refraction for one element of your own
// Refraction only runs where lib/refraction.js says it can (Chromium, ?glass not solid, no ?noglass, ?refract=off off).
import { GlassButton, GlassSegmented, useRefraction } from '@zakisheriff/liquid-glass';
import '@zakisheriff/liquid-glass/styles.css';
import { useEffect, useRef, useState } from 'react';
import { Tabs } from '../ui.jsx';
import { REFRACTS } from '../../lib/refraction.js';

const SURFACE = { kind: 'surface', strength: 0.6, bezel: 16, thickness: 22 };

/** A tab row. `inline` keeps it at its own width (page headers); otherwise it centres in its card (the lab). */
export function GlassTabs({ items, value, onChange, label, inline = false }) {
  const cls = `glass-tabs${inline ? ' inline' : ''}`;
  if (!REFRACTS) return <div className={cls}><Tabs items={items} value={value} onChange={onChange} /></div>;
  return (
    <div className={cls}>
      <GlassSegmented size="sm" aria-label={label} options={items.map(([, name]) => name)}
        value={Math.max(0, items.findIndex(([id]) => id === value))} onChange={(i) => onChange(items[i][0])} />
    </div>
  );
}

/** A button. variant 'filled' | 'clear' | 'glass'. Frosted (.btn on the glass tokens) unless `refract` on Chromium. */
export const GButton = ({ variant = 'glass', size = 'sm', icon, refract = false, className = '', children, ...rest }) => {
  if (refract && REFRACTS) {
    return <GlassButton variant={variant} size={size} icon={icon} className={`g-btn ${className}`} data-refract="" {...rest}>{children}</GlassButton>;
  }
  const tone = variant === 'filled' ? 'primary' : variant === 'clear' ? 'ghost' : 'g-frost';
  return <button type="button" className={`btn ${tone} ${className}`} {...rest}>{icon}{children}</button>;
};

/** A pill chip over the car (the sensor chips): frosted glass. `ref` is the chip itself: the pins measure it. */
export function GChip({ ref, className = '', children, ...rest }) {
  return <span ref={ref} className={`car-chip g-frost ${className}`} {...rest}>{children}</span>;
}

/** The library's refraction on one element of your own (a big surface, or one of the main actions). */
export function useRefract(ref, enabled = true) {
  useRefraction(ref, SURFACE, REFRACTS && enabled);
}

/** A large glass surface: `kind` 'card' (default) | 'chart' (more opaque) | 'sheet'. Refracts on Chromium. */
export function GlassSurface({ as: Tag = 'div', kind = 'card', className = '', children, ...rest }) {
  const ref = useRef(null);
  useRefract(ref);
  return <Tag ref={ref} className={`glass g-refract g-${kind} ${className}`} {...rest}>{children}</Tag>;
}

// the large surfaces that refract; everything else stays frosted (performance: refraction is the expensive part)
export const REFRACT_SELECTOR = [
  '.main .panel:not(.car-panel)', '.main .glass:not(.car-panel):not(.conn-notice)', '.rail', '.doorway', '.nt-bg', '.agent',
].join(', ');
const MIN_AREA = 160 * 120;
const keys = new WeakMap();
let nextKey = 0;
const keyOf = (el) => { if (!keys.has(el)) keys.set(el, `g${nextKey++}`); return keys.get(el); };                  // smaller than this is not a "large surface"

function One({ el }) {
  const ref = useRef(el);
  ref.current = el;
  // the notification card and the drawer morph (size and corner radius): re-bake the refraction when their box settles,
  // or the bend would keep the shape it had mid-morph (a resize alone doesn't see a radius change)
  const [rev, setRev] = useState('');
  useEffect(() => {
    el.classList.add('g-refract');
    let id = 0;
    if (el.matches('.nt-bg, .agent')) {
      const box = () => `${el.offsetWidth}x${el.offsetHeight}r${getComputedStyle(el).borderTopLeftRadius}`;
      let last = box();
      id = setInterval(() => { const b = box(); if (b !== last) { last = b; setRev(b); } }, 300);
    }
    return () => { clearInterval(id); el.classList.remove('g-refract'); };
  }, [el]);
  useRefraction(ref, rev ? { ...SURFACE, rev } : SURFACE, true);
  return null;
}

/** Mounted once in the shell: keeps the refraction on the large glass surfaces that are on screen (cards scrolled out of
 * view drop it and keep their frosted glass), as pages, cards and the scroll position change. None while the ignition
 * intro plays (html.ign): the dashboard is behind it, and the intro needs every frame. */
export function Refractor() {
  const [els, setEls] = useState([]);
  useEffect(() => {
    if (!REFRACTS) return undefined;
    let raf = 0;
    const scan = () => {
      raf = 0;
      if (document.documentElement.classList.contains('ign')) { setEls((p) => (p.length ? [] : p)); return; }   // the intro owns the screen
      const H = window.innerHeight, W = window.innerWidth;
      const found = [...document.querySelectorAll(REFRACT_SELECTOR)].filter((el) => {
        if (el.matches('.nt-bg, .agent')) return true;
        if (el.offsetWidth * el.offsetHeight < MIN_AREA) return false;
        const r = el.getBoundingClientRect();
        return r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;          // on screen
      });
      setEls((prev) => (prev.length === found.length && prev.every((e, i) => e === found[i]) ? prev : found));
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(scan); };
    const mo = new MutationObserver(later);
    mo.observe(document.body, { childList: true, subtree: true });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });   // the intro starting or ending
    document.addEventListener('scroll', later, { capture: true, passive: true });
    window.addEventListener('resize', later);
    scan();
    return () => { mo.disconnect(); cancelAnimationFrame(raf); document.removeEventListener('scroll', later, { capture: true }); window.removeEventListener('resize', later); };
  }, []);
  return els.map((el) => <One key={keyOf(el)} el={el} />);
}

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
//   <RailLens>    (RailLens.jsx) the rail's glass switch: the segmented control's lens, vertical
// Refraction only runs where lib/refraction.js says it can (Chromium, ?glass not solid, no ?noglass, ?refract=off off).
import { GlassButton, GlassSegmented, useRefraction } from '@zakisheriff/liquid-glass';
import '@zakisheriff/liquid-glass/styles.css';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Tabs } from '../ui.jsx';
import { REFRACTS } from '../../lib/refraction.js';
import { quality, useQuality } from '../../lib/qualityApp.js';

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
  const tier = useQuality();                           // spec 5M §1f: refraction is High only
  if (refract && REFRACTS && tier === 'high') {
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
  const tier = useQuality();                           // spec 5M §1f: refraction is High only
  useRefraction(ref, SURFACE, REFRACTS && enabled && tier === 'high');
}

/** A large glass surface: `kind` 'card' (default) | 'chart' (more opaque) | 'sheet'. Refracts on Chromium. */
export function GlassSurface({ as: Tag = 'div', kind = 'card', className = '', children, ...rest }) {
  const ref = useRef(null);
  useRefract(ref);
  return <Tag ref={ref} className={`glass g-refract g-${kind} ${className}`} {...rest}>{children}</Tag>;
}

// Spec 5M: refraction on at most two surfaces at once, the two that float over the page for a moment: the notification card
// and the assistant drawer. Cards, the rail and the doorway are baked frost (glass.css): bending a page that re-blurs
// every second was the expensive part.
export const REFRACT_SELECTOR = '.nt-bg, .agent';
export const REFRACT_MAX = 2;

// how many surfaces the Refractor bends now, and whether refraction is off altogether (an intro, below High): a small
// lens that may bend for a moment (RailLens) reads it to stay under REFRACT_MAX
let busy = { n: 0, blocked: true };
const busyListeners = new Set();
function setBusy(n, blocked) {
  if (busy.n === n && busy.blocked === blocked) return;
  busy = { n, blocked };
  busyListeners.forEach((l) => l());
}
const subscribeBusy = (l) => { busyListeners.add(l); return () => busyListeners.delete(l); };
export const useRefractBusy = () => useSyncExternalStore(subscribeBusy, () => busy, () => busy);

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

/** Mounted once in the shell: gives the notification card and the assistant drawer their refraction while they're open
 * (REFRACT_SELECTOR, at most REFRACT_MAX). None while an intro plays (html.ign, html.intro-running): the dashboard is
 * behind it, and the intro needs every frame. */
export function Refractor() {
  const [els, setEls] = useState([]);
  useEffect(() => {
    if (!REFRACTS) return undefined;
    let raf = 0;
    const scan = () => {
      raf = 0;
      const html = document.documentElement.classList;
      // an intro owns the screen; below High (spec 5M §1f) there is no refraction at all
      if (html.contains('ign') || html.contains('intro-running') || quality.tier !== 'high') { setBusy(0, true); setEls((p) => (p.length ? [] : p)); return; }
      const found = [...document.querySelectorAll(REFRACT_SELECTOR)].slice(0, REFRACT_MAX);
      setBusy(found.length, false);
      setEls((prev) => (prev.length === found.length && prev.every((e, i) => e === found[i]) ? prev : found));
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(scan); };
    const mo = new MutationObserver(later);
    mo.observe(document.body, { childList: true, subtree: true });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });   // the intro starting or ending, the tier
    scan();
    return () => { mo.disconnect(); cancelAnimationFrame(raf); setBusy(0, true); };
  }, []);
  return els.map((el) => <One key={keyOf(el)} el={el} />);
}

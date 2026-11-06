// Island pills (spec 5C §4): a header pill that expands like the Dynamic Island. Click, Enter or Space opens it (hover
// only highlights). In order:
//   1. the pill squeezes a little and its small label blurs out (120 ms);
//   2. the surface morphs to the content's size on a spring (400 / 29: one soft overshoot), growing down over the
//      page as an overlay, so the bar never gets taller; its width pushes the pills beside it along the row (a softer
//      spring, 30 ms later);
//   3. the content blurs in and sharpens last (from 90 ms, 220 ms).
// Collapsing runs it backwards. One island open at a time; Esc, a click outside or a second click closes it, and
// focus stays on (or returns to) the pill. No motion library: WAAPI keyframes sampled from the spring (lib/spring.js),
// FLIP for the neighbours, and the surface's corner radius corrected per keyframe so a scaled surface never smears.
// Reduced motion: a 120 ms fade. ?noisland: no animation at all. Dev: window.__island.open('rpm' | 'state' | 'dev').
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ISLAND, NEIGHBOUR } from '../lib/spring.js';
import { KILL } from '../lib/killSwitch.js';
import { DEBUG_ON } from '../lib/debugFlags.js';

// ---- one open at a time
let openId = null;
const subs = new Set();
const setOpen = (id) => { if (openId === id) return; openId = id; subs.forEach((f) => f()); };
export const islands = {
  open: (id) => setOpen(id),
  close: () => setOpen(null),
  toggle: (id) => setOpen(openId === id ? null : id),
  get: () => openId,
};
const useOpenId = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => openId, () => null);
if (typeof window !== 'undefined' && DEBUG_ON) window.__island = islands;

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const R_OPEN = 18;              // px: the expanded surface's corner radius
const SQUEEZE = 60, SQ = 0.96;  // ms and scale of the squeeze before the morph
const OUT = 120;                // ms: the label blurs out
const NEIGHBOUR_DELAY = 30;     // ms: the pills beside it start sliding this long after the surface, opening or closing
const IN_AT = 90, IN = 220;     // ms: the content blurs in, from the start of the morph

/** Keyframes for the surface: squeeze, then the spring from the pill's size to the card's, radius kept round. */
function surfaceFrames(w0, h0, w1, h1, collapse) {
  const fr = [];
  const total = (collapse ? 0 : SQUEEZE) + ISLAND.duration;
  const n = Math.max(16, Math.round(ISLAND.duration / 16));
  const rOf = (w, h, k) => `${(R_OPEN + (h0 / 2 - R_OPEN) * (1 - k)) * (w1 / w)}px / ${(R_OPEN + (h0 / 2 - R_OPEN) * (1 - k)) * (h1 / h)}px`;
  const at = (s, offset) => {
    const w = w0 + (w1 - w0) * s, h = h0 + (h1 - h0) * s;
    fr.push({ offset, transform: `scale(${w / w1}, ${h / h1})`, borderRadius: rOf(w, h, Math.min(1, Math.max(0, s))) });
  };
  if (!collapse) {
    at(0, 0);
    const w = w0 * SQ, h = h0 * SQ;
    fr.push({ offset: SQUEEZE / total, transform: `scale(${w / w1}, ${h / h1})`, borderRadius: rOf(w, h, 0) });
    for (let i = 1; i <= n; i++) at(ISLAND.at(i / n), (SQUEEZE + (i / n) * ISLAND.duration) / total);
  } else {
    for (let i = 0; i <= n; i++) at(1 - ISLAND.at(i / n), i / n);
  }
  return { frames: fr, duration: total };
}

/**
 * FLIP: everything after `slot` in its row slides from where it was to where it is now. `before` holds where each one
 * was *on screen* (a slide still running counts), and a running slide is cancelled first, so a pill that is pushed again
 * mid-slide carries on from where it is instead of jumping. The delay is the same whether the row opens or closes.
 */
const sliding = new WeakMap();
function pushNeighbours(slot, before) {
  if (!before) return;
  for (const [el] of before) { sliding.get(el)?.cancel(); sliding.delete(el); }
  for (const [el, x] of before) {
    const dx = x - el.getBoundingClientRect().left;
    if (Math.abs(dx) < 0.5) continue;
    const a = el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }],
      { duration: NEIGHBOUR.duration, delay: NEIGHBOUR_DELAY, easing: NEIGHBOUR.linear, fill: 'backwards' });
    sliding.set(el, a);
    a.onfinish = a.oncancel = () => { if (sliding.get(el) === a) sliding.delete(el); };
  }
}
const neighbours = (slot) => {
  const row = slot.parentElement;
  return row ? [...row.children].filter((el) => el !== slot && (slot.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) : [];
};
const snapshot = (slot) => neighbours(slot).map((el) => [el, el.getBoundingClientRect().left]);

/** The widest the card may be: up to the bar's right-hand icons, and never wider than the window minus the rail. */
function capWidth(slot) {
  const left = slot.getBoundingClientRect().left;
  const right = document.querySelector('.statusbar .right')?.getBoundingClientRect().left ?? innerWidth;
  return Math.max(220, Math.min(right - 12 - left, innerWidth - 92 - 32));
}

/**
 * <Island id="rpm" label={<>2,458 rpm</>} title="Engine speed">…the expanded content…</Island>
 * `label` is the collapsed pill; `children` the expanded content (its own size: a chart or a sentence).
 */
export function Island({ id, label, children, className = '' }) {
  const openNow = useOpenId() === id;
  const [mounted, setMounted] = useState(openNow);
  const slot = useRef(null), btn = useRef(null), lbl = useRef(null), card = useRef(null), bg = useRef(null), body = useRef(null);
  const pill = useRef(null);                 // the collapsed pill's size, taken before it opens
  const anims = useRef([]);
  const uid = useId().replace(/[^a-z0-9]/gi, '');
  const btnId = `island-${id}-${uid}`, regionId = `${btnId}-r`;

  const stop = () => { anims.current.forEach((a) => a.cancel()); anims.current = []; };
  const run = (el, frames, opts) => { if (!el) return null; const a = el.animate(frames, opts); anims.current.push(a); return a; };

  // open: mount the card first, then measure and animate in a layout effect (before paint)
  useEffect(() => {
    if (openNow && !mounted) {
      const r = btn.current.getBoundingClientRect();
      pill.current = { w: r.width, h: r.height, before: snapshot(slot.current) };
      setMounted(true);
    }
  }, [openNow, mounted]);

  useLayoutEffect(() => {
    if (!mounted || !openNow || !card.current) return;
    stop();
    const s = slot.current;
    const { w: w0, h: h0, before } = pill.current ?? { w: btn.current.offsetWidth, h: btn.current.offsetHeight, before: null };
    card.current.style.maxWidth = `${capWidth(s)}px`;
    const w1 = card.current.offsetWidth, h1 = card.current.offsetHeight;
    s.style.width = `${w1}px`;                                 // width pushes the neighbours along the row
    if (lbl.current) lbl.current.style.opacity = '0';          // the small label stays out while it is open
    if (KILL.island) return;
    if (reduced()) {
      run(card.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
      return;
    }
    pushNeighbours(s, before);
    // 5M step 4: no fill: the inline opacity 0 above already holds the end, and a held blur(6px) filter stayed on the label
    // for as long as the island was open
    run(lbl.current, [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(6px)' }], { duration: OUT, easing: 'ease-in' });
    const { frames, duration } = surfaceFrames(w0, h0, w1, h1, false);
    run(bg.current, frames, { duration, easing: 'linear', fill: 'backwards' });
    run(body.current, [{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)' }],
      { duration: IN, delay: SQUEEZE + IN_AT, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards' });
  }, [mounted, openNow]);

  // close: content out, the surface back into the pill, the neighbours home, then unmount
  useLayoutEffect(() => {
    if (openNow || !mounted || !card.current) return;
    stop();
    const s = slot.current;
    const done = () => {
      if (lbl.current) lbl.current.style.opacity = '';
      setMounted(false);
      if (!KILL.island && !reduced()) {
        lbl.current?.animate([{ opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: 160, easing: 'ease-out' });
      }
    };
    if (KILL.island) { done(); return; }
    if (reduced()) { run(card.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }).onfinish = done; return; }
    const w1 = card.current.offsetWidth, h1 = card.current.offsetHeight;
    const w0 = btn.current.offsetWidth, h0 = btn.current.offsetHeight;
    // the row closes up now, on the same clock as it opened up (not after the surface has shrunk), so a pill opened
    // straight after this one is never shoved sideways mid-morph
    const before = snapshot(s);
    s.style.width = '';
    pushNeighbours(s, before);
    run(body.current, [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(6px)' }], { duration: OUT, easing: 'ease-in', fill: 'forwards' });
    const { frames } = surfaceFrames(w0, h0, w1, h1, true);
    const shrink = SQUEEZE + ISLAND.duration;                  // as long as the open
    const a = run(bg.current, frames, { duration: shrink, easing: 'linear', fill: 'forwards' });
    run(card.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 90, delay: shrink - 90, fill: 'forwards' });
    a.onfinish = done;
  }, [openNow]);

  // Esc and a click outside close it; focus stays on the pill
  useEffect(() => {
    if (!openNow) return undefined;
    const key = (e) => { if (e.key === 'Escape') { islands.close(); btn.current?.focus({ preventScroll: true }); } };
    const down = (e) => { if (!slot.current?.contains(e.target)) islands.close(); };
    addEventListener('keydown', key);
    addEventListener('pointerdown', down, true);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', down, true); };
  }, [openNow]);
  useEffect(() => () => { if (openId === id) islands.close(); }, [id]);   // a page that unmounts takes its island with it

  return (
    <span ref={slot} className={`island ${mounted ? 'is-open' : ''} ${className}`} data-island={id}>
      <button ref={btn} id={btnId} type="button" className="hpill island-pill" aria-expanded={openNow} aria-controls={mounted ? regionId : undefined}
        onClick={() => islands.toggle(id)}>
        <span ref={lbl} className="island-label">{label}</span>
      </button>
      {mounted && (
        <div ref={card} id={regionId} role="region" aria-labelledby={btnId} className="island-card">
          <i ref={bg} className="island-bg" aria-hidden />
          <div ref={body} className="island-body">{children}</div>
        </div>
      )}
    </span>
  );
}

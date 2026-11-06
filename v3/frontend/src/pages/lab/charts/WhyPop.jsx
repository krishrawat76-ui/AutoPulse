// The Detectors card's Why? pop-out: a frosted glass sheet anchored to the card's left edge, over the stage, with every
// "furthest from normal" row at full width (no truncation, no scrolling). It grows out of the Why? button and back into
// it with the notification card's own motion (components/notify/motion.js: 450 ms, an ease-out with no bounce, the text
// last); reduced motion: a 120 ms fade. Frosted, never refracting (the two-surface cap is untouched) and not in the
// stage's frost rects (it is outside .main). Closes on Esc, a click outside, focus leaving it, or Why? again; focus moves
// in on open and back to Why? on close.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Term } from '../../../components/Term.jsx';
import { bodyIn, enterFrames, exitFrames } from '../../../components/notify/motion.js';
import { TITLE, WhyRows } from './WhyList.jsx';

export const POP_W = 380, POP_GAP = 12;
const OPEN_EVENT = 'ap-lab-why-open';
/** Open the pop-out from elsewhere on the page (the "Why · where · what next" card's Why row). */
export const openWhy = () => dispatchEvent(new Event(OPEN_EVENT));
/** The Detectors card listens: `fn` opens its sheet. */
export function useOpenWhy(fn) {
  useEffect(() => { addEventListener(OPEN_EVENT, fn); return () => removeEventListener(OPEN_EVENT, fn); }, [fn]);
}
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const centre = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const inHover = (el) => !!el?.closest?.('.term-card');       // a row's hover card is part of the sheet for closing

/**
 * Where the sheet sits: its right edge POP_GAP left of the card, its top level with the Why? button's (below the
 * Diagnosis headline at the top of the stage), inside the window.
 */
export function placeSheet(card, btnTop, h, vw, vh, top0 = 8) {
  const left = Math.max(8, card.left - POP_GAP - POP_W);
  const top = Math.max(top0, Math.min(btnTop - 8, vh - h - 12));
  return { left: Math.round(left), top: Math.round(top) };
}

export default function WhyPop({ id, open, onClose, cardRef, buttonRef, why, status }) {
  const [mounted, setMounted] = useState(open);
  const [pos, setPos] = useState(null);
  const sheet = useRef(null), bg = useRef(null), body = useRef(null);
  const anims = useRef([]);
  const entered = useRef(false);
  const head = useId();

  const stop = () => { anims.current.forEach((a) => a.cancel()); anims.current = []; };
  const run = (el, frames, opts) => { if (!el) return null; const a = el.animate(frames, opts); anims.current.push(a); return a; };

  useLayoutEffect(() => { if (open) setMounted(true); }, [open]);

  // follow the card while mounted (the page scrolls inside .main; the window resizes; the sheet's own height changes)
  useLayoutEffect(() => {
    if (!mounted) { setPos(null); return undefined; }
    const bar = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 56;
    const place = () => {
      const c = cardRef.current?.getBoundingClientRect(), bt = buttonRef.current?.getBoundingClientRect();
      if (!c || !bt || !sheet.current) return;
      const next = placeSheet(c, bt.top, sheet.current.offsetHeight, innerWidth, innerHeight, bar() + 8);
      setPos((p) => (p && p.left === next.left && p.top === next.top ? p : next));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(sheet.current);
    document.addEventListener('scroll', place, { capture: true, passive: true });
    addEventListener('resize', place);
    return () => { ro.disconnect(); document.removeEventListener('scroll', place, { capture: true }); removeEventListener('resize', place); };
  }, [mounted, cardRef, buttonRef]);

  const geometry = () => {
    const r = sheet.current.getBoundingClientRect(), bb = buttonRef.current.getBoundingClientRect();
    return { a: centre(bb), b: centre(r), w: r.width, h: r.height, bw: bb.width, bh: bb.height };
  };

  // ---- enter: out of the Why? button, once it is placed; focus moves in
  useLayoutEffect(() => {
    if (!open || !mounted || !pos || entered.current || !sheet.current) return;
    entered.current = true;
    stop();
    if (reduced()) {
      for (const el of [bg.current, body.current]) run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
    } else if (buttonRef.current) {
      const { card: cf, bg: bf, clip, duration } = enterFrames(geometry());
      run(sheet.current, cf, { duration, easing: 'linear' });
      run(bg.current, bf, { duration, easing: 'linear' });
      run(body.current, clip, { duration, easing: 'linear' });
      const b = bodyIn();
      run(body.current, b.frames, b.options);
    }
    sheet.current.focus({ preventScroll: true });
  }, [open, mounted, pos]);

  // ---- exit: back into the button; focus returns to it if it was inside
  useLayoutEffect(() => {
    if (open || !mounted || !sheet.current) return;
    entered.current = false;
    const el = document.activeElement;
    if (sheet.current.contains(el) || el === document.body || inHover(el)) buttonRef.current?.focus({ preventScroll: true });
    stop();
    const done = () => setMounted(false);
    if (reduced() || !buttonRef.current) {
      const a = run(sheet.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-in', fill: 'forwards' });
      a.onfinish = done;
      return;
    }
    const { card: cf, bg: bf, body: yf, duration } = exitFrames(geometry());
    const a = run(sheet.current, cf, { duration, easing: 'linear', fill: 'forwards' });
    run(bg.current, bf, { duration, easing: 'linear', fill: 'forwards' });
    run(body.current, yf, { duration, easing: 'linear', fill: 'forwards' });
    a.onfinish = done;
  }, [open, mounted]);

  useEffect(() => () => stop(), []);

  // ---- closing: Esc, a press outside the sheet and the button, focus leaving to somewhere else
  useEffect(() => {
    if (!open) return undefined;
    const outside = (t) => !sheet.current?.contains(t) && !buttonRef.current?.contains(t) && !inHover(t);
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const a = document.activeElement;
      if (a && a !== document.body && outside(a)) return;           // Esc elsewhere (the assistant, a field) is not ours
      e.preventDefault();
      buttonRef.current?.focus({ preventScroll: true });
      onClose();
    };
    const onDown = (e) => { if (outside(e.target)) onClose(); };
    const onFocus = (e) => { if (e.target instanceof Element && outside(e.target)) onClose(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('focusin', onFocus);
    };
  }, [open, onClose, buttonRef]);

  if (!mounted) return null;
  return createPortal(
    <div ref={sheet} id={id} className="why-pop" role="dialog" aria-modal="false" aria-labelledby={head} tabIndex={-1}
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}>
      <i ref={bg} className="why-pop-bg" aria-hidden />
      <div ref={body} className="why-pop-body">
        <h3 id={head} className="why__title"><Term id="furthest">{TITLE}</Term></h3>
        <WhyRows why={why} status={status} />
      </div>
    </div>,
    document.body,
  );
}

// Hover cards (spec 5B B3): the second level of every piece of information. <Term id="deviation">Deviation</Term>
// is a label with a dotted underline; hovering it for 250 ms, focusing it or tapping it opens a small solid-glass
// card with the glossary's one or two sentences, and "Details →" when the page's Details drawer has more.
// <Hint id="markServiced"><button …/></Hint> gives an existing button the same card on hover and focus, while
// its click stays its own. One card is open at a time; Esc, a tap outside or leaving closes it.
import { Children, cloneElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { glossaryText } from '../copy/glossary.js';
import { useDetails } from './details.jsx';
import '../term.css';

const OPEN_DELAY = 250, CLOSE_DELAY = 140, GAP = 8, EDGE = 8;

// the one open card, shared by every trigger on the page
let openKey = null;
const subs = new Set();
const setOpenKey = (k) => { if (openKey !== k) { openKey = k; subs.forEach((f) => f()); } };
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

function useCard() {
  const key = useId();
  const open = useSyncExternalStore(subscribe, () => openKey === key, () => false);
  const timer = useRef(0);
  const clear = () => clearTimeout(timer.current);
  const api = useRef(null);
  api.current = {
    key, open,
    show: () => { clear(); setOpenKey(key); },
    hide: () => { clear(); if (openKey === key) setOpenKey(null); },
    showSoon: () => { clear(); timer.current = setTimeout(() => setOpenKey(key), OPEN_DELAY); },
    hideSoon: () => { clear(); timer.current = setTimeout(() => { if (openKey === key) setOpenKey(null); }, CLOSE_DELAY); },
    cancel: clear,
  };
  useEffect(() => () => { clear(); if (openKey === key) setOpenKey(null); }, [key]);
  return api.current;
}

/** The card itself, portalled to <body> and placed below the trigger (above when there is no room), never on it. */
function Card({ anchor, card, entry, link, onDetails, interactive }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    const el = ref.current;
    if (!a || !el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    const vw = window.innerWidth, vh = window.innerHeight;
    let top = a.bottom + GAP, up = false;
    if (top + h > vh - EDGE && a.top - GAP - h >= EDGE) { top = a.top - GAP - h; up = true; }
    const left = Math.min(Math.max(a.left, EDGE), vw - w - EDGE);
    setPos((p) => (p && p.top === top && p.left === left ? p : { top, left, up }));
  }, [anchor]);
  useLayoutEffect(() => {
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [place]);

  return createPortal(
    <div ref={ref} id={card.cardId} className={`term-card solid-glass ${pos ? 'on' : ''} ${pos?.up ? 'up' : ''}`}
      role={interactive ? 'dialog' : 'tooltip'} aria-modal={interactive ? 'false' : undefined}
      aria-label={interactive ? entry.label : undefined}
      style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }}
      onPointerEnter={card.cancel} onPointerLeave={(e) => e.pointerType !== 'touch' && card.hideSoon()}>
      <b>{entry.label}</b>
      <span>{entry.hover}</span>
      {link && <button type="button" className="term-more" onClick={onDetails}>Details →</button>}
    </div>,
    document.body,
  );
}

/** Esc and a tap outside close the open card; Esc does not also leave the page's own Esc handling (inspect). */
function useDismiss(card, anchor) {
  useEffect(() => {
    if (!card.open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); card.hide(); } };
    const onDown = (e) => {
      if (anchor.current?.contains(e.target) || document.getElementById(card.cardId)?.contains(e.target)) return;
      card.hide();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onDown, true); };
  }, [card.open]); // eslint-disable-line react-hooks/exhaustive-deps
}

function resolve(id, vars, hover, label) {
  const g = glossaryText(id, vars) ?? { id, label: label ?? '', hover: '', detail: null };
  return { ...g, hover: hover ?? g.hover, label: label ?? g.label };
}

/**
 * A glossary term. children: the visible label (defaults to the entry's). hover / label override the entry's
 * text for a one-off card (e.g. a row's full sentence). detail={false} drops the Details link.
 */
export function Term({ id, vars, hover, label, children, className = '', detail = true }) {
  const anchor = useRef(null);
  const card = useCard();
  card.cardId = `term-${card.key.replace(/[^a-z0-9]/gi, '')}`;
  const details = useDetails();
  const entry = resolve(id, vars, hover, label);
  const link = detail && !!entry.detail && !!details?.has(id);
  useDismiss(card, anchor);
  const onDetails = () => { card.hide(); details.open(id); };

  return (
    <>
      <button ref={anchor} type="button" className={`term ${className}`}
        aria-describedby={card.open && !link ? card.cardId : undefined}
        aria-expanded={link ? card.open : undefined} aria-controls={link && card.open ? card.cardId : undefined}
        onPointerEnter={(e) => e.pointerType !== 'touch' && card.showSoon()}
        onPointerLeave={(e) => e.pointerType !== 'touch' && card.hideSoon()}
        onFocus={(e) => { if (e.target.matches(':focus-visible')) card.show(); }}
        onBlur={(e) => { if (!document.getElementById(card.cardId)?.contains(e.relatedTarget)) card.hideSoon(); }}
        onClick={() => (card.open ? (link ? null : card.hide()) : card.show())}>
        {children ?? entry.label}
      </button>
      {card.open && entry.hover && <Card anchor={anchor} card={card} entry={entry} link={link} onDetails={onDetails} interactive={link} />}
    </>
  );
}

/** A hover card on an existing control (a button that does something): hover and focus only, no Details link. */
export function Hint({ id, vars, hover, children }) {
  const anchor = useRef(null);
  const card = useCard();
  card.cardId = `hint-${card.key.replace(/[^a-z0-9]/gi, '')}`;
  const entry = resolve(id, vars, hover);
  useDismiss(card, anchor);
  const child = Children.only(children);
  const call = (fn, e) => fn?.(e);
  return (
    <>
      {cloneElement(child, {
        ref: anchor,
        'aria-describedby': card.open ? card.cardId : undefined,
        onPointerEnter: (e) => { call(child.props.onPointerEnter, e); if (e.pointerType !== 'touch') card.showSoon(); },
        onPointerLeave: (e) => { call(child.props.onPointerLeave, e); if (e.pointerType !== 'touch') card.hideSoon(); },
        onFocus: (e) => { call(child.props.onFocus, e); if (e.target.matches(':focus-visible')) card.show(); },
        onBlur: (e) => { call(child.props.onBlur, e); card.hideSoon(); },
        onClick: (e) => { card.hide(); call(child.props.onClick, e); },
      })}
      {card.open && entry.hover && <Card anchor={anchor} card={card} entry={entry} link={false} interactive={false} />}
    </>
  );
}

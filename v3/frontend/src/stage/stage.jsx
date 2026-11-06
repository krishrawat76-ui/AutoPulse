// The persistent car stage, React side (TorqueTwin v4, spec 01 §2). One 3-D car lives in the app shell for
// the whole session; pages never render a canvas. They mark an empty slot where the car should stand and
// say what it should do:
//   useCarShot(slotRef, { shot: 'turntable', anchor: 0.68 })                 Cockpit
//   useCarShot(slotRef, { shot: 'engine-dive', anchor: 0.68 })               Signature lab
//   useCarShot(slotRef, { shot: zone ? 'focus' : 'inspect', zone, drag })   Health check
//   (nothing)                                                                tabs without the car: 'away'
// This module holds no three.js: the WebGL side (StageCanvas.jsx) is a lazy chunk, so panels paint first.
import { createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DEBUG } from '../lib/debugFlags.js';

const StageCtx = createContext(null);
const PageCtx = createContext(true);
const StageCanvas = lazy(() => import('./StageCanvas.jsx'));

/** The mutable store the canvas reads every frame (no per-frame React state). */
function createStore() {
  const store = {
    spec: { shot: 'away' },
    owner: null,
    dirty: true,
    pending: null,              // the tab transition chosen by the shell, applied with the next shot
    pins: new Set(),            // { zone, pin, path, chip } registered by <CarPins>
    wakers: new Set(),          // StageCanvas: switch the frame loop back on
    log: [],                    // the last transitions (debug, e2e)
    setShot(token, spec) {
      store.owner = token;
      store.spec = spec;
      store.dirty = true;
      store.wake();
    },
    clearShot(token) {
      if (store.owner !== token) return;
      store.owner = null;
      store.spec = { shot: 'away' };
      store.dirty = true;
      store.wake();
    },
    /** The shell switched tabs: play this transition with the next shot (it may be 'away'). */
    navigate(transition) {
      store.pending = transition;
      store.dirty = true;
      store.wake();
    },
    wake() { store.wakers.forEach((fn) => fn()); },
  };
  return store;
}

/**
 * Wraps the shell. type: the paired car type (null before one is known); zones: the zone statuses the
 * pages already compute (after the severity ladder); theme: re-styles the linework; backdrop: drawn behind the canvas;
 * hint: the last paired car type (localStorage), downloaded before the live link says which car this is;
 * mood: the car's health, 'ok' | 'warning' | 'critical', which tints the floor pool under the car (the only place health colour
 * is used as light; everywhere else it marks a status element).
 */
export function CarStageProvider({ type, hint = null, zones, theme, mood = 'ok', backdrop = null, children }) {
  const store = useMemo(createStore, []);
  store.mood = mood;                      // read every frame by the canvas (no React state per frame)
  useEffect(() => { store.wake(); }, [store, mood]);   // the pool eases to the new tint
  const zonesKey = JSON.stringify(zones ?? {});
  useEffect(() => {
    if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) window.__stage = store;
  }, [store]);
  return (
    <StageCtx.Provider value={store}>
      {backdrop}
      {!DEBUG.nostage && (
        <Suspense fallback={null}>
          <StageCanvas store={store} type={type} hint={hint} zonesKey={zonesKey} theme={theme} />
        </Suspense>
      )}
      {children}
    </StageCtx.Provider>
  );
}

export const useStage = () => useContext(StageCtx);

/** The shell marks which page is current; a page that is leaving (its panels fading out) is not. */
export function PageScope({ active, children }) {
  return <PageCtx.Provider value={active}>{children}</PageCtx.Provider>;
}
export const usePageActive = () => useContext(PageCtx);

const rectOf = (el) => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/**
 * Put the car in this page's slot. slotRef: the empty element the car is framed in (null for 'away').
 * opts: { shot, zone, drag, anchor } (anchor: where across the slot the car's centre sits, 0..1).
 */
export function useCarShot(slotRef, opts) {
  const store = useStage();
  const active = usePageActive();
  const key = JSON.stringify([opts.shot, opts.zone ?? null, !!opts.drag, opts.anchor ?? 0.5]);
  useLayoutEffect(() => {
    if (!store || !active) return undefined;
    const token = {};
    store.setShot(token, {
      shot: opts.shot, zone: opts.zone ?? null, drag: !!opts.drag, anchor: opts.anchor ?? 0.5,
      slot: () => slotRef?.current ?? null,
      measure: () => rectOf(slotRef?.current),
    });
    return () => store.clearShot(token);
  }, [store, active, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Pins and leader lines that follow the car (spec 01 §4). The chips stay where the page put them; each frame
 * the stage projects the zone's centre and moves the pin, and redraws the curve from the chip to it.
 * items: [{ zone, status, chip: ref to the chip element, at: optional [forward, up, side] offset in metres }]
 */
export function CarPins({ items }) {
  const store = useStage();
  const active = usePageActive();
  const pinRefs = useRef([]);
  const pathRefs = useRef([]);
  const key = items.map((i) => `${i.id ?? i.zone}:${i.status}:${i.at ?? ''}`).join('|');
  useLayoutEffect(() => {
    if (!store || !active) return undefined;
    const regs = items.map((it, i) => ({ zone: it.zone, at: it.at, pin: pinRefs.current[i], path: pathRefs.current[i], chip: it.chip }));
    regs.forEach((r) => store.pins.add(r));
    store.wake();
    return () => regs.forEach((r) => store.pins.delete(r));
  }, [store, active, key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!active) return null;
  return createPortal(
    <div className="car-pins" aria-hidden>
      <svg className="car-leaders">
        {items.map((it, i) => <path key={it.id ?? it.zone} ref={(el) => { pathRefs.current[i] = el; }} className={`leader s-${it.status ?? 'ok'}`} />)}
      </svg>
      {items.map((it, i) => <i key={it.id ?? it.zone} ref={(el) => { pinRefs.current[i] = el; }} className={`car-pin s-${it.status ?? 'ok'}`} />)}
    </div>,
    document.body,
  );
}

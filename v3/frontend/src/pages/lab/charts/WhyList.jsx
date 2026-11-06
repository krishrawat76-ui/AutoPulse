// Chart 2 (spec 5G): "What's furthest from normal right now". The "Why?" disclosure inside the Detectors card, closed by
// default and remembered per viewer. Up to five rows, the measured signals furthest from this car's own normal: the plain
// name, a track with the normal range shaded and a dot for now (ink inside the range, the status colour outside), and a
// plain word (normal / unusual / far off). The numbers live in the row's hover. These are measured in the browser from
// the spectrum, the engine orders and the crank speed; they are not the alarm's own scores (the backend does not send those).
//
// It is the card's middle zone: the card has a fixed height (the page grid gives it), so this area scrolls instead of
// growing. Rows have a fixed height (one line, an ellipsis), keep their order until a signal clearly overtakes another
// (stableRows), and slide to a new place with a transform. Closed, it holds only a one-line hint.
import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { Hint, Term } from '../../../components/Term.jsx';
import { glossaryText } from '../../../copy/glossary.js';
import { BASELINE_MIN, useLabStore } from '../labStore.js';
import { FEATURE_IDS } from './features.js';
import { directionWord, distances, furthest, risingFor, stableRows, trackOf } from './stats.js';
import { GAP_S } from './stack.js';
import { GButton } from '../Glass.jsx';
import { useFlag } from './remembered.js';
import { learningLine } from './normalSpectrum.js';

export const WHY_KEY = 'ap-lab-why-open';
const TONE = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };
export const TITLE = 'What\'s furthest from normal right now';
export const HINT = 'Open Why? to see which signals are furthest from normal.';
const SHOWN = 5;          // rows kept
const FAR_Z = 2.5;        // "much higher / lower" (stats.directionWord)
const FAR_HOLD_S = 3;     // the card's sentence keeps "a few signals are well above it" this long after the last far row
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The rows for one second: [{ id, z, side, word, track, hover }] (empty when everything is within normal). `prevIds`, the
 * order shown a second ago, keeps the order calm (stableRows).
 */
export function rowsFor(store, context, prevIds = null) {
  const stats = store.featBase[context];
  if (!stats) return { state: 'learning', n: 0, rows: [] };
  const vec = store.series[store.series.length - 1]?.v;
  if (!vec?.length) return { state: 'learning', n: 0, rows: [] };
  const n = stats.n[0];
  if (n < BASELINE_MIN) return { state: 'learning', n, rows: [] };
  const dist = distances(stats, vec, BASELINE_MIN);
  const last = store.series.length - 1, before = store.series[last - 1];
  const prevOk = before?.v?.length && store.series[last].c - before.c <= GAP_S;          // a gap: nothing carries over
  const prev = prevOk ? distances(stats, before.v, BASELINE_MIN) : null;
  const all = furthest(dist, Infinity, { prev: prev ?? dist.map(() => ({ z: NaN })) }).map((d) => ({ ...d, id: FEATURE_IDS[d.i] }));
  const rows = stableRows(prevIds, all, { max: SHOWN }).map(({ i, id, z, side }) => {
    const sd = Math.sqrt(stats.m2[i] / (stats.n[i] - 1));
    const name = glossaryText(`feature.${id}`)?.label ?? id;
    const held = risingFor(store.series, i, stats, BASELINE_MIN);
    const tail = held >= 3 ? ` · ${side > 0 ? 'above' : 'below'} normal for ${held} s` : '';
    return {
      id, name, z, side, word: directionWord(z, side), track: trackOf(stats.mean[i], Math.max(sd, 1e-6), vec[i]),
      hover: `${name} · ${z.toFixed(1)}× further from normal than usual${tail}`,
    };
  });
  return { state: rows.length ? 'rows' : 'normal', n, rows };
}

/** 'above' when a shown row is "much higher", 'below' when the only far ones are "much lower", else null. */
export function farOf(rows) {
  const far = rows.filter((r) => r.z > FAR_Z && r.side);
  if (!far.length) return null;
  return far.some((r) => r.side > 0) ? 'above' : 'below';
}

/**
 * The Detectors card's rows, worked out once per new second (whether Why? is open or not, so opening it never changes
 * the card's sentence): { state, n, rows, far }. `far` holds for FAR_HOLD_S after the last far row, so a signal hovering
 * at the cut-off does not flip the sentence every second.
 */
export function useWhyRows(context) {
  const store = useLabStore();
  const memo = useRef({ key: null, out: null, ids: null, far: null, farUntil: -Infinity });
  const last = store.series[store.series.length - 1];
  const key = `${context}|${last?.c}|${store.featBase[context]?.n[0] ?? 0}|${store.car}`;
  const m = memo.current;
  if (m.key !== key) {
    const out = rowsFor(store, context, m.ids);
    const c = last?.c ?? 0, now = farOf(out.rows);
    const learning = out.state === 'learning';                 // nothing learned (a new car, Mark serviced): no hold
    if (now) { m.far = now; m.farUntil = c + FAR_HOLD_S; } else if (learning || c >= m.farUntil) m.far = null;
    m.key = key; m.ids = out.rows.map((r) => r.id); m.out = { ...out, far: m.far };
  }
  return m.out;
}

/** The toggle button for the Detectors card: aria-controls points at the panel below. */
export function WhyToggle({ panelId }) {
  const [open, setOpen] = useFlag(WHY_KEY, false);
  return <GButton variant="clear" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>Why?</GButton>;
}

/** The scroll area's edge fades: data-more-top / data-more-bottom while there is more to scroll that way. */
function useEdgeFades(ref) {
  const update = useRef(() => {});
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const set = (name, on) => { if (on) { if (!(name in el.dataset)) el.dataset[name] = ''; } else delete el.dataset[name]; };
    update.current = () => {
      set('moreTop', el.scrollTop > 1);
      set('moreBottom', el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    };
    const on = () => update.current();
    el.addEventListener('scroll', on, { passive: true });
    const ro = new ResizeObserver(on);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    on();
    return () => { el.removeEventListener('scroll', on); ro.disconnect(); };
  }, [ref]);
  useLayoutEffect(() => update.current());       // after every update: rows may have come or gone
}

/** A moved row slides from where it was (FLIP, transform only); a new row fades in. Nothing animates under reduced motion. */
function useRowMoves(rows) {
  const els = useRef(new Map());
  const was = useRef(new Map());
  useLayoutEffect(() => {
    const calm = reduced();
    const next = new Map();
    for (const r of rows) {
      const el = els.current.get(r.id);
      if (!el) continue;
      const y = el.offsetTop;                    // layout position: a running slide's transform does not count
      next.set(r.id, y);
      if (calm) continue;
      const y0 = was.current.get(r.id);
      if (y0 == null) { if (was.current.size) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }); }
      else if (Math.abs(y0 - y) > 0.5) el.animate([{ transform: `translateY(${y0 - y}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    }
    was.current = next;
  });
  return (id) => (el) => { if (el) els.current.set(id, el); else els.current.delete(id); };
}

function WhyOpen({ why, status, head }) {
  const { state, n, rows } = why;
  const scroll = useRef(null);
  useEdgeFades(scroll);
  const refOf = useRowMoves(state === 'rows' ? rows : []);
  const tone = TONE[status] ?? 'var(--lab-excess)';
  return (
    <>
      <h3 id={head} className="why__title"><Term id="furthest">{TITLE}</Term></h3>
      {/* stays mounted while open, so its scroll position survives every update */}
      <div ref={scroll} className="why__scroll" tabIndex={0} aria-label="Signals furthest from normal (scrollable)">
        <div className="why__list">
          {state === 'learning' && <p className="why__note">{learningLine(n, BASELINE_MIN)}</p>}
          {state === 'normal' && <p className="why__note">Every signal is within this car's normal.</p>}
          {state === 'rows' && (
            <ul className="why__rows">
              {rows.map((r) => (
                <li key={r.id} ref={refOf(r.id)}>
                  <Hint id={`why.${r.id}`} hover={r.hover}>
                    <div className="why__row" tabIndex={0}>
                      <span className="why__name" title={r.name}>{r.name}</span>
                      <span className="why__track" aria-hidden>
                        <i className="why__range" style={{ left: `${r.track.lo}%`, width: `${r.track.hi - r.track.lo}%` }} />
                        <i className="why__dot" style={{ left: `${r.track.dot}%`, background: tone }} />
                      </span>
                      <span className={`why__word ${r.word?.startsWith('much') ? 'far' : ''}`}>{r.word}</span>
                    </div>
                  </Hint>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

/** The Detectors card's middle zone. `why` comes from useWhyRows (the card works it out once, for its sentence too). */
export default function WhyPanel({ id, why, status }) {
  const [open] = useFlag(WHY_KEY, false);
  const head = useId();
  return (
    <div id={id} className={`why ${open ? 'open' : ''}`} role="region" {...(open ? { 'aria-labelledby': head } : { 'aria-label': 'Why? (closed)' })}>
      {open ? <div key="open" className="why__in"><WhyOpen why={why} status={status} head={head} /></div>
        : <p key="hint" className="why__in why__hint">{HINT}</p>}
    </div>
  );
}

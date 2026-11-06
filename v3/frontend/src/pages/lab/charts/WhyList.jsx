// Chart 2 (spec 5G): "What's furthest from normal right now". The "Why?" disclosure inside the Detectors card, closed by
// default and remembered per viewer. Up to five rows, the measured signals furthest from this car's own normal: the plain
// name, a track with the normal range shaded and a dot for now (ink inside the range, the status colour outside), and a
// plain word (normal / unusual / far off). The numbers live in the row's hover. These are measured in the browser from
// the spectrum, the engine orders and the crank speed; they are not the alarm's own scores (the backend does not send those).
//
// The card shows one summary line (the furthest signal); Why? opens the full list in a pop-out sheet beside the card
// (WhyPop.jsx). The rows keep their order until a signal clearly overtakes another (stableRows) and slide to a new place
// with a transform. Names are short (glossary FEATURE_WORDS), so a row never truncates; the description is in its hover.
import { useLayoutEffect, useRef } from 'react';
import { Hint } from '../../../components/Term.jsx';
import { glossaryText } from '../../../copy/glossary.js';
import { BASELINE_MIN, useLabStore } from '../labStore.js';
import { FEATURE_IDS } from './features.js';
import { directionWord, distances, furthest, risingFor, stableRows, trackOf } from './stats.js';
import { GAP_S } from './stack.js';
import { learningLine } from './normalSpectrum.js';

const TONE = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };
export const TITLE = 'Furthest from normal';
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
    const g = glossaryText(`feature.${id}`);
    const name = g?.label ?? id;
    const held = risingFor(store.series, i, stats, BASELINE_MIN);
    const tail = held >= 3 ? ` · ${side > 0 ? 'above' : 'below'} normal for ${held} s` : '';
    return {
      id, name, z, side, word: directionWord(z, side), track: trackOf(stats.mean[i], Math.max(sd, 1e-6), vec[i]),
      hover: `${g?.hover ? `${g.hover} ` : ''}Now ${z.toFixed(1)}× further from normal than usual${tail}.`,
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

/** The card's one summary line: the furthest signal now, "All signals normal", or the learning note. */
export function summaryOf(why) {
  if (why.state === 'learning') return { kind: 'note', text: learningLine(why.n, BASELINE_MIN) };
  const top = why.rows[0];
  if (why.state !== 'rows' || !top) return { kind: 'normal', text: 'All signals normal' };
  return { kind: 'row', name: top.name, word: top.word };
}

/** A moved row slides from where it was (FLIP, transform only); a new row fades in. Nothing animates under reduced motion. */
export function useRowMoves(rows) {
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

/** The rows at full width: the short name and its word on one line, the track below. `why` comes from useWhyRows. */
export function WhyRows({ why, status }) {
  const { state, n, rows } = why;
  const refOf = useRowMoves(state === 'rows' ? rows : []);
  const tone = TONE[status] ?? 'var(--lab-excess)';
  if (state === 'learning') return <p className="why__note">{learningLine(n, BASELINE_MIN)}</p>;
  if (state !== 'rows') return <p className="why__note">All signals normal: every signal is within this car's normal.</p>;
  return (
    <ul className="why__rows">
      {rows.map((r) => (
        <li key={r.id} ref={refOf(r.id)}>
          <Hint id={`why.${r.id}`} hover={r.hover}>
            <div className="why__row" tabIndex={0}>
              <span className="why__name">{r.name}</span>
              <span className={`why__word ${r.word?.startsWith('much') ? 'far' : ''}`}>{r.word}</span>
              <span className="why__track" aria-hidden>
                <i className="why__range" style={{ left: `${r.track.lo}%`, width: `${r.track.hi - r.track.lo}%` }} />
                <i className="why__dot" style={{ left: `${r.track.dot}%`, background: tone }} />
              </span>
            </div>
          </Hint>
        </li>
      ))}
    </ul>
  );
}

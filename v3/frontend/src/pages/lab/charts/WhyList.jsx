// Chart 2 (spec 5G): "What's furthest from normal right now". The "Why?" disclosure inside the Detectors card, closed by
// default and remembered per viewer. Up to five rows, the measured signals furthest from this car's own normal: the plain
// name, a track with the normal range shaded and a dot for now (ink inside the range, the status colour outside), and a
// plain word (normal / unusual / far off). The numbers live in the row's hover. These are measured in the browser from
// the spectrum, the engine orders and the crank speed; they are not the alarm's own scores (the backend does not send those).
import { useEffect, useId, useState } from 'react';
import { Hint, Term } from '../../../components/Term.jsx';
import { glossaryText } from '../../../copy/glossary.js';
import { BASELINE_MIN, useLabStore } from '../labStore.js';
import { FEATURE_IDS } from './features.js';
import { directionWord, distances, furthest, risingFor, trackOf } from './stats.js';
import { GAP_S } from './stack.js';
import { GButton } from '../Glass.jsx';
import { useFlag } from './remembered.js';
import { learningLine } from './normalSpectrum.js';

export const WHY_KEY = 'ap-lab-why-open';
const TONE = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };
export const TITLE = 'What\'s furthest from normal right now';
const SHOWN = 5;          // rows kept
const firstRows = 3;          // rows shown until "N more" is pressed

/** The rows for one second: [{ id, z, side, word, track, hover }] (empty when everything is within normal). */
export function rowsFor(store, context) {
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
  const rows = furthest(dist, SHOWN, { prev: prev ?? dist.map(() => ({ z: NaN })) }).map(({ i, z, side }) => {
    const sd = Math.sqrt(stats.m2[i] / (stats.n[i] - 1));
    const name = glossaryText(`feature.${FEATURE_IDS[i]}`)?.label ?? FEATURE_IDS[i];
    const held = risingFor(store.series, i, stats, BASELINE_MIN);
    const tail = held >= 3 ? ` · ${side > 0 ? 'above' : 'below'} normal for ${held} s` : '';
    return {
      id: FEATURE_IDS[i], name, z, side, word: directionWord(z, side), track: trackOf(stats.mean[i], Math.max(sd, 1e-6), vec[i]),
      hover: `${name} · ${z.toFixed(1)}× further from normal than usual${tail}`,
    };
  });
  return { state: rows.length ? 'rows' : 'normal', n, rows };
}

/** The toggle button for the Detectors card: aria-controls points at the panel below. */
export function WhyToggle({ panelId }) {
  const [open, setOpen] = useFlag(WHY_KEY, false);
  return <GButton variant="clear" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>Why?</GButton>;
}

export default function WhyPanel({ id, context, status }) {
  const store = useLabStore();
  const [open] = useFlag(WHY_KEY, false);
  // the content only exists while it is open (and for the close transition): a closed panel holds no words, so its learning
  // sentence is never a second copy of the Spectrum card's
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) { setMounted(true); return undefined; }
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setMounted(false), reduce ? 0 : 260);
    return () => clearTimeout(t);
  }, [open]);
  const [all, setAll] = useState(false);
  const { state, n, rows } = rowsFor(store, context);
  const shown = all ? rows : rows.slice(0, firstRows);
  const tone = TONE[status] ?? 'var(--lab-excess)';
  const head = useId();
  return (
    <div id={id} className={`why ${open ? 'open' : ''}`} role="region" aria-labelledby={head} inert={!open}>
      <div className="why__in">
        {mounted && <div className="why__head">
          <h3 id={head} className="why__title"><Term id="furthest">{TITLE}</Term></h3>
        </div>}
        {mounted && state === 'learning' && <p className="why__note">{learningLine(n, BASELINE_MIN)}</p>}
        {mounted && state === 'normal' && <p className="why__note">Every signal is within this car's normal.</p>}
        {mounted && state === 'rows' && (
          <ul className="why__rows">
            {shown.map((r) => (
              <li key={r.id}>
                <Hint id={`why.${r.id}`} hover={r.hover}>
                  <div className="why__row" tabIndex={0}>
                    <span className="why__name">{r.name}</span>
                    <span className="why__track" aria-hidden>
                      <i className="why__range" style={{ left: `${r.track.lo}%`, width: `${r.track.hi - r.track.lo}%` }} />
                      <i className="why__dot" style={{ left: `${r.track.dot}%`, background: tone }} />
                    </span>
                    <span className={`why__word ${r.word.startsWith('much') ? 'far' : ''}`}>{r.word}</span>
                  </div>
                </Hint>
              </li>
            ))}
          </ul>
        )}
        {mounted && state === 'rows' && rows.length > firstRows && (
          <GButton variant="clear" aria-expanded={all} onClick={() => setAll((a) => !a)}>{all ? 'Fewer' : `${rows.length - firstRows} more`}</GButton>
        )}
      </div>
    </div>
  );
}

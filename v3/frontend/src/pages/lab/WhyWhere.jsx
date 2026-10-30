// Why · where · what next: the case in five one-line rows, each linked to the chart that proves it; the row's
// label carries the full sentence in its hover card (spec 5B). Clicking a line scrolls to that chart and focuses
// it; "Where in time" also scrubs to the onset (how long ago it was confirmed is under the headline, not here).
import { ChevronRight } from 'lucide-react';
import { sentence } from '../../copy/sentence.js';
import { engineAlert } from './labStore.js';
import { occurrences, onset, ordinal, plainMessage } from './derive.js';
import OpMap from './OpMap.jsx';
import CardHead from './CardHead.jsx';
import { Term } from '../../components/Term.jsx';
import { WHY_KEY } from './charts/WhyList.jsx';
import { setFlag } from './charts/remembered.js';

function focusOn(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  el.focus({ preventScroll: true });
  el.classList.remove('lab-focus');
  void el.offsetWidth;                                     // restart the one-shot highlight
  el.classList.add('lab-focus');
}

export default function WhyWhere({ latest, frames, rows, ev, where, onInspect }) {
  const { engine, alerts } = latest;
  const fault = engine.fault ?? 'healthy';
  const alert = engineAlert(alerts);
  const start = fault !== 'healthy' ? onset(frames, fault) : null;
  const times = fault !== 'healthy' ? occurrences(frames, fault) : 0;

  let why = plainMessage(alert?.message);
  if (!why) why = engine.status === 'info'
    ? 'The sound is outside this car\'s normal, but the models do not name a known fault.'
    : 'Nothing stands out: the models and this car\'s normal both read healthy.';
  let time = 'No fault since this page opened.';
  if (start) time = times > 1 ? `The ${ordinal(times)} time since this page opened.` : 'First time since this page opened.';
  const next = alert?.actions?.slice(1) ?? [];

  // each row is one short line; the full sentence (the same words as the card it links to) is the label's hover
  const freq = ev.freq ?? sentence(ev.readout.value ? `${ev.readout.value} ${ev.readout.text}` : `Not yet: ${ev.readout.pending}`);
  const lines = [
    { k: 'Why', text: why, go: () => { setFlag(WHY_KEY, true); focusOn('lab-detectors'); } },
    { k: 'Where in frequency', short: ev.readout.value ? `${ev.readout.value} ${ev.readout.short ?? ev.readout.text}.` : 'Not yet: still learning normal.', text: freq, go: () => focusOn('lab-evidence') },
    { k: 'Where in the cycle', short: where.short ?? where.text, text: where.text, go: () => focusOn('lab-cycle') },
    { k: 'Where in time', text: time, go: () => { if (start) onInspect(start.clock); focusOn('lab-timeline'); } },
    { k: 'What next', text: next.length ? next.join(' · ') : (alert?.actions?.[0] ? 'Nothing beyond the action above.' : 'Keep driving; this page keeps watching.') },
  ];

  return (
    <section className="panel panel-pad lab-why" aria-labelledby="lab-why-title">
      <CardHead id="lab-why-title" title="Why · where · what next" section="why" />
      <div className="lab-why__body">
      <dl className="lab-why__list">
        {lines.map((l) => (
          <div key={l.k} className="lab-why__row">
            <dt><Term id={`why.${l.k}`} label={l.k} hover={l.text}>{l.k}</Term></dt>
            <dd>
              {l.go ? (
                <button type="button" className="lab-why__go" onClick={l.go} aria-label={`${l.k}: ${l.text} Show the chart.`}>
                  <span>{l.short ?? l.text}</span><ChevronRight size={16} aria-hidden />
                </button>
              ) : <span>{l.short ?? l.text}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <OpMap rows={rows} frames={frames} alert={alerts} />
      </div>
    </section>
  );
}

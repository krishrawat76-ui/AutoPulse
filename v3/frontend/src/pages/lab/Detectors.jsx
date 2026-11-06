// Detectors: the two independent detectors side by side, each against its own threshold, so the verdict and the
// deviation chart can never seem to contradict each other (SIGNATURE_LAB_PLAN.md §1.5). The glance is a label and
// a bar; what each one measures is in its hover card and the Details drawer (spec 5B).
// The card has a fixed height from the page grid (v4.css .lh), the same in every state, so the cards below never move.
// Three zones: the meters and Why? at the top, the Why? list in the middle (it scrolls), the sentence and Mark serviced
// pinned at the bottom.
import { Wrench } from 'lucide-react';
import { Hint, Term } from '../../components/Term.jsx';
import { useDetailVars } from '../../components/details.jsx';
import CardHead from './CardHead.jsx';
import { GButton } from './Glass.jsx';
import WhyPanel, { WhyToggle, useWhyRows } from './charts/WhyList.jsx';
import { detectorSentence } from '../../copy/detectors.js';
import { contextWords, faultShare } from './derive.js';
import { modelsOf } from '../../copy/ladder.js';

/** A labelled 0..max bar with a threshold tick; the fill turns to the excess tone above it. */
function Meter({ value, max, threshold, label, fmt }) {
  const pct = (v) => `${(Math.min(max, Math.max(0, v)) / max) * 100}%`;
  const over = value >= threshold;
  return (
    <div className="lab-meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Number(value.toFixed(2))}>
      <div className="lab-meter__track">
        <div className="lab-meter__fill" style={{ width: pct(value), background: over ? 'var(--lab-excess)' : 'var(--trace)' }} />
        <div className="lab-meter__tick" style={{ left: pct(threshold) }} />
      </div>
      <span className="num lab-meter__value">{fmt(value)}<span className="lab-meter__of"> / {fmt(threshold)}</span></span>
    </div>
  );
}

export default function Detectors({ engine, onServiced }) {
  const share = faultShare(engine);
  const dev = engine.anomaly ?? 0;
  const { names, total } = modelsOf(engine);
  useDetailVars('classifier', { names, total });
  useDetailVars('deviation', { context: contextWords(engine.context).toLowerCase() });
  const why = useWhyRows(engine.context);

  return (
    <section id="lab-detectors" tabIndex={-1} className="panel panel-pad lab-detectors" aria-labelledby="lab-detectors-title">
      <div className="det-top">
        <CardHead id="lab-detectors-title" title="Detectors" section="detectors" />

        <div className="lab-det">
          <div className="lab-det__head">
            <b><Term id="classifier" vars={{ names, total }} /></b>
            <span className="muted">raises the alarm</span>
          </div>
          <Meter value={share} max={1} threshold={0.5} label="Classifier: largest fault share" fmt={(v) => v.toFixed(2)} />
        </div>

        <div className="lab-det">
          <div className="lab-det__head">
            <b><Term id="deviation" /></b>
            <span className="muted">advisory only</span>
          </div>
          <Meter value={dev} max={10} threshold={engine.threshold} label="Deviation from this car's normal" fmt={(v) => v.toFixed(1)} />
          <WhyToggle panelId="lab-why-panel" />
        </div>
      </div>

      <div className="det-mid">
        <WhyPanel id="lab-why-panel" why={why} status={engine.status} />
      </div>

      <div className="det-foot">
        <p className="lab-det__note" aria-live="polite">{detectorSentence(engine, { far: why.far })}</p>
        <Hint id="markServiced">
          <GButton variant="clear" icon={<Wrench size={15} />} onClick={onServiced}>Mark serviced</GButton>
        </Hint>
      </div>
    </section>
  );
}

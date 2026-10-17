// 01 / Diagnosis: the engine verdict, once on the page in large type and in a driver's words, over the
// car's slot, with why it is believable, numbers first (the evidence readout, model agreement this second,
// how long it has held), what to do now, and Acknowledge / Guidance.
import { Status } from '../../components/ui.jsx';
import { engineWords, modelsOf, plainAlert } from '../../copy/ladder.js';
import { goTo } from '../../assistant/nav.js';
import { engineAlert } from './labStore.js';
import { duration, onset, persistence } from './derive.js';

const TONE = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };   // colour only for a finding
const NB = ' ';                                                              // "16 s" never breaks

export default function Verdict({ latest, frames, ev, acked = false }) {
  const { engine, row, alerts } = latest;
  const fault = engine.fault ?? 'healthy';
  const isFault = fault !== 'healthy' && fault !== 'unsure';
  const { agree, total } = modelsOf(engine);
  const { hits, of } = persistence(frames, fault);
  const start = onset(frames, fault);
  const held = start ? row.clock - start.clock + 1 : null;
  const alert = plainAlert(engineAlert(alerts));
  const status = alert?.status ?? (engine.status === 'unsure' ? 'info' : engine.status);

  // numbers first: "+9.4 dB in the knock band · 4/4 models · 16 s"
  const evidence = [
    ev?.readout?.value && `${ev.readout.value} ${ev.readout.short ?? ev.readout.text}`,
    total > 0 && `${agree}/${total} models`,
    held != null && isFault && `${start.early ? '≥ ' : ''}${duration(held).replace(/ (s|min)\b/g, `${NB}$1`)}`,
    !isFault && of > 0 && `${hits}/${of}${NB}s ${fault === 'unsure' ? 'unsure' : 'healthy'}`,
  ].filter(Boolean);

  return (
    <section className="lab-verdict" aria-labelledby="lab-verdict-title">
      <div className="eyebrow row" style={{ gap: 8 }}>
        <h2 className="eyebrow" id="lab-verdict-title" style={{ margin: 0 }}><span className="num">01</span> / Diagnosis</h2>
        <Status status={status} />
      </div>
      <p className="headline" style={TONE[status] ? { color: TONE[status] } : undefined} aria-live="polite">{engineWords(engine)}</p>
      <p className="evidence">{evidence.join(' · ')}</p>
      {alert?.sub && <p className="do"><span className="label">Do now</span>{alert.sub}</p>}
      {!isFault && engine.status === 'ok' && <p className="do" style={{ color: 'var(--text-2)' }}>Nothing to do. The models and this car's own normal both read healthy.</p>}
      {alert && (
        <div className="row">
          {!acked && <button className="btn primary" onClick={() => window.dispatchEvent(new CustomEvent('autopulse:ack', { detail: alert.raw }))}>Acknowledge</button>}
          <button className="btn ghost" onClick={() => goTo({ page: 'drive' })}>Guidance</button>
        </div>
      )}
    </section>
  );
}

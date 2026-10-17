// 01 / Diagnosis: the engine verdict, shown once on the page in large type and in a driver's words, with
// why it is believable, numbers first (the evidence readout, model agreement this second, how long it has
// held) and what to do now.
import { Status } from '../../components/ui.jsx';
import { engineWords, modelsOf, plainAlert } from '../../copy/ladder.js';
import { engineAlert } from './labStore.js';
import { duration, onset, persistence } from './derive.js';

const TONE = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };   // alarm colour only for an alarm
const NB = ' ';                                                              // "16 s" never breaks

export default function Verdict({ latest, frames, ev }) {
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
    <section className="panel panel-pad lab-verdict" aria-labelledby="lab-verdict-title">
      <div className="row">
        <h2 className="eyebrow lab-eyebrow" id="lab-verdict-title"><span className="num">01</span> / Diagnosis</h2>
        <div className="spacer" />
        <Status status={status} />
      </div>
      <p className="lab-verdict__label" style={TONE[status] ? { color: TONE[status] } : undefined} aria-live="polite">
        {engineWords(engine)}
      </p>
      <p className="lab-verdict__why num">{evidence.join(' · ')}</p>
      {alert?.sub && (
        <p className="lab-verdict__act"><span className="label">Do now</span>{alert.sub}</p>
      )}
      {!isFault && engine.status === 'ok' && (
        <p className="lab-verdict__act lab-verdict__act--quiet">Nothing to do. The models and this car's own normal both read healthy.</p>
      )}
    </section>
  );
}

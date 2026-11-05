// Diagnosis: the engine verdict, once on the page in large type and in a driver's words, over the car's slot.
// Under it, one line: how many models agree (the hover names them) and how long ago it was confirmed; then what to
// do now. The card has its own Acknowledge / Guidance except while the notification card is showing this same alarm
// (spec 5C §6): it hides them then and shows them again once the card has folded into the bell.
import { Nums, Status } from '../../components/ui.jsx';
import { Hint, Term } from '../../components/Term.jsx';
import { engineWords, modelsOf, plainAlert } from '../../copy/ladder.js';
import { useCardShows } from '../../components/notify/alarms.js';
import { goTo } from '../../assistant/nav.js';
import { acknowledge, useAcked } from '../../lib/acks.js';
import { engineAlert } from './labStore.js';
import { GButton } from './Glass.jsx';
import { duration, onset, persistence } from './derive.js';

const TONE = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };   // colour only for a finding
const NB = ' ';                                                              // "16 s" never breaks
const nb = (s) => s.replace(/ (s|min)\b/g, `${NB}$1`);

export default function Verdict({ latest, frames }) {
  const { engine, row, alerts } = latest;
  const acked = useAcked();
  const fault = engine.fault ?? 'healthy';
  const isFault = fault !== 'healthy' && fault !== 'unsure';
  const { agree, total, names } = modelsOf(engine);
  const { hits, of } = persistence(frames, fault);
  const start = onset(frames, fault);
  const held = start ? row.clock - start.clock + 1 : null;
  const alert = plainAlert(engineAlert(alerts));
  const status = alert?.status ?? (engine.status === 'unsure' ? 'info' : engine.status);
  // the notification card offers Acknowledge / Guidance for the alarm it shows: no second pair for the same one
  const inCard = useCardShows(alert?.raw);

  const models = total > 0 && (
    <Term id="fusedModels" hover={`${names.join(', ')}: ${agree} of ${total} pick the same fault this second.`}>
      {agree} of {total} model{total === 1 ? '' : 's'}
    </Term>
  );
  let since = null;
  if (held != null && isFault) since = <>confirmed <Nums>{nb(duration(held))}</Nums> ago</>;
  else if (!isFault && of > 0) since = <><Nums>{`${hits} of ${of}${NB}s`}</Nums> {fault === 'unsure' ? 'unsure' : 'healthy'}</>;

  return (
    <section className="lab-verdict" aria-labelledby="lab-verdict-title">
      <div className="eyebrow row" style={{ gap: 8 }}>
        <h2 className="lab-eyebrow" id="lab-verdict-title">Diagnosis</h2>
        <Status status={status} />
      </div>
      <div className="lab-glow">
        <p className="headline" style={TONE[status] ? { color: TONE[status] } : undefined} aria-live="polite">{engineWords(engine)}</p>
        {(models || since) && <p className="evidence">{models}{models && since && ' · '}{since}</p>}
        {alert?.sub && <p className="do">{alert.sub}</p>}
        {!isFault && engine.status === 'ok' && <p className="do quiet">Nothing to do.</p>}
      </div>
      {alert && !inCard && (
        <div className="row">
          {!acked.has(alert.raw) && <Hint id="acknowledge"><GButton variant="filled" refract onClick={() => acknowledge(alert.raw)}>Acknowledge</GButton></Hint>}
          <Hint id="guidance"><GButton variant="clear" onClick={() => goTo({ page: 'drive' })}>Guidance</GButton></Hint>
        </div>
      )}
    </section>
  );
}

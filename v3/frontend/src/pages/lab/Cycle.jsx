// Engine cycle: the dial in its panel, with what it can and cannot claim (the method is in the Details drawer).
import { Term } from '../../components/Term.jsx';
import { useDetailVars } from '../../components/details.jsx';
import Dial from './Dial.jsx';
import CardHead from './CardHead.jsx';

export default function Cycle({ fold, dev, base, where, ctxWords }) {
  useDetailVars('engineCycle', { base: base?.n, context: ctxWords });
  return (
    <section id="lab-cycle" tabIndex={-1} className="panel panel-pad lab-cycle" aria-labelledby="lab-cycle-title">
      <CardHead id="lab-cycle-title" title={<Term id="engineCycle" vars={{ base: base?.n, context: ctxWords }} />} section="cycle">
        <span className="lab-tag"><Term id="estimated" /></span>
      </CardHead>
      <div className="lab-cycle__dial">
        <Dial fold={fold} dev={dev} base={base} peak={where.peak} weak={where.weak} summary={`Engine cycle, 720 degrees. ${where.text}`} />
      </div>
      <p className="lab-cycle__where">{where.text}</p>
    </section>
  );
}

// The header's island pills (spec 5C §4a). Collapsed they are the old pills; expanded they carry what the KPI tiles
// used to (spec 5B C2a removed the tiles): the engine state and how far this car's normal is learned there, the
// engine speed over the last minute, and the deviation from normal over the last minute against its threshold.
import { useLive, series } from '../live.jsx';
import { BASELINE_MIN, useLabStore } from '../pages/lab/labStore.js';
import { contextShort, contextWords } from '../pages/lab/derive.js';
import { RANGES, Sparkline } from './hmi.jsx';
import { Term } from './Term.jsx';
import { Island } from './Island.jsx';

const LAST = 60;   // s of history in the expanded charts
const fmtRpm = (v) => Math.round(v ?? 0).toLocaleString('en-US');

function useLastMinute() {
  const { history } = useLive();
  const H = history.slice(-LAST);
  const ago = H.map((r) => (H.length ? H[H.length - 1].clock - r.clock : 0));
  return { H, ago };
}

/** "Warm engine · 1,800–2,600 rpm": what the band means, and whether this car's normal is learned there yet. */
export function StateIsland({ context }) {
  const n = useLabStore((s) => s.baselines[context]?.spectrum?.n ?? 0);
  const learned = n >= BASELINE_MIN;
  return (
    <Island id="state" label={contextShort(context)}>
      <div className="isl isl-state">
        <p className="isl-line">Normal is learned for each <Term id="engineState">engine state</Term>; this one is {contextWords(context).toLowerCase()}.</p>
        <p className="isl-status">{learned
          ? <>Normal learned at this speed (<span className="num">{n}</span> s)</>
          : <>Still learning normal at this speed (<span className="num">{n}</span> of <span className="num">{BASELINE_MIN}</span> s)</>}</p>
      </div>
    </Island>
  );
}

/** "2,458 rpm": the engine speed over the last minute. */
export function RpmIsland({ rpm }) {
  const { H, ago } = useLastMinute();
  return (
    <Island id="rpm" label={<><span className="num">{fmtRpm(rpm)}</span> rpm</>}>
      <div className="isl isl-chart">
        <span className="isl-head">Engine speed · last minute</span>
        <span className="isl-big num">{fmtRpm(rpm)}<small>rpm</small></span>
        <Sparkline values={series(H, 'rpm')} range={RANGES.rpm} height={44} ago={ago} label="Engine speed" />
      </div>
    </Island>
  );
}

/** "2.9 / 3.5": the deviation from this car's normal over the last minute, the stretches over the line coloured. */
export function DevIsland({ engine }) {
  const { H, ago } = useLastMinute();
  const v = engine.anomaly ?? 0, over = v > engine.threshold;
  return (
    <Island id="dev" className={over ? 'over' : ''} label={<><span className="num">{v.toFixed(1)}</span><span className="muted"> / {engine.threshold}</span></>}>
      <div className="isl isl-chart">
        <span className="isl-head"><Term id="deviation">Deviation</Term> · last minute</span>
        <span className="isl-big num" style={over ? { color: 'var(--p4)' } : undefined}>{v.toFixed(1)}<small>/ {engine.threshold}</small></span>
        <Sparkline values={series(H, 'anomaly')} range={RANGES.anomaly} threshold={engine.threshold} hot="var(--p4)" height={44} ago={ago} label="Deviation" />
      </div>
    </Island>
  );
}

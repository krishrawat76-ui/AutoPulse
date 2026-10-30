// Operating point: where the engine has been this session, rpm against throttle. Grey cells are where
// the models called it healthy (from the backend's 15 min history); dots are seconds a fault was
// confirmed (from the lab store, since this page opened); the bright dot with its trail is now (the legend's
// hover cards say so on screen). When the action says to ease off, an arrow shows which way that moves the
// operating point.
import { useLayoutEffect, useRef } from 'react';
import { scaleLinear } from 'd3-scale';
import { placeTip, setAttrs, useChartHover } from '../../components/charts/useChartHover.js';
import { engineAlert } from './labStore.js';
import { Term } from '../../components/Term.jsx';

const W = 340, H = 236;
const M = { l: 40, r: 58, t: 14, b: 32 };      // the right margin holds the "ease off" arrow, off the data
const AX = W - 26;
const RPM_STEP = 250, THR_STEP = 5;
const SEV = { critical: 'var(--p1)', warning: 'var(--p2)' };

export default function OpMap({ rows, frames, alert: alertList }) {
  const run = rows.filter((r) => r.ignition && r.rpm != null && r.throttle_pct != null);
  if (run.length < 2) return null;
  return <OpPlot run={run} frames={frames} alertList={alertList} />;
}

function OpPlot({ run, frames, alertList }) {
  const cross = useRef(null), ring = useRef(null), tipEl = useRef(null);
  const now = run[run.length - 1];
  const maxRpm = Math.max(4000, Math.ceil((Math.max(...run.map((r) => r.rpm)) + 300) / 1000) * 1000);
  const x = scaleLinear().domain([0, maxRpm]).range([M.l, W - M.r]);
  const y = scaleLinear().domain([0, 100]).range([H - M.b, M.t]);

  // healthy region: grid cells with at least 2 seconds the models called healthy
  const cells = new Map();
  for (const r of run) {
    if (r.healthy_p == null || r.healthy_p < 0.6) continue;
    const k = `${Math.floor(r.rpm / RPM_STEP)}:${Math.floor(r.throttle_pct / THR_STEP)}`;
    cells.set(k, (cells.get(k) ?? 0) + 1);
  }
  const byClock = new Map(run.map((r) => [r.clock, r]));
  const faults = frames.filter((f) => SEV[f.engine.status]).map((f) => ({ f, r: byClock.get(f.clock) })).filter((p) => p.r);
  const trail = run.slice(-15);
  const act = engineAlert(alertList)?.actions?.[0] ?? '';
  const easeOff = /ease off/i.test(act);
  const ax = x(now.rpm), ay = y(now.throttle_pct), toY = y(Math.max(0, now.throttle_pct - 25));

  // hover (spec 5B Part D): the nearest point of the trail or a confirmed fault, oldest to newest for the keyboard
  const faultClocks = new Set(faults.map(({ r }) => r.clock));
  const pts = [...new Map([...faults.map(({ r }) => r), ...trail].map((r) => [r.clock, r])).values()].sort((a, b) => a.clock - b.clock);
  const hover = useChartHover({
    n: pts.length,
    label: `Operating point: throttle against rpm. Arrow keys step through the last ${pts.length} points.`,
    pick: (px, py) => {
      let best = null, bd = 24 ** 2;                      // within 24 px of a point, else nothing
      pts.forEach((r, i) => { const d = (x(r.rpm) - px) ** 2 + (y(r.throttle_pct) - py) ** 2; if (d < bd) { bd = d; best = i; } });
      return best;
    },
    draw: (i) => {
      const r = pts[i];
      if (!r) { setAttrs(cross.current, null); setAttrs(ring.current, null); placeTip(tipEl.current, null); return; }
      const cx = x(r.rpm), cy = y(r.throttle_pct);
      setAttrs(cross.current, { x1: cx, x2: cx, y1: M.t, y2: H - M.b });
      setAttrs(ring.current, { cx, cy });
      const ago = now.clock - r.clock;
      placeTip(tipEl.current, {
        head: `${Math.round(r.rpm).toLocaleString('en-US')} rpm · ${Math.round(r.throttle_pct)} % · ${ago ? `−${ago} s` : 'now'}`,
        note: faultClocks.has(r.clock) ? 'fault confirmed' : undefined,
      }, { x: cx, y: cy }, { w: W, h: H });
    },
  });
  useLayoutEffect(() => { hover.redraw(); });

  return (
    <figure className="lab-opmap" aria-label={`Operating point now: ${Math.round(now.rpm)} rpm at ${Math.round(now.throttle_pct)}% throttle.${easeOff ? ' The action moves it to lower throttle.' : ''}`}>
      <div className="chart chart-hover lab-opmap__plot" {...hover.props}>
      <svg width={W} height={H} aria-hidden>
        {[...cells].filter(([, n]) => n >= 2).map(([k]) => {
          const [i, j] = k.split(':').map(Number);
          return <rect key={k} x={x(i * RPM_STEP)} y={y((j + 1) * THR_STEP)} width={x(RPM_STEP) - x(0)} height={y(0) - y(THR_STEP)} className="lab-opmap__ok" />;
        })}
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}><line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
            <text x={M.l - 6} y={y(v)} textAnchor="end" dominantBaseline="middle">{v}%</text></g>
        ))}
        {x.ticks(4).map((v) => <text key={v} x={x(v)} y={H - M.b + 14} textAnchor="middle">{v / 1000}k</text>)}
        <text x={W - M.r} y={H - 4} textAnchor="end">rpm</text>
        {faults.map(({ f, r }) => <circle key={f.clock} cx={x(r.rpm)} cy={y(r.throttle_pct)} r="2.5" fill={SEV[f.engine.status]} />)}
        <polyline points={trail.map((r) => `${x(r.rpm)},${y(r.throttle_pct)}`).join(' ')} className="lab-opmap__trail" />
        {easeOff && toY - ay > 12 && (
          <g className="lab-opmap__arrow">
            {/* a faint leader from the current point out to the margin, then the arrow beside the plot */}
            <line x1={ax + 7} y1={ay} x2={AX - 6} y2={ay} strokeDasharray="2 3" opacity="0.45" />
            <line x1={AX} y1={ay} x2={AX} y2={toY} />
            <path d={`M${AX - 5},${toY - 8} L${AX},${toY} L${AX + 5},${toY - 8}`} />
            <text x={AX} y={Math.min(toY + 13, H - M.b + 2)} textAnchor="middle">ease off</text>
          </g>
        )}
        <circle cx={ax} cy={ay} r="5" className="lab-opmap__now" />
        <line ref={cross} className="ch-cross" style={{ display: 'none' }} />
        <circle ref={ring} r="7" className="lab-opmap__ring" style={{ display: 'none' }} />
      </svg>
      <div ref={tipEl} className="chart-tip solid-glass" hidden />
      </div>
      <figcaption>
        <span><Term id="scatter">Throttle against rpm</Term>. Dots: seconds with a confirmed fault.</span>
        <span className="lab-opmap__legend">
          <span><i className="sw lab-opmap__sw-ok" /><Term id="scatterHealthy" /></span>
          <span><i className="sw line lab-opmap__sw-trail" /><Term id="scatterTrail" /></span>
        </span>
      </figcaption>
    </figure>
  );
}

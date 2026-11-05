// Live drive (v4, bug 8): a driving screen. Big speed and rpm on the left with the shift hint the active
// alert gives, the signal chart across the middle, alerts and guidance on the right with the newest first.
// No gear readout: the frame carries no gear, and the dashboard does not invent one.
import { useRef, useState } from 'react';
import { useNavTarget } from '../assistant/nav.js';
import { useReportView } from '../assistant/where.js';
import { CircleCheck } from 'lucide-react';
import LineChart from '../components/charts/LineChart.jsx';
import { useSize } from '../components/charts/useWidth.js';
import { AlertCard, UnsureBanner } from '../components/ui.jsx';
import { series, useLive } from '../live.jsx';
import { plainAlerts } from '../copy/ladder.js';
import { GlassTabs } from '../components/glass/Glass.jsx';

const VIEWS = {
  coolant: { name: 'Coolant', series: [['coolant_c', 'Coolant temperature (°C)', 'var(--s1)']], hlines: [{ y: 112, label: 'Critical 112 °C' }], fmt: (v) => v.toFixed(0) },
  battery: { name: 'Battery', series: [['battery_v', 'System voltage (V)', 'var(--s1)']], hlines: [{ y: 13.0, label: 'Not charging below 13 V' }], fmt: (v) => v.toFixed(1) },
  oil: { name: 'Oil', series: [['oil_pressure_bar', 'Oil pressure (bar)', 'var(--s1)']], hlines: [{ y: 0.5, label: 'Stop below 0.5 bar' }], fmt: (v) => v.toFixed(1) },
  tyres: { name: 'Tyres', series: [['tyre_fl_psi', 'Front-left', 'var(--s1)'], ['tyre_fr_psi', 'Front-right', 'var(--s2)'],
    ['tyre_rl_psi', 'Rear-left', 'var(--s3)'], ['tyre_rr_psi', 'Rear-right', 'var(--s4)']], hlines: [{ y: 22, label: 'Puncture below 22 psi' }], fmt: (v) => v.toFixed(0) },
  fuel: { name: 'Fuel', series: [['fuel_level_pct', 'Fuel level (%)', 'var(--s1)']], hlines: [], fmt: (v) => v.toFixed(1) },
  speed: { name: 'Speed', series: [['speed_kph', 'Vehicle speed (km/h)', 'var(--s1)'], ['rpm', 'Engine speed (rpm ÷ 100)', 'var(--s2)']], hlines: [], fmt: (v) => v.toFixed(0), scale: { rpm: 0.01 } },
};
const WINDOWS = [['120', '2 min'], ['300', '5 min'], ['900', '15 min']];
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const fmt = (v, d = 0) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));

export default function LiveDrive() {
  const { latest, history, events } = useLive();
  const [view, setView] = useState('coolant');
  const [win, setWin] = useState('300');
  useNavTarget('drive', 'tab', setView);
  useReportView('drive', view);                // and tells Ask AutoPulse which view is open
  const body = useRef(null);
  const { h } = useSize(body);
  const { row, alerts, engine } = latest;
  const H = history.slice(-Number(win));
  const x = series(H, 'clock');
  const end = row.clock;
  const V = VIEWS[view];

  // active alerts, newest first (by when each one first fired this session)
  const firstSeen = Object.fromEntries((events ?? []).map((e) => [e.title, e.t]));
  const active = plainAlerts(alerts).sort((a, b) => (firstSeen[b.raw] ?? 0) - (firstSeen[a.raw] ?? 0));
  // the shift hint is the worst active alert's own action, never a guess
  const worst = plainAlerts(alerts).find((a) => a.rung !== 'none');
  const hint = worst ? (worst.sub || worst.actions?.[0]) : null;
  const hintTone = worst ? `var(--${worst.status === 'critical' ? 'p1' : worst.status === 'info' ? 'p4' : 'p2'})` : undefined;

  return (
    <div className="ld">
      <section className="ld-read glass tl" style={{ '--i': 0 }} aria-label="Readouts">
        <div className="ld-big"><span className="label">Speed</span><b>{fmt(row.speed_kph)}</b><small>km/h</small></div>
        <div className="ld-big"><span className="label">Engine</span><b>{fmt(row.rpm)}</b><small>rpm</small></div>
        {hint && (
          // the alarm's name is in the notification card and the alert list: the driving tile is only the action, large
          <div className="ld-hint" style={{ '--c': hintTone }}>
            <b>{hint}</b>
          </div>
        )}
        <UnsureBanner engine={engine} />
        <div className="ld-small">
          <div><span className="label">Coolant</span><b>{fmt(row.coolant_c)}<small className="muted"> °C</small></b></div>
          <div><span className="label">Oil</span><b>{fmt(row.oil_pressure_bar, 1)}<small className="muted"> bar</small></b></div>
          <div><span className="label">Battery</span><b>{fmt(row.battery_v, 1)}<small className="muted"> V</small></b></div>
          <div><span className="label">Fuel</span><b>{fmt(row.fuel_level_pct)}<small className="muted"> %</small></b></div>
        </div>
      </section>

      <section className="ld-chart glass tl" style={{ '--i': 1 }} data-spot="drive-chart">
        <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          <GlassTabs inline value={view} onChange={setView} items={Object.entries(VIEWS).map(([k, v]) => [k, v.name])} />
          <div className="spacer" />
          <GlassTabs inline value={win} onChange={setWin} items={WINDOWS} />
        </div>
        <div className="chart-body" ref={body}>
          {H.length > 1 && h > 80 ? (
            <LineChart height={h} xDomain={[end - Number(win), end]} hlines={V.hlines} fmtY={V.fmt}
              fmtX={(v) => (v >= end - 0.5 ? 'now' : `-${mmss(end - v)}`)}
              series={V.series.map(([k, l, c]) => ({ id: k, label: l, color: c, x, y: series(H, k).map((y) => (y == null ? y : y * (V.scale?.[k] ?? 1))) }))} />
          ) : <div className="muted">Collecting telemetry…</div>}
        </div>
        <div className="chart-caption">Dashed line: the hard limit the safety rules use.</div>
      </section>

      <section className="ld-alerts glass tl" style={{ '--i': 2 }} data-spot="drive-alerts" aria-label="Alerts and guidance">
        <div className="row">
          <h2 className="label" style={{ margin: 0 }}>Alerts & guidance · newest first</h2>
          <div className="spacer" />
          <span className="muted num" style={{ fontSize: 12 }}>{row.ignition ? `trip ${mmss(row.t)}` : 'engine off'}</span>
        </div>
        {active.length === 0 ? (
          <div className="row" style={{ alignItems: 'flex-start' }}><CircleCheck size={18} color="var(--ok)" /><div><div style={{ fontWeight: 500 }}>All systems normal</div>
            <div className="note">No hard limit, rule or engine model has fired.</div></div></div>
        ) : active.map((a) => <AlertCard key={a.raw} a={a} />)}
      </section>
    </div>
  );
}

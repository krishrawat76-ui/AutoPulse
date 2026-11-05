// Demo mode control (dev only, /dashboard?demo=1; see script.js). A slim glass bar at the bottom centre: the six steps
// with the current one marked, the clock, a progress line, Run demo / Pause / Resume, Reset, and a collapse button. Everything it does to the car
// goes through the vehicle node's control endpoints (the same ones the vehicle control panel uses), so the dashboard
// still diagnoses blind; the only dashboard-side action is the driver's Acknowledge.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import { useLive } from '../live.jsx';
import { ladder } from '../copy/ladder.js';
import { acknowledge, resetAcks } from '../lib/acks.js';
import { ACTION_CALLS, DEMO_LENGTH, DEMO_STEPS, createDemo } from './script.js';
import './demo.css';
import { GButton } from '../components/glass/Glass.jsx';

async function vehicle(path, body) {
  const r = await fetch('/vapi' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
}

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function DemoMode() {
  const { latest } = useLive();
  const topRef = useRef(null);
  topRef.current = ladder(latest)?.top ?? null;
  const [snap, setSnap] = useState({ state: 'idle', t: 0, step: -1, fired: 0 });
  const [error, setError] = useState('');
  const [open, setOpen] = useState(true);

  const demo = useMemo(() => createDemo({
    now: () => performance.now(),
    onChange: setSnap,
    act: async (action) => {
      if (action === 'ack') { if (topRef.current) acknowledge(topRef.current.raw); return; }
      if (action === 'reset') resetAcks();
      try {
        for (const [path, body] of ACTION_CALLS[action] ?? []) await vehicle(path, body);
        setError('');
      } catch {
        setError('The vehicle node did not answer on /vapi. Run role 3 (Both) on this laptop.');
      }
    },
  }), []);

  useEffect(() => {
    if (snap.state !== 'running') return undefined;
    const id = setInterval(() => demo.tick(), 250);
    return () => clearInterval(id);
  }, [demo, snap.state]);

  const running = snap.state === 'running';
  const cur = snap.step >= 0 ? DEMO_STEPS[snap.step] : null;
  const primary = running ? { label: 'Pause', icon: Pause, on: () => demo.pause() }
    : { label: snap.state === 'paused' ? 'Resume' : 'Run demo', icon: Play, on: () => demo.start() };
  const PIcon = primary.icon;

  return (
    <section className={`demo glass${open ? '' : ' is-min'}`} aria-label="Demo mode">
      <span className="demo-tag">Demo</span>
      {open ? (
        <ol className="demo-steps">
          {DEMO_STEPS.map((s, i) => {
            const st = snap.step < 0 ? 'todo' : i < snap.step || snap.state === 'done' ? 'done' : i === snap.step ? 'now' : 'todo';
            return (
              <li key={s.id} className={`demo-step is-${st}`} aria-current={st === 'now' ? 'step' : undefined}>
                <i aria-hidden /><span>{s.label}</span>
              </li>
            );
          })}
        </ol>
      ) : <span className="demo-cur">{cur?.label ?? (snap.state === 'done' ? 'Done' : 'Ready')}</span>}
      <span className="demo-time num" aria-label={`${mmss(snap.t)} of ${mmss(DEMO_LENGTH)}`}>{mmss(snap.t)} / {mmss(DEMO_LENGTH)}</span>
      <div className="demo-btns">
        <GButton variant="filled" onClick={primary.on} disabled={snap.state === 'done'}>
          <PIcon size={14} aria-hidden />{primary.label}
        </GButton>
        <GButton variant="clear" onClick={() => demo.reset()}>
          <RotateCcw size={14} aria-hidden />Reset
        </GButton>
        <button type="button" className="btn ghost demo-min" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          aria-label={open ? 'Collapse the demo bar' : 'Expand the demo bar'} title={open ? 'Collapse' : 'Expand'}>
          {open ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
        </button>
      </div>
      <div className="demo-bar" aria-hidden><i style={{ width: `${(snap.t / DEMO_LENGTH) * 100}%` }} /></div>
      <p className="sr-only" aria-live="polite">
        {snap.state === 'idle' ? '' : snap.state === 'done' ? 'Demo finished.'
          : `${cur?.label}. ${cur?.say ?? ''}${snap.state === 'paused' ? ' Paused.' : ''}`}
      </p>
      {error && <p className="demo-err" role="alert">{error}</p>}
    </section>
  );
}

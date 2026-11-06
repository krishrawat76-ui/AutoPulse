import { useEffect, useRef, useState } from 'react';
import { useNavTarget } from '../assistant/nav.js';
import { Play, RotateCcw } from 'lucide-react';
import { useCarShot } from '../stage/stage.jsx';
import { Ring, Status, StatusIcon, UnsureBanner } from '../components/ui.jsx';
import { displaySystems, ladder, modelsOf } from '../copy/ladder.js';
import { carName } from '../cars.js';
import { useLive } from '../live.jsx';
import { GButton } from '../components/glass/Glass.jsx';

// What each check reads and how, so a click explains the verdict (shown under the list).
const EXPLAIN = {
  ecu: { streams: 'OBD-II services 03, 07, 0A (stored, pending, permanent codes) and Mode 06 self-tests', how: 'Reads the engine computer’s own fault memory.' },
  battery: { streams: 'Battery / system voltage (PID 42)', how: 'Running voltage should sit near 14 V; below 13 V for a while means the alternator is not charging.' },
  engine: { streams: 'Block accelerometer (24 kHz), crank speed at every firing', how: (models) => `Every second: signature features → ${models} vote, averaged over 5 s, and compared with this car’s own learned normal.` },
  cooling: { streams: 'Coolant temperature (PID 05)', how: 'Level and rate of rise against hard limits; a slow warm-up points to a stuck thermostat.' },
  oil: { streams: 'Oil pressure sensor', how: 'Pressure against engine speed and oil temperature; a floor that never adapts.' },
  fuel: { streams: 'Fuel trims (PIDs 06–09), fuel level vs fuel burned (2F, 5E)', how: 'Lean trims at idle point to a vacuum leak; a tank emptying faster than fuel is burned points to a leak.' },
  tyres: { streams: 'Tyre pressures (TPMS) or ABS wheel speeds', how: 'Absolute limits plus rate of loss: a puncture is caught by how fast pressure falls, before it is flat.' },
  brakes: { streams: 'Brake pressure and IMU deceleration', how: 'Deceleration per unit of brake pressure; falling effectiveness means worn pads or fluid.' },
};
const FOCUS = ['engine', 'battery', 'cooling', 'fuel', 'tyre_fl', 'tyre_fr', 'tyre_rl', 'tyre_rr'];

export default function HealthCheck() {
  const { latest } = useLive();
  const [step, setStep] = useState(0);            // how many checks are revealed (99 = all, then they stay live)
  const [sel, setSel] = useState(null);
  const timer = useRef(null);

  const run = () => {
    clearInterval(timer.current);
    setSel(null);
    setStep(0);
    timer.current = setInterval(() => setStep((s) => {
      if (s >= 8) { clearInterval(timer.current); return 99; }
      return s + 1;
    }), 380);
  };
  useEffect(() => { run(); return () => clearInterval(timer.current); }, []);
  useNavTarget('check', 'select', (id) => { clearInterval(timer.current); setStep(99); setSel(id); });

  const { vehicle: v, engine } = latest;
  const L = ladder(latest);                       // the same score and headline as the Cockpit and the notification card
  const checks = displaySystems(latest);
  const { names } = modelsOf(engine);
  const howOf = (id) => { const h = EXPLAIN[id]?.how; return typeof h === 'function' ? h(names.length ? names.join(', ') : 'the models') : h; };
  const revealed = step >= checks.length;
  const selected = checks.find((c) => c.id === sel);
  const focusZone = selected?.zones.find((z) => FOCUS.includes(z)) || null;
  const st = L.status;
  const slot = useRef(null);
  // the car turns the selected part towards you; the target stays on the car, so it never leaves the panel
  useCarShot(slot, { shot: focusZone ? 'focus' : 'inspect', zone: focusZone, drag: true, anchor: 0.5 });

  return (
    <div className="grid2 fit-grid tl-auto" style={{ gridTemplateColumns: '1.25fr 1fr' }}>
      <div className="panel car-panel" style={{ overflow: 'hidden', position: 'relative', minHeight: 0 }}>
        <div style={{ position: 'absolute', left: 18, top: 16, zIndex: 2 }}>
          <div className="eyebrow">X-ray view · drag to rotate</div>
          <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 4 }}>{carName(v.car_type)} · unit {v.unit}</div>
        </div>
        <div style={{ position: 'absolute', right: 18, bottom: 16, zIndex: 2, display: 'flex', gap: 14 }}>
          {['ok', 'warning', 'critical'].map((x) => <Status key={x} status={x} />)}
        </div>
        <div ref={slot} className="car-slot" data-spot="car-stage" style={{ position: 'absolute', inset: 0 }} role="img" aria-label="X-ray view of the car, coloured by each system's status. Drag to rotate." />
      </div>

      <div className="stack" style={{ minHeight: 0 }}>
        {revealed && <UnsureBanner engine={engine} />}
        <div className="panel panel-pad" style={{ flex: 'none' }} data-spot="health-ring">
          <div className="ring-wrap">
            <Ring value={revealed ? L.score : 0} status={revealed ? st : 'muted'} />
            <div>
              <div className="kpi-label">Health score {revealed && <span className="live-tag">live</span>}</div>
              <div style={{ fontSize: 20, fontWeight: 600, margin: '4px 0 2px' }}>{revealed ? L.headline : 'Scanning…'}</div>
              <div className="note" style={{ marginBottom: 8 }}>{revealed ? L.note : ' '}</div>
              <GButton variant="glass" onClick={run}>{revealed ? <RotateCcw size={15} /> : <Play size={15} />}{revealed ? 'Scan again' : 'Scanning'}</GButton>
            </div>
          </div>
        </div>

        <div className="panel checks-panel">
          <div className="check-list">
            {checks.map((c, i) => {
              const status = i < step ? c.status : i === step ? 'checking' : 'pending';
              return (
                <button key={c.id} data-spot={`check-${c.id}`} className={`check ${sel === c.id ? 'on' : ''}`} onClick={() => setSel(sel === c.id ? null : c.id)}
                  disabled={i >= step}>
                  <StatusIcon status={status} />
                  <div>
                    <div className="n">{c.name}</div>
                    <div className="d">{i < step ? c.detail : status === 'checking' ? 'Checking…' : '—'}</div>
                  </div>
                  <Status status={status} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="panel panel-pad fade-in" key={sel || 'none'} style={{ flex: 'none' }}>
          {selected ? (
            <>
              <div className="eyebrow accent">How this is checked</div>
              <div style={{ fontWeight: 600, fontSize: 16, margin: '6px 0 2px' }}>{selected.name}</div>
              <div className="note" style={{ marginBottom: 10 }}>{selected.detail}</div>
              <div className="kpi-label">Sensors</div>
              <div className="note" style={{ margin: '4px 0 10px' }}>{EXPLAIN[selected.id]?.streams}</div>
              <div className="kpi-label">Method</div>
              <div className="note" style={{ marginTop: 4 }}>{howOf(selected.id)}</div>
            </>
          ) : (
            <div className="note">Select a check to see how it's judged. Results update every second.</div>
          )}
        </div>
      </div>
    </div>
  );
}

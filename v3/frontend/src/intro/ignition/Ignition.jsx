// Spec 5A, the ignition intro: the page side. Mounted by the shell while the intro plays. It
//   - registers the intro with the stage (store.intro, kind 'ignition'), which draws the car (scene.js);
//   - draws the room around the canvas (Mist.jsx) and the overlay: brand, live rpm, Skip, the eyebrow with the health
//     chip, the headline, and the Start control (hold 0.6 s, or hold Space) or Pair when no car is paired;
//   - ends on Skip / Esc: the cockpit, the car as it really is (lights off with the engine off).
// Every state comes from live data: running = the vehicle reports rpm; the colour = the cockpit's severity rung.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLive } from '../../live.jsx';
import { useStage } from '../../stage/stage.jsx';
import { carName } from '../../cars.js';
import { ladder } from '../../copy/ladder.js';
import { HANDOFF } from '../../content/handoff.ts';
import { lastCar } from '../Intro.jsx';
import { ignitionColors } from './colors.js';
import { MistBack, MistDefs, MistFront } from './Mist.jsx';
import './ignition.css';

/** The hold's headline (Krish may still swap this one constant). */
export const HOLD_HEADLINE = 'Give it a pulse.';
const HOLD_MS = 600;
const root = () => document.documentElement;
const storage = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// dev only: ?ignEyes=1 opens the eyes 1.2 s after the car is in, without starting the engine (reviewing phase 2)
const DEV_EYES = import.meta.env.DEV && new URLSearchParams(location.search).has('ignEyes');
// dev only: ?ignRung=critical (none / advisory / warning / moderate / critical) lights the eyes in that rung's colour
const DEV_RUNG = import.meta.env.DEV ? new URLSearchParams(location.search).get('ignRung') : null;

export default function Ignition({ onPair }) {
  const stage = useStage();
  const { latest, link } = useLive();
  const [arming, setArming] = useState(false);
  const [over, setOver] = useState(false);
  const [hero, setHero] = useState(false);            // the overlay steps aside while the car rolls in
  const armT = useRef(null);
  const handlers = useRef(() => {});

  // register with the stage before its lazy chunk mounts
  useState(() => {
    if (stage) stage.intro = { kind: 'ignition', phase: 'hold', finished: false, reduced: reducedMotion(), emit: (n) => handlers.current(n) };
  });
  // take over the screen while mounted (an effect, so React's development double mount keeps it)
  useEffect(() => {
    root().classList.add('ign');
    document.getElementById('intro-veil')?.remove();    // the room replaces the black first paint
    return () => { clearTimeout(armT.current); root().classList.remove('ign', 'ign-rolled'); };
  }, []);

  const finish = () => {
    root().classList.remove('ign', 'ign-rolled');      // the component stays mounted (it renders nothing): hand back now
    storage(() => sessionStorage.setItem(HANDOFF.played, '1'));
    const u = new URL(location.href);
    u.searchParams.delete(HANDOFF.param);
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    setOver(true);
  };
  /** The lamps wake (Krish's rework of spec §5): the stage plays the wake, then the roll-in, from now. */
  const openEyes = () => {
    const S = stage?.intro;
    if (!S || S.finished || S.eyesAt != null) return;
    S.phase = 'eyes';
    S.eyesAt = performance.now();
    stage.wake();
  };
  handlers.current = (name) => {
    if (name === 'skipped' || name === 'done') finish();
    if (name === 'ready' && DEV_EYES) setTimeout(openEyes, 1200);
    // the car rolls in: the mist parts around it and the overlay steps aside; back when it stops
    if (name === 'roll') { root().classList.add('ign-rolled'); setHero(true); }
    if (name === 'rolled') setHero(false);
  };
  const skip = (e) => {
    e?.preventDefault?.();
    if (!stage?.intro || stage.intro.finished) { finish(); return; }
    stage.intro.skip = true;
    stage.wake();
  };
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') skip(e); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // the Start control: hold 0.6 s (the ring fills); releasing early cancels
  const arm = () => {
    if (arming) return;
    setArming(true);
    armT.current = setTimeout(() => { armT.current = null; setArming(false); onStarted(); }, HOLD_MS);
  };
  const disarm = () => { if (armT.current) { clearTimeout(armT.current); armT.current = null; } setArming(false); };
  const onStarted = () => { /* spec §4, phase 3: call the vehicle's start endpoint, then wait for the engine to catch */ };

  if (over) return null;
  const v = latest?.vehicle || link.vehicle;
  const unpaired = link.state === 'unpaired' && !latest;
  const type = v?.car_type ?? lastCar();
  const rpm = latest?.row?.ignition && !(import.meta.env.DEV && new URLSearchParams(location.search).has('ignOff')) ? Math.round(latest.row.rpm ?? 0) : 0;
  const L = ladder(latest);
  const c = ignitionColors(DEV_RUNG ?? L?.rung ?? 'none');
  if (stage?.intro) stage.intro.colors = c;            // the lamps light in the cockpit's severity colour
  // dev only: ?ignOff=1 shows the engine-off hold while the vehicle runs (screenshots against the references)
  const forceOff = import.meta.env.DEV && new URLSearchParams(location.search).has('ignOff');
  const running = !!latest?.row?.ignition && !forceOff;

  const eyebrow = unpaired ? 'No car paired · nothing streaming'
    : `${carName(type)}${v?.unit != null ? ` · unit ${v.unit}` : ''} · ${running ? 'running' : 'engine off · last check'}`;
  const headline = unpaired ? 'No car paired' : HOLD_HEADLINE;
  const sub = unpaired ? 'Pair this dashboard with a vehicle laptop to start its engine from here.'
    : 'Hold Start, or hold Space. The lights come on the moment the car reports rpm.';

  // outside the shell (which the intro hides): straight into <body>
  return createPortal(
    <>
      <MistDefs beamMatrix={c.fogMatrix} />
      <MistBack />
      <MistFront />
      <div className={`ign-ui${hero ? ' is-hero' : ''}`} aria-live="polite">
        <header className="ign-top">
          <div className="ign-brand">Auto<span>Pulse</span></div>
          <div className="ign-topright">
            <span className="ign-rpm">{rpm.toLocaleString('en-US')} rpm</span>
            <a className="ign-skip" href="/dashboard" onClick={skip}>Skip to dashboard</a>
          </div>
        </header>
        <section className="ign-bottom">
          <div className="ign-copy">
            <div className="ign-eyebrow">
              <span>{eyebrow}</span>
              {L && <span className="ign-chip"><span className="ign-dot" style={{ background: c.tube }} />{c.word}</span>}
            </div>
            <h1 className="ign-headline">{headline}</h1>
            <p className="ign-sub">{sub}</p>
          </div>
          <div className="ign-control">
            {unpaired ? (
              <button className="ign-pair" type="button" onClick={onPair}>Pair</button>
            ) : (
              <>
                <button className={`ign-start${arming ? ' is-arming' : ''}`} type="button" aria-label="Hold to start the engine"
                  onPointerDown={arm} onPointerUp={disarm} onPointerLeave={disarm} onPointerCancel={disarm}
                  onKeyDown={(e) => { if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); if (!e.repeat) arm(); } }}
                  onKeyUp={(e) => { if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); disarm(); } }}>
                  <svg className="ign-ring" viewBox="0 0 110 110" aria-hidden="true">
                    <circle cx="55" cy="55" r="52" fill="none" stroke="rgba(255,245,230,.08)" strokeWidth="2" />
                    <circle className="ign-ring-c" cx="55" cy="55" r="52" fill="none" stroke="#FF6A3D" strokeWidth="2.4" strokeLinecap="round" pathLength="1" />
                  </svg>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                    <path d="M12 3v8" /><path d="M6.3 6.8a8 8 0 1 0 11.4 0" />
                  </svg>
                  <span>Start</span>
                </button>
                <div className="ign-hint">Hold to start<br />or hold Space</div>
              </>
            )}
          </div>
        </section>
      </div>
    </>,
    document.body,
  );
}

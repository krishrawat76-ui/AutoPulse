// Spec 5A, the ignition intro: the page side. Mounted by the shell while the intro plays. It
//   - registers the intro with the stage (store.intro, kind 'ignition'), which draws the car (scene.js);
//   - draws the room around the canvas (Mist.jsx) and the overlay: brand, live rpm, Skip, the eyebrow with the health
//     chip, the headline, and the Start control (hold 0.6 s, or hold Space) or Pair when no car is paired;
//   - starts the engine (spec §4): a completed hold makes the vehicle laptop's own start call (POST /vapi/control,
//     as its Start button does); the lamps wake the moment the live link reports a catch (500 rpm held 0.5 s);
//     no catch in 8 s: "Didn't start"; a dashboard that may not start the engine (another laptop: the vehicle node
//     refuses, or there is no /vapi) says so and keeps waiting for the vehicle laptop to start it;
//   - an engine already running on arrival wakes the lamps straight away;
//   - after the roll-in: the HUD (Hud.jsx, spec 5F §2) and the hand-off: focus on the cockpit's heading, "Dashboard
//     ready" read out, then the shell's notification card (onEnd);
//   - ends on Skip / Esc: the cockpit, the car as it really is (lights off with the engine off).
// Every state comes from live data: running = the vehicle reports rpm; the colour = the cockpit's severity rung.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLive } from '../../live.jsx';
import { useStage } from '../../stage/stage.jsx';
import { carName } from '../../cars.js';
import { displayZones, ladder } from '../../copy/ladder.js';
import { HANDOFF } from '../../content/handoff.ts';
import { lastCar } from '../Intro.jsx';
import { ignitionColors } from './colors.js';
import { useRefract } from '../../components/glass/Glass.jsx';
import { catchDetector } from './crank.js';
import { HUD_MIDDLE, beatMiddle } from './hud.js';
import Hud from './Hud.jsx';
import { createReadiness } from './nano/readiness.js';
import { preloadNano } from './nano/preload.js';
import { ROLL, ROLL_AT } from './wake.js';
import { MistDefs, MistFront } from './Mist.jsx';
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
// dev only (spec 5D §1): ?lookdev=1&state=idle|cranking freezes the screen for the look-dev compares. cranking: the
// cranking copy with the lamps lit and the car where its roll-in stops (the target); idle: engine off, far back.
// The smoke is paused at t = 8 s, the cursor hidden, no catch watch.
// Spec 5F adds scan | lock | assemble | verdict: the HUD's beats frozen in the middle of each (hud.js beatMiddle).
// (add-on 2: lock | dissolve | assemble | verdict sit after the transform, wherever the plan puts the lock-on: the stage
// resolves them, hud.js HUD_MIDDLE)
const HUD_STATES = ['scan', 'lock', 'dissolve', 'assemble', 'verdict', 'flip', 'grow', 'hold'];
const LOOKDEV = import.meta.env.DEV && new URLSearchParams(location.search).get('lookdev') === '1'
  ? (() => {
    const st = new URLSearchParams(location.search).get('state');
    return st === 'idle' || HUD_STATES.includes(st) ? st : 'cranking';
  })() : null;
const LOOKDEV_HUD = HUD_STATES.includes(LOOKDEV);
// dev only: &smokeT=180 freezes the look-dev smoke at that time instead of 8 s (the smoke after the page has been open)
const LOOKDEV_SMOKE_T = Number(import.meta.env.DEV && new URLSearchParams(location.search).get('smokeT')) || 8;

export default function Ignition({ onPair, onEnd }) {
  const stage = useStage();
  const { latest, link } = useLive();
  const [arming, setArming] = useState(false);
  const [over, setOver] = useState(false);
  const [hero, setHero] = useState(LOOKDEV_HUD);        // the overlay steps aside while the car rolls in (and for the HUD)
  const [waiting, setWaiting] = useState(false);      // the flip is done, the car is held for the loading (> 8 s)
  // hold | cranking (start sent) | refused (this screen may not start it) | failed (no catch in 8 s) | caught
  const [phase, setPhase] = useState(LOOKDEV && LOOKDEV !== 'idle' ? 'cranking' : 'hold');
  const armT = useRef(null);
  const handlers = useRef(() => {});
  const watch = useRef({ d: catchDetector({ timeout: Infinity }), t0: performance.now() });
  const live = useRef(null);                          // the latest rpm, for the catch watch between renders
  const ready = useRef(false);                        // the car is in: the wake can play
  const pendingEyes = useRef(false);

  // register with the stage before its lazy chunk mounts (and again for a dev re-entry: __ignReplay)
  const register = () => {
    if (stage) {
      stage.intro = { kind: 'ignition', phase: 'hold', finished: false, reduced: reducedMotion(), emit: (n) => handlers.current(n) };
      // spec 5F §3: a second visit in this tab plays the short version (dev ?ignShort=1 / =0 forces it either way);
      // reduced motion has its own cross-fade
      const forced = import.meta.env.DEV ? new URLSearchParams(location.search).get('ignShort') : null;
      stage.intro.short = !stage.intro.reduced && (forced != null ? forced === '1' : !!storage(() => sessionStorage.getItem(HANDOFF.played)));
      // what the nano flip waits for before the hand-off, timed from now (readiness.js; the x-ray car may be in already)
      const t0 = performance.now();
      stage.intro.readiness = createReadiness(t0);
      if (stage.xrayAt != null) stage.intro.readiness.mark('xray', Math.max(t0, stage.xrayAt));
      if (import.meta.env.DEV) {
        // dev: ?nanoRate=0.5 plays the flip at a steady rate (a calmer base version); ?nanoSlow=6000 pretends the loading
        // finishes that long after the roll-in stops (the stretch and the hold)
        const q = new URLSearchParams(location.search);
        if (q.has('nanoRate')) stage.intro.nanoRate = Number(q.get('nanoRate'));
        if (q.has('nanoSlow')) stage.intro.nanoSlow = Number(q.get('nanoSlow'));
        window.__nanoReady = () => ({ ...stage.intro?.readiness?.report(), clock: stage.intro?.clockState });
      }
      if (LOOKDEV) {
        Object.assign(stage.intro, { smokeT: LOOKDEV_SMOKE_T, debugT: LOOKDEV === 'idle' ? undefined : 8 });
        // the earlier look-dev frames (idle, cranking) are the car as it stands after the roll-in: no HUD on them
        if (LOOKDEV === 'idle' || LOOKDEV === 'cranking') stage.intro.noHud = true;
        else if (HUD_MIDDLE[LOOKDEV] != null) stage.intro.hudBeat = LOOKDEV;
        else stage.intro.hudT = beatMiddle(LOOKDEV);
      }
      // dev only (spec 5F §5): __ignSeek(t) pins the intro at t seconds after the eyes open: the roll-in ends at
      // ROLL_AT + ROLL (4.7 s), the HUD's beats follow it (scan 4.7-5.5 ... verdict 7.3-7.7). null: back to real time.
      if (import.meta.env.DEV) {
        window.__ignSeek = (t) => {
          const S = stage.intro;
          if (!S) return;
          if (t == null) { S.debugT = undefined; S.hudT = undefined; return; }
          const past = t > ROLL_AT + ROLL;
          S.debugT = t;
          S.hud = null;
          S.hudT = past ? t - (ROLL_AT + ROLL) : undefined;
          S.noHud = !past;                              // before the roll-in ends the HUD must not start on its own
          stage.wake();
        };
      }
    }
  };
  useState(register);
  // dev only (spec 5F §4): __ignReplay() plays the intro again in this page once it is over (the re-entry memory check:
  // e2e/nano-reenter.mjs); false while one is still playing
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    window.__ignReplay = () => {
      if (!stage?.intro?.finished) return false;
      register();
      // what the new run waits for, marked again (the effects that mark them ran once, at mount)
      const R = stage.intro.readiness;
      preloadNano(pairedRef.current, (item) => R.mark(item, performance.now()));
      R.mark('cockpit', performance.now());
      if (latestRef.current) R.mark('live', performance.now());
      ready.current = false;
      pendingEyes.current = false;
      watch.current = { d: catchDetector({ timeout: Infinity }), t0: performance.now() };
      setPhase('hold'); setHero(false); setWaiting(false); setOver(false);
      root().classList.add('ign');
      stage.wake();
      return true;
    };
    return () => { delete window.__ignReplay; };
  });
  // take over the screen while mounted (an effect, so React's development double mount keeps it)
  useEffect(() => {
    root().classList.add('ign');
    if (LOOKDEV) root().classList.add('ign-lookdev');
    document.getElementById('intro-veil')?.remove();    // the room replaces the black first paint
    return () => { clearTimeout(armT.current); root().classList.remove('ign', 'ign-rolled'); };
  }, []);

  // the nano flip's loading starts now, during the hold, the crank, the eyes and the roll-in (Krish): the plan and the
  // circuit atlas for the paired car (again if the live link names another car), the first live data, the cockpit
  // mounted under the intro and measured (its boxes are laid out though hidden)
  const pairedType = latest?.vehicle?.car_type ?? link.vehicle?.car_type ?? lastCar();
  const pairedRef = useRef(pairedType);
  pairedRef.current = pairedType;
  const latestRef = useRef(latest);
  latestRef.current = latest;
  useEffect(() => {
    const R = stage?.intro?.readiness;
    preloadNano(pairedType, (item) => R?.mark(item, performance.now()));
  }, [pairedType, stage]);
  useEffect(() => { if (latest) stage?.intro?.readiness?.mark('live', performance.now()); }, [latest, stage]);
  useEffect(() => {
    const R = stage?.intro?.readiness;
    if (!R) return undefined;
    const measured = () => {
      const boxes = [document.querySelector('.ck-title'), ...document.querySelectorAll('.car-chip')];
      return boxes.length > 1 && boxes.every((el) => el && el.getBoundingClientRect().width > 0);
    };
    const id = setInterval(() => { if (measured()) { R.mark('cockpit', performance.now()); clearInterval(id); } }, 100);
    return () => clearInterval(id);
  }, [stage]);

  // the hand-off's announcement ("Dashboard ready"): a polite live region that exists before it speaks
  const said = useRef(null);
  useEffect(() => {
    const el = document.createElement('div');
    el.className = 'sr-only';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
    said.current = el;
    return () => el.remove();
  }, []);
  const finish = () => {
    root().classList.remove('ign', 'ign-rolled');      // the component stays mounted (it renders nothing): hand back now
    // spec 5F §6: focus lands on the cockpit's heading and the page says it's ready; the shell announces its notification card now
    const h1 = document.querySelector('h1.ck-title');
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
    if (said.current) {
      said.current.textContent = 'Dashboard ready';
      setTimeout(() => { if (said.current) said.current.textContent = ''; }, 6000);
    }
    onEnd?.();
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
    if (!ready.current) { pendingEyes.current = true; return; }   // the car isn't in yet: wake on 'ready'
    S.phase = 'eyes';
    S.eyesAt = performance.now();
    stage.wake();
  };
  handlers.current = (name) => {
    if (name === 'skipped' || name === 'done') finish();
    // the car is held for the loading past 8 s: a quiet line says so (Skip still works); gone when it moves on
    if (name === 'waiting') setWaiting(true);
    if (name === 'resumed') setWaiting(false);
    if (name === 'ready') {
      ready.current = true;
      // the cockpit under the intro painted once now, unseen, while nothing moves (its first paint, at the assemble,
      // was a single 100 ms frame in the middle of the swing)
      root().classList.add('ign-prepaint');
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => root().classList.remove('ign-prepaint'))));
      if (pendingEyes.current) openEyes();
      else if (DEV_EYES) setTimeout(openEyes, 1200);
    }
    // the car rolls in: the mist parts around it and the overlay steps aside; back when it stops
    if (LOOKDEV) return;                               // the frozen look-dev frame keeps its overlay
    if (name === 'roll') { root().classList.add('ign-rolled'); setHero(true); }
    if (name === 'rolled') setHero(false);
    if (name === 'hud') setHero(true);                 // the scan starts: the overlay steps aside again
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
  /** A completed hold: the vehicle laptop's own start call, then wait for the engine to catch (spec §4). */
  const onStarted = () => {
    if (phase === 'cranking' || phase === 'caught') return;
    setPhase('cranking');
    watch.current = { d: catchDetector(), t0: performance.now() };
    fetch('/vapi/control', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ignition: true }) })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); })
      .catch(() => {
        // not this laptop's engine to start (the vehicle node only takes it from its own laptop): wait for it
        watch.current = { d: catchDetector({ timeout: Infinity }), t0: performance.now() };
        setPhase((p) => (p === 'cranking' ? 'refused' : p));
      });
  };

  // dev only: ?ignOff=1 shows the engine-off hold while the vehicle runs (screenshots against the references); a
  // press of Start lifts it, so the real start can still be tried
  const forceOff = import.meta.env.DEV && new URLSearchParams(location.search).has('ignOff') && phase === 'hold';
  const liveRpm = latest?.row?.ignition && !forceOff && !LOOKDEV ? Math.round(latest.row.rpm ?? 0) : 0;
  live.current = liveRpm;
  // the catch watch: the live link's rpm, checked ten times a second (its updates come a few times a second).
  // From the hold too: an engine started from the vehicle laptop, or already running, wakes the lamps the same way.
  useEffect(() => {
    if (phase === 'caught' || over || DEV_EYES || LOOKDEV) return undefined;
    const id = setInterval(() => {
      const r = watch.current.d.feed((performance.now() - watch.current.t0) / 1000, live.current);
      if (r === 'caught') { setPhase('caught'); openEyes(); }
      else if (r === 'timeout') { setPhase('failed'); watch.current = { d: catchDetector({ timeout: Infinity }), t0: performance.now() }; }
    }, 100);
    return () => clearInterval(id);
  }, [phase, over]);

  const startRef = useRef(null);
  useRefract(startRef, !over && !(link.state === 'unpaired' && !latest));   // Start is a main action: refracting glass
  if (over) return null;
  const v = latest?.vehicle || link.vehicle;
  const unpaired = link.state === 'unpaired' && !latest;
  const type = v?.car_type ?? lastCar();
  const rpm = liveRpm;
  const L = ladder(latest);
  const c = ignitionColors(DEV_RUNG ?? L?.rung ?? 'none');
  if (stage?.intro) stage.intro.colors = c;            // the lamps light in the cockpit's severity colour
  const running = !!latest?.row?.ignition && !forceOff;

  const car = `${carName(type)}${v?.unit != null ? ` · unit ${v.unit}` : ''}`;
  const r = rpm.toLocaleString('en-US');
  const COPY = {
    hold: [`${car} · ${running ? 'running' : 'engine off · last check'}`, HOLD_HEADLINE,
      'Hold Start, or hold Space. The lights come on the moment the car reports rpm.'],
    cranking: [`${car} · cranking`, 'Waiting for a pulse…', `Cranking · ${r} rpm · the lights wait for the engine to catch.`],
    refused: [`${car} · engine off`, 'Start it on the vehicle laptop.',
      'This screen can’t start the engine. The lights come on the moment the car reports rpm.'],
    failed: [`${car} · engine off`, 'Didn’t start. Try again.', 'Hold Start, or hold Space.'],
    caught: [`${car} · running`, 'Pulse found.', `Idle at ${r} rpm · opening the cockpit.`],
  };
  const [eyebrow, headline, sub] = unpaired
    ? ['No car paired · nothing streaming', 'No car paired', 'Pair this dashboard with a vehicle laptop to start its engine from here.']
    : COPY[phase];
  const busy = phase === 'cranking' || phase === 'caught';

  // outside the shell (which the intro hides): straight into <body>
  return createPortal(
    <>
      <MistDefs />
      <MistFront />
      <p className={`ign-waiting${waiting ? ' is-on' : ''}`} role="status">{waiting ? 'Connecting to the car…' : ''}</p>
      {hero && <Hud stage={stage} latest={latest} zones={displayZones(latest)} colors={c} />}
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
                <button ref={startRef} className={`ign-start g-refract${arming ? ' is-arming' : ''}${busy ? ' is-armed' : ''}`} type="button" aria-label="Hold to start the engine"
                  disabled={busy}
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

// The launch intro's page side (TorqueTwin v4, spec 02). Mounted by the shell on /dashboard?intro=1 (=full, =short). It:
//   - hands the stage the intro (mode, car, theme, clock) before the 3-D chunk mounts;
//   - keeps the inline #intro-veil (dashboard.html: black + the two dots) until the WebGL headlights are lit;
//   - plays the starter and the idle (or offers a "Sound" button when the browser keeps audio suspended);
//   - shows the caption, the "Click to skip" hint, and skips on click, Esc, Space or Enter (0.35 s cross-fade);
//   - at D6 lets the cockpit assemble (panels rise, numbers count up), then drops ?intro=1 from the address.
import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { HANDOFF } from '../content/handoff.ts';
import { carName } from '../cars.js';
import { getTheme } from '../theme.js';
import { useLive } from '../live.jsx';
import { useStage } from '../stage/stage.jsx';
import * as sound from './sound.js';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const storage = (fn, fallback = null) => { try { return fn(); } catch { return fallback; } };

/**
 * 'full' | 'short' | 'reduced' on /dashboard?intro=1 (decided once per page load), else null. The full intro plays
 * once per browser tab (sessionStorage), then the short one. ?intro=full and ?intro=short force a version (v4 bug B7:
 * for testing and the demo laptop); reduced motion still wins.
 */
export const INTRO_MODE = (() => {
  const p = new URLSearchParams(location.search).get(HANDOFF.param);
  if (p === 'ignition') return 'ignition';            // spec 5A, in development (intro/ignition/)
  if (p !== '1' && p !== 'full' && p !== 'short') return null;
  if (reducedMotion()) return 'reduced';
  if (p !== '1') return p;
  return storage(() => sessionStorage.getItem(HANDOFF.played)) ? 'short' : 'full';
})();

/** The car to show before the live link says which is paired: the last one paired here, else the sedan. */
export const lastCar = () => storage(() => localStorage.getItem('ap-last-car')) || 'sedan';

const root = () => document.documentElement;
function dropVeil(fade = 0) {
  const v = document.getElementById('intro-veil');
  if (!v) return;
  if (!fade) { v.remove(); return; }
  v.style.transition = `opacity ${fade}s ease`;
  v.style.opacity = '0';
  setTimeout(() => v.remove(), fade * 1000 + 50);
}

export default function Intro({ mode }) {
  const stage = useStage();
  const { latest, link } = useLive();
  const [caption, setCaption] = useState(false);
  const [hint, setHint] = useState(false);
  const [soundBtn, setSoundBtn] = useState(false);
  const [black, setBlack] = useState(false);          // the skip cross-fade
  const [over, setOver] = useState(false);
  const phase = useRef('dark');                        // dark -> lit -> assemble -> done
  const handlers = useRef(() => {});

  // register with the stage before its lazy chunk mounts (the stage reads stage.intro on its first frame)
  useState(() => {
    if (!stage) return;
    // when the landing's link was clicked (its hand-off record): the intro keeps to 6.5 s from that click
    const rec = storage(() => JSON.parse(sessionStorage.getItem(HANDOFF.record)));
    stage.intro = {
      mode, cream: getTheme() === 'light', t0: performance.now(), finished: mode === 'reduced',
      clickAt: rec && Date.now() - rec.at < 15000 ? rec.at : null,
      emit: (name) => handlers.current(name),
    };
    if (mode !== 'reduced') root().classList.add('intro-running');
  });

  const finish = () => {
    phase.current = 'done';
    storage(() => sessionStorage.setItem(HANDOFF.played, '1'));
    const u = new URL(location.href);
    u.searchParams.delete(HANDOFF.param);
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);   // a refresh does not replay it
    setTimeout(() => { root().classList.remove('intro-rise'); setOver(true); }, 1400);
  };
  /** D6: panels rise and numbers count up; a skip lands on the end state directly (rise = false). */
  const assemble = (rise = true) => {
    if (phase.current === 'assemble' || phase.current === 'done') return;
    phase.current = 'assemble';
    dropVeil();
    setCaption(false); setHint(false); setSoundBtn(false);
    root().classList.remove('intro-running');
    if (rise) {
      root().classList.add('intro-rise');
      window.dispatchEvent(new CustomEvent('autopulse:intro-assemble'));
    }
    sound.stopIdle(1.5);
    storage(() => sessionStorage.setItem(HANDOFF.played, '1'));
  };

  handlers.current = (name) => {
    switch (name) {
      case 'start':
        if (mode === 'full') void sound.starter();
        else void sound.startIdle(0.3);
        setTimeout(() => { if (phase.current === 'dark' || phase.current === 'lit') setHint(true); }, 1200);
        break;
      case 'lamps': phase.current = 'lit'; dropVeil(); break;
      case 'catch': void sound.startIdle(0.6); break;
      case 'caption': setCaption(true); break;
      case 'scan': setTimeout(() => setCaption(false), 300); break;
      case 'd6': assemble(); break;
      case 'skipped': assemble(false); setTimeout(() => setBlack(false), 30); finish(); break;
      case 'done': assemble(); finish(); break;
      default: break;
    }
  };

  // reduced motion: no flight, no flicker, no sound; the cockpit fades in with the x-ray car in place
  useEffect(() => {
    if (mode !== 'reduced') return;
    dropVeil(0.4);
    finish();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // sound: decode now; if the browser keeps the context suspended, offer a button
  useEffect(() => {
    if (mode === 'reduced') return;
    sound.prepare().then((st) => { if (st === 'suspended' && phase.current !== 'done') setSoundBtn(true); });
  }, [mode]);

  // skip: click anywhere, Esc, Space or Enter, any time before the cockpit assembles
  useEffect(() => {
    if (mode === 'reduced') return undefined;
    const skip = (e) => {
      if (phase.current === 'assemble' || phase.current === 'done' || !stage?.intro || stage.intro.finished) return;
      if (e.type === 'keydown' && !['Escape', ' ', 'Spacebar', 'Enter'].includes(e.key)) return;
      if (e.target?.closest?.('.intro-sound')) return;
      e.preventDefault?.();
      setBlack(true);
      setTimeout(() => { stage.intro.skip = true; stage.wake(); sound.stopIdle(0.3); }, 175);
    };
    window.addEventListener('pointerdown', skip, true);
    window.addEventListener('keydown', skip, true);
    return () => { window.removeEventListener('pointerdown', skip, true); window.removeEventListener('keydown', skip, true); };
  }, [mode, stage]);

  if (over || mode === 'reduced') return null;
  const v = latest?.vehicle || link.vehicle;
  const paired = link.state === 'live' && v;
  return (
    <div className="intro-ui" aria-live="polite">
      {black && <div className="intro-black" />}
      {caption && <div className="intro-caption">{carName(v?.car_type ?? lastCar())}{paired ? ` · unit ${v.unit} · paired` : ' · not paired yet'}</div>}
      {hint && <div className="intro-hint">Click to skip</div>}
      {soundBtn && (
        <button className="intro-sound pill-btn" onClick={async () => { const st = await sound.resume(); setSoundBtn(st !== 'running'); if (st === 'running') void sound.startIdle(0.3); }}>
          <Volume2 size={15} aria-hidden />Sound
        </button>
      )}
    </div>
  );
}

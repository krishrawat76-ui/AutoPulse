// The rail's Liquid Glass switch (release-final): the glass lens of the Waveform/Spectrum tabs (GlassSegmented), running
// vertically behind the active rail icon. It is the library's own motion, on its own springs (@zakisheriff/liquid-glass):
//   the slide        SPRINGS.snap, the segmented control's "sliding into a new slot"
//   the stretch      along the travel, from the slide's speed (the library's jelly: up to 13 %, tanh of speed / 1600 px/s),
//                    wobbling out as it settles
//   the lift         the lens swells a little as it leaves (SPRINGS.lift) and deflates into place (SPRINGS.settle), with
//                    the library's pressed glow while it travels
//   the icons        each brightens with how much of the lens is over it, so the new one lights as the lens arrives
// It follows the page however it changes (click, the 1-6 keys, the rail's arrow keys, Ask AutoPulse). Reduced motion: no
// slide, a quick fade in at the new icon.
//
// Refraction: the library's lens bend (Chromium, High quality only, never during an intro), only while it moves, and never
// as a third refracting surface beside the notification card and the assistant drawer (spec 5M's cap of two). At rest it
// is frosted glass (a tint, no backdrop-filter): a bend at rest re-ran with every frame of the stage's idle spin.
import { SPRINGS, createSpring, useRefraction } from '@zakisheriff/liquid-glass';
import { useLayoutEffect, useRef, useState } from 'react';
import { REFRACTS, railLens } from '../../lib/refraction.js';
import { useQuality } from '../../lib/qualityApp.js';
import { REFRACT_MAX, useRefractBusy } from './Glass.jsx';

const LENS = { kind: 'lens', strength: 1.15, zoom: 1.1, dispersion: 1 };
const LIFT = 0.12;                   // how much the lens swells while it travels
const SQUASH = 0.13, SPEED = 1600;   // the stretch along the travel (the library's jelly)
const HOLD = 200;                    // the lift holds this long before it settles (the library's click)
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rendered inside the rail's <nav>: its buttons are the slots, in order; `index` is the active one. */
export function RailLens({ index }) {
  const lens = useRef(null);
  const api = useRef(null);
  const [moving, setMoving] = useState(false);
  const tier = useQuality();
  const busy = useRefractBusy();
  const { can, bend } = railLens({ refracts: REFRACTS, tier, blocked: busy.blocked, n: busy.n, moving, max: REFRACT_MAX });
  useRefraction(lens, LENS, can);

  useLayoutEffect(() => {
    // the parent, not a ref to it: a parent's ref is attached after its children's layout effects run
    const el = lens.current, bar = el?.parentElement;
    if (!bar) return undefined;
    let btns = [], ys = [], H = 40, current = index, dropT = 0, travelling = false;
    const state = { y: 0, lift: 0, squash: 0 };
    const measure = () => {
      btns = [...bar.querySelectorAll(':scope > button')];
      H = el.offsetHeight || 40;
      ys = btns.map((b) => b.offsetTop + (b.offsetHeight - H) / 2);
    };
    const paint = () => {
      const g = 1 + LIFT * Math.max(0, state.lift);
      el.style.transform = `translateY(${state.y.toFixed(2)}px) scale(${(g * (1 - state.squash * 0.6)).toFixed(4)}, ${(g * (1 + state.squash)).toFixed(4)})`;
      btns.forEach((b, i) => {                       // each icon lights by the share of the lens over it
        const v = Math.max(0, 1 - Math.abs(state.y - ys[i]) / H).toFixed(2);
        if (b.style.getPropertyValue('--lens') !== v) b.style.setProperty('--lens', v);
      });
    };
    const settled = () => {
      if (!travelling || Math.abs(state.y - (ys[current] ?? 0)) > 0.5 || state.lift > 0.01 || Math.abs(state.squash) > 0.004 || lift.target !== 0) return;
      travelling = false;
      delete bar.dataset.moving;
      setMoving(false);
    };
    const jelly = createSpring(0, SPRINGS.jelly, (v) => { state.squash = v; paint(); settled(); });
    const y = createSpring(0, SPRINGS.snap, (v, vel) => {
      state.y = v;
      jelly.set(SQUASH * Math.tanh(Math.abs(vel) / SPEED));
      paint(); settled();
    });
    const lift = createSpring(0, SPRINGS.lift, (v) => { state.lift = v; paint(); settled(); });
    const go = (i, instant = false) => {
      current = i;
      if (ys[i] == null) return;
      clearTimeout(dropT);
      if (instant || reduced() || document.hidden) {
        y.set(ys[i], true); jelly.set(0, true); lift.set(0, true);
        delete el.dataset.pressed;
        paint();
        if (!instant && reduced()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
        return;
      }
      if (Math.abs(state.y - ys[i]) < 0.5) return;
      travelling = true;
      bar.dataset.moving = '';
      setMoving(true);
      el.dataset.pressed = '';
      lift.tune(SPRINGS.lift); lift.set(1);
      y.tune(SPRINGS.snap); y.set(ys[i]);
      dropT = setTimeout(() => { delete el.dataset.pressed; lift.tune(SPRINGS.settle); lift.set(0); }, HOLD);
    };
    measure();
    go(current, true);
    const ro = new ResizeObserver(() => { measure(); y.set(ys[current] ?? 0, true); paint(); });
    ro.observe(bar);
    api.current = { go };
    return () => {
      api.current = null;
      clearTimeout(dropT);
      [y, lift, jelly].forEach((s) => s.stop());
      ro.disconnect();
      delete bar.dataset.moving;
      btns.forEach((b) => b.style.removeProperty('--lens'));
    };
  }, []);     // eslint-disable-line react-hooks/exhaustive-deps -- set up once; `index` is followed below
  useLayoutEffect(() => { api.current?.go(index); }, [index]);

  return <span ref={lens} className={`rail-lens lg-glass${bend ? ' bend' : ''}`} aria-hidden />;
}

// Spec 5F §2, the HUD after the transform, over the car: corner brackets snapping onto engine, cooling, tyres and fuel
// (hudParts.js) with their live labels typing in; in the assemble each label flies into its cockpit chip and grows into
// it (FLIP onto the chip's box), the cockpit's panels materialise 60 ms apart (ignition.css, from --ign-h), and in the
// verdict the status headline types in, in the rung colour.
// Every frame is a function of the stage's HUD clock (stage.intro.hudH: nominal seconds, hud.js HUD) and the parts'
// places on screen (stage.intro.anchors), drawn when the stage calls stage.intro.hudTick: in the same frame as the car,
// and frozen with it by look-dev and __ignSeek. The values are the live ones on every render.
import { useEffect, useRef } from 'react';
import { HUD, swingEase } from './hud.js';
import { hudParts } from './hudParts.js';

const INK = '#EEEAE3';
/** Lock-on: a bracket every 120 ms, contracting from 1.4x in 180 ms; its label types in over 300 ms after it. */
const STEP = 0.12, SNAP = 0.18, TYPE = 0.3;
/** Assemble: the labels fly 60 ms apart, 600 ms each, on the camera's curve. The verdict types in over 300 ms. */
const FLY_STEP = 0.06, FLY = 0.6, VERDICT_TYPE = 0.3;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (u) => 1 - (1 - u) ** 3;

export default function Hud({ stage, latest, zones, colors }) {
  const parts = hudParts(latest, zones);
  const live = useRef(parts);
  live.current = parts;
  const tint = useRef(colors?.tube);
  tint.current = colors?.tube;
  const nodes = useRef([]);
  const verdict = useRef(null);

  useEffect(() => {
    const S = stage?.intro;
    if (!S) return undefined;
    const root = document.documentElement;
    const shown = { landed: '' };
    const set = (el, k, v) => { if (el && el.style[k] !== v) el.style[k] = v; };
    const text = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
    const tick = () => {
      const h = S.hudH;
      const on = h != null && h >= 0 && S.anchors;
      root.style.setProperty('--ign-h', on ? h.toFixed(3) : '-1');
      root.classList.toggle('ign-assemble', !!on && h >= HUD.assemble[0]);
      const landed = [];
      live.current.forEach((p, i) => {
        const n = nodes.current[i];
        if (!n) return;
        const a = on ? S.anchors[p.zone] : null;
        const t0 = STEP * i;
        if (!a || h < t0) { set(n.br, 'opacity', '0'); set(n.lb, 'opacity', '0'); return; }
        const colour = p.faulty ? tint.current ?? INK : INK;
        set(n.br, 'color', colour); set(n.lb, 'color', colour);
        // the bracket: 1.4x -> 1x in 180 ms (ease-out, no overshoot), out as the assemble starts
        const half = Math.max(16, a.r);
        const s = 1 + 0.4 * (1 - easeOut(clamp01((h - t0) / SNAP)));
        set(n.br, 'width', `${2 * half}px`); set(n.br, 'height', `${2 * half}px`);
        set(n.br, 'transform', `translate(${(a.x - half).toFixed(1)}px, ${(a.y - half).toFixed(1)}px) scale(${s.toFixed(3)})`);
        set(n.br, 'opacity', String(1 - clamp01((h - HUD.assemble[0]) / 0.2)));
        // the label types in, the name, then the value (numbers in Geist Mono)
        const full = p.name.length + p.sep.length;
        const c = Math.round((full + p.value.length) * clamp01((h - t0 - SNAP) / TYPE));
        text(n.name, `${p.name}${p.sep}`.slice(0, c));
        text(n.value, p.value.slice(0, Math.max(0, c - full)));
        // where it sits next to its bracket, and where it flies to (the chip's box: FLIP, the same element growing)
        const lw = n.lb.offsetWidth, lh = n.lb.offsetHeight;
        let x = a.x + half + 6, y = a.y - half - lh + 4, sc = 1, pill = 0, op = 1;
        const e = swingEase(clamp01((h - HUD.assemble[0] - FLY_STEP * i) / FLY));
        if (e > 0) {
          const t = document.querySelector(p.target)?.getBoundingClientRect();
          if (t && t.width > 0) {
            const s1 = t.height / lh;
            x += (t.left + t.width / 2 - (lw * s1) / 2 - x) * e;
            y += (t.top + t.height / 2 - (lh * s1) / 2 - y) * e;
            sc = 1 + (s1 - 1) * e;
            pill = e;
            op = 1 - clamp01((e - 0.85) / 0.15);
            if (e >= 0.9) landed.push(p.id);
          } else op = 1 - e;
        }
        set(n.lb, 'transform', `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sc.toFixed(3)})`);
        set(n.lb, 'opacity', String(op));
        n.lb.style.setProperty('--pill', pill.toFixed(3));
      });
      const l = landed.join(' ');
      if (l !== shown.landed) { shown.landed = l; root.dataset.ignLanded = l; }
      // the verdict: the cockpit's own headline, typed in over its place in the rung colour
      const v = verdict.current;
      const head = on && h >= HUD.verdict[0] ? document.querySelector('.ck-status .headline') : null;
      if (!v) return;
      if (!head) { set(v, 'opacity', '0'); return; }
      const r = head.getBoundingClientRect(), cs = getComputedStyle(head);
      Object.assign(v.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, font: cs.font, letterSpacing: cs.letterSpacing, opacity: '1' });
      set(v, 'color', tint.current ?? INK);
      const all = head.textContent ?? '';
      text(v, all.slice(0, Math.round(all.length * clamp01((h - HUD.verdict[0]) / VERDICT_TYPE))));
    };
    S.hudTick = tick;
    return () => {
      if (S.hudTick === tick) S.hudTick = null;
      root.style.removeProperty('--ign-h');
      root.classList.remove('ign-assemble');
      delete root.dataset.ignLanded;
    };
  }, [stage]);

  return (
    <div className="ign-hud" aria-hidden="true">
      {parts.map((p, i) => (
        <div key={i}>
          <div className="ign-br" ref={(el) => { (nodes.current[i] ??= {}).br = el; }}><i /><i /><i /><i /></div>
          <div className="ign-lb" ref={(el) => { (nodes.current[i] ??= {}).lb = el; }}>
            <span ref={(el) => { (nodes.current[i] ??= {}).name = el; }} />
            <span className="ign-lb-v" ref={(el) => { (nodes.current[i] ??= {}).value = el; }} />
          </div>
        </div>
      ))}
      <div className="ign-verdict" ref={verdict} />
    </div>
  );
}

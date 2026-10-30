// Spec 5F §2, the HUD after the transform, over the car: corner brackets snapping onto engine, cooling, tyres and fuel
// (hudParts.js) with their live labels typing in; in the assemble each label flies into its cockpit chip and grows into
// it (FLIP onto the chip's box), the cockpit's panels materialise 60 ms apart (PANELS), and in the
// verdict the status headline types in, in the rung colour.
// Every frame is a function of the stage's HUD clock (stage.intro.hudH: nominal seconds, hud.js HUD) and the parts'
// places on screen (stage.intro.anchors), drawn when the stage calls stage.intro.hudTick: in the same frame as the car,
// and frozen with it by look-dev and __ignSeek. The values are the live ones on every render.
import { useEffect, useRef } from 'react';
import { HUD, swingEase } from './hud.js';
import { hudParts, shortParts } from './hudParts.js';

const INK = '#EEEAE3';
/** Lock-on: a bracket every 120 ms, contracting from 1.4x in 180 ms; its label types in over 300 ms after it. */
const STEP = 0.12, SNAP = 0.18, TYPE = 0.3;
/** Assemble: the labels fly 60 ms apart, 600 ms each, on the camera's curve. The verdict types in over 300 ms. */
const FLY_STEP = 0.06, FLY = 0.6, VERDICT_TYPE = 0.3;
/**
 * The cockpit's pieces as they materialise in the assemble, 60 ms apart (nominal s on the full HUD's clock; each fades in
 * over 0.4 s: opacity 0 -> 1, scale .98 -> 1, blur 8 px -> 0 on what's inside the glass).
 */
const PANELS = [['.backdrop', 0.8], ['.rail', 0.8], ['.statusbar', 0.86], ['.top-blur', 0.86], ['.ck-side', 0.92], ['.ck-status', 0.98],
  ['.ck-rec', 1.04], ['.ck-sig', 1.1], ['.doorway', 1.16], ['.car-pins', 1.6]];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (u) => 1 - (1 - u) ** 3;

export default function Hud({ stage, latest, zones, colors }) {
  // the run's HUD (the short version: two parts, a quicker assemble: hud.js HUD_SHORT)
  const T = stage?.intro?.hudPlan ?? HUD;
  const found = hudParts(latest, zones);
  const parts = T.parts === 2 ? shortParts(found) : found;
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
    const shown = { landed: '', assemble: false };
    const set = (el, k, v) => { if (el && el.style[k] !== v) el.style[k] = v; };
    const text = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
    // the panels that materialise (cached at the assemble's start), styled directly: a custom property on the page
    // restyled the whole cockpit every frame
    let panels = null;
    const panel = (el, k) => {
      const blur = `blur(${((1 - k) * 8).toFixed(2)}px)`;
      const op = k.toFixed(3), sc = `scale(${(0.98 + 0.02 * k).toFixed(4)})`;
      if (el.dataset.ignK === op) return;
      el.dataset.ignK = op;
      el.style.setProperty('opacity', op, 'important');
      if (!el.matches('.backdrop, .car-pins, .top-blur')) el.style.setProperty('transform', sc, 'important');
      // blur on what's inside the glass (a filter on a glass panel would leave its backdrop unblurred)
      const inner = el.matches('.ck-side, .ck-rec, .ck-sig') ? [...el.children] : el.matches('.ck-status') ? [el] : [];
      inner.forEach((c) => c.style.setProperty('filter', k >= 1 ? 'none' : blur, 'important'));
    };
    const unpanel = () => panels?.forEach(([el]) => {
      delete el.dataset.ignK;
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
      [el, ...el.children].forEach((c) => c.style.removeProperty('filter'));
    });
    const tick = () => {
      const T = S.hudPlan ?? HUD;
      const a0 = T.assemble[0], aLen = T.assemble[1] - a0;
      const h = S.hudH;
      const on = h != null && h >= 0 && S.anchors;
      const assembling = !!on && h >= a0;
      if (assembling !== shown.assemble) { shown.assemble = assembling; root.classList.toggle('ign-assemble', assembling); }
      // the flights fit the assemble (the short version's 0.5 s)
      const fly = Math.min(FLY, aLen - FLY_STEP * (live.current.length - 1) - 0.02);
      // every read first, then the writes (no layout forced in between); the chips' boxes once per assemble (they don't
      // move under the HUD)
      if (!assembling) shown.targets = null;
      else shown.targets ??= live.current.map((p) => document.querySelector(p.target)?.getBoundingClientRect() ?? null);
      const targets = live.current.map((p, i) => (assembling && h >= a0 + FLY_STEP * i ? shown.targets[i] : null));
      const head = on && h >= T.verdict[0] && T.verdict[1] > T.verdict[0] ? document.querySelector('.ck-status .headline') : null;
      const headBox = head && verdict.current?.style.opacity !== '1' ? { r: head.getBoundingClientRect(), cs: getComputedStyle(head) } : null;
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
        set(n.br, 'opacity', String(1 - clamp01((h - a0) / 0.2)));
        // the label types in, the name, then the value (numbers in Geist Mono)
        const full = p.name.length + p.sep.length;
        const c = Math.round((full + p.value.length) * clamp01((h - t0 - SNAP) / TYPE));
        text(n.name, `${p.name}${p.sep}`.slice(0, c));
        text(n.value, p.value.slice(0, Math.max(0, c - full)));
        // where it sits next to its bracket (a label is one line: its height is known), and where it flies to (the
        // chip's box: FLIP, the same element growing; its width measured once, as the flight starts)
        n.lh ??= n.lb.offsetHeight || 27;
        let x = a.x + half + 6, y = a.y - half - n.lh + 4, sc = 1, pill = 0, op = 1;
        const e = swingEase(clamp01((h - a0 - FLY_STEP * i) / fly));
        if (e <= 0) n.lw = null;
        else {
          const t = targets[i];
          if (t && t.width > 0) {
            n.lw ??= n.lb.offsetWidth;
            const s1 = t.height / n.lh;
            x += (t.left + t.width / 2 - (n.lw * s1) / 2 - x) * e;
            y += (t.top + t.height / 2 - (n.lh * s1) / 2 - y) * e;
            sc = 1 + (s1 - 1) * e;
            pill = e;
            op = 1 - clamp01((e - 0.85) / 0.15);
            if (e >= 0.9) landed.push(p.id);
          } else op = 1 - e;
        }
        set(n.lb, 'transform', `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sc.toFixed(3)})`);
        set(n.lb, 'opacity', String(op));
        const pv = pill.toFixed(2);
        if (n.pill !== pv) { n.pill = pv; n.lb.style.setProperty('--pill', pv); }
      });
      const l = landed.join(' ');
      if (l !== shown.landed) { shown.landed = l; root.dataset.ignLanded = l; }
      // the panels, 60 ms apart (the short version's quicker assemble mapped onto the full one's timing), the room fading
      if (assembling) {
        panels ??= PANELS.flatMap(([sel, at]) => [...document.querySelectorAll(sel)].map((el) => [el, at]));
        const css = a0 + ((h - a0) * (HUD.assemble[1] - HUD.assemble[0])) / aLen;
        panels.forEach(([el, at]) => panel(el, clamp01((css - at) / 0.4)));
        const front = document.querySelector('.ign-front');
        if (front) set(front, 'opacity', clamp01(1 - (css - a0) / 1.2).toFixed(3));
      }
      // the verdict: the cockpit's own headline, typed in over its place in the rung colour
      const v = verdict.current;
      if (!v) return;
      if (!head) { set(v, 'opacity', '0'); return; }
      if (headBox) {
        const { r, cs } = headBox;
        Object.assign(v.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, font: cs.font, letterSpacing: cs.letterSpacing, opacity: '1' });
      }
      set(v, 'color', tint.current ?? INK);
      const words = head.textContent ?? '';
      text(v, words.slice(0, Math.round(words.length * clamp01((h - T.verdict[0]) / VERDICT_TYPE))));
    };
    const landed = [];
    const run = () => { landed.length = 0; tick(); };
    S.hudTick = run;
    return () => {
      if (S.hudTick === run) S.hudTick = null;
      unpanel();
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

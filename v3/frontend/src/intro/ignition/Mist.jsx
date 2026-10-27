// The ignition intro's mist (spec 5A §8), ported from the approved mockup (docs/intro-ref/ignition-mockup.dc.html):
// layered, flowing fractal-noise tiles (SVG feTurbulence, the mockup's exact filters, opacities and periods).
//   <MistBack>  under the transparent stage canvas: the far glow, the back and mid layers, the rolling puffs; the
//               car's opaque pixels hide whatever is behind it
//   <MistFront> over the canvas: the front layer (it parts around the bumper later), the push puffs, the vignette
//               and the film grain
//   <Beams>     over the canvas, under the front mist: the lamps' coloured beams through the fog and their floor spill
//               (spec §5), following the lamps on screen (store.intro.screen, written by the stage every frame)
// All drift with the camera (the same CSS animation as the canvas).
import { useEffect, useRef } from 'react';
import { beamAt } from './lid.js';

/** The filters, defined once in the document. fogBeam is tinted by the health colour (spec §8). */
export function MistDefs({ beamMatrix }) {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <filter id="ign-fogBack" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.0026 0.014" numOctaves="4" seed="3" stitchTiles="stitch" /><feColorMatrix type="matrix" values="0 0 0 0 0.86  0 0 0 0 0.88  0 0 0 0 0.92  1.8 0 0 0 -0.66" /></filter>
        <filter id="ign-fogMid" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.0038 0.02" numOctaves="4" seed="11" stitchTiles="stitch" /><feColorMatrix type="matrix" values="0 0 0 0 0.86  0 0 0 0 0.88  0 0 0 0 0.92  2.0 0 0 0 -0.78" /></filter>
        <filter id="ign-fogFront" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.0052 0.028" numOctaves="4" seed="23" stitchTiles="stitch" /><feColorMatrix type="matrix" values="0 0 0 0 0.88  0 0 0 0 0.9  0 0 0 0 0.94  2.2 0 0 0 -0.9" /></filter>
        <filter id="ign-fogPuff" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.009 0.011" numOctaves="4" seed="5" /><feColorMatrix type="matrix" values="0 0 0 0 0.88  0 0 0 0 0.9  0 0 0 0 0.94  2.0 0 0 0 -0.75" /></filter>
        <filter id="ign-grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="9" /><feColorMatrix type="saturate" values="0" /></filter>
        <filter id="ign-fogBeam" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.014" numOctaves="4" seed="17" stitchTiles="stitch" /><feColorMatrix type="matrix" values={beamMatrix} /></filter>
      </defs>
    </svg>
  );
}

/**
 * One flowing layer: two copies of a 1200-wide noise tile, sliding left by one tile per period (the wind), inside a
 * slow irregular sway (ign-sway: drifting up and down, gusting, breathing), so no wisp moves on a straight line.
 * `second`: a mirrored copy of the tile flowing at another speed on top, so the pattern keeps changing.
 */
function Band({ id, filter, tile = 1200, second = false }) {
  const strip = (key, extra) => (
    <svg key={key} className={extra} viewBox={`0 0 ${tile * 2} 300`} preserveAspectRatio="none" aria-hidden="true">
      <rect id={`${id}${key}`} x="0" y="0" width={tile} height="300" filter={`url(#${filter})`} />
      <use href={`#${id}${key}`} x={tile} />
    </svg>
  );
  return (
    <div className="ign-sway">
      {strip('')}
      {second && strip('b', 'ign-fog-b')}
    </div>
  );
}

const Puff = ({ className }) => (
  <div className={className}>
    <svg viewBox="0 0 600 500" preserveAspectRatio="none" aria-hidden="true"><rect x="0" y="0" width="600" height="500" filter="url(#ign-fogPuff)" /></svg>
  </div>
);

export function MistBack() {
  return (
    <div className="ign-back ign-drift" aria-hidden="true">
      <div className="ign-distant" />
      <div className="ign-fogwrap">
        <div className="ign-fog ign-fog--back"><Band id="ign-tBack" filter="ign-fogBack" second /></div>
        <Puff className="ign-puff" />
        <Puff className="ign-puff ign-puff--two" />
        <Puff className="ign-puff ign-puff--three" />
        <div className="ign-fog ign-fog--mid"><Band id="ign-tMid" filter="ign-fogMid" /></div>
      </div>
    </div>
  );
}

/**
 * The beams: coloured spot light thrown forward and down from each lamp, lighting the mist (the tinted fogBeam tile,
 * flowing over 11 s) and the floor. Sizes are the mockup's, relative to its stage (the lamps sit at 15 % and 85 %
 * of it): a beam is 44 % of the stage wide and 120 % of its height tall, the spill 40 % x 40 %, 38 % of the height
 * below the lamp. They come on 1.8 s into the blink, over 1.4 s.
 */
export function Beams({ intro, colors }) {
  const els = useRef([]);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const S = intro;
      const s = S?.screen;
      const on = S?.eyesAt != null ? (S.reduced ? 1 : beamAt((performance.now() - S.eyesAt) / 1000)) : 0;
      if (!s || s.lamps.length < 2) { els.current.forEach((el) => { if (el) el.style.opacity = '0'; }); return; }
      const stageW = Math.abs(s.lamps[1].x - s.lamps[0].x) / 0.7;
      const stageH = stageW / 3;
      s.lamps.forEach((p, i) => {
        const beam = els.current[i], spill = els.current[i + 2];
        if (beam) Object.assign(beam.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${0.44 * stageW}px`, height: `${1.2 * stageH}px`, opacity: String(on) });
        if (spill) Object.assign(spill.style, { left: `${p.x}px`, top: `${p.y + 0.38 * stageH}px`, width: `${0.4 * stageW}px`, height: `${0.4 * stageH}px`, opacity: String(on) });
      });
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [intro]);
  return (
    <div className="ign-beams ign-drift" aria-hidden="true">
      {[0, 1].map((i) => (
        <div key={`b${i}`} className="ign-beam" ref={(el) => { els.current[i] = el; }}>
          <div className="ign-beam-glow" style={{ background: `radial-gradient(ellipse 50% 100% at 50% 0%, ${colors.beam}, rgba(0,0,0,0) 80%)` }} />
          <svg viewBox="0 0 1200 600" preserveAspectRatio="none"><rect id={`ign-tBeam${i}`} x="0" y="0" width="600" height="600" filter="url(#ign-fogBeam)" /><use href={`#ign-tBeam${i}`} x="600" /></svg>
        </div>
      ))}
      {[0, 1].map((i) => (
        <div key={`s${i}`} className="ign-spill" ref={(el) => { els.current[i + 2] = el; }}
          style={{ background: `radial-gradient(closest-side, ${colors.floor}, rgba(0,0,0,0))` }} />
      ))}
    </div>
  );
}

export function MistFront() {
  return (
    <div className="ign-front ign-drift" aria-hidden="true">
      <div className="ign-fogwrap ign-fogwrap--front">
        <div className="ign-fog ign-fog--front"><Band id="ign-tFront" filter="ign-fogFront" second /></div>
      </div>
      <Puff className="ign-push ign-push--l" />
      <Puff className="ign-push ign-push--r" />
      <div className="ign-vig" />
      <div className="ign-grain"><svg width="100%" height="100%" aria-hidden="true"><rect width="100%" height="100%" filter="url(#ign-grain)" /></svg></div>
    </div>
  );
}

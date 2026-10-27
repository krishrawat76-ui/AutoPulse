// The ignition intro's mist (spec 5A §8), ported from the approved mockup (docs/intro-ref/ignition-mockup.dc.html):
// layered, flowing fractal-noise tiles (SVG feTurbulence, the mockup's exact filters, opacities and periods).
//   <MistBack>  under the transparent stage canvas: the far glow, the back and mid layers, the rolling puffs; the
//               car's opaque pixels hide whatever is behind it
//   <MistFront> over the canvas: the front layer (it parts around the bumper later), the push puffs, the vignette
//               and the film grain
// All drift with the camera (the same CSS animation as the canvas). The lamps' light on the ground is the 3-D floor's
// (floor.js): the DOM beam columns are gone (their top edge drew a hard line through the mist at the lamps' height).

/** The filters, defined once in the document. fogBeam is tinted by the health colour (spec §8). */
export function MistDefs({ beamMatrix }) {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        {/* dark smoke (Krish's target): the tiles' grey at about 0.6, not the mockup's near-white */}
        <filter id="ign-fogBack" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.0026 0.014" numOctaves="4" seed="3" stitchTiles="stitch" /><feColorMatrix type="matrix" values="0 0 0 0 0.58  0 0 0 0 0.6  0 0 0 0 0.63  1.8 0 0 0 -0.66" /></filter>
        <filter id="ign-fogMid" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.0038 0.02" numOctaves="4" seed="11" stitchTiles="stitch" /><feColorMatrix type="matrix" values="0 0 0 0 0.58  0 0 0 0 0.6  0 0 0 0 0.63  2.0 0 0 0 -0.78" /></filter>
        <filter id="ign-fogFront" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.0052 0.028" numOctaves="4" seed="23" stitchTiles="stitch" /><feColorMatrix type="matrix" values="0 0 0 0 0.6  0 0 0 0 0.62  0 0 0 0 0.65  2.2 0 0 0 -0.9" /></filter>
        <filter id="ign-fogPuff" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.009 0.011" numOctaves="4" seed="5" /><feColorMatrix type="matrix" values="0 0 0 0 0.6  0 0 0 0 0.62  0 0 0 0 0.65  2.0 0 0 0 -0.75" /></filter>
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

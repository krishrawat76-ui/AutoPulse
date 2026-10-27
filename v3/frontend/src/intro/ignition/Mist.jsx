// The ignition intro's room, in the DOM over the transparent stage canvas (spec 5D): the vignette (the corners about
// 30 % darker, 5D §6) and the film grain. The smoke itself is in the 3-D scene (smoke.js), so the car sits in it.

/** The grain filter, defined once in the document. */
export function MistDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <filter id="ign-grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="9" /><feColorMatrix type="saturate" values="0" /></filter>
      </defs>
    </svg>
  );
}

export function MistFront() {
  return (
    <div className="ign-front" aria-hidden="true">
      <div className="ign-vig" />
      <div className="ign-grain"><svg width="100%" height="100%" aria-hidden="true"><rect width="100%" height="100%" filter="url(#ign-grain)" /></svg></div>
    </div>
  );
}

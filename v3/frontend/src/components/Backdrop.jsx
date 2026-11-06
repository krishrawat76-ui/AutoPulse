// Behind everything (spec 03 §3): a plain background in the page colour. The ambient colour blobs are gone (5I): health colour
// lives only on status elements and in the 3-D stage's floor pool (stage/carModel.js makeFloor). A trace of grain (from 5K) on every page. In the dark theme what is left
// is the night garage: an overhead strip light on a cable, its light cone and the pool on the floor.
// (5K: on the Cockpit, in the dark theme, a soft Obsidian / Velvet / Almond gradient fills the page; see v4.css.)
// The light follows the car: the stage writes --car-x / --car-y here and sets data-car / data-stage on
// <html> for each tab transition, so the CSS turns it off with the car and flickers it back on with it.
import { useEffect, useState } from 'react';
import { useStage } from '../stage/stage.jsx';

export default function Backdrop() {
  const stage = useStage();
  const [boot, setBoot] = useState(true);              // the strip light flickers on once, on page load
  useEffect(() => { const t = setTimeout(() => setBoot(false), 2200); return () => clearTimeout(t); }, []);
  return (
    <div className="backdrop" aria-hidden ref={(el) => { if (stage) stage.backdrop = el; }}>
      <div className="bd-grad" />
      <div className={`bd-garage ${boot ? 'boot' : ''}`}>
        <div className="bd-lamp">
          <div className="bd-pool" />
          <div className="bd-cone" />
          <div className="bd-cable" />
          <div className="bd-fixture"><div className="bd-tube" /></div>
        </div>
        <div className="bd-vignette" />
      </div>
      <div className="bd-grain" />
    </div>
  );
}

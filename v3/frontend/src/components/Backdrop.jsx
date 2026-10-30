// Behind everything (spec 03 §3; the blobs' places per tab are in v4.css, keyed on <html data-page>): three large soft colour blobs (radial gradients) tinted by the car's state, and in the dark
// theme the night garage: an overhead strip light on a cable, its light cone and the pool on the floor.
// The light follows the car: the stage writes --car-x / --car-y here and sets data-car / data-stage on
// <html> for each tab transition, so the CSS turns it off with the car and flickers it back on with it.
import { useEffect, useState } from 'react';
import { useLive } from '../live.jsx';
import { useTheme } from '../theme.js';
import { ladder } from '../copy/ladder.js';
import { useStage } from '../stage/stage.jsx';

const BLOBS = {
  dark: { knock: '#5A1E10', belt: '#4A3510', healthy: '#26351E', a: '#3A2A1C', b: '#1C2430' },
  light: { knock: '#F2C6AE', belt: '#F0D9A8', healthy: '#D9E6BE', a: '#EBDCC4', b: '#DCE3D2' },
};
const SPILL = { knock: 'rgba(255, 90, 54, .30)', belt: 'rgba(233, 179, 90, .22)', healthy: 'rgba(168, 208, 141, .10)' };
export default function Backdrop() {
  const { latest } = useLive();
  const theme = useTheme() === 'light' ? 'light' : 'dark';
  const stage = useStage();
  const [boot, setBoot] = useState(true);              // the strip light flickers on once, on page load
  useEffect(() => { const t = setTimeout(() => setBoot(false), 2200); return () => clearTimeout(t); }, []);
  const L = ladder(latest);
  const mood = !L || L.rung === 'none' || L.rung === 'advisory' ? 'healthy' : L.rung === 'warning' ? 'belt' : 'knock';
  const C = BLOBS[theme];
  const colours = [C[mood], C.a, C.b];
  return (
    <div className="backdrop" aria-hidden ref={(el) => { if (stage) stage.backdrop = el; }} style={{ '--spill': SPILL[mood] }}>
      {colours.map((c, i) => <i key={i} className={`bd-blob b${i}`} style={{ '--blob': c }} />)}
      <div className={`bd-garage ${boot ? 'boot' : ''}`}>
        <div className="bd-lamp">
          <div className="bd-pool" />
          <div className="bd-spill" />
          <div className="bd-cone" />
          <div className="bd-cable" />
          <div className="bd-fixture"><div className="bd-tube" /></div>
        </div>
        <div className="bd-vignette" />
      </div>
    </div>
  );
}

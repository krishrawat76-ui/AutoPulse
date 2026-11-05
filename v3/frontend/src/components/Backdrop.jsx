// Behind everything (spec 03 §3, revised by 5K): a plain page colour with a trace of grain, one floor-light pool under
// the car tinted by its health, and a faint perspective grid floor under it that fades out toward the horizon and the
// sides. In the dark theme the night garage hangs above it: an overhead strip light on a cable and its light cone.
// Everything follows the car: the stage writes --car-x / --car-y here and sets data-car / data-stage on <html> for each
// tab transition, so the CSS turns the light, the pool and the floor off with the car and brings them back with it.
import { useEffect, useState } from 'react';
import { useLive } from '../live.jsx';
import { useTheme } from '../theme.js';
import { ladder, zoneStatus } from '../copy/ladder.js';
import { useStage } from '../stage/stage.jsx';

/** The pool's tint at its centre, per theme and health (healthy, warning, critical). */
export const POOL = {
  dark: { healthy: 'rgba(222, 236, 206, .17)', warning: 'rgba(240, 196, 120, .20)', critical: 'rgba(255, 112, 72, .22)' },
  light: { healthy: 'rgba(126, 159, 47, .17)', warning: 'rgba(196, 136, 30, .17)', critical: 'rgba(196, 80, 30, .16)' },
};

/** Health for the light, in the status colours the banner and the car use (zoneStatus); advisory is not an alarm. */
export function poolMood(L) {
  const s = L ? zoneStatus(L.rung) : 'ok';
  return s === 'critical' ? 'critical' : s === 'warning' ? 'warning' : 'healthy';
}

export default function Backdrop() {
  const { latest } = useLive();
  const theme = useTheme() === 'light' ? 'light' : 'dark';
  const stage = useStage();
  const [boot, setBoot] = useState(true);              // the strip light flickers on once, on page load
  useEffect(() => { const t = setTimeout(() => setBoot(false), 2200); return () => clearTimeout(t); }, []);
  const mood = poolMood(ladder(latest));
  return (
    <div className={`backdrop ${boot ? 'boot' : ''}`} aria-hidden ref={(el) => { if (stage) stage.backdrop = el; }}
      data-mood={mood} style={{ '--pool': POOL[theme][mood] }}>
      <div className="bd-lamp">
        <div className="bd-floor"><div className="bd-grid" /></div>
        <div className="bd-pool" />
        <div className="bd-garage">
          <div className="bd-cone" />
          <div className="bd-cable" />
          <div className="bd-fixture"><div className="bd-tube" /></div>
        </div>
      </div>
      <div className="bd-vignette" />
      <div className="bd-grain" />
    </div>
  );
}

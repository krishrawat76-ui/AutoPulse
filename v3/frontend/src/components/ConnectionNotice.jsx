// "Vehicle disconnected, reconnecting…" (5K): shown over the page whenever the live data is cut off, whichever link broke
// (this browser and the dashboard API, or the API and the car; live.jsx connectionState). Both reconnect by themselves;
// this says so, says how old the numbers on screen are, and dims the live readings (html.is-offline) so frozen values are
// never mistaken for live ones. Pairing problems (no car yet, a wrong code) stay with the pairing screens.
import { useEffect } from 'react';
import { LoaderCircle } from 'lucide-react';
import { useLive } from '../live.jsx';

const ago = (s) => (s == null ? '' : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);

export default function ConnectionNotice({ onPair }) {
  const { down } = useLive('down');
  useEffect(() => {
    document.documentElement.classList.toggle('is-offline', !!down);
    return () => document.documentElement.classList.remove('is-offline');
  }, [down]);
  if (!down) return null;
  const why = down.where === 'api'
    ? `This screen lost the AutoPulse server${down.attempt > 1 ? ` (attempt ${down.attempt})` : ''}.`
    : `The car${down.host ? ` at ${down.host}:${down.port}` : ''} stopped streaming.`;
  return (
    <div className="conn-notice glass" role="status" aria-live="polite">
      <LoaderCircle size={18} className="spin" aria-hidden />
      <div className="conn-text">
        <b>Vehicle disconnected, reconnecting…</b>
        <span className="t-secondary">{why}{down.ago != null ? ` Readings are from ${ago(down.ago)} ago.` : ''}</span>
      </div>
      {down.where === 'vehicle' && <button type="button" className="btn ghost" onClick={onPair}>Vehicle link</button>}
    </div>
  );
}

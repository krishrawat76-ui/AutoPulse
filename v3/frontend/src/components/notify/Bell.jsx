// The notifications bell (spec 5C §1a): between Ask and Print. A count of the alarms still open (acknowledged ones
// drop out) and a dot in the worst one's colour. It is where the notification card grows from (§5).
import { Bell as BellIcon } from 'lucide-react';
import { useLive } from '../../live.jsx';
import { ladder } from '../../copy/ladder.js';
import { useAcked } from '../../lib/acks.js';
import { PRIORITY, prio } from '../hmi.jsx';
import { zoneStatus } from '../../copy/ladder.js';

export function openAlarms(latest, acked) {
  return (ladder(latest)?.alerts ?? []).filter((a) => a.rung && a.rung !== 'none' && !acked.has(a.raw));
}

export default function Bell({ onClick, innerRef }) {
  const { latest } = useLive();
  const acked = useAcked();
  const open = openAlarms(latest, acked);
  const worst = open[0];
  const color = worst ? PRIORITY[prio(zoneStatus(worst.rung))]?.color : undefined;
  const label = open.length ? `Notifications: ${open.length} open alarm${open.length === 1 ? '' : 's'}` : 'Notifications: none';
  return (
    <button ref={innerRef} className="ask-trigger bell" onClick={onClick} aria-label={label} title={label}>
      <BellIcon size={16} />
      {open.length > 0 && <span className="bell-badge num" style={{ '--c': color }}>{open.length}</span>}
    </button>
  );
}

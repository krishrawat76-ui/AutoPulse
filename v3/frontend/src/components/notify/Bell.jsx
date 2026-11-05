// The notifications bell (spec 5C §1a, 5H): between Ask and Print. A count of the alarms still open (acknowledged ones
// drop out) and a badge in the worst one's colour. Clicking it opens or closes the notification card (the list of all
// open alarms when several are open); the card grows out of it and folds back into it.
import { Bell as BellIcon } from 'lucide-react';
import { PRIORITY, prio } from '../hmi.jsx';
import { zoneStatus } from '../../copy/ladder.js';

export default function Bell({ open, expanded, controls, onClick, innerRef }) {
  const worst = open[0];
  const color = worst ? PRIORITY[prio(zoneStatus(worst.rung))]?.color : undefined;
  const label = open.length ? `Notifications: ${open.length} open alarm${open.length === 1 ? '' : 's'}` : 'Notifications: none';
  return (
    <button ref={innerRef} className="ask-trigger bell" onClick={onClick} aria-label={label} title={label}
      aria-expanded={expanded} aria-controls={controls}>
      <BellIcon size={16} />
      {open.length > 0 && <span className="bell-badge num" style={{ '--c': color }}>{open.length}</span>}
    </button>
  );
}

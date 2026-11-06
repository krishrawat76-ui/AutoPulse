// The alarms the bell and the card work from: the live ladder's alerts above "none", and (dev only) the ones
// window.__notify() injects. `all` is everything firing; `open` the ones not yet acknowledged, worst first.
import { useMemo, useSyncExternalStore } from 'react';
import { useLive } from '../../live.jsx';
import { RUNGS, ladder, zoneStatus } from '../../copy/ladder.js';
import { useAcked } from '../../lib/acks.js';
import { notifier } from '../../lib/notify.js';

const RANK = Object.fromEntries(RUNGS.map((r, i) => [r, i]));
const byWorst = (a, b) => RANK[b.rung] - RANK[a.rung];

// ---- dev alarms (window.__notify)
let dev = [];
const subs = new Set();
const setDev = (next) => { dev = next; subs.forEach((f) => f()); };
const useDev = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => dev, () => dev);

/** Inject an alarm: __notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'). The same title again
 *  with a higher severity escalates it; with the same one it does nothing (it is already there). */
export function injectAlarm(rung, title, sub = '') {
  if (!(rung in RANK) || rung === 'none') throw new Error(`severity must be one of ${RUNGS.slice(1).join(', ')}`);
  const a = { raw: title, rung, status: zoneStatus(rung), title, sub, detail: sub, dev: true };
  setDev([...dev.filter((x) => x.raw !== title), a]);
  return a.raw;
}
export const clearAlarms = (raw) => setDev(raw ? dev.filter((a) => a.raw !== raw) : []);
export const devAlarmsActive = () => dev.length > 0;

export function useAlarms() {
  const { latest } = useLive();
  const acked = useAcked();
  const injected = useDev();
  return useMemo(() => {
    const live = (ladder(latest)?.alerts ?? []).filter((a) => a.rung && a.rung !== 'none');
    const all = [...live.filter((a) => !injected.some((d) => d.raw === a.raw)), ...injected].sort(byWorst);
    return { all, open: all.filter((a) => !acked.has(a.raw)) };
  }, [latest, acked, injected]);
}

/** The card's state, live. */
export const useCard = () => useSyncExternalStore(notifier.subscribe, notifier.getState, notifier.getState);

/** True while the notification card is showing this alarm (as its main one, or as a row in the list). The Diagnosis
 *  card hides its own Acknowledge / Guidance pair for as long as this is true (spec 5C §6). */
export function useCardShows(raw) {
  const s = useCard();
  return !!raw && s.open && (s.alarms[0]?.raw === raw || (s.list && s.alarms.some((a) => a.raw === raw)));
}

// Acknowledged alarms (by the alert's raw title), shared by the notification card, the bell and the Signature lab's diagnosis, so
// acknowledging either one updates both. A tiny external store: no React context, no window events.
import { useSyncExternalStore } from 'react';

let acked = new Set();
const subs = new Set();

export function acknowledge(raw) {
  if (raw == null || acked.has(raw)) return;
  acked = new Set(acked).add(raw);
  subs.forEach((f) => f());
}

/** An alarm that has cleared and stayed away is forgotten, so if it comes back it is a new alarm to acknowledge. */
export function forget(raw) {
  if (!acked.has(raw)) return;
  acked = new Set(acked); acked.delete(raw);
  subs.forEach((f) => f());
}

/** Forget every acknowledgement (demo mode's Reset, so the next run's alarm flashes again). */
export function resetAcks() {
  if (!acked.size) return;
  acked = new Set();
  subs.forEach((f) => f());
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useAcked = () => useSyncExternalStore(subscribe, () => acked, () => acked);

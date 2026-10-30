// A small remembered flag (the "Why?" disclosure): open or closed, kept per viewer in localStorage so it survives the lab
// remounting on a tab switch and a page reload. Every storage access is in try/catch; without storage it just lives in memory.
import { useSyncExternalStore } from 'react';

const mem = new Map();
const subs = new Map();

const read = (key, dflt, store) => {
  if (mem.has(key)) return mem.get(key);
  let v = dflt;
  try {
    const raw = store?.getItem(key);
    if (raw === '1' || raw === '0') v = raw === '1';
  } catch { /* storage blocked: the default */ }
  mem.set(key, v);
  return v;
};

const ls = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** The flag's value, now. */
export const getFlag = (key, dflt = false, store = ls()) => read(key, dflt, store);

/** Set it (remembered). */
export function setFlag(key, value, store = ls()) {
  mem.set(key, !!value);
  try { store?.setItem(key, value ? '1' : '0'); } catch { /* quota or blocked: stays for this page only */ }
  subs.get(key)?.forEach((fn) => fn());
}

/** [value, set] for a component; re-renders every user of the key when it changes. */
export function useFlag(key, dflt = false) {
  const value = useSyncExternalStore(
    (fn) => { if (!subs.has(key)) subs.set(key, new Set()); subs.get(key).add(fn); return () => subs.get(key).delete(fn); },
    () => getFlag(key, dflt),
    () => dflt,
  );
  return [value, (v) => setFlag(key, typeof v === 'function' ? v(getFlag(key, dflt)) : v)];
}

/** Test hook: forget the in-memory values. */
export const _reset = () => mem.clear();

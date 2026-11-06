// Spec 5M step 4: the live feed's state as an external store (live.jsx reads it with useSyncExternalStore). Plain JS, no
// React and no globals, so it is unit-tested (tests/liveStore.test.js).
//
// `raw` is what the socket says; the snapshot adds what depends on time (live, stale, down). A snapshot is replaced, and
// its listeners told, only when one of its fields really changed: the 1 s clock (tick) re-derives the time-dependent
// fields and tells nobody unless one of them flipped, and `down` keeps its object while its contents are the same.
import { connectionState } from './connection.js';

export const LIVE_MS = 4000;          // a car is live while its last frame is younger than this
const KEYS = ['link', 'latest', 'history', 'api', 'ready', 'live', 'stale', 'down', 'events'];
const sameDown = (a, b) => a === b || (!!a && !!b && a.where === b.where && a.attempt === b.attempt && a.ago === b.ago
  && a.host === b.host && a.port === b.port);

export function createLiveStore({ replay = null, actions = {}, now = () => Date.now() } = {}) {
  const listeners = new Set();
  let raw = { link: { state: 'unpaired' }, latest: null, history: [], api: 'connecting', ready: false, lastAt: 0, attempt: 0,
    everOpen: false, events: [] };
  let snap = null;

  function derive() {
    const t = now();
    const { link, latest, api, everOpen, attempt, lastAt } = raw;
    const live = link.state === 'live' && t - lastAt < LIVE_MS;
    const stale = link.state === 'live' && !live;
    let down = connectionState({ api, everOpen, link, stale, latest, replay: !!replay, attempt, lastAt, now: t });
    if (snap && sameDown(snap.down, down)) down = snap.down;
    return { link, latest, history: raw.history, api, ready: raw.ready, live, stale, down, replay, events: raw.events,
      pair: actions.pair, unpair: actions.unpair, serviced: actions.serviced };
  }
  function publish(next) {
    if (snap && KEYS.every((k) => snap[k] === next[k])) return false;
    snap = next;
    listeners.forEach((l) => l());
    return true;
  }
  return {
    /** The current snapshot (the same object until something in it changes). */
    get: () => snap ?? (snap = derive()),
    /** The socket's state, as last set. */
    raw: () => raw,
    /** Merge what the socket said and publish if anything changed. */
    set(partial) { raw = { ...raw, ...partial }; return publish(derive()); },
    /** The clock: re-derive live / stale / down; true if that changed anything (and listeners were told). */
    tick: () => publish(derive()),
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
  };
}

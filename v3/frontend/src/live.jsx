// The live feed from the dashboard API: link state (paired vehicle), the newest diagnosed
// frame, and a rolling 15-minute history for the charts. One WebSocket shared by every screen.
//
// Spec 5M step 4: an external store read with useSyncExternalStore, not a context value. Before, one frame re-rendered
// every consumer, and a 1 s `now` ticker re-rendered all of them again half a second later. Now:
//   useLive()                  the whole snapshot (re-renders on every change: a page that shows live numbers)
//   useLive('link', 'stale')   only those fields (shallow-compared: re-renders when one of them changes)
//   useLiveSelect(fn, eq)      a derived value (re-renders when eq says it changed)
// The clock only re-derives live / stale / down, and tells nobody unless one of them actually changed.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { labStore } from './pages/lab/labStore.js';
import { backoff } from './lib/connection.js';
import { createLiveStore } from './lib/liveStore.js';

const MAX = 900;
const SILENT_MS = 10000;     // an open socket that has said nothing for this long while the car is live is treated as dropped
const RANK = { ok: 0, info: 1, warning: 2, critical: 3 };

// ---- the store (lib/liveStore.js) -----------------------------------------------------------------------------------

// Demo safety: record the raw frames (dev only, from the Signature lab), and play a saved recording
// back with /dashboard?replay=<name> (public/replays/<name>.json) instead of the live socket. A replay
// is always labelled as one, and pairing, unpairing and "serviced" do nothing while it plays.
const REPLAY = new URLSearchParams(location.search).get('replay');
const carKey = { current: null };
const store = createLiveStore({
  replay: REPLAY,
  actions: {
    pair: (host, port, code) => (REPLAY ? Promise.resolve(store.raw().link) : post('/pair', { host, port: Number(port) || 8200, code })),
    unpair: () => (REPLAY ? Promise.resolve(store.raw().link) : post('/unpair').then((l) => { carKey.current = null; set({ latest: null, history: [] }); return l; })),
    serviced: () => (REPLAY ? Promise.resolve({ ok: true }) : post('/serviced')),
  },
});
const set = store.set;
const subscribe = store.subscribe;
const getSnap = store.get;
const rec = { on: false, frames: [], history: [] };
export const recorder = {
  start(history) { rec.on = true; rec.frames = []; rec.history = history; },
  stop() { rec.on = false; return { version: 1, recorded: new Date().toISOString(), history: rec.history, frames: rec.frames }; },
  get on() { return rec.on; },
  get count() { return rec.frames.length; },
};

async function post(path, body) {
  const r = await fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

export function LiveProvider({ children }) {
  useEffect(() => {
    const eventsMap = { current: new Map() };               // alert title -> first time it fired, worst severity
    let ws, timer, closed = false;
    const handle = (m) => {
        if (m.type === 'hello') {
          carKey.current = m.latest ? `${m.latest.vehicle.car_type}/${m.latest.vehicle.unit}` : null;
          set({ link: m.link, history: m.history || [], latest: m.latest, ready: true, ...(m.latest ? { lastAt: Date.now() } : {}) });
          if (m.latest) labStore.push(m.latest);
        } else if (m.type === 'link') {
          set({ link: m.link });
        } else if (m.type === 'frame') {
          const key = `${m.vehicle.car_type}/${m.vehicle.unit}`;
          const changed = carKey.current !== null && carKey.current !== key;   // a different car: start the charts over
          carKey.current = key;
          if (changed) eventsMap.current = new Map();
          let evChanged = changed;
          for (const a of m.alerts || []) {
            const e = eventsMap.current.get(a.title);
            if (!e) { eventsMap.current.set(a.title, { ...a, t: m.row.clock }); evChanged = true; }
            else if (RANK[a.severity] > RANK[e.severity]) { eventsMap.current.set(a.title, { ...e, severity: a.severity, message: a.message, actions: a.actions }); evChanged = true; }
          }
          labStore.push(m);                                     // the Signature lab keeps its own rolling buffer
          if (rec.on) rec.frames.push(m);
          const h = store.raw().history;
          set({
            link: m.link, latest: m, lastAt: Date.now(),
            history: changed ? [m.row] : [...(h.length >= MAX ? h.slice(h.length - MAX + 1) : h), m.row],
            ...(evChanged ? { events: [...eventsMap.current.values()] } : {}),
          });
        }
    };
    let tries = 0, heard = Date.now(), linkLive = false;
    const retry = () => {                                       // schedule the next attempt, backing off
      set({ api: 'closed' });
      if (closed) return;
      set({ attempt: tries + 1 });
      clearTimeout(timer);
      timer = setTimeout(open, backoff(tries++));
    };
    const open = () => {
      clearTimeout(timer);
      const sock = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws/live`);
      sock.onopen = () => { tries = 0; heard = Date.now(); set({ attempt: 0, api: 'open', everOpen: true }); };
      sock.onmessage = (e) => {
        heard = Date.now();
        let m;
        try { m = JSON.parse(e.data); } catch { return; }                // a garbled message is skipped, never fatal
        if (m.link) linkLive = m.link.state === 'live';
        handle(m);
      };
      sock.onerror = () => sock.close();
      sock.onclose = () => { if (sock === ws) retry(); };                // a socket already replaced says nothing
    };
    // a socket can die without a close event (sleep, a dropped Wi-Fi), and closing a dead one can hang: if the car should
    // be streaming but nothing has arrived for SILENT_MS, drop it and reconnect; and try again at once when back online
    const drop = () => { const dead = ws; ws = null; if (dead) { dead.onclose = null; dead.onmessage = null; dead.onerror = null; dead.close(); } };
    const watchdog = REPLAY ? null : setInterval(() => {
      if (ws?.readyState === WebSocket.OPEN && linkLive && Date.now() - heard > SILENT_MS) { drop(); retry(); }
    }, 2000);
    const online = () => {
      if (REPLAY || closed || ws?.readyState === WebSocket.OPEN || ws?.readyState === WebSocket.CONNECTING) return;
      drop(); tries = 0; open();
    };
    window.addEventListener('online', online);
    // a recording plays once a second, in a loop; clocks keep counting up across loops so the
    // charts and the lab's timeline stay in order
    const replay = async () => {
      const r = await fetch(`/replays/${encodeURIComponent(REPLAY)}.json`);
      if (!r.ok) { set({ api: 'closed', ready: true, link: { state: 'error', error: `Replay "${REPLAY}" not found in public/replays/` } }); return; }
      const data = await r.json();
      const first = data.frames[0], last = data.frames[data.frames.length - 1];
      const span = last.row.clock - first.row.clock + 1;
      const link = { state: 'live', replay: REPLAY, host: 'replay', port: 0, vehicle: first.vehicle, error: null, since: Date.now() / 1000, frames: 0, latency_ms: null };
      set({ api: 'open' });
      handle({ type: 'hello', link, history: data.history ?? [], latest: null });
      let i = 0;
      const step = () => {
        const loop = Math.floor(i / data.frames.length), f = data.frames[i % data.frames.length];
        const shift = loop * span;
        handle({ ...f, seq: f.seq + shift, row: { ...f.row, clock: f.row.clock + shift }, link: { ...link, frames: i + 1 } });
        i++;
      };
      step();
      timer = setInterval(step, 1000);
    };
    if (REPLAY) replay(); else open();
    // the clock: live / stale / down depend on time; re-derive each second, publish only if one of them changed
    const tick = setInterval(() => store.tick(), 1000);
    return () => {
      closed = true; clearTimeout(timer); clearInterval(timer); clearInterval(tick); clearInterval(watchdog);
      window.removeEventListener('online', online); ws?.close();
    };
  }, []);
  return children;
}

const pick = (keys) => (s) => keys.map((k) => s[k]);
/**
 * The live state. No arguments: the whole snapshot. With field names: an object of just those fields, which changes only
 * when one of them does (so a component reading `link` doesn't re-render on every frame).
 */
export function useLive(...keys) {
  const cache = useRef(null);
  const get = () => {
    const s = getSnap();
    if (!keys.length) return s;
    const vals = pick(keys)(s);
    const c = cache.current;
    if (c && c.vals.length === vals.length && c.vals.every((v, i) => v === vals[i])) return c.obj;
    const obj = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
    obj.pair = s.pair; obj.unpair = s.unpair; obj.serviced = s.serviced;
    cache.current = { vals, obj };
    return obj;
  };
  return useSyncExternalStore(subscribe, get, get);
}

/**
 * A value derived from the live state; the component re-renders only when `eq(prev, next)` is false. `dep`: anything
 * else `fn` reads (a prop or state); when it changes the value is derived again.
 */
export function useLiveSelect(fn, eq = Object.is, dep = undefined) {
  const cache = useRef({ has: false, v: undefined, snap: null, dep: undefined });
  const get = () => {
    const s = getSnap();
    const c = cache.current;
    if (c.has && c.snap === s && Object.is(c.dep, dep)) return c.v;   // React asks more than once per render: once per change
    const v = fn(s);
    if (c.has && eq(c.v, v)) { c.snap = s; c.dep = dep; return c.v; }
    cache.current = { has: true, v, snap: s, dep };
    return v;
  };
  return useSyncExternalStore(subscribe, get, get);
}

/** Test and debug hooks: the store without React. */
export const liveStore = { get: getSnap, subscribe, set };


/** Column of the rolling history, e.g. series(history, 'coolant_c'). */
export const series = (history, key) => history.map((r) => r[key]);

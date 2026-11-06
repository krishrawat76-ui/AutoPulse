// The notification card's brain (spec 5C §5, with 5H's peek rules). No React and no DOM, so the node tests drive it with
// a fake clock. components/notify/ renders it.
//
// A card "announces" when an alarm is new or gets worse (a higher rung); the same alarm repeating does not. It then
// peeks for a time that depends on how important the alarm is, and folds back into the bell. Hovering or focusing the
// card pauses the timer, which resumes from where it stopped. Opening it from the bell, or clicking it, pins it: it
// stays until closed (the bell, Esc, a click away, or Acknowledge). A critical alarm still unacknowledged 60 s after it
// was announced peeks once more, then stops.
import { RUNGS } from '../copy/ladder.js';
import { forget } from './acks.js';

const RANK = Object.fromEntries(RUNGS.map((r, i) => [r, i]));

/** How long each rung's card peeks, in ms. One table, so it is easy to tune. Never more than PEEK_CAP. */
export const PEEK = { advisory: 2500, warning: 3500, moderate: 4500, critical: 5000 };
export const PEEK_CAP = 5000;
/** A longer alarm text adds time: PER_CHAR ms for each character beyond FREE, at most MAX (then still capped). */
export const PEEK_TEXT = { free: 30, perChar: 25, max: 500 };
/** A critical alarm still open this long after it was announced peeks once more. */
export const REPEAT_AFTER = 60000;
/** An alarm that has been absent this long is forgotten: if it comes back it is new again (and un-acknowledged). */
export const FORGET_AFTER = 5000;

export function peekMs(rung, text = '') {
  const base = PEEK[rung] ?? PEEK.advisory;
  const extra = Math.min(PEEK_TEXT.max, Math.max(0, text.length - PEEK_TEXT.free) * PEEK_TEXT.perChar);
  return Math.min(PEEK_CAP, base + extra);
}

const realClock = {
  now: () => Date.now(),
  later: (fn, ms) => { const id = setTimeout(fn, ms); return () => clearTimeout(id); },
};

const IDLE = { open: false, expanded: false, list: false, pinned: false, empty: false, via: null, reason: null, tick: 0, alarms: [] };

/**
 * state: { open, expanded, list, pinned, empty, via ('peek' | 'repeat' | 'bell'), reason (why it last closed), tick (counts
 * announcements, so the view can replay its entrance), alarms (open ones, worst first) }.
 */
export function createNotifier({ now, later, onForget } = {}) {
  const clock = { ...realClock, ...(now && { now }), ...(later && { later }) };
  let state = IDLE;
  const subs = new Set();
  const seen = new Map();            // raw -> { rank, last, repeated, cancel }
  const holds = new Set();           // 'hover', 'focus', 'seek': any one pauses the peek timer
  const peek = { remaining: 0, since: 0, cancel: null, live: false };

  const set = (patch) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
  const stopTimer = () => { peek.cancel?.(); peek.cancel = null; };
  const arm = () => {
    stopTimer();
    peek.since = clock.now();
    peek.cancel = clock.later(() => { peek.cancel = null; peek.live = false; close('timeout'); }, Math.max(0, peek.remaining));
  };
  const startPeek = (ms) => {
    peek.remaining = ms; peek.live = true;
    if (holds.size === 0) arm(); else stopTimer();
  };

  function close(reason = 'close') {
    stopTimer(); peek.live = false;
    holds.delete('hover'); holds.delete('focus');       // the pointer and focus left with the card
    if (!state.open) return;
    set({ ...IDLE, tick: state.tick, alarms: state.alarms, reason });
  }

  function announce(worst, via = 'peek') {
    const wasOpen = state.open;
    const critical = worst.rung === 'critical';
    set({
      open: true, empty: false, via: wasOpen ? state.via : via, reason: null, tick: state.tick + 1,
      expanded: critical || (wasOpen && state.expanded), list: wasOpen && state.list,
    });
    if (state.pinned) { stopTimer(); peek.live = false; } else startPeek(peekMs(worst.rung, `${worst.title ?? ''}${worst.sub ?? ''}`));
  }

  function armRepeat(raw) {
    const s = seen.get(raw); if (!s) return;
    s.cancel?.();
    if (RUNGS[s.rank] !== 'critical') { s.cancel = null; return; }
    s.cancel = clock.later(() => {
      s.cancel = null;
      if (s.repeated) return;
      s.repeated = true;
      const a = state.alarms.find((x) => x.raw === raw);
      if (!a || a.rung !== 'critical' || state.open) return;     // gone, acknowledged, or already on screen
      announce(a, 'repeat');
    }, REPEAT_AFTER);
  }

  return {
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
    getState: () => state,

    /** Feed the open (unacknowledged) alarms, worst first, and the raw names of every alarm still firing. */
    update(open, firing = open.map((a) => a.raw)) {
      const t = clock.now();
      const firingSet = new Set(firing);
      const worstRank = open.length ? RANK[open[0].rung] : -1;
      let loud = false;
      for (const raw of firingSet) {
        const a = open.find((x) => x.raw === raw);
        const rank = a ? RANK[a.rung] : (seen.get(raw)?.rank ?? 0);
        const s = seen.get(raw);
        if (!s) {
          seen.set(raw, { rank, first: t, last: t, repeated: false, cancel: null });
          if (a) { armRepeat(raw); if (rank >= worstRank) loud = true; }
        } else {
          s.last = t;
          if (a && rank > s.rank) { s.rank = rank; s.repeated = false; armRepeat(raw); if (rank >= worstRank) loud = true; }
          else if (a) s.rank = Math.max(s.rank, rank);
        }
      }
      for (const [raw, s] of seen) {
        if (!firingSet.has(raw) && t - s.last > FORGET_AFTER) { s.cancel?.(); seen.delete(raw); onForget?.(raw); }
      }
      const same = open.length === state.alarms.length && open.every((a, i) => a.raw === state.alarms[i].raw && a.rung === state.alarms[i].rung);
      if (!same || (state.empty && open.length)) set({ alarms: open, empty: state.empty && open.length === 0 });
      if (state.open && !state.empty && open.length === 0) { close('cleared'); return; }
      if (loud && open.length) announce(open[0]);
    },

    /** The bell: closes the card if it is showing; otherwise opens it, pinned, with the list when several are open. */
    toggleBell() {
      if (state.open) { close('bell'); return 'closed'; }
      stopTimer(); peek.live = false;
      set({ open: true, pinned: true, expanded: true, list: state.alarms.length > 1, empty: state.alarms.length === 0, via: 'bell', reason: null, tick: state.tick + 1 });
      return 'opened';
    },
    close,
    /** Click on the card: it stays until closed. */
    pin() { if (!state.open || state.pinned) return; stopTimer(); peek.live = false; set({ pinned: true }); },
    setExpanded(expanded) { if (state.open && state.expanded !== expanded) set({ expanded }); },
    toggleList() { if (state.open) set({ list: !state.list, expanded: state.list ? state.expanded : true }); },

    /** Pause the peek timer while the pointer or focus is on the card, or while a test seeks the animation. */
    hold(key) {
      if (holds.has(key)) return;
      holds.add(key);
      if (peek.cancel) { peek.remaining -= clock.now() - peek.since; stopTimer(); }
    },
    release(key) {
      if (!holds.delete(key)) return;
      if (holds.size === 0 && peek.live && state.open && !state.pinned) arm();
    },
    /** When this alarm was first seen (ms on the clock), for the card's "now" / "2 min". */
    since(raw) { return seen.get(raw)?.first ?? null; },
    now: () => clock.now(),
    /** Test and debug: how much of the current peek is left, in ms (null if none is running). */
    remaining() { return !peek.live ? null : peek.cancel ? peek.remaining - (clock.now() - peek.since) : peek.remaining; },
    reset() { stopTimer(); peek.live = false; holds.clear(); for (const s of seen.values()) s.cancel?.(); seen.clear(); state = { ...IDLE, tick: state.tick }; subs.forEach((f) => f()); },
  };
}

export const notifier = createNotifier({ onForget: forget });

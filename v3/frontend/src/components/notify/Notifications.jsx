// The bell and the notification card that grows out of it (spec 5C §5, with 5H's peek rules and look; the rules live in
// lib/notify.js, the motion in ./motion.js). It replaces the full-width alarm banner: the card is an overlay at the top
// centre of the page, under the bar, so nothing in the layout moves.
//
//   look   frosted glass (the page shows through), compact like iOS: icon, bold title, one line of action, "now"; the
//          buttons (Acknowledge, Guidance) only when it is expanded (hover, focus, click, or the bell)
//   enter  450 ms  the glass container morphs out of the bell button (its exact box and shape: a small circle) into the card's
//                  wide rounded rectangle while it slides down and across; fast at first, then easing gradually; text last
//   exit   450 ms  the enter in reverse: it shrinks to .9 and lifts, then morphs back into the button, slow then quickening;
//                  the badge pulses once on landing
//   sizes  expanded grows only downward in 180 ms; the surface scales, text is never stretched
//   focus  the card never takes focus when it appears: only a click on the bell, or Tab, moves focus into it; Esc (or any
//          close) puts focus back on the bell
// Reduced motion: a 120 ms fade. ?nonotif: no animation. Dev: window.__notify(severity, title, action), __notifySeek(ms).
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AlarmShape, PRIORITY, prio } from '../hmi.jsx';
import { Hint } from '../Term.jsx';
import { acknowledge } from '../../lib/acks.js';
import { GButton } from '../glass/Glass.jsx';
import { notifier } from '../../lib/notify.js';
import { KILL } from '../../lib/killSwitch.js';
import { DEBUG_ON } from '../../lib/debugFlags.js';
import Bell from './Bell.jsx';
import { clearAlarms, injectAlarm, useAlarms, useCard } from './alarms.js';
import { bodyIn, enterFrames, exitFrames, sizeFrames, SIZE_MS } from './motion.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const typing = (el) => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
const colorOf = (a) => PRIORITY[prio(a.status)]?.color;
const HOVER_EXPAND = 120;   // ms of hover before a compact card opens up

/** The glossary hover on a button, except while the list is open: its card would sit over the rows below the button. */
const Tip = ({ on, id, children }) => (on ? <Hint id={id}>{children}</Hint> : children);

const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

export default function Notifications({ held = false, onGuidance }) {
  const { all, open } = useAlarms();
  const s = useCard();
  const bell = useRef(null);
  const cardId = `nt-${useId().replace(/[^a-z0-9]/gi, '')}`;

  // the controller decides when to announce; it hears of the alarms once the intro has handed over
  useEffect(() => { if (!held) notifier.update(open, all.map((a) => a.raw)); }, [open, all, held]);

  useEffect(() => {
    if (!DEBUG_ON) return undefined;
    const fn = (severity, title, action) => injectAlarm(severity, title, action);
    window.__notify = Object.assign(fn, {
      clear: clearAlarms, close: () => notifier.close('dev'), state: notifier.getState, remaining: notifier.remaining,
      reset: () => { clearAlarms(); notifier.reset(); },
    });
    return () => { delete window.__notify; delete window.__notifySeek; };
  }, []);

  return (
    <>
      <Bell open={open} expanded={s.open} controls={s.open ? cardId : undefined} innerRef={bell} onClick={() => notifier.toggleBell()} />
      <NotifyCard id={cardId} bell={bell} onGuidance={onGuidance} />
    </>
  );
}

function NotifyCard({ id, bell, onGuidance }) {
  const s = useCard();
  const [mounted, setMounted] = useState(false);
  const snap = useRef(s);                       // what it shows: the live state while open, frozen while it folds away
  if (s.open) snap.current = s;
  const v = snap.current;
  const present = mounted || s.open;

  const card = useRef(null), bg = useRef(null), body = useRef(null), head = useRef(null);
  const anims = useRef([]);
  const entered = useRef(0);
  const last = useRef(null);
  const hoverTimer = useRef(0);
  const [, setMinute] = useState(0);
  useEffect(() => {                              // "now" becomes "1 min" while a pinned card stays up
    if (!s.open) return undefined;
    const id = setInterval(() => setMinute((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, [s.open]);

  const stop = () => { anims.current.forEach((a) => a.cancel()); anims.current = []; };
  const run = (el, frames, opts) => { if (!el) return null; const a = el.animate(frames, opts); anims.current.push(a); return a; };

  // where the container morphs from and to: the bell button's own box, and the card's resting box (animations are cancelled
  // before this is read, so the card is at rest)
  const geometry = () => {
    const r = card.current.getBoundingClientRect(), bb = bell.current.getBoundingClientRect();
    return { a: centre(bell.current), b: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, w: r.width, h: r.height, bw: bb.width, bh: bb.height };
  };
  const pulse = () => {
    if (KILL.notif || reduced() || !bell.current) return;
    (bell.current.querySelector('.bell-badge') ?? bell.current).animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' });
  };

  // ---- enter: once per announcement (a re-announcement replays it)
  useLayoutEffect(() => { if (s.open) setMounted(true); }, [s.open]);
  useLayoutEffect(() => {
    if (!s.open || !card.current || entered.current === s.tick) return;
    entered.current = s.tick;
    stop();
    if (KILL.notif) return;
    if (reduced()) {
      for (const el of [bg.current, body.current]) run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
      return;
    }
    const { card: cf, bg: bf, clip, duration } = enterFrames(geometry());
    run(card.current, cf, { duration, easing: 'linear' });
    run(bg.current, bf, { duration, easing: 'linear' });
    run(body.current, clip, { duration, easing: 'linear' });                  // the text is revealed by the growing container
    const b = bodyIn();
    run(body.current, b.frames, b.options);
  }, [s.open, s.tick, mounted]);

  // focus moves in only when the bell was clicked
  useEffect(() => {
    if (s.open && s.via === 'bell' && card.current) card.current.focus({ preventScroll: true });
  }, [s.open, s.via, s.tick]);

  // ---- exit: back along the curve into the bell, then the badge pulses
  useLayoutEffect(() => {
    if (s.open || !mounted || !card.current) return;
    if (card.current.contains(document.activeElement)) bell.current?.focus({ preventScroll: true });
    stop();
    const done = () => { setMounted(false); last.current = null; pulse(); };
    if (KILL.notif) { done(); return; }
    if (reduced()) {
      run(body.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
      run(bg.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }).onfinish = done;
      return;
    }
    const { card: cf, bg: bf, body: yf, duration } = exitFrames(geometry());
    const a = run(card.current, cf, { duration, easing: 'linear', fill: 'forwards' });
    run(bg.current, bf, { duration, easing: 'linear', fill: 'forwards' });
    run(body.current, yf, { duration, easing: 'linear', fill: 'forwards' });
    a.onfinish = done;
  }, [s.open, mounted]);

  // ---- compact <-> expanded, and the list opening: the surface scales from its old box to the new one
  useLayoutEffect(() => {
    const el = card.current;
    if (!el || !s.open) { last.current = null; return; }
    const now = { w: el.offsetWidth, h: el.offsetHeight, left: el.offsetLeft, headX: el.offsetLeft + (head.current?.offsetLeft ?? 0),
      tick: s.tick, more: v.expanded, list: v.list };
    const prev = last.current;
    last.current = now;
    if (!prev || prev.tick !== now.tick || (prev.w === now.w && prev.h === now.h) || KILL.notif) return;
    if (reduced()) return;
    if (anims.current.some((a) => a.playState === 'running')) return;      // the container is still morphing to or from the bell
    run(bg.current, sizeFrames(prev, now), { duration: SIZE_MS, easing: 'linear' });
    if (head.current && prev.headX !== now.headX) {
      run(head.current, [{ transform: `translateX(${prev.headX - now.headX}px)` }, { transform: 'none' }], { duration: SIZE_MS, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    }
    el.querySelectorAll('[data-in]').forEach((n) => {
      if ((n.dataset.in === 'more' && prev.more) || (n.dataset.in === 'list' && prev.list)) return;
      n.animate([{ opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: SIZE_MS, delay: 40, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards' });
    });
  });

  // ---- dev: pause and seek the enter / exit animation
  useEffect(() => {
    if (!DEBUG_ON) return undefined;
    window.__notifySeek = (t) => {
      if (t == null) { notifier.release('seek'); anims.current.forEach((a) => a.play()); return; }
      notifier.hold('seek');
      anims.current.forEach((a) => { a.pause(); a.currentTime = t; });
    };
    return () => { delete window.__notifySeek; };
  }, []);

  // ---- Esc folds it; a click away folds a pinned one
  useEffect(() => {
    if (!s.open) return undefined;
    const key = (e) => { if (e.key === 'Escape' && !typing(document.activeElement)) notifier.close('esc'); };
    const down = (e) => {
      // a glossary hint belongs to the card's buttons (it is portalled to the body): a click on it is not a click away
      if (notifier.getState().pinned && !card.current?.contains(e.target) && !bell.current?.contains(e.target) && !e.target.closest?.('.term-card')) notifier.close('away');
    };
    addEventListener('keydown', key);
    addEventListener('pointerdown', down, true);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', down, true); };
  }, [s.open, bell]);
  useEffect(() => () => { clearTimeout(hoverTimer.current); notifier.release('hover'); notifier.release('focus'); }, []);

  const toggle = useCallback(() => {
    const st = notifier.getState();
    if (!st.expanded) { notifier.pin(); notifier.setExpanded(true); }
    else if (!st.pinned) notifier.pin();
    else notifier.setExpanded(false);
  }, []);

  if (!present) return null;
  const [main, ...others] = v.alarms;
  const critical = main?.rung === 'critical';
  const c = main ? colorOf(main) : 'var(--text-dim)';
  const ago = (raw) => {
    const t0 = notifier.since(raw);
    const m = t0 == null ? 0 : Math.floor((notifier.now() - t0) / 60000);
    return m < 1 ? 'now' : `${m} min`;
  };
  const onHeadKey = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  return (
    <div className="nt-anchor">
      <div ref={card} id={id} className={`nt-card${v.expanded ? ' is-x' : ''}`} style={{ '--c': c }} tabIndex={-1}
        role={critical ? 'alert' : 'status'} aria-label={main ? `${main.title}. ${main.sub}` : 'No open alarms'}
        data-rung={main?.rung ?? 'none'}
        onPointerEnter={() => { notifier.hold('hover'); clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => notifier.setExpanded(true), HOVER_EXPAND); }}
        onPointerLeave={() => { clearTimeout(hoverTimer.current); notifier.release('hover'); }}
        onFocus={() => { notifier.hold('focus'); notifier.setExpanded(true); }}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) notifier.release('focus'); }}>
        <i ref={bg} className="nt-bg" aria-hidden />
        <div ref={body} className="nt-body">
          {main ? (
            <>
              <div className="nt-top" onClick={toggle}>
                <div ref={head} className="nt-head" role="button" tabIndex={0} aria-expanded={v.expanded} onKeyDown={onHeadKey}>
                  <span className="nt-ico"><AlarmShape priority={prio(main.status)} size={20} flash /></span>
                  <span className="nt-text">
                    <b className="nt-title">{main.title}</b>
                    <span className="nt-act">{main.sub}</span>
                  </span>
                </div>
                <span className="nt-side">
                  <span className="nt-time">{ago(main.raw)}</span>
                  {others.length > 0 && (
                    <button type="button" className="nt-chip num" aria-expanded={v.list} aria-label={`${others.length} other open alarm${others.length === 1 ? '' : 's'}`}
                      onClick={(e) => { e.stopPropagation(); notifier.pin(); notifier.toggleList(); }}>+{others.length}</button>
                  )}
                </span>
              </div>
              {v.expanded && (
                <div className="nt-more" data-in="more">
                  <div className="nt-btns">
                    <Tip on={!v.list} id="acknowledge"><GButton variant="filled" refract className="nt-ack" onClick={() => { acknowledge(main.raw); notifier.close('ack'); }}>Acknowledge</GButton></Tip>
                    <Tip on={!v.list} id="guidance"><GButton variant="glass" onClick={onGuidance}>Guidance</GButton></Tip>
                  </div>
                </div>
              )}
              {v.list && others.length > 0 && (
                <ul className="nt-list" data-in="list" aria-label="Other open alarms">
                  {others.map((a) => (
                    <li key={a.raw} className="nt-row" style={{ '--c': colorOf(a) }}>
                      <AlarmShape priority={prio(a.status)} size={15} />
                      <span className="nt-rowtitle">{a.title}</span>
                      <GButton variant="glass" onClick={() => acknowledge(a.raw)}>Acknowledge</GButton>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="nt-top"><div ref={head} className="nt-head"><span className="nt-text"><b className="nt-title nt-none">No open alarms</b></span></div></div>
          )}
        </div>
      </div>
    </div>
  );
}

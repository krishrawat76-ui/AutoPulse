// Ask AutoPulse (spec 5I §4): an icon in the status bar (or Ctrl/⌘ K) opens a chat drawer on the right. Questions go
// to the local agent (/api/agent): its answer streams in sentence by sentence, chips show what it is checking, it can
// open a view or point at a part (with a receipt), and to acknowledge an alarm it offers a button: only the person's
// click acknowledges. With no local model, an error or a timeout, the same question is answered offline by intents.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, ArrowUpRight, Check, CircleAlert, Loader2, MessageCircleQuestion, Mic, RotateCcw, X } from 'lucide-react';
import { liveStore, useLiveSelect } from '../live.jsx';
import { acknowledge, useAcked } from '../lib/acks.js';
import { ladder } from '../copy/ladder.js';
import { AgentUnavailable, agentStatus, askAgent } from './agentClient.js';
import { offlineAnswer, starters } from './offline.js';
import { goTo } from './nav.js';
import { viewNav, zoneNav } from './views.js';
import { where } from './where.js';
import './agent.css';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const PAGE_NAME = { overview: 'Cockpit', check: 'Health check', drive: 'Live drive', signatures: 'Signature lab', insights: 'Insights', evidence: 'Evidence' };
const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
let nextId = 1;

/** The receipt and the navigation for one agent action, or null. */
function perform(action) {
  if (action.type === 'open_view') {
    const v = viewNav(action.tab, action.view);
    if (!v) return null;
    goTo(v.nav);
    return { kind: 'opened', label: `Opened: ${v.label}`, nav: v.nav };
  }
  if (action.type === 'highlight') {
    const z = zoneNav(action.zone);
    if (!z) return null;
    goTo(z.nav);
    return { kind: 'pointed', label: `Pointed at: ${z.label}`, nav: z.nav };
  }
  return null;
}

function Chip({ chip }) {
  return (
    <span className={`agent-chip is-${chip.status}`}>
      {chip.status === 'running' ? <Loader2 size={12} className="spin" aria-hidden />
        : chip.status === 'error' ? <CircleAlert size={12} aria-hidden /> : <Check size={12} aria-hidden />}
      {chip.label}{chip.status === 'running' ? '…' : ''}
    </span>
  );
}

function Answer({ turn, onConfirm, onDecline }) {
  const waiting = turn.status === 'streaming' && !turn.text;
  return (
    <div className="agent-a">
      {turn.chips.length > 0 && <div className="agent-chips">{turn.chips.map((c) => <Chip key={c.id} chip={c} />)}</div>}
      {waiting && !turn.chips.some((c) => c.status === 'running') && <span className="agent-typing" aria-hidden><i /><i /><i /></span>}
      {turn.text && <p className="agent-text">{turn.text}{turn.status === 'streaming' && <span className="agent-caret" aria-hidden />}</p>}
      {turn.confirm && (
        turn.confirm.state === 'asking' ? (
          <div className="agent-confirm" role="group" aria-label="Confirm acknowledge">
            <span>Acknowledge <b>{turn.confirm.label}</b>?</span>
            <div className="agent-confirm-btns">
              <button type="button" className="agent-btn primary" onClick={onConfirm}>Acknowledge</button>
              <button type="button" className="agent-btn" onClick={onDecline}>Not now</button>
            </div>
          </div>
        ) : (
          <div className="agent-receipt"><Check size={12} aria-hidden />{turn.confirm.state === 'done' ? `Acknowledged: ${turn.confirm.label}` : 'Left as it is'}</div>
        )
      )}
      {turn.receipts.map((r, i) => (
        <button key={i} type="button" className="agent-receipt link" onClick={() => goTo(r.nav)} title="Go there again">
          <ArrowUpRight size={12} aria-hidden />{r.label}
        </button>
      ))}
      {(turn.offline || turn.note) && (
        <div className="agent-note">{turn.offline ? 'Offline answers' : ''}{turn.offline && turn.note ? ' · ' : ''}{turn.note}</div>
      )}
    </div>
  );
}

export default function Ask({ page, held = false }) {
  const acked = useAcked();
  const [open, setOpen] = useState(false);
  // 5M step 4: the drawer follows the live data only while it is open; questions read the store when asked
  const latest = useLiveSelect((s) => (open ? s.latest : null), Object.is, open);
  const [q, setQ] = useState('');
  const [turns, setTurns] = useState([]);
  const [mode, setMode] = useState(null);                   // 'model' | 'offline' | null (not known yet)
  const [said, setSaid] = useState('');                     // the last finished answer, for screen readers
  const [listening, setListening] = useState(false);
  const trigger = useRef(null);
  const drawer = useRef(null);
  const input = useRef(null);
  const logRef = useRef(null);
  const ctl = useRef(null);
  const rec = useRef(null);

  const close = useCallback(() => { setOpen(false); setTimeout(() => trigger.current?.focus(), 0); }, []);

  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!held) setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [held]);
  useEffect(() => { if (held) setOpen(false); }, [held]);
  useEffect(() => {
    if (!open) return;
    setTimeout(() => input.current?.focus(), 0);
    statusNow().then((s) => setMode((m) => m ?? (s?.available ? 'model' : 'offline')));
  }, [open]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [turns]);
  useEffect(() => () => { ctl.current?.abort(); rec.current?.abort?.(); }, []);

  // the model's status, at most 10 s old (the backend caches its own check for 10 s): with no model the question goes
  // straight to the offline answers, without a request that can only answer 503
  const status = useRef({ at: 0, value: null });
  const statusNow = async () => {
    if (Date.now() - status.current.at < 10000) return status.current.value;
    const value = await agentStatus();
    status.current = { at: Date.now(), value };
    return value;
  };

  const patch = (id, fn) => setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)));

  const ask = async (question) => {
    const text = question.trim();
    if (!text) return;
    ctl.current?.abort();                                   // one question at a time: the new one wins
    const c = new AbortController();
    ctl.current = c;
    const id = nextId++;
    const history = turns.filter((t) => t.role === 'user' || t.text).map((t) => ({ role: t.role, content: t.text }));
    setTurns((ts) => [...ts, { id: id - 0.5, role: 'user', text }, { id, role: 'assistant', text: '', chips: [], receipts: [], status: 'streaming' }]);
    setQ('');
    const L = liveStore.get();
    const context = { ...where(page), acked: [...acked], car_id: L.latest ? `${L.latest.vehicle.car_type}/${L.latest.vehicle.unit}` : null,
      theme: document.documentElement.dataset.theme || null };
    try {
      const st = await statusNow();
      if (st && st.available === false) throw new AgentUnavailable('model_unavailable');
      await askAgent({
        messages: [...history, { role: 'user', content: text }], context, signal: c.signal,
        onEvent: (ev) => {
          if (ev.event === 'tool') {
            patch(id, (t) => ({ chips: t.chips.some((x) => x.id === ev.id) ? t.chips.map((x) => (x.id === ev.id ? { ...x, ...ev } : x)) : [...t.chips, ev] }));
          } else if (ev.event === 'action') {
            if (ev.type === 'confirm_acknowledge') patch(id, () => ({ confirm: { alarmId: ev.alarm_id, label: ev.label, state: 'asking' } }));
            else {
              const r = perform(ev);
              if (r) patch(id, (t) => ({ receipts: [...t.receipts, r] }));
            }
          } else if (ev.event === 'text') {
            patch(id, (t) => ({ text: t.text + ev.delta }));
          } else if (ev.event === 'reset') {
            patch(id, () => ({ text: '' }));
          } else if (ev.event === 'done') {
            setMode('model');
            patch(id, (t) => {
              setSaid(t.text);
              return { status: 'done', source: ev.source, note: ev.source === 'model_partial' ? 'Cut short: it took too long.' : '' };
            });
          } else if (ev.event === 'cancelled') {
            patch(id, () => ({ status: 'cancelled' }));
          }
        },
      });
    } catch (e) {
      if (c.signal.aborted) { patch(id, () => ({ status: 'cancelled', chips: [] })); return; }
      if (!(e instanceof AgentUnavailable)) console.warn('Ask AutoPulse:', e);
      setMode('offline');
      const a = await offlineAnswer(text, liveStore.get());
      if (a.nav) goTo(a.nav);
      const receipts = a.nav ? [{ kind: 'opened', label: a.nav.action === 'pair' ? 'Opened: Vehicle link' : `Opened: ${PAGE_NAME[a.nav.page] ?? 'view'}`, nav: a.nav }] : [];
      patch(id, (t) => {
        const keep = t.text && t.status === 'streaming';      // it had started: keep what was said
        const out = keep ? t.text : a.text;
        setSaid(out);
        return { text: out, chips: t.chips.filter((x) => x.status !== 'running'), receipts: keep ? t.receipts : receipts,
          status: 'done', offline: !keep, note: keep ? 'Cut short.' : a.source || '' };
      });
    }
  };

  const confirm = (id) => () => {
    const t = turns.find((x) => x.id === id);
    if (!t?.confirm) return;
    acknowledge(t.confirm.alarmId);
    patch(id, (x) => ({ confirm: { ...x.confirm, state: 'done' } }));
  };
  const decline = (id) => () => patch(id, (x) => ({ confirm: { ...x.confirm, state: 'declined' } }));

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const els = [...drawer.current.querySelectorAll('button:not([disabled]), textarea, [href], [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null);
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const mic = () => {
    if (listening) { rec.current?.stop(); return; }
    const r = new Recognition();
    r.lang = navigator.language || 'en-IN';
    r.interimResults = true;
    let heard = '';
    r.onresult = (ev) => { heard = [...ev.results].map((x) => x[0].transcript).join(''); setQ(heard); };
    r.onend = () => { setListening(false); if (heard.trim()) ask(heard); };
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  const L = latest ? ladder(latest) : null;
  const busy = turns.some((t) => t.status === 'streaming');
  const empty = turns.length === 0;

  const panel = open && (
    <aside ref={drawer} className="agent" role="dialog" aria-modal="false" aria-labelledby="agent-title" onKeyDown={onKeyDown}>
      <header className="agent-head">
        <h2 id="agent-title">Ask AutoPulse</h2>
        {mode && <span className={`agent-mode is-${mode}`} title={mode === 'model' ? 'Answers from the local model, checked against the live data' : 'The local model is not running: answers come from the built-in offline answers'}>
          {mode === 'model' ? 'Local model' : 'Offline answers'}</span>}
        <span className="grow" />
        {!empty && <button type="button" className="agent-icon" onClick={() => { ctl.current?.abort(); setTurns([]); }} aria-label="New chat" title="New chat"><RotateCcw size={14} /></button>}
        <button type="button" className="agent-icon" onClick={close} aria-label="Close" title="Close (Esc)"><X size={15} /></button>
      </header>
      <div className="agent-log" ref={logRef} role="log" aria-label="Conversation">
        {empty && (
          <div className="agent-start">
            <p className="agent-hello">Ask about this car: its health, an alarm, a reading or a chart.</p>
            <div className="agent-starters">
              {starters(L?.rung).map((s) => <button key={s} type="button" onClick={() => ask(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {turns.map((t) => (t.role === 'user'
          ? <div key={t.id} className="agent-q">{t.text}</div>
          : <Answer key={t.id} turn={t} onConfirm={confirm(t.id)} onDecline={decline(t.id)} />))}
      </div>
      <div className="sr-only" aria-live="polite">{said}</div>
      <form className="agent-input" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <textarea ref={input} rows={1} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Your question"
          placeholder={listening ? 'Listening…' : 'Ask about this car'}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(q); } }} />
        {Recognition && (
          <button type="button" className={`agent-icon ${listening ? 'on' : ''}`} onClick={mic} aria-pressed={listening}
            aria-label={listening ? 'Stop listening' : 'Ask by voice'} title={listening ? 'Stop listening' : 'Ask by voice'}><Mic size={15} /></button>
        )}
        <button type="submit" className="agent-send" disabled={!q.trim()} aria-label="Send"><ArrowUp size={15} /></button>
      </form>
      <div className="agent-foot">{busy ? 'Checking the live data…' : 'Enter to send · Shift+Enter for a new line'}</div>
    </aside>
  );

  return (
    <div className={`ask${held ? ' is-held' : ''}`}>
      <button ref={trigger} className={`ask-trigger ${open ? 'on' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}
        aria-label="Ask AutoPulse" title={`Ask AutoPulse (${isMac ? '⌘' : 'Ctrl'} K)`} disabled={held} aria-hidden={held || undefined} tabIndex={held ? -1 : 0}>
        <MessageCircleQuestion size={16} />
      </button>
      {panel && createPortal(panel, document.body)}
    </div>
  );
}

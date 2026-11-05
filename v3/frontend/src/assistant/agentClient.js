// Ask AutoPulse, the agent (spec 5I §1): POST /api/agent and read its server-sent events.
// Events: meta, tool {id, name, label, status}, action {type, ...}, text {delta}, reset {reason}, done {...}, cancelled.
// Any failure (no model: 503, too many questions: 429, a network error, a timeout) throws AgentUnavailable, and the
// chat answers the same question offline through intents.js instead.

export const CLIENT_TIMEOUT_MS = 25000;   // the backend stops at 20 s; this catches a hung connection

export class AgentUnavailable extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

/** One id per browser tab: the backend keeps one question in flight per session and rate-limits by it. */
export function sessionId() {
  try {
    let id = sessionStorage.getItem('ap-agent-session');
    if (!id) {
      id = (crypto.randomUUID?.() ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
      sessionStorage.setItem('ap-agent-session', id);
    }
    return id;
  } catch {
    return 'anon';
  }
}

/**
 * Incremental SSE parser. feed(text) returns the complete events in it, keeping any partial one for the next feed.
 * Each event is { event, ...data }.
 */
export function sseParser() {
  let buf = '';
  const parse = (block) => {
    let name = 'message';
    const data = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) return null;
    try { return { event: name, ...JSON.parse(data.join('\n')) }; } catch { return null; }
  };
  return {
    feed(text) {
      buf += text.replace(/\r\n/g, '\n');
      const out = [];
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const ev = parse(buf.slice(0, i));
        buf = buf.slice(i + 2);
        if (ev) out.push(ev);
      }
      return out;
    },
  };
}

/**
 * Ask one question. `messages` is the conversation so far ending with the question ({role, content}, last 12 kept);
 * `context` is {tab, view, acked, theme}. Calls onEvent(event) for every event; resolves with the `done` event (or
 * {event: 'cancelled'}). Rejects with AgentUnavailable when the agent can't answer; an AbortError when `signal` aborts.
 */
export async function askAgent({ messages, context, onEvent, signal, timeoutMs = CLIENT_TIMEOUT_MS, fetchImpl = fetch }) {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
  try {
    let res;
    try {
      res = await fetchImpl('/api/agent', {
        method: 'POST', signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', 'X-Agent-Session': sessionId() },
        body: JSON.stringify({ messages: messages.slice(-12), context }),
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new AgentUnavailable(timedOut ? 'timeout' : 'network', e.message);
    }
    if (!res.ok || !res.body) {
      let code = `http_${res.status}`;
      try { code = (await res.json()).code || code; } catch { /* not JSON */ }
      throw new AgentUnavailable(code);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const parser = sseParser();
    let last = null;
    for (;;) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch (e) {
        if (signal?.aborted) throw e;
        throw new AgentUnavailable(timedOut ? 'timeout' : 'network', e.message);
      }
      if (chunk.done) break;
      for (const ev of parser.feed(dec.decode(chunk.value, { stream: true }))) {
        onEvent?.(ev);
        if (ev.event === 'done' || ev.event === 'cancelled') last = ev;
      }
    }
    if (!last) throw new AgentUnavailable('cut_short');
    return last;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/** Is the local model there? {available, model, backend}; null when the API doesn't answer. */
export async function agentStatus(fetchImpl = fetch) {
  try {
    const r = await fetchImpl('/api/agent/status');
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

// Spec 5I: the chat's client for /api/agent: the SSE parser, streaming, and the fallback signal (AgentUnavailable)
// on no model (503), too many questions (429), a network error, a timeout or a stream cut short.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AgentUnavailable, askAgent, sseParser } from '../src/assistant/agentClient.js';
import { starters } from '../src/assistant/offline.js';

const sse = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

function streamOf(parts, { delay = 0 } = {}) {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(c) {
      for (const p of parts) {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        c.enqueue(enc.encode(p));
      }
      c.close();
    },
  });
}
const okFetch = (parts, opts) => async () => new Response(streamOf(parts, opts), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

test('sseParser handles events split across chunks', () => {
  const p = sseParser();
  const text = sse('meta', { intent: 'health' }) + sse('text', { delta: 'Hi. ' }) + sse('done', { source: 'model' });
  const out = [];
  for (let i = 0; i < text.length; i += 7) out.push(...p.feed(text.slice(i, i + 7)));
  assert.deepEqual(out, [{ event: 'meta', intent: 'health' }, { event: 'text', delta: 'Hi. ' }, { event: 'done', source: 'model' }]);
  assert.deepEqual(p.feed('event: x\r\ndata: {"a":1}\r\n\r\n'), [{ event: 'x', a: 1 }]);
  assert.deepEqual(p.feed('data: not json\n\n'), []);
});

test('askAgent streams events in order and resolves with done', async () => {
  const parts = [sse('meta', {}), sse('tool', { id: 1, name: 'get_status', label: 'Checking the car', status: 'running' }),
    sse('tool', { id: 1, name: 'get_status', label: 'Checking the car', status: 'done' }),
    sse('action', { type: 'open_view', tab: 'signature_lab', view: 'speed_map' }),
    sse('text', { delta: 'Yes. ' }), sse('reset', { reason: 'number_check' }), sse('text', { delta: 'It looks fine.' }),
    sse('done', { source: 'model', latency_ms: 900 })];
  let sent;
  const fetchImpl = async (url, init) => { sent = { url, init }; return okFetch(parts)(); };
  const seen = [];
  const done = await askAgent({ messages: [{ role: 'user', content: 'Is my car OK?' }], context: { tab: 'cockpit' }, onEvent: (e) => seen.push(e.event), fetchImpl });
  assert.equal(done.source, 'model');
  assert.deepEqual(seen, ['meta', 'tool', 'tool', 'action', 'text', 'reset', 'text', 'done']);
  assert.equal(sent.url, '/api/agent');
  const body = JSON.parse(sent.init.body);
  assert.deepEqual(body.context, { tab: 'cockpit' });
  assert.ok(sent.init.headers['X-Agent-Session']);
});

test('askAgent sends at most 12 turns', async () => {
  let body;
  const messages = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
  await askAgent({ messages, context: {}, fetchImpl: async (u, init) => { body = JSON.parse(init.body); return okFetch([sse('done', {})])(); } });
  assert.equal(body.messages.length, 12);
  assert.equal(body.messages.at(-1).content, 'm19');
});

for (const [status, code] of [[503, 'model_unavailable'], [429, 'rate_limited']]) {
  test(`askAgent: HTTP ${status} -> AgentUnavailable(${code}), so the chat falls back`, async () => {
    const fetchImpl = async () => new Response(JSON.stringify({ code }), { status, headers: { 'Content-Type': 'application/json' } });
    await assert.rejects(askAgent({ messages: [{ role: 'user', content: 'q' }], context: {}, fetchImpl }),
      (e) => e instanceof AgentUnavailable && e.code === code);
  });
}

test('askAgent: network error, timeout and a stream cut short all fall back', async () => {
  const q = { messages: [{ role: 'user', content: 'q' }], context: {} };
  await assert.rejects(askAgent({ ...q, fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), (e) => e.code === 'network');
  const hang = (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
  await assert.rejects(askAgent({ ...q, timeoutMs: 30, fetchImpl: hang }), (e) => e.code === 'timeout');
  await assert.rejects(askAgent({ ...q, fetchImpl: okFetch([sse('text', { delta: 'Half' })]) }), (e) => e.code === 'cut_short');
});

test('askAgent: aborting (a new question) is not a fallback', async () => {
  const ctl = new AbortController();
  const p = askAgent({ messages: [{ role: 'user', content: 'q' }], context: {}, signal: ctl.signal,
    fetchImpl: (u, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))) });
  ctl.abort();
  await assert.rejects(p, (e) => !(e instanceof AgentUnavailable));
});

test('starter questions follow the car state', () => {
  assert.deepEqual(starters('none'), ['Is my car OK?', 'What does the Speed map show?', 'What should I check before a long drive?']);
  assert.deepEqual(starters('critical'), ['What does this alarm mean?', 'Is it safe to keep driving?', 'Show me where the problem is.']);
  assert.deepEqual(starters(undefined), starters('none'));
});

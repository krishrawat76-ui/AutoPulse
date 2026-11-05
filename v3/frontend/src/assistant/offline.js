// The offline answers (spec 5I §4 "keep the fallback"): with no local model, an error or a timeout, the same question
// goes through intents.js, and the chat says the answer came from the offline answers.
import { GLOSSARY, route } from './intents.js';

export async function offlineAnswer(question, live) {
  const r = route(question);
  const L = live.latest;
  if (r.kind === 'intent') {
    if (!L && !['evidence', 'matlab', 'wear', 'link'].includes(r.intent.id)) {
      return { text: 'No vehicle is streaming yet. Pair one first.', status: 'warning', nav: { action: 'pair' } };
    }
    return r.intent.answer(L || {}, live);
  }
  if (r.kind === 'glossary') {
    const [text, nav] = GLOSSARY[r.term];
    return { text, status: 'ok', nav, source: 'Glossary' };
  }
  try {
    const res = await fetch(`/api/ask/docs?q=${encodeURIComponent(question)}`).then((x) => x.json());
    if (res.answer) return { text: res.answer.sentence, status: 'ok', nav: null, source: `${res.answer.doc} · ${res.answer.title}` };
  } catch { /* fall through */ }
  if (r.fallback) {
    const [text, nav] = GLOSSARY[r.fallback];
    return { text, status: 'ok', nav, source: 'Glossary' };
  }
  return { text: 'I can answer about health, the engine, coolant, battery, oil, tyres, fuel, alerts, models, signatures and results.', status: 'ok', nav: null };
}

/** The three starter questions for the car's state (spec 5I §4). */
export function starters(rung) {
  return rung && rung !== 'none'
    ? ['What does this alarm mean?', 'Is it safe to keep driving?', 'Show me where the problem is.']
    : ['Is my car OK?', 'What does the Speed map show?', 'What should I check before a long drive?'];
}

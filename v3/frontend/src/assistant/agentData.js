// What the backend agent is given from the frontend's own copy (spec 5I §2): the glossary, resolved with the default
// live values, and the view table. Pure, so the export script and the sync test produce the same JSON.
import { GLOSSARY, JARGON, glossaryText } from '../copy/glossary.js';
import { VIEWS, ZONES } from './views.js';

const strip = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : s);

export function agentData() {
  const vars = { threshold: 3.5, total: 2, names: ['Fused SVM', 'Fused ANN'] };
  const entries = Object.keys(GLOSSARY).map((id) => {
    const g = glossaryText(id, vars);
    return { id, label: strip(String(g.label)), hover: strip(g.hover), detail: g.detail ? strip(g.detail) : null };
  });
  const aliases = Object.fromEntries(Object.entries(JARGON).map(([word, id]) => [word.toLowerCase(), id]));
  const tabs = Object.fromEntries(Object.entries(VIEWS).map(([id, t]) => [id, { label: t.label, views: Object.fromEntries(Object.entries(t.views).map(([v, d]) => [v, d.label])) }]));
  const zones = Object.fromEntries(Object.entries(ZONES).map(([id, z]) => [id, z.label]));
  return { glossary: { entries, aliases }, views: { tabs, zones } };
}

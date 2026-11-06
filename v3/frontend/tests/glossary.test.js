// Spec 5B Part B: one glossary for every hover card, and every technical word on screen has an entry in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOSSARY, JARGON, UNITS, glossaryText } from '../src/copy/glossary.js';
import { DETAILS } from '../src/copy/details.js';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const sentences = (s) => s.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/).filter(Boolean).length;

test('every entry has a label and a plain hover of one or two sentences', () => {
  const vars = { threshold: 3.5, total: 2, names: ['Fused SVM', 'Fused ANN'], context: 'warm engine · mid band', base: 44 };
  for (const id of Object.keys(GLOSSARY)) {
    const g = glossaryText(id, vars);
    assert.ok(g.label && typeof g.label === 'string', `${id}: label`);
    assert.ok(g.hover && typeof g.hover === 'string', `${id}: hover`);
    assert.ok(sentences(g.hover) <= 2, `${id}: hover is at most 2 sentences: "${g.hover}"`);
    assert.ok(g.hover.length <= 200, `${id}: hover is short (${g.hover.length} chars)`);
    for (const s of g.see) assert.ok(GLOSSARY[s], `${id}: see "${s}" exists`);
  }
});

test('the spec 5B wording is kept for the core terms', () => {
  assert.equal(GLOSSARY.classifier.hover, 'The models that recognise known faults by their sound. This one raises the alarm.');
  assert.equal(GLOSSARY.deviation.hover, 'How different this car sounds from its own healthy normal. On its own it only raises an advisory.');
  assert.equal(GLOSSARY.faultShare.hover, 'How much of the vote went to the leading fault. 0.50 or more for 2 s confirms it.');
  assert.equal(glossaryText('devLine', { threshold: 4 }).label, '4 line');
  assert.equal(GLOSSARY['fault.knock'].hover, 'Sharp ringing at 5.5–8 kHz after firings.');
});

test('every jargon word points at an entry, and every Details term has a detail', () => {
  for (const [w, id] of Object.entries(JARGON)) assert.ok(GLOSSARY[id], `JARGON "${w}" -> "${id}" exists`);
  for (const [page, sections] of Object.entries(DETAILS)) {
    for (const s of sections) for (const t of s.terms) assert.ok(GLOSSARY[t]?.detail, `${page}/${s.id}: "${t}" has a detail`);
  }
});

/** The visible strings of a .jsx file: JSX text, and string literals that read as words (two words or more). */
function visibleStrings(src) {
  const s = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  const out = [];
  for (const m of s.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)) out.push(m[1]);
  for (const m of s.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) {
    const t = m[2].replace(/\$\{[^}]*\}/g, ' ');
    if (/[A-Za-z]{2,}\s+[A-Za-z]/.test(t)) out.push(t);
  }
  return out;
}

test('jargon coverage: no acronym on screen without a glossary entry (or a unit)', () => {
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.jsx$/.test(p) && !/Credits\.jsx$/.test(p)) files.push(p);   // credits: licence names
    }
  };
  walk(join(SRC, 'pages'));
  walk(join(SRC, 'components'));
  const known = new Set([...Object.keys(JARGON).map((k) => k.toLowerCase()), ...UNITS.map((u) => u.toLowerCase())]);
  const missing = [];
  for (const f of files) {
    for (const t of visibleStrings(readFileSync(f, 'utf8'))) {
      for (const a of t.match(/\b[A-Z][A-Z0-9]+(?:-[A-Z0-9]+)?\b/g) ?? []) {
        if (!known.has(a.toLowerCase())) missing.push(`${a} (${f.slice(SRC.length)})`);
      }
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

test('the 22 measured signals have short names (18 characters at most), so a Why? row never truncates', async () => {
  const { FEATURE_TERMS, glossaryText } = await import('../src/copy/glossary.js');
  const { FEATURE_IDS } = await import('../src/pages/lab/charts/features.js');
  assert.equal(FEATURE_TERMS.length, 22);
  assert.deepEqual([...FEATURE_TERMS].sort(), [...FEATURE_IDS].sort(), 'one name for every signal the browser measures');
  for (const id of FEATURE_TERMS) {
    const g = glossaryText(`feature.${id}`);
    assert.ok(g.label.length <= 18, `${id}: "${g.label}" is ${g.label.length} characters`);
    assert.ok(g.hover.length > g.label.length, `${id}: the full description stays in the hover`);
  }
});

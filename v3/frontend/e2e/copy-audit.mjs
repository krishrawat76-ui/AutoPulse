// Spec 5B C4: the visible text of every tab, against the running stack (vehicle streaming).
//   node e2e/copy-audit.mjs [--base http://localhost:5173] [--out <file.json>] [--size 1440x900]
// For each tab (and Signature lab's Live engine): the visible word count, every sentence that appears twice, and
// any jargon word without a glossary entry. Visible = rendered, not hidden, inside the viewport's page (the whole
// scrollable page counts, drawers and hover cards closed).
import { writeFileSync } from 'node:fs';
import { launchChromium } from './browser.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const OUT = arg('out', null);
const QS = arg('qs', '');                 // e.g. --qs '&nostage': no 3-D stage (for machines without a GPU)
const [W, H] = arg('size', '1440x900').split('x').map(Number);
const TABS = ['overview', 'check', 'drive', 'signatures', 'insights', 'evidence'];

let JARGON = null, UNITS = [];
try { ({ JARGON, UNITS } = await import('../src/copy/glossary.js')); } catch { /* before Part B: no glossary yet */ }

const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const report = {};
for (const tab of TABS) {
  await page.goto(`${BASE}/dashboard?page=${tab}${QS}`);
  await page.waitForTimeout(tab === 'signatures' ? 5000 : 3500);
  let text = await page.evaluate(() => {
    const root = document.querySelector('.shell');
    const out = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.textContent.replace(/\s+/g, ' ').trim();
      if (!t) continue;
      const el = n.parentElement;
      if (el.closest('[aria-hidden="true"], .leaving, .rail .tip, .sr-only, script, style')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // the text's block: the nearest block-level ancestor, so "2 of 2 models · confirmed 1 min 21 s ago" stays one line
      let b = el;
      while (b.parentElement && getComputedStyle(b).display.startsWith('inline')) b = b.parentElement;
      out.push({ t, block: b, nav: !!el.closest('nav, [role="tablist"], table, [role="table"]') });
    }
    const blocks = new Map();
    for (const { t, block, nav } of out) blocks.set(block, { t: `${blocks.get(block)?.t ?? ''} ${t}`.trim(), nav });
    return [...blocks.values()];
  });
  // navigation (the side list of sections, tabs) repeats the section titles by design, and table cells are data
  // (the same model in several tables): counted, never a repeat
  const repeatable = text.filter((b) => !b.nav).map((b) => b.t);
  text = text.map((b) => b.t);
  const words = text.join(' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const sentences = repeatable.flatMap((b) => b.split(/(?<=[.!?])\s+(?=[A-Z])/)).map((s) => s.trim()).filter((s) => s.split(' ').length >= 4);
  const seen = new Map();
  for (const s of sentences) seen.set(s, (seen.get(s) ?? 0) + 1);
  const dupes = [...seen].filter(([, n]) => n > 1).map(([s, n]) => ({ s, n }));
  const all = text.join(' ');
  const jargon = JARGON ? Object.keys(JARGON).filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(all)) : [];
  const acronyms = [...new Set(all.match(/\b[A-Z][A-Z0-9]+(?:-[A-Z0-9]+)?\b/g) ?? [])];
  const known = new Set([...Object.keys(JARGON ?? {}), ...UNITS].map((k) => k.toLowerCase()));
  const unknown = acronyms.filter((a) => !known.has(a.toLowerCase()));
  report[tab] = { words, blocks: text.length, dupes, jargon, unknownAcronyms: unknown, text };
  console.log(`${tab.padEnd(11)} ${String(words).padStart(5)} words · ${dupes.length} repeated sentences${dupes.length ? `: ${dupes.map((d) => `"${d.s.slice(0, 60)}" ×${d.n}`).join('; ')}` : ''}${unknown.length ? ` · acronyms without an entry: ${unknown.join(', ')}` : ''}`);
}
await browser.close();
if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2));

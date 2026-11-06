// Spec 5B C2c: the distinct computed font-size + font-family pairs on the visible Signature lab (Live engine).
//   node e2e/type-audit.mjs [--base http://localhost:5173] [--out <file.json>] [--theme dark]
// Target: at most 6 sizes and 2 families. Only elements that render text of their own are counted.
import { writeFileSync } from 'node:fs';
import { launchChromium } from './browser.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const OUT = arg('out', null);
const THEME = arg('theme', 'dark');

const browser = await launchChromium();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript((t) => localStorage.setItem('ap-theme', t), THEME);
const page = await ctx.newPage();
await page.goto(`${BASE}/dashboard?page=signatures`);
await page.waitForSelector('.lh-side', { timeout: 30000 });
await page.waitForTimeout(4000);
const pairs = await page.evaluate(() => {
  const out = new Map();
  const root = document.querySelector('.main');
  const add = (el) => {
    // a glyph inside an icon (the alarm shape's priority number) is part of the icon, not text
    const svg = el.closest('svg');
    if (svg && svg.getBoundingClientRect().width < 28) return;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    const key = `${cs.fontSize} ${fam}`;
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    const cur = out.get(key) ?? { size: cs.fontSize, family: fam, n: 0, examples: [] };
    cur.n++;
    if (cur.examples.length < 4 && text && !cur.examples.includes(text.slice(0, 40))) cur.examples.push(text.slice(0, 40));
    out.set(key, cur);
  };
  for (const el of root.querySelectorAll('*')) {
    if (el.closest('[aria-hidden="true"]:not(svg), .leaving')) continue;
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) add(el);
  }
  // the header pills and the banner are on the screen too
  for (const el of document.querySelectorAll('.statusbar *, .banner *')) {
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) add(el);
  }
  return [...out.values()].sort((a, b) => parseFloat(b.size) - parseFloat(a.size));
});
await browser.close();
const sizes = [...new Set(pairs.map((p) => p.size))];
const fams = [...new Set(pairs.map((p) => p.family))];
for (const p of pairs) console.log(`${p.size.padEnd(8)} ${p.family.padEnd(12)} ×${String(p.n).padStart(3)}  ${p.examples.join(' | ')}`);
console.log(`${sizes.length} sizes (${sizes.join(', ')}) · ${fams.length} families (${fams.join(', ')})`);
if (OUT) writeFileSync(OUT, JSON.stringify({ sizes, families: fams, pairs }, null, 2));

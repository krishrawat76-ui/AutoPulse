// v4 themes (spec 03 §3, master brief "4.5:1 text contrast in both themes"): every token used for text must
// keep 4.5:1 on the page, on a frosted glass panel, and on glass over the strongest state-tinted blob.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const block = (selector) => {
  const i = css.indexOf(selector);
  const body = css.slice(css.indexOf('{', i) + 1, css.indexOf('\n}', i));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const dark = block(':root {\n  color-scheme: dark;');
const light = { ...dark, ...block(':root[data-theme="light"] {') };

const parse = (c) => {
  if (c.startsWith('#')) return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 1];
  const m = c.match(/rgba?\(([^)]+)\)/);
  const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x));
  return [r, g, b, a];
};
const over = (top, under) => { const [r, g, b, a] = parse(top); const [R, G, B] = under; return [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)]; };
const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const TEXT = ['--text-dim', '--text-2', '--text-1', '--text-max', '--p1', '--p2', '--p4', '--accent-text'];
const BLOB = { dark: ['#5A1E10', 0.55], light: ['#F2C6AE', 0.9] };   // the old knock blob: still the strongest tint we test against

// release-final: one set of glass tokens for every tab (src/glass.css). Every weight of glass (surfaces, charts, frost,
// pop-ups) keeps 4.5:1 for every text token, over the page, the strongest tint, the 5K gradient's brightest band (dark)
// and the floor pool under the car.
const gcss = readFileSync(new URL('../src/glass.css', import.meta.url), 'utf8');
const gblock = (selector) => {
  const i = gcss.indexOf(selector);
  const body = gcss.slice(gcss.indexOf('{', i) + 1, gcss.indexOf('\n}', i));
  return Object.fromEntries([...body.matchAll(/(--g-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const gDark = gblock(':root {\n  --g-blur');
const gLight = { ...gDark, ...gblock(':root[data-theme="light"] {\n  --g-tint') };
const GLASS = ['--g-tint', '--g-tint-chart', '--g-tint-frost', '--g-tint-pop'];
const EXTRA = { dark: { 'the 5K gradient bottom band': '#4F3A3C', 'the floor pool': 'rgba(255, 238, 212, .22)' }, light: { 'the floor pool': 'rgba(196, 136, 30, .17)' } };

test('glass.css has every glass token in both themes', () => {
  for (const t of GLASS) { assert.ok(gDark[t], `dark ${t}`); assert.ok(gLight[t], `light ${t}`); }
});

for (const [name, T, G] of [['night garage', dark, gDark], ['cream', light, gLight]]) {
  test(`${name}: text tokens keep 4.5:1 on every glass surface, over the page, a blob, the gradient and the floor pool`, () => {
    const page = parse(T['--bg-0']).slice(0, 3);
    const theme = name === 'cream' ? 'light' : 'dark';
    const [bc, ba] = BLOB[theme];
    const unders = { page, blob: parse(bc).slice(0, 3).map((v, i) => v * ba + page[i] * (1 - ba)) };
    for (const [k, c] of Object.entries(EXTRA[theme])) unders[k] = c.startsWith('#') ? parse(c).slice(0, 3) : over(c, page);
    for (const tok of TEXT) {
      const fg = parse(T[tok]).slice(0, 3);
      for (const g of GLASS) {
        for (const [where, under] of Object.entries(unders)) {
          const r = ratio(fg, over(G[g], under));
          assert.ok(r >= 4.5, `${name} ${tok} ${T[tok]} on ${g} over ${where}: ${r.toFixed(2)}:1`);
        }
      }
    }
  });
}

// spec 5B: hover cards and chart tooltips sit on solid glass (v4.css --glass-solid, or --tip-solid when set)
const v4 = readFileSync(new URL('../src/v4.css', import.meta.url), 'utf8');
const solidOf = (sel) => {
  const i = v4.indexOf(sel);
  const body = v4.slice(i, v4.indexOf('}', i));
  return (body.match(/--tip-solid:\s*([^;]+);/) ?? body.match(/--glass-solid:\s*([^;]+);/))[1].trim();
};
for (const [name, T, sel] of [['night garage', dark, ':root { --glass-solid'], ['cream', light, ':root[data-theme="light"] { --glass-solid']]) {
  test(`${name}: hover-card text keeps 4.5:1 on solid glass, over the page and over a blob`, () => {
    const solid = solidOf(sel);
    const page = parse(T['--bg-0']).slice(0, 3);
    const [bc, ba] = BLOB[name === 'cream' ? 'light' : 'dark'];
    const blobbed = parse(bc).slice(0, 3).map((v, i) => v * ba + page[i] * (1 - ba));
    for (const tok of ['--text-dim', '--text-1', '--text-max']) {
      const fg = parse(T[tok]).slice(0, 3);
      for (const [where, under] of Object.entries({ page, blob: blobbed })) {
        const r = ratio(fg, over(solid, under));
        assert.ok(r >= 4.5, `${name} ${tok} on solid glass over ${where}: ${r.toFixed(2)}:1`);
      }
    }
  });
}

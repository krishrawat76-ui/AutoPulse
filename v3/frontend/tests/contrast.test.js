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
const BLOB = { dark: ['#5A1E10', 0.55], light: ['#F2C6AE', 0.9] };   // the knock blob, the strongest tint

for (const [name, T] of [['night garage', dark], ['cream', light]]) {
  test(`${name}: text tokens keep 4.5:1 on the page, on glass and on glass over a blob`, () => {
    const page = parse(T['--bg-0']).slice(0, 3);
    const [bc, ba] = BLOB[name === 'cream' ? 'light' : 'dark'];
    const blobbed = over(bc.replace('#', '#'), page).map((v, i) => v * ba + page[i] * (1 - ba));
    const grounds = { page, glass: over(T['--glass'], page), 'glass over blob': over(T['--glass'], blobbed) };
    for (const tok of TEXT) {
      const fg = parse(T[tok]).slice(0, 3);
      for (const [where, bg] of Object.entries(grounds)) {
        const r = ratio(fg, bg);
        assert.ok(r >= 4.5, `${name} ${tok} ${T[tok]} on ${where}: ${r.toFixed(2)}:1`);
      }
    }
  });
}

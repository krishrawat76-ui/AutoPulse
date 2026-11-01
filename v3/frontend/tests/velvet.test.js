// 5J (?bg=velvet): where the landing page's text switches to dark ink, and the palette's alarm contrast.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CROSSOVER, gradientAt } from '../src/landing/velvetInk.ts';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('the gradient: Obsidian Ink at the top, Velvet Curfew at 55 %, Almond Hearth at the bottom', () => {
  assert.deepEqual(gradientAt(0).map(Math.round), hex('#151311'));
  assert.deepEqual(gradientAt(0.55).map(Math.round), hex('#4B262F'));
  assert.deepEqual(gradientAt(1).map(Math.round), hex('#EED3BA'));
  let prev = -1;
  for (let i = 0; i <= 100; i++) { const l = lum(gradientAt(i / 100)); assert.ok(l >= prev - 1e-9, 'it only gets lighter'); prev = l; }
});

test('the ink crossover: light and dark text read equally well there, and dark wins past it', () => {
  const light = hex('#EEEAE3'), dark = hex('#151311');
  let t = 0;
  while (lum(gradientAt(t)) <= CROSSOVER) t += 0.001;
  const bg = gradientAt(t);
  assert.ok(Math.abs(ratio(light, bg) - ratio(dark, bg)) < 0.05, `${ratio(light, bg).toFixed(2)} vs ${ratio(dark, bg).toFixed(2)}`);
  assert.ok(t > 0.65 && t < 0.78, `switches at ${(t * 100).toFixed(0)} % of the page`);
  assert.ok(ratio(light, bg) > 3.5, 'about 3.9:1 at the crossover is the best these inks can do');
  assert.ok(ratio(dark, gradientAt(0.95)) > 8, 'the call to action: dark ink on almond');
  assert.ok(ratio(light, gradientAt(0.3)) > 7, 'light text over the dark part');
});

test('the alarm colours stay at 3:1 or better against Obsidian Ink, the wine wash and solid wine', () => {
  const ink = hex('#151311'), wine = hex('#4B262F');
  const wash = ink.map((v, i) => v + (wine[i] - v) * 0.1);
  for (const c of ['#FF6A3D', '#E9B35A']) for (const bg of [ink, wash, wine]) assert.ok(ratio(hex(c), bg) >= 3, `${c} on ${bg.map(Math.round)}: ${ratio(hex(c), bg).toFixed(2)}`);
  assert.ok(ratio(hex('#EED3BA'), ink) > 12, 'Almond headlines on Obsidian');
});

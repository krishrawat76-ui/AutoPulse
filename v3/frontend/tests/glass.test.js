// release-final: Liquid Glass across the whole app, from ONE set of glass tokens (src/glass.css). These keep it that way:
// no glass values copied into other stylesheets, no lab-only gate, refraction on at most the two floating surfaces (5M),
// steady glass baked (5M), and the Chromium gate with its solid fallback intact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const read = (p) => readFileSync(join(SRC, p), 'utf8');
const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const css = walk(SRC).filter((p) => p.endsWith('.css'));

test('glass tokens are defined once, in glass.css', () => {
  const g = read('glass.css');
  for (const t of ['--g-blur', '--g-blur-sm', '--g-sat', '--g-tint', '--g-tint-chart', '--g-tint-frost', '--g-tint-pop', '--g-edge', '--g-hi', '--g-radius', '--g-shadow']) {
    assert.match(g, new RegExp(`${t}:`), `${t} in glass.css`);
  }
  for (const p of css.filter((p) => !p.endsWith('glass.css'))) {
    assert.doesNotMatch(readFileSync(p, 'utf8'), /--g-[a-z-]+\s*:/, `${p} defines a glass token`);
    assert.doesNotMatch(readFileSync(p, 'utf8'), /--lg-(rim-opacity|glow|edge|selection-lens-fill|panel-fill)\s*:/, `${p} restyles the library's glass`);
  }
});

test('dashboard stylesheets use the blur tokens, not their own numbers', () => {
  for (const p of ['styles.css', 'v4.css', 'term.css', 'assistant/agent.css', 'pages/lab/lab.css']) {
    const lines = read(p).split('\n').filter((l) => /backdrop-filter:\s*[^;]*blur\(\d/.test(l));
    assert.deepEqual(lines, [], `${p}: ${lines[0] ?? ''}`);
  }
});

test('no lab-only gate', () => {
  assert.doesNotMatch(read('pages/lab/lab.css'), /^\.lab\s*\{[^}]*--lg-/m);
  assert.doesNotMatch(read('lib/refraction.js'), /in the Signature lab, on Chromium only/);
  assert.match(read('pages/lab/Glass.jsx'), /from '\.\.\/\.\.\/components\/glass\/Glass\.jsx'/);
});

test('every tab uses the shared glass components', () => {
  for (const p of ['Overview', 'LiveDrive', 'Insights', 'Evidence', 'Signatures']) {
    const s = read(`pages/${p}.jsx`);
    assert.match(s, /GlassTabs/, `${p} uses GlassTabs`);
    assert.doesNotMatch(s, /<Tabs\b/, `${p} still uses the old <Tabs>`);
  }
  for (const p of walk(join(SRC, 'pages')).filter((f) => f.endsWith('.jsx'))) {
    assert.doesNotMatch(readFileSync(p, 'utf8'), /<button className="btn( primary| ghost)?"/, `${p} has a plain .btn button`);
  }
  assert.match(read('App.jsx'), /<Refractor \/>/);
});

test('5M: refraction on at most two surfaces, the ones that float over the page for a moment', () => {
  const glass = read('components/glass/Glass.jsx');
  assert.match(glass, /REFRACT_SELECTOR = '\.nt-bg, \.agent'/);
  assert.match(glass, /REFRACT_MAX = 2/);
  assert.match(glass, /\.slice\(0, REFRACT_MAX\)/);
  // the main actions keep the library's button (its look), without a blur or a bend behind it (glass.css)
  const users = walk(SRC).filter((p) => /\.(jsx|tsx)$/.test(p)).map((p) => [p, readFileSync(p, 'utf8')]);
  const refracting = users.flatMap(([p, s]) => (s.match(/<GButton[^>]*\brefract\b[^>]*>[^<]*/g) ?? []).map((m) => `${p.split('/src/')[1]}: ${m.split('>').pop().trim()}`));
  assert.deepEqual(refracting.map((r) => r.split(': ')[1]).sort(), ['Acknowledge', 'Acknowledge']);
  assert.match(read('glass.css'), /\.g-btn\.lg-glass[^{]*\{[^}]*backdrop-filter: none/);
  assert.match(read('intro/ignition/Ignition.jsx'), /ref=\{startRef\} className=\{`ign-start g-refract/);
  assert.match(read('landing/Landing.tsx'), /ref=\{launchHero\}[^>]*g-refract/);
});

test('5M: steady glass is baked (no backdrop blur): cards, the rail, the doorway, small controls, floating things', () => {
  const g = read('glass.css').replace(/\/\*[\s\S]*?\*\//g, '');
  // every rule in glass.css that still blurs is one of the floating, refracting surfaces or the dragged tab lens
  const blurring = [...g.matchAll(/([^{}]+)\{[^}]*backdrop-filter:\s*(?!none)[^;]*blur\(/g)].map((m) => m[1].trim());
  for (const sel of blurring) assert.match(sel, /^(\.nt-bg|\.agent|\.g-refract|\.glass-tabs \.lg-track\[data-lifted\]|\.rail-lens\.bend\[data-lg-refract\])/, `${sel} still blurs`);
  for (const sel of ['.glass, .panel, .rail, .doorway', '.hpill, .pill-btn', '.csel-pop, .term-card']) {
    const rule = g.slice(g.indexOf(sel), g.indexOf('}', g.indexOf(sel)));
    assert.match(rule, /backdrop-filter: none/, `${sel} is baked`);
  }
  assert.match(g, /--g-blur: 16px/);
  assert.match(read('components/TopBlur.jsx'), /const RADII = \[3, 12\]/);
  assert.match(g, /prefers-reduced-transparency[\s\S]*\.nt-bg[^{]*\{[^}]*backdrop-filter: none/);
});

test('the Chromium gate stays; ?glass=solid and Safari use the same glass, no sheen or noise on the cards (5M 3c)', () => {
  const r = read('lib/refraction.js');
  assert.match(r, /Chrom\(e\|ium\)/);
  assert.match(r, /GLASS_MODE === 'frosted'/);
  assert.match(read('lib/engine.js'), /'solid'/);
  const v4 = read('v4.css');
  assert.doesNotMatch(v4, /html\.glass-solid[^{]*\{[^}]*background-image/);
  assert.doesNotMatch(v4, /html\.glass-solid[^{]*\{[^}]*backdrop-filter: blur/);
});

test('5M 3c: cards over the stage get the light tint, in both themes, and fade only while the frost comes and goes', () => {
  const g = read('glass.css');
  assert.match(g, /--g-tint-stage: rgb\(var\(--bg-rgb\) \/ \.34\)/);   // --bg-rgb is light in the light theme
  assert.match(g, /html\.frost-stage \.main :is\(\.glass, \.panel\):not\(\.car-panel\)[^{]*\{[^}]*var\(--g-tint-stage\)/);
  assert.match(g, /html\.frost-anim [^{]*\{[^}]*transition: background-color \.3s/);
  assert.match(g, /prefers-reduced-motion: reduce\)[\s\S]*html\.frost-anim[^{]*\{[^}]*transition: none/);
  assert.match(g, /prefers-reduced-transparency[\s\S]*--g-tint-stage: var\(--g-tint\)/);
  const stage = read('stage/StageCanvas.jsx');
  assert.match(stage, /KILL\.frost/);
  assert.match(stage, /prefers-reduced-transparency: reduce/);
});

test('5M §1f: the Low quality level is solid glass; the pins sit under the shell', () => {
  const g = read('glass.css');
  assert.match(g, /html\.q-low \{[^}]*--g-tint: rgba\(24, 22, 20, \.94\)/);
  assert.match(g, /html\.q-low :is\(\.nt-bg, \.agent, \.g-refract\[data-lg-refract\]\) \{[^}]*backdrop-filter: none/);
  assert.match(g, /html\.q-low \.top-blur > i \{ display: none; \}/);
  assert.match(read('styles.css'), /\.car-pins \{[^}]*z-index: 0;/);
  assert.match(read('stage/StageCanvas.jsx'), /quality\.tier !== 'low'/);
});

test('release-final: one brighter edge for every glass thing, both themes', () => {
  const g = read('glass.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const root = g.slice(g.indexOf(':root {'), g.indexOf('}', g.indexOf(':root {')));
  const light = g.slice(g.indexOf(':root[data-theme="light"] {'), g.indexOf('}', g.indexOf(':root[data-theme="light"] {')));
  assert.match(root, /--g-edge: rgba\(255, 245, 230, \.18\)/);            // 18 % warm ink (was 9 %)
  assert.match(root, /--g-hi: rgba\(255, 245, 230, \.24\)/);              // the top line
  assert.match(root, /--g-out: rgba\(0, 0, 0, \.35\)/);                    // the dark line outside
  assert.match(root, /--g-rim: inset 0 1px 0 var\(--g-hi\), 0 0 0 1px var\(--g-out\)/);
  assert.match(light, /--g-edge: rgba\(92, 62, 34, \.2\)/);               // light: the same edge, darker
  assert.match(light, /--g-out:/);
  // one token everywhere: the small controls and the library's glass read the same edge, every glass shadow starts with the rim
  for (const t of [root, light]) for (const v of ['--g-shadow-pop', '--lg-shadow']) assert.match(t, new RegExp(`${v}: var\\(--g-rim\\)`), v);
  assert.match(root, /--g-shadow: var\(--g-rim\)/);
  assert.match(root, /--g-edge-frost: var\(--g-edge\)/);
  assert.match(light, /--g-edge-frost: var\(--g-edge\)/);
  assert.match(root, /--lg-edge: var\(--g-edge\)/);
  const frost = g.slice(g.indexOf('.hpill, .pill-btn'), g.indexOf('}', g.indexOf('.hpill, .pill-btn')));
  assert.match(frost, /box-shadow: var\(--g-rim\)/);
  // no edge colour of its own anywhere else
  for (const f of ['styles.css', 'v4.css']) assert.doesNotMatch(read(f), /--softEdge: (?!var\(--g-edge-frost\))/, f);
});

test('release-final: the rail\'s glass switch is the segmented control\'s lens, under the two-surface cap', async () => {
  const app = read('App.jsx');
  assert.doesNotMatch(app + read('styles.css') + read('v4.css'), /rail-pill/);               // the static square is gone
  assert.match(app, /<RailLens index=/);
  assert.match(app, /aria-current=\{page === id \? 'page' : undefined\}/);
  assert.match(app, /ArrowDown: \(i \+ 1\) % n, ArrowUp/);                                    // the rail's arrow keys
  const lens = read('components/glass/RailLens.jsx');
  assert.match(lens, /createSpring\(0, SPRINGS\.snap/);                                       // the segmented control's slide
  assert.match(lens, /createSpring\(0, SPRINGS\.jelly/);                                      // and its stretch
  assert.match(lens, /prefers-reduced-motion: reduce/);
  const { railLens } = await import('../src/lib/refraction.js');
  const at = (o) => railLens({ refracts: true, tier: 'high', blocked: false, n: 0, moving: false, ...o });
  assert.deepEqual(at({}), { can: true, bend: false });                         // at rest: frosted
  assert.deepEqual(at({ moving: true }), { can: true, bend: true });            // it bends while it moves
  assert.deepEqual(at({ n: 1, moving: true }), { can: true, bend: true });      // beside the notification card: 2 in all
  assert.deepEqual(at({ n: 2, moving: true }), { can: false, bend: false });    // both open: never a third
  assert.equal(at({ tier: 'balanced', moving: true }).bend, false);              // High only
  assert.equal(at({ blocked: true, moving: true }).bend, false);                 // not during an intro
  assert.equal(at({ refracts: false, moving: true }).bend, false);               // Chromium only
});

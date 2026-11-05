// release-final: Liquid Glass across the whole app, from ONE set of glass tokens (src/glass.css). These keep it that way:
// no glass values copied into other stylesheets, no lab-only gate, refraction only on large surfaces and the main
// actions, and the Chromium gate with its solid fallback intact.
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

test('refraction: large surfaces, and only the main actions among the buttons', () => {
  const glass = read('components/glass/Glass.jsx');
  const sel = glass.match(/REFRACT_SELECTOR = \[([^\]]+)\]/)[1];
  for (const s of ['.main .panel', '.main .glass', '.rail', '.doorway', '.nt-bg', '.agent']) assert.ok(sel.includes(s), s);
  for (const s of ['.hpill', '.btn', '.chip', '.tip', '.term-card']) assert.ok(!sel.includes(s), `${s} must not refract`);
  // GButton is frosted unless asked: `refract` appears only on the main actions
  const users = walk(SRC).filter((p) => /\.(jsx|tsx)$/.test(p)).map((p) => [p, readFileSync(p, 'utf8')]);
  const refracting = users.flatMap(([p, s]) => (s.match(/<GButton[^>]*\brefract\b[^>]*>[^<]*/g) ?? []).map((m) => `${p.split('/src/')[1]}: ${m.split('>').pop().trim()}`));
  assert.deepEqual(refracting.map((r) => r.split(': ')[1]).sort(), ['Acknowledge', 'Acknowledge']);
  assert.match(read('intro/ignition/Ignition.jsx'), /ref=\{startRef\} className=\{`ign-start g-refract/);
  assert.match(read('landing/Landing.tsx'), /ref=\{launchHero\}[^>]*g-refract/);
});

test('the Chromium gate and the solid fallback stay', () => {
  const r = read('lib/refraction.js');
  assert.match(r, /Chrom\(e\|ium\)/);
  assert.match(r, /GLASS_MODE === 'frosted'/);
  assert.match(read('lib/engine.js'), /'solid'/);
  assert.match(read('v4.css'), /html\.glass-solid \.main \.glass/);
});

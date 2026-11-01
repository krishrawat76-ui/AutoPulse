// Spec 5J: compare the current look with ?bg=velvet. Software WebGL (slow). The live socket is mocked (mock-live.mjs).
//   PW_CHROMIUM=/opt/pw-browsers/chromium timeout 118 node e2e/5j-velvet.mjs landing [--flag velvet|none] [--out dir]
//   PW_CHROMIUM=/opt/pw-browsers/chromium timeout 118 node e2e/5j-velvet.mjs dash    [--flag velvet|none] [--theme dark] [--page overview] [--out dir]
//   ... contrast   (no browser) the alarm colours against the Obsidian page and the wine wash
// landing: screenshots at several scroll positions plus the text contrast of every visible text element against the gradient.
// dash:    healthy / warning / critical with the 3-D car on.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { mockLive, alert } from './mock-live.mjs';

const MODE = process.argv[2];
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const FLAG = arg('flag', 'velvet');
const OUT = arg('out', fileURLToPath(new URL('../../docs/5j/', import.meta.url)));
const BASE = arg('base', 'http://localhost:5173');
mkdirSync(OUT, { recursive: true });
const qs = FLAG === 'velvet' ? 'bg=velvet' : 'bg=default';
const tag = FLAG === 'velvet' ? 'velvet' : 'current';

// ---- contrast maths (WCAG)
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const over = (bg, fg, alpha) => mix(bg, fg, alpha);

if (MODE === 'contrast') {
  const INK = hex('#151311'), WINE = hex('#4B262F'), ALMOND = hex('#EED3BA');
  const wash = over(INK, WINE, 0.10);                 // the faintest and the strongest wash colour on the page
  const rows = [['red (critical) #FF6A3D', hex('#FF6A3D')], ['amber (warning) #E9B35A', hex('#E9B35A')], ['green (ok) #A8D08D', hex('#A8D08D')], ['accent (landing) #FF5A1F', hex('#FF5A1F')],
    ['body text #EEEAE3', hex('#EEEAE3')], ['Almond headline #EED3BA', ALMOND]];
  console.log('foreground'.padEnd(28), 'on Obsidian #151311'.padEnd(22), 'on wash (10 % wine)'.padEnd(22), 'on solid wine #4B262F');
  for (const [n, c] of rows) console.log(n.padEnd(28), ratio(c, INK).toFixed(2).padEnd(22), ratio(c, wash).toFixed(2).padEnd(22), ratio(c, WINE).toFixed(2));
  console.log('\nlanding, dark ink #151311 on Almond #EED3BA:', ratio(INK, ALMOND).toFixed(2));
  process.exit(0);
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const theme = arg('theme', 'dark');
await ctx.addInitScript((t) => localStorage.setItem('ap-theme', t), theme);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
const t0 = Date.now(); const log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s  ${m}`);

if (MODE === 'landing') {
  await page.goto(`${BASE}/?${qs}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('is-loading'), null, { timeout: 40000 }).catch(() => log('still loading'));
  await page.waitForTimeout(2500);
  const H = await page.evaluate(() => document.documentElement.scrollHeight);
  log(`loaded, page ${H} px, class "${await page.evaluate(() => document.documentElement.className)}"`);
  const fails = [];
  for (const f of [0, 0.12, 0.3, 0.5, 0.65, 0.78, 0.88, 1]) {
    const y = Math.round((H - 900) * f);
    await page.evaluate((v) => { window.scrollTo(0, v); }, y);
    await page.waitForTimeout(1800);
    const name = `5j-landing-${tag}-${String(Math.round(f * 100)).padStart(3, '0')}.png`;
    await page.screenshot({ path: join(OUT, name) });
    if (FLAG === 'velvet') {
      const items = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('.tt-main *, .tt-header *, .tt-footer *')) {
          if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
          const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
          if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || cs.visibility === 'hidden' || +cs.opacity < 0.2) continue;
          const btn = el.closest('.tt-btn--primary');   // button text sits on the button's own fill, not on the page
          out.push({ t: el.textContent.trim().slice(0, 28), c: cs.color, cx: r.left + r.width / 2, cy: r.top + r.height / 2, big: parseFloat(cs.fontSize) >= 24, fill: btn ? getComputedStyle(btn).backgroundColor : null });
        }
        return out;
      });
      const th = 172 * Math.PI / 180, dx = Math.sin(th), dy = -Math.cos(th), W = 1440, L = Math.abs(W * dx) + Math.abs(H * dy);
      const stops = [[0, hex('#151311')], [0.55, hex('#4B262F')], [1, hex('#EED3BA')]];
      const at = (t) => { t = Math.min(1, Math.max(0, t)); const k = t < 0.55 ? 0 : 1; return mix(stops[k][1], stops[k + 1][1], (t - stops[k][0]) / (stops[k + 1][0] - stops[k][0])); };
      let worst = 99, worstItem = null;
      for (const it of items) {
        const t = ((it.cx - W / 2) * dx + (it.cy + y - H / 2) * dy) / L + 0.5;
        const m = it.c.match(/[\d.]+/g).map(Number);
        const fg = m.slice(0, 3), a = m[3] ?? 1;
        const bg = it.fill ? it.fill.match(/[\d.]+/g).slice(0, 3).map(Number) : at(t), eff = over(bg, fg, a);
        const r = ratio(eff, bg), need = it.big ? 3 : 4.5;
        if (r - need < worst) { worst = r - need; worstItem = { ...it, r: +r.toFixed(2), need, t: +t.toFixed(2) }; }
        if (r < need) fails.push({ at: f, text: it.t, ratio: +r.toFixed(2), need, t: +t.toFixed(2), colour: it.c });
      }
      log(`${name}  ${items.length} text items, tightest: ${worstItem ? `"${worstItem.t}" ${worstItem.r}:1 (needs ${worstItem.need}) at ${Math.round(worstItem.t * 100)} % of the gradient` : '-'}`);
    } else log(name);
  }
  if (FLAG === 'velvet') {
    if (!fails.length) console.log('\nall text meets its threshold (4.5:1, large text 3:1)');
    else {
      console.log('\nbelow threshold, by scroll position (the gradient passes through mid-tones where neither ink reaches 4.5:1; best possible is about 4.0:1 with these inks):');
      const by = new Map();
      for (const f of fails) { const g = by.get(f.at) ?? { n: 0, min: 99, ex: null }; g.n++; if (f.ratio < g.min) { g.min = f.ratio; g.ex = f; } by.set(f.at, g); }
      if (process.argv.includes('--detail')) fails.forEach((f) => console.log('   ', JSON.stringify(f)));
      for (const [at, g] of by) console.log(`  page ${String(Math.round(at * 100)).padStart(3)} %: ${String(g.n).padStart(3)} items under, worst ${g.min}:1 (${g.ex.text.trim()}, ${g.ex.colour}, gradient at ${Math.round(g.ex.t * 100)} %)`);
    }
  }
}

if (MODE === 'dash') {
  const PAGE = arg('page', 'overview');
  const WASH = arg('wash', null);                       // e.g. 0.25: a stronger wine wash, to judge the colour against the alarms
  const mock = await mockLive(page, { alerts: [] });
  await page.goto(`${BASE}/dashboard?page=${PAGE}&intro=0&${qs}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.bell');
  if (WASH) await page.addStyleTag({ content: `:root{--velvet-wash:${WASH} !important}` });
  await page.waitForFunction(() => document.documentElement.dataset.car === 'on' && (window.__stageState?.opacity ?? 0) > 0.98, null, { timeout: 30000 }).catch(() => log('car not fully in'));
  await page.waitForTimeout(2500);
  const WARN = alert('warning', 'Low pressure - front-left tyre', ['Inflate at the next stop.']);
  const CRIT = alert('critical', 'Rapid pressure loss - front-left tyre', ['Slow down and stop safely.']);
  const states = arg('states', 'healthy,warning,critical').split(',');
  for (const [name, alerts] of [['healthy', []], ['warning', [WARN]], ['critical', [CRIT]]].filter(([n]) => states.includes(n))) {
    mock.alerts = alerts; mock.push();
    await page.waitForTimeout(3500);
    await page.evaluate(() => document.activeElement?.blur?.());
    const file = `5j-${PAGE}-${tag}${WASH ? `-wash${Math.round(WASH * 100)}` : ''}-${name}-${theme}.png`;
    await page.screenshot({ path: join(OUT, file) });
    log(file);
  }
}
if (errs.length) console.log('PAGE ERRORS', errs.slice(0, 3));
process.exit(0);

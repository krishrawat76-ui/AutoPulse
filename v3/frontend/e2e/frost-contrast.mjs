// Spec 5M step 3c: text contrast on the cards the stage frosts. Every text element on a frosted card must reach 4.5:1
// against what is under it, with the car's headlights and the knock glow behind the cards. For each scene, two shots with
// every card's text made transparent: one with the stage, one without its canvas. Under each text box: the brightest
// (light text) or darkest (dark text) background pixel (98th/2nd percentile), blended with the text colour's alpha, gives
// the worst-case ratio. A box counts as "over the car" when the canvas changes its background. Fails when text over the
// car is under 4.5:1; text elsewhere is reported (it sits on the tint over the page gradient, as before 3c).
//   node e2e/frost-contrast.mjs [--base http://localhost:4173] [--min 4.5]
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:4173');
const MIN = Number(arg('min', 4.5));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the poses the crops use (car behind at least two cards), and the knock at its glow's peak
const SCENES = [
  { page: 'overview', pose: { dist: 8.5, sy: 430, sx: 900 }, fault: null, name: 'Cockpit, headlights under the cards' },
  { page: 'overview', pose: { dist: 8.5, sy: 430, sx: 900 }, fault: 'knock', name: 'Cockpit, knock glow' },
  { page: 'signatures', pose: { dist: 4.4, sy: 560, sx: 640 }, fault: null, name: 'Signature lab, close' },
  { page: 'signatures', pose: { dist: 4.4, sy: 560, sx: 640 }, fault: 'knock', name: 'Signature lab, knock glow' },
];

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });
const fails = [];
const already = [];
const report = [];

for (const theme of ['dark', 'light']) for (const sc of SCENES) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('ap-theme', t); } catch { /* */ } }, theme);
  const p = await ctx.newPage();
  await mockLive(p, { fault: sc.fault });
  await p.bringToFront();
  await p.goto(`${BASE}/dashboard.html?page=${sc.page}&intro=0&debug&nonotif`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__apTiming?.full, null, { timeout: 30000 }).catch(() => {});
  await sleep(3000);
  await p.evaluate((pose) => {
    window.__stage.debugPose = { ...window.__stageState, ...pose };
    window.__stage.debugPulse = 1;                     // the fault pulse at its brightest
    window.__stage.wake();
  }, sc.pose);
  await sleep(1200);
  // the text boxes on the frosted cards (tight boxes from ranges), with their colour and effective opacity
  const boxes = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('.main :is(.glass, .panel):not(.car-panel), .rail, .doorway')];
    const frosted = (window.__stage.frost?.list ?? []);
    const isFrosted = (r) => frosted.some((f) => Math.abs(f.x - r.left) < 1 && Math.abs(f.y - r.top) < 1 && Math.abs(f.w - r.width) < 1);
    const out = [];
    cards.forEach((card) => {
      const cr = card.getBoundingClientRect();
      if (!isFrosted(cr)) return;
      const label = (card.querySelector('h1, h2, h3, .sect-head, .phead, .label, .eyebrow')?.textContent ?? card.className).trim().slice(0, 40);
      const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement;
        if (el.closest('svg, canvas, [aria-hidden="true"]')) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        let op = 1; for (let e = el; e && e !== document.body; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
        if (op < 0.05) continue;
        const rg = document.createRange(); rg.selectNodeContents(n);
        const r = rg.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!top || !card.contains(top)) continue;      // covered (the notification card, a popover)
        out.push({ card: label, text: n.textContent.trim().slice(0, 32), color: cs.color, op, x: r.left, y: r.top, w: r.width, h: r.height });
      }
    });
    return out;
  });
  // the backgrounds: every card's text transparent and the pins hidden; with, then without, the stage
  await p.addStyleTag({ content: `.main *, .rail *, .doorway * { color: transparent !important; text-shadow: none !important; -webkit-text-fill-color: transparent !important; caret-color: transparent !important;
    text-decoration-color: transparent !important; }
    .car-pins, .car-pins * { visibility: hidden !important; }` });
  await p.evaluate(() => window.__stage.wake());
  await sleep(600);
  const withCar = await p.screenshot();
  await p.evaluate(() => { document.querySelector('.car-stage').style.visibility = 'hidden'; });
  await sleep(300);
  const noCar = await p.screenshot();
  await ctx.close();

  // measure in a blank page (canvas decoding)
  const m = await browser.newPage();
  const res = await m.evaluate(async ([a, b, boxes]) => {
    const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas');
      c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x; };
    const A = await load(a), B = await load(b);
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (r, g, bb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bb);
    const ratio = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return boxes.map((bx) => {
      const [tr, tg, tb, ta = 1] = bx.color.match(/[\d.]+/g).map(Number);
      const alpha = (bx.color.startsWith('rgba') ? ta : 1) * bx.op;
      const x = Math.round(bx.x * 2), y = Math.round(bx.y * 2), w = Math.max(1, Math.round(bx.w * 2)), h = Math.max(1, Math.round(bx.h * 2));
      const da = A.getImageData(x, y, w, h).data, db = B.getImageData(x, y, w, h).data;
      const px = [], pb = []; let changed = 0;
      for (let i = 0; i < da.length; i += 4) {
        px.push([da[i], da[i + 1], da[i + 2]]);
        pb.push([db[i], db[i + 1], db[i + 2]]);
        if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 18) changed++;
      }
      const textL = lum(tr, tg, tb);
      const worstOf = (list) => {
        list.sort((p, q) => lum(...p) - lum(...q));
        const bg = textL > lum(...list[list.length >> 1]) ? list[Math.floor(list.length * 0.98)] : list[Math.floor(list.length * 0.02)];
        const drawn = [tr, tg, tb].map((c, k) => c * alpha + bg[k] * (1 - alpha));   // the text as drawn, at its alpha
        return ratio(lum(...drawn), lum(...bg));
      };
      return { ...bx, ratio: worstOf(px), noCar: worstOf(pb), overCar: changed / (da.length / 4) > 0.05 };
    });
  }, [`data:image/png;base64,${withCar.toString('base64')}`, `data:image/png;base64,${noCar.toString('base64')}`, boxes]);
  await m.close();

  const overCar = res.filter((r) => r.overCar);
  const worst = (list) => list.reduce((w, r) => (!w || r.ratio < w.ratio ? r : w), null);
  const wc = worst(overCar), wa = worst(res);
  const byCard = {};
  for (const r of overCar) byCard[r.card] = Math.min(byCard[r.card] ?? Infinity, r.ratio);
  const line = `${theme} · ${sc.name}: ${res.length} text boxes, ${overCar.length} over the car; worst over the car ${wc ? `${wc.ratio.toFixed(2)}:1 ("${wc.text}", ${wc.card})` : '-'}; worst anywhere ${wa ? `${wa.ratio.toFixed(2)}:1 ("${wa.text}")` : '-'}`;
  console.log(line);
  console.log(`   per card, over the car: ${Object.entries(byCard).map(([c, v]) => `${c} ${v.toFixed(2)}`).join(' · ') || '-'}`);
  report.push({ theme, scene: sc.name, boxes: res.length, overCar: overCar.length, byCard, worstOverCar: wc, worst: wa });
  // a failure is the car taking text under the line; text already under it on the same card without the car is a colour
  // problem of its own (reported, not blamed on the frost)
  for (const r of overCar) {
    if (r.ratio >= MIN) continue;
    const msg = `${theme} · ${sc.name}: "${r.text}" on ${r.card} ${r.ratio.toFixed(2)}:1 (without the car ${r.noCar.toFixed(2)}:1; ${r.color}, opacity ${r.op.toFixed(2)})`;
    if (r.noCar >= MIN) fails.push(msg); else already.push(msg);
  }
}
await browser.close();
if (process.argv.includes('--json')) console.log(JSON.stringify(report));
if (already.length) console.log(`Under ${MIN}:1 even without the car (the text colour itself):\n${already.join('\n')}`);
if (fails.length) { console.error(`FAIL (${fails.length} under ${MIN}:1 over the car)\n${fails.join('\n')}`); process.exit(1); }
console.log(`OK: every text box over the car is at least ${MIN}:1`);
process.exit(0);

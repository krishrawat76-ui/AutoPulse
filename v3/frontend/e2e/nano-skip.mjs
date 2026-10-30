// Spec 5F: Skip (Esc) at each HUD beat after the transform cuts to the cockpit cleanly (lock-on, mid-swing, verdict).
//   node e2e/nano-skip.mjs [--car coupe]
import { launchChromium } from './browser.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const CAR = arg('--car', 'coupe');
const b = await launchChromium();
const out = [];
// seconds after the roll-in stopped, coupé: lock-on 3.2, swing 4.0-5.2, verdict 5.2-5.6
for (const [beat, t] of [['lock', 3.6], ['swing', 4.6], ['verdict', 5.4]]) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.routeWebSocket(/\/api\/ws\/live/, (ws) => { const s = ws.connectToServer(); s.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${CAR}"`) : m)); ws.onMessage((m) => s.send(m)); });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto('http://localhost:5173/dashboard?intro=ignition&lookdev=1&state=flip&ignRung=critical', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2 && window.__ignSeek, null, { timeout: 120000 });
  await page.evaluate((x) => window.__ignSeek(x), 4.7 + t);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  out.push({ beat, ...(await page.evaluate(() => ({
    finished: !!window.__stage.intro?.finished,
    ign: document.documentElement.classList.contains('ign'),
    landedAttr: document.documentElement.dataset.ignLanded ?? null,
    focus: document.activeElement?.matches?.('h1.ck-title') ?? false,
    said: [...document.querySelectorAll('.sr-only[role="status"]')].map((e) => e.textContent).join('|'),
    alert: !!document.querySelector('.banner[role="alert"]'),
    chipsShown: [...document.querySelectorAll('.car-chip')].every((c) => Number(getComputedStyle(c).opacity) > 0.9),
    root: (() => { const r = window.__stage.debug.car().built.root; return [r.position.x, r.scale.x].map((v) => +v.toFixed(3)).join(','); })(),
    fog: [window.__stage.scene.fog?.near, window.__stage.scene.fog?.far].map((v) => +(v ?? 0).toFixed(2)).join('..'),
  }))), errors: errors.length });
  await ctx.close();
}
console.table(out);
await b.close();

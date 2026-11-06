// Spec 5C §5 / 5H, in a real browser (the live socket is mocked: e2e/mock-live.mjs). Real-time peeks, pause on hover,
// focus (the card never takes it; the bell or Tab does; Esc gives it back), the +N list, roles, reduced motion, ?nonotif,
// layout shift while it animates, and the Diagnosis card's Acknowledge / Guidance pair (§6).
//   PW_CHROMIUM=/opt/pw-browsers/chromium timeout 120 node e2e/notify-check.mjs [--base http://localhost:5173] [--size 1280x800] [--theme light]
// Every wait is capped at 30 s. The 60 s critical repeat and the pause arithmetic are in tests/notify.test.js (fake clock).
import { launchChromium } from './browser.mjs';
import { mockLive, alert, FOUR } from './mock-live.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://localhost:5173');
const [VW, VH] = arg('size', '1440x900').split('x').map(Number);   // --size 1280x800: the smaller laptop window
const THEME = arg('theme', null);                                     // --theme light|dark (default: the app's own)
let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

const browser = await launchChromium();
async function open(qs = '', { reduced = false, alerts = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  if (THEME) await ctx.addInitScript((t) => { try { localStorage.setItem('ap-theme', t); } catch { /* */ } }, THEME);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  page.mock = await mockLive(page, { alerts });
  await page.goto(`${BASE}/dashboard?page=overview&nostage&intro=0&debug${qs}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.bell');
  await page.waitForTimeout(1500);
  return page;
}
const state = (page) => page.evaluate(() => { const s = window.__notify.state(); return { open: s.open, expanded: s.expanded, list: s.list, pinned: s.pinned, n: s.alarms.length }; });
const card = (page) => page.locator('.nt-card');
// a card button is `.btn`, or `.g-btn` when it refracts (Acknowledge at quality High, i.e. on mains power: the library's
// GlassButton has no .btn), so count both: counting `.btn` alone failed "hover expands it" whenever the laptop was plugged in
const BTN = ':is(.btn, .g-btn)';
/** Inject an alarm, then time how long the card stays up (ms from the frame after it appeared). */
const peekTime = (page, sev, title, sub) => page.evaluate(([s, t, a]) => new Promise((res, rej) => {
  window.__notify(s, t, a);
  const guard = setTimeout(() => rej(new Error('never opened')), 8000);
  const wait = () => {
    if (!window.__notify.state().open) return requestAnimationFrame(wait);
    clearTimeout(guard);
    const t0 = performance.now();
    const poll = () => (window.__notify.state().open ? (performance.now() - t0 > 15000 ? rej(new Error('never closed')) : requestAnimationFrame(poll)) : res(performance.now() - t0));
    poll();
  };
  wait();
}), [sev, title, sub]);

// ---------------------------------------------------------------- 1. peek times, in real time
{
  const page = await open();
  for (const [sev, title, sub, lo, hi] of [
    ['advisory', 'Unusual noise', 'Listen.', 2420, 2700],
    ['warning', 'Low tyre · front-left', 'Inflate at the next stop.', 3770, 4050],
    ['critical', 'Puncture · front-left tyre', 'Slow down. Stop safely.', 4880, 5150],
  ]) {
    const ms = await peekTime(page, sev, title, sub);
    check(ms >= lo && ms <= hi, `${sev} peeks ${Math.round(ms)} ms (expected ${lo}-${hi})`);
    await page.evaluate(() => window.__notify.reset());
    await page.waitForTimeout(600);
  }
  check(page.errs.length === 0, `no page errors (${page.errs.join('; ')})`);
  await page.context().close();
}

// ---------------------------------------------------------------- 2. focus, hover pause, Esc, roles, bell
{
  const page = await open();
  await page.evaluate(() => window.__notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'));
  await page.waitForSelector('.nt-card');
  check((await card(page).getAttribute('role')) === 'status', 'a warning card has role="status"');
  check(await page.evaluate(() => !document.querySelector('.nt-card').contains(document.activeElement)), 'a new card does not take focus');
  check((await card(page).getAttribute('class')).includes('is-x') === false, 'a warning opens compact');
  await page.waitForTimeout(600);
  const box = await card(page).boundingBox();
  check(box && box.height > 56 && box.height < 68 && box.width >= 319 && box.width <= 441, `compact: ${Math.round(box.width)} x ${Math.round(box.height)}`);
  check((await page.locator(`.nt-card ${BTN}`).count()) === 0, 'compact: no buttons');
  check((await page.textContent('.nt-card .nt-time')) === 'now' && (await page.textContent('.nt-card .nt-act')) === 'Inflate at the next stop.', 'compact: title, one line of action text, and "now"');
  // the card's own blur is the glass token (glass.css --g-blur: 16 px since spec 5M), with the saturation
  check(await page.evaluate(() => {
    const f = getComputedStyle(document.querySelector('.nt-bg')).backdropFilter;
    const b = getComputedStyle(document.documentElement).getPropertyValue('--g-blur').trim();
    return f.includes(`blur(${b})`) && /saturate\(1\.4\)/.test(f);
  }), 'frosted glass: backdrop-filter blur(--g-blur) saturate(1.4)');
  const mid = (await page.evaluate(() => { const r = document.querySelector('.main').getBoundingClientRect(); return (r.left + r.right) / 2; }));
  await page.waitForTimeout(500);
  const b2 = await card(page).boundingBox();
  check(Math.abs(b2.x + b2.width / 2 - mid) < 2, `centred over the page (${Math.round(b2.x + b2.width / 2)} vs ${Math.round(mid)})`);
  // hover: expands, pauses; leaving resumes from where it stopped
  await page.mouse.move(b2.x + 60, b2.y + 20);
  await page.waitForTimeout(400);
  check((await card(page).getAttribute('class')).includes('is-x') && (await page.locator(`.nt-card ${BTN}`).count()) === 2, 'hover expands it: Acknowledge and Guidance appear');
  const r1 = await page.evaluate(() => window.__notify.remaining());
  await page.waitForTimeout(2500);
  const r2 = await page.evaluate(() => window.__notify.remaining());
  check(Math.abs(r1 - r2) < 80, `paused while hovered (${Math.round(r1)} -> ${Math.round(r2)} ms left)`);
  await page.mouse.move(700, 600);
  await page.waitForTimeout(300);
  const r3 = await page.evaluate(() => window.__notify.remaining());
  check(r3 < r2 && r3 > r2 - 500, `resumes from where it stopped (${Math.round(r2)} -> ${Math.round(r3)})`);
  await page.waitForFunction(() => !window.__notify.state().open);
  await page.waitForFunction(() => !document.querySelector('.nt-card'));
  check(true, 'folds into the bell when the time runs out');
  check(await page.evaluate(() => !!document.querySelector('.bell-badge')), 'the bell keeps its badge');
  // the bell reopens it, pinned, focus moves in; Esc folds it and focus goes back to the bell
  await page.click('.bell');
  await page.waitForSelector('.nt-card');
  check((await page.getAttribute('.bell', 'aria-expanded')) === 'true', 'bell aria-expanded true while open');
  await page.waitForTimeout(600);
  check(await page.evaluate(() => document.querySelector('.nt-card').contains(document.activeElement)), 'clicking the bell moves focus into the card');
  const pinned = (await state(page)).pinned;
  await page.waitForTimeout(6000);
  check(pinned && (await state(page)).open, 'opened from the bell it stays (6 s later still open)');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.nt-card'));
  check(await page.evaluate(() => document.activeElement?.classList.contains('bell')), 'Esc returns focus to the bell');
  check((await page.getAttribute('.bell', 'aria-expanded')) === 'false', 'bell aria-expanded false when closed');
  const pulsed = await page.evaluate(() => 0);
  // click the bell again to close it
  await page.click('.bell'); await page.waitForSelector('.nt-card');
  await page.click('.bell'); await page.waitForFunction(() => !document.querySelector('.nt-card'));
  check(true, 'the bell toggles the card closed');
  // click away closes a pinned card
  await page.click('.bell'); await page.waitForSelector('.nt-card');
  await page.mouse.click(700, 500);
  await page.waitForFunction(() => !document.querySelector('.nt-card'));
  check(true, 'a click away closes it');
  // Tab into the card: bell, then the card's own buttons
  await page.evaluate(() => window.__notify.reset());
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__notify('moderate', 'Engine knocking', 'Ease off. Shift up.'));
  await page.waitForSelector('.nt-card');
  await page.focus('.bell');
  await page.keyboard.press('Tab');
  check(await page.evaluate(() => document.querySelector('.nt-card')?.contains(document.activeElement)), 'Tab from the bell goes into the card');
  const held = await page.evaluate(() => window.__notify.remaining());
  await page.waitForTimeout(1500);
  check(Math.abs(held - (await page.evaluate(() => window.__notify.remaining()))) < 80, 'focus in the card pauses the timer');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.nt-card'));
  check(await page.evaluate(() => document.activeElement?.classList.contains('bell')), 'Esc from inside the card returns focus to the bell');
  // a critical card
  await page.evaluate(() => window.__notify.reset());
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__notify('critical', 'Oil pressure lost', 'Stop. Switch off now.'));
  await page.waitForSelector('.nt-card');
  check((await card(page).getAttribute('role')) === 'alert', 'a critical card has role="alert"');
  check((await card(page).getAttribute('class')).includes('is-x'), 'a critical card opens expanded');
  check(await page.evaluate(() => !document.querySelector('.nt-card').contains(document.activeElement)), 'critical does not take focus either');
  check(page.errs.length === 0, `no page errors (${page.errs.join('; ')})`);
  await page.context().close();
}

// ---------------------------------------------------------------- 3. four alarms: +N, the list, each with its own Acknowledge
{
  const page = await open('', { alerts: FOUR });
  await page.waitForSelector('.nt-card');
  check((await page.textContent('.bell-badge')) === '4', 'the bell badge counts 4 open alarms');
  check((await page.textContent('.nt-chip')) === '+3', 'the chip reads +3');
  check((await page.locator('.nt-title').textContent()).startsWith('Puncture'), 'the card shows the worst one');
  // regression: a hover hint on Acknowledge must not make the next click count as a click away
  await page.click('.nt-chip');
  await page.waitForSelector('.nt-list');
  check((await page.locator('.nt-row').count()) === 3, 'the chip lists the other three');
  check((await page.locator(`.nt-row ${BTN}`).count()) === 3, 'each row has its own Acknowledge');
  const mainAck = await page.locator('.nt-card').getByRole('button', { name: /^acknowledge/i }).first().boundingBox();
  await page.mouse.move(mainAck.x + 20, mainAck.y + 10); await page.waitForTimeout(1200);       // long enough for its hint
  const rowAck = await page.locator(`.nt-row ${BTN}`).first().boundingBox();
  await page.mouse.move(rowAck.x + 10, rowAck.y + 8, { steps: 10 }); await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(400);
  check((await page.evaluate(() => window.__notify.state().open)), 'clicking a row right after hovering Acknowledge does not close the card');
  check((await page.textContent('.bell-badge')) === '3' && (await page.locator('.nt-row').count()) === 2, 'acknowledging a row drops it from the list and the badge');
  await page.locator('.nt-card').getByRole('button', { name: /^acknowledge/i }).first().click();
  await page.waitForFunction(() => !document.querySelector('.nt-card'));
  check((await page.textContent('.bell-badge')) === '2', 'acknowledging the main one folds the card; the badge counts 2');
  await page.click('.bell'); await page.waitForSelector('.nt-card');
  check((await page.locator('.nt-row').count()) === 1 && (await page.textContent('.nt-chip')) === '+1', 'the bell reopens it with the list of what is left');
  await page.context().close();
}

// a hint over a pinned card: clicking on it is not a click away
{
  const page = await open('', { alerts: [alert('critical', 'Rapid pressure loss - front-left tyre', ['Slow down and stop safely.'])] });
  await page.click('.bell'); await page.waitForTimeout(300);                       // pinned (it was peeking; the bell closed it)
  await page.waitForSelector('.nt-card').catch(() => {});
  if (!(await page.evaluate(() => window.__notify.state().open))) { await page.click('.bell'); await page.waitForSelector('.nt-card'); }
  await page.waitForTimeout(700);
  const g = await page.locator('.nt-card').getByRole('button', { name: /^guidance/i }).first().boundingBox();                // Guidance: its hint opens below it
  await page.mouse.move(g.x + 20, g.y + 10); await page.waitForSelector('.term-card.on');
  const t = await page.locator('.term-card.on').boundingBox();
  await page.mouse.move(t.x + 10, t.y + 10); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__notify.state().open), 'clicking on a hover hint does not close a pinned card');
  await page.context().close();
}

// ---------------------------------------------------------------- 4. escalation
{
  const page = await open();
  await page.evaluate(() => window.__notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'));
  await page.waitForSelector('.nt-card');
  await page.waitForFunction(() => !window.__notify.state().open, null, { timeout: 8000 });
  await page.evaluate(() => window.__notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'));
  await page.waitForTimeout(800);
  check(!(await state(page)).open, 'the same alarm again does not re-announce');
  await page.evaluate(() => window.__notify('critical', 'Low tyre · front-left', 'Inflate at the next stop.'));
  await page.waitForTimeout(500);
  const s = await state(page);
  check(s.open && s.expanded, 'warning -> critical re-announces, expanded');
  await page.context().close();
}

// ---------------------------------------------------------------- 5. no layout shift, reduced motion, ?nonotif
{
  const page = await open();
  await page.evaluate(() => { window.__cls = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__cls.push({ v: e.value, input: e.hadRecentInput, at: e.sources.map((x) => x.node?.className || x.node?.nodeName) }))).observe({ type: 'layout-shift' }); });   // every shift counts, even right after a click
  await page.evaluate(() => window.__notify('critical', 'Puncture · front-left tyre', 'Slow down. Stop safely.'));
  await page.waitForTimeout(1200);
  await page.click('.nt-head'); await page.waitForTimeout(400); await page.click('.nt-head'); await page.waitForTimeout(400);
  await page.mouse.move(700, 600); await page.waitForTimeout(300);
  await page.click('.bell'); await page.waitForTimeout(600);                      // closes it (pinned by the clicks)
  await page.click('.bell'); await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.nt-card'));
  const card = await page.evaluate(() => window.__cls.splice(0));
  check(card.length === 0, `layout shift while the card enters, resizes and folds: ${JSON.stringify(card)}`);
  await page.click('[data-island="rpm"] .island-pill'); await page.waitForTimeout(700);   // a real click: the pill row may move, that is the spec
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  const pill = await page.evaluate(() => window.__cls.splice(0));
  check(pill.filter((e) => !e.input).length === 0, `layout shift while a pill opens and closes, not caused by the click: ${JSON.stringify(pill)} (the click itself moves the row sideways, as the spec asks)`);
  await page.context().close();
}
{
  const page = await open('', { reduced: true });
  await page.evaluate(() => window.__notify('critical', 'Puncture · front-left tyre', 'Slow down. Stop safely.'));
  await page.waitForSelector('.nt-card');
  const a = await page.evaluate(() => document.querySelector('.nt-card').getAnimations({ subtree: true }).filter((x) => !x.animationName).map((x) => ({ d: x.effect.getTiming().duration, k: Object.keys(x.effect.getKeyframes()[0]).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).join() })));
  check(a.length >= 1 && a.every((x) => x.d === 120 && x.k === 'opacity'), `reduced motion: only 120 ms opacity fades, no scale or blur (${JSON.stringify(a)})`);
  await page.context().close();
}
{
  const page = await open('&nonotif');
  await page.evaluate(() => window.__notify('critical', 'Puncture · front-left tyre', 'Slow down. Stop safely.'));
  await page.waitForSelector('.nt-card');
  const n = await page.evaluate(() => document.querySelector('.nt-card').getAnimations({ subtree: true }).filter((a) => !a.animationName).length);
  check(n === 0, `?nonotif: the card shows with no animation (${n} running; the 1 Hz alarm flash is a CSS animation and is not counted)`);
  await page.context().close();
}

// ---------------------------------------------------------------- 6. the Diagnosis card's pair follows the card (§6)
{
  const knock = alert('warning', 'Engine knock (detonation)', ['Ease off. Shift up.'], 'Engine knocking under load. Model confidence 93%.');
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  if (THEME) await ctx.addInitScript((t) => { try { localStorage.setItem('ap-theme', t); } catch { /* */ } }, THEME);
  const page = await ctx.newPage(); page.setDefaultTimeout(30000);
  page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  await mockLive(page, { alerts: [knock] });
  await page.goto(`${BASE}/dashboard?page=signatures&nostage&intro=0&debug`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.lab-verdict');
  await page.waitForSelector('.nt-card');
  const pair = () => page.locator('.lab-verdict .row button').count();
  await page.waitForTimeout(400);
  check((await pair()) === 0, 'Diagnosis hides Acknowledge / Guidance while the card shows the same alarm');
  await page.waitForFunction(() => !document.querySelector('.nt-card'), null, { timeout: 12000 });
  await page.waitForTimeout(200);
  check((await pair()) === 2, 'Diagnosis shows its Acknowledge / Guidance again once the card has folded');
  await page.click('.bell'); await page.waitForSelector('.nt-card');
  check((await pair()) === 0, 'and hides them again when the bell brings the card back');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.nt-card'));
  check((await pair()) === 2, 'and shows them again after Esc');
  check(page.errs.length === 0, `no page errors on the Signature lab (${page.errs.join('; ')})`);
  await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);

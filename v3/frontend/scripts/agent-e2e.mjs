// Spec 5I §5 "scripted Q&A": the chat drawer against the mock model and fixture cars, in a real browser.
// Needs the agent dev server and Vite:
//   python -m backend.agent.devserver            (from v3/, port 8000, mock model)
//   npm run dev                                  (from v3/frontend/, port 5173)
//   node scripts/agent-e2e.mjs [screenshot dir]
// Checks: starters by state, streaming text, tool chips, highlight receipt and navigation, the confirm button (and that
// nothing is acknowledged before the click), Shift+Enter, the live region, the focus trap, Esc, the context view.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.AGENT_E2E_URL || 'http://localhost:5173';
const OUT = process.argv[2];
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (name) => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const kind = (k) => page.evaluate((k) => fetch('/api/dev/kind', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: k }) }), k);
const settled = () => page.waitForFunction(() => document.querySelector('.agent-a:last-child') && !document.querySelector('.agent-caret, .agent-chip.is-running, .agent-typing'));
const ask = async (q) => { await page.fill('.agent-input textarea', q); await page.keyboard.press('Enter'); await page.waitForTimeout(100); await settled(); };

try {
  await page.goto(`${BASE}/dashboard?nostage`, { waitUntil: 'domcontentloaded' });
  await kind('puncture');
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.click('button.ask-trigger[aria-label="Ask AutoPulse"]');
  await page.waitForSelector('.agent-starters button');
  assert.deepEqual(await page.$$eval('.agent-starters button', (b) => b.map((x) => x.textContent)),
    ['What does this alarm mean?', 'Is it safe to keep driving?', 'Show me where the problem is.']);
  await shot('1-starters-alarm');

  await page.click('text=Show me where the problem is.');
  await settled();
  assert.deepEqual(await page.$$eval('.agent-chip', (c) => c.map((x) => x.textContent)), ['Reading the alarms', 'Pointing at the part']);
  assert.ok((await page.$$eval('.agent-receipt', (r) => r.map((x) => x.textContent))).includes('Pointed at: front-left tyre'));
  assert.match(await page.textContent('.agent-a:last-child .agent-text'), /Slow down\. Stop safely\./);
  assert.match(await page.textContent('header, .crumbs, body'), /Health check/);
  await shot('2-highlight');

  await ask('Acknowledge it.');
  await page.waitForSelector('.agent-confirm');
  const badge = () => page.$$eval('.bell-badge', (b) => b.map((x) => x.textContent).join(''));
  assert.equal(await badge(), '1', 'nothing acknowledged before the click (the bell still counts the alarm)');
  await shot('3-confirm');
  await page.click('.agent-confirm .agent-btn.primary');
  await page.waitForTimeout(100);
  assert.equal(await badge(), '', 'the click acknowledges (it drops out of the bell)');
  assert.ok((await page.$$eval('.agent-receipt', (r) => r.map((x) => x.textContent))).includes('Acknowledged: Puncture · front-left tyre'));

  await page.fill('.agent-input textarea', 'Is it safe to keep driving?');
  await page.keyboard.press('Shift+Enter');
  assert.equal(await page.inputValue('.agent-input textarea'), 'Is it safe to keep driving?\n');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  await settled();
  assert.match(await page.textContent('.agent .sr-only'), /^No\. /);

  for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('.agent')), 'focus stays in the drawer');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  assert.equal(await page.$('.agent'), null);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Ask AutoPulse');

  await kind('healthy');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Control+k');
  await page.click('[aria-label="New chat"]');
  assert.deepEqual(await page.$$eval('.agent-starters button', (b) => b.map((x) => x.textContent)),
    ['Is my car OK?', 'What does the Speed map show?', 'What should I check before a long drive?']);
  await page.click('text=What does the Speed map show?');
  await settled();
  assert.ok((await page.$$eval('.agent-receipt', (r) => r.map((x) => x.textContent))).includes('Opened: Speed map'));
  await ask("What's this chart?");
  assert.match(await page.textContent('.agent-a:last-child .agent-text'), /^Speed map:/);
  await shot('4-speed-map');
  assert.deepEqual(errors, []);
  console.log('agent e2e: all checks passed');
} finally {
  await browser.close();
}

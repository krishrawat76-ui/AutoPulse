// End-to-end smoke test of the dashboard against a running stack (run.command 3 / run.bat 3: vehicle +
// dashboard API + Vite, already paired). Drives the installed Google Chrome with a fake microphone.
//   node e2e/smoke.mjs [--base http://localhost:5173] [--shots <dir>] [--only <regex>] [--size 1280x800] [--theme light]   (--only: just the steps it matches)
// Every step prints PASS / FAIL; the exit code is the number of failures. With --shots, every tab is also
// captured in both themes at 1440 x 900.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const SHOTS = arg('shots', null);
const ONLY = arg('only', null) && new RegExp(arg('only'), 'i');
const [VW, VH] = arg('size', '1440x900').split('x').map(Number);   // --size 1280x800: the smaller laptop window
const THEME = arg('theme', null);                                     // --theme light|dark (default: the app's own)
const HERE = dirname(fileURLToPath(import.meta.url));
const SAMPLE_WAV = join(HERE, '..', 'public', 'samples', 'misfire_072.wav');
const TABS = ['overview', 'check', 'drive', 'signatures', 'insights', 'evidence'];

let failures = 0;
async function step(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  const t0 = Date.now();
  try {
    const note = await fn();
    console.log(`PASS  ${name}${note ? ` · ${note}` : ''}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${name} · ${String(e.message || e).split('\n')[0]}`);
  }
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const api = (page, path, method = 'POST', timeout = 30000) =>
  page.waitForResponse((r) => r.url().includes(path) && r.request().method() === method, { timeout });

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, permissions: ['microphone'] });
if (THEME) await ctx.addInitScript((t) => { try { localStorage.setItem('ap-theme', t); } catch { /* */ } }, THEME);
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));

// count live frames on the one dashboard socket
const frames = [];
page.on('websocket', (ws) => {
  if (!ws.url().includes('/api/ws/live')) return;
  ws.on('framereceived', (f) => {
    try { const m = JSON.parse(f.payload); if (m.type === 'frame') frames.push(m); } catch { /* binary */ }
  });
});
const go = async (p) => { await page.goto(`${BASE}/dashboard?page=${p}`); await page.waitForTimeout(1500); };

await step('paired vehicle streams live frames (1 Hz)', async () => {
  await go('overview');
  const n0 = frames.length;
  await page.waitForTimeout(4200);
  const got = frames.slice(n0);
  ok(got.length >= 3, `only ${got.length} frames in 4.2 s`);
  ok(got.at(-1).row.clock > got[0].row.clock, 'row.clock did not advance');
  return `${got.length} frames, ${got.at(-1).vehicle.car_type} unit ${got.at(-1).vehicle.unit}`;
});

await step('Mark serviced posts /api/serviced', async () => {
  await go('overview');
  const res = api(page, '/api/serviced');
  await page.getByRole('button', { name: /mark serviced/i }).first().click();
  ok((await res).ok(), 'HTTP error');
});

await step('Health check runs all 8 checks', async () => {
  await go('check');
  await page.getByRole('button', { name: /scan again/i }).waitFor({ timeout: 8000 });
  const n = await page.locator('button.check').count();
  ok(n === 8, `${n} checks`);
  return `${n} checks`;
});

await step('Live drive chart moves', async () => {
  await go('drive');
  const path = page.locator('[data-spot="drive-chart"] svg path').first();
  await path.waitFor({ timeout: 5000 });
  const a = await page.locator('[data-spot="drive-chart"] svg').first().innerHTML();
  await page.waitForTimeout(2600);
  const b = await page.locator('[data-spot="drive-chart"] svg').first().innerHTML();
  ok(a !== b, 'chart did not change in 2.6 s');
});

await step('Signature lab · Live engine verdict + detectors', async () => {
  await go('signatures');
  await page.locator('[data-spot="sig-verdict"]').waitFor({ timeout: 8000 });
  const txt = await page.locator('[data-spot="sig-verdict"]').innerText();
  const det = await page.locator('.lab-detectors').innerText();       // v3: one panel; v4: verdict over the car, detectors beside it
  ok(/classifier/i.test(txt + det) && /deviation/i.test(txt + det), 'detectors missing');
  return txt.split('\n').filter(Boolean).slice(0, 2).join(' / ');
});

async function openAudio(which) {
  await go('signatures');
  await page.getByRole('tab', { name: /engine audio|stethoscope/i }).click();
  await page.getByRole('tab', { name: which === 'mic' ? /live microphone|listen/i : /clip|upload a clip/i }).first().click();
  await page.waitForTimeout(400);
}

for (const [id, label] of [['healthy_071', 'Healthy idle'], ['misfire_072', 'Misfire'], ['belt_issue_031', 'Belt squeal']]) {
  await step(`Engine audio · sample ${label} classifies`, async () => {
    await openAudio('clip');
    const res = api(page, '/api/classify-audio', 'POST', 60000);
    await page.getByRole('button', { name: label, exact: true }).click();
    const r = await res;
    ok(r.ok(), `HTTP ${r.status()}`);
    const body = await r.json();
    return `${id} → ${body.verdict}`;
  });
}

await step('Engine audio · upload classifies', async () => {
  await openAudio('clip');
  const res = api(page, '/api/classify-audio', 'POST', 60000);
  await page.locator('input[type="file"]').setInputFiles(SAMPLE_WAV);
  const r = await res;
  ok(r.ok(), `HTTP ${r.status()}`);
  return (await r.json()).verdict;
});

await step('Engine audio · live microphone classifies', async () => {
  await openAudio('mic');
  const res = api(page, '/api/live-audio/analyze', 'POST', 30000);
  await page.getByRole('button', { name: /start microphone|^listen$/i }).first().click();
  const r = await res;
  ok(r.ok(), `HTTP ${r.status()}`);
  await page.getByRole('button', { name: /stop microphone/i }).click().catch(() => {});
});

if (process.argv.includes('--v4')) {
  await step('The Stethoscope pill opens Stethoscope and listens', async () => {
    await go('overview');
    const res = api(page, '/api/live-audio/analyze', 'POST', 30000);
    await page.getByRole('button', { name: /^stethoscope$/i }).click();
    const r = await res;
    ok(r.ok(), `HTTP ${r.status()}`);
    ok(await page.getByRole('tab', { name: /stethoscope/i }).getAttribute('aria-selected') === 'true', 'Stethoscope tab not selected');
    await page.getByRole('button', { name: /stop microphone/i }).click().catch(() => {});
  });
}

await step('Vibration · live simulation streams', async () => {
  await go('insights');
  await page.getByRole('tab', { name: /vibration analysis/i }).click();
  await page.getByRole('tab', { name: /live simulation/i }).click();
  let n = 0;
  page.on('websocket', (ws) => { if (ws.url().includes('/api/vibration/live')) ws.on('framereceived', () => { n++; }); });
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: /^start/i }).first().click();
  await page.waitForTimeout(3000);
  ok(n > 2, `${n} vibration frames`);
  return `${n} frames`;
});

await step('Vibration · CSV analyze', async () => {
  await go('insights');
  await page.getByRole('tab', { name: /vibration analysis/i }).click();
  await page.getByRole('tab', { name: /recorded csv/i }).click();
  await page.getByRole('button', { name: /use synthetic sample/i }).click();
  const res = api(page, '/api/vibration/analyze', 'POST', 60000);
  await page.getByRole('button', { name: /analyse recording/i }).click();
  const r = await res;
  ok(r.ok(), `HTTP ${r.status()}`);
});

await step('Insights charts load', async () => {
  await go('insights');
  await page.locator('svg path').first().waitFor({ timeout: 15000 });
});

await step('Evidence tables load', async () => {
  await go('evidence');
  await page.locator('table').first().waitFor({ timeout: 15000 });
  return `${await page.locator('table').count()} tables`;
});

await step('Ask AutoPulse answers', async () => {
  // the 5I drawer: the local model when Ollama has one pulled, else the built-in offline answers (both must answer)
  await go('overview');
  await page.getByRole('button', { name: 'Ask AutoPulse' }).click();
  const box = page.getByRole('textbox', { name: 'Your question' });
  await box.fill('What is knock?');
  await box.press('Enter');
  const answer = page.locator('.agent-a .agent-text').first();
  await answer.waitFor({ timeout: 40000 });                                 // a cold model takes ~10 s for its first words
  await page.waitForFunction(() => !document.querySelector('.agent-a .agent-caret'), null, { timeout: 40000 });
  const text = (await answer.innerText()).trim();
  ok(text.length > 20, `answer too short: "${text}"`);
  const mode = await page.locator('.agent-mode').first().getAttribute('class').catch(() => '');
  await page.keyboard.press('Escape');
  return `${/is-model/.test(mode) ? 'model' : 'offline'}: ${text.slice(0, 60)}`;
});

await step('Health report opens', async () => {
  await go('overview');
  await page.getByRole('button', { name: 'Health report' }).click();
  await page.locator('[class*="rp-"]').first().waitFor({ timeout: 8000 });
});

if (SHOTS) {
  mkdirSync(SHOTS, { recursive: true });
  for (const theme of ['dark', 'light']) {
    await page.goto(`${BASE}/dashboard`);
    await page.evaluate((t) => localStorage.setItem('ap-theme', t), theme);
    for (const t of TABS) {
      await page.goto(`${BASE}/dashboard?page=${t}`);
      await page.waitForTimeout(3500);
      await page.screenshot({ path: join(SHOTS, `${t}-${theme}.png`) });
    }
  }
  console.log(`shots: ${SHOTS}`);
}

const errs = consoleErrors.filter((e) => !/favicon|ERR_ABORTED/.test(e));
console.log(errs.length ? `console errors (${errs.length}):\n  ${[...new Set(errs)].slice(0, 8).join('\n  ')}` : 'console errors: none');
await browser.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exit(failures);

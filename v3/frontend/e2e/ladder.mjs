// Severity-ladder spot check against the running stack: inject a fault on the local vehicle node, then read
// the Cockpit headline + score, the banner, the Health check, the report and the vehicle screen; they must agree.
//   node e2e/ladder.mjs [--base http://localhost:5173] [--vehicle http://127.0.0.1:8200]
// Repairs everything at the end. Exit code = number of failed expectations.
import { chromium } from 'playwright';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const VEH = arg('vehicle', 'http://127.0.0.1:8200');
const post = (path, body) => fetch(VEH + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const ONLY = arg('only', null);
const CASES_ALL = [
  { fault: 'knock', headline: 'Drive moderately', band: [41, 69], banner: /Engine knocking/, color: 'amber' },
  { fault: 'belt_squeal', headline: 'Service required', band: [70, 85], banner: /Belt squealing/, color: 'amber' },
  { fault: 'low_oil_pressure', headline: 'Stop safely', band: [0, 40], banner: /Oil pressure lost/, color: 'red', wait: 240000 },
  { fault: null, headline: 'All systems normal', band: [96, 100], banner: null },
];
const CASES = ONLY ? CASES_ALL.filter((c) => (c.fault ?? 'healthy') === ONLY) : CASES_ALL;

let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

await post('/api/control', { ignition: true });
for (const c of CASES) {
  await post('/api/repair', { fault: 'all' });
  if (c.fault) await post('/api/inject', { fault: c.fault });
  // engine faults need a few seconds of windows to be confirmed; hard limits need the oil to drain
  await page.goto(`${BASE}/dashboard?page=overview`);
  await page.waitForFunction((h) => document.querySelector('[data-spot="health-score"]')?.innerText.includes(h), c.headline, { timeout: c.wait ?? 60000 })
    .catch(() => {});
  const box = (await page.locator('[data-spot="health-score"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  const score = Number(box.match(/(\d{1,3})\s*\/\s*100|^(\d{1,3})/)?.slice(1).find(Boolean) ?? box.match(/\d{1,3}/)?.[0]);
  const name = c.fault ?? 'healthy';
  check(box.includes(c.headline), `${name}: Cockpit headline "${c.headline}" · got "${box.slice(0, 90)}"`);
  check(score >= c.band[0] && score <= c.band[1], `${name}: score ${score} in ${c.band.join('–')}`);
  const banner = await page.locator('.banner').innerText().catch(() => null);
  if (c.banner) check(banner && c.banner.test(banner), `${name}: banner "${banner?.split('\n')[0] ?? 'none'}"`);
  else check(!banner, `${name}: no banner`);

  await page.goto(`${BASE}/dashboard?page=check`);
  await page.getByRole('button', { name: /scan again/i }).waitFor({ timeout: 10000 }).catch(() => {});
  const ring = await page.locator('[data-spot="health-ring"]').innerText().catch(() => '');
  check(ring.includes(c.headline) && ring.includes(String(score)), `${name}: Health check shows ${score} + "${c.headline}"`);

  await page.goto(`${BASE}/dashboard?page=overview&report`);
  const rp = await page.locator('.rp-score').innerText({ timeout: 8000 }).catch(() => '');
  check(rp.includes(c.headline) && rp.includes(String(score)), `${name}: report shows ${score} + "${c.headline}"`);
}

await page.goto(`${BASE}/vehicle.html`);
await post('/api/inject', { fault: 'knock' });
await page.waitForTimeout(2500);
const knockBtn = await page.locator('button.fault.on').innerText().catch(() => '');
check(/knock/i.test(knockBtn), `vehicle screen: knock selected ("${knockBtn.trim()}")`);

await post('/api/repair', { fault: 'all' });
await browser.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
process.exit(failures);

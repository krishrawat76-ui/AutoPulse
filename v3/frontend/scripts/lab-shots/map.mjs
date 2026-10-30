// Shoot the Speed map: node map.mjs <tag> <theme> <W> <H> <healthy|knock|empty>
import { DIR, STATE, api, open } from './lib.mjs';
const [tag, theme = 'dark', W = '1440', H = '900', state = 'healthy'] = process.argv.slice(2);
api('/api/repair', { fault: 'all' });
if (state === 'knock') { api('/api/control', { rpm_override: 2000 }); api('/api/inject', { fault: 'knock' }); }
else api('/api/control', { rpm_override: state === 'healthy' ? 2000 : 0 });
const { browser, page, errs, loadMs } = await open({ theme, W: +W, H: +H, storage: state === 'empty' ? null : STATE });
try {
  if (state === 'knock') await page.waitForTimeout(18000);
  await page.locator('#lab-signals .lg-nav__label', { hasText: 'Speed map' }).first().click({ timeout: 30000 });
  await page.waitForSelector('#lab-signals .sm canvas', { timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.locator('#lab-signals').scrollIntoViewIfNeeded({ timeout: 30000 });
  await page.waitForTimeout(500);
  await page.locator('#lab-signals').screenshot({ path: `${DIR}/${tag}.png`, timeout: 30000 });
  console.log(tag, 'loaded', loadMs, 'ms | note:', JSON.stringify(await page.locator('.sm-note').allTextContents()), '| caption:', await page.locator('#lab-signals .chart-caption').innerText());
  console.log('outline boxes:', await page.locator('#lab-signals .sm svg rect[rx="3"]').count());
} catch (e) { console.log('TIMEOUT/ERROR:', String(e).slice(0, 220)); }
console.log('errors:', errs.slice(0, 3));
api('/api/control', { rpm_override: 0 });
api('/api/repair', { fault: 'all' });
await browser.close();

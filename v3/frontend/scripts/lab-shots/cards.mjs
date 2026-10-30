// Re-shoot the Spectrum card and the Detectors card: node cards.mjs <tag> <theme> <W> <H> <healthy|knock>
import { DIR, STATE, api, open } from './lib.mjs';
const [tag, theme = 'dark', W = '1440', H = '900', state = 'knock'] = process.argv.slice(2);
api('/api/repair', { fault: 'all' });
if (state === 'knock') api('/api/inject', { fault: 'knock' });
const { browser, page, errs, loadMs } = await open({ theme, W: +W, H: +H, storage: STATE });
try {
  if (state === 'knock') await page.waitForSelector('.why__row', { timeout: 30000 });
  else await page.waitForSelector('.ns-note', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.locator('.lab-detectors').screenshot({ path: `${DIR}/${tag}-detectors.png`, timeout: 30000 });
  await page.locator('.doorway').screenshot({ path: `${DIR}/${tag}-spectrum.png`, timeout: 30000 });
  await page.locator('.statusbar').screenshot({ path: `${DIR}/${tag}-bar.png`, timeout: 30000 });
  console.log(tag, 'loaded', loadMs, 'ms | why:', (await page.locator('.why').innerText()).replace(/\n+/g, ' | ').slice(0, 160));
} catch (e) { console.log('TIMEOUT/ERROR:', String(e).slice(0, 200)); }
console.log('errors:', errs.slice(0, 3));
api('/api/repair', { fault: 'all' });
await browser.close();

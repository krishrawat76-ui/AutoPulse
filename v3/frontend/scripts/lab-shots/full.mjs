// The full set for a step: node full.mjs <tag> [selector-to-crop ...]. Healthy, learning (fresh browser), then knock; both themes and sizes.
import { DIR, STATE, api, open } from './lib.mjs';
const tag = process.argv[2] || 'full';
const crops = process.argv.slice(3);
const combos = [['dark', 1440, 900], ['light', 1440, 900], ['dark', 1280, 800], ['light', 1280, 800]];
const log = [];
async function shoot(state, storage, wait) {
  for (const [theme, W, H] of combos) {
    const { browser, page, errs } = await open({ theme, W, H, storage });
    const name = `${tag}-${state}-${theme}-${W}`;
    try {
      if (wait) await page.waitForSelector(wait, { timeout: 30000 });
      await page.waitForTimeout(state === 'learning' ? 2500 : 1500);
      await page.screenshot({ path: `${DIR}/${name}.png`, timeout: 30000 });
      for (const [k, sel] of crops.entries()) await page.locator(sel).first().screenshot({ path: `${DIR}/${name}-crop${k}.png`, timeout: 30000 }).catch((e) => log.push(`${name} crop ${sel}: ${String(e).slice(0, 80)}`));
    } catch (e) { log.push(`${name}: TIMEOUT/ERROR ${String(e).slice(0, 120)}`); }
    if (errs.length) log.push(`${name} errors: ${errs.slice(0, 2).join(' | ')}`);
    await browser.close();
  }
}
api('/api/repair', { fault: 'all' });
await shoot('healthy', STATE, '.doorway .ns');
await shoot('learning', null, '.doorway .ns');
api('/api/inject', { fault: 'knock' });
await shoot('knock', STATE, '.why__row');
api('/api/repair', { fault: 'all' });
console.log(log.length ? log.join('\n') : 'all shots ok');

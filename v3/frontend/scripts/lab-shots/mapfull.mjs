// The full Step 3 set: node mapfull.mjs <tag>. Healthy, empty, then knock; both themes and sizes. Bounded by the caller.
import { DIR, STATE, api, open } from './lib.mjs';
const tag = process.argv[2] || 'm3';
const STATEK = STATE.replace('learned.json', 'learned-knock.json');
const combos = [['dark', 1440, 900], ['light', 1440, 900], ['dark', 1280, 800], ['light', 1280, 800]];
const log = [];
async function shoot(state, storage) {
  for (const [theme, W, H] of combos) {
    const { browser, page, errs } = await open({ theme, W, H, storage });
    const name = `${tag}-${state}-${theme}-${W}`;
    try {
      await page.locator('#lab-signals .lg-nav__label', { hasText: 'Speed map' }).first().click({ timeout: 30000 });
      await page.waitForSelector('#lab-signals .sm canvas', { timeout: 30000 });
      await page.locator('#lab-signals').scrollIntoViewIfNeeded({ timeout: 30000 });
      await page.waitForTimeout(1800);
      await page.locator('#lab-signals').screenshot({ path: `${DIR}/${name}.png`, timeout: 30000 });
      log.push(`${name}: note=${JSON.stringify(await page.locator('.sm-note').allTextContents())} boxes=${await page.locator('#lab-signals .sm svg rect[rx="3"]').count()}`);
    } catch (e) { log.push(`${name}: TIMEOUT/ERROR ${String(e).slice(0, 140)}`); }
    if (errs.length) log.push(`${name} errors: ${errs.slice(0, 2).join(' | ')}`);
    await browser.close();
  }
}
api('/api/repair', { fault: 'all' });
api('/api/control', { rpm_override: 2000 });
await shoot('healthy', STATE);
await shoot('empty', null);
api('/api/inject', { fault: 'knock' });
{ const { browser, ctx, page } = await open({ storage: STATE }); await page.waitForTimeout(20000); await ctx.storageState({ path: STATEK }); await browser.close(); }
await shoot('knock', STATEK);
api('/api/control', { rpm_override: 0 });
api('/api/repair', { fault: 'all' });
console.log(log.join('\n'));

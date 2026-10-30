// Learn this car's normal once (healthy, no 3-D stage) and save the browser state for the shot scripts.
import { STATE, api, open } from './lib.mjs';
api('/api/repair', { fault: 'all' });
const { browser, ctx, page, loadMs } = await open();
console.log('loaded in', loadMs, 'ms');
const t0 = Date.now();
let n = 0;
while (Date.now() - t0 < 85000) {
  await page.waitForTimeout(5000);
  n = await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('ap-lab:1:sedan/8') || 'null'); return o ? Math.max(0, ...Object.values(o.featBase).map((s) => s.n[0])) : 0; });
  if (n >= 14) break;
}
console.log('learned seconds:', n, 'after', Math.round((Date.now() - t0) / 1000), 's');
await page.evaluate(() => localStorage.setItem('ap-lab-why-open', '1'));
await ctx.storageState({ path: STATE });
await browser.close();

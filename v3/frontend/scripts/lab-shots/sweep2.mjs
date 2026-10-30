// Add more seconds to the saved Speed map: node sweep2.mjs <from> <to> <ms per 100 rpm>. Loads and re-saves STATE. Bounded by the caller.
import { STATE, api, open } from './lib.mjs';
const [from, to, ms] = process.argv.slice(2).map(Number);
api('/api/repair', { fault: 'all' });
api('/api/control', { rpm_override: from });
const { browser, ctx, page } = await open({ storage: STATE });
for (let rpm = from; rpm <= to; rpm += 100) { api('/api/control', { rpm_override: rpm }); await page.waitForTimeout(ms); }
api('/api/control', { rpm_override: 0 });
await page.waitForTimeout(6000);                                   // let the debounced save land
const rows = await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('ap-lab:1:sedan/8')); return Object.entries(o.speed.rows).map(([r, v]) => `${r}:${v.n}`).join(' '); });
await ctx.storageState({ path: STATE });
console.log('rows', rows);
await browser.close();

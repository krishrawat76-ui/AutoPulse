// Sweep the engine speed (rpm_override) while a no-stage page learns, then save the browser state. Hard stop from the caller.
import { STATE, api, open } from './lib.mjs';
api('/api/repair', { fault: 'all' });
api('/api/control', { ignition: true, mode: 'idle' });
api('/api/control', { rpm_override: 800 });
const { browser, ctx, page, loadMs } = await open();
console.log('loaded', loadMs, 'ms');
const t0 = Date.now();
for (let rpm = 800; rpm <= 3600; rpm += 100) {
  api('/api/control', { rpm_override: rpm });
  await page.waitForTimeout(3200);
}
api('/api/control', { rpm_override: 0 });
await page.evaluate(() => localStorage.setItem('ap-lab-why-open', '1'));
const info = await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('ap-lab:1:sedan/8') || 'null'); return o ? { rows: Object.keys(o.speed?.rows ?? {}).length, ctx: Object.entries(o.featBase).map(([k, v]) => `${k}:${v.n[0]}`).join(' ') } : null; });
console.log('swept in', Math.round((Date.now() - t0) / 1000), 's', JSON.stringify(info));
await ctx.storageState({ path: STATE });
await browser.close();

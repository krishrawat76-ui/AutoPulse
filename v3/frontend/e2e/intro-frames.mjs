// Frames of each launch-intro beat, on the intro's debug clock (stage.intro.debugT), so they show the intended
// moment however fast the machine renders:  node e2e/intro-frames.mjs <out dir> [dark|light] [full|short] [dpr]
// (B7: ?intro=full / ?intro=short force the version; DPR 2 shows whether edges are sharp)
import { chromium } from 'playwright';
const out = process.argv[2];
const theme = process.argv[3] || 'dark';
const mode = process.argv[4] || 'full';
const dpr = Number(process.argv[5] || 1);
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr });
const logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); }); page.on('pageerror', (e) => logs.push('pageerror ' + e));
await page.addInitScript((th) => {
  localStorage.setItem('ap-theme', th);
  window.__ev = [];
  const t0 = performance.now();
  const iv = setInterval(() => { const s = window.__stage; if (s?.intro && !s.intro.__w) { const e = s.intro.emit; s.intro.emit = (n) => { window.__ev.push([n, Math.round(performance.now() - t0)]); if (n === 'start') s.intro.debugT = 0; e(n); }; s.intro.__w = 1; } }, 2);
}, theme);
await page.goto(`http://localhost:5173/dashboard?intro=${mode}`);
await page.waitForFunction(() => window.__ev.some(([n]) => n === 'start'), null, { timeout: 20000 });
for (const t of mode === 'full' ? [0.0, 0.5, 1.1, 1.6, 2.4, 3.0, 3.9, 4.3, 4.7] : [0.0, 0.3, 0.6, 1.0]) {
  await page.evaluate((x) => { window.__stage.intro.debugT = x; }, t);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/${mode}-${theme}-${t.toFixed(1)}.png` });
}
await page.evaluate(() => { window.__stage.intro.debugT = undefined; });
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/${mode}-${theme}-end.png` });
console.log(JSON.stringify(await page.evaluate(() => window.__ev)));
console.log(logs.slice(0, 8).join('\n'));
await b.close();

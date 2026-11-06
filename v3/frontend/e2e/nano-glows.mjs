// Spec 5F: the two lamp glows on the paired car's own lamps (geometryOf(...).lamps), for every car.
//   node e2e/nano-glows.mjs [--car sedan ...] [--t 2.0] [--out ../docs/5f/nano-flip/glows]
// The flip frozen t real seconds after the roll-in stopped (the glows are on from their lamp cube's turn until the
// assemble), the glows' positions read from the scene and projected; a sheet with each glow ringed (or "no glow").
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', '../docs/5f/nano-flip/glows'));
const CARS = process.argv.includes('--car') ? process.argv.filter((_, i, a) => a[i - 1] === '--car') : ['coupe', 'sedan', 'suv', 'pickup', 'hatchback'];
const T = Number(arg('--t', 2.0));
const W = 1440, H = 900, ROLL_END = 4.7;
fs.mkdirSync(OUT, { recursive: true });
const b = await launchChromium();
const tiles = [], report = [];
for (const car of CARS) {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.routeWebSocket(/\/api\/ws\/live/, (ws) => { const s = ws.connectToServer(); s.onMessage((m) => ws.send(typeof m === 'string' ? m.replace(/"car_type"\s*:\s*"[a-z]+"/g, `"car_type":"${car}"`) : m)); ws.onMessage((m) => s.send(m)); });
  await page.goto('http://localhost:5173/dashboard?intro=ignition&lookdev=1&state=flip&ignRung=critical', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: '.ign-ui,.ign-front{opacity:0!important}' });
  await page.waitForFunction(() => window.__stage?.intro?.screen?.lamps?.length === 2 && window.__ignSeek && window.__stage.debug?.car(), null, { timeout: 120000 });
  await page.evaluate((x) => window.__ignSeek(x), ROLL_END + T);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await page.waitForTimeout(300);
  const glows = await page.evaluate(() => {
    const S = window.__stage, cam = S.debug.camera, out = [];
    S.scene.traverse((o) => {
      if (o.name !== 'ignition-lamp-glow') return;
      const v = o.position.clone().project(cam);
      out.push({ visible: o.visible, x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, pos: o.position.toArray().map((q) => +q.toFixed(3)) });
    });
    return { glows: out, lamps: S.debug.car().geo.lamps };
  });
  const shot = await page.screenshot();
  await ctx.close();
  const on = glows.glows.filter((g) => g.visible);
  report.push({ car, lamps: JSON.stringify(glows.lamps?.map((l) => l && l.map((q) => +q.toFixed(2)))), glowsOn: on.length, screen: on.map((g) => `${Math.round(g.x)},${Math.round(g.y)}`).join(' ') });
  const rings = on.map((g) => `<circle cx="${g.x}" cy="${g.y}" r="26" fill="none" stroke="#00ff88" stroke-width="3"/>`).join('');
  const label = `<text x="24" y="60" font-size="44" fill="#00ff88" font-family="sans-serif">${car}: ${on.length ? `${on.length} glow${on.length > 1 ? 's' : ''}` : 'no glow (no lamp meshes)'}</text>`;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${rings}${label}</svg>`);
  const marked = await sharp(shot).composite([{ input: svg }]).png().toBuffer();
  fs.writeFileSync(path.join(OUT, `glows-${car}.png`), marked);
  tiles.push(await sharp(marked).extract({ left: 160, top: 120, width: 1120, height: 660 }).resize(560, 330).png().toBuffer());
}
await sharp({ create: { width: 560 * 3, height: 330 * 2, channels: 3, background: '#000' } })
  .composite(tiles.map((t, i) => ({ input: t, left: (i % 3) * 560, top: Math.floor(i / 3) * 330 }))).png().toFile(path.join(OUT, 'glows-sheet.png'));
console.table(report);
await b.close();

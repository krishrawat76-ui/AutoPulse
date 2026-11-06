// Spec 5B C4 / C2c checks on Signature lab › Live engine, against the running stack (vehicle streaming):
//   node e2e/layout-check.mjs <out dir> [--base http://localhost:5173]
// At 1280 x 800 and 1440 x 900, in both themes:
// - a screenshot of the first screen (the headline glow over the car)
// - nothing overlapping: the cards, the pin chips and the headline block never cover one another
// - the headline glow: the headline and its sub-line keep 4.5:1 over 95 % of the pixels behind their letters, the worst pixel
//   reported too (letters found by hiding the text: the pixels that change)
// Exit code = number of failures.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';

const out = process.argv[2];
if (!out) { console.error('usage: node e2e/layout-check.mjs <out dir>'); process.exit(2); }
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const QS = arg('qs', '');                 // e.g. --qs '&nostage': no 3-D stage (for machines without a GPU)
mkdirSync(out, { recursive: true });

let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };
const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rgb = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);

const browser = await launchChromium({ args: ['--enable-unsafe-swiftshader'] });
for (const [W, H] of [[1280, 800], [1440, 900]]) {
  for (const theme of ['dark', 'light']) {
    const tag = `${W}x${H} ${theme}`;
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.addInitScript((t) => localStorage.setItem('ap-theme', t), theme);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/dashboard?page=signatures${QS}`);
    await page.waitForSelector('.lh-head .headline', { timeout: 30000 });
    await page.waitForTimeout(5000);
    await page.screenshot({ path: join(out, `signatures-${W}x${H}-${theme}.png`) });

    // overlaps between the first screen's blocks (each pair once; nested elements are not overlaps)
    const overlaps = await page.evaluate(() => {
      const els = [...document.querySelectorAll('.lh-side, .lh-head .lab-verdict, .lh-det, .car-chip, .doorway:not(.hidden), .lh-votes')]
        .filter((e) => e.getBoundingClientRect().width > 0);
      const name = (e) => e.className.toString().split(' ')[0] + (e.textContent ? ` "${e.textContent.trim().slice(0, 18)}"` : '');
      const out = [];
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
        const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
        if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) out.push(`${name(els[i])} × ${name(els[j])}`);
      }
      return out;
    });
    check(overlaps.length === 0, `${tag}: no overlapping blocks${overlaps.length ? ` · ${overlaps.join('; ')}` : ''}`);

    // text clipped inside its own box (an ellipsis on a one-line Why row, or a Detectors Why? row, is by design, so those are left out)
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.lh *, .lab-below *')]
      .filter((e) => !e.closest('.lab-why__row, .why__row, svg, .votes') && e.children.length === 0 && e.textContent.trim()
        && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible')
      .map((e) => `"${e.textContent.trim().slice(0, 30)}"`));
    check(clipped.length === 0, `${tag}: no clipped text${clipped.length ? ` · ${clipped.join(', ')}` : ''}`);

    // the glow: worst background pixel behind the headline and the sub-line, the text hidden
    const boxes = await page.evaluate(() => ['.lh-head .headline', '.lh-head .evidence'].map((s) => {
      const e = document.querySelector(s);
      const r = e.getBoundingClientRect();
      return { s, x: r.left, y: r.top, w: r.width, h: r.height, color: getComputedStyle(e).color };
    }));
    // two captures a frame apart: with the text, and with the text hidden. The pixels that differ are the letters;
    // the hidden capture gives what is behind them (the glow over the car)
    const withText = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer();
    await page.addStyleTag({ content: '.lh-head .headline, .lh-head .evidence, .lh-head .evidence * { color: transparent !important; text-decoration-color: transparent !important; }' });
    await page.waitForTimeout(60);
    const shot = await page.screenshot();
    const img = sharp(shot);
    const { width } = await img.metadata();
    const raw = await img.removeAlpha().raw().toBuffer();
    const dpr = width / W;
    for (const b of boxes) {
      const fg = rgb(b.color);
      const rs = [];
      for (let y = Math.round(b.y * dpr); y < (b.y + b.h) * dpr; y += 2) {
        for (let x = Math.round(b.x * dpr); x < (b.x + b.w) * dpr; x += 2) {
          const k = (y * width + x) * 3;
          const glyph = Math.abs(withText[k] - raw[k]) + Math.abs(withText[k + 1] - raw[k + 1]) + Math.abs(withText[k + 2] - raw[k + 2]) > 60;
          if (glyph) rs.push(ratio(fg, [raw[k], raw[k + 1], raw[k + 2]]));
        }
      }
      rs.sort((p, q) => p - q);
      // the wireframe car's hairlines cross the letters: the worst single pixel is reported, the check is that 95 % of
      // the pixels behind the letters keep 4.5:1 (the glow has to carry the body of the car, not every 1 px line)
      const p5 = rs[Math.floor(rs.length * 0.05)];
      check(p5 >= 4.5, `${tag}: ${b.s} keeps ${p5.toFixed(2)}:1 over 95 % of the pixels behind its letters (worst pixel ${rs[0].toFixed(2)}:1)`);
    }
    await ctx.close();
  }
}
await browser.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures);

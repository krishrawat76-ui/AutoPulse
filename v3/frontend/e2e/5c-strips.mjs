// Spec 5C §7: frame strips of the new motion, written to docs/5c/. Each frame re-runs the animation and freezes every
// running animation at that time, so a strip shows the motion exactly. The live socket is mocked (mock-live.mjs).
//   PW_CHROMIUM=/opt/pw-browsers/chromium timeout 120 node e2e/5c-strips.mjs [--theme dark|light] [--out ../docs/5c]
// notify-enter-<theme>.png  the notification card at 0, 60, 120, 200, 300, 450 ms (grows out of the bell)
// notify-morph-<in|out>-<theme>.png  close-ups around the bell: the container is the button's box at the bell and morphs into the card, and back
// notify-compare-<enter|exit>-<theme>.png  the same, over the iPad reference strips
// notify-exit-<theme>.png   and folding back into it at 0, 90, 180, 270, 360, 450 ms (the exit is the enter played backwards)
// island-<id>-<theme>.png   a header pill expanding at 0, 80, 160, 240, 360 ms (the row: the neighbours moving)
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const THEME = arg('theme', 'dark');
const OUT = arg('out', fileURLToPath(new URL('../../docs/5c/', import.meta.url)));
const BASE = arg('base', 'http://localhost:5173');
mkdirSync(OUT, { recursive: true });

const browser = await launchChromium();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript((t) => localStorage.setItem('ap-theme', t), THEME);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
await mockLive(page);
await page.goto(`${BASE}/dashboard?page=overview&nostage&intro=0&debug`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.bell');
await page.waitForTimeout(2500);

const BG = THEME === 'dark' ? '#000' : '#fff', FG = THEME === 'dark' ? '#ccc' : '#333';
const label = (t) => Buffer.from(`<svg width="300" height="30"><text x="10" y="22" font-family="monospace" font-size="18" fill="${FG}">${t} ms</text></svg>`);

async function tile(t, clip) {
  const png = await page.screenshot({ clip });
  return sharp(png).extend({ top: 30, background: BG }).composite([{ input: label(t), top: 0, left: 0 }]).png().toBuffer();
}
async function sheet(name, tiles, cols) {
  const m = await sharp(tiles[0]).metadata();
  const rows = Math.ceil(tiles.length / cols);
  await sharp({ create: { width: m.width * cols + (cols - 1) * 4, height: m.height * rows + (rows - 1) * 4, channels: 3, background: '#888' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * (m.width + 4), top: Math.floor(i / cols) * (m.height + 4) }))).png().toFile(join(OUT, name));
  console.log(name);
}
const settle = () => page.evaluate(() => { window.__notifySeek(null); window.__notify.reset(); }).then(() => page.waitForFunction(() => !document.querySelector('.nt-card'))).then(() => page.waitForTimeout(500));
const hasAnims = () => page.waitForFunction(() => (document.querySelector('.nt-card')?.getAnimations().length ?? 0) > 0);

// ---- notification card: enter
const NOTIFY_CLIP = { x: 560, y: 0, width: 880, height: 190 };
{
  const tiles = [];
  for (const t of [0, 60, 120, 200, 300, 450]) {
    await settle();
    await page.evaluate(() => window.__notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'));
    await hasAnims();
    await page.evaluate((ms) => window.__notifySeek(ms), t);
    await page.waitForTimeout(120);
    tiles.push(await tile(t, NOTIFY_CLIP));
  }
  await sheet(`notify-enter-${THEME}.png`, tiles, 3);
}
// ---- notification card: exit (from a settled card, folding into the bell)
{
  const tiles = [];
  for (const t of [0, 90, 180, 270, 360, 450]) {
    await settle();
    await page.evaluate(() => window.__notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'));
    await page.waitForSelector('.nt-card');
    await page.waitForTimeout(800);                       // the enter is over; the 5 s peek is still running
    await page.evaluate(() => window.__notify.close());
    await hasAnims();
    await page.evaluate((ms) => window.__notifySeek(ms), t);
    await page.waitForTimeout(120);
    tiles.push(await tile(t, NOTIFY_CLIP));
  }
  await sheet(`notify-exit-${THEME}.png`, tiles, 3);
}
await settle();

// ---- close-ups of the morph around the bell: the container is the button's box at the bell and grows into the card (and back)
const MORPH_CLIP = { x: 940, y: 0, width: 500, height: 150 };
{
  const tiles = [];
  for (const t of [0, 20, 40, 60, 90, 120, 160, 200]) {
    await settle();
    await page.evaluate(() => window.__notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'));
    await hasAnims();
    await page.evaluate((ms) => window.__notifySeek(ms), t);
    await page.waitForTimeout(100);
    tiles.push(await tile(t, MORPH_CLIP));
  }
  await sheet(`notify-morph-in-${THEME}.png`, tiles, 2);
  const out = [];
  for (const t of [240, 300, 340, 380, 410, 430, 445, 450]) {
    await settle();
    await page.evaluate(() => window.__notify('critical', 'Puncture · front-left tyre', 'Slow down. Stop safely.'));
    await page.waitForSelector('.nt-card'); await page.waitForTimeout(800);
    await page.evaluate(() => window.__notify.close());
    await hasAnims();
    await page.evaluate((ms) => window.__notifySeek(ms), t);
    await page.waitForTimeout(100);
    out.push(await tile(t, MORPH_CLIP));
  }
  await sheet(`notify-morph-out-${THEME}.png`, out, 2);
}
await settle();

// ---- side by side with the iPad references (docs/5c/ref-5h-01-ipad-enter.png, ref-5h-02-ipad-exit.png)
for (const [kind, ref] of [['enter', 'ref-5h-01-ipad-enter.png'], ['exit', 'ref-5h-02-ipad-exit.png']]) {
  try {
    const ours = await sharp(join(OUT, `notify-${kind}-${THEME}.png`)).metadata();
    const refPng = await sharp(fileURLToPath(new URL(`../../docs/5c/${ref}`, import.meta.url))).resize({ width: ours.width }).png().toBuffer();
    const rm = await sharp(refPng).metadata();
    const bar = (t) => sharp({ create: { width: ours.width, height: 30, channels: 3, background: '#222' } })
      .composite([{ input: Buffer.from(`<svg width="900" height="30"><text x="10" y="21" font-family="monospace" font-size="16" fill="#fff">${t}</text></svg>`), top: 0, left: 0 }]).png().toBuffer();
    await sharp({ create: { width: ours.width, height: ours.height + rm.height + 60 + 8, channels: 3, background: '#888' } }).composite([
      { input: await bar(`ours (${THEME}): ${kind}`), top: 0, left: 0 }, { input: join(OUT, `notify-${kind}-${THEME}.png`), top: 30, left: 0 },
      { input: await bar(`iPad reference: ${kind}`), top: ours.height + 38, left: 0 }, { input: refPng, top: ours.height + 68, left: 0 },
    ]).png().toFile(join(OUT, `notify-compare-${kind}-${THEME}.png`));
    console.log(`notify-compare-${kind}-${THEME}.png`);
  } catch (e) { console.log(`compare ${kind}: ${e.message}`); }
}

// ---- island pills: opening, with the neighbours moving
for (const id of ['rpm', 'state', 'dev']) {
  if (!(await page.evaluate((i) => !!document.querySelector(`[data-island="${i}"]`), id))) { console.log(`island ${id}: not on screen`); continue; }
  const tiles = [];
  for (const t of [0, 80, 160, 240, 360]) {
    await page.evaluate(() => window.__island.close()); await page.waitForTimeout(900);
    await page.evaluate((i) => {
      window.__island.open(i);
    }, id);
    await page.waitForFunction(() => document.querySelector('.island-card .island-bg')?.getAnimations().length > 0);
    await page.evaluate((ms) => { for (const a of document.getAnimations()) { if (a.animationName !== undefined || a.transitionProperty !== undefined) continue; a.pause(); a.currentTime = ms; } }, t);
    await page.waitForTimeout(100);
    tiles.push(await tile(t, { x: 80, y: 0, width: 960, height: 210 }));
  }
  await sheet(`island-${id}-${THEME}.png`, tiles, 1);
}
await browser.close();
process.exit(0);   // closing the browser can hang on this machine; the files are written

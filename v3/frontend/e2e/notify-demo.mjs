// A short screen recording of the notification card (spec 5C §5 / 5H): peek and fold, hover to pause, the bell, escalation,
// four alarms with the +N list, Acknowledge. Mocked live feed; a cursor dot and captions are drawn into the page.
//   PW_CHROMIUM=/opt/pw-browsers/chromium timeout 120 node e2e/notify-demo.mjs [--out /path/to/dir] [--theme dark|light]
import { mkdirSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { launchChromium } from './browser.mjs';
import { mockLive, FOUR } from './mock-live.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', '.'); const THEME = arg('theme', 'dark'); const BASE = arg('base', 'http://localhost:5173');
mkdirSync(OUT, { recursive: true });
const W = 1280, H = 800;
const browser = await launchChromium();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } } });
await ctx.addInitScript((t) => {
  localStorage.setItem('ap-theme', t);
  addEventListener('DOMContentLoaded', () => {
    const dot = Object.assign(document.createElement('div'), { id: 'demo-cursor' });
    dot.style.cssText = 'position:fixed;z-index:99999;left:-50px;top:-50px;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(255,255,255,.85);border:2px solid #111;box-shadow:0 0 0 2px rgba(255,255,255,.5);pointer-events:none;transition:transform .08s';
    const cap = Object.assign(document.createElement('div'), { id: 'demo-caption' });
    cap.style.cssText = 'position:fixed;z-index:99998;left:50%;bottom:22px;transform:translateX(-50%);padding:10px 18px;border-radius:12px;background:rgba(0,0,0,.78);color:#fff;font:500 15px system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .25s;white-space:nowrap';
    document.body.append(dot, cap);
    addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => { dot.style.transform = 'scale(.7)'; }, true);
    addEventListener('mouseup', () => { dot.style.transform = ''; }, true);
  });
}, THEME);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const mock = await mockLive(page);
await page.goto(`${BASE}/dashboard?page=overview&nostage&intro=0&debug`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.bell');
const say = (t) => page.evaluate((s) => { const c = document.getElementById('demo-caption'); c.textContent = s; c.style.opacity = s ? 1 : 0; }, t);
const bellPos = async () => { const b = await page.locator('.bell').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const closed = () => page.waitForFunction(() => !document.querySelector('.nt-card'));

await page.mouse.move(640, 500);
await page.waitForTimeout(2500);

await say('A warning arrives: the card grows out of the bell, compact');
await page.evaluate(() => window.__notify('warning', 'Low tyre · front-left', 'Inflate at the next stop.'));
await page.waitForSelector('.nt-card'); await page.waitForTimeout(1200);
await say('Hover: it expands, and its 3.5 s timer pauses');
const b = await page.locator('.nt-card').boundingBox();
await page.mouse.move(b.x + 80, b.y + 20, { steps: 25 });
await page.waitForTimeout(3500);
await say('Move away: the timer resumes where it stopped');
await page.mouse.move(640, 520, { steps: 25 });
await closed(); await say('It folds back into the bell, which keeps the badge');
await page.waitForTimeout(1800);

await say('Click the bell: it opens again and stays (focus moves in)');
let p = await bellPos(); await page.mouse.move(p.x, p.y, { steps: 30 }); await page.waitForTimeout(400);
await page.mouse.down(); await page.mouse.up();
await page.waitForSelector('.nt-card'); await page.waitForTimeout(3500);
await say('Esc folds it and puts focus back on the bell');
await page.keyboard.press('Escape'); await closed(); await page.waitForTimeout(1800);

await say('The same alarm gets worse: warning to critical re-announces');
await page.evaluate(() => window.__notify('critical', 'Low tyre · front-left', 'Inflate at the next stop.'));
await page.waitForSelector('.nt-card'); await page.waitForTimeout(2500);
await say('Critical opens expanded and peeks 5 s');
await closed(); await page.waitForTimeout(1500);

await say('Four alarms at once: the worst one, and a +3 chip');
await page.evaluate(() => window.__notify.reset());
await page.waitForTimeout(800);
mock.alerts = FOUR; mock.push();
await page.waitForSelector('.nt-card'); await page.waitForTimeout(2200);
const chip = await page.locator('.nt-chip').boundingBox();
await page.mouse.move(chip.x + chip.width / 2, chip.y + chip.height / 2, { steps: 30 }); await page.waitForTimeout(300);
await say('The chip lists the others, each with its own Acknowledge');
await page.mouse.down(); await page.mouse.up(); await page.waitForSelector('.nt-list'); await page.waitForTimeout(2500);
const ack = await page.locator('.nt-row .btn').first().boundingBox();
await page.mouse.move(ack.x + ack.width / 2, ack.y + ack.height / 2, { steps: 25 }); await page.waitForTimeout(300);
await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(1800);
await say('Acknowledge the main one: the card folds, the badge counts what is left');
const main = await page.locator('.nt-card .btn.primary').boundingBox();
await page.mouse.move(main.x + main.width / 2, main.y + main.height / 2, { steps: 25 }); await page.waitForTimeout(300);
await page.mouse.down(); await page.mouse.up();
await closed(); await page.waitForTimeout(2500);
await say('');
await page.waitForTimeout(600);

const video = page.video();
await Promise.race([ctx.close(), new Promise((r) => setTimeout(r, 20000))]);
const path = await Promise.race([video.path(), new Promise((r) => setTimeout(() => r(null), 5000))]);
console.log('video:', path, path && existsSync(path));
if (path && existsSync(path)) renameSync(path, join(OUT, `notify-demo-${THEME}.webm`));
process.exit(0);

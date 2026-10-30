// Shared helpers for the bounded screenshot scripts: every Playwright wait is capped at 30 s; nothing retries.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchChromium } from '../../e2e/browser.mjs';
const HERE = fileURLToPath(new URL('.', import.meta.url));
export const DIR = process.env.SHOTS_DIR || `${HERE}out`;                  // screenshots go here (git-ignored)
export const STATE = `${HERE}learned.json`;                                // a browser state with this car's normal and a swept Speed map
mkdirSync(DIR, { recursive: true });
export const api = (path, body) => execFileSync('curl', ['-s', '-m', '5', '-X', 'POST', `localhost:8200${path}`, '-H', 'content-type: application/json', '-d', JSON.stringify(body)]).toString();
export async function open({ theme = 'dark', W = 1440, H = 900, storage = null, qs = '' } = {}) {
  const browser = await launchChromium({ args: ['--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, ...(storage ? { storageState: storage } : {}) });
  await ctx.addInitScript((t) => localStorage.setItem('ap-theme', t), theme);
  ctx.setDefaultTimeout(30000);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:5173/dashboard?page=signatures&nostage${qs}`, { timeout: 30000 });
  await page.waitForSelector('.lh-head .headline', { timeout: 30000 });
  return { browser, ctx, page, errs, loadMs: Date.now() - t0 };
}

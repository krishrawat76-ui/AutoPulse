// A minimal WebDriver client for real Safari (spec 5B: the black boxes only happen in WebKit). Needs Safari's
// Develop › Allow Remote Automation and `sudo safaridriver --enable` once, then `safaridriver -p 4445` running.
//   const s = await Safari.open({ port: 4445 }); await s.go(url); await s.exec('return 1'); await s.quit();
// capture(): Safari's composited window (macOS screencapture of that one window, by id), cropped to the viewport:
// what WebKit's compositor actually shows, artefacts included, and nothing of any other window.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export class Safari {
  static async open({ port = 4445, viewport = [1440, 900] } = {}) {
    const s = new Safari(`http://localhost:${port}`);
    const r = await s.req('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
    s.id = r.sessionId ?? r.value?.sessionId;
    await s.setViewport(...viewport);
    return s;
  }

  constructor(base) { this.base = base; this.id = null; }

  async req(method, path, body) {
    const r = await fetch(this.base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j.value ?? j).slice(0, 300)}`);
    return j;
  }
  s(path) { return `/session/${this.id}${path}`; }

  async go(url) { await this.req('POST', this.s('/url'), { url }); }
  async exec(script, args = []) { return (await this.req('POST', this.s('/execute/sync'), { script, args })).value; }
  async execAsync(script, args = []) { return (await this.req('POST', this.s('/execute/async'), { script, args })).value; }
  async rect() { return (await this.req('GET', this.s('/window/rect'))).value; }
  async setRect(r) { return (await this.req('POST', this.s('/window/rect'), r)).value; }

  /** Size the window so the page's viewport (innerWidth x innerHeight) is exactly w x h. */
  async setViewport(w, h) {
    await this.setRect({ x: 0, y: 25, width: w, height: h + 100 });
    for (let k = 0; k < 3; k++) {
      const v = await this.exec('return [innerWidth, innerHeight]').catch(() => null);
      const r = await this.rect();
      if (!v) break;
      if (v[0] === w && v[1] === h) break;
      await this.setRect({ x: r.x, y: r.y, width: r.width + (w - v[0]), height: r.height + (h - v[1]) });
    }
  }

  /** The page as WebDriver renders it (a fresh snapshot: compositor artefacts may not show). PNG buffer. */
  async snapshot() { return Buffer.from((await this.req('GET', this.s('/screenshot'))).value, 'base64'); }

  /** The automation window's CGWindowID (matched by its bounds). */
  async windowId() {
    const r = await this.rect();
    const out = execFileSync('swift', [fileURLToPath(new URL('./safari-windows.swift', import.meta.url))], { encoding: 'utf8' });
    const row = out.split('\n').map((l) => l.trim().split(/\s+/)).find((p) => p.length >= 5
      && Math.round(+p[p.length - 3]) === r.width && Math.round(+p[p.length - 2]) === r.height && Math.round(+p[p.length - 4]) === r.y);
    this.win = row?.[0] ?? null;
    return this.win;
  }

  /** The composited viewport, as a PNG buffer at the display's scale (the toolbar cropped off). */
  async capture(file = `/tmp/ap-safari-${process.pid}.png`) {
    if (!this.win) await this.windowId();
    if (!this.chrome) {
      const [oh, ih] = await this.exec('return [outerHeight, innerHeight]');
      this.chrome = oh - ih;
    }
    execFileSync('screencapture', ['-x', '-o', '-l', this.win, file]);
    const img = sharp(readFileSync(file));
    rmSync(file, { force: true });
    const { width, height } = await img.metadata();
    const k = width / (await this.exec('return outerWidth'));
    const top = Math.round(this.chrome * k);
    return img.extract({ left: 0, top, width, height: height - top }).png().toBuffer();
  }

  async actions(list) { await this.req('POST', this.s('/actions'), { actions: list }); }
  async move(x, y) { await this.actions([{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), duration: 0 }] }]); }
  async wheel(x, y, dy) { await this.actions([{ type: 'wheel', id: 'wheel', actions: [{ type: 'scroll', x: Math.round(x), y: Math.round(y), deltaX: 0, deltaY: Math.round(dy), duration: 60 }] }]); }
  async quit() { if (this.id) await this.req('DELETE', this.s('')).catch(() => {}); this.id = null; }
}

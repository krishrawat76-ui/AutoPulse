// Spec 5M step 4: which React components render, and how often, over a window of live data (dev server: names intact).
// A stand-in for the React DevTools hook counts every fiber that did work (PerformedWork) in each commit.
//   node e2e/render-count.mjs [--base http://localhost:5173] [--page overview] [--secs 10] [--top 25]
import { launchChromium } from './browser.mjs';
import { mockLive } from './mock-live.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const BASE = arg('base', 'http://localhost:5173');
const PAGE = arg('page', 'overview');
const SECS = Number(arg('secs', 10));
const TOP = Number(arg('top', 25));

const browser = await launchChromium({ headless: false, args: ['--disable-backgrounding-occluded-windows'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => {
  const counts = new Map(), origins = new Map(); let commits = 0; let on = false;
  const nameOf = (f) => { let t = f.type; if (!t) return null; if (t.type) t = t.type; if (t.render) t = t.render;
    return typeof t === 'function' ? (t.displayName || t.name || 'anon') : null; };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, isDisabled: false, renderers: new Map(), checkDCE() {},
    inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, setStrictMode() {},
    onCommitFiberRoot(_id, root) {
      if (!on) return;
      commits++;
      // React DevTools' rule: a subtree whose child pointer is the same as last commit's was skipped (its fibers keep
      // stale flags); otherwise a component rendered if it did work (PerformedWork) or just mounted
      const walk = (next, prev, above) => {
        const comp = typeof next.type !== 'string' && !!nameOf(next);
        const did = comp && (!prev || (next.flags & 1));
        if (did) {
          const n = nameOf(next);
          counts.set(n, (counts.get(n) ?? 0) + 1);
          if (!above) origins.set(n, (origins.get(n) ?? 0) + 1);       // where this render started (a state or store change)
        }
        if (prev && next.child === prev.child) return;
        for (let c = next.child; c; c = c.sibling) walk(c, prev ? c.alternate : null, comp ? !!did : above);
      };
      walk(root.current, root.current.alternate, false);
    },
  };
  window.__renders = { start() { counts.clear(); origins.clear(); commits = 0; on = true; }, stop() { on = false; return { commits, counts: [...counts], origins: [...origins] }; } };
});
const p = await ctx.newPage();
await mockLive(p, {});
await p.goto(`${BASE}/dashboard.html?page=${PAGE}&intro=0&debug`);
await p.waitForFunction(() => window.__apTiming?.full, null, { timeout: 40000 }).catch(() => {});
await p.waitForTimeout(3000);
await p.evaluate(() => window.__renders.start());
await p.waitForTimeout(SECS * 1000);
const r = await p.evaluate(() => window.__renders.stop());
const total = r.counts.reduce((a, [, n]) => a + n, 0);
console.log(`${BASE} · ${PAGE} · ${SECS} s: ${r.commits} commits, ${total} component renders (${(total / SECS).toFixed(0)}/s)`);
for (const [n, c] of r.counts.sort((a, b) => b[1] - a[1]).slice(0, TOP)) console.log(`  ${String(c).padStart(5)}  ${n}`);
console.log('  where renders start (component: times):');
for (const [n, c] of r.origins.sort((a, b) => b[1] - a[1]).slice(0, TOP)) console.log(`  ${String(c).padStart(5)}  ${n}`);
await browser.close();
process.exit(0);

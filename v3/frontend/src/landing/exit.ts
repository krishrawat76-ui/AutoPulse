// "Launch dashboard" from anywhere on the landing (TorqueTwin v4, spec 02 §1 and §1.5): lock the page where it
// is, collapse the particles into two dots (or, without WebGL motion, fade every layer to black while two CSS
// dots fade in), write the hand-off record, then open /dashboard?intro=1. Modified clicks (cmd, ctrl, shift,
// middle) keep the browser's own behaviour: that tab opens the dashboard without an intro.
import type { Experience } from '../experience/Experience';
import { HANDOFF, handoffDots } from '../content/handoff';

type GetEngine = () => Experience | null;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let busy = false;
let launchedAt = 0;

function dotsLayer(dots: [number, number][]) {
  const el = document.createElement('div');
  el.className = 'tt-exit-dots';
  el.setAttribute('aria-hidden', 'true');
  for (const [x, y] of dots) {
    const i = document.createElement('i');
    i.style.left = `${x}px`;
    i.style.top = `${y}px`;
    el.appendChild(i);
  }
  document.body.appendChild(el);
  return el;
}

/** Undo everything the exit did: Back to a page that the browser kept in its back/forward cache. */
function reset(getEngine: GetEngine) {
  busy = false;
  document.documentElement.classList.remove('tt-exiting', 'tt-exiting--css', 'tt-exiting--reduced');
  document.documentElement.style.overflow = '';
  document.querySelectorAll('.tt-exit-dots').forEach((el) => el.remove());
  getEngine()?.resetExit();
}

async function launch(href: string, getEngine: GetEngine) {
  if (busy) return;
  busy = true;
  launchedAt = Date.now();
  const engine = getEngine();
  const W = innerWidth, H = innerHeight;
  const dots = handoffDots(W, H);
  const root = document.documentElement;
  root.style.overflow = 'hidden';                    // exit from where they are: no scroll to the end first
  engine?.freeze();
  try {
    sessionStorage.setItem(HANDOFF.record, JSON.stringify({ at: Date.now(), dots, w: W, h: H }));
  } catch { /* storage blocked: the dashboard falls back to the same formula */ }

  const url = new URL(href, location.href);
  url.searchParams.set(HANDOFF.param, '1');
  if (reducedMotion()) {
    // no collapse: fade to black in 0.3 s, then go
    root.classList.add('tt-exiting', 'tt-exiting--reduced');
    await sleep(300);
  } else if (engine?.canExit) {
    root.classList.add('tt-exiting');
    const layer = dotsLayer(dots);                   // drawn on top from 0.6 s: the hand-off frame is identical
    setTimeout(() => layer.classList.add('on'), 600);
    await engine.playExit(dots, 0.7);
  } else {
    // CSS-only: every layer fades to black in 0.45 s while two dots fade in over the last 0.25 s
    root.classList.add('tt-exiting', 'tt-exiting--css');
    const layer = dotsLayer(dots);
    setTimeout(() => layer.classList.add('on'), 200);
    await sleep(450);
  }
  location.assign(url.toString());
}

/** Prefetch the dashboard while a link is hovered or focused, so the hand-off is instant. */
let prefetched = false;
function prefetch(href: string) {
  if (prefetched) return;
  prefetched = true;
  const link = document.createElement('link');
  link.rel = 'prefetch';
  link.href = href;
  document.head.appendChild(link);
  // the dashboard's entry chunk too: read its <script type="module"> from the page and preload it
  fetch(href, { credentials: 'same-origin' }).then((r) => r.text()).then((html) => {
    for (const m of html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)) {
      const l = document.createElement('link');
      l.rel = 'modulepreload';
      l.href = m[1];
      document.head.appendChild(l);
    }
  }).catch(() => { /* offline or blocked: the navigation still works */ });
}

/**
 * Wire every link to the dashboard (nav, hero, CTA). `dashboardUrl` is DASHBOARD_URL. Returns an unbind.
 */
export function installExit(dashboardUrl: string, getEngine: GetEngine) {
  const target = new URL(dashboardUrl, location.href);
  const isDashboard = (a: HTMLAnchorElement | null) => {
    if (!a || !a.href) return false;
    const u = new URL(a.href, location.href);
    return u.origin === target.origin && u.pathname === target.pathname;
  };
  const linkOf = (e: Event) => (e.target as Element | null)?.closest?.('a') as HTMLAnchorElement | null;
  const onClick = (e: MouseEvent) => {
    const a = linkOf(e);
    if (!isDashboard(a)) return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a!.target === '_blank') return;
    e.preventDefault();
    void launch(a!.href, getEngine);
  };
  const onHover = (e: Event) => { const a = linkOf(e); if (isDashboard(a)) prefetch(a!.href); };
  const onShow = (e: PageTransitionEvent) => { if (e.persisted) reset(getEngine); };
  // an exit that never navigated (tab hidden mid-way, navigation blocked): give the page back
  const onVisible = () => { if (document.visibilityState === 'visible' && busy && Date.now() - launchedAt > 3000) reset(getEngine); };
  document.addEventListener('click', onClick);
  document.addEventListener('pointerover', onHover);
  document.addEventListener('focusin', onHover);
  window.addEventListener('pageshow', onShow);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    document.removeEventListener('click', onClick);
    document.removeEventListener('pointerover', onHover);
    document.removeEventListener('focusin', onHover);
    window.removeEventListener('pageshow', onShow);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

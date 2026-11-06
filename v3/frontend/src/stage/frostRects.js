// Spec 5M, step 3c: where the stage draws its frost. The glass cards that sit over the car, as rounded rectangles in CSS
// pixels, at most MAX_RECTS of them, nearest the car first. They are measured only when something could have moved them
// (a card resized, added or removed; a scroll; a window resize), and the stage is asked for a frame only when a rect really
// changed. A live number changing inside a card is a text change: nothing here sees it.
export const CARD_SELECTOR = '.main :is(.glass, .panel):not(.car-panel), .rail, .doorway';
export const MAX_RECTS = 16;

/** Signed distance (px) from point p to a rounded box at centre c with half size h and corner radius r: < 0 inside.
 *  The JS twin of the frost shader's sdRound (stage/frost.js), for the tests. */
export function roundedBoxSdf(px, py, cx, cy, hw, hh, r) {
  const rr = Math.min(r, hw, hh);
  const qx = Math.abs(px - cx) - hw + rr;
  const qy = Math.abs(py - cy) - hh + rr;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
}

const overlap = (b, x0, y0, x1, y1) =>
  Math.max(0, Math.min(b.x + b.w, x1) - Math.max(b.x, x0)) * Math.max(0, Math.min(b.y + b.h, y1) - Math.max(b.y, y0));

/**
 * The rects to frost: on screen, nearest the car's slot first (the slot padded by a third of its size, since the car
 * reaches past it), then the biggest on screen; at most `max`. boxes: [{ x, y, w, h, r }] in CSS px.
 */
export function selectRects(boxes, vw, vh, slot, max = MAX_RECTS) {
  const pad = slot ? Math.max(slot.w, slot.h) / 3 : 0;
  const S = slot ? [slot.x - pad, slot.y - pad, slot.x + slot.w + pad, slot.y + slot.h + pad] : null;
  return boxes
    .filter((b) => b.w > 1 && b.h > 1 && overlap(b, 0, 0, vw, vh) > 0)
    .map((b) => ({ b, near: S ? overlap(b, ...S) : 0, vis: overlap(b, 0, 0, vw, vh) }))
    .sort((p, q) => q.near - p.near || q.vis - p.vis)
    .slice(0, max)
    .map((p) => p.b);
}

const defaultQuery = () => [...document.querySelectorAll(CARD_SELECTOR)];
const defaultRadius = (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
const defaultViewport = () => ({ w: innerWidth, h: innerHeight });
const isCardNode = (n) => n.nodeType === 1 && (n.matches(CARD_SELECTOR) || !!n.querySelector(CARD_SELECTOR));

/**
 * The tracker. `list`/`n` are the rects to draw; `dirty` says something may have moved them; measure() re-reads them
 * (true when they changed); check() measures and calls onChange on a change. With observe: false (the tests) there are
 * no observers: call markCards() / markDirty() / check() by hand.
 */
export function createFrostRects({ slot = () => null, onChange = () => {}, query = defaultQuery, radiusOf = defaultRadius,
  viewport = defaultViewport, observe = true } = {}) {
  let els = [];
  let stale = true;                     // the set of cards may have changed: query again
  let key = '';
  let raf = 0;
  const radii = new WeakMap();          // computed once per card, again after it resizes
  const api = { list: [], n: 0, dirty: true, measure, check, markCards, markDirty, dispose };

  function measure() {
    api.dirty = false;
    if (stale) {
      stale = false;
      els = query();
      if (ro) { ro.disconnect(); els.forEach((e) => ro.observe(e)); }
    }
    const boxes = [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (!radii.has(el)) radii.set(el, radiusOf(el));
      boxes.push({ x: r.left, y: r.top, w: r.width, h: r.height, r: radii.get(el) });
    }
    const v = viewport();
    const list = selectRects(boxes, v.w, v.h, slot());
    const k = list.map((b) => `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.w)},${Math.round(b.h)},${Math.round(b.r)}`).join('|');
    if (k === key) return false;
    key = k;
    api.list = list;
    api.n = list.length;
    return true;
  }
  function check() { if (measure()) onChange(); }
  function later() {
    api.dirty = true;
    if (!raf && observe) raf = requestAnimationFrame(() => { raf = 0; if (api.dirty) check(); });
  }
  function markDirty() { later(); }
  function markCards() { stale = true; later(); }

  let ro = null, mo = null;
  if (observe && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver((entries) => { entries.forEach((e) => radii.delete(e.target)); later(); });
    mo = new MutationObserver((recs) => {
      for (const m of recs) {
        for (const n of m.addedNodes) if (isCardNode(n)) { markCards(); return; }
        for (const n of m.removedNodes) if (isCardNode(n)) { markCards(); return; }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('scroll', later, { capture: true, passive: true });
    addEventListener('resize', later);
  }
  function dispose() {
    cancelAnimationFrame(raf);
    ro?.disconnect();
    mo?.disconnect();
    if (observe && typeof ResizeObserver !== 'undefined') {
      document.removeEventListener('scroll', later, { capture: true });
      removeEventListener('resize', later);
    }
  }
  return api;
}

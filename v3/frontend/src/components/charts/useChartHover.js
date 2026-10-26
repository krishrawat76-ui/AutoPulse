// Chart hover (spec 5B Part D), shared by every chart: a crosshair snapped to the nearest data point, the series
// nearest the pointer highlighted, and a solid-glass tooltip, with the keyboard and touch too.
//   - pointer moves are handled once per animation frame, and nothing re-renders the chart: the chart's own
//     draw(i, pointer) moves its crosshair, dots and tooltip through refs
//   - focus shows the latest point; ← → step one point, Shift ±10; Esc hides
//   - touch: press and drag
// A chart passes { n, pick(px, py) -> index | null, draw(index | null, pointer) } and spreads the returned props on
// its focusable wrapper. When its data changes it calls redraw() (the last pointer is picked again).
import { bisector } from 'd3-array';
import { useCallback, useEffect, useRef } from 'react';

/** Index of the value in sorted `xs` nearest to `v` (d3 bisector). */
const bisect = bisector((d) => d).center;
export function nearestIndex(xs, v) {
  if (!xs?.length) return null;
  return Math.max(0, Math.min(xs.length - 1, bisect(xs, v)));
}

export function useChartHover({ n, pick, draw, label = 'Chart' }) {
  const state = useRef({ i: null, pointer: null, raf: 0, last: null, keyboard: false });
  const api = useRef({});
  api.current = { n, pick, draw };

  const show = useCallback((i, pointer) => {
    const s = state.current;
    s.i = i;
    s.pointer = pointer;
    api.current.draw(i, pointer);
  }, []);
  const hide = useCallback(() => { state.current.keyboard = false; show(null, null); }, [show]);

  const fromEvent = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top };
  };
  const onMove = useCallback((e) => {
    const s = state.current;
    s.last = fromEvent(e);
    if (s.raf) return;
    s.raf = requestAnimationFrame(() => {
      s.raf = 0;
      const p = s.last;
      if (!p) return;
      s.keyboard = false;
      show(api.current.pick(p.px, p.py), p);
    });
  }, [show]);

  useEffect(() => () => cancelAnimationFrame(state.current.raf), []);

  const props = {
    tabIndex: 0,
    role: 'figure',
    'aria-label': label,
    onPointerMove: (e) => { if (e.pointerType !== 'touch' || e.buttons) onMove(e); },
    onPointerDown: (e) => {
      if (e.pointerType === 'touch') { e.currentTarget.setPointerCapture?.(e.pointerId); onMove(e); }
    },
    onPointerLeave: (e) => { if (e.pointerType !== 'touch') { state.current.last = null; hide(); } },
    onPointerUp: (e) => { if (e.pointerType === 'touch') { state.current.last = null; hide(); } },
    onFocus: (e) => {
      if (!e.currentTarget.matches(':focus-visible') || !api.current.n) return;
      state.current.keyboard = true;
      show(api.current.n - 1, null);
    },
    onBlur: hide,
    onKeyDown: (e) => {
      const s = state.current;
      const { n: count } = api.current;
      if (!count) return;
      if (e.key === 'Escape') { if (s.i != null) { hide(); e.stopPropagation(); } return; }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const step = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1);
      s.keyboard = true;
      show(Math.max(0, Math.min(count - 1, (s.i ?? count - 1) + step)), null);
      e.preventDefault();
    },
  };

  /** After new data: the pointer, or the keyboard's point, again on the new data. */
  const redraw = useCallback(() => {
    const s = state.current;
    if (s.pointer) show(api.current.pick(s.pointer.px, s.pointer.py), s.pointer);
    else if (s.keyboard && s.i != null) show(Math.min(s.i, api.current.n - 1), null);
  }, [show]);

  return { props, redraw, current: () => state.current.i };
}

/**
 * Fill and place a tooltip element (the chart's <div className="chart-tip solid-glass">) without React.
 * rows: [{ label?, value, unit?, color?, hot? }], head: the x position ("6.4 kHz", "−42 s"), note: an extra line
 * ("inside knock band"). The tip sits beside the point (right, or left near the edge) and above it when it fits,
 * so it never covers the point it describes; box.side centres it beside the point (charts too short for above).
 */
export function placeTip(el, content, at, box) {
  if (!el) return;
  if (!content || !at) { el.hidden = true; return; }
  const { head, rows = [], note } = content;
  el.replaceChildren();
  if (head) {
    const h = document.createElement('div');
    h.className = 'tx';
    appendNums(h, head);
    el.append(h);
  }
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = r.hot ? 'tr hot' : 'tr';
    if (r.color) {
      const sw = document.createElement('i');
      sw.className = 'sw';
      sw.style.background = r.color;
      row.append(sw);
    }
    if (r.label) row.append(document.createTextNode(r.label));
    const b = document.createElement('b');
    const v = document.createElement('span');
    v.className = 'num';
    v.textContent = r.value;
    b.append(v);
    if (r.unit) b.append(document.createTextNode(` ${r.unit}`));
    row.append(b);
    el.append(row);
  }
  if (note) {
    const nt = document.createElement('div');
    nt.className = 'tn';
    appendNums(nt, note);
    el.append(nt);
  }
  el.hidden = false;
  const w = el.offsetWidth, h = el.offsetHeight;
  const GAP = 12;
  let left = at.x + GAP;
  if (left + w > box.w - 2) left = at.x - GAP - w;
  left = Math.max(2, left);
  let top;
  if (box.side) top = at.y - h / 2;                        // a short chart: beside the point, centred on it
  else {
    top = at.y - h - GAP;
    if (top < 2) top = at.y + GAP;
    top = Math.min(top, Math.max(2, box.h - h - 2));
  }
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

/** Text with its numbers in mono (spec 5B C2c), as DOM nodes: '6.40 kHz · −42 s'. */
function appendNums(el, text) {
  String(text).split(/([−+-]?\d[\d,.]*)/).forEach((t, i) => {
    if (!t) return;
    if (i % 2) {
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = t;
      el.append(n);
    } else el.append(document.createTextNode(t));
  });
}

/** Show or hide an SVG element and move it (crosshair lines, dots). attrs: { x1, x2, y1, y2, cx, cy, … }. */
export function setAttrs(el, attrs) {
  if (!el) return;
  if (!attrs) { el.style.display = 'none'; return; }
  el.style.display = '';
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
}

import { useLayoutEffect, useState } from 'react';

/** The content box now, as a ResizeObserver's contentRect gives it (layout size: no padding, no transforms). */
function contentBox(el) {
  const cs = getComputedStyle(el);
  const px = (v) => parseFloat(v) || 0;
  return {
    w: Math.max(0, el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight)),
    h: Math.max(0, el.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom)),
  };
}

// Both measure once in a layout effect, before the first paint, and then follow a ResizeObserver. Measuring only from
// the observer (in a plain effect) painted every chart's first frame at its fallback width: the Doorway's Cockpit chart
// mounted mid-morph at 200 px inside a 600 px card for one frame (glass-check's light "dark flash").

/** Width of an element, kept current with a ResizeObserver. */
export function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(Math.floor(contentBox(el).w));
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/** Width and height of an element, kept current with a ResizeObserver. */
export function useSize(ref) {
  const [s, setS] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const set = (w, h) => setS((c) => (c.w === w && c.h === h ? c : { w, h }));
    const b = contentBox(el);
    set(Math.floor(b.w), Math.floor(b.h));
    const ro = new ResizeObserver(([e]) => set(Math.floor(e.contentRect.width), Math.floor(e.contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return s;
}

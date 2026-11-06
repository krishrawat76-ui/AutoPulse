// Spec 5M step 4: true while the element is on screen and the tab is visible. Canvas charts skip their drawing while it is
// false and draw once when it turns true again (an off-screen card or a background tab drew every second before).
import { useEffect, useState } from 'react';

export function useOnScreen(ref) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    let inView = true;
    const update = () => setOn(inView && !document.hidden);
    const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; update(); });
    io.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, [ref]);
  return on;
}

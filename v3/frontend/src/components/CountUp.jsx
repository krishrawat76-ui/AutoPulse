// A number that counts up from 0 over 0.6 s (easeOutCubic, integers) when the launch intro's cockpit
// assembles (event 'autopulse:intro-assemble', spec 02 D6). Otherwise it is just the number.
import { useEffect, useRef, useState } from 'react';

const fmt = (v, d) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));

export default function CountUp({ value, digits = 0 }) {
  const [shown, setShown] = useState(null);
  const target = useRef(value);
  target.current = value;
  useEffect(() => {
    let raf = 0;
    const on = () => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const t0 = performance.now();
      const step = (now) => {
        const u = Math.min(1, (now - t0) / 600);
        const k = 1 - (1 - u) ** 3;
        const to = Number.isFinite(target.current) ? target.current : 0;
        setShown(u < 1 ? Math.round(to * k) : null);
        if (u < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    window.addEventListener('autopulse:intro-assemble', on);
    return () => { window.removeEventListener('autopulse:intro-assemble', on); cancelAnimationFrame(raf); };
  }, []);
  return <>{shown == null ? fmt(value, digits) : fmt(shown, 0)}</>;
}

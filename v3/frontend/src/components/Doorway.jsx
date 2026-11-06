// The doorway (spec 01 §5): one card that is the Cockpit's "Signature lab · Open →" at the bottom right and
// becomes the Signature lab's Spectrum card at the bottom left. It is one element in the shell, so it
// morphs (left / top / width / height, .8 s) instead of fading; each page marks where it goes with an
// empty <div data-doorway="cockpit|lab" />. Clicking it on the Cockpit plays the dive.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useLive } from '../live.jsx';
import LineChart from './charts/LineChart.jsx';
import { useSize } from './charts/useWidth.js';
import { Term } from './Term.jsx';
import NormalSpectrum from '../pages/lab/charts/NormalSpectrum.jsx';
import { baselineFor, useLabStore } from '../pages/lab/labStore.js';
import { answerFor, toneOf } from '../pages/lab/charts/normalSpectrum.js';

const kHz = (v) => `${(v / 1000).toFixed(0)}k`;

export default function Doorway({ page, go, mainRef }) {
  const { latest } = useLive();
  const store = useLabStore();
  const at = page === 'overview' ? 'cockpit' : page === 'signatures' ? 'lab' : null;
  const [rect, setRect] = useState(null);
  const [place, setPlace] = useState(null);       // the placeholder present on the current page, if any
  const first = useRef(true);                        // place without a morph: first time, or arriving from a tab without it
  const prevAt = useRef(null);
  if (at && !prevAt.current) first.current = true;
  prevAt.current = at;
  const body = useRef(null);
  const { h } = useSize(body);

  // find this page's placeholder and follow it (resize, scroll position inside .main)
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main || !at) { setPlace(null); return undefined; }
    let raf = 0;
    const measure = () => {
      const el = main.querySelector(`.content:not(.leaving) [data-doorway="${at}"]`);
      setPlace(el ? at : null);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const m = main.getBoundingClientRect();
      const next = { left: r.left - m.left + main.scrollLeft, top: r.top - m.top + main.scrollTop, width: r.width, height: r.height };
      setRect((cur) => (cur && Math.abs(cur.left - next.left) < 0.5 && Math.abs(cur.top - next.top) < 0.5
        && Math.abs(cur.width - next.width) < 0.5 && Math.abs(cur.height - next.height) < 0.5 ? cur : next));
    };
    const loop = () => { measure(); raf = requestAnimationFrame(loop); };
    // keep measuring while the page lays out (its first second), then on resize and on any change to the page's
    // content: a sub-tab (Signature lab's Live engine / Stethoscope) removes the placeholder or moves it, and the
    // card must follow (or hide) instead of staying over the new content
    loop();
    const stop = setTimeout(() => cancelAnimationFrame(raf), 1500);
    let queued = 0;
    const soon = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; measure(); }); };
    const ro = new ResizeObserver(soon);
    ro.observe(main);
    const content = main.querySelector('.content:not(.leaving)');
    if (content) ro.observe(content);
    // 5M step 4: only a placeholder coming or going matters here (a sub-tab); live numbers changing in the page used to
    // re-measure on every frame. Moves without one are seen by the ResizeObservers.
    const isDoor = (n) => n.nodeType === 1 && (n.matches('[data-doorway]') || !!n.querySelector('[data-doorway]'));
    const mo = new MutationObserver((recs) => {
      if (recs.some((m) => [...m.addedNodes].some(isDoor) || [...m.removedNodes].some(isDoor))) soon();
    });
    mo.observe(main, { childList: true, subtree: true });
    window.addEventListener('resize', soon);
    return () => {
      cancelAnimationFrame(raf); cancelAnimationFrame(queued); clearTimeout(stop);
      ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', soon);
    };
  }, [at, mainRef, latest == null]);

  useEffect(() => {                                   // after the instant placement, later moves morph again
    if (!at || !rect) return undefined;
    const t = setTimeout(() => { first.current = false; }, 100);
    return () => clearTimeout(t);
  }, [at, rect]);

  const sig = latest?.sig;
  const show = !!(at && place === at && rect && sig);
  const lab = at === 'lab';
  // the lab's one-line answer beside the question: "Normal", or where the line leaves this car's normal (nothing while learning)
  const base = lab && sig ? baselineFor(store, latest.engine?.context, 'spectrum') : null;
  const answer = base ? answerFor(sig.spectrum.f, sig.spectrum.db, base.mean, base.std) : null;
  return (
    <section className={`doorway glass ${show ? '' : 'hidden'} ${first.current ? 'instant' : ''}`} aria-label={lab ? 'Is this sound normal for this speed?' : 'Signature lab'}
      style={rect ? { translate: `${rect.left}px ${rect.top}px`, width: rect.width, height: rect.height } : { width: 0, height: 0 }}>
      <div className="door-head">
        <h2 className={`swap ${lab ? 'off' : ''}`}>Signature lab</h2>
        <h2 className={`swap ${lab ? '' : 'off'}`}>{lab ? <Term id="normalSpeed" /> : 'Spectrum'}</h2>
        {!lab && <span className="row muted t-secondary" style={{ gap: 4 }}>Open<ArrowRight size={14} /></span>}
        {answer?.text && (
          <span className={`door-answer ${answer.kind}`} style={answer.kind === 'above' ? { color: toneOf(latest.engine?.status) } : undefined}>{answer.text}</span>
        )}
      </div>
      <div className="door-chart" ref={body}>
        {sig && h > 40 && lab && (
          <NormalSpectrum spectrum={sig.spectrum} base={base} status={latest.engine?.status} height={h} />
        )}
        {sig && h > 40 && !lab && (
          <LineChart height={h} xDomain={[0, 10000]} fmtX={kHz} legend={false} fmtY={(v) => v.toFixed(0)}
            xTitle={lab ? 'Hz' : undefined} bands={[{ x0: 5500, x1: 8000, label: lab ? 'knock band' : '' }]}
            fmtTipX={(v) => `${(v / 1000).toFixed(2)} kHz`}
            series={[{ id: 's', label: 'Level', unit: 'dB', color: 'var(--s1)', x: sig.spectrum.f, y: sig.spectrum.db, width: lab ? 1.6 : 1.2 }]} />
        )}
      </div>
      <div className={`door-note swap ${lab ? 'off' : ''}`}>Hear it, then see why: the signal pipeline, the detectors and the evidence.</div>
      {!lab && <button className="door-open" onClick={() => go('signatures')} aria-label="Open Signature lab" />}
    </section>
  );
}

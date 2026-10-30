// Chart 1 (spec 5G): "Is this sound normal for this speed?". The Spectrum card's plot on Live engine: this second's
// spectrum as a line, over a shaded band of this car's learned normal at the current engine state (mean ± one spread).
// Where the line rises above the band, that stretch is coloured with a soft fill down to the band. The knock band keeps
// its shaded column. Hover, keyboard and touch are the shared chart hover (useChartHover): nothing re-renders per frame.
import { useLayoutEffect, useMemo, useRef } from 'react';
import { scaleLinear } from 'd3-scale';
import { area, line } from 'd3-shape';
import { useWidth } from '../../../components/charts/useWidth.js';
import { nearestIndex, placeTip, setAttrs, useChartHover } from '../../../components/charts/useChartHover.js';
import { BASELINE_MIN } from '../labStore.js';
import { aboveRuns, describeBin, learningLine, levelDomain, sentenceFor, spread } from './normalSpectrum.js';

const M = { l: 34, r: 8, t: 8, b: 20 };
const KNOCK = [5500, 8000];
const TONE = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };    // the status colour; calm is the lab's "deviation" tone
export const CAPTION = 'Shaded: this car\'s normal at this speed. Line: now.';
const CAPTION_MIN_H = 118;           // the how-to-read caption only when the card is tall enough; the learning line is always shown

/**
 * @param {{ f:number[], db:number[] }} spectrum   this second
 * @param {{ n:number, mean?:Float64Array, std?:Float64Array }} base   baselineFor(store, context, 'spectrum')
 */
export default function NormalSpectrum({ spectrum, base, status, height }) {
  const ref = useRef(null);
  const W = Math.max(useWidth(ref), 160);
  const { f, db } = spectrum;
  const learned = !!base.mean && base.mean.length === db.length;
  const note = learned ? (height >= CAPTION_MIN_H ? CAPTION : null) : learningLine(base.n, BASELINE_MIN);   // never hide an empty state
  const H = Math.max(60, height - (note ? 18 : 0));
  const cross = useRef(null), dot = useRef(null), tipEl = useRef(null);
  const tone = TONE[status] ?? 'var(--lab-excess)';

  const { x, y } = useMemo(() => {
    const [lo, hi] = levelDomain(db, learned ? base.mean : null, learned ? base.std : null);
    return {
      x: scaleLinear().domain([0, 10000]).range([M.l, W - M.r]),
      y: scaleLinear().domain([lo, hi]).range([H - M.b, M.t]).nice(3),
    };
  }, [db, base, learned, W, H]);

  const lineD = useMemo(() => line().x((_, i) => x(f[i])).y((v) => y(v))(db), [db, f, x, y]);
  const band = useMemo(() => (learned
    ? area().x((_, i) => x(f[i])).y0((_, i) => y(base.mean[i] - spread(base.std[i]))).y1((_, i) => y(base.mean[i] + spread(base.std[i])))(db) : null), [db, f, base, learned, x, y]);
  const meanD = useMemo(() => (learned ? line().x((_, i) => x(f[i])).y((_, i) => y(base.mean[i]))(db) : null), [db, f, base, learned, x, y]);
  const over = useMemo(() => (learned ? aboveRuns(db, base.mean, base.std).map(({ a, b }) => {
    const idx = Array.from({ length: b - a + 1 }, (_, k) => a + k);
    const fill = area().x((i) => x(f[i])).y0((i) => y(base.mean[i] + spread(base.std[i]))).y1((i) => y(db[i]))(idx);
    const stroke = line().x((i) => x(f[i])).y((i) => y(db[i]))(idx);
    return { a, fill, stroke };
  }) : []), [db, f, base, learned, x, y]);

  const hover = useChartHover({
    n: db.length,
    label: `${CAPTION} Arrow keys read the values.`,
    pick: (px) => (px < M.l - 4 || px > W - M.r + 4 ? null : nearestIndex(f, x.invert(px))),
    draw: (i) => {
      if (i == null) { setAttrs(cross.current, null); setAttrs(dot.current, null); placeTip(tipEl.current, null); return; }
      const px = x(f[i]), py = y(db[i]);
      setAttrs(cross.current, { x1: px, x2: px, y1: M.t, y2: H - M.b });
      setAttrs(dot.current, { cx: px, cy: py });
      placeTip(tipEl.current, {
        head: `${(f[i] / 1000).toFixed(1)} kHz`,
        rows: [{ label: 'Now', value: db[i].toFixed(0), unit: 'dB' }],
        note: learned ? sentenceFor(describeBin(db, base.mean, base.std, i)) : 'normal not learned yet',
      }, { x: px, y: py }, { w: W, h: H, side: true });
    },
  });
  useLayoutEffect(() => { hover.redraw(); });

  const xt = [0, 2500, 5000, 7500, 10000];
  const yt = y.ticks(3);
  return (
    <div className="chart chart-hover ns" ref={ref} {...hover.props}>
      <svg width={W} height={H} aria-hidden>
        <rect x={x(KNOCK[0])} y={M.t} width={x(KNOCK[1]) - x(KNOCK[0])} height={H - M.t - M.b} fill="var(--band)" />
        <text x={x(KNOCK[0]) + 5} y={M.t + 10} style={{ fill: 'var(--critical)', fontFamily: 'var(--sans)' }}>knock band</text>
        {yt.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
            <text x={M.l - 6} y={y(v)} textAnchor="end" dominantBaseline="middle">{v.toFixed(0)}</text>
          </g>
        ))}
        <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--axis)" />
        {xt.map((v) => <text key={v} x={x(v)} y={H - M.b + 13} textAnchor="middle">{v / 1000}</text>)}
        <text x={W - M.r} y={H - 1} textAnchor="end" style={{ fontFamily: 'var(--sans)' }}>kHz</text>
        <text x={2} y={H - 1} style={{ fontFamily: 'var(--sans)' }}>dB</text>
        {band && <path d={band} fill="var(--trace)" fillOpacity="0.12" />}
        {meanD && <path d={meanD} fill="none" stroke="var(--trace)" strokeOpacity="0.5" strokeWidth="1" />}
        {over.map((o) => <path key={`f${o.a}`} d={o.fill} fill={tone} fillOpacity="0.3" />)}
        <path d={lineD} fill="none" stroke="var(--s1)" strokeWidth="1.6" strokeLinejoin="round" className="ch-line" />
        {over.map((o) => <path key={`s${o.a}`} d={o.stroke} fill="none" stroke={tone} strokeWidth="1.9" strokeLinejoin="round" />)}
        <line ref={cross} className="ch-cross" style={{ display: 'none' }} />
        <circle ref={dot} r="3.5" className="ch-dot" fill="var(--s1)" style={{ display: 'none' }} />
      </svg>
      <div ref={tipEl} className="chart-tip solid-glass" hidden aria-live="polite" />
      {note && <div className="ns-note t-secondary">{note}</div>}
    </div>
  );
}

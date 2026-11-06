// Bar charts: horizontal (ranked values with labels) and vertical (categories or signed values).
import { useLayoutEffect, useRef } from 'react';
import { scaleBand, scaleLinear } from 'd3-scale';
import { useWidth } from './useWidth.js';
import { placeTip, setAttrs, useChartHover } from './useChartHover.js';

/** Horizontal bars: one hue; the emphasised row in slot 1, the rest recede. Values are always labelled. */
export function HBars({ items, max = 1, fmt = (v) => `${Math.round(v * 100)}%` }) {
  return (
    <div className="stack" style={{ gap: 9 }}>
      {items.map((it) => (
        <div key={it.label} title={`${it.label}: ${fmt(it.value)}`}>
          <div className="row" style={{ fontSize: 12.5, marginBottom: 4 }}>
            <span style={{ color: it.emphasis ? 'var(--ink)' : 'var(--ink-2)' }}>{it.label}</span>
            <span className="spacer" />
            <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--ink-2)' }}>{fmt(it.value)}</span>
          </div>
          <div className="meter">
            <div style={{ width: `${Math.max(0.5, (it.value / max) * 100)}%`, background: it.color || (it.emphasis ? 'var(--s1)' : 'var(--s3)') }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const M = { l: 48, r: 12, t: 12, b: 30 };

/**
 * Vertical bars around a zero baseline; 4px rounded data-ends. Hover (spec 5B Part D): the bar under the pointer
 * stays, the others dim to 25 %, with a crosshair and a solid-glass tooltip; focus and the arrow keys step bars.
 * label: what the bars are ("Firing" -> "Firing 7"); unit: after the value.
 */
export function VBars({ labels, values, height = 260, color = 'var(--s1)', colorOf, fmt = (v) => v.toFixed(2), showEvery = 1, label, unit }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const bars = useRef([]);
  const cross = useRef(null);
  const tipEl = useRef(null);
  const W = Math.max(width, 200), H = height;
  const x = scaleBand().domain(labels.map(String)).range([M.l, W - M.r]).paddingInner(0.18);
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values);
  const y = scaleLinear().domain([lo, hi]).nice(5).range([H - M.b, M.t]);
  const bw = Math.max(1, x.bandwidth());
  const step = x.step();
  const hover = useChartHover({
    n: values.length,
    label: `${label ?? 'Bars'}: ${values.length} values. Arrow keys read them.`,
    pick: (px) => (px < M.l || px > W - M.r ? null : Math.max(0, Math.min(values.length - 1, Math.floor((px - M.l) / step)))),
    draw: (i) => {
      bars.current.forEach((b, k) => { if (b) b.style.opacity = i == null || k === i ? 1 : 0.25; });
      if (i == null) { setAttrs(cross.current, null); placeTip(tipEl.current, null); return; }
      const cx = x(String(labels[i])) + bw / 2;
      setAttrs(cross.current, { x1: cx, x2: cx, y1: M.t, y2: H - M.b });
      placeTip(tipEl.current, { head: label ? `${label} ${labels[i]}` : String(labels[i]), rows: [{ value: fmt(values[i]), unit }] },
        { x: cx + bw / 2, y: Math.min(y(0), y(values[i])) }, { w: W, h: H });
    },
  });
  useLayoutEffect(() => { hover.redraw(); });
  return (
    <div className="chart chart-hover" ref={ref} {...hover.props}>
      <svg width={W} height={H} aria-hidden>
        {y.ticks(Math.max(2, Math.min(5, Math.floor(height / 40)))).map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? 'var(--axis)' : 'var(--grid)'} />
            <text x={M.l - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">{fmt(v)}</text>
          </g>
        ))}
        <line ref={cross} className="ch-cross" style={{ display: 'none' }} />
        {values.map((v, i) => {
          const y0 = y(0), y1 = y(v);
          const top = Math.min(y0, y1), h = Math.max(1, Math.abs(y1 - y0));
          const rr = Math.min(4, bw / 2, h / 2);
          return (
            <rect key={i} ref={(el) => { bars.current[i] = el; }} className="ch-line" x={x(String(labels[i]))} y={top} width={bw} height={h} rx={rr}
              fill={colorOf ? colorOf(v, i) : color} />
          );
        })}
        {labels.map((l, i) => i % showEvery === 0 && (
          <text key={i} x={x(String(l)) + bw / 2} y={H - M.b + 16} textAnchor="middle">{l}</text>
        ))}
      </svg>
      <div ref={tipEl} className="chart-tip solid-glass" hidden />
    </div>
  );
}

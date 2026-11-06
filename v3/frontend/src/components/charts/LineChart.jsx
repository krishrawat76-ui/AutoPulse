// Line chart: thin 2px lines, hairline grid, one y-axis. Legend for 2+ series (text in ink, colour only on the
// swatch). Optional markers, bands, threshold. Hover (spec 5B Part D, useChartHover): a crosshair snapped to the
// nearest point with a dot on each series, the series nearest the pointer highlighted (the others dim to 25 %), and
// a solid-glass tooltip; focus and the arrow keys do the same. All of it moves through refs, never a re-render.
import { useLayoutEffect, useMemo, useRef } from 'react';
import { scaleLinear, scaleLog } from 'd3-scale';
import { line } from 'd3-shape';
import { useWidth } from './useWidth.js';
import { nearestIndex, placeTip, setAttrs, useChartHover } from './useChartHover.js';

const M = { l: 48, r: 16, t: 12, b: 30 };
const finite = (v) => v != null && Number.isFinite(v);

export default function LineChart({
  series, height = 280, yLog = false, xDomain, yDomain, markers = [], bands = [], hlines = [], guides = [],
  cursorX = null, fmtX = (v) => v, fmtY = (v) => v, xTitle, yTitle, legend = true, fmtTipX,
}) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const H = height, W = Math.max(width, 200);
  const cross = useRef(null);
  const dots = useRef([]);
  const lines = useRef([]);
  const tipEl = useRef(null);

  const { x, y } = useMemo(() => {
    const xs = series.flatMap((s) => s.x);
    const ys = series.flatMap((s) => s.y).filter((v) => v != null && Number.isFinite(v) && (!yLog || v > 0));
    const xd = xDomain || [Math.min(...xs), Math.max(...xs)];
    let yd = yDomain;
    if (!yd) {
      const lo = Math.min(...ys, ...hlines.map((h) => h.y)), hi = Math.max(...ys, ...hlines.map((h) => h.y));
      const pad = (hi - lo) * 0.08 || 1;
      yd = yLog ? [lo * 0.85, hi * 1.15] : [lo - pad, hi + pad];
    }
    const yS = (yLog ? scaleLog() : scaleLinear()).domain(yd).range([H - M.b, M.t]);
    if (!yLog) yS.nice(5);
    return { x: scaleLinear().domain(xd).range([M.l, W - M.r]), y: yS };
  }, [series, W, H, yLog, xDomain, yDomain, hlines]);

  const paths = series.map((s) => {
    const pts = s.x.map((xv, i) => [xv, s.y[i]]);
    return line().defined((d) => d[1] != null && Number.isFinite(d[1]) && (!yLog || d[1] > 0))
      .x((d) => x(d[0])).y((d) => y(d[1]))(pts);
  });

  // the crosshair snaps to the first series' points; every other series shows its value nearest that x
  const base = series[0]?.x ?? [];
  const hover = useChartHover({
    n: base.length,
    label: `${series.map((s) => s.label).join(', ')}. Arrow keys read the values.`,
    pick: (px) => (px < M.l - 4 || px > W - M.r + 4 ? null : nearestIndex(base, x.invert(px))),
    draw: (i, pointer) => {
      if (i == null || !finite(base[i])) {
        setAttrs(cross.current, null);
        dots.current.forEach((d) => setAttrs(d, null));
        lines.current.forEach((l, k) => {
          if (!l) return;
          l.style.opacity = series[k]?.dim ? 0.55 : 1;
          l.style.strokeWidth = '';
        });
        placeTip(tipEl.current, null);
        return;
      }
      const xv = base[i], px = x(xv);
      setAttrs(cross.current, { x1: px, x2: px, y1: M.t, y2: H - M.b });
      const rows = series.map((s, k) => {
        const j = k === 0 ? i : nearestIndex(s.x, xv);
        const yv = s.y[j];
        const ok = finite(yv) && (!yLog || yv > 0);
        setAttrs(dots.current[k], ok ? { cx: x(s.x[j]), cy: y(yv) } : null);
        return { s, yv, py: ok ? y(yv) : null };
      });
      // the series nearest the pointer (or the first, from the keyboard) is the one in focus
      let hot = 0;
      if (pointer && rows.length > 1) {
        hot = rows.reduce((b, r, k) => (r.py != null && Math.abs(r.py - pointer.py) < Math.abs((rows[b].py ?? 1e9) - pointer.py) ? k : b), 0);
      }
      lines.current.forEach((l, k) => {
        if (!l) return;
        const multi = rows.length > 1;
        l.style.opacity = !multi || k === hot ? 1 : 0.25;
        l.style.strokeWidth = !multi || k === hot ? `${(series[k].width || 2) + 0.5}px` : '';
      });
      const band = bands.find((b) => b.label && xv >= b.x0 && xv <= b.x1);
      placeTip(tipEl.current, {
        head: fmtTipX ? fmtTipX(xv) : `${fmtX(xv)}${xTitle ? ` ${xTitle}` : ''}`,
        rows: rows.map((r, k) => ({ label: r.s.label, value: finite(r.yv) ? fmtY(r.yv) : '–', unit: r.s.unit, color: rows.length > 1 ? r.s.color : undefined, hot: k === hot })),
        note: band ? band.tip ?? `inside ${band.label}` : undefined,
      }, { x: px, y: rows[hot].py ?? M.t }, { w: W, h: H });
    },
  });
  useLayoutEffect(() => { hover.redraw(); });              // new data under a still pointer: follow it

  // Marker labels: each goes on the first row where it clears every label already placed, and flips to the
  // left of its line near the right edge. Markers that land on the same pixel with the same text are drawn once.
  const placed = useMemo(() => {
    const rows = [];
    const out = [];
    for (const m of [...markers].sort((a, b) => a.x - b.x)) {
      const px = x(m.x);
      if (out.some((o) => o.label === m.label && Math.abs(o.px - px) < 3)) continue;
      const w = String(m.label).length * 6.4 + 12;          // text width + breathing room
      const left = px + 4 + w > W - M.r;
      const x0 = left ? px - 4 - w : px + 4, x1 = x0 + w;
      let row = rows.findIndex((spans) => spans.every(([a, b]) => x1 < a || x0 > b));
      if (row < 0) { row = rows.length; rows.push([]); }
      rows[row].push([x0, x1]);
      out.push({ ...m, px, row, left });
    }
    return out;
  }, [markers, x, W]);

  const xt = x.ticks(Math.max(3, Math.floor(W / 110))).filter((v, i, a) => a.length <= Math.floor(W / 56) || i % 2 === 0);
  // never let y labels collide: at most one label per ~26 px of plot height
  const yMax = Math.max(2, Math.floor((H - M.t - M.b) / 26));
  const yt = (yLog ? y.ticks(4) : y.ticks(Math.min(5, yMax))).filter((v, i, a) => a.length <= yMax || i % Math.ceil(a.length / yMax) === 0);

  return (
    <div className="chart chart-hover" ref={ref} {...hover.props}>
      {legend && series.length > 1 && (
        <div className="legend">
          {series.map((s) => <span key={s.id}><i className="sw line" style={{ background: s.color }} />{s.label}</span>)}
          {hlines.map((h) => <span key={h.label}><i className="sw line" style={{ background: 'var(--ink-2)' }} />{h.label}</span>)}
        </div>
      )}
      <svg width={W} height={H} aria-hidden>
        {bands.map((b) => (
          <g key={b.label}>
            <rect x={x(b.x0)} y={M.t} width={Math.max(0, x(b.x1) - x(b.x0))} height={H - M.t - M.b} fill={b.fill || 'var(--band)'} />
            <text x={x(b.x0) + 6} y={M.t + 12} style={{ fill: b.labelColor || 'var(--critical)' }}>{b.label}</text>
          </g>
        ))}
        {yt.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
            <text x={M.l - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">{fmtY(v)}</text>
          </g>
        ))}
        {/* faint unlabelled vertical guides, e.g. one per engine firing */}
        {guides.map((g, i) => <line key={i} x1={x(g)} x2={x(g)} y1={M.t} y2={H - M.b} stroke="var(--grid)" strokeDasharray="2 3" />)}
        <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="var(--axis)" />
        {xt.map((v) => <text key={v} x={x(v)} y={H - M.b + 16} textAnchor="middle">{fmtX(v)}</text>)}
        {xTitle && <text x={W - M.r} y={H - 2} textAnchor="end">{xTitle}</text>}
        {yTitle && <text x={M.l} y={M.t - 2} textAnchor="start" dy="-0.2em" style={{ fill: 'var(--muted)' }}>{''}</text>}
        {placed.map((m) => (
          <line key={`l${m.label}${m.px}`} x1={m.px} x2={m.px} y1={M.t} y2={H - M.b} stroke="var(--line-2)" />
        ))}
        {placed.map((m) => (
          <text key={`t${m.label}${m.px}`} x={m.left ? m.px - 4 : m.px + 4} y={M.t + 10 + m.row * 13} textAnchor={m.left ? 'end' : 'start'}
            style={{ fill: 'var(--ink-2)', paintOrder: 'stroke', stroke: 'var(--surface)', strokeWidth: 3, strokeLinejoin: 'round' }}>{m.label}</text>
        ))}
        {hlines.map((h) => (
          <g key={h.label}>
            <line x1={M.l} x2={W - M.r} y1={y(h.y)} y2={y(h.y)} stroke="var(--ink-2)" strokeDasharray="5 4" strokeWidth="1" />
          </g>
        ))}
        {paths.map((d, i) => <path key={series[i].id} ref={(el) => { lines.current[i] = el; }} d={d} fill="none" stroke={series[i].color}
          strokeWidth={series[i].width || 2} strokeLinejoin="round" strokeLinecap="round" opacity={series[i].dim ? 0.55 : 1} className="ch-line" />)}
        {cursorX != null && <line x1={x(cursorX)} x2={x(cursorX)} y1={M.t} y2={H - M.b} stroke="var(--accent)" strokeWidth="1.5" />}
        <line ref={cross} className="ch-cross" style={{ display: 'none' }} />
        {series.map((s, k) => <circle key={s.id} ref={(el) => { dots.current[k] = el; }} r="4" className="ch-dot" fill={s.color} style={{ display: 'none' }} />)}
      </svg>
      <div ref={tipEl} className="chart-tip solid-glass" hidden aria-live="polite" />
    </div>
  );
}

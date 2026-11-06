// Heatmap on canvas: one-hue (blue) sequential ramp, low values recede into the surface.
// Spectrogram by default (f x t axes); pass rowLabels/colLabels for a categorical grid such as a confusion matrix.
// Hover (spec 5B Part D): a crosshair on the cell under the pointer and a solid-glass tooltip. From the keyboard,
// ← → step through time (at each moment's loudest frequency), or through the cells of a categorical grid.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useWidth } from './useWidth.js';
import { placeTip, setAttrs, useChartHover } from './useChartHover.js';
import { useTheme } from '../../theme.js';
import { rampIndex, rampLut } from './ramp.js';
import { useOnScreen } from './useOnScreen.js';

// one cool hue, never an alarm colour; the stops are theme tokens (--ramp-0..7 in styles.css)
const RAMP_VARS = Array.from({ length: 8 }, (_, i) => `var(--ramp-${i})`);
const MS = { l: 48, r: 12, t: 8, b: 30 };


export default function Heatmap({ f, t, z, height = 300, fmtF = (v) => `${(v / 1000).toFixed(0)}k`,
  rowLabels, colLabels, cellText, tip, xTitle, yTitle, legend = ['low', 'high power'],
  fTicks: fTicksProp, fmtT = (v) => v.toFixed(2), unit = 'dB' }) {
  const cat = !!rowLabels;                         // categorical: row 0 at the top, labels instead of axes
  const M = cat ? { l: 92, r: 12, t: 8, b: 58 } : MS;
  const ref = useRef(null);
  const canvas = useRef(null);
  const width = useWidth(ref);
  const theme = useTheme();
  const vline = useRef(null);
  const hline = useRef(null);
  const tipEl = useRef(null);
  const W = Math.max(width, 200), H = height;
  const pw = W - M.l - M.r, ph = H - M.t - M.b;
  // 5M step 4: the range in one pass (z.flat() and Math.min(...) copied and spread every cell each second)
  let lo = Infinity, hi = -Infinity;
  for (const row of z) for (const v of row) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const onScreen = useOnScreen(ref);
  const off = useRef(null);                        // the cells at one pixel each, scaled up onto the canvas

  // Each frame brings a whole new window of spectrogram (not one new column), so the cells are all redrawn, but cheaply:
  // the ramp is a lookup table, the offscreen canvas and its pixels are reused, and nothing is drawn while off screen
  useEffect(() => {
    const c = canvas.current;
    if (!c || pw <= 0 || !onScreen) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(pw * dpr), chh = Math.round(ph * dpr);
    if (c.width !== cw || c.height !== chh) { c.width = cw; c.height = chh; }
    const ctx = c.getContext('2d');
    const nf = z.length, nt = z[0].length;
    const lut = rampLut(theme);
    let o = off.current;
    if (!o || o.canvas.width !== nt || o.canvas.height !== nf) {
      const el = document.createElement('canvas');
      el.width = nt; el.height = nf;
      const g = el.getContext('2d');
      o = off.current = { canvas: el, g, img: g.createImageData(nt, nf) };
    }
    const d = o.img.data, span = hi - lo || 1;
    for (let i = 0; i < nf; i++) {
      const row = z[i], base = (cat ? i : nf - 1 - i) * nt;
      for (let j = 0; j < nt; j++) {
        const q = rampIndex(row[j], lo, span) * 3, k = (base + j) * 4;
        d[k] = lut[q]; d[k + 1] = lut[q + 1]; d[k + 2] = lut[q + 2]; d[k + 3] = 255;
      }
    }
    o.g.putImageData(o.img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(o.canvas, 0, 0, c.width, c.height);
  }, [z, pw, ph, lo, hi, cat, theme, onScreen]);

  const nRow = z.length, nCol = cat ? colLabels.length : t.length;
  const cw = pw / nCol, rh = ph / nRow;
  const rowY = (i) => M.t + ((cat ? i : nRow - 1 - i) + 0.5) * rh;           // row i's centre (row 0 at the bottom for f)
  const peakRow = (j) => z.reduce((b, row, i) => (row[j] > z[b][j] ? i : b), 0);
  const hover = useChartHover({
    n: cat ? nRow * nCol : nCol,
    label: cat ? `${nRow} by ${nCol} grid. Arrow keys read the cells.` : 'Spectrogram. Arrow keys step through time at the loudest frequency.',
    pick: (px, py) => {
      const j = Math.floor((px - M.l) / cw), r = Math.floor((py - M.t) / rh);
      if (j < 0 || j >= nCol || r < 0 || r >= nRow) return null;
      const i = cat ? r : nRow - 1 - r;
      return cat ? i * nCol + j : { j, i };
    },
    draw: (k) => {
      if (k == null) { setAttrs(vline.current, null); setAttrs(hline.current, null); placeTip(tipEl.current, null); return; }
      // a pointer gives { i, j } on a spectrogram; the keyboard gives a column (the loudest row in it)
      const { i, j } = cat ? { i: Math.floor(k / nCol), j: k % nCol } : typeof k === 'number' ? { i: peakRow(k), j: k } : k;
      const cx = M.l + (j + 0.5) * cw, cy = rowY(i);
      setAttrs(vline.current, { x1: cx, x2: cx, y1: M.t, y2: M.t + ph });
      setAttrs(hline.current, { x1: M.l, x2: M.l + pw, y1: cy, y2: cy });
      // tip(i, j) -> { head, rows: [{ label, value, unit }] } for a categorical grid; the spectrogram's is built in
      placeTip(tipEl.current, tip ? tip(i, j) : {
        head: `${t[j].toFixed(3)} s · ${f[i].toFixed(f[f.length - 1] < 100 ? 2 : 0)} Hz`,
        rows: [{ label: 'Power', value: z[i][j].toFixed(1), unit }],
      }, { x: cx + cw / 2, y: cy }, { w: W, h: H });
    },
  });
  useLayoutEffect(() => { hover.redraw(); });

  const fTicks = cat ? [] : fTicksProp || [0, 2000, 4000, 6000, 8000, 10000, 12000].filter((v) => v <= f[f.length - 1]);
  const tMax = cat ? 0 : t[t.length - 1];
  return (
    <div className="chart" ref={ref}>
      <div className="chart-hover" style={{ position: 'relative', height: H }} {...hover.props}>
        <canvas ref={canvas} style={{ position: 'absolute', left: M.l, top: M.t, width: pw, height: ph, borderRadius: 4 }} />
        <svg width={W} height={H} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {cat && rowLabels.map((l, i) => (
            <text key={`r${i}`} className="ch-cat" x={M.l - 8} y={M.t + (i + 0.5) * (ph / z.length)} textAnchor="end" dominantBaseline="middle">{l}</text>
          ))}
          {cat && colLabels.map((l, j) => (
            <text key={`c${j}`} className="ch-cat" x={M.l + (j + 0.5) * (pw / colLabels.length)} y={H - M.b + 16} textAnchor="middle">
              {String(l).includes(' ') ? [String(l).slice(0, String(l).indexOf(' ')), String(l).slice(String(l).indexOf(' ') + 1)]
                .map((part, k) => <tspan key={k} x={M.l + (j + 0.5) * (pw / colLabels.length)} dy={k ? 13 : 0}>{part}</tspan>) : l}
            </text>
          ))}
          {cat && cellText && z.map((row, i) => row.map((_, j) => (
            <text key={`t${i}-${j}`} x={M.l + (j + 0.5) * (pw / row.length)} y={M.t + (i + 0.5) * (ph / z.length)} textAnchor="middle"
              dominantBaseline="middle" style={{ fill: (z[i][j] - lo) / (hi - lo || 1) > 0.55 ? '#0f0e0d' : 'var(--ink)', fontSize: 12 }}>
              {cellText(i, j)}</text>
          )))}
          {cat && xTitle && <text className="ch-cat" x={M.l + pw / 2} y={H - 4} textAnchor="middle">{xTitle}</text>}
          {cat && yTitle && <text className="ch-cat" x={12} y={M.t + ph / 2} textAnchor="middle" transform={`rotate(-90 12 ${M.t + ph / 2})`}>{yTitle}</text>}
          {!cat && fTicks.map((v) => (
            <text key={v} x={M.l - 8} y={M.t + ph - (v / f[f.length - 1]) * ph} textAnchor="end" dominantBaseline="middle">{fmtF(v)}</text>
          ))}
          {!cat && [0, 0.25, 0.5, 0.75, 1].map((p) => (
            <text key={p} x={M.l + p * pw} y={H - M.b + 16} textAnchor="middle">{fmtT(p * tMax)}</text>
          ))}
          {!cat && <text x={W - M.r} y={H - 2} textAnchor="end">s</text>}
          {!cat && <text x={M.l - 8} y={M.t - 0} textAnchor="end" dominantBaseline="hanging">Hz</text>}
          <line ref={vline} className="ch-cross ch-cross--cell" style={{ display: 'none' }} />
          <line ref={hline} className="ch-cross ch-cross--cell" style={{ display: 'none' }} />
        </svg>
        <div ref={tipEl} className="chart-tip solid-glass" hidden />
      </div>
      <div className="row" style={{ gap: 8, fontSize: 11.5, color: 'var(--muted)', marginLeft: M.l }}>
        <span>{legend[0]}</span>
        <div style={{ width: 120, height: 6, borderRadius: 3, background: `linear-gradient(90deg, ${RAMP_VARS.join(',')})` }} />
        <span>{legend[1]}</span>
      </div>
    </div>
  );
}


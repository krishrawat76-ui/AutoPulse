// Chart 3 (spec 5G): "How the engine's sound changes with speed", the Campbell diagram in plain words. Engine speed (rpm) along
// the bottom, pitch (kHz, a log axis) up the side, each cell's brightness the average sound energy at that speed and pitch over
// this session. Speeds not visited stay empty. Over it: dashed lines that follow engine speed (1x, 2x, 4x), the knock band, the
// current rpm, and, in the status colour, stretches above this car's learned normal that follow no engine-speed line (so a
// fault reads as "not following engine speed"). The rpm axis auto-ranges to the speeds this car has visited. Canvas for the
// cells; hover, keyboard and touch are the shared chart hover (useChartHover): nothing re-renders per frame.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useWidth } from '../../../components/charts/useWidth.js';
import { placeTip, setAttrs, useChartHover } from '../../../components/charts/useChartHover.js';
import { Term } from '../../../components/Term.jsx';
import { useTheme } from '../../../theme.js';
import { rampIndex, rampLut } from '../../../components/charts/ramp.js';
import { useOnScreen } from '../../../components/charts/useOnScreen.js';
import { BASELINE_MIN, baselineFor } from '../labStore.js';
import { learningLine, significantRuns, toneOf } from './normalSpectrum.js';
import {
  F_MAX, F_MIN, FREQ_TICKS, RPM_STEP, clusterBoxes, contextsForRpm, followsEngine, levelWord, logHz, logPos, orderHz, pixelBins,
  relativeLevel, rpmRange, speedFill, speedMean, visitedRows,
} from './speedmap.js';

export const CAPTION = 'Lines follow engine speed. Bright patches off the lines are something else, like knock.';
const M = { l: 46, r: 48, t: 10, b: 24 };
const KNOCK = [5500, 8000];
const LINES = [1, 2, 4];                                   // the labelled engine-speed lines
const RAMP = Array.from({ length: 8 }, (_, i) => `var(--ramp-${i})`);

const fmtRpm = (v) => Math.round(v).toLocaleString('en-US');
const fmtK = (hz) => String(hz / 1000);

export default function SpeedMap({ store, rpm, context, status, height = 320 }) {
  const ref = useRef(null);
  const canvas = useRef(null);
  const W = Math.max(useWidth(ref), 320);
  const theme = useTheme();
  const vline = useRef(null), hline = useRef(null), tipEl = useRef(null);
  const sp = store.speed;
  const axes = store.axes;
  const H = height;
  const pw = W - M.l - M.r, ph = H - M.t - M.b;
  const [lo, hi] = rpmRange(sp);
  const fill = speedFill(sp);
  const seen = visitedRows(sp);
  const tone = toneOf(status);

  // everything the plot needs from the session's averages: one column of pixel rows per visited speed, the level range over
  // the visited cells only (so empty speeds never reach the ramp), and the boxes around stretches that stand out.
  // 5M step 4: a frame adds to one speed row (the current rpm), so each row's column and boxes are kept and only
  // recomputed when its seconds (or the normal it is compared with) changed; before, every row was rebuilt every second.
  const rowCache = useRef({ sp: null, ph: -1, nf: 0, px: null, rows: new Map() });
  const plot = useMemo(() => {
    if (!sp || !axes || !seen.length) return null;
    const nf = sp.nf, df = axes.spectrum[1] - axes.spectrum[0];
    const C = rowCache.current;
    if (C.sp !== sp || C.ph !== ph || C.nf !== nf) {
      C.sp = sp; C.ph = ph; C.nf = nf; C.rows = new Map();
      C.px = pixelBins(Math.max(1, ph), nf, df);
    }
    const px = C.px;
    const cols = new Map(), rowMeans = new Map(), items = [];
    let vmin = Infinity, vmax = -Infinity, anyNormal = false;
    for (const r of seen) {
      let e = C.rows.get(r);
      if (!e || e.n !== sp.n[r]) {
        const m = Float64Array.from({ length: nf }, (_, i) => speedMean(sp, r, i));
        const col = new Float32Array(px.length);
        let lo = Infinity, hi = -Infinity;
        for (let y = 0; y < px.length; y++) {
          let best = -Infinity;
          for (let i = px[y][0]; i <= px[y][1]; i++) if (m[i] > best) best = m[i];
          col[y] = best;
          if (best < lo) lo = best;
          if (best > hi) hi = best;
        }
        e = { n: sp.n[r], m, col, lo, hi, bkey: null, normal: false, items: [] };
        C.rows.set(r, e);
      }
      cols.set(r, e.col);
      rowMeans.set(r, e.m);
      if (e.lo < vmin) vmin = e.lo;
      if (e.hi > vmax) vmax = e.hi;
      // stretches above this car's normal for the speed (the warm normal first) that follow no engine-speed line
      if (sp.n[r] < 3) continue;
      const mid = r * RPM_STEP + RPM_STEP / 2;
      const ctxs = contextsForRpm(mid);
      const bkey = `${e.n}|${ctxs.map((c) => store.baselines[c]?.spectrum?.n ?? 0).join(',')}`;
      if (bkey !== e.bkey) {
        e.bkey = bkey;
        const b = ctxs.map((c) => baselineFor(store, c, 'spectrum')).find((x) => x.mean);
        e.normal = !!b;
        e.items = [];
        if (b) for (const { a, b: z } of significantRuns(e.m, b.mean, b.std)) if (!followsEngine(a, z, df, mid)) e.items.push({ r, a, b: z });
      }
      if (e.normal) anyNormal = true;
      items.push(...e.items);
    }
    return { df, nf, cols, vmin, vmax, boxes: clusterBoxes(items), anyNormal, rowMeans };
  }, [store, ph]);   // eslint-disable-line react-hooks/exhaustive-deps

  const xOf = (v) => M.l + ((v - lo) / (hi - lo)) * pw;
  const yOf = (hz) => M.t + (1 - logPos(hz)) * ph;

  // the cells, on a canvas: each visited speed is one block of columns, each pixel row the loudest bin under it (5M step 4:
  // the ramp from a lookup table, one reused offscreen column, and nothing drawn while the chart is off screen)
  const onScreen = useOnScreen(ref);
  const off = useRef(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c || pw <= 0 || ph <= 0 || !onScreen) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(pw * dpr), chh = Math.round(ph * dpr);
    if (c.width !== cw || c.height !== chh) { c.width = cw; c.height = chh; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    if (!plot) return;
    const lut = rampLut(theme);
    const span = plot.vmax - plot.vmin || 1;
    let o = off.current;
    if (!o || o.canvas.height !== ph) {
      const el = document.createElement('canvas');
      el.height = ph; el.width = 1;
      const og = el.getContext('2d');
      o = off.current = { canvas: el, g: og, img: og.createImageData(1, ph) };
    }
    const d = o.img.data;
    g.imageSmoothingEnabled = false;
    for (const [r, col] of plot.cols) {
      const x0 = (r * RPM_STEP - lo) / (hi - lo) * pw, x1 = ((r + 1) * RPM_STEP - lo) / (hi - lo) * pw;
      if (x1 <= 0 || x0 >= pw) continue;
      for (let y = 0; y < ph; y++) {
        const q = rampIndex(col[y], plot.vmin, span) * 3, k = y * 4;
        d[k] = lut[q]; d[k + 1] = lut[q + 1]; d[k + 2] = lut[q + 2]; d[k + 3] = 255;
      }
      o.g.putImageData(o.img, 0, 0);
      g.drawImage(o.canvas, 0, 0, 1, ph, Math.floor(x0 * dpr), 0, Math.max(1, Math.ceil((x1 - x0) * dpr)), c.height);
    }
  }, [plot, pw, ph, lo, hi, theme, onScreen]);

  const peakBin = (r) => {
    const m = plot?.rowMeans.get(r);
    if (!m) return 1;
    const i0 = Math.max(1, Math.round(F_MIN / plot.df)), i1 = Math.min(plot.nf - 1, Math.round(F_MAX / plot.df));
    let best = i0;
    for (let i = i0; i <= i1; i++) if (m[i] > m[best]) best = i;
    return best;
  };
  const hover = useChartHover({
    n: seen.length,
    label: 'Speed map. Arrow keys step through the engine speeds this car has run at.',
    pick: (px, py) => {
      if (!plot || px < M.l || px > M.l + pw || py < M.t || py > M.t + ph) return null;
      const r = Math.floor((lo + ((px - M.l) / pw) * (hi - lo)) / RPM_STEP);
      const i = Math.max(1, Math.min(plot.nf - 1, Math.round(logHz(1 - (py - M.t) / ph) / plot.df)));
      return { r, i };
    },
    draw: (k) => {
      if (k == null || !plot) { setAttrs(vline.current, null); setAttrs(hline.current, null); placeTip(tipEl.current, null); return; }
      const r = typeof k === 'number' ? seen[k] : k.r;
      const i = typeof k === 'number' ? peakBin(r) : k.i;
      const mid = r * RPM_STEP + RPM_STEP / 2, hz = i * plot.df;
      const cx = xOf(mid), cy = yOf(hz);
      setAttrs(vline.current, { x1: cx, x2: cx, y1: M.t, y2: M.t + ph });
      setAttrs(hline.current, { x1: M.l, x2: M.l + pw, y1: cy, y2: cy });
      const head = `${fmtRpm(mid)} rpm · ${(hz / 1000).toFixed(1)} kHz`;
      if (!sp.n[r]) { placeTip(tipEl.current, { head, note: 'not visited yet' }, { x: cx, y: cy }, { w: W, h: H }); return; }
      const v = speedMean(sp, r, i);
      const t = relativeLevel(sp, r, i);                      // against the same pitch at the other speeds
      const above = plot.boxes.some((b) => r >= b.r0 && r <= b.r1 && i >= b.a && i <= b.b);
      placeTip(tipEl.current, {
        head, rows: [{ label: 'Average', value: v.toFixed(0), unit: 'dB' }], note: `${levelWord(t)}${above ? ' (above normal)' : ''}`,
      }, { x: cx, y: cy }, { w: W, h: H });
    },
  });
  useLayoutEffect(() => { hover.redraw(); });

  // axes
  const step = hi - lo <= 3500 ? 500 : 1000;
  const xt = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) xt.push(v);
  const lines = LINES.map((k) => {
    const pts = [];
    for (let v = lo; v <= hi + 1; v += (hi - lo) / 40) {
      const hz = orderHz(Math.min(v, hi), k);
      if (hz >= F_MIN && hz <= F_MAX) pts.push([xOf(Math.min(v, hi)), yOf(hz)]);
    }
    return { k, pts, end: pts.length ? pts[pts.length - 1] : null };
  }).filter((l) => l.pts.length > 1);
  const normalNote = seen.length && plot && !plot.anyNormal ? learningLine(baselineFor(store, context, 'spectrum').n, BASELINE_MIN) : null;
  const note = !fill.done ? 'Drive through more speeds to fill this in.' : normalNote;

  return (
    <div className="chart sm" ref={ref}>
      {note && <p className="sm-note">{note}</p>}
      <div className="chart-hover" style={{ position: 'relative', height: H }} {...hover.props}>
        <canvas ref={canvas} style={{ position: 'absolute', left: M.l, top: M.t, width: pw, height: ph }} />
        <svg width={W} height={H} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} aria-hidden>
          <rect x={M.l} y={M.t} width={pw} height={ph} fill="none" stroke="var(--grid)" />
          <rect x={M.l} y={yOf(KNOCK[1])} width={pw} height={yOf(KNOCK[0]) - yOf(KNOCK[1])} fill="var(--band)" fillOpacity="0.55" />
          <text x={M.l + 6} y={yOf(KNOCK[1]) + 11} style={{ fill: 'var(--critical)', fontFamily: 'var(--sans)' }}>knock band</text>
          {FREQ_TICKS.map((v) => (
            <g key={v}>
              <line x1={M.l} x2={M.l + pw} y1={yOf(v)} y2={yOf(v)} stroke="var(--grid)" />
              <text x={M.l - 6} y={yOf(v)} textAnchor="end" dominantBaseline="middle">{fmtK(v)}</text>
            </g>
          ))}
          <text transform={`rotate(-90 9 ${M.t + ph / 2})`} x={9} y={M.t + ph / 2} textAnchor="middle" dominantBaseline="middle" style={{ fontFamily: 'var(--sans)' }}>kHz</text>
          {xt.map((v) => <text key={v} x={xOf(v)} y={M.t + ph + 14} textAnchor="middle">{fmtRpm(v)}</text>)}
          <text x={M.l + pw + 24} y={M.t + ph + 14} style={{ fontFamily: 'var(--sans)' }}>rpm</text>
          {lines.map((l) => (
            <polyline key={l.k} points={l.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--text-1)" strokeOpacity="0.6" strokeWidth="1" strokeDasharray="4 4" />
          ))}
          {plot?.boxes.map((b) => (
            <rect key={`${b.r0}-${b.a}`} x={xOf(b.r0 * RPM_STEP)} y={yOf((b.b + 0.5) * plot.df)} width={xOf((b.r1 + 1) * RPM_STEP) - xOf(b.r0 * RPM_STEP)}
              height={yOf((b.a - 0.5) * plot.df) - yOf((b.b + 0.5) * plot.df)} rx="3" fill="none" stroke={tone} strokeWidth="1.6" />
          ))}
          {rpm >= lo && rpm <= hi && <line x1={xOf(rpm)} x2={xOf(rpm)} y1={M.t} y2={M.t + ph} stroke="var(--text-max)" strokeOpacity="0.85" strokeWidth="1" />}
          <line ref={vline} className="ch-cross ch-cross--cell" style={{ display: 'none' }} />
          <line ref={hline} className="ch-cross ch-cross--cell" style={{ display: 'none' }} />
        </svg>
        {lines.map((l) => (
          <span key={l.k} className="sm-orderlab" style={{ left: l.end[0] + 4, top: l.end[1] - 9 }}>
            <Term id="engineOrders">{l.k}×</Term>
          </span>
        ))}
        <div ref={tipEl} className="chart-tip solid-glass" hidden />
      </div>
      <div className="sm-legend">
        <span>quiet</span>
        <i style={{ background: `linear-gradient(90deg, ${RAMP.join(',')})` }} />
        <span>loud</span>
        <span className="spacer" />
        <Term id="speedMap">About this map</Term>
      </div>
    </div>
  );
}

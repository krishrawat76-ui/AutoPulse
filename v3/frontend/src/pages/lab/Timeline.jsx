// Timeline: the last 180 s of both detectors on one time axis, so the verdict and the charts can
// never seem to disagree. The top lane is the deviation from this car's normal against its own
// threshold (it can only raise an advisory). The bottom lane is the classifier: its non-healthy share
// and, underneath, the seconds it actually confirmed a fault (that is what raises the alarm). Dragging
// on either lane, or the arrow keys, picks a past second for every evidence view; Esc returns to live. The lane and
// threshold labels are short glossary terms over the chart (HTML, so they can carry hover cards; spec 5B).
import { useLayoutEffect, useRef } from 'react';
import { scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import { useWidth } from '../../components/charts/useWidth.js';
import { nearestIndex, placeTip, setAttrs } from '../../components/charts/useChartHover.js';
import { Term } from '../../components/Term.jsx';
import CardHead from './CardHead.jsx';

const SPAN = 180;
const M = { l: 64, r: 18, t: 50, b: 26 };            // top: two rows of event labels; left gutter: the lane axes and their labels fit inside the card
const DEV_H = 112, GAP = 22, CLS_H = 52, STRIP = 8;
const SEV = { critical: 'var(--p1)', warning: 'var(--p2)', info: 'var(--p4)' };

/** Runs of consecutive stored seconds with the same non-ok status, as [{ from, to, status }]. */
function runs(frames) {
  const out = [];
  for (const f of frames) {
    const s = f.engine.status;
    const last = out[out.length - 1];
    if (s === 'ok') continue;
    if (last && last.status === s && f.clock - last.to <= 2) last.to = f.clock;
    else out.push({ from: f.clock, to: f.clock, status: s });
  }
  return out;
}

/**
 * Where the deviation first rose above its threshold for this episode: the earliest upward crossing
 * from 30 s before the fault was confirmed onwards, or, with no fault, the most recent crossing.
 */
function firstCrossing(rows, thr, onset) {
  const ups = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1].anomaly, b = rows[i].anomaly;
    if (b != null && b >= thr && (a == null || a < thr)) ups.push(rows[i].clock);
  }
  if (onset == null) return ups[ups.length - 1] ?? null;
  return ups.find((c) => c >= onset - 30) ?? null;
}

/**
 * Event labels without collisions (B14): each label is kept inside [x0, x1]; one that would overlap a label
 * already placed tries the other side of its line, then one line down (up to `drop` lines), else it is left out.
 * Higher priority goes first. A line is 15 px: an 11 px mono label's box is about 14 px tall.
 * labels: [{ key, x, y, text, anchor: 'start' | 'end', prio, cls }] -> the placed ones, with their final x/y.
 */
const textW = (t, px = 6.6) => t.length * px + 4;
function placeLabels(labels, x0, x1, { line = 15, drop = 1 } = {}) {
  const out = [];
  // a label's left edge on one side of its line, kept inside the card
  const fit = (l, anchor, w) => {
    const at = anchor === l.anchor ? l.x : l.flipX ?? l.x;
    return [anchor, Math.min(Math.max(anchor === 'end' ? at - w : at, x0), x1 - w)];
  };
  for (const l of [...labels].sort((a, b) => b.prio - a.prio)) {
    const w = textW(l.text);
    const other = l.anchor === 'end' ? 'start' : 'end';
    const tries = [];
    for (let k = 0; k <= drop; k++) for (const a of [l.anchor, other]) tries.push([k, ...fit(l, a, w)]);
    for (const [k, anchor, left] of tries) {
      const y = l.y + k * line;
      const box = [left, y - 11, left + w, y + 4];
      if (!out.some((o) => box[0] < o.box[2] && box[2] > o.box[0] && box[1] < o.box[3] && box[3] > o.box[1])) {
        out.push({ ...l, y, anchor, tx: anchor === 'end' ? left + w : left, box });
        break;
      }
    }
  }
  return out;
}

export default function Timeline({ rows, frames, now, threshold, onset, inspect, onInspect }) {
  const ref = useRef(null);
  const W = Math.max(useWidth(ref), 320);
  const H = M.t + DEV_H + GAP + CLS_H + M.b;
  const devTop = M.t, devBot = M.t + DEV_H;
  const clsTop = devBot + GAP, clsBot = clsTop + CLS_H;

  const x = scaleLinear().domain([now - SPAN, now]).range([M.l, W - M.r]).clamp(true);
  const yDev = scaleLinear().domain([0, 10]).range([devBot, devTop]);
  const yCls = scaleLinear().domain([0, 1]).range([clsBot - STRIP - 4, clsTop]);
  const shown = rows.filter((r) => r.clock >= now - SPAN);
  const dev = line().defined((r) => r.anomaly != null).x((r) => x(r.clock)).y((r) => yDev(Math.min(10, r.anomaly)))(shown);
  const cls = line().defined((r) => r.healthy_p != null).x((r) => x(r.clock)).y((r) => yCls(1 - r.healthy_p))(shown);
  const segs = runs(frames);
  const seenFrom = frames[0]?.clock;
  const crossing = firstCrossing(shown, threshold, onset);

  // hover (spec 5B Part D): a crosshair on the nearest second, that lane highlighted and the other dimmed, and a
  // tooltip "2.4 · 3.5 line · −42 s". Pointer moves are handled once per frame and drawn through refs. The scrub
  // (drag, arrow keys) is unchanged; while the chart has focus the tooltip follows the inspected second.
  const cross = useRef(null), dot = useRef(null), tipEl = useRef(null);
  const devPath = useRef(null), clsPath = useRef(null);
  const hov = useRef({ raf: 0, p: null });
  const clocks = shown.map((r) => r.clock);
  const drawAt = (clock, lane) => {
    const paths = { dev: devPath.current, cls: clsPath.current };
    if (clock == null) {
      setAttrs(cross.current, null); setAttrs(dot.current, null); placeTip(tipEl.current, null);
      for (const el of Object.values(paths)) if (el) { el.style.opacity = ''; el.style.strokeWidth = ''; }
      return;
    }
    const r = shown[nearestIndex(clocks, clock)];
    if (!r) return;
    const cx = x(r.clock);
    const v = lane === 'cls' ? (r.healthy_p == null ? null : 1 - r.healthy_p) : r.anomaly;
    const cy = v == null ? null : lane === 'cls' ? yCls(v) : yDev(Math.min(10, v));
    setAttrs(cross.current, { x1: cx, x2: cx, y1: devTop - 4, y2: clsBot });
    setAttrs(dot.current, cy == null ? null : { cx, cy });
    for (const [k, el] of Object.entries(paths)) {
      if (!el) continue;
      el.style.opacity = k === lane ? 1 : 0.25;
      el.style.strokeWidth = k === lane ? `${k === 'dev' ? 2.25 : 2}px` : '';
    }
    const ago = now - r.clock;
    placeTip(tipEl.current, {
      head: lane === 'cls' ? 'Classifier' : 'Deviation',
      note: `${v == null ? '–' : lane === 'cls' ? v.toFixed(2) : v.toFixed(1)} · ${lane === 'cls' ? '0.50' : threshold} line · ${ago ? `−${ago} s` : 'now'}`,
    }, { x: cx, y: cy ?? devTop }, { w: W, h: H });
  };
  const laneAt = (py) => (py > devBot + GAP / 2 ? 'cls' : 'dev');
  const onHover = (e) => {
    const r = ref.current.getBoundingClientRect();
    hov.current.p = { px: e.clientX - r.left, py: e.clientY - r.top };
    if (hov.current.raf) return;
    hov.current.raf = requestAnimationFrame(() => {
      hov.current.raf = 0;
      const p = hov.current.p;
      if (p) drawAt(p.px < M.l || p.px > W - M.r ? null : x.invert(p.px), laneAt(p.py));
    });
  };
  useLayoutEffect(() => {                         // new data, or a new inspected second from the keyboard
    const p = hov.current.p;
    if (p) drawAt(p.px < M.l || p.px > W - M.r ? null : x.invert(p.px), laneAt(p.py));
    else if (document.activeElement === ref.current && inspect != null) drawAt(inspect, 'dev');
    else if (document.activeElement === ref.current) drawAt(null);
  });
  useLayoutEffect(() => () => cancelAnimationFrame(hov.current.raf), []);

  // scrubbing: only seconds the lab has stored signals for can be inspected
  const pick = (clientX) => {
    if (!frames.length) return;
    const r = ref.current.getBoundingClientRect();
    const c = Math.round(x.invert(clientX - r.left));
    const lo = frames[0].clock, hi = frames[frames.length - 1].clock;
    onInspect(c >= hi ? null : Math.max(lo, c));
  };
  const onKey = (e) => {
    if (!frames.length) return;
    const lo = frames[0].clock, hi = frames[frames.length - 1].clock;
    const cur = inspect ?? hi;
    if (e.key === 'ArrowLeft') onInspect(Math.max(lo, cur - (e.shiftKey ? 10 : 1)));
    else if (e.key === 'ArrowRight') onInspect(cur + (e.shiftKey ? 10 : 1) >= hi ? null : cur + (e.shiftKey ? 10 : 1));
    else if (e.key === 'End' || e.key === 'Escape') onInspect(null);
    else return;
    e.preventDefault();
  };
  const ago = (c) => `−${now - c} s`;
  const markers = [[crossing, `first above ${threshold}`, 1], [onset, 'fault confirmed', 2]]
    .filter(([c]) => c != null && c >= now - SPAN);
  const placed = placeLabels([
    // recent markers sit near the right edge: their labels go on the left of the line there
    ...markers.map(([c, label, prio]) => {
      const left = x(c) > W - 240;
      return { key: label, x: left ? x(c) - 4 : x(c) + 4, flipX: left ? x(c) + 4 : x(c) - 4, y: M.t - 38, text: `${label} · ${ago(c)}`,
        anchor: left ? 'end' : 'start', prio, cls: 'lab-tl__marker-label' };
    }),
    ...(seenFrom != null && seenFrom > now - SPAN ? [{ key: 'unseen', x: x(seenFrom) - 6, flipX: x(seenFrom) + 6, y: clsBot - 2,
      text: 'before this page: no stored signals', anchor: 'end', prio: 0, cls: 'lab-tl__unseen' }] : []),
  ], M.l, W - M.r);

  return (
    <section className="panel panel-pad lab-timeline" aria-labelledby="lab-tl-title">
      <CardHead id="lab-tl-title" title={<Term id="timeline" />} section="timeline">
        <span className="t-secondary">last 3 min</span>
      </CardHead>
      <div className="lab-tl__wrap">
        <div ref={ref} id="lab-timeline" className="chart lab-tl" tabIndex={0} role="slider" aria-label="Inspect a past second"
          aria-valuemin={-SPAN} aria-valuemax={0} aria-valuenow={inspect == null ? 0 : inspect - now}
          aria-valuetext={inspect == null ? 'live' : `${now - inspect} seconds ago`} onKeyDown={onKey}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e.clientX); onHover(e); }}
          onPointerMove={(e) => { if (e.buttons === 1) pick(e.clientX); onHover(e); }}
          onPointerLeave={() => { hov.current.p = null; drawAt(null); }} onBlur={() => { if (!hov.current.p) drawAt(null); }}>
          <svg width={W} height={H} aria-hidden>
            {/* deviation lane */}
            {[0, 5, 10].map((v) => (
              <g key={v}>
                <line x1={M.l} x2={W - M.r} y1={yDev(v)} y2={yDev(v)} stroke="var(--grid)" />
                <text x={M.l - 8} y={yDev(v)} textAnchor="end" dominantBaseline="middle">{v}</text>
              </g>
            ))}
            <line className="lab-tl__thr" x1={M.l} x2={W - M.r} y1={yDev(threshold)} y2={yDev(threshold)} />
            <path ref={devPath} className="ch-line" d={dev} fill="none" stroke="var(--trace)" strokeWidth="1.75" strokeLinejoin="round" />

            {/* classifier lane */}
            {[0, 1].map((v) => <line key={v} x1={M.l} x2={W - M.r} y1={yCls(v)} y2={yCls(v)} stroke="var(--grid)" />)}
            <line className="lab-tl__thr" x1={M.l} x2={W - M.r} y1={yCls(0.5)} y2={yCls(0.5)} />
            {[[0, '0'], [0.5, '0.5'], [1, '1.0']].map(([v, t]) => (
              <text key={t} x={M.l - 8} y={yCls(v)} textAnchor="end" dominantBaseline="middle">{t}</text>
            ))}
            <path ref={clsPath} className="ch-line" d={cls} fill="none" stroke="var(--s3)" strokeWidth="1.5" strokeLinejoin="round" />
            {segs.map((s) => (
              <rect key={s.from} x={x(s.from - 0.5)} width={Math.max(2, x(s.to + 0.5) - x(s.from - 0.5))} y={clsBot - STRIP} height={STRIP}
                fill={SEV[s.status]} />
            ))}

            {/* time axis */}
            <line x1={M.l} x2={W - M.r} y1={clsBot} y2={clsBot} stroke="var(--axis)" />
            {[180, 150, 120, 90, 60, 30, 0].map((s) => (
              <text key={s} x={x(now - s)} y={clsBot + 16} textAnchor="middle">{s ? `−${s} s` : 'now'}</text>
            ))}

            {markers.map(([c, label]) => (
              <line key={label} className="lab-tl__marker-line" x1={x(c)} x2={x(c)} y1={M.t - 14} y2={clsBot} />
            ))}
            {placed.map((l) => <text key={l.key} className={l.cls} x={l.tx} y={l.y} textAnchor={l.anchor}>{l.text}</text>)}

            <line ref={cross} className="ch-cross" style={{ display: 'none' }} />
            <circle ref={dot} r="4" className="ch-dot" fill="var(--text-max)" style={{ display: 'none' }} />
            {inspect != null && (
              <g className="lab-tl__cursor">
                <line x1={x(inspect)} x2={x(inspect)} y1={devTop - 4} y2={clsBot} />
                <rect x={x(inspect) - 30} y={clsBot + 4} width="60" height="17" rx="2" />
                <text x={x(inspect)} y={clsBot + 16} textAnchor="middle">{ago(inspect)}</text>
              </g>
            )}
          </svg>
          <div ref={tipEl} className="chart-tip solid-glass" hidden />
        </div>
        {/* lane and threshold labels: where the SVG text was, as hover-card terms (outside the slider) */}
        <div className="lab-tl__labels">
          <span className="lab-tl__lane" style={{ left: M.l, top: devTop - 20 }}><Term id="deviation" /></span>
          <span className="lab-tl__thr-label" style={{ left: M.l + 4, top: yDev(threshold) - 19 }}>
            <Term id="devLine" vars={{ threshold }}><span className="num">{threshold}</span></Term>
          </span>
          <span className="lab-tl__lane" style={{ left: M.l, top: clsTop - 20 }}><Term id="classifier" /></span>
          <span className="lab-tl__thr-label" style={{ left: M.l + 4, top: yCls(0.5) - 19 }}>
            <Term id="alarmLine"><span className="num">0.50</span></Term>
          </span>
        </div>
      </div>
      <p className="chart-caption">Drag, or use ← →, to look back.</p>
    </section>
  );
}

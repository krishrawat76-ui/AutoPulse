import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Power } from 'lucide-react';
import { useNavTarget } from '../assistant/nav.js';
import LineChart from '../components/charts/LineChart.jsx';
import Heatmap from '../components/charts/Heatmap.jsx';
import { VBars } from '../components/charts/Bars.jsx';
import { Tabs } from '../components/ui.jsx';
import BarPills from '../components/BarPills.jsx';
import { prio, prioColor } from '../components/hmi.jsx';
import { useLive, series } from '../live.jsx';
import { baselineFor, labStore, sigAt, useLabStore } from './lab/labStore.js';
import { contextWords, duration, faultShare, onset, shortClass } from './lab/derive.js';
import Verdict from './lab/Verdict.jsx';
import Detectors from './lab/Detectors.jsx';
import ModelDrawer from './lab/ModelDrawer.jsx';
import Evidence, { chooseEvidence } from './lab/Evidence.jsx';
import Cycle from './lab/Cycle.jsx';
import WhyWhere from './lab/WhyWhere.jsx';
import Recorder from './lab/Recorder.jsx';
import { describeCycle, foldCycle } from './lab/cycle.js';
import Timeline from './lab/Timeline.jsx';
import './lab/lab.css';
import RealClip from './RealClip.jsx';
import LiveAudio from './LiveAudio.jsx';
import { CarPins, useCarShot } from '../stage/stage.jsx';
import { FAULT_WORDS, displayZones, modelsOf } from '../copy/ladder.js';
import { voteTable } from '../copy/votes.js';

const VIEWS = [
  ['time', 'Waveform'], ['spectrum', 'Spectrum'], ['spectrogram', 'Spectrogram'],
  ['envelope', 'Envelope'], ['orders', 'Orders'], ['crank', 'Crank speed'],
];
const WHY = {
  time: 'First 200 ms of the window, every 6th sample (4 kHz, not anti-alias filtered: high-frequency ringing appears folded). One impulse per firing.',
  spectrum: 'Where the energy sits. Knock lifts the 5.5–8 kHz band; belt squeal is a narrow tone at 2.5–3.5 kHz.',
  spectrogram: 'How the spectrum changes inside one second. This image is what the CNN looks at.',
  envelope: 'How often impacts repeat. A bearing defect shows as a peak at its defect frequency.',
  orders: 'Energy at multiples of crank speed. 0.5× rises with misfire, 1× with imbalance; 2× is normal firing.',
  crank: 'Speed change on every firing. A misfiring cylinder stops pushing, so the crank slows on its turn.',
};
// what each fault sounds like (the Fault library in the sidebar)
const SOUND = {
  healthy: 'Even firing, nothing ringing.',
  knock: 'Sharp ringing at 5.5–8 kHz after firings.',
  misfire: 'One cylinder skips: the crank slows once per cycle.',
  valve_tick: 'A click once per engine cycle, 4–7 kHz.',
  bearing: 'Impacts repeating at a bearing-defect rate.',
  belt_squeal: 'A narrow tone near 3 kHz.',
  imbalance: 'Strong vibration at crank speed.',
};
const SECTIONS = [['lab-cycle', 'Engine cycle'], ['lab-evidence', 'Evidence'], ['lab-why', 'Why · where · what next'], ['lab-timeline', 'Timeline'], ['lab-signals', 'Signals']];

const MODES = [['live', 'Live engine'], ['real', 'Sixth sense']];
const AUDIO = [['mic', 'Listen'], ['clip', 'Upload a clip']];

/** Live engine: the paired vehicle, one second at a time. Sixth sense: a real engine through the models
 *  trained on real recordings, either the microphone listening continuously (Listen) or a clip (upload,
 *  record 10 s, or a sample). Without a vehicle the page opens on Sixth sense. "Activate sixth sense" in the
 *  header opens it with the microphone armed: goTo({ page: 'signatures', mode: 'real', audio: 'mic', arm: true }). */
export default function Signatures() {
  const { latest } = useLive();
  const [picked, setPicked] = useState(null);
  useNavTarget('signatures', 'mode', setPicked);
  const mode = picked || (latest ? 'live' : 'real');
  const tabs = <Tabs items={MODES} value={mode} onChange={setPicked} />;
  if (mode === 'live' && latest) return <Lab modeTabs={tabs} />;
  return (
    <div className="stack tl-auto">
      {tabs}
      {mode === 'real' ? <EngineAudio /> : (
        <div className="empty">
          <div className="empty-ico"><Power size={28} strokeWidth={1.5} /></div>
          <h2>No vehicle streaming</h2>
          <p className="note">Connect a vehicle with the link icon at the top right, or switch to Sixth sense.</p>
        </div>
      )}
    </div>
  );
}

/** Every way of feeding a real engine's sound in, in one place. */
function EngineAudio() {
  const [src, setSrc] = useState('mic');
  const [arm, setArm] = useState(false);
  useNavTarget('signatures', 'audio', setSrc);
  useNavTarget('signatures', 'arm', (a) => { setSrc('mic'); setArm(Boolean(a)); });
  return (
    <div className="stack">
      <div className="audio-switch"><Tabs items={AUDIO} value={src} onChange={setSrc} /></div>
      {src === 'clip' ? <RealClip /> : <LiveAudio autoStart={arm} />}
    </div>
  );
}

/** The last 60 s as a row of ticks (spec 03 §4 KPI row). values: 0..1 heights; hot: ticks drawn in colour. */
function Barcode({ values, hot = () => false, color }) {
  const v = values.slice(-60);
  return (
    <div className="barcode" aria-hidden style={color ? { '--bc': color } : undefined}>
      {Array.from({ length: 60 - v.length }, (_, i) => <i key={`p${i}`} style={{ height: '2px', opacity: 0.2 }} />)}
      {v.map((x, i) => <i key={i} className={hot(x, i) ? 'hot' : ''} style={{ height: `${Math.max(8, Math.min(1, x.h) * 100)}%` }} />)}
    </div>
  );
}

/** Model votes (B4): one row per class with its full name, one column per model, dot area = share; the
 *  classes sorted by their summed share, so the winner is the top row. Top 4, the rest behind "N more". */
function Votes({ engine, all }) {
  const { models, rows } = voteTable(engine);
  if (!models.length || !rows.length) return <p className="note muted">No vote this second.</p>;
  const color = prioColor(prio(engine.status)) ?? 'var(--text-max)';
  const shown = all || rows.length <= 5 ? rows : rows.slice(0, 4);
  return (
    <>
      <div className="votes" role="table" aria-label="Each model's share for each class this second"
        style={{ gridTemplateColumns: `minmax(0, 1fr) repeat(${models.length}, max-content)`, '--vc': color }}>
        <span role="columnheader" />
        {models.map((m) => <span key={m} role="columnheader" className="m">{m}</span>)}
        {shown.map((r) => [
          <span key={`${r.k}-n`} role="rowheader" className={`c ${r.top.some(Boolean) ? 'win' : ''}`}>{r.name}</span>,
          ...r.shares.map((x, i) => {
            const d = 4 + Math.sqrt(x) * 12;
            return (
              <span key={`${r.k}-${i}`} role="cell" className="dc" title={`${models[i]} · ${r.name} ${Math.round(x * 100)}%`}>
                <i className={`d ${r.top[i] ? 'top' : ''}`} style={{ width: d, height: d }} />
              </span>
            );
          }),
        ])}
      </div>
    </>
  );
}

// where each sensor sits on the engine, for its pin: [forward, up, side] from the engine centre (metres)
const SENSOR_PINS = {
  mic: [0.1, 0.32, 0.0],
  accel: [-0.12, -0.06, 0.32],
  crank: [0.05, -0.32, -0.05],
  belt: [0.36, 0.04, 0.36],
};

function Lab({ modeTabs }) {
  const { latest, history, serviced, replay } = useLive();
  const store = useLabStore();
  const frames = store.frames;
  const [view, setView] = useState('spectrum');
  useNavTarget('signatures', 'tab', setView);          // Ask AutoPulse can open a signal view
  const [drawer, setDrawer] = useState(false);
  const [allVotes, setAllVotes] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  // a past second picked on the timeline (row.clock), or null for live
  const [inspect, setInspect] = useState(null);
  const { sig, engine } = latest;
  const slot = useRef(null);
  const chips = { mic: useRef(null), accel: useRef(null), crank: useRef(null) };
  // the persistent car dives into its engine bay here (x-ray); with the engine off it waits off stage
  useCarShot(slot, { shot: engine.state === 'off' || !sig ? 'away' : 'engine-dive', anchor: 0.68 });
  const past = inspect == null ? null : frames.find((f) => f.clock === inspect) ?? null;
  const pastSig = useMemo(() => past && sigAt(past, store.axes, sig.orders.labels), [past, store.axes, sig?.orders.labels]);
  const shownSig = pastSig ?? sig;
  const fold = useMemo(() => shownSig && foldCycle(shownSig.time.y, shownSig.rpm), [shownSig]);

  useEffect(() => {                         // the picked second has scrolled out of the buffer: back to live
    if (inspect != null && !past) setInspect(null);
  }, [inspect, past]);
  useEffect(() => {
    if (inspect == null || drawer) return undefined;
    const onKey = (e) => e.key === 'Escape' && setInspect(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspect, drawer]);

  if (engine.state === 'off' || !sig) {
    return (
      <div className="stack tl-auto">
        {modeTabs}
        <div className="empty">
          <div className="empty-ico"><Power size={28} strokeWidth={1.5} /></div>
          <h2>Engine off</h2>
          <p className="note">Start the engine on the vehicle laptop. Its block vibration streams here once a second.</p>
        </div>
      </div>
    );
  }
  const onServiced = () => { serviced(); labStore.forgetBaseline(); };
  const shownEngine = past ? { ...engine, ...past.engine } : engine;
  const cycleBase = baselineFor(store, shownEngine.context, 'cycle');
  const where = describeCycle(fold, shownSig.crank.dev, cycleBase.mean ? cycleBase : null);
  const ev = chooseEvidence(shownSig, shownEngine, store);
  const fault = engine.fault ?? 'healthy';
  const start = onset(frames, fault);
  const isFault = fault !== 'healthy' && fault !== 'unsure';
  const zones = displayZones(latest);
  const tone = prioColor(prio(zones.engine));
  const { agree, total } = modelsOf(engine);
  const H = history.slice(-60);
  const rpmMax = Math.max(1000, ...series(H, 'rpm').filter(Number.isFinite));
  const F = frames.slice(-60);
  const beltish = fault === 'belt_squeal' || fault === 'bearing';
  const pinItems = [
    { id: 'mic', zone: 'engine', at: SENSOR_PINS.mic, status: zones.engine ?? 'ok', chip: chips.mic },
    { id: 'accel', zone: 'engine', at: SENSOR_PINS.accel, status: zones.engine ?? 'ok', chip: chips.accel },
    { id: beltish ? 'belt' : 'crank', zone: 'engine', at: beltish ? SENSOR_PINS.belt : SENSOR_PINS.crank, status: zones.engine ?? 'ok', chip: chips.crank },
  ];

  return (
    <div className="lab">
      <BarPills>
        <span className="hpill">{contextWords(engine.context)}</span>
        <span className="hpill"><span className="num">{Math.round(sig.rpm).toLocaleString('en-US')}</span> rpm</span>
        {engine.source === 'simulated' && <span className="hpill quiet">Illustrative data</span>}
      </BarPills>

      <div className="lh">
        <aside className="lh-side glass tl" style={{ '--i': 0 }}>
          {modeTabs}
          <div>
            <h3>Views</h3>
            <nav className="lh-views" aria-label="Signature lab sections">
              {SECTIONS.map(([id, name]) => (
                <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{name}</a>
              ))}
              <button onClick={() => setDrawer(true)}>Model details</button>
            </nav>
          </div>
          <div>
            <h3>Fault library</h3>
            <div className="lh-lib">
              {Object.keys(SOUND).map((id) => (
                <div key={id} className={`f ${fault === id ? 'on' : ''}`} style={fault === id && tone ? { '--fc': tone } : undefined}>
                  <b>{FAULT_WORDS[id]}</b><span>{SOUND[id]}</span>
                </div>
              ))}
            </div>
          </div>
          {import.meta.env.DEV && !replay && <Recorder history={history} vehicle={latest.vehicle} />}
        </aside>

        <div className="lh-slot car-slot" ref={slot}>
          <div className="lh-head tl" style={{ '--i': 1 }} data-spot="sig-verdict">
            <Verdict latest={latest} frames={frames} ev={past ? chooseEvidence(sig, engine, store) : ev} />
          </div>
          <span className="car-chip tl" ref={chips.mic} style={{ '--i': 2, right: '4%', top: '10%' }}>
            <span className={`sdot s-${zones.engine ?? 'ok'}`} />Microphone<span className="v">engine sound</span>
          </span>
          <span className="car-chip tl" ref={chips.accel} style={{ '--i': 3, right: '2%', top: '46%' }}>
            <span className={`sdot s-${zones.engine ?? 'ok'}`} />Accelerometer<span className="v">block, 24 kHz</span>
          </span>
          <span className="car-chip tl" ref={chips.crank} style={{ '--i': 4, left: '52%', bottom: '8%' }}>
            <span className={`sdot s-${zones.engine ?? 'ok'}`} />{beltish ? 'Belt and pulley' : 'Crank speed'}<span className="v">{beltish ? 'accessory drive' : 'every firing'}</span>
          </span>
          <CarPins items={pinItems} />
        </div>

        <div className="lh-det tl" style={{ '--i': 2 }}>
          <Detectors engine={engine} onServiced={onServiced} />
        </div>

        <div className="lh-kpis">
          <div className="kpi4 glass tl" style={{ '--i': 3 }}>
            <span className="label">Engine speed</span>
            <span className="v num">{Math.round(sig.rpm).toLocaleString('en-US')}<small>rpm</small></span>
            <Barcode values={H.map((r) => ({ h: (r.rpm ?? 0) / rpmMax }))} />
          </div>
          <div className="kpi4 glass tl" style={{ '--i': 4 }}>
            <span className="label">Deviation</span>
            <span className="v num">{(engine.anomaly ?? 0).toFixed(1)}<small>/ {engine.threshold}</small></span>
            <Barcode values={H.map((r) => ({ h: (r.anomaly ?? 0) / 10, over: (r.anomaly ?? 0) > engine.threshold }))} hot={(x) => x.over} color="var(--p4)" />
          </div>
          <div className="kpi4 glass tl" style={{ '--i': 5 }}>
            <span className="label">Model agreement</span>
            <span className="v num">{agree}/{total}<small>models</small></span>
            <Barcode values={F.map((f) => { const p = Object.values(f.picks ?? {}); return { h: p.length ? p.filter((k) => k === f.top).length / p.length : 0, fault: f.engine.fault !== 'healthy' }; })}
              hot={(x) => x.fault} color={tone} />
          </div>
          <div className="kpi4 glass tl" style={{ '--i': 6 }}>
            <span className="label">Since onset</span>
            <span className="v num">{isFault && start ? duration(latest.row.clock - start.clock + 1) : '—'}<small>{isFault ? FAULT_WORDS[fault]?.toLowerCase() : 'no fault'}</small></span>
            <Barcode values={F.map((f) => ({ h: f.engine.fault !== 'healthy' ? 1 : 0.18, fault: f.engine.fault !== 'healthy' }))} hot={(x) => x.fault} color={tone} />
          </div>
        </div>

        <div className="lh-bottom">
          <div data-doorway="lab" />
          <section className="lh-votes glass tl" style={{ '--i': 7 }} aria-label="Model votes">
            <div className="row"><span className="label">Model votes · this second</span><span className="spacer" />
              <span className="muted num" style={{ fontSize: 12 }}>fault share {faultShare(engine).toFixed(2)}</span>
              {(engine.classes?.length ?? 0) > 5 && (
                <button className="link-btn" onClick={() => setAllVotes((a) => !a)} aria-expanded={allVotes}>
                  {allVotes ? 'Fewer' : `${engine.classes.length - 4} more`}
                </button>
              )}</div>
            <Votes engine={engine} all={allVotes} />
          </section>
        </div>
      </div>

      <div className="lab-below">
        {past && (
          <div className="lab-inspect" role="status">
            <span>Viewing <b className="num">−{latest.row.clock - inspect} s</b> · evidence and signals show that second; the verdict above stays live.</span>
            <button className="btn" onClick={() => setInspect(null)}>Back to live</button>
          </div>
        )}
        <div className="lab-l2">
          <Cycle fold={fold} dev={shownSig.crank.dev} base={cycleBase.mean ? cycleBase : null} where={where}
            ctxWords={contextWords(shownEngine.context).toLowerCase()} />
          <Evidence sig={shownSig} engine={shownEngine} store={store} />
        </div>

        <div id="lab-why"><WhyWhere latest={latest} frames={frames} rows={history} ev={ev} where={where} onInspect={setInspect} /></div>

        <Timeline rows={history} frames={frames} now={latest.row.clock} threshold={engine.threshold}
          onset={isFault ? start?.clock : null} inspect={past ? inspect : null} onInspect={setInspect} />

        <section id="lab-signals" className="panel panel-pad" aria-labelledby="lab-signals-title" data-spot="sig-plot">
          <div className="row" style={{ marginBottom: 14 }}>
            <h2 className="eyebrow lab-eyebrow" id="lab-signals-title">Signals</h2>
            <Tabs items={VIEWS} value={view} onChange={setView} />
          </div>
          <Plot view={view} d={shownSig} />
          <div className="chart-caption">{WHY[view]}</div>
        </section>
      </div>

      {drawer && <ModelDrawer engine={engine} onClose={closeDrawer} />}
    </div>
  );
}

/** One signal view. `firing`: faint guides at every firing on the waveform (Cockpit). */
export function Plot({ view, d, height = 320, firing = false }) {
  // the backend sends log10 power (bels); the heatmap labels its values in dB
  const zDb = useMemo(() => d.spectrogram.z.map((r) => r.map((v) => 10 * v)), [d.spectrogram.z]);
  if (view === 'time') {
    // a four-stroke four-cylinder fires twice per revolution: one impulse every 30000 / rpm ms
    const step = d.rpm > 0 ? 30000 / d.rpm : 0;
    const guides = firing && step > 2 ? Array.from({ length: Math.floor(200 / step) }, (_, k) => +((k + 1) * step).toFixed(2)) : [];
    return <LineChart height={height} fmtX={(v) => `${v.toFixed(0)}`} xTitle="ms" fmtY={(v) => v.toFixed(1)} legend={false} guides={guides}
      series={[{ id: 'v', label: 'Block vibration', color: 'var(--s1)', x: d.time.t_ms, y: d.time.y, width: 1.2 }]} />;
  }
  if (view === 'spectrum') {
    return <LineChart height={height} xDomain={[0, 10000]} fmtX={(v) => `${(v / 1000).toFixed(0)}k`} xTitle="Hz" legend={false}
      bands={[{ x0: 5500, x1: 8000, label: 'knock band' }]}
      fmtY={(v) => v.toFixed(0)} series={[{ id: 's', label: 'Power (dB)', color: 'var(--s1)', x: d.spectrum.f, y: d.spectrum.db, width: 1.6 }]} />;
  }
  if (view === 'spectrogram') return <Heatmap f={d.spectrogram.f} t={d.spectrogram.t} z={zDb} height={height} />;
  if (view === 'envelope') {
    const marks = d.envelope.orders.map((f, k) => ({ x: f, label: ['0.5×', '1×', '1.5×', '2×'][k], row: k % 2 }));
    return <LineChart height={height} xDomain={[0, 400]} markers={marks} xTitle="Hz" fmtY={(v) => v.toFixed(1)} legend={false}
      series={[{ id: 'e', label: 'Envelope spectrum (normalised)', color: 'var(--s1)', x: d.envelope.f, y: d.envelope.y, width: 1.5 }]} />;
  }
  if (view === 'orders') return <VBars labels={d.orders.labels} values={d.orders.amp} height={height} fmt={(v) => v.toFixed(3)} />;
  const dev = d.crank.dev;
  return <VBars labels={dev.map((_, k) => k + 1)} values={dev} height={height} showEvery={5} fmt={(v) => `${v.toFixed(1)} rpm`}
    colorOf={(v) => (v < -15 ? 'var(--critical)' : 'var(--s1)')} />;
}

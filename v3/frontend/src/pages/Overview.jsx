// Cockpit (TorqueTwin v4, spec 03 §4): the one persistent car stands in the middle, right of the status
// headline, with chips and leader lines to its systems. Sensors on a glass sidebar, what the models
// recognise on the right, the live signature under the car, and the doorway into the Signature lab.
// Everything fits the screen; nothing scrolls.
import { useLayoutEffect, useRef, useState } from 'react';
import { Check, Link2, Wrench } from 'lucide-react';
import { RANGES, Sparkline, outside, prio, prioColor } from '../components/hmi.jsx';

import { Hint, Term } from '../components/Term.jsx';
import { glossaryText } from '../copy/glossary.js';
import BarPills from '../components/BarPills.jsx';
import { DevIsland, RpmIsland, StateIsland } from '../components/islands.jsx';
import CountUp from '../components/CountUp.jsx';
import { carName } from '../cars.js';
import { series, useLive } from '../live.jsx';
import { Plot } from './Signatures.jsx';
import Recorder from './lab/Recorder.jsx';
import { useSize } from '../components/charts/useWidth.js';
import { agreeText, displaySystems, displayZones, ladder, modelsOf, recognitionName } from '../copy/ladder.js';
import { CarPins, useCarShot } from '../stage/stage.jsx';
import { GlassTabs } from '../components/glass/Glass.jsx';

const SIG_VIEWS = [['time', 'Waveform'], ['spectrum', 'Spectrum'], ['spectrogram', 'Spectrogram'], ['orders', 'Orders'], ['crank', 'Crank']];
// each view's one-line caption is its glossary hover (the same words as the Signature lab's Signals)
const SIG_TERM = { time: 'waveform', spectrum: 'spectrum', spectrogram: 'spectrogram', orders: 'orders', crank: 'crank' };
const TYRE_NAME = { fl: 'front-left', fr: 'front-right', rl: 'rear-left', rr: 'rear-right' };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const fmt = (v, d = 0) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));

/** One sensor: value, a range track with the normal band and limit tick, and the last 2 minutes. */
function SensorRow({ label, value, range, values, priority, spot, ago, name }) {
  const [lo, hi] = range.scale;
  const pct = (v) => `${((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100}%`;
  const ok = value != null && Number.isFinite(value);
  const out = ok && (value < range.normal[0] || value > range.normal[1] || outside(range, value));
  const limit = range.lo ?? range.hi;
  return (
    <div className="sr" data-spot={spot}>
      <div className="sr-top">
        <span className="label" style={priority ? { color: prioColor(priority) } : undefined}>{label}</span>
        <span className="sr-val">{ok ? fmt(value, range.digits) : '—'}<small>{range.unit}</small></span>
      </div>
      <div className="sr-track" aria-hidden>
        <span className="rail-l" />
        <span className="nb" style={{ left: pct(range.normal[0]), width: `calc(${pct(range.normal[1])} - ${pct(range.normal[0])})` }} />
        {limit != null && <span className="lim" style={{ left: pct(limit) }} />}
        {/* 5M step 6: the marker rides a full-width runner moved by a transform (composited); a `left` transition laid
            out and repainted the page on every frame for half of each second, on real data that moves every second */}
        {ok && <span className="mk-run" style={{ transform: `translateX(${pct(value)})` }}><span className={`mk ${out ? 'out' : ''}`} /></span>}
      </div>
      <div className="spk"><Sparkline values={values} range={range} priority={priority} height={22} ago={ago} label={name} /></div>
    </div>
  );
}

/** The health score as a 72 px ring, the number in HTML next to it (read by Ask and screen readers). */
function ScoreRing({ value, status }) {
  const r = 31, c = 2 * Math.PI * r;
  const col = status === 'ok' ? 'var(--ok)' : `var(--${status})`;
  return (
    <span style={{ position: 'relative', width: 72, height: 72, flex: 'none' }}>
      <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" stroke="var(--wash)" strokeWidth="6" />
        <circle cx="36" cy="36" r={r} fill="none" stroke={col} strokeWidth="6" strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} ${c}`} transform="rotate(-90 36 36)" style={{ transition: 'stroke-dasharray .8s ease' }} />
      </svg>
      <span className="num" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', font: '500 20px var(--sans)', letterSpacing: '-.03em', color: 'var(--text-max)' }}>
        <CountUp value={value} /><span className="sr-only">/100</span>
      </span>
    </span>
  );
}

/** B11: an icon button in the tile's top-right corner; a check for 1.5 s once the link is copied. */
function ShareButton() {
  const [done, setDone] = useState(false);
  const share = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/dashboard`); setDone(true); setTimeout(() => setDone(false), 1500); }
    catch { /* clipboard blocked: nothing to do */ }
  };
  return (
    <button className="ck-share" onClick={share} aria-label={done ? 'Link copied' : 'Copy share link'} title={done ? 'Link copied' : 'Copy link'}>
      {done ? <Check size={14} /> : <Link2 size={14} />}
    </button>
  );
}

/**
 * B12: the guidance tile shows only when it fits the Recognition card whole; otherwise it is left out (the same
 * action is in the status block and the banner). Never clipped mid-text.
 */
function useFits(cardRef, tileRef, deps) {
  const [fits, setFits] = useState(true);
  const tileH = useRef(0);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return undefined;
    const check = () => {
      const tile = tileRef.current;
      if (tile) {                                         // shown: keep it only while nothing overflows
        tileH.current = tile.offsetHeight;
        if (card.scrollHeight - card.clientHeight > 1) setFits(false);
        return;
      }
      // left out: bring it back once the room under the last block holds it (plus the card's 14 px gap)
      const last = card.lastElementChild;
      const used = last ? last.offsetTop + last.offsetHeight + parseFloat(getComputedStyle(card).paddingBottom) : 0;
      if (card.clientHeight - used >= tileH.current + 14) setFits(true);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(card);
    for (const c of card.children) ro.observe(c);
    return () => ro.disconnect();
  }, [fits, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return fits;
}

export default function Overview() {
  const { latest, history, serviced } = useLive();
  const { vehicle: v, row, engine, sig } = latest;
  const L = ladder(latest);
  const systems = displaySystems(latest);
  const zones = displayZones(latest);
  const sys = Object.fromEntries(systems.map((s) => [s.id, s]));
  const models = modelsOf(engine);
  const [view, setView] = useState('time');
  const slot = useRef(null);
  useCarShot(slot, { shot: 'turntable', anchor: 0.68 });     // the one persistent car stands right of the headline
  const sigBody = useRef(null);
  const { h: sigH } = useSize(sigBody);
  const chips = { engine: useRef(null), cooling: useRef(null), fuel: useRef(null), tyres: useRef(null) };

  const H = history.slice(-120);
  const col = (k) => series(H, k);
  const ago = H.map((r) => (H.length ? H[H.length - 1].clock - r.clock : 0));      // seconds before now, per point
  const p = (id) => prio(sys[id]?.status);
  const running = engine.state !== 'off';
  const engineP = running ? p('engine') : null;
  const tyreKeys = ['tyre_fl_psi', 'tyre_fr_psi', 'tyre_rl_psi', 'tyre_rr_psi'];
  const lowTyre = tyreKeys.reduce((m, k) => (row[k] != null && (m == null || row[k] < row[m]) ? k : m), null);
  const minTyres = H.map((r) => Math.min(...tyreKeys.map((k) => r[k] ?? Infinity)));
  const ranked = engine.ensemble ? engine.classes.map((c, k) => ({ c: c.split(' (')[0], v: engine.ensemble[k], k }))
    .sort((a, b) => b.v - a.v).slice(0, 3) : [];
  const worst = (...z) => z.map((k) => zones[k] ?? 'ok').reduce((a, b) => (prio(b) && (!prio(a) || prio(b) < prio(a)) ? b : a), 'ok');
  const frontTyres = worst('tyre_fl', 'tyre_fr');
  const pins = [
    { zone: 'engine', status: zones.engine ?? 'ok', chip: chips.engine },
    { zone: 'cooling', status: zones.cooling ?? 'ok', chip: chips.cooling },
    { zone: 'fuel', status: zones.fuel ?? 'ok', chip: chips.fuel },
    { zone: 'tyre_fl', status: frontTyres, chip: chips.tyres },
  ];
  const top = L.top;
  // the notification card shows the worst alarm and its first action: this tile carries only what comes after it
  const next = top?.actions?.slice(1) ?? [];
  const recRef = useRef(null);
  const guideRef = useRef(null);
  const guideFits = useFits(recRef, guideRef, [top?.title, next.join(), ranked.length, running, engine.anomaly != null]);

  return (
    <div className="ck">
      <BarPills>
        {running && engine.context && <StateIsland context={engine.context} />}
        <span className="hpill" data-spot="readouts"><span className="num"><CountUp value={row.speed_kph} /></span> km/h</span>
        <RpmIsland rpm={row.rpm} />
        {running && engine.anomaly != null && <DevIsland engine={engine} />}
        {engine.source === 'simulated' && <span className="hpill quiet"><Term id="illustrative" /></span>}
      </BarPills>

      {/* LEFT: the car and its key sensors */}
      <aside className="ck-side glass tl" style={{ '--i': 0 }}>
        <h1 className="ck-title">Cockpit</h1>
        <div className="ck-tile">
          <b>{carName(v.car_type)} · unit {v.unit}</b>
          <div className="row muted" style={{ fontSize: 12.5, marginTop: 2 }}>
            <span className={`sdot ${row.ignition ? 's-ok' : ''}`} style={row.ignition ? undefined : { '--sd': 'var(--text-dim)' }} />
            {row.ignition ? <>Live · trip <span className="num">{mmss(row.t)}</span></> : 'Engine off'}
          </div>
        </div>
        <section className="ck-sensors" aria-label="Sensors">
          <div className="label">Sensors · last 2 min</div>
          <div className="srs">
            <SensorRow spot="sensor-coolant" name="Coolant" ago={ago} label={<Term id="coolant" />} value={row.coolant_c} range={RANGES.coolant_c} values={col('coolant_c')} priority={p('cooling')} />
            <SensorRow spot="sensor-oil" name="Oil pressure" ago={ago} label={<Term id="oilPressure" />} value={row.oil_pressure_bar} range={RANGES.oil_pressure_bar} values={col('oil_pressure_bar')} priority={p('oil')} />
            <SensorRow spot="sensor-battery" name="Battery" ago={ago} label={<Term id="battery" />} value={row.battery_v} range={RANGES.battery_v} values={col('battery_v')} priority={p('battery')} />
            <SensorRow spot="sensor-fuel" name="Fuel trim" ago={ago} label={<Term id="fuelTrim" />} value={row.ltft_pct} range={RANGES.ltft_pct} values={col('ltft_pct')} priority={p('fuel')} />
            <SensorRow name="Lowest tyre" ago={ago} label={<Term id="tyres" vars={{ which: lowTyre ? TYRE_NAME[lowTyre.slice(5, 7)] : null }} />} value={lowTyre ? row[lowTyre] : null}
              range={RANGES.tyre} values={minTyres} priority={p('tyres')} />
          </div>
        </section>
        <div className="ck-tile ck-record">
          <ShareButton />
          <p>Record the next minute and replay it on stage, exactly as it happened.</p>
          <Recorder history={history} vehicle={v} />
        </div>
      </aside>

      {/* CENTRE: the status, over the car's slot (the stage draws the car here) */}
      <div className="ck-slot car-slot" ref={slot} data-spot="car-stage">
        <div className="ck-status tl" style={{ '--i': 1 }} data-spot="health-score">
          <div className="eyebrow"><span className={`sdot s-${L.status}`} />Status</div>
          <h2 className="headline">{L.headline}</h2>
          <p className="detail">{row.ignition ? L.detail : `Engine off. ${L.detail}`}</p>
          <div className="ck-ring">
            <ScoreRing value={L.score} status={L.status} />
            <span className="note"><Term id="health">Health</Term> <b className="num" style={{ color: 'var(--text-1)' }}>{L.score}</b>/100<br />{L.note}</span>
          </div>
        </div>
        {/* Ask AutoPulse opens here, over the top of the stage */}
        <div className="ask-slot" id="ask-slot" style={{ position: 'absolute', left: '44%', right: 0, top: 0, height: 0, zIndex: 5 }} />
        <span className="car-chip tl" data-chip="engine" ref={chips.engine} style={{ '--i': 2, left: '50%', top: '9%' }}>
          <span className={`sdot s-${zones.engine ?? 'ok'}`} />Engine<span className="v">{running ? recognitionName(engine) : 'off'}</span>
        </span>
        <span className="car-chip tl" data-chip="cooling" ref={chips.cooling} style={{ '--i': 3, right: '3%', top: '16%' }}>
          <span className={`sdot s-${zones.cooling ?? 'ok'}`} />Cooling<span className="v num">{fmt(row.coolant_c)} °C</span>
        </span>
        {/* spec 5F (Krish): the fuel level here, as the intro's HUD label that lands on it (the trim stays in the sidebar) */}
        <span className="car-chip tl" data-chip="fuel" ref={chips.fuel} style={{ '--i': 4, left: '47%', bottom: '7%' }}>
          <span className={`sdot s-${zones.fuel ?? 'ok'}`} />Fuel<span className="v num">{fmt(row.fuel_level_pct)} %</span>
        </span>
        <span className="car-chip tl" data-chip="tyres" ref={chips.tyres} style={{ '--i': 5, right: '6%', bottom: '7%' }}>
          <span className={`sdot s-${frontTyres}`} />Front tyres<span className="v num">{fmt(row.tyre_fl_psi)}/{fmt(row.tyre_fr_psi)} psi</span>
        </span>
        <CarPins items={pins} />
      </div>

      {/* RIGHT: what the models recognise */}
      <section className="ck-rec glass tl" style={{ '--i': 2 }} aria-label="Recognition" ref={recRef}>
        <div>
          <span className="label"><Term id="recognition" /></span>
          <div className="what" style={engineP ? { color: prioColor(engineP) } : undefined}>{recognitionName(engine)}</div>
          {running && models.total > 0 && (
            <div className="models"><Term id="fusedModels" hover={`${models.names.join(', ')}: ${agreeText(models)} on this sound.`}>{agreeText(models)}</Term></div>
          )}
        </div>
        {ranked.length > 0 && (
          <div className="probs" data-spot="probs">
            {ranked.map((r, i) => (
              <div key={r.k} className={`pbar ${i === 0 ? 'top' : ''}`} style={{ '--c': i === 0 && engineP ? prioColor(engineP) : undefined }}>
                <span className="n">{r.c}</span>
                <span className="v">{Math.round(r.v * 100)}%</span>
                <div className="bar"><div style={{ transform: `scaleX(${Math.max(0, Math.min(1, r.v))})` }} /></div>
              </div>
            ))}
          </div>
        )}
        {!running && <p className="note muted t-secondary">The models listen while the engine runs. Start it on the vehicle laptop.</p>}
        {engine.state === 'running' && engine.anomaly != null && (
          <div className="dev" data-spot="deviation">
            <div className="row"><span className="label"><Term id="deviation">Vs this car's normal</Term></span><span className="spacer" />
              <span className="num" style={{ color: engine.anomaly > engine.threshold ? 'var(--p4)' : 'var(--text-1)' }}>
                {engine.anomaly.toFixed(1)} <span className="muted">/ {engine.threshold}</span>
              </span></div>
            <Sparkline values={col('anomaly')} range={RANGES.anomaly} threshold={engine.threshold} height={30} ago={ago} label="Deviation" />
            <div className="row">
              <span className="muted t-secondary"><Term id="learned"><span className="num">{engine.learned}</span> s learned</Term></span><span className="spacer" />
              <Hint id="markServiced"><button className="link-btn" onClick={serviced}><Wrench size={12} />Mark serviced</button></Hint>
            </div>
          </div>
        )}
        {guideFits && next.length > 0 && (
          <div className="ck-guide" data-spot="top-alert" ref={guideRef}>
            <b>Then</b><span>{next.join(' · ')}</span>
          </div>
        )}
      </section>

      {/* BELOW THE CAR: the live signature */}
      <section className="ck-sig glass tl" style={{ '--i': 3 }} data-spot="signature">
        <div className="head"><h2>Engine signature</h2><GlassTabs inline value={view} onChange={setView} items={SIG_VIEWS} /></div>
        <div className="sig-body" ref={sigBody} style={{ flex: 1, minHeight: 0, display: 'flex', paddingTop: 6 }}>
          {sig ? (sigH > 60 && <div style={{ flex: 1, minWidth: 0 }}><Plot view={view} d={sig} height={sigH} firing /></div>)
            : <p className="note muted" style={{ margin: 'auto' }}>Start the engine on the vehicle laptop to see its signature.</p>}
        </div>
        <div className="why">{sig && <><span className="num">{fmt(sig.rpm)}</span> rpm · </>}{glossaryText(SIG_TERM[view]).hover}</div>
      </section>

      {/* the doorway card lives in the shell and morphs into the lab's Spectrum card; this marks its place */}
      <div className="ck-door" data-doorway="cockpit" />
    </div>
  );
}

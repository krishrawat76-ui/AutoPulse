import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AudioWaveform, ChevronRight, Ear, FlaskConical, Gauge, HeartPulse, LayoutDashboard, Link2, Moon, Printer, Sun, TrendingUp, Volume2, VolumeX } from 'lucide-react';
import { setTheme, useTheme } from './theme.js';
import { LiveProvider, useLive } from './live.jsx';
import { CAR_INFO, carName } from './cars.js';
import PairDrawer from './components/PairDrawer.jsx';
import Report from './components/Report.jsx';
import { LinkButton } from './components/LinkPill.jsx';
import { AlarmShape, PRIORITY, prio } from './components/hmi.jsx';
import Ask from './assistant/Ask.jsx';
import { goTo, spotlight } from './assistant/nav.js';
import { displayZones, ladder } from './copy/ladder.js';
import { CarStageProvider, PageScope, useStage } from './stage/stage.jsx';
import { transitionFor } from './stage/director.js';
import Backdrop from './components/Backdrop.jsx';
import { createScrollMemory } from './lib/scrollMemory.js';
import { mark } from './lib/timing.js';
import Doorway from './components/Doorway.jsx';
import { DetailsProvider } from './components/details.jsx';
import Credits from './components/Credits.jsx';
import Intro, { INTRO_MODE, lastCar } from './intro/Intro.jsx';
import Ignition from './intro/ignition/Ignition.jsx';
import { onSoundChange, setSoundOn, soundOn } from './intro/sound.js';
import Overview from './pages/Overview.jsx';
import HealthCheck from './pages/HealthCheck.jsx';
import LiveDrive from './pages/LiveDrive.jsx';
import Signatures from './pages/Signatures.jsx';
import Insights from './pages/Insights.jsx';
import Evidence from './pages/Evidence.jsx';

const PAGES = [
  { id: 'overview', name: 'Cockpit', icon: LayoutDashboard, live: true },
  { id: 'check', name: 'Health check', icon: HeartPulse, live: true },
  { id: 'drive', name: 'Live drive', icon: Gauge, live: true },
  { id: 'signatures', name: 'Signature lab', icon: AudioWaveform, live: true },
  { id: 'insights', name: 'Insights', icon: TrendingUp },
  { id: 'evidence', name: 'Evidence', icon: FlaskConical },
];

/** The launch intro's sound, on or off (remembered in this browser, 'ap-sound'). */
function SoundToggle() {
  const [on, setOn] = useState(soundOn);
  useEffect(() => onSoundChange(setOn), []);
  return (
    <button className="ask-trigger" aria-pressed={on} onClick={() => setSoundOn(!on)} aria-label="Sound"
      title={on ? 'Sound on: the launch intro plays the engine. Click to mute.' : 'Sound off. Click to turn it on.'}>
      {on ? <Volume2 size={16} /> : <VolumeX size={16} />}
    </button>
  );
}

/** Light for bright rooms and projectors, dark for screens. Remembered in this browser. */
function ThemeToggle() {
  const theme = useTheme();
  const light = theme === 'light';
  return (
    <button className="ask-trigger" aria-pressed={light} onClick={() => setTheme(light ? 'dark' : 'light')}
      title={light ? 'Switch to the dark theme' : 'Switch to the light theme (bright rooms, projectors)'}
      aria-label={light ? 'Dark theme' : 'Light theme'}>
      {light ? <Moon size={16} /> : <Sun size={16} />}
    </button>
  );
}

function Logo({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-label="AutoPulse">
      <circle cx="12" cy="12" r="10.5" fill="none" stroke="var(--accent)" strokeWidth="1.5" />
      <path d="M3.5 12h4l2-5 3 10 2.2-7 1.3 2H20.5" fill="none" stroke="var(--text-max)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Shown on live screens until a vehicle is streaming. */
function NoVehicle({ onPair }) {
  const { link, stale } = useLive();
  const waiting = ['connecting', 'lost'].includes(link.state) || stale;
  return (
    <div className="empty tl-auto">
      <div className="empty-ico"><Link2 size={28} strokeWidth={1.5} /></div>
      <h2>{waiting ? 'Waiting for the vehicle…' : 'No vehicle connected'}</h2>
      <p className="note">
        {waiting
          ? `Trying ${link.host}:${link.port}. Check the vehicle laptop is running and on the same network.`
          : 'This laptop is the dashboard. Start the vehicle laptop (run.bat or run.command, role 1), then connect with the code it shows.'}
      </p>
      <button className="btn primary" onClick={onPair}><Link2 size={15} />{waiting ? 'Vehicle link' : 'Connect a vehicle'}</button>
    </div>
  );
}

// single-screen views fit the window exactly and never scroll
const FIT = new Set(['overview', 'check', 'drive', 'insights']);

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const typing = (el) => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

function Shell() {
  const initial = new URLSearchParams(window.location.search).get('page');
  const [page, setPageNow] = useState(PAGES.some((p) => p.id === initial) ? initial : 'overview');
  const [leaving, setLeaving] = useState(null);   // the page whose panels are dropping out (kept mounted 180 ms)
  const [trans, setTrans] = useState(null);       // the running tab transition (spec 01 §9): panel timing
  const [entering, setEntering] = useState(false); // the new page's panels are still rising in (B17: then cleared)
  const enteringEl = useRef(null);
  const pageRef = useRef(page);
  const mainRef = useRef(null);
  const scrolls = useRef(createScrollMemory());     // B1: each tab keeps its own scroll position
  const restore = useRef(null);                     // the tab whose saved position the next render restores
  const railBtns = useRef([]);
  const stage = useStage();
  useEffect(() => { document.documentElement.dataset.page = page; }, [page]);   // the backdrop follows the tab
  const [drawer, setDrawer] = useState(false);
  const [report, setReport] = useState(() => new URLSearchParams(window.location.search).has('report'));
  const [acked, setAcked] = useState(() => new Set());
  const [tipsOff, setTipsOff] = useState(false);   // rail tooltips hide on click and after navigation
  const [credits, setCredits] = useState(false);
  const live = useLive();
  const { link, latest, ready } = live;
  const P = PAGES.find((p) => p.id === page);
  const v = latest?.vehicle || link.vehicle;
  const L = ladder(latest);                 // one severity ladder: banner, headline and score agree
  const top = L?.top ?? null;
  const topP = top ? prio(top.status) : null;
  const carRef = useRef(false);
  carRef.current = !!latest;

  /** Every tab switch goes through here: the stage plays the matrix transition, the panels follow it. */
  const setPage = useCallback((to, { deepLink = false } = {}) => {
    const from = pageRef.current;
    if (!to || to === from) return;                // clicking the current tab again does nothing
    scrolls.current.save(from, mainRef.current?.scrollTop);
    restore.current = deepLink ? null : to;        // a deep link scrolls to its own target instead
    const t = transitionFor(from, to, { car: carRef.current, reduced: reducedMotion() });
    pageRef.current = to;
    stage?.navigate(t);
    setTrans(t);
    setEntering(true);
    setLeaving(from);
    setPageNow(to);
    setTipsOff(true);
  }, [stage]);
  useLayoutEffect(() => {                  // before paint, so the new tab never flashes at the old position
    if (restore.current !== page || !mainRef.current) return;
    mainRef.current.scrollTop = scrolls.current.get(page);
    restore.current = null;
  }, [page]);
  // B17: drop .entering once the last panel has risen in (animationend), or after the longest possible entry. A
  // page left while it still carried the entry animation would otherwise lose its panels at once (B8's gap).
  useEffect(() => {
    if (!entering || !trans) return undefined;
    const el = enteringEl.current;
    const done = () => setEntering(false);
    const fallback = setTimeout(done, ((trans.panelBase ?? 0) + 8 * (trans.panelStep ?? 0) + 0.65) * 1000 + 150);
    const onEnd = () => {
      if (!el?.getAnimations({ subtree: true }).some((a) => a.animationName === 'tl-in' && a.playState !== 'finished')) done();
    };
    el?.addEventListener('animationend', onEnd);
    return () => { clearTimeout(fallback); el?.removeEventListener('animationend', onEnd); };
  }, [entering, trans, page]);
  useEffect(() => {                       // B8: the old page goes once its panels have faded (they wait for the new ones)
    if (!leaving) return undefined;
    const id = setTimeout(() => setLeaving(null), ((trans?.panelLeave ?? 0) + 0.2) * 1000);
    return () => clearTimeout(id);
  }, [leaving, page, trans]);

  useEffect(() => {                       // Acknowledge from the Signature lab's diagnosis
    const on = (e) => setAcked((s) => new Set(s).add(e.detail));
    window.addEventListener('autopulse:ack', on);
    return () => window.removeEventListener('autopulse:ack', on);
  }, []);

  useEffect(() => {                       // number keys 1-6 switch tabs, through the same transitions
    const on = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(document.activeElement)) return;
      const n = Number(e.key);
      if (!(n >= 1 && n <= PAGES.length)) return;     // other keys (Escape, letters) are NaN: ignore them
      setPage(PAGES[n - 1].id);
      // B2: a tab chosen by key moves the keyboard focus with it, so the ring never sits on the old tab
      requestAnimationFrame(() => railBtns.current[n - 1]?.focus({ preventScroll: true }));
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [setPage]);

  useEffect(() => {                       // Ask AutoPulse: go to the screen that holds the answer, then spotlight it
    const on = (e) => {
      const { page: to, spot, action } = e.detail;
      if (action === 'pair') setDrawer(true);
      if (to) setPage(to, { deepLink: !!spot });
      if (spot) setTimeout(() => spotlight(spot), to && to !== page ? 380 : 60);
    };
    window.addEventListener('autopulse:goto', on);
    return () => window.removeEventListener('autopulse:goto', on);
  }, [page, setPage]);

  const renderPage = (id) => {
    const live = PAGES.find((x) => x.id === id)?.live;
    if (live && !latest && id !== 'signatures') return <NoVehicle onPair={() => setDrawer(true)} />;
    switch (id) {
      case 'overview': return <Overview go={setPage} />;
      case 'check': return <HealthCheck />;
      case 'drive': return <LiveDrive />;
      case 'signatures': return <Signatures />;
      case 'insights': return <Insights />;
      default: return <Evidence />;
    }
  };

  useEffect(() => {                       // first visit with nothing paired: open the pairing drawer once
    if (ready && link.state === 'unpaired' && !sessionStorage.getItem('ap-paired-once')) {
      sessionStorage.setItem('ap-paired-once', '1');
      if (INTRO_MODE === 'ignition') return;                // its hold offers Pair itself
      if (INTRO_MODE && INTRO_MODE !== 'reduced') setTimeout(() => setDrawer(true), 6500);   // after the launch intro
      else setDrawer(true);
    }
  }, [ready, link.state]);

  return (
    <div className={`shell ${FIT.has(page) ? 'fit-page' : ''}`}>
      <aside className={`rail ${tipsOff ? 'tips-off' : ''}`} onPointerDown={() => setTipsOff(true)} onPointerLeave={() => setTipsOff(false)}>
        <a className="rail-logo" href="/" aria-label="AutoPulse home page" title="AutoPulse home page"><Logo /></a>
        <nav aria-label="Screens">
          <span className="rail-pill" aria-hidden style={{ '--k': PAGES.findIndex((x) => x.id === page) }} />
          {PAGES.map(({ id, name, icon: Icon }, i) => (
            <button key={id} ref={(el) => { railBtns.current[i] = el; }} className={page === id ? 'on' : ''} onClick={() => setPage(id)} aria-label={name}
              aria-current={page === id ? 'page' : undefined}>
              <Icon size={21} strokeWidth={1.6} />
              <span className="tip">{name} · {i + 1}</span>
            </button>
          ))}
        </nav>
        <button className="rail-foot" onClick={() => setCredits(true)} title="Credits: car models, sound, fonts" aria-label="Credits">v4</button>
      </aside>

      <header className="statusbar">
        <span className="brandmark">AutoPulse</span>
        <ChevronRight size={14} className="crumb" />
        <span className="page-title">{P.name}</span>
        <span className="sep" />
        <div className="bar-pills" id="bar-pills" />
        {!v ? <span className="hpill quiet">No vehicle</span> : !['overview', 'signatures'].includes(page) && (
          <span className="hpill quiet" title={CAR_INFO[v.car_type]?.spec}>{carName(v.car_type)} · unit {v.unit}
            {latest && <> · {latest.row.ignition ? <span className="num">{mmss(latest.row.t)}</span> : 'engine off'}</>}</span>
        )}
        <div className="right">
          <button className="pill-btn sixth" onClick={() => goTo({ page: 'signatures', mode: 'real', audio: 'mic', arm: true })}
            title="Open Signature lab › Sixth sense and start listening">
            <Ear size={15} aria-hidden />Activate sixth sense
          </button>
          <Ask page={page} />
          <SoundToggle />
          <ThemeToggle />
          <button className="ask-trigger" onClick={() => setReport(true)} aria-label="Health report" title="Printable health report for this car">
            <Printer size={16} />
          </button>
          <LinkButton onClick={() => setDrawer(true)} />
        </div>
      </header>

      {top && (
        <div className="banner" style={{ '--c': PRIORITY[topP].color }} role="alert">
          <AlarmShape priority={topP} size={18} flash={!acked.has(top.raw)} />
          <b>{top.title}</b>
          <span className="act">{top.sub}</span>
          <span className="ack row" style={{ gap: 10 }}>
            <span className="ack-state">{acked.has(top.raw) ? 'Acknowledged' : 'Unacknowledged'}</span>
            {!acked.has(top.raw) && <button className="btn primary" onClick={() => setAcked((s) => new Set(s).add(top.raw))}>Acknowledge</button>}
            <button className="btn ghost" onClick={() => setPage('drive')}>Guidance</button>
          </span>
        </div>
      )}

      {/* B15: any scroll wakes the stage for a frame (cheap insurance against a stale canvas under the glass) */}
      <main className="main" ref={mainRef} onScroll={() => stage?.wake()}>
        {/* Nothing remounts on a tab switch (spec 01 §2): each page keeps its own keyed layer. The page being
            left stays mounted while its panels drop out (0.18 s, starting --tl-leave-delay after the switch, so it
            ends as the new panels begin: v4 bug B8); the new one's panels rise in on the transition's timing
            (--tl-base, --tl-step, --tl-dy). */}
        {[leaving, page].filter((id, i, a) => id && a.indexOf(id) === i).map((id) => {
          const on = id === page;
          const timing = !trans ? undefined : on ? {
            '--tl-base': `${trans.panelBase}s`, '--tl-step': `${trans.panelStep}s`,
            '--tl-dy': `${trans.kind === 'slide' ? 16 * (trans.dir ?? 1) : 12}px`,
          } : { '--tl-leave-delay': `${trans.panelLeave ?? 0}s` };
          return (
            // the panel choreography is for tab switches: on a plain page load the panels are simply there
            <div key={id} ref={on ? enteringEl : undefined} className={`content ${FIT.has(id) ? 'fit' : ''} ${on ? (trans && entering ? 'entering' : 'shown') : 'leaving'}`}
              style={timing} aria-hidden={on ? undefined : true}>
              <PageScope active={on}>
                <div className="page" style={FIT.has(id) ? { height: '100%' } : undefined}>
                  <DetailsProvider page={id}>{renderPage(id)}</DetailsProvider>
                </div>
              </PageScope>
            </div>
          );
        })}
        <Doorway page={page} go={setPage} mainRef={mainRef} />
      </main>
      {INTRO_MODE === 'ignition' ? <Ignition onPair={() => setDrawer(true)} /> : INTRO_MODE && <Intro mode={INTRO_MODE} />}
      {drawer && <PairDrawer onClose={() => setDrawer(false)} />}
      {credits && <Credits onClose={() => setCredits(false)} />}
      {report && <Report onClose={() => setReport(false)} />}
    </div>
  );
}

/** The persistent car stage, fed the paired car and the zone colours the ladder gives the pages. */
function StageRoot({ children }) {
  const { latest, link } = useLive();
  const theme = useTheme();
  const v = latest?.vehicle || link.vehicle;
  const zones = latest ? displayZones(latest) : {};
  if (latest) mark('ws');
  useEffect(() => {                       // the launch intro shows this car before the live link says which is paired
    if (v?.car_type) { try { localStorage.setItem('ap-last-car', v.car_type); } catch { /* storage blocked */ } }
  }, [v?.car_type]);
  return <CarStageProvider type={v?.car_type ?? (INTRO_MODE ? lastCar() : null)} hint={lastCar()} zones={zones} theme={theme} backdrop={<Backdrop />}>{children}</CarStageProvider>;
}

export default function App() {
  return <LiveProvider><StageRoot><Shell /></StageRoot></LiveProvider>;
}

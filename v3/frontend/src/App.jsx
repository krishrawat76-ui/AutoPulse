import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AudioWaveform, ChevronRight, FlaskConical, Gauge, HeartPulse, LayoutDashboard, Link2, Moon, Printer, Stethoscope, Sun, TrendingUp } from 'lucide-react';
import { setTheme, useTheme } from './theme.js';
import { LiveProvider, useLive, useLiveSelect } from './live.jsx';
import { CAR_INFO, carName } from './cars.js';
import PairDrawer from './components/PairDrawer.jsx';
import Report from './components/Report.jsx';
import { RailLink } from './components/LinkPill.jsx';
import Notifications from './components/notify/Notifications.jsx';
import TopBlur from './components/TopBlur.jsx';
import Ask from './assistant/Ask.jsx';
import { Refractor } from './components/glass/Glass.jsx';
import { RailLens } from './components/glass/RailLens.jsx';
import { goTo, spotlight } from './assistant/nav.js';
import { displayZones, ladder } from './copy/ladder.js';
import { CarStageProvider, PageScope, useStage } from './stage/stage.jsx';
import { transitionFor } from './stage/director.js';
import Backdrop from './components/Backdrop.jsx';
import { createScrollMemory } from './lib/scrollMemory.js';
import { mark } from './lib/timing.js';
import Doorway from './components/Doorway.jsx';
import { DetailsProvider } from './components/details.jsx';
import { Hint } from './components/Term.jsx';
import Credits from './components/Credits.jsx';
import ConnectionNotice from './components/ConnectionNotice.jsx';
import Intro, { INTRO_MODE, lastCar } from './intro/Intro.jsx';
import Ignition from './intro/ignition/Ignition.jsx';
import Overview from './pages/Overview.jsx';
import HealthCheck from './pages/HealthCheck.jsx';
import LiveDrive from './pages/LiveDrive.jsx';
import Signatures from './pages/Signatures.jsx';
import Insights from './pages/Insights.jsx';
import Evidence from './pages/Evidence.jsx';
import { demoEnabled } from './demo/script.js';

// Demo mode (src/demo/): dev builds, or a production build made for the demo (./run.command demo builds with
// VITE_ALLOW_DEMO=1, spec 5M), and only with ?demo=1. Any other production build drops the import entirely.
const ALLOW_DEMO = import.meta.env.DEV || import.meta.env.VITE_ALLOW_DEMO === '1';
const DemoMode = ALLOW_DEMO && demoEnabled(window.location.search, ALLOW_DEMO)
  ? lazy(() => import('./demo/DemoMode.jsx')) : null;

const PAGES = [
  { id: 'overview', name: 'Cockpit', icon: LayoutDashboard, live: true },
  { id: 'check', name: 'Health check', icon: HeartPulse, live: true },
  { id: 'drive', name: 'Live drive', icon: Gauge, live: true },
  { id: 'signatures', name: 'Signature lab', icon: AudioWaveform, live: true },
  { id: 'insights', name: 'Insights', icon: TrendingUp },
  { id: 'evidence', name: 'Evidence', icon: FlaskConical },
];

/** Light for bright rooms and projectors, dark for screens. Remembered in this browser. In the rail (spec 5C §1b): the
 *  hover label names the theme it switches to. */
function ThemeToggle() {
  const theme = useTheme();
  const light = theme === 'light';
  return (
    <button aria-pressed={light} onClick={() => setTheme(light ? 'dark' : 'light')} aria-label={light ? 'Dark theme' : 'Light theme'}>
      {light ? <Moon size={19} strokeWidth={1.6} /> : <Sun size={19} strokeWidth={1.6} />}
      <span className="tip">{light ? 'Dark' : 'Light'}</span>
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

/** Shown on live screens until a vehicle is streaming. Says which link is missing: the AutoPulse server itself (this
 *  page reconnects by itself), the vehicle (still trying), or no vehicle paired yet. */
function NoVehicle({ onPair }) {
  const { link, stale, api, replay } = useLive('link', 'stale', 'api', 'replay');
  const noServer = !replay && api !== 'open';
  const waiting = ['connecting', 'lost'].includes(link.state) || stale;
  const title = noServer ? 'Can’t reach the AutoPulse server…' : waiting ? 'Waiting for the vehicle…' : 'No vehicle connected';
  const note = noServer
    ? 'The dashboard API (run.bat or run.command, role 2 or 3) isn’t answering. This page reconnects by itself as soon as it is back.'
    : waiting
      ? `Trying ${link.host}:${link.port}. Check the vehicle laptop is running and on the same network.`
      : 'This laptop is the dashboard. Start the vehicle laptop (run.bat or run.command, role 1), then connect with the code it shows.';
  return (
    <div className="empty tl-auto" role={noServer ? 'status' : undefined}>
      <div className="empty-ico"><Link2 size={28} strokeWidth={1.5} aria-hidden /></div>
      <h2>{title}</h2>
      <p className="note">{note}</p>
      {!noServer && <button className="btn primary" onClick={onPair}><Link2 size={15} aria-hidden />{waiting ? 'Vehicle link' : 'Connect a vehicle'}</button>}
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
  // spec 5F: while the ignition intro plays, the notification card is neither shown nor announced; it alerts once the HUD
  // has handed over (or the intro is skipped)
  const [ignOn, setIgnOn] = useState(INTRO_MODE === 'ignition');
  const [report, setReport] = useState(() => new URLSearchParams(window.location.search).has('report'));
  const [tipsOff, setTipsOff] = useState(false);   // rail tooltips hide on click and after navigation
  const [credits, setCredits] = useState(false);
  // 5M step 4: the shell reads only what it shows, so a live frame doesn't re-render the whole app from here
  const hasLatest = useLiveSelect((s) => !!s.latest);
  const ready = useLiveSelect((s) => s.ready);
  const linkState = useLiveSelect((s) => s.link.state);
  const v = useLiveSelect((s) => s.latest?.vehicle || s.link.vehicle, sameVehicle);
  const P = PAGES.find((p) => p.id === page);
  const carRef = useRef(false);
  carRef.current = hasLatest;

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

  // the rail's arrow keys, as the segmented control's: up and down (wrapping), Home and End, focus and screen together
  const onRailKey = (e) => {
    const i = railBtns.current.indexOf(document.activeElement);
    const n = PAGES.length;
    const next = { ArrowDown: (i + 1) % n, ArrowUp: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (i < 0 || next == null || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    setPage(PAGES[next].id);
    railBtns.current[next]?.focus({ preventScroll: true });
  };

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
    if (live && !hasLatest && id !== 'signatures') return <NoVehicle onPair={() => setDrawer(true)} />;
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
    if (ready && linkState === 'unpaired' && !sessionStorage.getItem('ap-paired-once')) {
      sessionStorage.setItem('ap-paired-once', '1');
      if (INTRO_MODE === 'ignition') return;                // its hold offers Pair itself
      if (INTRO_MODE && INTRO_MODE !== 'reduced') setTimeout(() => setDrawer(true), 6500);   // after the launch intro
      else setDrawer(true);
    }
  }, [ready, linkState]);

  return (
    <div className={`shell ${FIT.has(page) ? 'fit-page' : ''}`}>
      {/* 5K a11y: the first Tab stop jumps past the rail and the top bar to the screen itself */}
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>Skip to content</a>
      <aside className={`rail ${tipsOff ? 'tips-off' : ''}`} aria-label="Screens and settings" onPointerDown={() => setTipsOff(true)} onPointerLeave={() => setTipsOff(false)}>
        <a className="rail-logo" href="/" aria-label="AutoPulse home page" title="AutoPulse home page"><Logo /></a>
        <nav aria-label="Screens" onKeyDown={onRailKey}>
          <RailLens index={PAGES.findIndex((x) => x.id === page)} />
          {PAGES.map(({ id, name, icon: Icon }, i) => (
            <button key={id} ref={(el) => { railBtns.current[i] = el; }} className={page === id ? 'on' : ''} onClick={() => setPage(id)} aria-label={name}
              aria-current={page === id ? 'page' : undefined}>
              <Icon size={21} strokeWidth={1.6} />
              <span className="tip">{name} · {i + 1}</span>
            </button>
          ))}
        </nav>
        {/* spec 5C §1b: the vehicle link and the theme live at the foot of the rail, above the version */}
        <div className="rail-tools">
          <RailLink onClick={() => setDrawer(true)} />
          <ThemeToggle />
        </div>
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
            <CarClock /></span>
        )}
        <div className="right">
          <Hint id="stethoscope">
            <button className="pill-btn stethoscope" onClick={() => goTo({ page: 'signatures', mode: 'real', audio: 'mic', arm: true })}>
              <Stethoscope size={15} aria-hidden />Stethoscope
            </button>
          </Hint>
          <Ask page={page} held={ignOn} />
          <Notifications held={ignOn} onGuidance={() => setPage('drive')} />
          <button className="ask-trigger" onClick={() => setReport(true)} aria-label="Health report" title="Printable health report for this car">
            <Printer size={16} />
          </button>
        </div>
      </header>
      <TopBlur />
      <Refractor />

      {/* B15: any scroll wakes the stage for a frame (cheap insurance against a stale canvas under the glass) */}
      <main className="main" id="main" tabIndex={-1} ref={mainRef} onScroll={() => stage?.wake()} aria-label={P.name}>
        <h1 className="sr-only">{P.name}</h1>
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
      {INTRO_MODE === 'ignition' ? <Ignition onPair={() => setDrawer(true)} onEnd={() => setIgnOn(false)} /> : INTRO_MODE && <Intro mode={INTRO_MODE} />}
      <ConnectionNotice onPair={() => setDrawer(true)} />
      {drawer && <PairDrawer onClose={() => setDrawer(false)} />}
      {credits && <Credits onClose={() => setCredits(false)} />}
      {report && <Report onClose={() => setReport(false)} />}
      {DemoMode && <Suspense fallback={null}><DemoMode /></Suspense>}
    </div>
  );
}

const sameVehicle = (a, b) => a === b || (!!a && !!b && a.car_type === b.car_type && a.unit === b.unit);

/** The trip clock in the bar's car pill: the only part of the shell that changes every second. */
function CarClock() {
  const row = useLiveSelect((s) => s.latest?.row ?? null);
  return row ? <> · {row.ignition ? <span className="num">{mmss(row.t)}</span> : 'engine off'}</> : null;
}

/** The persistent car stage, fed the paired car and the zone colours the ladder gives the pages. */
function StageRoot({ children }) {
  // 5M step 4: one string for what the stage shows (car, zone colours, mood): it re-renders only when that changes
  const key = useLiveSelect((s) => {
    const latest = s.latest;
    const status = latest ? ladder(latest)?.status : 'ok';
    return JSON.stringify([(latest?.vehicle || s.link.vehicle)?.car_type ?? null, latest ? displayZones(latest) : {},
      status === 'critical' ? 'critical' : status === 'warning' ? 'warning' : 'ok', !!latest]);   // the floor pool's tint (advisory is neutral)
  });
  const [carType, zones, mood, hasLatest] = useMemo(() => JSON.parse(key), [key]);
  const v = carType ? { car_type: carType } : null;
  const theme = useTheme();
  if (hasLatest) mark('ws');
  useEffect(() => {                       // the launch intro shows this car before the live link says which is paired
    if (v?.car_type) { try { localStorage.setItem('ap-last-car', v.car_type); } catch { /* storage blocked */ } }
  }, [v?.car_type]);
  return <CarStageProvider type={v?.car_type ?? (INTRO_MODE ? lastCar() : null)} hint={lastCar()} zones={zones} theme={theme} mood={mood} backdrop={<Backdrop />}>{children}</CarStageProvider>;
}

export default function App() {
  return <LiveProvider><StageRoot><Shell /></StageRoot></LiveProvider>;
}

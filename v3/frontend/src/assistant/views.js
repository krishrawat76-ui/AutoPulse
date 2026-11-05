// The places the assistant can open (spec 5I §2, `open_view`): one table, shared with the backend agent as JSON
// (scripts/export-agent-data.mjs writes backend/agent/data/views.json; tests/agentData.test.js keeps the two in step).
// Each tab has the page id App.jsx routes on, a spot to pulse, and named views (a page tab, or a spot on the page).
// The routes are the ones intents.js already uses.
export const VIEWS = {
  cockpit: { page: 'overview', label: 'Cockpit', spot: 'car-stage', views: {
    health: { label: 'health score', spot: 'health-score' },
    readouts: { label: 'speed and rpm', spot: 'readouts' },
    deviation: { label: 'deviation', spot: 'deviation' },
  } },
  health_check: { page: 'check', label: 'Health check', spot: 'health-ring', views: {} },
  live_drive: { page: 'drive', label: 'Live drive', spot: 'drive-chart', views: {
    coolant: { label: 'coolant chart', tab: 'coolant' },
    battery: { label: 'battery chart', tab: 'battery' },
    oil: { label: 'oil pressure chart', tab: 'oil' },
    tyres: { label: 'tyre chart', tab: 'tyres' },
    fuel: { label: 'fuel chart', tab: 'fuel' },
    speed: { label: 'speed chart', tab: 'speed' },
    alerts: { label: 'alerts and guidance', spot: 'drive-alerts' },
  } },
  signature_lab: { page: 'signatures', label: 'Signature lab', spot: 'sig-plot', views: {
    diagnosis: { label: 'diagnosis', spot: 'sig-verdict' },
    waveform: { label: 'waveform', tab: 'time' },
    spectrum: { label: 'spectrum', tab: 'spectrum' },
    spectrogram: { label: 'spectrogram', tab: 'spectrogram' },
    envelope: { label: 'envelope', tab: 'envelope' },
    orders: { label: 'orders', tab: 'orders' },
    crank: { label: 'crank speed', tab: 'crank' },
    speed_map: { label: 'Speed map', tab: 'speedmap' },
  } },
  insights: { page: 'insights', label: 'Insights', spot: 'insights-panel', views: {
    baseline: { label: 'adaptive baseline', tab: 'baseline' },
    wear: { label: 'component wear', tab: 'wear' },
    vibration: { label: 'vibration analysis', tab: 'vibration' },
  } },
  evidence: { page: 'evidence', label: 'Evidence', spot: 'evidence-panel', views: {} },
};

/** The parts `highlight` can point at, each with the Health check row that turns the car to it. */
export const ZONES = {
  engine: { label: 'engine', system: 'engine' },
  cooling: { label: 'cooling', system: 'cooling' },
  battery: { label: 'battery', system: 'battery' },
  fuel: { label: 'fuel system', system: 'fuel' },
  tyre_fl: { label: 'front-left tyre', system: 'tyres' },
  tyre_fr: { label: 'front-right tyre', system: 'tyres' },
  tyre_rl: { label: 'rear-left tyre', system: 'tyres' },
  tyre_rr: { label: 'rear-right tyre', system: 'tyres' },
};

/** open_view(tab, view) -> { nav (for goTo), label (for the receipt) }; null for an unknown tab. */
export function viewNav(tab, view) {
  const t = VIEWS[tab];
  if (!t) return null;
  const v = view ? t.views[view] : null;
  const nav = { page: t.page, spot: v?.spot ?? t.spot };
  if (v?.tab) nav.tab = v.tab;
  return { nav, label: v ? (v.label[0].toUpperCase() + v.label.slice(1)) : t.label };
}

/** highlight(zone) -> the Health check with that part turned towards the viewer and its row pulsing. */
export function zoneNav(zone) {
  const z = ZONES[zone];
  if (!z) return null;
  return { nav: { page: 'check', select: z.system, spot: `check-${z.system}` }, label: z.label };
}

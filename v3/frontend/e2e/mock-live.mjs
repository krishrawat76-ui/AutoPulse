// A stand-in for the dashboard API's live socket, for screenshots and tests on a machine without the Python stack (the
// models need PyTorch). Playwright intercepts the page's WebSocket (/api/ws/live) and plays one healthy sedan frame a
// second; the alarms in the frames are whatever `mock.alerts` holds (set it from the script at any time).
//   const mock = await mockLive(page);                 // before page.goto()
//   mock.alerts = [alert('critical', 'Rapid pressure loss - front-left tyre')];   // from the next frame
// The frames carry what the Cockpit, the Health check, the top bar and the Signature lab read (the vibration views are
// synthetic: a wave, a smooth spectrum, flat-ish orders).

const CLASSES = ['Healthy', 'Misfire', 'Knock / detonation', 'Belt squeal', 'Valve tick', 'Bearing whine', 'Imbalance'];

/** `message` ending in "Model confidence 93%." marks an engine alert (the Signature lab's Diagnosis looks for it). */
export const alert = (severity, title, actions = [], message = `${title}.`) => ({ severity, title, message, actions, maps_url: null });

/** Four open alarms of different weight, worst first once the ladder has sorted them. */
export const FOUR = [
  alert('critical', 'Rapid pressure loss - front-left tyre', ['Slow down and stop safely.']),
  alert('warning', 'Low pressure - front-right tyre', ['Inflate at the next stop.']),
  alert('warning', 'Engine knock (detonation)', ['Ease off. Shift up.']),
  alert('warning', 'Engine running hot', ['Check the coolant level.']),
];

/** A plausible vibration window: enough for the Signature lab's views to draw. */
function sigOf(seq, rpm) {
  const n = 800, nf = 430, nS = 64, nT = 20;
  const wave = (i) => 0.4 * Math.sin(i / 7) + 0.2 * Math.sin(i / 2.3 + seq);
  return {
    rpm,
    time: { t_ms: Array.from({ length: n }, (_, i) => i * 0.25), y: Array.from({ length: n }, (_, i) => +wave(i).toFixed(3)) },
    spectrum: { f: Array.from({ length: nf }, (_, i) => i * 23.4), db: Array.from({ length: nf }, (_, i) => +(-40 - 12 * Math.log10(1 + i / 6) + 3 * Math.sin(i / 3)).toFixed(2)) },
    marks: { '0.5x (misfire / cam)': rpm / 120, '1x crank': rpm / 60, '2x firing (I4)': rpm / 30 },
    spectrogram: { f: Array.from({ length: nS }, (_, i) => i * 150), t: Array.from({ length: nT }, (_, i) => +(i * 0.05).toFixed(3)),
      z: Array.from({ length: nS }, (_, i) => Array.from({ length: nT }, (_, j) => +(-50 - i * 0.4 + 2 * Math.sin(i + j)).toFixed(1))) },
    envelope: { f: Array.from({ length: 200 }, (_, i) => i * 2), y: Array.from({ length: 200 }, (_, i) => +(Math.exp(-i / 60)).toFixed(4)), orders: [0.5, 1, 1.5, 2].map((o) => (o * rpm) / 60) },
    orders: { labels: ['0.5×', '1×', '1.5×', '2×', '3×', '4×'], amp: [0.02, 0.4, 0.03, 0.22, 0.05, 0.03] },
    crank: { dev: Array.from({ length: 40 }, (_, i) => +(2 * Math.sin(i / 3)).toFixed(2)) },
  };
}

function frame(seq, alerts) {
  const clock = 1000 + seq, t = 300 + seq;
  const rpm = 2458 + Math.round(120 * Math.sin(seq / 3));
  const anomaly = 2.4 + 0.9 * Math.sin(seq / 5) ** 2;
  const row = {
    speed_kph: 62, rpm, coolant_c: 90, oil_pressure_bar: 3.4, battery_v: 14.1, fuel_level_pct: 71,
    tyre_fl_psi: 33, tyre_fr_psi: 33, tyre_rl_psi: 32, tyre_rr_psi: 32, ltft_pct: 1, engine_load: 41, throttle_pct: 22,
    clock, t, ignition: true, score: 96, anomaly: +anomaly.toFixed(2), healthy_p: 0.97,
  };
  const ok = (id, name, zones, detail) => ({ id, name, zones, status: 'ok', detail });
  return {
    type: 'frame', seq, vehicle: { car_type: 'sedan', unit: 8, name: 'Sedan' }, row,
    engine: {
      state: 'running', status: 'ok', label: 'Healthy', fault: 'healthy', confidence: 0.97, healthy_p: 0.97, anomaly: row.anomaly,
      threshold: 3.5, learned: 34, context: 'warm_mid', classes: CLASSES, source: 'simulated',
      ensemble: [0.97, 0.005, 0.005, 0.005, 0.005, 0.005, 0.005], votes: {},
    },
    systems: [
      ok('ecu', 'ECU & fault codes', ['engine'], 'No stored or pending codes'), ok('battery', 'Battery & charging', ['battery'], 'Charging · 14.1 V'),
      ok('engine', 'Engine sound & vibration', ['engine'], 'Normal · 97% healthy'), ok('cooling', 'Cooling system', ['cooling'], 'Coolant 90 °C'),
      ok('oil', 'Lubrication', ['engine'], 'Oil 3.4 bar'), ok('fuel', 'Fuel & intake', ['fuel'], 'Fuel 71%'),
      ok('tyres', 'Tyres', [], 'All four 33/33/32/32 psi'), ok('brakes', 'Brakes', [], 'Pads ~68%'),
    ],
    zones: {}, score: 96, verdict: 'Good to go', alerts, sig: sigOf(seq, rpm),
    link: { state: 'live', host: '127.0.0.1', port: 8200, vehicle: { car_type: 'sedan', unit: 8 }, frames: seq, latency_ms: 4 },
  };
}

export async function mockLive(page, { alerts = [] } = {}) {
  const mock = { alerts, seq: 0, ws: null, push: null };
  const history = Array.from({ length: 60 }, (_, i) => frame(i - 60, []).row);
  await page.routeWebSocket(/\/api\/ws\/live/, (ws) => {
    mock.ws = ws;
    const link = frame(0, []).link;
    mock.push = () => { mock.seq++; const f = frame(mock.seq, mock.alerts); ws.send(JSON.stringify(f)); };
    mock.seq = 1;
    ws.send(JSON.stringify({ type: 'hello', link, history, latest: frame(1, mock.alerts) }));
    const id = setInterval(mock.push, 1000);
    ws.onClose(() => clearInterval(id));
  });
  return mock;
}

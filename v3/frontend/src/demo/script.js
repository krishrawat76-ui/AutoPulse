// Demo mode (dev only, /dashboard?demo=1): a scripted 90-second story for the live pitch, played through the vehicle
// node's own control endpoints (/vapi -> vehicle/node.py), so the dashboard diagnoses it exactly as it would a real
// breakdown. This file is the script and a small clock-driven runner with no React and no network: the component
// (DemoMode.jsx) supplies `act`, and the tests drive it with a fake clock.

export const DEMO_LENGTH = 90;   // seconds

/** The story. `at` is when the step starts (seconds into the demo); `action` is what is sent to the car then. */
export const DEMO_STEPS = [
  { id: 'healthy', label: 'Healthy', at: 0, action: 'setup', say: 'Engine running, every system normal.' },
  { id: 'knock', label: 'Knock injected', at: 18, action: 'knock', say: 'Knock injected on the vehicle. The dashboard is not told.' },
  { id: 'alarm', label: 'Alarm', at: 24, action: null, say: 'The dashboard hears it and raises the alarm.' },
  { id: 'ack', label: 'Acknowledged', at: 44, action: 'ack', say: 'The driver acknowledges the alarm.' },
  { id: 'puncture', label: 'Puncture', at: 56, action: 'puncture', say: 'Front-left tyre punctured. Pressure starts to fall.' },
  { id: 'repair', label: 'Repair all', at: 76, action: 'repair', say: 'Workshop visit: every fault repaired.' },
];

/** The requests each action makes to the vehicle node (paths under /vapi, i.e. the node's /api). */
export const ACTION_CALLS = {
  setup: [['/repair', { fault: 'all' }], ['/control', { ignition: true, mode: 'city' }]],
  knock: [['/inject', { fault: 'knock' }]],
  puncture: [['/inject', { fault: 'puncture' }]],
  repair: [['/repair', { fault: 'all' }]],
  reset: [['/repair', { fault: 'all' }]],
};

/** Index of the step running at `t` seconds (the last one that has started). */
export function stepAt(t) {
  let i = 0;
  for (let k = 0; k < DEMO_STEPS.length; k++) if (t >= DEMO_STEPS[k].at) i = k;
  return i;
}

/** Only with the flag, and only in a dev build (or one made for the demo: App.jsx ALLOW_DEMO): never on its own. */
export function demoEnabled(search, dev) {
  return !!dev && new URLSearchParams(search).get('demo') === '1';
}

/**
 * The runner. state: 'idle' (never started or reset), 'running', 'paused', 'done'.
 * `act(action)` is called once per step action, in order; a step is never fired twice in one run.
 * `now()` returns milliseconds (performance.now in the page, a fake clock in tests).
 */
export function createDemo({ act, now, onChange = () => {} }) {
  let state = 'idle';
  let elapsed = 0;          // ms played before the current run segment
  let since = 0;            // now() when the current segment started
  let fired = 0;            // how many steps have had their action sent

  const t = () => (state === 'running' ? elapsed + (now() - since) : elapsed) / 1000;
  const snapshot = () => {
    const s = Math.min(t(), DEMO_LENGTH);
    return { state, t: s, step: state === 'idle' ? -1 : stepAt(s), fired };
  };
  const emit = () => onChange(snapshot());

  function tick() {
    if (state !== 'running') return snapshot();
    const s = t();
    while (fired < DEMO_STEPS.length && DEMO_STEPS[fired].at <= s) {
      const a = DEMO_STEPS[fired].action;
      fired++;
      if (a) act(a);
    }
    if (s >= DEMO_LENGTH) { elapsed = DEMO_LENGTH * 1000; state = 'done'; }
    emit();
    return snapshot();
  }

  return {
    get state() { return state; },
    snapshot,
    tick,
    start() {
      if (state === 'running') return;
      if (state === 'done' || state === 'idle') { elapsed = 0; fired = 0; }
      state = 'running';
      since = now();
      tick();
    },
    pause() {
      if (state !== 'running') return;
      elapsed += now() - since;
      state = 'paused';
      emit();
    },
    reset() {
      state = 'idle'; elapsed = 0; fired = 0;
      act('reset');                     // always: Reset is also how a presenter gets a clean car back
      emit();
    },
  };
}

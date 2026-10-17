// One severity ladder for the whole dashboard (TorqueTwin v4, spec 03 §1). The backend's alert severities,
// health score and verdict stay as they are; this module re-reads them in the words a driver uses, so the
// score, the headline, the banner and the car's colours can never disagree:
//   rung      none · advisory · warning · moderate · critical   (from the alerts and the engine state)
//   headline  from the rung only, never from latest.verdict
//   score     the backend score, clamped into the rung's band
// Pure functions, no React: the vehicle screen and the node tests use it too.

export const RUNGS = ['none', 'advisory', 'warning', 'moderate', 'critical'];
const RANK = Object.fromEntries(RUNGS.map((r, i) => [r, i]));

export const HEADLINE = {
  none: 'All systems normal',
  advisory: 'Unusual noise',
  warning: 'Service required',
  moderate: 'Drive moderately',
  critical: 'Stop safely',
};

/** Contiguous health-score bands, one per rung. */
export const BANDS = {
  none: [96, 100],
  advisory: [86, 95],
  warning: [70, 85],
  moderate: [41, 69],
  critical: [0, 40],
};

/** The status word the car, chips and colours use (ok / info / warning / critical). Moderate is amber. */
const STATUS = { none: 'ok', advisory: 'info', warning: 'warning', moderate: 'warning', critical: 'critical' };
export const zoneStatus = (rung) => STATUS[rung] ?? 'ok';

/** Plain words for each engine class id (simulated and real-audio models share the ids). */
export const FAULT_WORDS = {
  healthy: 'Sounds normal',
  knock: 'Engine knocking',
  belt_squeal: 'Belt squealing',
  misfire: 'Misfiring',
  valve_tick: 'Valve ticking',
  bearing: 'Bearing whine',
  imbalance: 'Engine shaking',
};

/** How far each confirmed engine fault goes up the ladder. Knock and misfire are amber, never red. */
export const ENGINE_FAULT_RUNG = {
  knock: 'moderate',
  misfire: 'moderate',
  valve_tick: 'warning',
  bearing: 'warning',
  belt_squeal: 'warning',
  imbalance: 'warning',
};

// Engine alerts, by the title backend/live.py gives them (ENGINE_ADVICE).
const ENGINE_ALERTS = {
  'Engine knock (detonation)': {
    fault: 'knock', title: 'Engine knocking', sub: 'Ease off. Shift up.',
    detail: 'Engine knocking under load. Avoid hard acceleration and have it checked.',
  },
  'Engine misfire': {
    fault: 'misfire', title: 'Misfiring', sub: 'Ease off. Get it checked.',
    detail: 'Engine misfiring. Avoid hard acceleration and have it checked.',
  },
  'Valve train wear (tappet tick)': {
    fault: 'valve_tick', title: 'Valve ticking', sub: 'Check the oil. Book a valve check.',
    detail: 'Valve ticking. Safe to drive; book a valve clearance check.',
  },
  'Accessory bearing fault': {
    fault: 'bearing', title: 'Bearing whine', sub: 'Have the pulley bearings checked.',
    detail: 'Bearing whine. Have the alternator and idler bearings checked.',
  },
  'Belt slipping': {
    fault: 'belt_squeal', title: 'Belt squealing', sub: 'Check belt tension.',
    detail: 'Belt squealing. Check tension at the next stop.',
  },
  'Imbalance or worn engine mount': {
    fault: 'imbalance', title: 'Engine shaking', sub: 'Have the mounts checked.',
    detail: 'Engine shaking. Have the mounts and pulleys checked.',
  },
};

// Hard-limit rule alerts (autopulse/rules.py), matched on the start of the title.
const RULE_ALERTS = [
  [/^Rapid pressure loss - (.+) tyre/, (m) => ({
    rung: 'critical', title: `Puncture · ${m[1]} tyre`, sub: 'Slow down. Stop safely.',
    detail: `The ${m[1]} tyre is losing pressure fast. Slow down and stop safely.` })],
  [/^Low pressure - (.+) tyre/, (m) => ({
    rung: 'warning', title: `Low tyre · ${m[1]}`, sub: 'Inflate at the next stop.',
    detail: `The ${m[1]} tyre is low. Inflate it at the next stop.` })],
  [/^Oil pressure lost/, () => ({
    rung: 'critical', title: 'Oil pressure lost', sub: 'Stop. Switch off now.',
    detail: 'Oil pressure lost. Stop and switch off now.' })],
  [/^Serpentine belt likely broken/, () => ({
    rung: 'critical', title: 'Belt broken', sub: 'Stop safely.',
    detail: 'The drive belt has likely broken: no charging, no cooling. Stop safely.' })],
  [/^Engine overheating/, () => ({
    rung: 'critical', title: 'Engine overheating', sub: 'Stop safely. Let it cool.',
    detail: 'Engine overheating. Stop safely and let it cool.' })],
  [/^Engine running hot/, () => ({
    rung: 'warning', title: 'Running hot', sub: 'Check the coolant level.',
    detail: 'Running hot. Check the coolant level soon.' })],
  [/^Battery not charging/, () => ({
    rung: 'warning', title: 'Battery not charging', sub: 'Have the alternator checked.',
    detail: 'Battery not charging. Have the alternator checked.' })],
  [/^Possible fuel leak/, () => ({
    rung: 'critical', title: 'Fuel leak', sub: 'Stop safely. No flames.',
    detail: 'Possible fuel leak. Stop safely and keep flames away.' })],
  // information, not a fault: they never move the ladder
  [/^Engine running lean at idle/, () => ({ rung: 'none', title: 'Lean at idle', sub: 'Check for a vacuum leak.' })],
  [/^Engine not reaching temperature/, () => ({ rung: 'none', title: 'Slow to warm up', sub: 'Thermostat may be stuck open.' })],
  [/^Low fuel/, () => ({ rung: 'none', title: 'Low fuel', sub: 'Refuel soon.' })],
];

const BY_SEVERITY = { critical: 'critical', warning: 'warning', info: 'none' };

/**
 * One backend alert in the ladder's words: { ...alert, rung, status, title, sub, detail, fault, raw }.
 * `raw` keeps the backend title (React keys, de-duplication). Unknown titles fall back to their severity.
 */
export function plainAlert(a) {
  if (!a) return null;
  const eng = ENGINE_ALERTS[a.title];
  let w;
  if (eng) w = { ...eng, rung: ENGINE_FAULT_RUNG[eng.fault] };
  else {
    for (const [re, make] of RULE_ALERTS) {
      const m = a.title.match(re);
      if (m) { w = make(m); break; }
    }
  }
  w ||= { rung: BY_SEVERITY[a.severity] ?? 'warning', title: a.title, sub: a.actions?.[0] ?? '' };
  return { ...a, ...w, status: zoneStatus(w.rung), detail: w.detail ?? a.message, raw: a.title };
}

/** Every alert in plain words, worst rung first (stable within a rung). */
export function plainAlerts(alerts = []) {
  return alerts.map(plainAlert).sort((x, y) => RANK[y.rung] - RANK[x.rung]);
}

const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

/** The engine's own rung when no alert says more: a confirmed fault, the deviation advisory, or none. */
function engineRung(engine) {
  if (!engine || engine.state === 'off') return 'none';
  if (engine.fault && ENGINE_FAULT_RUNG[engine.fault]) return ENGINE_FAULT_RUNG[engine.fault];
  if (engine.status === 'info' || engine.status === 'unsure') return 'advisory';
  return 'none';
}

/**
 * The display state of one frame: { rung, status, headline, detail, action, score, note, top, alerts }.
 * `top` is the worst alert (plain words) or null; `alerts` all of them, worst first.
 */
export function ladder(latest) {
  if (!latest) return null;
  const alerts = plainAlerts(latest.alerts);
  const top = alerts.find((a) => a.rung !== 'none') ?? null;
  let rung = top?.rung ?? 'none';
  const er = engineRung(latest.engine);
  if (RANK[er] > RANK[rung]) rung = er;

  const engine = latest.engine ?? {};
  let detail;
  if (top && top.rung === rung) detail = top.detail;
  else if (rung === 'advisory') {
    detail = engine.status === 'unsure'
      ? 'The models disagree about this sound. Still listening.'
      : `${fmt1(engine.anomaly)} / ${fmt1(engine.threshold)} deviation · the classifier names no fault.`;
  } else if (rung !== 'none' && engine.fault) detail = `${FAULT_WORDS[engine.fault] ?? engine.fault}. Have it checked.`;
  else detail = 'No warnings.';

  const systems = displaySystems(latest);
  const off = systems.filter((s) => s.status !== 'ok').length;
  return {
    rung,
    status: zoneStatus(rung),
    headline: HEADLINE[rung],
    detail,
    action: top?.sub ?? '',
    score: Math.round(clamp(latest.score ?? 100, BANDS[rung])),
    note: off ? `${off} of ${systems.length} systems ${off === 1 ? 'needs' : 'need'} attention` : `${systems.length} of ${systems.length} systems normal`,
    top,
    alerts,
  };
}

const fmt1 = (v) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(1));

/** The engine's status after the ladder: a confirmed knock or misfire is amber (warning), not red. */
function engineStatus(engine, fallback) {
  if (!engine || engine.state === 'off') return fallback;
  const r = ENGINE_FAULT_RUNG[engine.fault];
  if (r) return zoneStatus(r);
  if (engine.status === 'unsure') return 'info';
  return fallback;
}

/** latest.systems with the engine row re-graded by the ladder (the rule-based rows already agree with it). */
export function displaySystems(latest) {
  const systems = latest?.systems ?? [];
  return systems.map((s) => {
    if (s.id === 'engine') return { ...s, status: engineStatus(latest.engine, s.status) };
    // the backend flags stored codes as "info" whenever any alert is critical; only a real hard limit keeps it
    if (s.id === 'ecu' && s.status === 'info' && !(latest.alerts ?? []).some((a) => plainAlert(a).rung === 'critical')) {
      return { ...s, status: 'ok' };
    }
    return s;
  });
}

/** latest.zones re-graded the same way, so the car's colours match the headline. */
export function displayZones(latest) {
  const zones = Object.fromEntries(Object.keys(latest?.zones ?? {}).map((z) => [z, 'ok']));
  for (const s of displaySystems(latest)) {          // several systems share a zone (engine: ECU, engine, oil)
    for (const z of s.zones) if ((SEV[s.status] ?? 0) > (SEV[zones[z]] ?? 0)) zones[z] = s.status === 'unsure' ? 'info' : s.status;
  }
  return zones;
}
const SEV = { ok: 0, info: 1, unsure: 1, warning: 2, critical: 3 };

const argmax = (a) => a.reduce((k, v, i) => (v > a[k] ? i : k), 0);

/**
 * The models that voted this second, by name, and how many pick the 5 s class. The denominator is the
 * number of models in the vote (4 for the accelerometer-only and real-audio models, 2 for the fused ones).
 */
export function modelsOf(engine) {
  const votes = engine?.votes ?? {};
  const names = Object.keys(votes);
  if (!names.length || !engine.ensemble?.length) return { names, agree: 0, total: names.length, k: 0 };
  const k = argmax(engine.ensemble);
  const agree = names.filter((n) => argmax(votes[n]) === k).length;
  return { names, agree, total: names.length, k };
}

/** "4 of 4 models agree" / "2 of 2 models agree" / "3 of 4 models agree". */
export const agreeText = ({ agree, total }) => `${agree} of ${total} model${total === 1 ? '' : 's'} agree${total === 1 ? 's' : ''}`;

/** The short technical class name for the Recognition panel: 'Knock / detonation' -> 'Knock'. */
export const shortName = (label = '') => label.split(' (')[0].split(' / ')[0];

/** The Recognition panel's class name: technical for a confirmed class, plain for the two non-verdicts. */
export function recognitionName(engine) {
  if (!engine || engine.state === 'off') return 'Engine off';
  if (engine.status === 'unsure') return 'Unsure';
  if (engine.status === 'info') return 'Unusual noise';
  if (engine.fault && engine.fault !== 'healthy' && engine.classes?.length) {
    const { k } = modelsOf(engine);
    return shortName(engine.classes[k] ?? engine.label);
  }
  return shortName(engine.label ?? 'Healthy');
}

/** The Signature lab's plain headline for the engine: 'Engine knocking' … 'Sounds normal'. */
export function engineWords(engine) {
  if (!engine || engine.state === 'off') return 'Engine off';
  if (engine.status === 'unsure') return 'Sound unclear';
  if (engine.status === 'info') return 'Unusual noise';
  return FAULT_WORDS[engine.fault] ?? FAULT_WORDS.healthy;
}

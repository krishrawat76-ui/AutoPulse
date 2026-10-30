// Spec 5F §2: the HUD's four parts and their live labels. Pure (no React, no DOM), tested in node.
//   - engine, cooling, tyres, fuel, in that order; when the active fault is on another part (the battery), it takes
//     fuel's place, so the fault always gets a bracket;
//   - every value is the live one (the caller passes the latest record each render); a value that isn't there shows
//     '—' (the bracket still appears): never an invented one;
//   - Krish: the engine reads `knock 99 %` on a fault, `normal` when healthy; the fuel label is the fuel level.
// Each part: { id, zone (its anchor on the car), name, value, faulty, target (the cockpit element it flies into) }.
import { shortName } from '../../copy/ladder.js';

export const DASH = '—';
const TYRES = ['tyre_fl', 'tyre_fr', 'tyre_rl', 'tyre_rr'];
const TYRE_WORD = { tyre_fl: 'front-left', tyre_fr: 'front-right', tyre_rl: 'rear-left', tyre_rr: 'rear-right' };
const SEV = { ok: 0, info: 1, unsure: 1, warning: 2, critical: 3 };
const sev = (s) => SEV[s] ?? 0;
/** A status the HUD draws in the health colour (the faulty part's bracket and label). */
export const isFaulty = (s) => sev(s) >= 2;

const num = (v, digits = 0) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : null);

/** The engine's word: its recognised fault and how sure ('knock 99 %'), 'normal' when healthy, 'off', or '—'. */
export function engineValue(engine) {
  if (!engine || !engine.state) return DASH;
  if (engine.state === 'off') return 'off';
  const fault = engine.fault && engine.fault !== 'healthy';
  if (!fault) return engine.status === 'ok' || engine.label ? 'normal' : DASH;
  const p = engine.ensemble, classes = engine.classes;
  if (!Array.isArray(p) || !Array.isArray(classes) || !p.length) return shortName(engine.label ?? '').toLowerCase() || DASH;
  const k = p.reduce((m, v, i) => (v > p[m] ? i : m), 0);
  return `${shortName(classes[k] ?? engine.label ?? '').toLowerCase()} ${Math.round(p[k] * 100)} %`;
}

/** The tyre the HUD points at: the worst one by status, then the lowest pressure. */
export function tyreOf(row, zones) {
  return TYRES.reduce((best, t) => {
    const a = sev(zones?.[best]), b = sev(zones?.[t]);
    if (b !== a) return b > a ? t : best;
    const pa = row?.[`${best}_psi`], pb = row?.[`${t}_psi`];
    return pb != null && (pa == null || pb < pa) ? t : best;
  }, 'tyre_fl');
}

/** The parts other than the four that can carry a fault, with their live value. */
const OTHER = {
  battery: { name: 'Battery', value: (row) => (num(row?.battery_v, 1) != null ? `${num(row.battery_v, 1)} V` : DASH), target: '[data-spot="sensor-battery"]' },
};

/**
 * The four parts for this live record. `latest`: the live record ({ row, engine }); `zones`: the dashboard's zone
 * statuses ({ engine: 'warning', tyre_fl: 'critical', … }: displayZones).
 */
export function hudParts(latest, zones = {}) {
  const row = latest?.row ?? {}, engine = latest?.engine;
  const tyre = tyreOf(row, zones);
  const coolant = num(row.coolant_c), psi = num(row[`${tyre}_psi`]), fuel = num(row.fuel_level_pct);
  const parts = [
    { id: 'engine', zone: 'engine', name: 'Engine', value: engineValue(engine), status: zones.engine, target: '[data-chip="engine"]', sep: ' · ' },
    { id: 'cooling', zone: 'cooling', name: 'Coolant', value: coolant != null ? `${coolant} °C` : DASH, status: zones.cooling, target: '[data-chip="cooling"]', sep: ' ' },
    { id: 'tyres', zone: tyre, name: 'Tyres', value: `${TYRE_WORD[tyre]} ${psi != null ? `${psi} psi` : DASH}`, status: zones[tyre], target: '[data-chip="tyres"]', sep: ' · ' },
    { id: 'fuel', zone: 'fuel', name: 'Fuel', value: fuel != null ? `${fuel} %` : DASH, status: zones.fuel, target: '[data-chip="fuel"]', sep: ' ' },
  ];
  // the active fault elsewhere (the worst zone the four don't cover) takes fuel's place
  const covered = new Set(['engine', 'cooling', 'fuel', ...TYRES]);
  const elsewhere = Object.entries(zones).filter(([z, s]) => !covered.has(z) && OTHER[z] && isFaulty(s))
    .sort((a, b) => sev(b[1]) - sev(a[1]))[0];
  const worstCovered = Math.max(0, ...[...covered].map((z) => sev(zones[z])));
  if (elsewhere && sev(elsewhere[1]) >= worstCovered) {
    const [z, s] = elsewhere, o = OTHER[z];
    parts[3] = { id: z, zone: z, name: o.name, value: o.value(row), status: s, target: o.target, sep: ' ' };
  }
  return parts.map((p) => ({ ...p, faulty: isFaulty(p.status), text: `${p.name}${p.sep}${p.value}` }));
}

/**
 * The short version's two (spec 5F §3: brackets on the faulty part plus one other): the worst faulty part (none: the
 * engine) and the first of the others in the usual order; kept in that order.
 */
export function shortParts(parts) {
  const worst = parts.reduce((m, p) => (sev(p.status) > sev(m?.status) && p.faulty ? p : m), null) ?? parts[0];
  const other = parts.find((p) => p !== worst);
  return parts.filter((p) => p === worst || p === other);
}

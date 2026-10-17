// v4 severity ladder (src/copy/ladder.js): the score, headline, banner and car colours must agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BANDS, displayZones, ladder, modelsOf, plainAlert, agreeText, shortName } from '../src/copy/ladder.js';

const SYSTEMS = (over = {}) => ['ecu', 'battery', 'engine', 'cooling', 'oil', 'fuel', 'tyres', 'brakes'].map((id) => ({
  id, name: id, status: over[id] ?? 'ok', detail: '',
  zones: { ecu: ['engine'], battery: ['battery'], engine: ['engine'], cooling: ['cooling'], oil: ['engine'], fuel: ['fuel'], tyres: [], brakes: [] }[id],
}));
const ZONES = { engine: 'ok', battery: 'ok', cooling: 'ok', fuel: 'ok', tyre_fl: 'ok', tyre_fr: 'ok', tyre_rl: 'ok', tyre_rr: 'ok' };
const frame = ({ score = 100, alerts = [], engine = {}, systems = SYSTEMS(), zones = ZONES } = {}) => ({
  score, verdict: 'Good to go', alerts, systems, zones,
  engine: { state: 'running', status: 'ok', fault: 'healthy', anomaly: 1.2, threshold: 3.5, ...engine },
});
const KNOCK = { severity: 'critical', title: 'Engine knock (detonation)', message: '…', actions: ['Ease off the throttle and change up a gear'] };
const MISFIRE = { severity: 'critical', title: 'Engine misfire', message: '…', actions: ['Ease off'] };
const BELT = { severity: 'warning', title: 'Belt slipping', message: '…', actions: ['Check belt tension and wear'] };
const OIL = { severity: 'critical', title: 'Oil pressure lost - STOP ENGINE NOW', message: '…', actions: ['Stop'] };
const LOW_FUEL = { severity: 'info', title: 'Low fuel', message: '…', actions: [] };

test('healthy: all systems normal, score 96–100, no warnings', () => {
  const L = ladder(frame());
  assert.equal(L.rung, 'none');
  assert.equal(L.headline, 'All systems normal');
  assert.equal(L.detail, 'No warnings.');
  assert.equal(L.score, 100);
  assert.equal(L.note, '8 of 8 systems normal');
  assert.equal(L.top, null);
});

test('knock is amber "Drive moderately", never red; the score lands in 41–69', () => {
  const f = frame({ score: 61, alerts: [KNOCK], engine: { status: 'critical', fault: 'knock' },
    systems: SYSTEMS({ engine: 'critical', ecu: 'info' }), zones: { ...ZONES, engine: 'critical' } });
  const L = ladder(f);
  assert.equal(L.rung, 'moderate');
  assert.equal(L.status, 'warning');
  assert.equal(L.headline, 'Drive moderately');
  assert.equal(L.detail, 'Engine knocking under load. Avoid hard acceleration and have it checked.');
  assert.equal(L.action, 'Ease off. Shift up.');
  assert.equal(L.top.title, 'Engine knocking');
  assert.equal(L.score, 61);
  assert.equal(displayZones(f).engine, 'warning');
  assert.equal(L.note, '1 of 8 systems needs attention');
});

test('the headline never comes from the backend verdict (v2: 57 + "Stop safely" vs "ease off")', () => {
  const f = frame({ score: 30, alerts: [MISFIRE], engine: { status: 'critical', fault: 'misfire' } });
  f.verdict = 'Stop safely';
  const L = ladder(f);
  assert.equal(L.headline, 'Drive moderately');
  assert.equal(L.score, BANDS.moderate[0]);             // 30 clamped up into 41–69
});

test('belt squeal: "Service required", score in 70–85', () => {
  const L = ladder(frame({ score: 88, alerts: [BELT], engine: { status: 'warning', fault: 'belt_squeal' } }));
  assert.equal(L.headline, 'Service required');
  assert.equal(L.score, 85);
  assert.equal(L.detail, 'Belt squealing. Check tension at the next stop.');
});

test('deviation advisory: "Unusual noise", numbers first, score in 86–95', () => {
  const L = ladder(frame({ score: 96, engine: { status: 'info', fault: 'healthy', anomaly: 4.1, threshold: 3.5 } }));
  assert.equal(L.rung, 'advisory');
  assert.equal(L.headline, 'Unusual noise');
  assert.equal(L.score, 95);
  assert.match(L.detail, /^4\.1 \/ 3\.5 deviation/);
});

test('oil pressure lost is red "Stop safely" and outranks knock; score 0–40', () => {
  const L = ladder(frame({ score: 26, alerts: [KNOCK, OIL], engine: { status: 'critical', fault: 'knock' } }));
  assert.equal(L.rung, 'critical');
  assert.equal(L.headline, 'Stop safely');
  assert.equal(L.top.title, 'Oil pressure lost');
  assert.ok(L.score <= 40);
});

test('information alerts (low fuel) never move the ladder', () => {
  const L = ladder(frame({ score: 96, alerts: [LOW_FUEL], systems: SYSTEMS({ fuel: 'info' }) }));
  assert.equal(L.headline, 'All systems normal');
  assert.ok(L.score >= 96);
});

test('unknown alert titles fall back to their severity', () => {
  assert.equal(plainAlert({ severity: 'critical', title: 'Something new', actions: ['Do X'] }).rung, 'critical');
  assert.equal(plainAlert({ severity: 'warning', title: 'Something new', actions: ['Do X'] }).sub, 'Do X');
});

test('model count comes from engine.votes: 2 fused models live, 4 for clips', () => {
  const two = modelsOf({ ensemble: [0.1, 0, 0.9], votes: { 'Fused SVM': [0.1, 0, 0.9], 'Fused ANN': [0.2, 0, 0.8] } });
  assert.deepEqual([two.agree, two.total, two.names], [2, 2, ['Fused SVM', 'Fused ANN']]);
  assert.equal(agreeText(two), '2 of 2 models agree');
  const four = modelsOf({ ensemble: [0.2, 0.8], votes: { SVM: [0.1, 0.9], Softmax: [0.2, 0.8], ANN: [0.6, 0.4], CNN: [0.1, 0.9] } });
  assert.equal(agreeText(four), '3 of 4 models agree');
});

test('short technical names for the Recognition panel', () => {
  assert.equal(shortName('Knock / detonation'), 'Knock');
  assert.equal(shortName('Valve train wear (tappet tick)'), 'Valve train wear');
  assert.equal(shortName('Healthy'), 'Healthy');
});

// Spec 5F §2: the HUD's parts and their live labels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DASH, engineValue, hudParts, tyreOf } from '../src/intro/ignition/hudParts.js';

const running = { state: 'running', status: 'warning', fault: 'knock', label: 'Knock (detonation)', classes: ['Healthy', 'Knock (detonation)', 'Misfire'], ensemble: [0.005, 0.99, 0.005] };
const row = { coolant_c: 91.6, fuel_level_pct: 63.2, battery_v: 12.58, tyre_fl_psi: 14.2, tyre_fr_psi: 32.5, tyre_rl_psi: 32.4, tyre_rr_psi: 32.6 };

test('engine, cooling, tyres, fuel in that order, with their live values (Krish: knock 99 %, fuel level)', () => {
  const p = hudParts({ row, engine: running }, { engine: 'warning', tyre_fl: 'critical' });
  assert.deepEqual(p.map((x) => x.id), ['engine', 'cooling', 'tyres', 'fuel']);
  assert.deepEqual(p.map((x) => x.text), ['Engine · knock 99 %', 'Coolant 92 °C', 'Tyres · front-left 14 psi', 'Fuel 63 %']);
  assert.deepEqual(p.map((x) => x.faulty), [true, false, true, false]);
  assert.equal(p[2].zone, 'tyre_fl');
});

test('a healthy engine reads normal; off reads off; nothing known reads —', () => {
  assert.equal(engineValue({ state: 'running', status: 'ok', fault: 'healthy', label: 'Healthy' }), 'normal');
  assert.equal(engineValue({ state: 'off' }), 'off');
  assert.equal(engineValue(undefined), DASH);
});

test('a missing value shows — and the bracket is still there; never an invented value', () => {
  const p = hudParts({ row: {}, engine: undefined }, {});
  assert.equal(p.length, 4);
  assert.deepEqual(p.map((x) => x.text), ['Engine · —', 'Coolant —', 'Tyres · front-left —', 'Fuel —']);
});

test('a fault on another part (the battery) takes fuel\'s place', () => {
  const p = hudParts({ row, engine: running }, { battery: 'critical' });
  assert.equal(p[3].id, 'battery');
  assert.equal(p[3].text, 'Battery 12.6 V');
  assert.ok(p[3].faulty);
  // ...but not when a worse fault is already among the four
  assert.equal(hudParts({ row, engine: running }, { battery: 'warning', tyre_fl: 'critical' })[3].id, 'fuel');
});

test('the tyre pointed at: the worst status, then the lowest pressure', () => {
  assert.equal(tyreOf(row, { tyre_rr: 'critical' }), 'tyre_rr');
  assert.equal(tyreOf(row, {}), 'tyre_fl');
  assert.equal(tyreOf({ ...row, tyre_fl_psi: 33, tyre_rl_psi: 20 }, {}), 'tyre_rl');
});

test('the short version brackets the faulty part plus one other, in the usual order', async () => {
  const { shortParts } = await import('../src/intro/ignition/hudParts.js');
  const all = hudParts({ row, engine: running }, { engine: 'warning', tyre_fl: 'critical' });
  assert.deepEqual(shortParts(all).map((p) => p.id), ['engine', 'tyres']);
  assert.deepEqual(shortParts(hudParts({ row, engine: running }, {})).map((p) => p.id), ['engine', 'cooling']);
});

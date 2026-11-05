// 5K robustness (src/lib/connection.js): the reconnect back-off and when "Vehicle disconnected, reconnecting…" shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { backoff, connectionState } from '../src/lib/connection.js';

const LIVE = { state: 'live', host: '192.168.1.20', port: 8200 };
const base = { api: 'open', everOpen: true, link: LIVE, stale: false, latest: {}, replay: false, attempt: 0, lastAt: 1000, now: 1000 };

test('back-off grows and is capped at 8 s', () => {
  assert.equal(backoff(0), 1000);
  for (let n = 1; n < 10; n++) assert.ok(backoff(n) >= backoff(n - 1));
  assert.equal(backoff(30), 8000);
});

test('nothing shows while the data is live', () => {
  assert.equal(connectionState(base), null);
});

test('the browser lost the dashboard API: shows, with the attempt and the age of the data', () => {
  const d = connectionState({ ...base, api: 'closed', attempt: 3, now: 13000 });
  assert.deepEqual(d, { where: 'api', attempt: 3, ago: 12 });
});

test('the API lost the car (lost, or frames stopped): shows, naming the car', () => {
  assert.equal(connectionState({ ...base, link: { ...LIVE, state: 'lost' } }).where, 'vehicle');
  const d = connectionState({ ...base, stale: true, now: 6000 });
  assert.equal(d.where, 'vehicle');
  assert.equal(d.host, '192.168.1.20');
  assert.equal(d.ago, 5);
});

test('never on first load, before pairing, or for a replay', () => {
  assert.equal(connectionState({ ...base, api: 'connecting', everOpen: false, latest: null, link: { state: 'unpaired' } }), null);
  assert.equal(connectionState({ ...base, latest: null, link: { state: 'unpaired' } }), null);
  assert.equal(connectionState({ ...base, latest: null, link: { state: 'connecting' } }), null);  // pairing in progress
  assert.equal(connectionState({ ...base, api: 'closed', replay: true }), null);
});

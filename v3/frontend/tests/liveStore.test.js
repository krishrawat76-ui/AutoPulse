// Spec 5M step 4: the live store (src/lib/liveStore.js): one publish per real change, none from the clock alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIVE_MS, createLiveStore } from '../src/lib/liveStore.js';

const frame = (n) => ({ vehicle: { car_type: 'sedan', unit: 8 }, row: { clock: n } });
const liveLink = { state: 'live', host: 'h', port: 8200 };

function setup() {
  let t = 1000;
  const s = createLiveStore({ now: () => t });
  let calls = 0;
  s.subscribe(() => { calls++; });
  return { s, at: (v) => { t = v; }, calls: () => calls };
}

test('a frame publishes once; the clock with nothing changed publishes nothing', () => {
  const { s, calls } = setup();
  s.set({ link: liveLink, latest: frame(1), lastAt: 1000, api: 'open', everOpen: true });
  assert.equal(calls(), 1);
  const snap = s.get();
  assert.equal(snap.live, true);
  for (let i = 0; i < 5; i++) assert.equal(s.tick(), false);
  assert.equal(calls(), 1);
  assert.equal(s.get(), snap, 'the same snapshot object while nothing changed');
});

test('the clock publishes once when the car goes stale, then not again while it stays stale with the same message', () => {
  const { s, at, calls } = setup();
  s.set({ link: liveLink, latest: frame(1), lastAt: 1000, api: 'open', everOpen: true });
  at(1000 + LIVE_MS + 10);
  assert.equal(s.tick(), true);
  assert.equal(calls(), 2);
  assert.equal(s.get().stale, true);
  assert.equal(s.get().down?.where, 'vehicle');
  // `down` carries the seconds since the last frame: it changes each second (the notice counts), and only then
  at(1000 + LIVE_MS + 300);
  assert.equal(s.tick(), false, 'same second: no publish');
  at(1000 + LIVE_MS + 1010);
  assert.equal(s.tick(), true, 'next second: the notice counts on');
});

test('setting a field to the value it already has publishes nothing', () => {
  const { s, calls } = setup();
  const link = { state: 'unpaired' };
  s.set({ link });
  const n = calls();
  s.set({ link });
  s.set({ ready: s.get().ready });
  assert.equal(calls(), n);
});

test('down keeps its object while its contents are the same', () => {
  const { s, at } = setup();
  s.set({ link: liveLink, latest: frame(1), lastAt: 1000, api: 'closed', everOpen: true, attempt: 2 });
  const d = s.get().down;
  assert.equal(d.where, 'api');
  at(1200);                                          // same second since the last frame
  s.set({ attempt: 2 });
  assert.equal(s.get().down, d);
});

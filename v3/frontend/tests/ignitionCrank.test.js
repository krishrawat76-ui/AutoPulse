// Spec 5A §4: the engine has caught once it holds 500 rpm for 0.5 s; no catch within 8 s while cranking = failed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATCH_HOLD, TIMEOUT, catchDetector } from '../src/intro/ignition/crank.js';

test('caught after 500 rpm held for half a second', () => {
  const d = catchDetector();
  assert.equal(d.feed(0, 0), 'wait');
  assert.equal(d.feed(0.3, 800), 'wait');
  assert.equal(d.feed(0.3 + CATCH_HOLD - 0.01, 800), 'wait');
  assert.equal(d.feed(0.3 + CATCH_HOLD, 790), 'caught');
  assert.equal(d.feed(9, 0), 'caught', 'stays caught');
});

test('a dip below 500 restarts the count', () => {
  const d = catchDetector();
  d.feed(0, 0);
  d.feed(0.2, 700);
  d.feed(0.5, 300);                      // the starter's sag, not a catch
  assert.equal(d.feed(0.9, 700), 'wait');
  assert.equal(d.feed(1.45, 760), 'caught');
});

test('no catch while cranking: timeout after 8 s; never, when waiting on the vehicle laptop', () => {
  const d = catchDetector();
  d.feed(0, 0);
  assert.equal(d.feed(TIMEOUT - 0.1, 200), 'wait');
  assert.equal(d.feed(TIMEOUT, 200), 'timeout');
  const w = catchDetector({ timeout: Infinity });
  w.feed(0, null);
  assert.equal(w.feed(60, null), 'wait');
  assert.equal(w.feed(60.1, 780), 'wait');
  assert.equal(w.feed(60.6, 780), 'caught');
});

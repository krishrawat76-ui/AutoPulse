// Demo mode (src/demo/script.js): the 90-second story, its runner's clock, Pause, Reset, and the ?demo=1 guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_CALLS, DEMO_LENGTH, DEMO_STEPS, createDemo, demoEnabled, stepAt } from '../src/demo/script.js';

const rig = () => {
  let ms = 0;
  const acts = [];
  const d = createDemo({ act: (a) => acts.push(a), now: () => ms });
  return { d, acts, go: (s) => { ms += s * 1000; return d.tick(); } };
};

test('the story is healthy -> knock -> alarm -> acknowledged -> puncture -> repair, inside 90 s', () => {
  assert.deepEqual(DEMO_STEPS.map((s) => s.id), ['healthy', 'knock', 'alarm', 'ack', 'puncture', 'repair']);
  assert.equal(DEMO_LENGTH, 90);
  for (let i = 1; i < DEMO_STEPS.length; i++) assert.ok(DEMO_STEPS[i].at > DEMO_STEPS[i - 1].at);
  assert.ok(DEMO_STEPS.at(-1).at < DEMO_LENGTH);
  for (const s of DEMO_STEPS) if (s.action && s.action !== 'ack') assert.ok(ACTION_CALLS[s.action], s.action);
});

test('stepAt picks the last step that has started', () => {
  assert.equal(stepAt(0), 0);
  assert.equal(stepAt(17.9), 0);
  assert.equal(stepAt(18), 1);
  assert.equal(stepAt(89), DEMO_STEPS.length - 1);
});

test('a full run sends each action once, in order, and ends done', () => {
  const { d, acts, go } = rig();
  d.start();
  assert.deepEqual(acts, ['setup']);
  for (let s = 0; s < 95; s++) go(1);
  assert.deepEqual(acts, ['setup', 'knock', 'ack', 'puncture', 'repair']);
  assert.equal(d.state, 'done');
  assert.equal(d.snapshot().t, DEMO_LENGTH);
});

test('pause freezes the clock and fires nothing; resume carries on', () => {
  const { d, acts, go } = rig();
  d.start();
  go(10);
  d.pause();
  go(60);                                     // a long pause
  assert.equal(d.snapshot().t, 10);
  assert.deepEqual(acts, ['setup']);
  d.start();
  const s = go(9);
  assert.equal(s.t, 19);
  assert.equal(DEMO_STEPS[s.step].id, 'knock');
  assert.deepEqual(acts, ['setup', 'knock']);
});

test('reset repairs the car and a new run starts from the top', () => {
  const { d, acts, go } = rig();
  d.start();
  go(30);
  d.reset();
  assert.equal(d.state, 'idle');
  assert.equal(d.snapshot().step, -1);
  assert.equal(acts.at(-1), 'reset');
  d.start();
  assert.equal(acts.at(-1), 'setup');
  assert.equal(d.snapshot().t, 0);
});

test('never runs without ?demo=1, and never outside a dev build', () => {
  assert.equal(demoEnabled('', true), false);
  assert.equal(demoEnabled('?demo=0', true), false);
  assert.equal(demoEnabled('?demo', true), false);
  assert.equal(demoEnabled('?demo=1', false), false);
  assert.equal(demoEnabled('?demo=1', true), true);
  assert.equal(demoEnabled('?page=check&demo=1', true), true);
});

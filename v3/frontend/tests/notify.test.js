// Spec 5C §5 / 5H: when the notification card announces, how long it peeks, and what pauses, pins and repeats it. The
// controller has no DOM and takes a clock, so a fake one drives it exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotifier, peekMs, PEEK, PEEK_CAP, PEEK_TEXT, REPEAT_AFTER, FORGET_AFTER } from '../src/lib/notify.js';

function fake() {
  let t = 0; const q = [];
  return {
    now: () => t,
    later(fn, ms) { const e = { at: t + ms, fn }; q.push(e); return () => { const i = q.indexOf(e); if (i >= 0) q.splice(i, 1); }; },
    advance(ms) {
      const end = t + ms;
      for (;;) { q.sort((a, b) => a.at - b.at); const e = q[0]; if (!e || e.at > end) break; q.shift(); t = e.at; e.fn(); }
      t = end;
    },
  };
}
const A = (raw, rung, sub = 'Do the thing.') => ({ raw, rung, status: rung === 'critical' ? 'critical' : 'warning', title: raw, sub });
const make = (extra = {}) => { const c = fake(); const forgot = []; const n = createNotifier({ now: c.now, later: c.later, onForget: (r) => forgot.push(r), ...extra }); return { c, n, forgot }; };
const sec = (ms) => ms; // readability

test('the peek table: importance sets the time, and nothing passes 5 s', () => {
  assert.deepEqual(PEEK, { advisory: 2500, warning: 3500, moderate: 4500, critical: 5000 });
  assert.equal(PEEK_CAP, 5000);
  for (const rung of Object.keys(PEEK)) {
    assert.equal(peekMs(rung, ''), PEEK[rung]);
    for (const len of [0, 10, 30, 31, 50, 80, 400]) {
      const ms = peekMs(rung, 'x'.repeat(len));
      assert.ok(ms >= PEEK[rung] && ms <= PEEK_CAP, `${rung} ${len}: ${ms}`);
      assert.ok(ms - PEEK[rung] <= PEEK_TEXT.max);
    }
  }
  assert.equal(peekMs('critical', 'x'.repeat(200)), 5000, 'critical is already at the cap');
  assert.equal(peekMs('warning', 'x'.repeat(200)), 4000, 'long text adds at most 0.5 s');
  assert.ok(peekMs('advisory', 'x'.repeat(40)) > 2500 && peekMs('advisory', 'x'.repeat(40)) < 3000);
});

for (const rung of ['advisory', 'warning', 'moderate', 'critical']) {
  test(`${rung}: peeks for its time, then folds into the bell`, () => {
    const { c, n } = make();
    n.update([A('a', rung, '')]);
    assert.equal(n.getState().open, true);
    assert.equal(n.getState().pinned, false);
    c.advance(PEEK[rung] - 1);
    assert.equal(n.getState().open, true, 'still open just before');
    c.advance(1);
    assert.equal(n.getState().open, false);
    assert.equal(n.getState().reason, 'timeout');
  });
}

test('a new alarm is compact; a critical one opens expanded', () => {
  const { n } = make();
  n.update([A('w', 'warning')]);
  assert.equal(n.getState().expanded, false);
  const { n: m } = make();
  m.update([A('c', 'critical')]);
  assert.equal(m.getState().expanded, true);
});

test('hovering pauses the timer and it resumes from where it stopped', () => {
  const { c, n } = make();
  n.update([A('w', 'warning', '')]);          // 3.5 s
  c.advance(2000);
  n.hold('hover');
  c.advance(60000);
  assert.equal(n.getState().open, true, 'paused while held, however long');
  assert.equal(Math.round(n.remaining()), 1500);
  n.release('hover');
  c.advance(1499);
  assert.equal(n.getState().open, true);
  c.advance(1);
  assert.equal(n.getState().open, false);
});

test('focus pauses it too, and both must let go', () => {
  const { c, n } = make();
  n.update([A('m', 'moderate', '')]);
  n.hold('hover'); n.hold('focus');
  n.release('hover');
  c.advance(30000);
  assert.equal(n.getState().open, true);
  n.release('focus');
  c.advance(4500);
  assert.equal(n.getState().open, false);
});

test('the same alarm repeating does not re-announce; a worse one does, with the new time', () => {
  const { c, n } = make();
  n.update([A('t', 'warning', '')]);
  const tick = n.getState().tick;
  c.advance(1000);
  n.update([A('t', 'warning', '')]);
  n.update([A('t', 'warning', '')]);
  assert.equal(n.getState().tick, tick, 'no re-announcement');
  c.advance(2500);
  assert.equal(n.getState().open, false, 'the first timer was not restarted');
  n.update([A('t', 'warning', '')]);
  assert.equal(n.getState().open, false, 'still a repeat after it folded');
  n.update([A('t', 'critical', '')]);
  assert.equal(n.getState().open, true, 'worse: warning to critical');
  assert.equal(n.getState().expanded, true);
  assert.equal(n.getState().tick, tick + 1);
  assert.equal(Math.round(n.remaining()), 5000, 'the new, longer time');
  c.advance(5000);
  assert.equal(n.getState().open, false);
});

test('escalating while the card is up restarts it with the new time', () => {
  const { c, n } = make();
  n.update([A('t', 'advisory', '')]);         // 2.5 s
  c.advance(2000);
  n.update([A('t', 'moderate', '')]);
  assert.equal(n.getState().tick, 2);
  c.advance(4499);
  assert.equal(n.getState().open, true);
  c.advance(1);
  assert.equal(n.getState().open, false);
});

test('a lower alarm arriving under a worse one does not announce', () => {
  const { c, n } = make();
  n.update([A('c', 'critical', '')]);
  c.advance(5000);
  assert.equal(n.getState().open, false);
  n.update([A('c', 'critical', ''), A('w', 'warning', '')]);
  assert.equal(n.getState().open, false, 'quiet: the bell count changes, the card does not');
  assert.equal(n.getState().alarms.length, 2);
});

test('the bell opens it pinned, with the list when several are open; it stays; the bell closes it', () => {
  const { c, n } = make();
  n.update([A('c', 'critical', ''), A('w', 'warning', '')]);
  c.advance(5000);
  assert.equal(n.getState().open, false);
  assert.equal(n.toggleBell(), 'opened');
  const s = n.getState();
  assert.deepEqual([s.open, s.pinned, s.expanded, s.list, s.via], [true, true, true, true, 'bell']);
  c.advance(600000);
  assert.equal(n.getState().open, true, 'stays until closed');
  assert.equal(n.toggleBell(), 'closed');
  assert.equal(n.getState().open, false);
  n.update([A('c', 'critical', '')]);
  n.toggleBell();
  assert.equal(n.getState().list, false, 'one alarm: no list');
});

test('with nothing open the bell shows an empty card, and an alarm arriving while it is up announces over it', () => {
  const { n } = make();
  n.toggleBell();
  assert.equal(n.getState().empty, true);
  n.update([]);
  assert.equal(n.getState().open, true, 'no alarms is not a reason to close the empty card');
  n.update([A('w', 'warning', '')]);
  assert.equal(n.getState().empty, false);
  assert.equal(n.getState().pinned, true);
});

test('clicking the card pins it', () => {
  const { c, n } = make();
  n.update([A('w', 'warning', '')]);
  n.pin();
  c.advance(60000);
  assert.equal(n.getState().open, true);
  n.close('away');
  assert.equal(n.getState().open, false);
  assert.equal(n.getState().pinned, false);
});

test('Acknowledge: the card closes, the bell count drops; the others stay in the list', () => {
  const { n } = make();
  n.update([A('c', 'critical', ''), A('w', 'warning', '')]);
  n.close('ack');
  n.update([A('w', 'warning', '')]);
  assert.equal(n.getState().alarms.length, 1);
  assert.equal(n.getState().open, false);
  const { n: m } = make();
  m.update([A('c', 'critical', ''), A('w', 'warning', '')]);
  m.toggleList();
  m.update([A('w', 'warning', '')]);             // the main one went: the next worst takes its place
  assert.equal(m.getState().open, true);
  m.update([]);
  assert.equal(m.getState().open, false, 'nothing left: it folds');
  assert.equal(m.getState().reason, 'cleared');
});

test('a critical alarm still unacknowledged after 60 s peeks once more, then stops', () => {
  const { c, n } = make();
  n.update([A('c', 'critical', '')]);
  c.advance(5000);
  assert.equal(n.getState().open, false);
  c.advance(REPEAT_AFTER - 5000 - 1);
  assert.equal(n.getState().open, false);
  c.advance(1);
  assert.equal(n.getState().open, true, 'second peek at 60 s');
  assert.equal(n.getState().via, 'repeat');
  assert.equal(n.getState().expanded, true);
  c.advance(5000);
  assert.equal(n.getState().open, false);
  c.advance(10 * REPEAT_AFTER);
  assert.equal(n.getState().open, false, 'and no more after that');
});

test('no repeat if it was acknowledged, or has cleared', () => {
  const { c, n } = make();
  n.update([A('c', 'critical', '')]);
  c.advance(5000);
  n.update([]);                                   // acknowledged: no longer open
  c.advance(REPEAT_AFTER);
  assert.equal(n.getState().open, false);
});

test('a critical alarm that escalates later gets its own 60 s', () => {
  const { c, n } = make();
  n.update([A('t', 'warning', '')]);
  c.advance(30000);
  n.update([A('t', 'critical', '')]);
  c.advance(5000);
  assert.equal(n.getState().open, false);
  c.advance(REPEAT_AFTER - 5000);
  assert.equal(n.getState().open, true);
});

test('an alarm that has gone for a few seconds is forgotten; coming back it is new again', () => {
  const { c, n, forgot } = make();
  n.update([A('t', 'warning', '')], ['t']);
  c.advance(3500);
  n.update([], []);
  assert.deepEqual(forgot, []);
  c.advance(FORGET_AFTER + 1);
  n.update([], []);
  assert.deepEqual(forgot, ['t']);
  const tick = n.getState().tick;
  n.update([A('t', 'warning', '')], ['t']);
  assert.equal(n.getState().tick, tick + 1);
  assert.equal(n.getState().open, true);
});

test('an acknowledged alarm that is still firing is not forgotten and does not announce', () => {
  const { c, n, forgot } = make();
  n.update([A('t', 'warning', '')], ['t']);
  c.advance(3500);
  for (let i = 0; i < 30; i++) { c.advance(1000); n.update([], ['t']); }   // acknowledged, still firing
  assert.deepEqual(forgot, []);
  assert.equal(n.getState().open, false);
});

// Spec 5G: the pure helpers behind the five Signature lab charts, and what the lab remembers across reloads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_IDS, NFEAT, computeFeatures } from '../src/pages/lab/charts/features.js';
import { addStats, directionWord, distanceWord, distances, furthest, newStats, risingFor, stableRows, trackOf } from '../src/pages/lab/charts/stats.js';
import { FREQ_TICKS, NROWS as SPEED_ROWS, addSpeed, clusterBoxes, contextsForRpm, followsEngine, levelWord, logHz, logPos, newSpeed, onOrderLine, orderHz, pixelBins, relativeLevel, rpmRange, rpmRow, speedFill, speedMean, visitedRows } from '../src/pages/lab/charts/speedmap.js';
import { NCOLS, NROWS, TARGET, addCover, cellOf, cellState, newCover, shade } from '../src/pages/lab/charts/coverage.js';
import { fusedOf, stackRuns, topClasses } from '../src/pages/lab/charts/stack.js';
import { VERSION, decode, encode, forgetCar, loadCar, saveCar } from '../src/pages/lab/labPersist.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test('binning: engine speed in 100 rpm rows, 500 rpm x 10 % throttle cells, edges clamp', () => {
  assert.equal(rpmRow(0), 0);
  assert.equal(rpmRow(99), 0);
  assert.equal(rpmRow(100), 1);
  assert.equal(rpmRow(2449), 24);
  assert.equal(rpmRow(9000), SPEED_ROWS - 1);
  assert.deepEqual(cellOf(2000, 30), { c: 4, r: 3, i: 3 * NCOLS + 4 });
  assert.equal(cellOf(2499, 39.9).c, 4);
  assert.equal(cellOf(2500, 40).c, 5);
  assert.equal(cellOf(2500, 40).r, 4);
  assert.equal(cellOf(99999, 100).c, NCOLS - 1);
  assert.equal(cellOf(99999, 100).r, NROWS - 1);
  assert.equal(cellOf(-5, -5).i, 0);
});

test('running averages: the speed map averages per rpm row and leaves unvisited rows empty', () => {
  const sp = addSpeed(null, 1250, [10, 20, 30]);
  addSpeed(sp, 1290, [20, 40, 30]);
  assert.equal(sp.nf, 3);
  assert.equal(speedMean(sp, 12, 0), 15);
  assert.equal(speedMean(sp, 12, 1), 30);
  assert.ok(Number.isNaN(speedMean(sp, 13, 0)));
  assert.equal(addSpeed(sp, 0, [1, 1, 1]), sp, 'engine off adds nothing');
  assert.equal(sp.n[0], 0);
  assert.notEqual(addSpeed(sp, 1000, [1, 2]), sp, 'a different spectrum length starts a new map');
});

test('engine-order lines: k x rpm / 60 Hz, and what counts as being on one', () => {
  close(orderHz(1800, 1), 30);
  close(orderHz(1800, 4), 120);
  assert.ok(onOrderLine(60, 1800));        // 2x
  assert.ok(onOrderLine(70, 1800));        // within tolerance
  assert.ok(!onOrderLine(7000, 1800));     // knock rings far above the lines
});

test('coverage: healthy and fault seconds land in their cell, shade runs 0..1 to the 10 s target', () => {
  const g = newCover();
  for (let k = 0; k < 6; k++) addCover(g, 2100, 35, { healthy: true, fault: false });
  addCover(g, 2100, 35, { healthy: false, fault: true });
  addCover(g, 0, 35, { healthy: true, fault: false });                  // engine off: ignored
  addCover(g, 2100, NaN, { healthy: true, fault: false });              // no throttle: ignored
  const { i } = cellOf(2100, 35);
  assert.equal(g.ok[i], 6);
  assert.equal(g.fault[i], 1);
  assert.equal(g.ok.reduce((a, b) => a + b, 0), 6);
  close(shade(6), 0.6);
  assert.equal(shade(TARGET + 5), 1);
  assert.deepEqual([cellState(0), cellState(3), cellState(TARGET)], ['empty', 'learning', 'learned']);
});

test('measured signals: a fixed-length vector, a plain id for each, NaN where a signal is missing', () => {
  assert.equal(FEATURE_IDS.length, NFEAT);
  assert.equal(new Set(FEATURE_IDS).size, NFEAT);
  const f = Array.from({ length: 427 }, (_, i) => i * 23.44);
  const quiet = computeFeatures({ f, db: f.map(() => -60), orders: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], crank: [1, -1, 2, -2], rpm: 1800 });
  const ringing = computeFeatures({ f, db: f.map((x) => (x > 5500 && x < 8000 ? -40 : -60)), orders: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], crank: [1, -1, 2, -2], rpm: 1800 });
  const k = FEATURE_IDS.indexOf('knock_band_energy');
  assert.ok(ringing[k] > quiet[k], 'energy in the knock band rises when it rings');
  const noCrank = computeFeatures({ f, db: f.map(() => -60), orders: [], crank: [], rpm: 1800 });
  assert.ok(Number.isNaN(noCrank[FEATURE_IDS.indexOf('crank_irregularity')]));
  assert.ok(Number.isNaN(noCrank[FEATURE_IDS.indexOf('order_1.0')]));
  assert.equal(computeFeatures({ f: [], db: [] }).every(Number.isNaN), true);
});

test('normal / unusual / far off: under 1 spread, up to 2.5, beyond; the furthest come first and normal ones are left out', () => {
  assert.equal(distanceWord(0.99), 'normal');
  assert.equal(distanceWord(1), 'unusual');
  assert.equal(distanceWord(2.5), 'unusual');
  assert.equal(distanceWord(2.51), 'far off');
  assert.equal(distanceWord(NaN), null);
  const s = newStats(3);
  for (const y of [9, 10, 11, 10, 9, 11, 10, 10, 9, 11, 10]) addStats(s, [y, y * 2, NaN]);
  const d = distances(s, [10, 30, 5], 10);
  assert.equal(d[0].z < 1, true);
  assert.equal(d[1].side, 1);
  assert.equal(distanceWord(d[1].z), 'far off');
  assert.ok(Number.isNaN(d[2].z), 'a feature with no data is not scored');
  const rows = furthest([{ z: 0.4, side: 1 }, { z: 3, side: 1 }, { z: 1.2, side: -1 }, { z: NaN, side: 0 }, { z: 6, side: -1 }], 2);
  assert.deepEqual(rows.map((r) => r.i), [4, 1]);
  assert.deepEqual(furthest([{ z: 0.2, side: 1 }]), [], 'nothing unusual: no rows');
  // listed from 2 spreads, on two seconds running (22 signals: one beyond a single spread is routine)
  const now = [{ z: 1.4, side: 1 }, { z: 2.2, side: 1 }, { z: 3.0, side: -1 }, { z: 2.4, side: 1 }];
  assert.deepEqual(furthest(now).map((r) => r.i), [2, 3, 1], 'from 2 spreads up, furthest first');
  const before = [{ z: 2.1, side: 1 }, { z: 1.2, side: 1 }, { z: 2.6, side: -1 }, { z: NaN, side: 0 }];
  assert.deepEqual(furthest(now, 5, { prev: before }).map((r) => r.i), [2], 'a signal that was normal a second ago is not a finding yet');
  assert.deepEqual(furthest(now, 2).map((r) => r.i), [2, 3], 'at most `max` rows');
});

test('a feature needs 10 seconds before it is scored, and a run of unusual seconds is counted up to now', () => {
  const s = newStats(1);
  for (let k = 0; k < 9; k++) addStats(s, [10 + (k % 2)]);
  assert.ok(Number.isNaN(distances(s, [50], 10)[0].z));
  for (let k = 0; k < 3; k++) addStats(s, [10 + (k % 2)]);
  assert.ok(distances(s, [50], 10)[0].z > 2.5);
  const series = [{ c: 1, v: [10] }, { c: 2, v: [40] }, { c: 3, v: [45] }, { c: 4, v: [50] }];
  assert.equal(risingFor(series, 0, s, 10), 3);
  assert.equal(risingFor([{ c: 1, v: [40] }, { c: 5, v: [45] }], 0, s, 10), 1, 'a gap ends the run');
});

test('model shares: the mean over models sums to 100 %, a gap of over 2 s splits the area, nothing is interpolated', () => {
  const p = fusedOf({ SVM: [0.6, 0.3, 0.1], ANN: [0.4, 0.5, 0.1] });
  close(p[0], 0.5); close(p[1], 0.4); close(p[2], 0.1);
  close(p.reduce((a, b) => a + b, 0), 1);
  assert.equal(fusedOf({}), null);
  assert.equal(fusedOf({ a: [1, 0], b: [1, 0, 0] }), null, 'mixed class counts are not combined');
  const e = (c, p0) => ({ c, p: [p0, 1 - p0] });
  const runs = stackRuns([e(1, 0.9), e(2, 0.8), e(3, 0.7), e(7, 0.2), e(8, 0.1), { c: 9, p: [] }], 2);
  assert.equal(runs.length, 2);
  assert.equal(runs[0].pts.length, 3);
  assert.equal(runs[1].pts.length, 2);
  assert.deepEqual(runs[0].pts[0].lo, [0, 0.9]);
  close(runs[0].pts[0].hi[1], 1);
  assert.deepEqual(stackRuns([e(1, 0.5), e(2, 0.5)], 2, 2, 5).flatMap((r) => r.pts.map((q) => q.c)), [2]);
  assert.deepEqual(topClasses([0.1, 0.62, 0.05, 0.23], 3).map((t) => t.k), [1, 3, 0]);
});

// ---- what the lab remembers across a reload
const sample = () => {
  const speed = newSpeed(4);
  addSpeed(speed, 1500, [1, 2, 3, 4]); addSpeed(speed, 1500, [3, 2, 1, 0]);
  const cover = newCover();
  addCover(cover, 2000, 30, { healthy: true, fault: false });
  const ft = newStats(NFEAT);
  addStats(ft, FEATURE_IDS.map((_, i) => (i === 3 ? NaN : i + 0.5)));
  return {
    baselines: { warm_mid: { spectrum: { n: 12, mean: Float64Array.from([-50.1234, -60]), m2: Float64Array.from([3.5, 4.25]) } } },
    featBase: { warm_mid: ft }, speed, cover,
    classes: ['Healthy', 'Knock'],
    series: [{ c: 10, p: [0.9, 0.1], v: FEATURE_IDS.map((_, i) => (i === 3 ? NaN : i * 0.1)) }, { c: 11, p: [], v: [] }],
  };
};
const fakeStorage = () => {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('remembered state: a reload gets back what was learned (normals, speed map, coverage, shares), through JSON', () => {
  const back = decode(JSON.parse(JSON.stringify(encode(sample()))), NFEAT);
  assert.ok(back.baselines.warm_mid.spectrum.mean instanceof Float64Array);
  assert.equal(back.baselines.warm_mid.spectrum.n, 12);
  close(back.baselines.warm_mid.spectrum.mean[0], -50.1234, 1e-4);
  assert.equal(back.featBase.warm_mid.n[0], 1);
  assert.equal(back.featBase.warm_mid.n[3], 0, 'a signal that was never measured stays unmeasured');
  // a steady signal has a tiny variance: it must come back as itself, not rounded to zero
  const steady = newStats(NFEAT);
  for (const y of [0.123456, 0.123457, 0.123455, 0.123456]) addStats(steady, FEATURE_IDS.map(() => y));
  const tiny = decode(JSON.parse(JSON.stringify(encode({ ...sample(), featBase: { warm_mid: steady } }))), NFEAT).featBase.warm_mid;
  assert.ok(steady.m2[0] > 0 && steady.m2[0] < 1e-8);
  close(tiny.m2[0] / steady.m2[0], 1, 1e-5);
  assert.equal(back.speed.nf, 4);
  assert.equal(speedMean(back.speed, 15, 0), 2);
  assert.equal(back.speed.n[15], 2);
  assert.equal(back.cover.ok[cellOf(2000, 30).i], 1);
  assert.deepEqual(back.classes, ['Healthy', 'Knock']);
  assert.equal(back.series.length, 2);
  close(back.series[0].p[0], 0.9);
  assert.ok(Number.isNaN(back.series[0].v[3]));
});

test('remembered state is per car and versioned: another version, junk or blocked storage reads as nothing remembered', () => {
  const st = fakeStorage();
  assert.equal(saveCar('sedan/8', sample(), st), true);
  assert.ok(loadCar('sedan/8', NFEAT, st));
  assert.equal(loadCar('suv/2', NFEAT, st), null, 'another car has its own');
  const key = [...st.m.keys()].find((k) => k.includes('sedan/8'));
  assert.ok(key.includes(`:${VERSION}:`));
  st.m.set(key, JSON.stringify({ ...JSON.parse(st.m.get(key)), v: VERSION + 1 }));
  assert.equal(loadCar('sedan/8', NFEAT, st), null, 'a different version is dropped, not half-read');
  st.m.set(key, '{not json');
  assert.equal(loadCar('sedan/8', NFEAT, st), null);
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); }, removeItem() { throw new Error('blocked'); } };
  assert.equal(saveCar('sedan/8', sample(), broken), false);
  assert.equal(loadCar('sedan/8', NFEAT, broken), null);
  assert.doesNotThrow(() => forgetCar('sedan/8', broken));
  assert.equal(loadCar('sedan/8', NFEAT, null), null, 'no storage at all');
  forgetCar('sedan/8', st);
  assert.equal(st.m.has(key), false);
});

test('remembered state keeps the four most recent cars', () => {
  const st = fakeStorage();
  for (const car of ['a/1', 'b/1', 'c/1', 'd/1', 'e/1']) saveCar(car, sample(), st);
  assert.equal(loadCar('a/1', NFEAT, st), null);
  assert.ok(loadCar('e/1', NFEAT, st));
  assert.ok(loadCar('b/1', NFEAT, st));
});

// ---- Chart 1: the normal band
import { aboveRuns, answerFor, bandAt, describeBin, learningLine, levelDomain, levelTicks, sentenceFor, significantRuns, spread, toneOf } from '../src/pages/lab/charts/normalSpectrum.js';

test('normal band: mean +/- 1.5 spreads (spread never under 1 dB), runs above it, and the hover sentence', () => {
  const mean = [-60, -60, -60, -60, -60], std = [3, 3, 0.1, 3, 3];
  assert.equal(spread(0.1), 1.5, 'a very steady bin still gets a 1.5 dB half-width');
  assert.equal(spread(3), 4.5);
  assert.deepEqual(bandAt(mean, std, 0), { lo: -64.5, hi: -55.5 });
  assert.deepEqual(bandAt(mean, std, 2), { lo: -61.5, hi: -58.5 });
  const db = [-54, -50, -59.5, -70, -40];
  assert.deepEqual(aboveRuns(db, mean, std), [{ a: 0, b: 1 }, { a: 4, b: 4 }], 'bin 2 is inside its steady normal');
  assert.deepEqual(aboveRuns([-61], [NaN], [1]), [], 'no normal learned for the bin: nothing is flagged');
  assert.equal(sentenceFor(describeBin(db, mean, std, 4)), 'now 20 dB above normal');
  assert.equal(sentenceFor(describeBin(db, mean, std, 3)), 'now 10 dB below normal');
  assert.equal(sentenceFor(describeBin(db, mean, std, 2)), 'within normal');
  assert.equal(sentenceFor(describeBin(db, null, null, 0)), 'normal not learned yet');
  assert.equal(learningLine(4, 10), "Learning this car's normal at this speed: 4 of 10 s.");
  assert.equal(learningLine(40, 10), "Learning this car's normal at this speed: 10 of 10 s.");
  const [lo, hi] = levelDomain(db, mean, std);
  assert.ok(lo <= -70 && hi >= -40);
});

test('the title answer: nothing while learning, "Normal", or the span where the line leaves the band', () => {
  const f = Array.from({ length: 427 }, (_, i) => i * 23.44);
  const mean = f.map(() => -60), std = f.map(() => 1);
  const quiet = f.map(() => -60);
  assert.deepEqual(answerFor(f, quiet, null, null), { kind: 'learning', text: '' });
  assert.deepEqual(answerFor(f, quiet, mean, std), { kind: 'normal', text: 'Normal' });
  const ring = f.map((x) => (x >= 6000 && x <= 8000 ? -45 : -60));
  assert.deepEqual(answerFor(f, ring, mean, std), { kind: 'above', text: 'Above normal at 6\u20138 kHz' });
  const blip = f.map((x, i) => (i === 100 || i === 101 ? -40 : -60));
  assert.equal(answerFor(f, blip, mean, std).kind, 'normal', 'a two-bin blip is not a finding');
  const narrow = f.map((x, i) => (i >= 100 && i < 106 ? -40 : -60));       // 6 bins, 18 dB over: still too narrow to name
  assert.equal(answerFor(f, narrow, mean, std).kind, 'normal');
  const graze = f.map((x) => (x >= 4000 && x <= 4500 ? -58 : -60));      // 500 Hz wide, but only 0.5 dB over the band's edge
  assert.equal(answerFor(f, graze, mean, std).kind, 'normal', 'grazing the edge of the band is still normal');
  assert.equal(significantRuns(graze, mean, std).length, 0);
  assert.equal(significantRuns(ring, mean, std).length, 1);
  const two = f.map((x) => (x >= 1000 && x <= 1300 ? -45 : x >= 5000 && x <= 8500 ? -45 : -60));
  assert.equal(answerFor(f, two, mean, std).text, 'Above normal at 5\u20138.5 kHz', 'the widest stretch is the one named');
  assert.equal(toneOf('critical'), 'var(--p1)');
  assert.equal(toneOf('ok'), 'var(--lab-excess)');
});

test('the normal-range track: the range is centred, and the dot always stays on the track', () => {
  const t = trackOf(10, 1, 10);
  close(t.lo, 50 - 50 / 3); close(t.hi, 50 + 50 / 3); close(t.dot, 50);
  const far = trackOf(10, 1, 40);                      // 30 spreads away: the track widens to fit, the dot sits near the end
  assert.ok(far.dot > 85 && far.dot <= 98);
  assert.ok(far.hi - far.lo < 10, 'the normal range shrinks as the track widens');
  const low = trackOf(10, 1, -500);
  assert.ok(low.dot >= 2 && low.dot < 10, 'a very low value sits near the left end, still on the track');
});

test('a row says which way: a bit higher / lower from 1 to 2.5 spreads, much higher / lower beyond, nothing inside normal', () => {
  assert.equal(directionWord(1.4, 1), 'a bit higher');
  assert.equal(directionWord(2.5, -1), 'a bit lower');
  assert.equal(directionWord(2.6, 1), 'much higher');
  assert.equal(directionWord(7, -1), 'much lower');
  assert.equal(directionWord(0.9, 1), null);
  assert.equal(directionWord(3, 0), null);
  assert.equal(directionWord(NaN, 1), null);
});

test('level ticks: at most four, on round steps, covering the data', () => {
  const a = levelTicks(-72, -37);
  assert.ok(a.ticks.length <= 4 && a.ticks.length >= 3);
  assert.ok(a.domain[0] <= -72 && a.domain[1] >= -37);
  assert.ok(a.ticks.every((v) => v % 5 === 0));
  assert.deepEqual(levelTicks(-80, -30).ticks.length <= 4, true);
  const flat = levelTicks(-60, -60);
  assert.ok(flat.ticks.length >= 3 && flat.domain[1] > flat.domain[0], 'a flat line still gets a scale');
  for (const [lo, hi] of [[-100, 0], [-45.5, -44.9], [3, 90], [-33, -31]]) {
    const r = levelTicks(lo, hi);
    assert.ok(r.ticks.length <= 4, `${lo}..${hi}: ${r.ticks}`);
    assert.ok(r.domain[0] <= lo && r.domain[1] >= hi);
  }
});

// ---- Chart 3: the Speed map
test('the rpm axis auto-ranges: 500 to the highest visited speed + 500, at least 3,000 and at most 7,000', () => {
  const sp = newSpeed(4);
  assert.deepEqual(rpmRange(null), [500, 3000], 'nothing visited: the minimum');
  assert.deepEqual(rpmRange(sp), [500, 3000]);
  sp.n[8] = 5;                                        // 800-900 rpm: idle
  assert.deepEqual(rpmRange(sp), [500, 3000]);
  sp.n[27] = 2;                                       // up to 2,800 rpm -> 3,300
  assert.deepEqual(rpmRange(sp), [500, 3300]);
  sp.n[69] = 1;                                       // 6,900-7,000 rpm -> capped
  assert.deepEqual(rpmRange(sp), [500, 7000]);
  assert.deepEqual(visitedRows(sp), [8, 27, 69]);
  assert.deepEqual(visitedRows(sp, 3), [8]);
});

test('the "drive through more speeds" note goes once the speeds this car uses are filled', () => {
  const sp = newSpeed(1);
  assert.deepEqual(speedFill(sp), { visited: 0, span: 0, share: 0, done: false });
  sp.n[8] = 9;
  assert.equal(speedFill(sp).done, false, 'one speed is not a map yet');
  for (let r = 8; r <= 15; r++) sp.n[r] = 9;           // 800-1,600 rpm all there
  assert.deepEqual(speedFill(sp), { visited: 8, span: 8, share: 1, done: true });
  sp.n[12] = 1; sp.n[13] = 0;                          // two thin or empty rows in the span: 6 of 8 = 75 %
  assert.equal(speedFill(sp).done, false);
  sp.n[12] = 3; sp.n[13] = 3;
  assert.equal(speedFill(sp).done, true);
  sp.n[2] = 9;                                         // a visit far below stretches the span, so it is not filled any more
  assert.equal(speedFill(sp).done, false);
});

test('the frequency axis is log from 20 Hz to 10 kHz; each pixel row covers the bins under it', () => {
  close(logPos(20), 0); close(logPos(10000), 1);
  close(logHz(0), 20); close(logHz(1), 10000);
  close(logHz(logPos(1234)), 1234, 1e-6);
  assert.ok(logPos(300) > logPos(100) && logPos(1000) > logPos(300));
  assert.deepEqual(FREQ_TICKS, [100, 300, 1000, 3000, 10000]);
  const rows = pixelBins(200, 427, 23.4375);
  assert.equal(rows.length, 200);
  for (const [lo, hi] of rows) assert.ok(lo >= 1 && hi <= 426 && lo <= hi);
  assert.equal(rows[0][1], 426, 'the top row reaches the last bin');
  assert.equal(rows[199][0], 1, 'bin 0 (DC) is never drawn');
  assert.ok(rows[0][1] - rows[0][0] > rows[199][1] - rows[199][0], 'a high pixel row spans many more bins than a low one');
  assert.equal(levelWord(0.1), 'quiet'); assert.equal(levelWord(0.5), 'moderate'); assert.equal(levelWord(0.9), 'strong');
  assert.deepEqual(contextsForRpm(800), ['warm_idle', 'cold_idle']);
  assert.deepEqual(contextsForRpm(2000), ['warm_mid', 'cold_mid']);
  assert.deepEqual(contextsForRpm(3500), ['warm_high', 'cold_high']);
});

test('what stands out on the map: off the engine-order lines, merged across neighbouring speeds', () => {
  const df = 23.4375;
  assert.equal(followsEngine(2, 8, df, 1800), true, '47-190 Hz holds the 2x line (60 Hz) at 1,800 rpm');
  assert.equal(followsEngine(256, 300, df, 1800), false, 'a stretch at 6-7 kHz follows no line');
  const boxes = clusterBoxes([
    { r: 20, a: 260, b: 300 }, { r: 21, a: 270, b: 310 }, { r: 22, a: 400, b: 420 },   // 22 does not overlap in frequency
    { r: 30, a: 260, b: 280 },                                                         // not a neighbour of 21
    { r: 23, a: 395, b: 410 },
  ]);
  assert.deepEqual(boxes, [{ r0: 20, r1: 21, a: 260, b: 310 }, { r0: 22, r1: 23, a: 395, b: 420 }, { r0: 30, r1: 30, a: 260, b: 280 }]);
});

test('a cell is judged against the same pitch at the other speeds, not against the whole map', () => {
  const sp = newSpeed(3);
  addSpeed(sp, 1000, [-40, -70, -90]);      // a loud low pitch, a quiet mid pitch, a very quiet high pitch
  addSpeed(sp, 1500, [-38, -70, -90]);
  addSpeed(sp, 2000, [-39, -68, -60]);      // knock: the high pitch rings, though it is still far below the low pitch
  assert.equal(relativeLevel(sp, 20, 2), 1, 'the loudest this pitch gets: strong');
  assert.equal(relativeLevel(sp, 10, 2), 0);
  assert.equal(levelWord(relativeLevel(sp, 20, 2)), 'strong');
  assert.equal(levelWord(relativeLevel(sp, 10, 2)), 'quiet');
  assert.equal(relativeLevel(sp, 10, 1), 0, 'a quieter row at a middle pitch');
  const flat = newSpeed(2);
  addSpeed(flat, 1000, [-50, -50]);
  assert.equal(relativeLevel(flat, 10, 0), 0.5, 'one speed only: nothing to compare with');
});

test('Detectors: the furthest-from-normal rows re-order only when one clearly overtakes another', () => {
  const r = (id, z) => ({ id, z });
  const ids = (rows) => rows.map((x) => x.id);
  assert.deepEqual(ids(stableRows(null, [r('a', 3), r('b', 5), r('c', 4)])), ['b', 'c', 'a'], 'first time: furthest first');
  assert.deepEqual(ids(stableRows(['b', 'c', 'a'], [r('a', 3), r('b', 4), r('c', 4.3)])), ['b', 'c', 'a'], 'a small lead does not re-order');
  assert.deepEqual(ids(stableRows(['b', 'c', 'a'], [r('a', 3), r('b', 4), r('c', 6)])), ['c', 'b', 'a'], 'a clear overtake does');
  assert.deepEqual(ids(stableRows(['b', 'c', 'a'], [r('a', 3), r('b', 4)])), ['b', 'a'], 'a row that no longer qualifies goes');
  const five = ['a', 'b', 'c', 'd', 'e'];
  const now = [r('a', 9), r('b', 8), r('c', 7), r('d', 6), r('e', 3)];
  assert.deepEqual(ids(stableRows(five, [...now, r('f', 3.3)])), five, 'a newcomer just past the last row stays out');
  assert.deepEqual(ids(stableRows(five, [...now, r('f', 8)])), ['a', 'b', 'c', 'f', 'd'], 'a clear newcomer comes in at its place');
  // the passes always end, whatever the order: a reversed list of 20, each clearly apart, sorts out
  const many = Array.from({ length: 20 }, (_, i) => r(`s${i}`, 2 * 1.5 ** i));
  assert.deepEqual(ids(stableRows(many.map((x) => x.id), many, { max: 20 })), ids([...many].reverse()));
});

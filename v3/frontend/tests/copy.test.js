// v4 bugs B4 and B5: the model-vote table and sentence endings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sentence } from '../src/copy/sentence.js';
import { voteTable } from '../src/copy/votes.js';

test('sentence() ends with exactly one full stop', () => {
  assert.equal(sentence('No normal yet for mid band (0 / 10 healthy s)'), 'No normal yet for mid band (0 / 10 healthy s).');
  assert.equal(sentence('No normal yet (0 / 10 healthy s). Normal exists for 2 other bands.'), 'No normal yet (0 / 10 healthy s). Normal exists for 2 other bands.');
  assert.equal(sentence('Stop!'), 'Stop!');
  assert.equal(sentence('Why?'), 'Why?');
  assert.equal(sentence('Wait…'), 'Wait…');
  assert.equal(sentence('trailing space. '), 'trailing space.');
  assert.equal(sentence(''), '');
});

const CLASSES = ['Healthy', 'Misfire', 'Knock / detonation', 'Valve train wear (tappet tick)', 'Accessory bearing fault', 'Belt slip / squeal', 'Imbalance / engine mount'];

test('vote table: classes are rows with full names, models are columns, winner on top', () => {
  const engine = { classes: CLASSES, votes: { 'Fused SVM': [0.01, 0, 0.97, 0.01, 0, 0.01, 0], 'Fused ANN': [0.05, 0.02, 0.9, 0, 0.03, 0, 0] } };
  const t = voteTable(engine);
  assert.deepEqual(t.models, ['Fused SVM', 'Fused ANN']);
  assert.equal(t.rows.length, 7);
  assert.equal(t.rows[0].name, 'Knock');
  assert.deepEqual(t.rows[0].shares, [0.97, 0.9]);
  assert.deepEqual(t.rows[0].top, [true, true]);
  assert.deepEqual(t.rows.map((r) => r.name).sort(), ['Accessory bearing fault', 'Belt slip', 'Healthy', 'Imbalance', 'Knock', 'Misfire', 'Valve train wear']);
  for (let i = 1; i < t.rows.length; i++) assert.ok(t.rows[i - 1].sum >= t.rows[i].sum);
});

test('vote table takes the four clip models when they vote', () => {
  const p = [0.1, 0.8, 0.05, 0.05];
  const t = voteTable({ classes: ['Healthy', 'Misfire', 'Valve train wear (tappet tick)', 'Belt slip / squeal'], votes: { SVM: p, Softmax: p, ANN: p, CNN: [0.6, 0.3, 0.05, 0.05] } });
  assert.equal(t.models.length, 4);
  assert.equal(t.rows[0].name, 'Misfire');
  assert.deepEqual(t.rows[0].top, [true, true, true, false]);
});

import { detectorDetail, detectorSentence } from '../src/copy/detectors.js';
import { contextShort } from '../src/pages/lab/derive.js';

test('spec 5B: the Detectors card says what both detectors mean together, in one live sentence', () => {
  assert.equal(detectorSentence({ fault: 'knock', status: 'warning', anomaly: 2.2, threshold: 3.5 }),
    'Knock confirmed. The sound is still within this car\'s normal range.');
  assert.equal(detectorSentence({ fault: 'misfire', status: 'warning', anomaly: 5, threshold: 3.5 }),
    'Misfire confirmed. The sound is outside this car\'s normal range too.');
  assert.equal(detectorSentence({ fault: 'healthy', status: 'info', anomaly: 4.1, threshold: 3.5 }),
    'Unusual sound for 3 s, but no known fault. That is an advisory.');
  assert.equal(detectorSentence({ fault: 'healthy', status: 'ok', anomaly: 4.1, threshold: 3.5 }), 'Unusual sound, but no known fault yet.');
  assert.equal(detectorSentence({ fault: 'healthy', status: 'ok', anomaly: 1, threshold: 3.5 }), 'Both read normal.');
});

test('Detectors: a confirmed fault under the deviation line, with signals far off in the Why? list, says both', () => {
  const k = { fault: 'knock', status: 'warning', anomaly: 1.7, threshold: 3.5 };
  assert.equal(detectorSentence(k, { far: 'above' }), 'Knock confirmed. A few signals are well above normal.');
  assert.equal(detectorSentence(k, { far: 'below' }), 'Knock confirmed. A few signals are well below normal.');
  assert.equal(detectorDetail(k, { far: 'above' }),
    'Overall the sound is still inside this car\'s normal range (deviation 1.7, under its 3.5 line). Why? shows the signals that are furthest from normal.',
    'the overall picture goes in the hover');
  assert.equal(detectorDetail(k, { far: null }), null, 'no far rows: no hover');
  assert.equal(detectorDetail({ ...k, anomaly: 5 }, { far: 'above' }), null, 'over the line: no hover');
  assert.equal(detectorDetail({ fault: 'healthy', status: 'ok', anomaly: 1, threshold: 3.5 }, { far: 'above' }), null);
  assert.equal(detectorSentence(k, { far: null }), 'Knock confirmed. The sound is still within this car\'s normal range.');
  assert.equal(detectorSentence({ ...k, anomaly: 5 }, { far: 'above' }), 'Knock confirmed. The sound is outside this car\'s normal range too.',
    'over the line: the far rows add nothing');
  assert.equal(detectorSentence({ fault: 'healthy', status: 'ok', anomaly: 1, threshold: 3.5 }, { far: 'above' }), 'Both read normal.',
    'only a confirmed fault takes the new wording');
});

test('spec 5B: the engine state in the header is short', () => {
  assert.equal(contextShort('warm_mid'), 'Warm engine · 1,800–2,600 rpm');
  assert.equal(contextShort('cold_idle'), 'Cold engine · under 1,000 rpm');
});

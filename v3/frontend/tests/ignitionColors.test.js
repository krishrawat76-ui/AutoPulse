// Spec 5A §5: the lamp colours follow the cockpit's severity rung; amber for warning and moderate, red only for critical.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ignitionColors } from '../src/intro/ignition/colors.js';

test('each rung gets the spec 5A colours and the ladder headline as its word', () => {
  assert.deepEqual([ignitionColors('none').tube, ignitionColors('none').word], ['#E6EEFF', 'All systems normal']);
  assert.deepEqual([ignitionColors('advisory').bloom, ignitionColors('advisory').word], ['#8461FF', 'Unusual noise']);
  assert.deepEqual([ignitionColors('warning').tube, ignitionColors('warning').word], ['#FFE24A', 'Service required']);
  assert.deepEqual([ignitionColors('critical').core, ignitionColors('critical').word], ['#FFD9D2', 'Stop safely']);
});

test('moderate (knock, misfire) is amber, not red; unknown falls back to none', () => {
  const m = ignitionColors('moderate');
  assert.equal(m.tube, '#FFE24A');
  assert.equal(m.word, 'Drive moderately');
  assert.notEqual(m.tube, ignitionColors('critical').tube);
  assert.equal(ignitionColors(undefined).tube, '#E6EEFF');
});

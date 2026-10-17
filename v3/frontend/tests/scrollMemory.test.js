// v4 bug B1: each tab keeps its own scroll position in the shared scroll container.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createScrollMemory } from '../src/lib/scrollMemory.js';

test('a tab opens at the top the first time, and where it was left after that', () => {
  const m = createScrollMemory();
  assert.equal(m.get('drive'), 0);
  m.save('signatures', 1834.6);
  m.save('drive', 0);
  assert.equal(m.get('signatures'), 1835);
  assert.equal(m.get('drive'), 0);
  m.save('signatures', -20);                    // overscroll never restores below the top
  assert.equal(m.get('signatures'), 0);
  m.forget('signatures');
  assert.equal(m.get('signatures'), 0);
});

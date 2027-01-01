import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KNOBS, valuesOf } from './knobs.js';

test('what was kept counts only where a knob allows it', () => {
  const cut = { id: 'cut', start: 'mixed', options: [{ id: 'mixed' }, { id: 'step' }] }, start = valuesOf([...KNOBS, cut]);
  assert.deepEqual(valuesOf([...KNOBS, cut], null), start);
  assert.deepEqual(valuesOf([...KNOBS, cut], { speed: 2, bend: 99, hue: '5', cut: 'step', gone: 1 }), { ...start, speed: 2, cut: 'step' });
  assert.equal(valuesOf([cut], { cut: 'round' }).cut, 'mixed');
});

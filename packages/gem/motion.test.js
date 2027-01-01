import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeParams, frameState } from './gem-renderer.js';

test('lights turn around the view axis in studio, the lights of the smooth stones and sparkle, around the vertical axis where there is a horizon', () => {
  for (const env of ['studio', 'window', 'haze', 'glint', 'arcs', 'sparkle']) for (const [anim, sign] of [['lights', 1], ['both', -1]]) {
    const f = frameState(normalizeParams({ env, anim }), 0.25);
    assert.deepEqual([f.envRoll, f.envSpin], [sign * 90, 0], `${env} ${anim}`);
  }
  for (const env of ['custom', 'soft', 'rings']) for (const [anim, sign] of [['lights', 1], ['both', -1]]) {
    const f = frameState(normalizeParams({ env, anim }), 0.25);
    assert.deepEqual([f.envRoll, f.envSpin], [0, sign * 90], `${env} ${anim}`);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS } from './gem-renderer.js';
import { ACCURACY } from './accuracy.js';

// Whether the params still equal today's defaults is not checked: a record that went stale is a state the app shows.
test('every gem has a color difference, a FLIP mean and the params it was measured at', () => {
  assert.deepEqual(Object.keys(ACCURACY).sort(), Object.keys(MATERIALS).sort());
  for (const [gem, { deltaE, flip, params }] of Object.entries(ACCURACY)) {
    assert.ok(flip > 0 && flip < 1, `${gem} ${flip}`);
    assert.ok(deltaE > 0 && deltaE < 100, `${gem} ${deltaE}`);
    for (const k of ['cut', 'ior', 'disp', 'color', 'color2', 'dens', 'fluor', 'silk', 'milk', 'mottle', 'patch', 'bubbles', 'bounces', 'spec']) assert.ok(k in params, `${gem} ${k}`);
  }
});

// The table of an opal's flakes: Node only, no WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, normalizeParams } from './gem-renderer.js';
import { FLAKES, flakesOf } from './flakes.js';

test('met head-on, every kind of flake mirrors visible light, and no kind is dimmer than a mirror', () => {
  for (const [kind, { from, to, gain }] of Object.entries(FLAKES)) assert.ok(from >= 400 && to <= 730 && from < to && gain >= 1, kind);
});

test('the opals have flakes of the table, each its own, and an unknown kind falls back to the usual one', () => {
  const [white, black] = [MATERIALS.opal, MATERIALS.blackOpal].map(m => flakesOf(normalizeParams(m)));
  assert.equal(white, FLAKES.fine);
  assert.equal(black, FLAKES.flame);
  assert.equal(flakesOf(normalizeParams({ flakes: 'none of these' })), FLAKES.fine);
});

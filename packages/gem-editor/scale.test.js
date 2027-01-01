import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGeometry, normalizeParams } from '../gem/gem-renderer.js';
import { camera } from '../gem/optics.js';
import { scaleLine } from './scale.js';
import { usual } from './shows.js';

test('the scale line is as long as that many mm are at the thing, in a picture of either kind of view', () => {
  for (const more of [{}, { persp: false }, { fov: 60, pad: 0 }, { pad: 1.2 }]) {
    const p = normalizeParams({ ...usual('goldBar'), ...more }), { radius } = buildGeometry(p), cam = camera(p, radius);
    // half the picture's side at the thing, in the lengths of its shape, of which the thing's `mm` are two radii
    const half = cam.persp ? cam.camD * cam.view : cam.view, line = scaleLine(p);
    assert.ok(Math.abs(line.share - line.mm / (half * p.mm / radius)) < 1e-9, JSON.stringify(more));
  }
});

test('the line stands for 1, 10 or 100 mm, the longest that fits two fifths of the side: a digit more for the bar than for a gem', () => {
  const gem = scaleLine(normalizeParams(usual('diamond'))), bar = scaleLine(normalizeParams(usual('goldBar')));
  assert.deepEqual([gem.mm, bar.mm], [10, 100]);
  for (const mm of [0.3, 1, 4, 9, 37, 262, 300]) for (const pad of [-0.25, 0.32, 1.5]) {
    const line = scaleLine(normalizeParams({ mm, pad }));
    assert.ok(Number.isInteger(Math.round(Math.log10(line.mm) * 1e9) / 1e9) && line.share <= 0.4 + 1e-9 && line.share > 0.04 - 1e-9, `${mm} mm, pad ${pad}: ${JSON.stringify(line)}`);
  }
});

test('there is no line when the params do not tell how large the thing is', () => {
  assert.equal(scaleLine(normalizeParams({})), null);
  assert.equal(scaleLine(normalizeParams({ mm: -3 })), null);
});

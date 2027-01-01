// Where the bubbles of buildGeometry() are: Node only, no WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGeometry, normalizeParams } from './gem-renderer.js';

const SHAPES = [
  { cut: 'cabochon' }, { cut: 'cabochon', aspect: 1.3 }, { cut: 'cabochon', aspect: 2.2 }, { cut: 'brilliant' }, { cut: 'brilliant', aspect: 2.2 }, { cut: 'step' },
  { cut: 'crystal' }, { cut: 'crystal', sides: 3, len: 0.4, cRad: 0.2, term: 20 }, { cut: 'octa' }, { cut: 'shard' }, { cut: 'shard', shardN: 3, shardT: 0.05 }
];
const bubblesOf = (shape, bubbles) => buildGeometry(normalizeParams({ ...shape, bubbles }));

/** Points all over the surface of a bubble. */
function surface({ center, radius, axis, flat }) {
  const N = 400, out = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), f = i * Math.PI * (3 - Math.sqrt(5)), v = [r * Math.cos(f), y, r * Math.sin(f)];
    const along = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2];
    out.push(v.map((x, k) => center[k] + radius * (x + axis[k] * along * (flat - 1))));
  }
  return out;
}

test('1 to 12 bubbles stay inside the stone and apart from each other, in every cut', () => {
  for (const shape of SHAPES) for (let n = 1; n <= 12; n++) {
    const { planes, count, dome, bubbles } = bubblesOf(shape, n), name = `${JSON.stringify(shape)}, ${n} bubbles`;
    assert.equal(bubbles.length, n, name);
    bubbles.forEach((b, i) => {
      assert.ok(b.radius > 0.001 && Math.abs(Math.hypot(...b.axis) - 1) < 1e-9, name);
      for (const x of surface(b)) {
        for (let k = 0; k < count; k++) assert.ok(planes[k * 4] * x[0] + planes[k * 4 + 1] * x[1] + planes[k * 4 + 2] * x[2] < planes[k * 4 + 3], `${name}: ${i} is out of plane ${k}`);
        if (dome) assert.ok(Math.hypot(...x.map((v, k) => (v - dome.center[k]) / dome.axes[k])) < 1, `${name}: ${i} is out of the dome`);
      }
      // the ball around a disc is kept free, so the balls being apart is enough
      for (const c of bubbles.slice(0, i)) assert.ok(Math.hypot(...b.center.map((v, k) => v - c.center[k])) > b.radius + c.radius, `${name}: ${i} touches another`);
    });
  }
});

test('adding a bubble leaves the ones before it where they are, and round ones and discs are mixed', () => {
  for (const shape of SHAPES) {
    const all = bubblesOf(shape, 12).bubbles;
    for (let n = 0; n < 12; n++) assert.deepEqual(bubblesOf(shape, n).bubbles, all.slice(0, n));
    assert.deepEqual([...new Set(all.slice(0, 2).map(b => b.flat < 1))], [false, true]);
  }
});

test('a number of bubbles out of range or between two is brought to the nearest that can be', () => {
  for (const [given, n] of [[-3, 0], [2.4, 2], [99, 12]]) assert.equal(bubblesOf({}, given).bubbles.length, n);
});

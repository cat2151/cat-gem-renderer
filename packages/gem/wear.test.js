// Where the longer scratches of a weathered metal lie: Node only, no WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGeometry, normalizeParams } from './gem-renderer.js';
import { SCARS, scarsOn, scarUniforms } from './wear.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const geo = over => buildGeometry(normalizeParams({ cut: 'bar', ...over }));
const planes = g => Array.from({ length: g.count }, (_, i) => Array.from(g.planes.subarray(i * 4, i * 4 + 4)));

test('the scratches of a bar are the same every time, and each lies in one face from end to end', () => {
  for (const over of [{}, { bLean: -14 }, { bLen: 1, bHigh: 1.5 }, { bEdge: 0 }]) {
    const g = geo(over), L = planes(g), scars = scarsOn(g), name = JSON.stringify(over);
    assert.deepEqual(scarsOn(g), scars, name);
    assert.ok(scars.length > SCARS / 2 && scars.length <= SCARS, `${name}: ${scars.length} scratches`);
    for (const { at, radius, across, width } of scars) {
      const depths = L.map(q => q[3] - dot(q, at)), face = L[depths.indexOf(Math.min(...depths))];
      assert.ok(Math.abs(Math.min(...depths)) < 1e-9, `${name}: the middle is ${Math.min(...depths)} under its face`);
      // the planes come as 32-bit numbers: their normals are of length 1 to 7 digits
      assert.ok(Math.abs(Math.hypot(...across) - 1) < 1e-6 && Math.abs(dot(across, face)) < 1e-9, `${name}: across ${across} lies in the face`);
      assert.ok(radius > 0 && width > 0 && width < radius);
      const way = cross(across, face);
      for (const side of [-1, 1]) {
        const end = at.map((v, i) => v + way[i] * side * radius);
        // an end is tried a little under its face, so it may lie that little past the edge of it
        assert.ok(L.every(q => q[3] - dot(q, end) > -1e-3), `${name}: an end at ${end} is off the bar`);
      }
    }
  }
});

test('a rounded solid has scratches too', () => {
  const scars = scarsOn(buildGeometry(normalizeParams({ cut: 'cabochon' })));
  assert.ok(scars.length > 0 && scars.length <= SCARS, String(scars.length));
});

test('the more weathered the metal, the more of its scratches show and the wider they are, and the shader is never given an empty list', () => {
  const scars = scarsOn(geo({}));
  const none = scarUniforms(scars, 0), some = scarUniforms(scars, 0.5), all = scarUniforms(scars, 1);
  assert.equal(none.uScars, 0);
  assert.ok(none.uScarAt.length >= 4 && none.uScarTo.length >= 4);
  assert.ok(some.uScars > 0 && some.uScars < all.uScars, `${some.uScars} of ${all.uScars}`);
  assert.equal(all.uScars, scars.length);
  for (const u of [some, all]) assert.ok(u.uScarAt.length === 4 * u.uScars && u.uScarTo.length === 4 * u.uScars);
  // the first scratch that shows at 0.5 is wider at 1, where it has its full width
  const first = scars.findIndex(s => s.from < 0.5), shown = scars.filter(s => s.from < 0.5).indexOf(scars[first]);
  assert.ok(some.uScarTo[shown * 4 + 3] <= all.uScarTo[first * 4 + 3] && Math.abs(all.uScarTo[first * 4 + 3] - scars[first].width) < 1e-12);
});

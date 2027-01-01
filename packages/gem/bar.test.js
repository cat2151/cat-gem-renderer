// The bar cut (a cast bar of metal) as geometry: Node only, no WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { METALWORK, buildGeometry, normalizeParams } from './gem-renderer.js';

const geo = over => buildGeometry(normalizeParams({ cut: 'bar', ...over }));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plane = (g, i) => Array.from(g.planes.subarray(i * 4, i * 4 + 4));

// The length (along x) and the width (along z) of the bar's face at the height y, before its edges are rounded.
function faceAt(g, y) {
  const reach = u => { let d = Infinity; for (let i = 2; i < g.count; i++) { const q = plane(g, i), dn = dot(q, u); if (dn > 1e-9) d = Math.min(d, (q[3] - q[1] * y) / dn); } return d; };
  return [reach([1, 0, 0]) + reach([-1, 0, 0]), reach([0, 0, 1]) + reach([0, 0, -1])];
}
const high = g => plane(g, 0)[3] + plane(g, 1)[3];

test('a bar has a top, a base, two sides and two ends, and is as long, wide and high as it is said to be', () => {
  for (const [bLen, bHigh] of [[3.57, 0.5], [1, 1], [6, 0.1]]) {
    const g = geo({ bLen, bHigh, bLean: 0 }), [length, width] = faceAt(g, 0);
    assert.equal(g.count, 6);
    assert.ok(Math.abs(length - bLen) < 1e-6 && Math.abs(width - 1) < 1e-6 && Math.abs(high(g) - bHigh) < 1e-6, `${bLen} ${bHigh}: ${length} ${width} ${high(g)}`);
  }
});

test('the sides lean inwards to a narrower top, or outwards to a wider one, by the same angle at the sides and the ends', () => {
  for (const bLean of [14, -14, 5, -25]) {
    const g = geo({ bLean }), h = plane(g, 0)[3], top = faceAt(g, h), base = faceAt(g, -plane(g, 1)[3]);
    for (const k of [0, 1]) {
      assert.ok(bLean > 0 ? top[k] < base[k] : top[k] > base[k], `${bLean}: top ${top}, base ${base}`);
      assert.ok(Math.abs(Math.abs(top[k] - base[k]) / 2 / high(g) - Math.tan(Math.abs(bLean) * Math.PI / 180)) < 1e-6, `${bLean}: the slope`);
    }
    assert.ok(Math.abs(Math.max(top[0], base[0]) - 3.57) < 1e-6 && Math.abs(Math.max(top[1], base[1]) - 1) < 1e-6, `${bLean}: the wider face has the length and the width`);
  }
});

test('however far the sides are said to lean, a face is left at the narrow end', () => {
  for (const bLean of [80, -80]) for (const bHigh of [0.5, 3]) {
    const g = geo({ bLean, bHigh }), h = bLean > 0 ? plane(g, 0)[3] : -plane(g, 1)[3], [length, width] = faceAt(g, h);
    assert.ok(width > 0.2 && length > width, `${bLean} ${bHigh}: ${length} × ${width}`);
  }
});

test('the rounding of the edges is no wider than the bar can bear, and none at 0', () => {
  assert.equal(geo({ bEdge: 0 }).round.radius, 0);
  assert.ok(Math.abs(geo({ bEdge: 0.045 }).round.radius - 0.045) < 1e-9);
  for (const over of [{ bEdge: 5 }, { bEdge: 5, bHigh: 0.1 }, { bEdge: 5, bLean: 80, bHigh: 3 }]) {
    const g = geo(over), { radius } = g.round, h = plane(g, 0)[3], top = faceAt(g, h), base = faceAt(g, -plane(g, 1)[3]);
    assert.ok(radius > 0 && radius < high(g) / 2 && radius < Math.min(top[1], base[1]) / 2, `${JSON.stringify(over)}: ${radius}`);
  }
});

test('the twelve edges that the rounding lies along are inside the bar by its radius, and the flat part of the top is between them', () => {
  for (const over of [{}, { bLean: -14 }, { bLean: 0, bEdge: 0.2 }, { bLen: 1, bHigh: 1.5 }]) {
    const g = geo(over), { radius, edges, top } = g.round;
    assert.equal(edges.length, 12);
    for (const edge of edges) for (const end of edge) {
      const depths = Array.from({ length: 6 }, (_, i) => plane(g, i)[3] - dot(plane(g, i), end)).sort((a, b) => a - b);
      // a corner of the inner bar: as deep as the radius under three faces, deeper under the others
      for (const d of depths.slice(0, 3)) assert.ok(Math.abs(d - radius) < 1e-6, `${JSON.stringify(over)}: ${depths}`);
      assert.ok(depths[3] > radius + 1e-3);
    }
    const ends = new Set(edges.flat().map(end => end.map(v => v.toFixed(6)).join()));
    assert.equal(ends.size, 8, 'the edges share the eight corners');
    const upper = [...ends].map(s => s.split(',').map(Number)).filter(end => end[1] > 0);
    for (const end of upper) assert.ok(Math.abs(Math.abs(end[0] - top[0]) - top[2]) < 1e-6 && Math.abs(Math.abs(end[2] - top[1]) - top[3]) < 1e-6, `${JSON.stringify(over)}: the flat top ${top} ends above the corner ${end}`);
  }
});

test('only a bar has rounding', () => {
  for (const cut of ['brilliant', 'step', 'crystal', 'octa', 'shard', 'cabochon']) assert.equal(buildGeometry(normalizeParams({ cut })).round, null, cut);
});

test('the gold bar has the proportions of a bar of the London market, and stays in the picture as it turns', () => {
  const { label, ...bar } = METALWORK.goldBar, p = normalizeParams(bar), g = buildGeometry(p);
  assert.equal(label, 'Gold bar');
  // 250 × 70 × 35 mm, the wider face 1 across
  assert.ok(Math.abs(p.bLen - 250 / 70) < 0.005 && p.bHigh === 0.5);
  assert.ok(Math.abs(p.bLean) >= 5 && Math.abs(p.bLean) <= 25, 'the slope of the sides that the market allows');
  const corner = Math.hypot(p.bLen / 2, 0.5, p.bHigh / 2);
  assert.ok(g.radius >= corner * 0.999 && g.radius < corner * 1.05, `${g.radius} around a corner at ${corner}`);
});

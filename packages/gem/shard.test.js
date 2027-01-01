// The shard cut (a piece of coloured plate glass) as geometry: Node only, no WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGeometry, normalizeParams, MAX_PLANES } from './gem-renderer.js';

const geo = over => buildGeometry(normalizeParams({ cut: 'shard', ...over }));
const planes = g => Array.from(g.planes.subarray(0, g.count * 4));

// Extent of the solid along a unit direction u, from its centre (the support function of the half-spaces).
function extent(g, u) {
  let d = Infinity;
  for (let i = 0; i < g.count; i++) {
    const q = g.planes.subarray(i * 4, i * 4 + 4), dn = q[0] * u[0] + q[1] * u[1] + q[2] * u[2];
    if (dn > 1e-6) d = Math.min(d, q[3] / dn);
  }
  return d;
}

test('a shard has shardN side faces plus the two faces of the plate', () => {
  for (const shardN of [3, 6, 12]) {
    const g = geo({ shardN });
    assert.equal(g.count, shardN + 2);
    assert.ok(g.count <= MAX_PLANES);
  }
});

test('the same seed gives the same shard, another seed another one', () => {
  assert.deepEqual(planes(geo({ shardSeed: 4 })), planes(geo({ shardSeed: 4 })));
  assert.notDeepEqual(planes(geo({ shardSeed: 4 })), planes(geo({ shardSeed: 5 })));
});

test('a shard is a plate: thinner along y than across', () => {
  for (const shardSeed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const g = geo({ shardSeed }), thick = extent(g, [0, 1, 0]) + extent(g, [0, -1, 0]);
    let across = Infinity;
    for (let k = 0; k < 36; k++) { const f = k * Math.PI / 18, u = [Math.cos(f), 0, Math.sin(f)]; across = Math.min(across, extent(g, u) + extent(g, u.map(v => -v))); }
    assert.ok(Number.isFinite(across) && thick < across, `seed ${shardSeed}: thickness ${thick}, narrowest width ${across}`);
  }
});

test('building a shard takes no longer than a crystal', t => {
  const time = cut => {
    const p = normalizeParams({ cut });
    for (let i = 0; i < 20; i++) buildGeometry(p);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) buildGeometry(p);
    return (performance.now() - t0) / 200;
  };
  time('shard'); time('crystal');                  // warm up both before comparing
  // taken in turn, and the fastest of each: other work on the machine only ever adds time
  let s = Infinity, c = Infinity;
  for (let round = 0; round < 7; round++) { s = Math.min(s, time('shard')); c = Math.min(c, time('crystal')); }
  t.diagnostic(`buildGeometry: shard ${s.toFixed(3)} ms, crystal ${c.toFixed(3)} ms`);
  assert.ok(s <= c * 1.5, `shard ${s} ms, crystal ${c} ms`);
});

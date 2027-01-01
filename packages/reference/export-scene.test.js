import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeParams, buildGeometry, parseHDR } from '../gem/gem-renderer.js';
import { meshFromPlanes, meshFromDome, toPLY, toHDR, exportScene } from './export-scene.mjs';

const EX = join(dirname(fileURLToPath(import.meta.url)), '..', 'gem', 'examples');
const cases = [
  ...readdirSync(EX).filter(f => f.endsWith('.json')).map(f => [f, JSON.parse(readFileSync(join(EX, f), 'utf8'))]),
  ...['brilliant', 'step', 'crystal', 'octa', 'shard'].map(cut => ['cut ' + cut, { cut }]),
  ['crystal single', { cut: 'crystal', dbl: false }]
];

const readPLY = text => {
  const lines = text.trim().split('\n'), end = lines.indexOf('end_header');
  const nv = +lines.find(l => l.startsWith('element vertex')).split(' ')[2];
  const verts = lines.slice(end + 1, end + 1 + nv).map(l => l.split(' ').map(Number));
  const tris = lines.slice(end + 1 + nv).map(l => l.split(' ').slice(1).map(Number));
  return { verts, tris };
};

for (const [name, raw] of cases) {
  test(`mesh of ${name}`, () => {
    const p = normalizeParams(raw), geo = buildGeometry(p), mesh = meshFromPlanes(geo.planes, geo.count);
    const ply = readPLY(toPLY(mesh));
    // every vertex, as written, lies inside every half-space
    for (const v of ply.verts) for (let i = 0; i < geo.count; i++) {
      const q = geo.planes.subarray(i * 4, i * 4 + 4);
      assert.ok(q[0] * v[0] + q[1] * v[1] + q[2] * v[2] <= q[3] + 1e-5, `vertex ${v} outside plane ${i}`);
    }
    // faces are polygons, every edge is shared by exactly two faces, and V - E + F = 2
    const edges = new Map();
    for (const f of mesh.faces) {
      assert.ok(f.verts.length >= 3);
      f.verts.forEach((a, k) => { const b = f.verts[(k + 1) % f.verts.length], key = a < b ? `${a},${b}` : `${b},${a}`; edges.set(key, (edges.get(key) ?? 0) + 1); });
    }
    for (const [e, n] of edges) assert.equal(n, 2, `edge ${e} is in ${n} faces`);
    assert.equal(mesh.verts.length - edges.size + mesh.faces.length, 2);
    // the triangles wind outward: each one's normal points away from the centre (the origin)
    for (const [a, b, c] of ply.tris) {
      const A = ply.verts[a], u = [0, 1, 2].map(i => ply.verts[b][i] - A[i]), w = [0, 1, 2].map(i => ply.verts[c][i] - A[i]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      assert.ok(n[0] * A[0] + n[1] * A[1] + n[2] * A[2] > 0, `triangle ${a} ${b} ${c} winds inward`);
    }
    // Seen from the centre, each vertex is where buildGeometry's distance along that direction ends (the nearest
    // plane the direction leaves through), so the mesh is as far out as the core's shape in every vertex direction.
    for (const v of ply.verts) {
      const l = Math.hypot(...v), u = v.map(x => x / l);
      let d = Infinity;
      for (let i = 0; i < geo.count; i++) { const q = geo.planes.subarray(i * 4, i * 4 + 4), dn = q[0] * u[0] + q[1] * u[1] + q[2] * u[2]; if (dn > 1e-6) d = Math.min(d, q[3] / dn); }
      assert.ok(Math.abs(d - l) < 1e-5, `vertex at ${l} but the planes end at ${d}`);
    }
    // buildGeometry's radius holds every vertex and is at most 3% larger than needed
    const r = Math.max(...ply.verts.map(v => Math.hypot(...v)));
    assert.ok(r >= geo.radius / 1.03 - 1e-5, `mesh radius ${r}, bounding radius ${geo.radius}`);
    assert.ok(r < geo.radius, `mesh radius ${r} outside the bounding radius ${geo.radius}`);
  });
}

for (const aspect of [0.8, 1, 1.3, 2.2]) test(`mesh of a cabochon, aspect ${aspect}`, () => {
  const { dome, planes, count, radius } = buildGeometry(normalizeParams({ cut: 'cabochon', aspect })), base = planes[3];
  assert.deepEqual([count, ...planes.slice(0, 3)], [1, 0, -1, 0]);
  const { mesh, scene } = exportScene(normalizeParams({ cut: 'cabochon', aspect })), rows = readPLY(toPLY(meshFromDome(dome)));
  assert.equal(scene.smooth, true);
  assert.equal(mesh.verts.length, rows.verts.length);
  const onDome = x => Math.abs(Math.hypot(...x.map((v, i) => (v - dome.center[i]) / dome.axes[i])) - 1);
  const edges = new Map(), key = x => x.slice(0, 3).join();
  let flat = 0, widest = 0;
  for (const v of rows.verts) {
    const x = v.slice(0, 3), n = v.slice(3);
    assert.ok(onDome(x) < 1e-6 && x[1] >= -base - 1e-6, `${x}`);
    assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6);
    // the normals of the dome never point down, and those of the base only do
    if (n[1] < -0.5) { flat++; assert.deepEqual(n, [0, -1, 0]); assert.ok(Math.abs(x[1] + base) < 1e-6); } else assert.ok(n[1] >= 0);
    widest = Math.max(widest, Math.hypot(...x));
  }
  assert.ok(flat > 100);
  assert.ok(widest < radius && widest > radius / 1.002, `${widest} ${radius}`);
  // closed: each edge is passed once in each direction; and every triangle looks outward, as its corners' normals do
  for (const tri of rows.tris) {
    const [a, b, c] = tri.map(i => rows.verts[i]), u = [0, 1, 2].map(i => b[i] - a[i]), w = [0, 1, 2].map(i => c[i] - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    for (const v of [a, b, c]) assert.ok((n[0] * v[3] + n[1] * v[4] + n[2] * v[5]) / l > 0.99);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = `${key(p)}|${key(q)}`; edges.set(k, (edges.get(k) ?? 0) + 1); }
  }
  for (const [k, n] of edges) { assert.equal(n, 1, k); assert.ok(edges.has(k.split('|').reverse().join('|')), k); }
});

test('the bubbles are closed surfaces in the mesh that look into the bubbles, in every cut', () => {
  for (const cut of ['cabochon', 'step']) {
    const p = normalizeParams({ cut, bubbles: 5 }), { mesh, scene } = exportScene(p), geo = buildGeometry(p);
    const { verts, tris } = readPLY(toPLY(mesh)), solid = readPLY(toPLY(exportScene({ ...p, bubbles: 0 }).mesh)).tris.length;
    assert.equal(scene.smooth, true);
    const at = i => verts[i].slice(0, 3), minus = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const edges = new Map(), volume = geo.bubbles.map(() => 0);
    tris.forEach((tri, k) => {
      const [a, b, c] = tri.map(at), u = minus(b, a), w = minus(c, a);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
      for (const i of tri) assert.ok(dot(n, verts[i].slice(3)) / l > 0.8, `${cut}: triangle ${k} is turned against its normals`);
      if (k < solid) return;
      const bubble = Math.floor((k - solid) / ((tris.length - solid) / geo.bubbles.length)), from = geo.bubbles[bubble].center;
      volume[bubble] += dot(minus(a, from), n) / 6;
      for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const key = `${tri[i]},${tri[j]}`; edges.set(key, (edges.get(key) ?? 0) + 1); }
    });
    for (const [key, n] of edges) { assert.equal(n, 1); assert.ok(edges.has(key.split(',').reverse().join())); }
    geo.bubbles.forEach(({ radius, flat }, i) => assert.ok(Math.abs(volume[i] / (-4 / 3 * Math.PI * radius ** 3 * flat) - 1) < 0.01, `${cut}: bubble ${i}`));
  }
});

test('only a cabochon asks the reference for smooth normals', () => {
  for (const cut of ['brilliant', 'step', 'crystal', 'octa', 'shard']) assert.equal(exportScene(normalizeParams({ cut })).scene.smooth, false, cut);
});

test('the bounding radius holds the sharp corners of every shard', () => {
  for (const shardN of [3, 6, 12]) for (let shardSeed = 1; shardSeed <= 99; shardSeed++) {
    const geo = buildGeometry(normalizeParams({ cut: 'shard', shardN, shardSeed }));
    const r = Math.max(...meshFromPlanes(geo.planes, geo.count).verts.map(v => Math.hypot(...v)));
    assert.ok(r < geo.radius && r >= geo.radius / 1.03 - 1e-5, `sides ${shardN} seed ${shardSeed}: mesh radius ${r}, bounding radius ${geo.radius}`);
  }
});

// The core finds the farthest corner on its own; where that sets the radius, it must be the mesh's.
test('the radius of a sharp crystal is its farthest vertex × 1.001', () => {
  for (const term of [40, 50, 60, 70, 80]) {
    const geo = buildGeometry(normalizeParams({ cut: 'crystal', term }));
    const r = Math.max(...meshFromPlanes(geo.planes, geo.count).verts.map(v => Math.hypot(...v)));
    assert.ok(Math.abs(geo.radius / (r * 1.001) - 1) < 1e-5, `term ${term}: ${geo.radius} against ${r * 1.001}`);
  }
});

test('env.hdr reads back through parseHDR within RGBE precision', () => {
  const { env } = exportScene(normalizeParams({ env: 'sparkle' }));
  const back = parseHDR(Uint8Array.from(toHDR(env)).buffer);
  assert.equal(back.width, env.width); assert.equal(back.height, env.height);
  for (let i = 0; i < env.data.length; i += 4) {
    const m = Math.max(env.data[i], env.data[i + 1], env.data[i + 2]);
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(back.data[i + c] - env.data[i + c]) <= m / 128 + 1e-30, `pixel ${i / 4} channel ${c}`);
  }
});

test('custom environments are refused', () => {
  assert.throws(() => exportScene(normalizeParams({ env: 'custom' })), /custom/);
});

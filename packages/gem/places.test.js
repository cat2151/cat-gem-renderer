import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GEM_CUT, GEM_PLACE, MATERIALS, SUBJECTS, PLACES, buildGeometry, normalizeParams, onTable, placeReady, viewIn } from './gem-renderer.js';
import { sceneryOf, stage, unitOf } from './places.js';
import { mm } from './optics.js';

const paramsOf = gem => { const { label, ...m } = MATERIALS[gem]; return normalizeParams({ ...m, ...GEM_CUT[gem], ...GEM_PLACE[gem] }); };

test('every gem has a place, and every place has gems', () => {
  assert.deepEqual(Object.keys(GEM_PLACE).sort(), Object.keys(SUBJECTS).sort());
  const gems = {};
  for (const { bg } of Object.values(GEM_PLACE)) gems[bg] = (gems[bg] ?? 0) + 1;
  for (const place of Object.keys(PLACES)) assert.ok(gems[place] >= 2, place);
});

test('light through the base goes only to cloudy gems, which alone show it', () => {
  for (const [gem, { under = 0 }] of Object.entries(GEM_PLACE)) if (under > 0) assert.ok(MATERIALS[gem].milk > 0, gem);
});

test('on a table no point of a gem is under the floor, and it lies on its nearest lower face, where it cannot tip', () => {
  for (const gem of Object.keys(MATERIALS)) for (const bg of Object.keys(PLACES).filter(onTable)) {
    const p = normalizeParams({ ...paramsOf(gem), bg, ...viewIn(bg) }), geo = buildGeometry(p), { M, V, floor } = stage(p, geo, 0.3);
    const down = [-V[1], -V[4], -V[7]], d = [0, 1, 2].map(j => M[j] * down[0] + M[3 + j] * down[1] + M[6 + j] * down[2]);
    const at = Array.from({ length: geo.count }, (_, i) => i).filter(i => [0, 1, 2].every(k => Math.abs(geo.planes[i * 4 + k] - d[k]) < 1e-4));
    assert.equal(at.length, 1, `${gem} in ${bg}: one face looks straight down`);
    const high = geo.planes[at[0] * 4 + 3];
    assert.ok(Math.abs(high + floor * unitOf(p, geo)) < 1e-5, `${gem} in ${bg}: it touches the floor`);
    for (let i = 0; i < geo.count; i++) if (geo.planes[i * 4 + 1] < 1e-3) assert.ok(geo.planes[i * 4 + 3] >= high - 1e-5, `${gem}: no lower face is nearer`);
  }
});

test('`facing` turns a gem about the upright where it lies on its table, by that angle; the place, the view and the floor stay', () => {
  const across = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  for (const gem of ['diamond', 'goldBar']) for (const bg of Object.keys(PLACES).filter(onTable)) {
    const { label, ...own } = SUBJECTS[gem], p = normalizeParams({ ...own, ...GEM_CUT[gem], bg, ...viewIn(bg) }), geo = buildGeometry(p), lies = stage(p, geo, 0.3);
    for (const facing of [90, 180]) {
      const turned = stage({ ...p, facing }, geo, 0.3), R = mm(turned.M, across(lies.M)), up = [lies.V[1], lies.V[4], lies.V[7]];
      assert.deepEqual([turned.V, turned.E, turned.floor], [lies.V, lies.E, lies.floor], `${gem} in ${bg}`);
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(R[i * 3] * up[0] + R[i * 3 + 1] * up[1] + R[i * 3 + 2] * up[2] - up[i]) < 1e-9, `${gem} in ${bg}: the upright stays`);
      assert.ok(Math.abs(R[0] + R[4] + R[8] - (1 + 2 * Math.cos(facing * Math.PI / 180))) < 1e-9, `${gem} in ${bg}: by ${facing} degrees`);
    }
  }
});

test('a place with photographs asks to be loaded, the drawn ones are ready', () => {
  assert.equal(placeReady('salon'), false);
  assert.throws(() => sceneryOf('salon'), /loadPlace/);
  for (const bg of ['transparent', 'color', 'env', 'room', 'check']) assert.equal(placeReady(bg), true, bg);
  assert.ok(sceneryOf('check').env.data.every(v => Number.isFinite(v) && v >= 0));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyOf, contentsOf, GEMS, GLASS, isOpal, PALETTE, recut, SEED, seen, SHARDS, sceneOf, stoneLooks, stoneParams, stoneRadii } from './scene.js';
import { STARTS, valuesOf } from './knobs.js';
import { HUES, KINDS, pieceBody, pieceLook, TINY } from './pieces.js';
import { GEM_CUT, MATERIALS } from '../gem/gem-renderer.js';

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

test('the radii have the mean and the spread of their knobs, and would cover the share Density of a plane', () => {
  for (const size of [0.05, 0.11, 0.17, 0.35]) for (const variation of [0, 0.4, 1]) for (const density of [0.4, 0.94, 1]) {
    const r = stoneRadii({ density, size, variation }), tag = JSON.stringify({ density, size, variation });
    assert.ok(Math.min(...r) >= size * (1 - 0.8 * variation) - 1e-9 && Math.max(...r) <= size * (1 + 0.8 * variation) + 1e-9, tag);
    const covered = 1 - Math.exp(-r.reduce((s, v) => s + v * v, 0));
    if (r.length < 20) continue;   // too few for the sums to come out even
    assert.ok(Math.abs(covered - density) < 0.03, `${tag}: ${covered}`);
    assert.ok(Math.abs(mean(r) / size - 1) < 0.05, `${tag}: mean ${mean(r)}`);
    if (variation) assert.ok(Math.max(...r) - Math.min(...r) > 1.4 * variation * size, tag);
  }
  assert.deepEqual(stoneRadii({ density: 0, size: 0.17, variation: 0.4 }), []);
});

test('more density only adds stones', () => {
  const few = stoneRadii({ density: 0.5, size: 0.17, variation: 0.5 }), many = stoneRadii({ density: 0.9, size: 0.17, variation: 0.5 });
  assert.ok(many.length > few.length);
  assert.deepEqual(many.slice(0, few.length), few);
  assert.deepEqual(stoneLooks({ seed: 1, stones: 90, glass: 0.5 }).slice(0, 30), stoneLooks({ seed: 1, stones: 30, glass: 0.5 }));
});

const glassOf = looks => looks.flatMap((l, i) => l.kind === 'glass' ? [i] : []);

test('the share of glass is the knob\'s, and more glass only turns more gems into glass', () => {
  for (const stones of [5, 12, 94]) {
    let prev = [];
    for (const glass of [0, 0.1, 0.25, 0.5, 0.6, 0.75, 1]) {
      const g = glassOf(stoneLooks({ seed: 1, stones, glass }));
      assert.ok(Math.abs(g.length - glass * stones) <= (glass % 1 ? 2 : 0), `${g.length} of ${stones} at ${glass}`);
      for (const i of prev) assert.ok(g.includes(i), `stone ${i} stopped being glass at ${glass}`);
      prev = g;
    }
  }
});

test('a glass stone keeps its colour and shape whatever the share; every colour, material and cut occurs', () => {
  const all = stoneLooks({ seed: 1, stones: 94, glass: 1 }), gems = stoneLooks({ seed: 1, stones: 94, glass: 0 });
  stoneLooks({ seed: 1, stones: 94, glass: 0.6 }).forEach((l, i) => assert.deepEqual(l, l.kind === 'glass' ? all[i] : gems[i]));
  assert.deepEqual(new Set(all.map(l => l.color)), new Set(PALETTE));
  assert.ok(Math.abs(mean(all.map(l => l.cut === 'octa' ? 1 : 0)) - 1 / 2) < 0.1 && all.every(l => ['octa', 'shard'].includes(l.cut)));
  assert.equal(new Set(all.map(l => l.shardSeed)).size, SHARDS);
  assert.deepEqual(new Set(gems.map(l => l.material)), new Set(GEMS));
  assert.deepEqual(new Set(gems.map(l => l.cut)), new Set(['brilliant', 'step', 'octa', 'cabochon']));
});

test('garnet is always a brilliant', () => {
  const gems = contentsOf({ ...start('gemsOil'), density: 0.97 }).looks, garnets = gems.filter(l => l.material === 'garnet');
  assert.ok(garnets.length && garnets.every(l => l.cut === 'brilliant') && gems.some(l => l.material === 'citrine'));
  assert.equal(recut({ kind: 'gem', material: 'ruby', cut: 'step' }, 'garnet', 0).cut, 'brilliant');
});

test('jade, amber and the opals are always cabochons, in their usual outline, and no other gem ever is', () => {
  const cloudy = ['jade', 'amber', 'opal', 'blackOpal'];
  for (const id of ['gems', 'gemsOil']) for (const seed of [SEED, 2, 3]) {
    const gems = contentsOf({ ...start(id), density: 0.97 }, seed).looks, round = gems.filter(l => l.cut === 'cabochon');
    assert.deepEqual(new Set(round.map(l => l.material)), new Set(cloudy), `${id} ${seed}`);
    for (const l of gems) assert.ok(round.includes(l) ? cloudy.includes(l.material) : ['brilliant', 'step', 'octa'].includes(l.cut) && !cloudy.includes(l.material), JSON.stringify(l));
    for (const l of round) {
      const { label, ...m } = MATERIALS[l.material], p = stoneParams({ yaw: 0, gemTilt: 0, roll: 0 }, l);
      assert.deepEqual({ cut: p.cut, aspect: p.aspect }, { cut: 'cabochon', aspect: GEM_CUT[l.material].aspect });
      assert.equal(p.env, 'custom', 'lit by the kaleidoscope');
      assert.equal(isOpal(l), ['opal', 'blackOpal'].includes(l.material));
      if (isOpal(l)) { assert.equal(p.color, m.color); assert.ok(p.opal === 1 && /Small$/.test(p.flakes), 'its flakes are for small stones'); continue; }
      assert.equal(p.exp, 1.2, 'as bright as its other gems');
      for (const k of ['color', 'dens', 'milk', 'mottle', 'patch', 'bubbles', 'opal']) assert.equal(p[k], m[k], `${l.material} ${k}`);
    }
  }
});

test('the same seed gives the same stones, another seed others', () => {
  const a = stoneLooks({ seed: 3, stones: 8, glass: 0.5 });
  assert.deepEqual(a, stoneLooks({ seed: 3, stones: 8, glass: 0.5 }));
  assert.notDeepEqual(a, stoneLooks({ seed: 4, stones: 8, glass: 0.5 }));
});

const kindOf = (looks, kind) => looks.flatMap((l, i) => l.kind === kind ? [i] : []);
const start = id => valuesOf({ start: id, changes: {} });

test('every stone at every starting point has a radius, a look and a body, and a piece moves as what it is drawn as', () => {
  for (const { id } of STARTS) {
    const { radii, looks, bodies } = contentsOf(start(id));
    assert.deepEqual([looks.length, bodies.length], [radii.length, radii.length]);
    looks.forEach((l, i) => assert.deepEqual(bodies[i], KINDS.includes(l.kind) ? pieceBody(l.kind, l.seed) : bodyOf(l)));
  }
});

test('Small clear bits are added after the stones, much smaller, and leave the stones as they are; only Retro starts with them', () => {
  for (const { id } of STARTS) assert.equal(kindOf(contentsOf(start(id)).looks, TINY).length > 0, id === 'retro' || id === 'retroOil', id);
  for (const id of ['gems', 'retro']) {
    const none = contentsOf({ ...start(id), small: 0 }), n = none.looks.length;
    let before = none;
    for (const small of [0.1, 0.3, 0.8]) {
      const now = contentsOf({ ...start(id), small }), bits = now.radii.slice(n);
      assert.deepEqual([now.looks.slice(0, n), now.radii.slice(0, n)], [none.looks, none.radii]);
      assert.deepEqual(now.looks.slice(0, before.looks.length), before.looks);
      assert.ok(now.looks.length > before.looks.length && now.looks.slice(n).every(l => l.kind === TINY));
      assert.ok(mean(bits) < 0.4 * mean(none.radii), `${id} ${small}`);
      assert.ok(Math.abs(1 - Math.exp(-bits.reduce((s, r) => s + r * r, 0)) - small) < 0.03, `${id} ${small}`);
      before = now;
    }
  }
  // Another density gives other places in the list, and a bit at the same place is the same.
  const few = contentsOf(start('retro')).looks, more = contentsOf({ ...start('retro'), density: 0.96 }).looks;
  few.forEach((l, i) => { if (l.kind === TINY && more[i]?.kind === TINY) assert.deepEqual(l, more[i]); });
});

test('in oil every gem sinks faster than glass, and the denser the faster; amber and the opals do not lag behind', () => {
  const { looks } = contentsOf(start('gems')), sink = Object.fromEntries(looks.map(l => [l.material, bodyOf(l).sink]));
  assert.deepEqual(Object.keys(sink).sort(), [...GEMS].sort());
  for (const material of GEMS) assert.ok(sink[material] > 1 && sink[material] < 3, `${material}: ${sink[material]}`);
  for (const light of ['amber', 'opal', 'blackOpal']) assert.equal(sink[light], sink.amethyst, light);
  assert.ok(sink.zircon > sink.ruby && sink.ruby > sink.diamond && sink.diamond > sink.amethyst);
});

test('Retro alone, in either vessel, holds the traditional contents, in its shares, and each piece has a hue that leaves its shape alone', () => {
  for (const { id } of STARTS) assert.equal(contentsOf(start(id)).looks.some(l => KINDS.includes(l.kind) || l.kind === TINY || l.old), id === 'retro' || id === 'retroOil', id);
  const looks = stoneLooks({ seed: 1, stones: 2000, glass: 1, retro: 1 }), share = kind => kindOf(looks, kind).length / 2000;
  for (const [kind, part] of [['cellophane', 0.44], ['coated', 0.24], ['rods', 0.16], ['cord', 0.05], ['glass', 0.11]]) assert.ok(Math.abs(share(kind) - part) < 0.03, `${kind}: ${share(kind)}`);
  assert.ok(looks.every(l => l.hue >= 0 && l.hue < HUES.length));
  for (const kind of [...KINDS, TINY]) for (let seed = 1; seed < 20; seed++) {
    const [a, b] = [0, 5].map(hue => pieceLook(kind, seed, hue)), shape = ({ tone, form, ...rest }) => kind === 'coated' ? rest : { ...rest, form };
    assert.deepEqual(shape(a), shape(b), `${kind} ${seed}`);
    if (kind !== TINY || a.tone.some(v => v < 0.8)) assert.notDeepEqual(a, b, `${kind} ${seed}`);
  }
});

const RUBY = { kind: 'gem', material: 'ruby', cut: 'step' };

test('a glass stone is the glass in its colour and shape; a gem is its material in its cut', () => {
  const pose = { yaw: 10, tilt: 20, gemTilt: 200, roll: 30 };
  const g = stoneParams(pose, { kind: 'glass', color: '#e8323c', cut: 'shard', shardSeed: 7 });
  assert.deepEqual({ cut: g.cut, shardSeed: g.shardSeed, color: g.color, ior: g.ior, disp: g.disp, dens: g.dens, yaw: g.yaw, tilt: g.tilt, roll: g.roll },
    { cut: 'shard', shardSeed: 7, color: '#e8323c', ...GLASS, yaw: 10, tilt: 20, roll: 30 });
  const { label, ...ruby } = MATERIALS.ruby, r = stoneParams(pose, RUBY);
  assert.deepEqual({ ...r, ...ruby, yaw: 10, tilt: 200, roll: 30, cut: 'step' }, r);
});

test('phosphophyllite, sphalerite, demantoid and blue zircon are among the gems of the Gems starting point, as their materials', () => {
  const values = valuesOf({ start: 'gems', changes: {} });
  const looks = stoneLooks({ seed: SEED, stones: stoneRadii(values).length, glass: values.glass });
  for (const key of ['phosphophyllite', 'sphalerite', 'demantoid', 'zircon']) {
    const look = looks.find(l => l.material === key);
    assert.equal(look?.kind, 'gem', key);
    const { ior, disp, color, dens } = stoneParams({ yaw: 0, gemTilt: 0, roll: 0 }, look), m = MATERIALS[key];
    // 1 + (ior − 1) rounds in the last digit.
    assert.ok(Math.abs(ior - m.ior) < 1e-12, `${key}: ${ior}`);
    assert.deepEqual({ disp, color, dens }, { disp: m.disp, color: m.color, dens: m.dens }, key);
  }
});

test('the IOR and Dispersion multipliers scale every stone\'s refraction (ior − 1) and dispersion', () => {
  const pose = { yaw: 0, tilt: 0, gemTilt: 0, roll: 0 }, glass = { kind: 'glass', color: '#3a6cff', cut: 'shard', shardSeed: 1 };
  for (const [look, m] of [[RUBY, MATERIALS.ruby], [glass, GLASS]]) {
    const p = stoneParams(pose, look, { ior: 2, disp: 10, depth: 1 }), q = stoneParams(pose, look, { ior: 0.5, disp: 0, depth: 1 });
    assert.ok(Math.abs(p.ior - 1 - 2 * (m.ior - 1)) < 1e-12 && Math.abs(p.disp - 10 * m.disp) < 1e-12);
    assert.ok(q.ior > 1 && Math.abs(q.ior - 1 - 0.5 * (m.ior - 1)) < 1e-12 && q.disp === 0);
    assert.deepEqual(stoneParams(pose, look, { ior: 1, disp: 1, depth: GLASS.dens }), stoneParams(pose, look));
  }
});

test('Color depth is the density of the glass and leaves the gems alone', () => {
  const pose = { yaw: 0, tilt: 0, gemTilt: 0, roll: 0, x: 0, y: 0, r: 0.1, layer: 0 }, glass = { kind: 'glass', color: '#3a6cff', cut: 'octa', shardSeed: 1 };
  const [a, b] = [0.5, 2].map(depth => sceneOf([pose, pose], [glass, RUBY], { iorX: 1, dispX: 1, depth }));
  const of = (list, glass) => list.find(s => s.glass === glass).params;
  assert.deepEqual([of(a, true).dens, of(b, true).dens], [0.5, 2]);
  assert.deepEqual(of(a, false), of(b, false));
});

test('the stones are drawn layer after layer from the farthest, and only those the mirrors show', () => {
  const poses = Array.from({ length: 60 }, (_, i) => ({ x: (i * 0.618 % 1) * 1.6 - 0.8, y: (i * 0.414 % 1) * 1.6 - 0.8, r: 0.1, layer: i % 3, yaw: 0, tilt: 0, gemTilt: 0, roll: 0 }));
  const list = sceneOf(poses, stoneLooks({ seed: 1, stones: 60, glass: 0.3 }), { iorX: 1, dispX: 1, depth: 1 });
  const layers = list.map(s => poses.find(p => p.x === s.x && p.y === s.y).layer);
  assert.deepEqual(layers, [...layers].sort());
  const two = seen(list, { mirrors: 2, n: 6 }, Infinity), three = seen(list, { mirrors: 3, n: 6 }, Infinity);
  assert.ok(two.length > 0 && two.length < three.length && three.length < list.length, `${two.length} ${three.length}`);
  assert.deepEqual(two.map(({ within, ...s }) => s), list.filter(s => two.some(o => o.x === s.x && o.y === s.y)), 'in the same order');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChamber, DT, LAYER_FILL, overlap, PHYSICS } from './chamber.js';
import { createDry } from './dry.js';
import { valuesOf } from '../kaleidoscope/knobs.js';
import { BIT, contentsOf, SEED } from '../kaleidoscope/scene.js';
import { inView } from '../mirror/mirror.js';

const R = 0.19, FIVE = Array(5).fill(R);
// `count` radii between `min` and `max`.
const mixed = (count, min, max) => Array.from({ length: count }, (_, i) => min + (max - min) * (i * 0.618 % 1));
const kinetic = c => c.stones.reduce((e, s) => e + 0.5 * (s.vx ** 2 + s.vy ** 2) + 0.25 * s.r ** 2 * s.spin ** 2, 0);
const potential = c => c.stones.reduce((e, s) => e + PHYSICS.gravity * s.y, 0);
const DRY = { weight: 1 };
const create = (seed, radii) => createChamber({ seed, radii, motion: DRY });
const run = (c, steps, speed) => { for (let i = 0; i < steps; i++) c.step(DT, { ...DRY, speed }); };

// The deepest overlap of two stones of one layer, as a share of the smaller one's radius, and how many pairs of different layers overlap.
function overlaps({ stones: S }) {
  let same = 0, across = 0;
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const a = S[i], b = S[j], o = (a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y)) / Math.min(a.r, b.r);
    if (a.layer === b.layer) same = Math.max(same, o); else if (o > 0.5) across++;
  }
  return { same, across };
}

test('in a turning tube the stones stay inside; those of a layer overlap by less than 5% of a radius, those of different layers overlap', t => {
  for (const [seed, radii, steps] of [[1, FIVE, 1000], [1, mixed(94, 0.1, 0.24), 1000], [2, mixed(40, 0.05, 0.17), 1000], [3, mixed(36, 0.1, 0.63), 500], [4, mixed(360, 0.03, 0.14), 200]]) {
    const c = create(seed, radii);
    let out = -Infinity, same = 0, across = Infinity;
    for (let i = 0; i < steps; i++) {
      run(c, 1, 2);
      for (const s of c.stones) out = Math.max(out, Math.hypot(s.x, s.y) + s.r - 1);
      if (i % 5) continue;
      const o = overlaps(c); same = Math.max(same, o.same); across = Math.min(across, o.across);
    }
    const layers = new Set(c.stones.map(s => s.layer)).size;
    t.diagnostic(`${radii.length} stones in ${layers} layers: overlap within a layer ${same.toFixed(4)}, pairs overlapping across layers ${across}`);
    assert.ok(out <= 1e-12, `a stone reaches ${out} beyond the wall`);
    assert.ok(same < 0.05, `overlap ${same}`);
    if (layers > 1) assert.ok(across > 10, `${across} pairs`);
  }
});

test('the stones fill one layer after the other, each at most LAYER_FILL full', () => {
  for (const [radii, want] of [[FIVE, 1], [Array(16).fill(R), 1], [Array(17).fill(R), 2], [mixed(94, 0.1, 0.24), 5], [[0.9], 1], [[0.6, 0.45], 2]]) {
    const fill = new Map();
    for (const s of create(1, radii).stones) fill.set(s.layer, (fill.get(s.layer) ?? 0) + s.r ** 2);
    assert.equal(fill.size, want, `${radii.length} stones`);
    if (radii.length > 1) for (const f of fill.values()) assert.ok(f <= LAYER_FILL);
    if (radii.length > 20) for (let l = 0; l < want - 1; l++) assert.ok(fill.get(l) > 0.9 * LAYER_FILL, `layer ${l}: ${fill.get(l)}`);
  }
});

test('refill changes the sizes and the number, and leaves the other stones about where they are', () => {
  const c = create(1, mixed(60, 0.1, 0.2));
  run(c, 240, 1);
  const before = c.poses();
  c.refill(mixed(64, 0.101, 0.202));
  assert.equal(c.stones.length, 64);
  const moved = before.map((p, i) => Math.hypot(p.x - c.stones[i].x, p.y - c.stones[i].y)).sort((a, b) => a - b);
  assert.ok(moved[40] < 0.05, `most stones moved by up to ${moved[40]}`);
  assert.deepEqual(c.poses().slice(0, 60).map(p => p.roll), before.map(p => p.roll));
  run(c, 240, 1);
  assert.ok(overlaps(c).same < 0.05);
  c.refill([]);
  run(c, 1, 1);
  assert.deepEqual(c.poses(), []);
});

test('the turning wall carries the pile up and it tumbles back', () => {
  // The stones keep moving through the pile rather than spinning in place.
  const c = create(1, FIVE);
  run(c, 10 * 120, 1);
  let top = -Infinity, moved = 0;
  for (let i = 0; i < 10; i++) {
    const before = c.poses();
    run(c, 120, 1);
    c.poses().forEach((p, j) => { top = Math.max(top, p.y); moved = Math.max(moved, Math.hypot(p.x - before[j].x, p.y - before[j].y)); });
  }
  assert.ok(top > -0.2, `highest stone ${top}`);
  assert.ok(moved > R, `largest move in a second ${moved}`);
});

test('with the tube stopped the energy only decreases and the stones come to rest', () => {
  // Kinetic energy alone may grow while a lifted stone falls; kinetic plus potential must not, but for the pushing apart of stones that hit each other hard.
  for (const seed of [1, 2, 3]) for (const radii of [FIVE, mixed(94, 0.1, 0.24)]) {
    const c = create(seed, radii);
    run(c, 10 * 120, 1);
    const k0 = kinetic(c);
    let e = k0 + potential(c), rises = 0;
    for (let i = 0; i < 10 * 120; i++) {
      run(c, 1, 0);
      const e1 = kinetic(c) + potential(c);
      rises += Math.max(0, e1 - e);
      e = e1;
    }
    assert.ok(k0 > 1e-3, `moving before the stop: ${k0}`);
    assert.ok(rises < 0.02 * k0, `the energy rose by ${rises} of ${k0}`);
    assert.ok(kinetic(c) < 1e-12, `kinetic energy after 10 s: ${kinetic(c)}`);
    const before = c.poses();
    run(c, 120, 0);
    c.poses().forEach((p, j) => {
      for (const key of ['x', 'y']) assert.ok(Math.abs(p[key] - before[j][key]) < 1e-3, `stone ${j} ${key} still moves`);
      for (const key of ['yaw', 'tilt', 'gemTilt', 'roll']) assert.ok(Math.abs(p[key] - before[j][key]) < 0.1, `stone ${j} ${key} still turns`);
    });
  }
});

test('the same seed gives the same motion, another seed another one', () => {
  const trace = seed => { const c = create(seed, FIVE); run(c, 600, 1); return c.poses(); };
  assert.deepEqual(trace(3), trace(3));
  assert.notDeepEqual(trace(3), trace(4));
});

test('each stone starts in its own orientation and rolling turns it', () => {
  const c = create(1, FIVE), p0 = c.poses();
  assert.equal(new Set(p0.map(p => p.yaw.toFixed(3))).size, 5);
  run(c, 240, 1);
  assert.ok(c.poses().some((p, i) => Math.abs(p.roll - p0[i].roll) > 5 && Math.abs(p.yaw - p0[i].yaw) + Math.abs(p.tilt - p0[i].tilt) > 0.5));
});

const TURNING = { ...DRY, speed: 0.6 };
const go = (c, seconds, motion, each) => { for (let i = 0; i < Math.round(seconds / DT); i++) { c.step(DT, motion); each?.(i); } };

test('a bar on the turning wall slides back instead of rolling on, as a disc does', t => {
  for (const r of [0.12, 0.19, 0.27]) for (const slim of [0.1, 0.16, 0.3, 0.46, 1]) {
    const c = createChamber({ seed: 1, radii: [r], motion: TURNING, bodies: [{ slim }] }), [s] = c.stones, before = s.angle;
    go(c, 20, TURNING);
    const turns = Math.abs(s.angle - before) / (2 * Math.PI);
    t.diagnostic(`r ${r}, slim ${slim}: ${turns.toFixed(2)} turns in 20 s`);
    assert.ok(slim < 1 ? turns < 0.25 : turns > 1.5, `slim ${slim}: ${turns} turns`);
  }
});

test('bars stay inside, and overlap other stones by less than 10% of the smaller half width', t => {
  for (const [name, motion] of [['slow', TURNING], ['fast', { ...DRY, speed: 2 }]]) for (const seed of [1, 2]) {
    const radii = mixed(40, 0.1, 0.27), c = createChamber({ seed, radii, motion, bodies: radii.map((_, i) => i % 2 ? { slim: 0.1 + 0.35 * (i * 0.618 % 1) } : {}) }), S = c.stones;
    let out = -Infinity, deep = 0;
    go(c, 20, motion, () => {
      for (const s of S) for (const e of [-1, 1]) out = Math.max(out, Math.hypot(s.x + e * s.ux, s.y + e * s.uy) + s.w - 1);
      for (let i = 0; i < S.length; i++) for (let j = 0; j < i; j++) if (S[i].layer === S[j].layer && (S[i].half || S[j].half)) deep = Math.max(deep, overlap(S[i], S[j]) / Math.min(S[i].w, S[j].w));
    });
    t.diagnostic(`${name}, seed ${seed}: overlap ${deep.toFixed(4)}`);
    assert.ok(out <= 1e-12, `a bar reaches ${out} beyond the wall`);
    assert.ok(deep < 0.1, `overlap ${deep}`);
  }
});

test('bars that lie across each other come apart', () => {
  const still = { speed: 0, weight: 0 }, c = createChamber({ seed: 1, radii: [0.3, 0.3], motion: still, bodies: [{ slim: 0.1 }, { slim: 0.1 }] }), [a, b] = c.stones;
  Object.assign(a, { x: 0, y: 0, angle: -a.roll * Math.PI / 180 }); Object.assign(b, { x: 0.05, y: 0.1, angle: -b.roll * Math.PI / 180 + 1.4 });
  c.step(DT, still);
  assert.ok(overlap(a, b) < 0.1 * a.w, `${overlap(a, b)}`);
});

test('what a stone is made of moves no other stone when it changes, and the picture shows a bar where it lies', () => {
  const radii = Array(30).fill(0.12), c = createChamber({ seed: 1, radii, motion: DRY }), before = c.poses();
  c.refill(radii, { bodies: radii.map((_, i) => i % 3 ? {} : { sink: 3, slim: 0.2 }) });
  c.poses().forEach((p, i) => {
    assert.ok(Math.hypot(p.x - before[i].x, p.y - before[i].y) < 1e-3 && p.layer === before[i].layer, `stone ${i}`);
    if (i % 3) return;
    const s = c.stones[i], a = p.roll * Math.PI / 180;
    assert.equal(p.yaw, 0);
    assert.ok(Math.hypot(s.ux - s.half * Math.cos(a), s.uy - s.half * Math.sin(a)) < 1e-9);
  });
});

test('stones fall the faster the greater the weight, and alike whatever they are made of', () => {
  const fallen = (sink, weight) => {
    const m = { speed: 0, weight }, c = createChamber({ seed: 1, radii: [0.1], motion: { ...m, weight: 0 }, bodies: [{ sink }] }), [s] = c.stones;
    s.x = s.y = 0;
    go(c, 0.2, m);
    return -s.y;
  };
  assert.ok(fallen(1, 0.1) > 0 && fallen(1, 0.3) > fallen(1, 0.1) && fallen(1, 1) > fallen(1, 0.3));
  for (const sink of [-1, 0.5, 4]) assert.equal(fallen(sink, 0.4), fallen(1, 0.4));
});

test('bars move the same for the same seed', () => {
  const trace = seed => { const c = createChamber({ seed, radii: Array(20).fill(R), motion: TURNING, bodies: Array.from({ length: 20 }, (_, i) => ({ sink: i % 5 - 1, slim: 0.2 + 0.1 * (i % 9) })) }); go(c, 5, TURNING); return c.poses(); };
  assert.deepEqual(trace(3), trace(3));
  assert.notDeepEqual(trace(3), trace(4));
});

const WHOLE = { size: 1.8, down: 0.42 };   // the room behind three mirrors
// The dry room with what a starting point puts into it.
function dry(start, { changes = {}, motion = {}, ...more } = {}) {
  const values = valuesOf({ start, changes }), move = { ...values, ...motion };
  return { values, move, d: createDry({ seed: SEED, motion: move, fill: values.fill, ...contentsOf({ ...values, size: values.size / (more.room?.size ?? 1), bits: BIT.size / (more.room?.size ?? 1) }), ...more }) };
}
const swinging = (d, seconds, motion, each) => { for (let i = 0; i < Math.round(seconds / DT); i++) { d.step(DT, motion); each?.(i); } };
const spread = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// The share of what the mirrors show that lies behind a stone.
const PLACES = Array.from({ length: 4000 }, (_, i) => [2 * (i * 0.7548776662 % 1) - 1, 2 * (i * 0.5698402910 % 1) - 1]);
const covered = (poses, view) => { const at = PLACES.filter(([x, y]) => inView(x, y, 0, view)); return at.filter(([x, y]) => poses.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < p.r * p.r)).length / at.length; };

test('Dry room: without a swing the stones settle, and neither move nor roll as seen from the mirrors', () => {
  const { d, move } = dry('gems', { motion: { swing: 0 } });
  swinging(d, 8, move);
  const before = d.poses();
  swinging(d, 8, move);
  d.poses().forEach((p, i) => assert.ok(spread(p, before[i]) < 1e-3 && Math.abs(p.roll - before[i].roll) < 0.1, `stone ${i}`));
});

test('Dry room: the pile collapses and lies still by turns, and always covers what the mirrors show', t => {
  // As createVessel() does, the wide room gets as many small bits as the narrow one. They roll on for longer than the stones they lie between, so with them more is moving on average.
  for (const [name, start, more, most, least] of /** @type {[string, string, object, number, number][]} */ ([['gems, as many as cover it without the ones at the back', 'gems', { changes: { density: 0.78 } }, 0.5, 0.9], ['Retro with two mirrors', 'retro', { changes: { mirrors: 2 } }, 0.65, 0.9], ['glass and small bits on the whole screen', 'gems', { changes: { glass: 1, size: 0.19, variation: 0.45, density: 0.9, fill: 0.4, mirrors: 3, small: 0.05 }, room: WHOLE }, 0.65, 0.85]])) {
    const { d, move, values } = dry(start, more), windows = [], cover = [];
    swinging(d, 8, move);
    let last = d.poses();
    swinging(d, 8, move, i => {
      const now = d.poses(), w = windows[Math.floor(i * DT / 0.5)] ??= { moving: 0, all: 0 };
      now.forEach((p, j) => { if (!inView(p.x, p.y, 0, values)) return; w.all++; if (spread(p, last[j]) / DT > 0.05) w.moving++; });
      last = now;
      if (i % 12 === 0) cover.push(covered(now, values));
    });
    const shares = windows.map(w => w.moving / w.all), sum = key => windows.reduce((a, w) => a + w[key], 0), mean = sum('moving') / sum('all');
    t.diagnostic(`${name}: ${last.length} stones, moving ${(100 * mean).toFixed(0)}% [${shares.map(s => (100 * s).toFixed(0)).join(' ')}], covered at least ${(100 * Math.min(...cover)).toFixed(1)}%`);
    assert.ok(mean > 0.2 && mean < most, `${mean}`);
    assert.ok(Math.max(...shares) > 0.4 && Math.min(...shares) < 0.15, `${shares}`);
    assert.ok(Math.min(...cover) >= least, `${Math.min(...cover)}`);
  }
});

test('Dry room: gems at rest turn over by themselves, about as fast as asked for, and stand still at 0', t => {
  for (const idle of [25, 0]) {
    const { d, move, values } = dry('gems', { motion: { idle } });
    let angle = 0, time = 0;
    swinging(d, 8, move);
    let last = d.poses();
    swinging(d, 8, move, () => {
      const now = d.poses();
      now.forEach((p, j) => { if (inView(p.x, p.y, 0, values) && spread(p, last[j]) / DT < 0.001) { angle += p.gemTilt - last[j].gemTilt; time += DT; } });
      last = now;
    });
    t.diagnostic(`asked for ${idle} degrees a second: ${(angle / time).toFixed(2)}`);
    if (idle) assert.ok(angle / time > 20 && angle / time < 30, `${angle / time}`);
    else assert.ok(angle / time < 1, `${angle / time}`);
  }
});

test('Dry room: the picture turns evenly and one way, whatever the tube does', () => {
  const { d, move } = dry('gems');
  let last = d.angle();
  swinging(d, 16, move, () => { const now = d.angle(); assert.ok(Math.abs((now - last) * 180 / Math.PI / DT - 6) < 1e-6); last = now; });
  assert.ok(Math.abs(last * 180 / Math.PI - 96) < 1e-6);
});

test('Dry room: bars that ride with the tube look still from the mirrors', () => {
  // The stones ride at 1 degree to either side: far too little to make the pile slide.
  const { d, move } = dry('retro', { motion: { swing: 1, idle: 0 } });
  swinging(d, 10, move);
  const stones = d.poses();
  swinging(d, 2, move);
  const still = d.poses().filter((p, i) => spread(p, stones[i]) < 2e-3 && Math.abs(p.roll - stones[i].roll) < 0.5 && Math.abs(p.gemTilt - stones[i].gemTilt) < 2).length;
  assert.ok(still > 0.9 * stones.length, `${still} of ${stones.length} stones`);
});

test('Dry room: changing the swing in motion does not make the stones jump, and fuller layers are fewer', () => {
  const { d, move, values } = dry('gems', { changes: { density: 0.78 } });
  swinging(d, 10, move);
  let last = d.poses(), fastest = 0;
  const watch = () => { const now = d.poses(); now.forEach((p, i) => { fastest = Math.max(fastest, spread(p, last[i])); }); last = now; };
  swinging(d, 3, { ...move, swing: 0 }, watch);
  swinging(d, 3, { ...move, swing: 120, period: 4 }, watch);
  assert.ok(fastest < 0.05, `${fastest} in a step`);
  const layers = () => new Set(d.poses().map(p => p.layer)).size, before = layers(), { radii, ...more } = contentsOf(values);
  d.refill(radii, { ...more, fill: 0.6 });
  assert.ok(layers() < before, `${before} layers, then ${layers()}`);
  d.refill(radii, { ...more, fill: 0.35 });
  assert.equal(layers(), before);
});

test('Dry room: the stones at the back are a pile of their own behind the others, which move as without it, also when their number changes', () => {
  const radii = Array.from({ length: 30 }, (_, i) => 0.1 + 0.002 * i), motion = { swing: 90, period: 8, fall: 0.3, idle: 25, turn: 6 }, isBack = i => i % 3 === 1;
  const of = radii => ({ radii, bodies: radii.map((_, i) => ({ back: isBack(i) })) }), front = list => list.filter((_, i) => !isBack(i));
  const both = createDry({ seed: 3, motion, fill: 0.4, ...of(radii) }), alone = createDry({ seed: 3, motion, fill: 0.4, radii: front(radii) });
  const same = count => {
    let gone = 0, last = both.poses();
    for (let i = 0; i < 4 / DT; i++) { both.step(DT, motion); alone.step(DT, motion); const now = both.poses(); now.forEach((p, k) => { if (isBack(k)) gone += spread(p, last[k]); }); last = now; }
    assert.equal(last.length, count);
    assert.deepEqual(front(last), alone.poses());
    last.forEach((p, i) => assert.equal(p.layer < 0, isBack(i)));
    assert.ok(gone > 0, 'they move too');
  };
  same(30);
  for (const count of [12, 1, 21]) {
    const { radii: some, ...more } = of(radii.slice(0, count));
    both.refill(some, { ...more, fill: 0.4 }); alone.refill(front(some), { fill: 0.4 });
    if (count > 1) same(count);
  }
});

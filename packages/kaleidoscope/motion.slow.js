// How the vessels move the page's stones at the starting points and as the motion knobs are turned, and pieces of every kind in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChamber, DT, overlap } from '../chamber/chamber.js';
import { inView } from '../mirror/mirror.js';
import { KNOBS, STARTS, valuesOf } from './knobs.js';
import { KINDS, pieceBody, TINY } from './pieces.js';
import { SEED, stoneParams, stoneRadii } from './scene.js';
import { createVessel } from './vessel.js';
import { frameMatrices, normalizeParams } from '../gem/gem-renderer.js';

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const vessel = (start, changes = {}, seed = SEED) => { const values = valuesOf({ start, changes }); return { values, v: createVessel(values, seed) }; };
const run = (v, seconds, each) => { for (let i = 0; i < Math.round(seconds / DT); i++) { v.step(DT); each?.(i); } };
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const PLACES = Array.from({ length: 2000 }, (_, i) => [2 * (i * 0.7548776662 % 1) - 1, 2 * (i * 0.5698402910 % 1) - 1]);
const covered = (poses, view) => { const at = PLACES.filter(([x, y]) => inView(x, y, 0, view)); return at.filter(([x, y]) => poses.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < p.r * p.r)).length / at.length; };

// For `seconds`, the stones the mirrors show: the share that moves against the mirrors (faster than 0.05 a second) in each half second, and the mean speed.
function seen({ v, values }, seconds) {
  const shares = [], speeds = [];
  let last = v.poses(), moving = 0, all = 0;
  run(v, seconds, i => {
    const now = v.poses();
    now.forEach((p, j) => { if (!inView(p.x, p.y, 0, values)) return; const speed = apart(p, last[j]) / DT; all++; speeds.push(speed); if (speed > 0.05) moving++; });
    last = now;
    if ((i + 1) % 60 === 0) { shares.push(moving / all); moving = all = 0; }
  });
  return { shares, speed: mean(speeds) };
}

test('Dry room: whatever the starting point puts into it, the stones collapse and lie still by turns, and leave no corner of the mirrors empty', t => {
  for (const { id } of STARTS) for (const mirrors of [2, 3]) {
    // The small stones of Retro in oil would be thousands in the wide room, which takes minutes; Retro has the same contents.
    if (id === 'retroOil' && mirrors === 3) continue;
    const o = vessel(id, { vessel: 'dry', mirrors }), cover = [];
    run(o.v, 8);
    const { shares } = seen(o, 8);
    // Over the swings the pile lies in every direction it ever does.
    run(o.v, 8, i => { if (i % 60 === 0) cover.push(covered(o.v.poses(), o.values)); });
    t.diagnostic(`${id}, ${mirrors} mirrors: ${o.v.looks.length} stones, moving ${shares.map(s => (100 * s).toFixed(0)).join(' ')}; covered at least ${(100 * Math.min(...cover)).toFixed(0)}%`);
    assert.ok(Math.max(...shares) > 0.4 && Math.min(...shares) < 0.25, `${id}, ${mirrors}: ${shares}`);
    // Retro in oil has small stones, which leave white here as Retro does with three mirrors.
    const two = id === 'retroOil' ? 0.75 : 0.9;
    // With three mirrors Retro leaves white between its figures on purpose (ADR 0026).
    assert.ok(Math.min(...cover) > (mirrors === 2 ? two : id === 'retro' ? 0.5 : 0.7), `${id}, ${mirrors}: ${Math.min(...cover)}`);
  }
});

test('Oil wand: whatever the starting point puts into it, for 8 s the stones stream one way, toward and from the centre', t => {
  // Gems has so few stones because others lie behind them in the dry room.
  for (const { id } of STARTS) for (const mirrors of [2, 3]) {
    const { v, values } = vessel(id, { vessel: 'wand', mirrors, ...(id === 'gems' && { density: 0.78 }) }), sinks = v.looks.map(l => l.kind !== 'cord');
    let along = 0, across = 0, last = v.poses(), least = 1;
    for (let k = 0; k < 16; k++) {
      run(v, 0.5);
      const now = v.poses();
      now.forEach((p, i) => { if (inView(p.x, p.y, 0, values) && Math.abs(p.y - last[i].y) < 0.5) { along += Math.abs(p.y - last[i].y); across += Math.abs(p.x - last[i].x); } });
      // Farther than any stone goes in half a second: it has come in again at the other side of an endless stream.
      const way = mean(now.flatMap((p, i) => sinks[i] && Math.abs(p.y - last[i].y) < 0.5 ? [p.y - last[i].y] : []));
      assert.ok(way < 0, `${id}, ${mirrors}: ${way}`);
      least = Math.min(least, covered(now, values)); last = now;
    }
    t.diagnostic(`${id}, ${mirrors} mirrors: along the wand ${(along / across).toFixed(1)} times as far as across, covered at least ${(100 * least).toFixed(0)}%`);
    assert.ok(along > 2 * across && least > 0.3, `${id}, ${mirrors}: ${along / across}, ${least}`);
    assert.equal(v.angle(), 0);
  }
});

test('with the swing taken away the dry room comes to rest, and only the gems turn over', () => {
  for (const id of ['gems', 'retro']) {
    const { v, values } = vessel(id);
    run(v, 10);
    v.set({ ...values, swing: 0 });
    run(v, 12);
    const before = v.poses();
    run(v, 4);
    v.poses().forEach((p, i) => { assert.ok(apart(p, before[i]) < 5e-3 && Math.abs(p.roll - before[i].roll) < 1, `${id} ${i}`); assert.ok(p.gemTilt > before[i].gemTilt); });
  }
});

// The knob's quantity at five values from its least to its greatest, the mean of two vessels.
const five = (id, quantity) => {
  const { min, max } = KNOBS.find(k => k.id === id);
  return [0, 1, 2, 3, 4].map(i => { const v = min + (max - min) * i / 4; return mean([1, 2].map(seed => quantity(v, seed))); });
};
const rising = (t, tag, list, sign = 1) => {
  t.diagnostic(`${tag}: ${list.map(v => v.toFixed(3)).join(', ')}`);
  for (let i = 1; i < list.length; i++) assert.ok(sign * list[i] > sign * list[i - 1], `${tag}: ${list}`);
};
const speedAt = id => (value, seed) => { const o = vessel('gems', { [id]: value }, seed); run(o.v, 20); return seen(o, 20).speed; };

test('Swing angle and Swing time: the farther and the quicker the tube is turned, the more the stones move', t => {
  rising(t, 'Swing angle', five('swing', speedAt('swing')));
  rising(t, 'Swing time', five('period', speedAt('period')), -1);
});

test('Filling: the tighter the stones are packed, the fewer layers they make, and the least move at the tightest', t => {
  // With fewer stones two neighbouring values may make as many layers.
  const layers = five('fill', (fill, seed) => new Set(vessel('gems', { fill, density: 0.94 }, seed).v.poses().map(p => p.layer)).size), speeds = five('fill', speedAt('fill'));
  t.diagnostic(`layers ${layers.join(', ')}; speed ${speeds.map(v => v.toFixed(3)).join(', ')}`);
  for (let i = 1; i < 5; i++) assert.ok(layers[i] < layers[i - 1], `${layers}`);
  assert.ok(speeds[4] < speeds[0], `${speeds}`);
});

test('Falling speed: the fastest stones of a collapse fall faster', t => {
  rising(t, 'Falling speed', five('fall', (fall, seed) => {
    const { v } = vessel('gems', { fall }, seed), all = [];
    run(v, 8);
    let last = v.poses();
    run(v, 16, () => { const now = v.poses(); now.forEach((p, i) => all.push(apart(p, last[i]) / DT)); last = now; });
    return all.sort((a, b) => b - a)[Math.floor(all.length / 100)];
  }));
});

test('Gems turning at rest and Picture rotation: as many degrees a second as the knob says', t => {
  for (const [turn, idle] of [[0, 0], [6, 25], [12, 60]]) {
    const { v } = vessel('gems', { swing: 0, turn, idle }), before = v.poses();
    run(v, 20);
    const angle = v.angle() * 180 / Math.PI, over = mean(v.poses().map((p, i) => p.gemTilt - before[i].gemTilt)) / 20;
    t.diagnostic(`turn ${turn}: ${angle.toFixed(3)} degrees in 20 s; idle ${idle}: ${over.toFixed(2)} a second`);
    assert.ok(Math.abs(angle - 20 * turn) < 1e-6);
    assert.ok(Math.abs(over - idle) <= 0.12 * idle + 0.1, `${over}`);
  }
});

test('another number of mirrors or another vessel starts the stones afresh, the other knobs leave them where they are', () => {
  const { v, values } = vessel('gems', { glass: 1 });
  run(v, 3);
  // Gems among the glass have others behind them.
  const front = () => v.poses().filter((_, i) => !v.looks[i].back), before = front(), kept = changes => { v.set({ ...values, ...changes }); return JSON.stringify(front()) === JSON.stringify(before); };
  for (const changes of [{ glass: 0.5 }, { swing: 10 }, { idle: 3 }, { turn: 1 }, { backlight: 0 }, { n: 9 }]) assert.ok(kept(changes), JSON.stringify(changes));
  assert.ok(v.angle() > 0);
  for (const changes of [{ mirrors: 3 }, { vessel: 'wand' }]) { assert.ok(!kept(changes)); assert.equal(v.angle(), 0); assert.deepEqual(v.poses(), createVessel({ ...values, ...changes }).poses()); }
});

// The orientation of every stone of a starting point (the core's matrices) at every 1/60 s of a run.
const FRAME = Math.round(1 / 60 / DT);
function orientations(start, seconds, each) {
  const { v } = vessel(start), { looks } = v;
  assert.ok(looks.every(l => l.kind === 'gem'));
  run(v, seconds, i => { if (i % FRAME === 0) each(v.poses().map((p, j) => frameMatrices(normalizeParams(stoneParams(p, looks[j])), 0).M)); });
}
const degrees = cos => Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
// The angle between a gem's axis and the view: 0 with the table toward the eye, 180 with the back.
const fromFront = M => degrees(M[7]);

test('Gems: in 60 s every gem shows its back, and the gems are within 35° of face on for 35 to 50% of the time', t => {
  const most = [];
  let front = 0, all = 0;
  orientations('gems', 60, Ms => Ms.forEach((M, j) => { const a = fromFront(M); most[j] = Math.max(most[j] ?? 0, a); all++; if (a <= 35) front++; }));
  t.diagnostic(`${most.length} gems: the least turned one reaches ${Math.min(...most).toFixed(0)}°; within 35° ${(100 * front / all).toFixed(1)}%`);
  assert.ok(most.every(a => a > 90), `${most}`);
  assert.ok(front / all >= 0.35 && front / all <= 0.5);
});

test('Gems in oil: in 120 s at least 80% of the gems show their back, and none turns by more than 3° in 1/60 s', t => {
  const most = [];
  let before, jump = 0;
  orientations('gemsOil', 120, Ms => {
    Ms.forEach((M, j) => {
      most[j] = Math.max(most[j] ?? 0, fromFront(M));
      // The trace of the turn from one frame to the next is 1 + 2 cos(its angle).
      if (before) jump = Math.max(jump, degrees((M.reduce((s, v, k) => s + v * before[j][k], 0) - 1) / 2));
    });
    before = Ms;
  });
  const over = most.filter(a => a > 90).length;
  t.diagnostic(`${over} of ${most.length} gems turn past 90°; the largest turn in a frame ${jump.toFixed(2)}°`);
  assert.ok(over >= 0.8 * most.length);
  assert.ok(jump <= 3, `${jump}`);
});

test('the motion at every starting point is the same for the same seed and another one for another seed', () => {
  for (const { id } of STARTS) {
    const trace = seed => { const { v } = vessel(id, {}, seed); run(v, 3); return v.poses(); };
    const once = trace(5);
    assert.deepEqual(trace(5), once);
    assert.notDeepEqual(trace(6), once);
  }
});

test('every kind of piece has a body, and only the long ones are bars', () => {
  for (const kind of [...KINDS, TINY]) for (let seed = 1; seed <= 40; seed++) {
    const { sink, slim } = pieceBody(kind, seed);
    assert.ok(Number.isFinite(sink) && slim > 0.05 && slim <= 1, `${kind} ${seed}: ${sink}, ${slim}`);
    if (!['rods', 'cord'].includes(kind)) assert.equal(slim, 1); else assert.ok(slim < 1);
  }
});

/** The shares of Retro; the rest is glass. */
const SHARES = { cellophane: 0.44, coated: 0.24, rods: 0.16, cord: 0.05 };
const DRY = { speed: 0.6, weight: 1 };
// Where the stones are at every TICK of a run, and the seconds until each stays within STILL of where it ends.
const TICK = 0.1, STILL = 0.01;
const track = (c, motion, seconds) => { const out = []; for (let i = 0; i < Math.round(seconds / DT); i++) { c.step(DT, motion); if (i % Math.round(TICK / DT) === 0) out.push(c.stones.map(s => [s.x, s.y])); } return out; };
const restTimes = path => path[0].map((_, j) => {
  const [x, y] = path.at(-1)[j];
  let k = path.length;
  while (k > 0 && Math.hypot(path[k - 1][j][0] - x, path[k - 1][j][1] - y) < STILL) k--;
  return k * TICK;
});

test('Dry room: every kind falls to the bottom, and within 3 s after the tube stops every piece lies on the wall or on another', t => {
  const fallen = {};
  for (const seed of [1, 2, 3, 4, 5]) {
    const radii = stoneRadii(valuesOf({ start: 'retro', changes: {} })), kinds = radii.map((_, i) => {
      let u = (0.5 + i * 0.41421356 + seed * 0.1) % 1;
      for (const [kind, share] of Object.entries(SHARES)) { if (u < share) return kind; u -= share; }
      return 'glass';
    });
    const c = createChamber({ seed, radii, motion: DRY, bodies: kinds.map((k, i) => k === 'glass' ? {} : pieceBody(k, i + 1)) }), S = c.stones;
    S.forEach((s, j) => (fallen[kinds[j]] ??= []).push(s.y));
    track(c, DRY, 20);
    const rest = Math.max(...restTimes(track(c, { ...DRY, speed: 0 }, 8)));
    t.diagnostic(`seed ${seed}: rest after ${rest.toFixed(1)} s, mean height ${mean(S.map(s => s.y)).toFixed(2)}`);
    assert.ok(rest <= 3, `${rest}`);
    assert.ok(mean(S.map(s => s.y)) < 0);
    // Nothing hangs: each one touches the lower wall or a stone that reaches lower than its middle: a rod that stands holds it with its lower end.
    for (const s of S) {
      const wall = [-1, 1].some(e => s.y + e * s.uy < 0 && Math.hypot(s.x + e * s.ux, s.y + e * s.uy) + s.w > 1 - 1e-3);
      assert.ok(wall || S.some(o => o !== s && o.layer === s.layer && o.y - Math.abs(o.uy) < s.y && overlap(s, o) > -1e-3), `${kinds[s.id]} ${s.id} hangs at ${s.x}, ${s.y}`);
    }
  }
  // Where each kind came to rest after it was strewn over the still tube.
  for (const [kind, y] of Object.entries(fallen)) { t.diagnostic(`${kind} ${mean(y).toFixed(2)}`); assert.ok(mean(y) < 0, kind); }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DT, overlap } from './chamber.js';
import { createWand, WAND } from './wand.js';
import { valuesOf } from '../kaleidoscope/knobs.js';
import { pieceBody } from '../kaleidoscope/pieces.js';
import { contentsOf, SEED } from '../kaleidoscope/scene.js';
import { inView } from '../mirror/mirror.js';

// Gems of a middling size: they come through, and back, in less time than small ones.
const MIDDLING = { size: 0.11, variation: 0.5, density: 0.74 };
// Glass as large as it is seen well.
const GLASS = { glass: 1, size: 0.2, variation: 0.45, density: 0.98, viscosity: 0.69 };
const UPRIGHT = { viscosity: 0.5, tilt: 90 };
// The wand with what a starting point puts into it.
function wand(start, { wide, changes = {} } = {}) {
  const values = valuesOf({ start, changes }), motion = { viscosity: values.viscosity, tilt: values.tilt };
  return { values, motion, w: createWand({ seed: SEED, motion, wide, ...contentsOf(values) }) };
}
const run = (w, seconds, motion, each) => { for (let i = 0; i < Math.round(seconds / DT); i++) { w.step(DT, motion); each?.(i); } };
const PLACES = Array.from({ length: 4000 }, (_, i) => [2 * (i * 0.7548776662 % 1) - 1, 2 * (i * 0.5698402910 % 1) - 1]);
const covered = (poses, view) => { const at = PLACES.filter(([x, y]) => inView(x, y, 0, view)); return at.filter(([x, y]) => poses.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < p.r * p.r)).length / at.length; };
const mean = list => list.reduce((a, v) => a + v, 0) / list.length;
// How far a single stone sinks in a second, once it has taken up its speed.
function sunk({ r = 0.11, body = {}, motion = UPRIGHT }) {
  const w = createWand({ seed: 1, radii: [r], bodies: [body], motion }), [s] = w.stones;
  s.x = s.y = 0;
  run(w, 1, motion);
  const from = s.y;
  run(w, 1, motion);
  return from - s.y;
}

test('Wand: the stones stream through the view, leave it empty, and stream back once it is tipped', t => {
  const { w, motion, values } = wand('gemsOil', { changes: MIDDLING }), covers = [], ways = [];
  let last = w.poses();
  run(w, 110, motion, i => {
    if (i % 60) return;
    const now = w.poses();
    covers.push(covered(now, values)); ways.push(mean(now.map((p, j) => p.y - last[j].y)));
    last = now;
  });
  t.diagnostic(`${last.length} stones, covered every 2 s: ${covers.filter((_, i) => i % 4 === 0).map(c => (100 * c).toFixed(0)).join(' ')}`);
  const full = covers.findIndex(c => c > 0.3), empty = covers.findIndex((c, i) => i > full && c < 0.05), again = covers.findIndex((c, i) => i > empty && c > 0.3);
  assert.ok(full >= 0 && empty > full && again > empty, `${full}, ${empty}, ${again}`);
  assert.ok(ways[full + 1] < 0 && ways[again] > 0, `${ways[full + 1]}, ${ways[again]}`);
});

test('Wand: for the first 8 seconds stones cover much of the view and stream one way, along the wand', t => {
  for (const [name, start, changes] of /** @type {[string, string, object][]} */ ([['Gems in oil', 'gemsOil', {}], ['the contents of Retro', 'retroOil', { size: 0.14, small: 0 }], ['glass', 'gems', GLASS]])) {
    const { w, motion, values } = wand(start, { changes });
    let radial = 0, around = 0, least = 1, last = w.poses();
    run(w, 8, motion, i => {
      const now = w.poses();
      now.forEach((p, j) => {
        if (!inView(p.x, p.y, 0, values)) return;
        const vx = p.x - last[j].x, vy = p.y - last[j].y, d = Math.hypot(p.x, p.y);
        radial += Math.abs(vx * p.x + vy * p.y) / d; around += Math.abs(vy * p.x - vx * p.y) / d;
      });
      assert.ok(mean(now.map((p, j) => (p.y - last[j].y) * Math.sign(w.stones[j].sink))) < 0, `at ${i * DT} s`);
      last = now;
      if (i % 60 === 0) least = Math.min(least, covered(now, values));
    });
    t.diagnostic(`${name}: toward and from the centre ${(radial / around).toFixed(1)} times as fast as around it, covered at least ${(100 * least).toFixed(0)}%`);
    assert.ok(radial > 2 * around, `${radial / around}`);
    assert.ok(least > 0.3, `${least}`);
  }
});

test('Wand: heavier and larger stones sink faster, cord rises, and the average middling gem sinks at 0.14 a second', t => {
  assert.ok(sunk({ body: { sink: 2 } }) > 1.3 * sunk({}) && sunk({ r: 0.15 }) > 1.3 * sunk({}) && sunk({}) > 0);
  assert.ok(sunk({ body: pieceBody('cord', 1) }) < -0.02);
  const { radii, bodies } = contentsOf(valuesOf({ start: 'gemsOil', changes: MIDDLING })), speed = mean(radii.map((r, i) => sunk({ r, body: bodies[i] })));
  t.diagnostic(`the average stone: ${speed.toFixed(3)}`);
  assert.ok(Math.abs(speed - 0.14) < 0.015, `${speed}`);
});

test('Wand: thicker oil and a wand held flatter make the stones slower', () => {
  const at = motion => sunk({ motion: { ...UPRIGHT, ...motion } });
  for (const [slow, fast] of [[{ viscosity: 1 }, { viscosity: 0.5 }], [{ viscosity: 0.5 }, { viscosity: 0 }], [{ tilt: 10 }, { tilt: 45 }], [{ tilt: 45 }, {}]]) assert.ok(at(slow) > 0 && at(slow) < 0.9 * at(fast), JSON.stringify(slow));
});

test('Wand: stones and bars stay inside and never leap, even in the thinnest oil and when knobs are turned', t => {
  for (const [name, start, more] of [['gemsOil', 'gemsOil', {}], ['Retro', 'retroOil', { changes: { size: 0.14, small: 0 } }], ['thin oil', 'retroOil', { changes: { size: 0.14, small: 0, viscosity: 0 } }], ['large stones', 'retroOil', { changes: { small: 0, viscosity: 0, size: 0.35, variation: 1 } }], ['wide', 'gemsOil', { wide: 0.82 }]]) {
    const { w, motion, values } = wand(start, more), wide = more.wide ?? WAND.wide;
    let out = -Infinity, leap = 0, deep = 0, last = w.poses();
    const watch = i => {
      for (const s of w.stones) out = Math.max(out, Math.abs(s.x) + Math.abs(s.ux) + s.w - wide, Math.abs(s.y) + Math.abs(s.uy) + s.w - WAND.half);
      if (i % 2 === 0) return;
      const now = w.poses();
      now.forEach((p, j) => { leap = Math.max(leap, Math.hypot(p.x - last[j].x, p.y - last[j].y)); });
      last = now;
      // Only what the mirrors show: the piles at the ends may be pressed together.
      if (i % 60 === 1) for (const a of w.stones) for (const b of w.stones) if (a.id < b.id && a.layer === b.layer && Math.abs(a.y) < 1) deep = Math.max(deep, overlap(a, b));
    };
    run(w, 40, motion, watch);
    const same = deep, { radii, ...rest } = contentsOf({ ...values, size: values.size * 0.9 });
    w.refill(radii, rest);
    last = w.poses();
    run(w, 5, motion, watch);
    t.diagnostic(`${name}: ${last.length} stones, farthest in a frame ${leap.toFixed(4)}, deepest overlap in view ${same.toFixed(4)}`);
    assert.ok(out <= 1e-9, `${name}: ${out} beyond the glass`);
    assert.ok(leap <= 0.02, `${name}: ${leap} in a frame`);
    if (start !== 'gemsOil') continue;
    assert.ok(same < 0.02, `${name}: overlap ${same}`);
  }
});

test('Wand: the same seed gives the same motion, and more stones leave the others as they are', () => {
  const trace = seed => { const { radii, bodies } = contentsOf(valuesOf({ start: 'retroOil', changes: { size: 0.14 } })), w = createWand({ seed, radii, bodies, motion: UPRIGHT }); run(w, 3, UPRIGHT); return w.poses(); };
  assert.deepEqual(trace(3), trace(3));
  assert.notDeepEqual(trace(3), trace(4));
  const w = createWand({ seed: 1, radii: Array(40).fill(0.11), motion: UPRIGHT });
  run(w, 5, UPRIGHT);
  const before = w.poses();
  w.refill(Array(60).fill(0.11));
  assert.deepEqual(w.poses().slice(0, 40), before);
  assert.equal(w.poses().length, 60);
  w.refill([]);
  run(w, 1, UPRIGHT);
  assert.deepEqual(w.poses(), []);
  assert.equal(w.angle(), 0);
});

test('Wand: gems turn over while they sink, and lie still at the end', () => {
  const w = createWand({ seed: 1, radii: [0.11], motion: UPRIGHT }), turned = seconds => { const [{ gemTilt }] = w.poses(); run(w, seconds, UPRIGHT); return w.poses()[0].gemTilt - gemTilt; };
  // A stone that has come through tips the wand, so another one that is stuck in the middle holds it.
  assert.ok(turned(4) > 20, 'sinking');
  const held = createWand({ seed: 1, radii: [0.11, 0.05], bodies: [{}, { sink: 1e-6 }], motion: UPRIGHT });
  run(held, 60, UPRIGHT);
  held.stones[1].y = 0;
  const [before] = held.poses();
  run(held, 5, UPRIGHT);
  const [after] = held.poses();
  assert.ok(Math.abs(after.gemTilt - before.gemTilt) < 0.1 && Math.abs(after.y - before.y) < 1e-3, 'at the end');
});

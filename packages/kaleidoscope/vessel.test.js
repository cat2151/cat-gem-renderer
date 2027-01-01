import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVessel } from './vessel.js';
import { sceneOf, stoneParams } from './scene.js';
import { valuesOf } from './knobs.js';
import { fits, inView } from '../mirror/mirror.js';

const DT = 1 / 60;
const open = (start, changes = {}) => { const values = valuesOf({ start, changes }); return { values, v: createVessel(values) }; };

test('in either vessel, only gems that no mirror cuts come to the front, never at once, and all of them once they lie still', () => {
  for (const vessel of ['dry', 'wand']) for (const mirrors of [2, 3]) {
    const { values, v } = open('gems', { vessel, mirrors, glass: 0.3 });
    let last = v.poses(), came = 0, went = 0;
    // In oil the stones are slow, and few of them are whole and in view.
    for (let i = 0; i < (vessel === 'dry' ? 600 : 2400); i++) {
      v.step(DT);
      const now = v.poses();
      now.forEach((p, k) => {
        const by = p.front - last[k].front;
        assert.ok(Math.abs(by) < 0.12, `${vessel} ${mirrors}: ${by}`);
        if (by > 0) { came++; assert.ok(fits(p.x, p.y, 0.95 * p.r, values)); }
        if (by < 0) { went++; assert.ok(!fits(p.x, p.y, p.r, values)); }
        if (v.looks[k].kind !== 'gem') assert.equal(p.front, 0);
      });
      last = now;
    }
    assert.ok(came && went, `${vessel} ${mirrors}`);
  }
  const { values, v } = open('gems', { swing: 0 });
  for (let i = 0; i < 1200; i++) v.step(DT);
  const poses = v.poses();
  assert.ok(poses.some(p => p.front === 1));
  poses.forEach(p => { if (fits(p.x, p.y, p.r, values)) assert.equal(p.front, 1); if (!fits(p.x, p.y, 0.95 * p.r, values)) assert.equal(p.front, 0); });
});

test('a gem that rests against the wall does not go to and fro between the front and its place', () => {
  const { v } = open('gems');
  let turns = 0, last = v.poses(), way = last.map(() => 0);
  for (let i = 0; i < 1200; i++) {
    v.step(DT);
    const now = v.poses();
    now.forEach((p, k) => { const to = Math.sign(p.front - last[k].front); if (to) { if (to === -way[k]) turns++; way[k] = to; } });
    last = now;
  }
  assert.ok(turns / 20 / last.length < 0.25, `${turns / 20 / last.length} turns a second for each gem`);
});

test('a new number of images puts every gem at once where a vessel that starts with it has it', () => {
  const { values, v } = open('gems'), other = { ...values, n: 9 };
  v.set(other);
  assert.deepEqual(v.poses(), createVessel(other).poses());
});

test('gems at the front are drawn after all others and once, those on their way in both places', () => {
  const { values, v } = open('gems'), poses = v.poses().map((p, i) => ({ ...p, front: [0, 0.4, 1][i % 3] })).filter((_, i) => !v.looks[i].back), looks = v.looks.filter(l => !l.back);
  const stones = sceneOf(poses, looks, values), top = Math.max(...poses.map(p => p.layer));
  poses.forEach((p, i) => {
    const mine = stones.filter(s => s.x === p.x && s.y === p.y && s.r === p.r);
    assert.deepEqual(mine.map(s => [s.layer > top, s.share ?? 1]), [[[false, 1]], [[false, 1], [true, 0.4]], [[true, 1]]][i % 3]);
  });
  assert.deepEqual(stones.map(s => s.layer), stones.map(s => s.layer).sort((a, b) => a - b));
});

// Outside the star in the middle: which gems are in the wedge that the mirrors show, how many of them a line cuts or another one covers, and
// how many have come or gone since the poses before other than through the star or the wall.
function lane(poses, { n }, before) {   // without the backdrop's
  const half = Math.PI / n / 2, far = p => p.y < 0 && Math.hypot(p.x, p.y) > 1.6 * p.r / Math.sin(half);
  const seen = p => p.shown > 0 && far(p) && Math.hypot(p.x, p.y) < 1 && Math.abs(Math.atan2(p.x, -p.y)) < half;
  const all = poses.filter(seen), covers = (a, b) => a !== b && Math.hypot(a.x - b.x, a.y - b.y) < 0.8 * (a.r + b.r);
  return {
    gems: all.length,
    cut: all.filter(p => -p.y * Math.sin(half) - Math.abs(p.x) * Math.cos(half) < 0.9 * p.r).length,
    covered: all.filter(p => all.some(o => covers(p, o))).length,
    leapt: before ? poses.filter((p, i) => seen(p) !== seen(before[i]) && far(p) && far(before[i]) && Math.hypot(p.x, p.y) < 0.97).length : 0,
  };
}

test('Whole gems: with any number of images gems are neither cut nor covered outside the star, and come and go only through it and the wall', t => {
  for (const [n, seconds, changes] of [[4, 40, {}], [6, 60, {}], [9, 12, {}], [6, 70, { viscosity: 0.25 }], [4, 40, { stream: 1 }], [6, 60, { stream: 1 }], [9, 12, { stream: 1 }]]) {
    const { values, v } = open('gemsOil', { n, stream: 0, ...changes }), sum = { gems: 0, cut: 0, covered: 0, leapt: 0 };
    let before, back = 0;
    for (let i = 0; i < seconds / DT; i++) {
      const now = v.poses().filter((_, k) => !v.looks[k].back), row = lane(now, values, before);
      for (const k of Object.keys(sum)) sum[k] += row[k];
      if (before && row.gems && now.reduce((s, p, k) => s + p.y - before[k].y, 0) > 0) back++;
      before = now;
      v.step(DT);
    }
    t.diagnostic(`n ${n}, ${seconds} s: ${JSON.stringify(sum)}, streaming back in ${back} frames`);
    assert.ok(sum.gems / (seconds / DT) > 1, `n ${n}: ${sum.gems}`);
    assert.deepEqual([sum.cut, sum.covered, sum.leapt], [0, 0, 0], `n ${n}, ${seconds} s`);
    if (seconds > 12 && !values.stream) assert.ok(back > 300, `${back}`);
  }
});

test('Whole gems: a backdrop of dimmer gems lies behind them all and never comes to the front, and the wand is tipped before the view grows sparse', t => {
  const { values, v } = open('gemsOil', { stream: 0 }), spots = [], sparse = [], ways = [];
  for (let y = -0.98; y < 0; y += 0.04) for (let x = -0.3; x < 0.3; x += 0.04) if (fits(x, y, 0, values)) spots.push([x, y]);
  let last = v.poses();
  for (let i = 0; i <= 80 / DT; i++) {
    if (i % 120 === 0) {
      const now = v.poses();
      sparse.push(spots.filter(([x, y]) => !now.some(p => p.shown > 0.5 && Math.hypot(p.x - x, p.y - y) < 0.85 * p.r)).length / spots.length);
      ways.push(Math.sign(now.reduce((s, p, k) => s + p.y - last[k].y, 0)));
      now.forEach((p, k) => { if (v.looks[k].back) assert.ok(p.front === 0 && p.layer < 0); else assert.ok(p.layer >= 0); });
      last = now;
    }
    v.step(DT);
  }
  t.diagnostic(`bare every 2 s: ${sparse.map(c => (100 * c).toFixed(0)).join(' ')}`);
  assert.ok(Math.max(...sparse) < 0.3, `${Math.max(...sparse)}`);
  assert.ok(ways.includes(1) && ways.includes(-1), 'streams both ways');
  const pose = { yaw: 0, gemTilt: 0, roll: 0 }, k = v.looks.findIndex(l => l.back), { back, ...same } = v.looks[k];
  assert.ok(stoneParams(pose, v.looks[k]).exp < 0.5 * stoneParams(pose, same).exp);
  v.set({ ...values, whole: 0 });
  assert.ok(v.looks.every(l => !l.back) && v.poses().every(p => p.layer >= 0), 'none without the whole gems');
  v.set(values);
  assert.ok(v.poses().every((p, i) => p.layer < 0 === !!v.looks[i].back));
});

test('Whole gems: glass, a dry room and three mirrors are as without it', () => {
  for (const [start, changes] of [['gems', { glass: 1, vessel: 'wand' }], ['gems', {}], ['gemsOil', { mirrors: 3 }]]) {
    const [off, on] = [0, 1].map(whole => { const { v } = open(start, { ...changes, whole }); for (let i = 0; i < 60; i++) v.step(DT); return v.poses(); });
    assert.deepEqual(on, off, start);
  }
});

test('Changing palette: two hues at a time, then others; a stone that lies still in view never changes its own', () => {
  const { values, v } = open('retro'), dyed = i => v.looks[i].hue !== undefined, seenHues = new Set();
  let last = v.poses(), hues = v.looks.map(l => l.hue), still = 0, changed = 0;
  for (let i = 0; i < 24 / DT; i++) {
    v.step(DT);
    const now = v.poses(), next = v.looks.map(l => l.hue);
    now.forEach((p, k) => {
      if (!dyed(k) || !inView(p.x, p.y, p.r, values)) return;
      if (next[k] !== hues[k]) { changed++; assert.ok(Math.hypot(p.x - last[k].x, p.y - last[k].y) / DT > 0.6, `${k}`); } else still++;
    });
    last = now; hues = next;
    // Late in each mood nearly all that shows is of its two hues.
    if (i % 360 === 270) {
      const count = Array(8).fill(0);
      now.forEach((p, k) => { if (dyed(k) && inView(p.x, p.y, 0, values)) count[next[k]]++; });
      const best = count.map((c, h) => [c, h]).sort((a, b) => b[0] - a[0]);
      assert.ok((best[0][0] + best[1][0]) / count.reduce((a, b) => a + b) > 0.6, `${i}: ${count}`);
      seenHues.add(best[0][1]);
    }
  }
  assert.ok(changed && still && seenHues.size >= 3, `${changed} ${still} ${[...seenHues]}`);
});

test('Gems: two or three hues at a time, then others; a clear gem in view passes over to another colour while it tumbles and keeps its shape, one that lies still or is not clear keeps its own', t => {
  const FAMILIES = [['ruby', 'topaz', 'sphalerite', 'citrine', 'garnet'], ['sapphire', 'aquamarine', 'zircon', 'blackOpal'], ['amethyst', 'tourmaline'], ['emerald', 'peridot', 'demantoid', 'jade', 'phosphophyllite']];
  const { values, v } = open('gems'), shares = [], shown = [];
  let last = v.poses(), looks = v.looks.slice(), passing = 0, still = 0;
  for (let i = 1; i <= 32 / DT; i++) {
    v.step(DT);
    const now = v.poses();
    now.forEach((p, k) => {
      const l = v.looks[k], was = looks[k];
      if (l.back || !inView(p.x, p.y, p.r, values)) return;
      if (l.material === was.material) { still++; return; }
      passing++;
      assert.deepEqual([l.from, l.turned, l.cut], [was.material, 0, was.cut]);
      assert.ok(!['jade', 'opal', 'blackOpal'].includes(was.material) && Math.hypot(p.x - last[k].x, p.y - last[k].y) / DT > 0.6);
    });
    last = now; looks = v.looks.slice();
    // A mood takes 8 s; the first is 1 s shorter.
    if ((i * DT + 1) % 8 < 8 - 1.5 * DT) continue;
    const inside = now.map((p, k) => ({ ...p, ...looks[k] })).filter(p => !p.back && inView(p.x, p.y, 0, values)), area = list => list.reduce((s, p) => s + p.r * p.r, 0);
    const of = FAMILIES.map(f => area(inside.filter(p => f.includes(p.material))) / area(inside));
    shares.push(Math.max(...of)); shown.push(of.indexOf(Math.max(...of)));
  }
  t.diagnostic(`moods ${shown.join(' ')}, their share ${shares.map(s => s.toFixed(2)).join(' ')}; ${passing} passed over in view`);
  assert.deepEqual(shown.slice(0, 4), [0, 1, 2, 3]);
  assert.ok(Math.min(...shares) > 0.5 && passing && still);
});

test('Gems: dimmer gems of the same colours lie behind the others and never come to the front; without gems there are none', () => {
  const { v } = open('gems');
  for (let i = 0; i < 600; i++) { v.step(DT); if (i % 60 === 0) v.poses().forEach((p, k) => { if (v.looks[k].back) assert.ok(p.front === 0 && p.layer < 0); else assert.ok(p.layer >= 0); }); }
  const k = v.looks.findIndex(l => l.back), { back, ...same } = v.looks[k], pose = { yaw: 0, gemTilt: 0, roll: 0 };
  assert.ok(stoneParams(pose, v.looks[k]).exp < 0.5 * stoneParams(pose, same).exp);
  for (const [start, changes] of [['retro', {}], ['gems', { glass: 1 }]]) assert.ok(open(start, changes).v.looks.every(l => !l.back), start);
});

test('a gem on its way to another colour is drawn as the one, then as something between, then as the other', () => {
  const pose = { yaw: 0, gemTilt: 0, roll: 0 }, of = look => stoneParams(pose, { kind: 'gem', cut: 'step', ...look });
  const ruby = of({ material: 'ruby' }), sapphire = of({ material: 'sapphire' }), at = turned => of({ from: 'ruby', material: 'sapphire', turned });
  assert.deepEqual([at(0).color, at(0).color2, at(0).fluor, at(0).ior], [ruby.color, ruby.color2, ruby.fluor, ruby.ior]);
  assert.deepEqual([at(1).color, at(1).dens, at(1).fluor], [sapphire.color, sapphire.dens, 0]);
  assert.ok(![ruby.color, sapphire.color].includes(at(0.5).color) && at(0.5).dens > ruby.dens && at(0.5).dens < sapphire.dens);
});

test('Retro in oil: the stream never ends, gets now thicker and now sparser, and the hues change with it; no stone in view changes its own or leaps', t => {
  const { values, v } = open('retroOil'), MAIN = [[0, 1], [5, 4], [7, 6], [3, 2]], shown = [], bare = [];
  const spots = Array.from({ length: 6000 }, (_, i) => [2 * (i * 0.7548776662 % 1) - 1, 2 * (i * 0.5698402910 % 1) - 1]).filter(([x, y]) => inView(x, y, 0, values));
  let hues = v.looks.map(l => l.hue), last = v.poses();
  for (let i = 1; i <= 60 / DT; i++) {
    v.step(DT);
    const now = v.poses(), next = v.looks.map(l => l.hue);
    now.forEach((p, k) => {
      if (!inView(p.x, p.y, p.r, values)) return;
      assert.equal(next[k], hues[k]);
      assert.ok(Math.hypot(p.x - last[k].x, p.y - last[k].y) < 0.02, `${k}`);
    });
    hues = next; last = now;
    if (i % 60) continue;
    // Rods and cord are yellow where the others are red and orange.
    const inside = now.map((p, k) => ({ ...p, hue: next[k], kind: v.looks[k].kind })).filter(p => p.kind !== 'rods' && p.kind !== 'cord' && inView(p.x, p.y, 0, values)), area = list => list.reduce((s, p) => s + p.r * p.r, 0);
    bare.push(spots.filter(([x, y]) => !now.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < p.r * p.r)).length / spots.length);
    const clear = MAIN.findIndex(m => area(inside.filter(p => m.includes(p.hue))) > 0.85 * area(inside));
    if (clear >= 0 && shown.at(-1) !== clear) shown.push(clear);
  }
  t.diagnostic(`bare ${(100 * Math.min(...bare)).toFixed(0)} to ${(100 * Math.max(...bare)).toFixed(0)}%, moods ${shown.join(' ')}`);
  assert.deepEqual(shown.slice(0, 4), [0, 1, 2, 3]);
  assert.ok(Math.max(...bare) < 0.7 && Math.max(...bare) > Math.min(...bare) + 0.15, `${bare}`);
});

test('Retro in oil begins no more crowded than it goes on', t => {
  const { values, v } = open('retroOil'), load = [];
  for (let i = 0; i < 60 / DT; i++) { if (i % 60 === 0) load.push(v.poses().reduce((s, p) => s + (inView(p.x, p.y, 0, values) ? p.r * p.r : 0), 0)); v.step(DT); }
  const mean = list => list.reduce((a, b) => a + b) / list.length, first = mean(load.slice(0, 14)), later = mean(load.slice(14));
  t.diagnostic(`${(first / later).toFixed(2)} times as crowded in the first 14 s`);
  assert.ok(first < 1.1 * later && first > 0.6 * later);
});

test('Retro in oil leaves out some of the red and orange stones, of every size, and none of the other hues; Retro leaves out none', () => {
  const { v } = open('retroOil'), hidden = () => v.poses().map((p, k) => ({ ...p, hue: v.looks[k].hue })).filter(p => p.shown === 0), all = v.poses(), first = hidden();
  const mean = list => list.reduce((s, p) => s + p.r, 0) / list.length;
  assert.ok(Math.abs(first.length / all.length - 0.3) < 0.03 && Math.abs(mean(first) / mean(all) - 1) < 0.1, `${first.length} of ${all.length}, ${mean(first)} ${mean(all)}`);
  for (let i = 0; i < 35 / DT; i++) v.step(DT);
  assert.equal(hidden().length, 0, 'violet and pink');
  assert.ok(open('retro').v.poses().every(p => p.shown !== 0));
});

test('Endless stream leaves the dry room as it is', () => {
  const [off, on] = [0, 1].map(stream => { const { v } = open('gems', { stream }); for (let i = 0; i < 60; i++) v.step(DT); return v.poses(); });
  assert.deepEqual(on, off);
});

test('Gems in oil stream one way without end and never grow sparse; the hues change with them, and no gem in view changes its own or leaps', t => {
  const FAMILIES = [['ruby', 'topaz', 'sphalerite', 'citrine', 'garnet'], ['sapphire', 'aquamarine', 'zircon', 'blackOpal'], ['amethyst', 'tourmaline'], ['emerald', 'peridot', 'demantoid', 'jade', 'phosphophyllite']];
  const { values, v } = open('gemsOil'), spots = [], bare = [], shown = [];
  for (let y = -0.98; y < 0; y += 0.04) for (let x = -0.3; x < 0.3; x += 0.04) if (fits(x, y, 0, values)) spots.push([x, y]);
  let last = v.poses(), were = v.looks.slice();
  for (let i = 1; i <= 100 / DT; i++) {
    v.step(DT);
    const now = v.poses(), looks = v.looks;
    let sunk = 0, n = 0;
    now.forEach((p, k) => {
      if (!inView(p.x, p.y, p.r, values)) return;
      assert.equal(looks[k].material, were[k].material);
      assert.ok(Math.hypot(p.x - last[k].x, p.y - last[k].y) < 0.03, `${k}`);
      sunk += last[k].y - p.y; n++;
    });
    assert.ok(n && sunk > 0, `${i * DT} s`);
    last = now; were = looks.slice();
    if (i % 60) continue;
    bare.push(spots.filter(([x, y]) => !now.some(p => p.shown > 0.5 && Math.hypot(p.x - x, p.y - y) < 0.85 * p.r)).length / spots.length);
    const inside = now.map((p, k) => ({ ...p, ...looks[k] })).filter(p => p.shown > 0 && inView(p.x, p.y, 0, values)), area = list => list.reduce((s, p) => s + p.r * p.r, 0);
    const clear = FAMILIES.findIndex(f => area(inside.filter(p => f.includes(p.material))) > 0.85 * area(inside));
    if (clear >= 0 && shown.at(-1) !== clear) shown.push(clear);
  }
  t.diagnostic(`bare at most ${(100 * Math.max(...bare)).toFixed(0)}%, moods ${shown.join(' ')}`);
  assert.deepEqual(shown, [0, 1, 2, 3, 0]);
  assert.ok(Math.max(...bare) < 0.15, `${bare}`);
});

test('a vessel begins with the mood it is asked for, and goes on with the next', () => {
  for (const start of ['gems', 'gemsOil', 'retro', 'retroOil']) {
    const values = valuesOf({ start, changes: {} }), of = first => JSON.stringify(createVessel(values, undefined, first).looks);
    assert.equal(of(0), JSON.stringify(createVessel(values).looks));
    assert.equal(new Set([0, 1, 2, 3].map(of)).size, 4, start);
  }
});

test('without Changing palette every stone keeps its hue, and a change of another knob leaves the present ones', () => {
  const { v } = open('retro', { mood: 0 }), before = JSON.stringify(v.looks);
  for (let i = 0; i < 600; i++) v.step(DT);
  assert.equal(JSON.stringify(v.looks), before);
  const { values, v: w } = open('retro'), of = () => w.looks.map(l => l.hue);
  for (let i = 0; i < 600; i++) w.step(DT);
  const now = of();
  w.set({ ...values, depth: 1 });
  assert.deepEqual(of(), now);
});

test('Uneven collapses at 0 leave the motion as it is, and above it the stones fall otherwise', () => {
  const [none, zero, one] = [{}, { grip: 0 }, { grip: 1 }].map(changes => { const { v } = open('gems', changes); for (let i = 0; i < 300; i++) v.step(DT); return v.poses(); });
  assert.deepEqual(zero, none);
  assert.notDeepEqual(one, none);
});

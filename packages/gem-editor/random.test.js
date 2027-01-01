import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PARAMS, SUBJECTS, onTable } from '../gem/gem-renderer.js';
import { askedShow, mixParams, randomAt, randomParams, randomShow } from './random.js';
import { showsOf } from './shows.js';

const seeded = (n = 1) => () => (n = n * 16807 % 2147483647) / 2147483647;

test('Random brings every gem once before any again, never the gem shown, and every way of a gem once before any again; the order differs from round to round', () => {
  const gems = Object.keys(SUBJECTS), random = seeded(), bags = {}, rounds = [], ways = {};
  let now = { gem: 'opal', show: 'room' };
  for (let round = 0; round < 200; round++) {
    const came = [];
    for (let i = 0; i < gems.length; i++) {
      const next = randomShow(now, bags, random);
      assert.notEqual(next.gem, now.gem);
      came.push(next.gem); (ways[next.gem] ??= []).push(next.show);
      now = next;
    }
    assert.deepEqual([...came].sort(), [...gems].sort(), `round ${round}`);
    rounds.push(came.join());
  }
  assert.ok(new Set(rounds).size > 190, 'by chance');
  for (const i of gems.keys()) assert.equal(new Set(rounds.map(r => r.split(',')[i])).size, gems.length, `any gem can be number ${i + 1} of a round`);
  for (const gem of gems) {
    const all = Object.keys(showsOf(gem));
    for (let i = 0; i + all.length <= ways[gem].length; i += all.length) assert.deepEqual(ways[gem].slice(i, i + all.length).sort(), [...all].sort(), gem);
  }
});

test('a gem picked by hand counts as come, what is left of the bags goes on after a reload, and a gem that is no more is passed over', () => {
  const gems = Object.keys(SUBJECTS), random = seeded(3), bags = {};
  let now = randomShow({ gem: 'opal', show: 'room' }, bags, random);
  const came = [now.gem], byHand = bags.gems[2];
  now = { gem: byHand, show: Object.keys(showsOf(byHand))[0] };
  let kept = JSON.parse(JSON.stringify(bags));
  for (let i = 2; i < gems.length; i++) { now = randomShow(now, kept, random); came.push(now.gem); kept = JSON.parse(JSON.stringify(kept)); }
  assert.deepEqual([...came, byHand].sort(), [...gems].sort());
  assert.deepEqual(kept.gems, []);
  const left = { gems: ['none', gems[0]] };
  assert.equal(randomShow(now.gem === gems[0] ? { gem: gems[1], show: '' } : now, left, random).gem, gems[0]);
});

test('a link opens every way of every gem, the usual one when it names none there is, a random pair, or nothing', () => {
  const now = { gem: 'ruby', show: 'glow' };
  for (const gem of Object.keys(SUBJECTS)) {
    const shows = Object.keys(showsOf(gem));
    for (const show of shows) assert.deepEqual(askedShow(`?gem=${gem}&show=${show}`, now), { gem, show });
    for (const rest of ['', '&show=none', '&show=toString']) assert.deepEqual(askedShow(`?gem=${gem}${rest}`, now), { gem, show: shows[0] });
  }
  const bags = {}, same = {};
  assert.deepEqual(askedShow('?random', now, bags, seeded()), randomShow(now, same, seeded()));
  assert.deepEqual(bags, same);
  for (const search of ['', '?gem=none', '?gem=toString', '?show=glow']) assert.equal(askedShow(search, now, bags), null, search);
  assert.deepEqual(bags, same, 'only ?random takes from the bags');
});

test('random params stay on the steps of their controls and leave alone the rest, what needs a file and what has no effect; no choice is one that would not do what it says, and Padding never cuts the gem off', () => {
  const controls = [
    { g: 'mat', k: 'ior', t: 'r', min: 1.3, max: 2.8, st: 0.001 }, { g: 'mat', k: 'color', t: 'c' },
    { g: 'light', k: 'spN', t: 'r', min: 5, max: 400, st: 1, w: p => p.env === 'sparkle' },
    { g: 'light', k: 'env', t: 's', o: ['studio', 'sparkle', 'custom'] }, { g: 'light', k: 'file', t: 'f' },
    { g: 'light', k: 'tilt', t: 'r', min: -90, max: 90, st: 0.5 }, { g: 'light', k: 'bg', t: 's', o: ['room', 'garden'] },
    { g: 'anim', k: 'anim', t: 's', o: ['lights', 'spin'], off: p => p.bg === 'garden' ? ['lights'] : [] },
    { g: 'anim', k: 'frames', t: 'r', min: 1, max: 480, st: 1 }, { g: 'anim', k: 'fps', t: 'r', min: 1, max: 60, st: 1, e: 1 },
    { g: 'cam', k: 'persp', t: 'b' }, { g: 'cam', k: 'pad', t: 'r', min: -0.25, max: 1.5, st: 0.01 }, { g: 'out', k: 'bounces', t: 'r', min: 1, max: 32, st: 1 }
  ];
  const random = seeded(), before = structuredClone(DEFAULT_PARAMS), kept = ['ior', 'color', 'spN', 'env', 'tilt', 'bg', 'anim', 'frames', 'persp', 'pad'];
  const all = Array.from({ length: 2000 }, () => randomParams(DEFAULT_PARAMS, controls, random));
  assert.deepEqual(DEFAULT_PARAMS, before);
  for (const p of all) {
    assert.deepEqual(Object.keys(p), Object.keys(DEFAULT_PARAMS));
    if (!p.metal) for (const k of Object.keys(p)) if (!kept.includes(k)) assert.equal(p[k], DEFAULT_PARAMS[k], k);
    assert.ok(p.ior >= 1.3 && p.ior <= 2.8 && Math.abs(p.ior * 1000 - Math.round(p.ior * 1000)) < 1e-6, String(p.ior));
    assert.match(p.color, /^#[0-9a-f]{6}$/);
    assert.ok(p.env !== 'custom' && p.frames >= 240 && p.frames <= 480 && p.tilt >= 2 && p.tilt <= 90);
    if (p.env !== 'sparkle') assert.equal(p.spN, DEFAULT_PARAMS.spN);
    if (p.bg === 'garden') assert.equal(p.anim, 'spin', 'on a table the lights are not turned');
    assert.ok(p.pad >= 0 && p.pad <= DEFAULT_PARAMS.pad, 'all of the gem is in the picture, and no smaller than it usually is');
  }
  assert.ok(all.some(p => p.tilt < 10) && all.some(p => p.tilt > 80) && all.some(p => p.env === 'sparkle' && p.spN > 300) && all.some(p => p.persp) && all.some(p => !p.persp) && all.some(p => p.pad < 0.05) && all.some(p => p.pad > 0.3));
  assert.ok(all.some(p => p.bg === 'room' && p.anim === 'lights') && all.some(p => p.bg === 'room' && p.anim === 'spin'));
});

test('what stands out comes by Random details about as often as by Random, what no gem has comes as often as one gem, and the lamps are chosen for the place chosen', () => {
  const controls = [
    { g: 'mat', k: 'color2', t: 'c', fb: 'color' }, { g: 'mat', k: 'milk', t: 'r', min: 0, max: 6, st: 0.01 }, { g: 'mat', k: 'bubbles', t: 'r', min: 0, max: 12, st: 1 }, { g: 'mat', k: 'opal', t: 'r', min: 0, max: 1, st: 0.01 },
    { g: 'shape', k: 'cut', t: 's', o: ['brilliant', 'step', 'cabochon', 'crystal', 'octa'], w: p => !p.metal },
    { g: 'light', k: 'env', t: 's', o: ['studio', 'window', 'haze', 'glint', 'arcs', 'sparkle', 'rings', 'soft', 'custom'], w: p => !onTable(p.bg) },
    { g: 'light', k: 'bg', t: 's', o: ['transparent', 'color', 'env', 'room', 'garden', 'cabinet', 'salon', 'check', 'checkTable'] },
    { g: 'cam', k: 'persp', t: 'b' }, { g: 'cam', k: 'exp', t: 'r', min: 0.1, max: 4, st: 0.01 }
  ];
  const stones = Object.keys(SUBJECTS).filter(gem => !SUBJECTS[gem].metal), ways = stones.map(gem => Object.values(showsOf(gem))), one = 1 / Object.keys(SUBJECTS).length;
  const byRandom = ok => ways.reduce((sum, all) => sum + all.filter(ok).length / all.length, 0) / ways.length;
  const random = seeded(21), before = { ...DEFAULT_PARAMS, bg: 'garden', env: /** @type {const} */ ('studio') };
  const all = Array.from({ length: 6000 }, () => randomParams(before, controls, random)), share = ok => all.filter(ok).length / all.length;
  const near = (what, a, b) => assert.ok(Math.abs(a - b) < 0.03, `${what}: ${a}, not about ${b}`);
  for (const [what, ok] of Object.entries({ opal: p => p.opal > 0, milk: p => p.milk > 0, 'a second colour': p => p.color2 !== '' })) near(what, share(ok), byRandom(ok));
  for (const cut of ['brilliant', 'step', 'cabochon']) near(cut, share(p => p.cut === cut), byRandom(p => p.cut === cut) * (1 - 2 * one) * (1 - one));
  for (const [what, ok] of Object.entries({ bubbles: p => p.bubbles > 0, crystal: p => p.cut === 'crystal', octa: p => p.cut === 'octa', 'no perspective': p => !p.persp })) near(what, share(ok), one);
  for (const env of ['sparkle', 'rings']) assert.ok(share(p => !onTable(p.bg) && p.env === env) > 0.1, `${env}, though the picture before was on a table`);
  assert.ok(share(p => p.exp > 3) > 0.005, 'every value can come');
  const bar = Array.from({ length: 2000 }, () => randomParams({ ...before, .../** @type {any} */ (showsOf('goldBar').salon) }, controls, random));
  for (const some of [all, bar]) {
    assert.ok(some.every(p => !!p.metal === (p.cut === 'bar')), 'a bar is of metal and a stone is not');
    near('bars', some.filter(p => p.metal).length / some.length, one);
  }
  const turns = ['tilt', 'yaw', 'roll'].map(k => ({ g: 'light', k, t: 'r', min: k === 'tilt' ? -90 : -180, max: k === 'tilt' ? 90 : 180, st: 0.5 }));
  assert.ok(Array.from({ length: 500 }, () => randomParams({ ...before, tilt: -50, roll: 180 }, turns, random)).every(p => p.roll === 0 && p.tilt >= 2), 'never upside down');
  const lies = [...turns, controls.find(c => c.k === 'bg'), { g: 'light', k: 'facing', t: 'r', min: -180, max: 180, st: 1, w: p => onTable(p.bg) }];
  const bars = Array.from({ length: 4000 }, () => randomParams(before, lies, random)).filter(p => p.metal), away = p => Math.abs(((p.yaw + (onTable(p.bg) ? p.facing : 0)) % 360 + 540) % 360 - 180);
  assert.ok(bars.length > 100 && bars.every(p => away(p) <= 60 && p.yaw >= -180 && p.yaw <= 180) && bars.some(p => away(p) > 50), 'the marks of a bar can be read');
  const pad = { g: 'cam', k: 'pad', t: 'r', min: -0.25, max: 1.5, st: 0.01 }, usually = showsOf('goldBar').salon;
  assert.ok(Array.from({ length: 200 }, () => randomParams(usually, [pad], random)).every(p => p.pad >= 0 && p.pad <= (p.metal ? usually : DEFAULT_PARAMS).pad), 'nor is any smaller than it usually is');
});

// a table like the editor's: some of every kind of control, and the choice that a table rules out
const LOOK = [
  { g: 'mat', k: 'ior', t: 'r', min: 1.3, max: 2.8, st: 0.001 }, { g: 'mat', k: 'color', t: 'c' }, { g: 'mat', k: 'color2', t: 'c', fb: 'color' },
  { g: 'mat', k: 'bubbles', t: 'r', min: 0, max: 12, st: 1 },
  { g: 'shape', k: 'cut', t: 's', o: ['brilliant', 'step', 'cabochon', 'crystal', 'octa'] }, { g: 'shape', k: 'segs', t: 's', o: [16, 24, 32, 48], n: 1 },
  { g: 'shape', k: 'dbl', t: 'b' },
  { g: 'light', k: 'env', t: 's', o: ['studio', 'sparkle', 'custom'] }, { g: 'light', k: 'file', t: 'f' },
  { g: 'light', k: 'spN', t: 'r', min: 5, max: 400, st: 1, w: p => p.env === 'sparkle' }, { g: 'light', k: 'seed', t: 'r', min: 1, max: 99, st: 1, w: p => p.env === 'sparkle' },
  { g: 'light', k: 'tilt', t: 'r', min: -90, max: 90, st: 0.5 }, { g: 'light', k: 'bg', t: 's', o: ['transparent', 'room', 'cabinet', 'garden'] },
  { g: 'anim', k: 'anim', t: 's', o: ['lights', 'spin', 'both', 'none'], off: p => onTable(p.bg) ? ['lights', 'both'] : [] },
  { g: 'anim', k: 'frames', t: 'r', min: 1, max: 480, st: 1 }, { g: 'anim', k: 'fps', t: 'r', min: 1, max: 60, st: 1, e: 1 },
  { g: 'cam', k: 'persp', t: 'b' }, { g: 'cam', k: 'pad', t: 'r', min: -0.25, max: 1.5, st: 0.01 }, { g: 'cam', k: 'exp', t: 'r', min: 0.1, max: 4, st: 0.01 },
  { g: 'out', k: 'bounces', t: 'r', min: 1, max: 32, st: 1 }, { g: 'out', k: 'spec', t: 's', o: [1, 3, 4, 6, 8], n: 1 }
];
const APART = ['cut', 'segs', 'dbl', 'env', 'seed', 'bg', 'anim', 'persp'];
const NUMBERS = LOOK.filter(c => c.t === 'r' && c.k !== 'seed' && !c.e), COLOURS = ['color', 'color2'];
/** Pairs of params as a press of the button has them: what is shown, and what was chosen from it. */
function* draws(count, random) {
  let before = /** @type {Record<string, any>} */ (structuredClone(DEFAULT_PARAMS));
  for (let i = 0; i < count; i++) {
    const target = /** @type {Record<string, any>} */ (randomParams(before, LOOK, random)), at = randomAt(LOOK, random);
    yield { before, target, at };
    // as a press with the fader part of the way goes on from the picture shown
    before = mixParams(before, target, at, Math.floor(random() * 11) / 10, LOOK);
  }
}

test('the places where the choices change over are numbers below 1, one for each control for the look that has nothing in between', () => {
  const at = randomAt(LOOK, seeded());
  assert.deepEqual(Object.keys(at).sort(), [...APART].sort());
  for (let i = 0, random = seeded(5); i < 2000; i++) for (const v of Object.values(randomAt(LOOK, random))) assert.ok(v >= 0 && v < 1);
  assert.notDeepEqual(randomAt(LOOK, seeded(2)), at);
});

test('mixed params are the ones before at 0 and the chosen ones at 1, with no leap next to either end', () => {
  let leaps = 0;
  for (const { before, target, at } of draws(300, seeded(11))) {
    const [was, aim] = [structuredClone(before), structuredClone(target)];
    assert.deepEqual(mixParams(before, target, at, 0, LOOK), before);
    assert.deepEqual(mixParams(before, target, at, 1, LOOK), target);
    assert.notEqual(mixParams(before, target, at, 0, LOOK), before, 'a copy');
    assert.deepEqual([before, target], [was, aim], 'neither is changed');
    assert.deepEqual(Object.keys(mixParams(before, target, at, 0.5, LOOK)), Object.keys(before));
    const first = mixParams(before, target, at, 1e-9, LOOK), last = mixParams(before, target, at, 1 - 1e-9, LOOK);
    for (const c of NUMBERS) { assert.equal(first[c.k], before[c.k], c.k); assert.equal(last[c.k], target[c.k], c.k); }
    for (const k of COLOURS) { assert.equal(first[k] || first.color, before[k] || before.color, k); assert.equal(last[k] || last.color, target[k] || target.color, k); }
    // only the tilt of a gem that comes onto a table, or leaves one, has to leap
    for (const k of APART) if (first[k] !== before[k] || last[k] !== target[k]) leaps++;
  }
  assert.ok(leaps < 20, `${leaps} choices changed over within a billionth of an end`);
});

test('as the amount rises, numbers and colours go evenly from one end to the other on the steps of their controls', () => {
  const moved = new Set();
  for (const { before, target, at } of draws(200, seeded(7))) {
    const way = Array.from({ length: 101 }, (_, i) => mixParams(before, target, at, i / 100, LOOK));
    const table = way.some(p => onTable(p.bg));
    for (const c of NUMBERS) {
      // a table lifts the tilt to where the gem shows, wherever the ends are
      if (c.k === 'tilt' && table) continue;
      const [low, high] = [Math.min(before[c.k], target[c.k]), Math.max(before[c.k], target[c.k])], up = target[c.k] >= before[c.k];
      for (const [i, p] of way.entries()) {
        const v = p[c.k], steps = (v - c.min) / c.st;
        assert.ok(v >= low && v <= high, `${c.k} ${v} at ${i}`);
        assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6 || v === before[c.k] || v === target[c.k], `${c.k} ${v} is on no step`);
        if (i) assert.ok(up ? v >= way[i - 1][c.k] : v <= way[i - 1][c.k], `${c.k} turns back at ${i}`);
      }
      if (way[50][c.k] !== before[c.k] && way[50][c.k] !== target[c.k]) moved.add(c.k);
    }
    for (const k of COLOURS) {
      const parts = p => [1, 3, 5].map(i => parseInt((p[k] || p.color).slice(i, i + 2), 16));
      for (const [i, p] of way.entries()) {
        if (p[k] !== '') assert.match(p[k], /^#[0-9a-f]{6}$/, k);
        if (!i) continue;
        for (const [n, v] of parts(p).entries()) assert.ok(parts(target)[n] >= parts(before)[n] ? v >= parts(way[i - 1])[n] : v <= parts(way[i - 1])[n], `${k} turns back at ${i}`);
      }
      if (way[50][k] !== before[k] && way[50][k] !== target[k]) moved.add(k);
    }
  }
  assert.deepEqual([...moved].sort(), [...NUMBERS.map(c => c.k).filter(k => k !== 'bounces'), ...COLOURS].sort(), 'each was part of the way at the middle of some');
});

test('on the way between a stone and a bar the metal and the shape change over together', () => {
  const stone = { ...DEFAULT_PARAMS }, bar = showsOf('goldBar').salon, at = { ...randomAt(LOOK, seeded()), cut: 0.4 };
  for (const [from, to] of [[stone, bar], [bar, stone]]) for (let i = 0; i <= 100; i++) {
    const p = mixParams(from, to, at, i / 100, LOOK), end = i > 40 ? to : from;
    assert.deepEqual([p.metal, p.cut], [end.metal, end.cut], String(i));
  }
});

test('a number that starts off the steps of its control never goes past either end', () => {
  const before = { ...DEFAULT_PARAMS, exp: 1.234 }, target = { ...DEFAULT_PARAMS, exp: 1.25 };
  const way = Array.from({ length: 101 }, (_, i) => mixParams(before, target, {}, i / 100, LOOK).exp);
  assert.deepEqual([...new Set(way)], [1.234, 1.24, 1.25]);
});

test('each choice changes over once, just past its place, each at a place of its own, and the same places give the same params again', () => {
  const places = new Set();
  let ruled = 0;
  for (const { before, target, at } of draws(300, seeded(3))) {
    const way = Array.from({ length: 101 }, (_, i) => mixParams(before, target, at, i / 100, LOOK));
    assert.deepEqual(Array.from({ length: 101 }, (_, i) => mixParams(before, target, { ...at }, i / 100, LOOK)), way);
    for (const k of APART) {
      const turns = way.flatMap((p, i) => i && p[k] !== way[i - 1][k] ? [i] : []);
      for (const p of way) assert.ok(p[k] === before[k] || p[k] === target[k], k);
      if (before[k] === target[k]) { assert.deepEqual(turns, [], k); continue; }
      assert.equal(turns.length, 1, `${k} changes over ${turns.length} times`);
      // the first amount past the place; what a table rules out changes over with the table instead
      const past = v => Math.floor(v * 100 + 1e-9) + 1;
      if (k === 'anim' && turns[0] !== past(at[k])) { assert.equal(turns[0], past(at.bg)); ruled++; } else assert.equal(turns[0], past(at[k]), k);
      places.add(turns[0]);
    }
    const all = APART.filter(k => before[k] !== target[k]).map(k => way.findIndex(p => p[k] === target[k]));
    if (all.length > 4) assert.ok(new Set(all).size > 1, 'not all at once');
  }
  assert.ok(places.size > 90 && ruled > 5, `${places.size} places, ${ruled} ruled`);
});

test('no mixed params have a choice that would not do what it says on a table, or show a gem on a table from below', () => {
  let tables = 0, lifted = 0, gaveWay = 0;
  for (const { before: drawn, target, at } of draws(2000, seeded(9))) {
    // turned by hand to be seen from below, which the button never does
    const before = onTable(drawn.bg) ? drawn : { ...drawn, tilt: -drawn.tilt };
    for (let i = 0; i <= 10; i++) {
      const p = /** @type {Record<string, any>} */ (mixParams(before, target, at, i / 10, LOOK));
      if (!onTable(p.bg)) continue;
      tables++;
      assert.ok(!['lights', 'both'].includes(p.anim), `${p.anim} on ${p.bg} at ${i}`);
      assert.ok(p.tilt >= 2, `tilt ${p.tilt} on ${p.bg} at ${i}`);
      if (p.tilt === 2 && Math.min(before.tilt, target.tilt) < 2 && i > 0 && i < 10) lifted++;
      if (p.anim !== (i / 10 > at.anim ? target : before).anim) gaveWay++;
    }
  }
  assert.ok(tables > 5000 && lifted > 50 && gaveWay > 50, `${tables} on a table, ${lifted} lifted, ${gaveWay} gave way`);
});

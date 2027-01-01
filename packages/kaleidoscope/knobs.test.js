import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES } from '../language/language.js';
import { GROUPS, KNOBS, PAUSE, STARTS, UNREAL, VESSELS, readState, unreal, valuesOf } from './knobs.js';

test('every knob has a group and, at every starting point, a value its slider can show', () => {
  assert.equal(new Set(KNOBS.map(k => k.id)).size, KNOBS.length);
  for (const k of KNOBS) {
    assert.ok(GROUPS.some(g => g.id === k.group), k.id);
    for (const { id } of STARTS) {
      const v = k.start[id], steps = (v - k.min) / k.step;
      assert.ok(v >= k.min && v <= k.max && Math.abs(steps - Math.round(steps)) < 1e-9, `${k.id} at ${id}: ${v}`);
    }
  }
});

test('every starting point has a vessel, and every vessel knobs of its own', () => {
  const its = Object.fromEntries(STARTS.map(s => [s.id, s.vessel]));
  assert.deepEqual(its, { gems: 'dry', retro: 'dry', gemsOil: 'wand', retroOil: 'wand' });
  const of = vessel => KNOBS.filter(k => k.vessel === vessel).map(k => k.id);
  assert.deepEqual(VESSELS.map(v => [v.id, of(v.id)]), [['dry', ['fill', 'swing', 'period', 'fall', 'grip', 'idle', 'turn']], ['wand', ['viscosity', 'tilt', 'stream', 'whole']]]);
});

test('Retro in oil has mirrors of its own, smaller stones, and all else of Retro', () => {
  const [retro, its] = ['retro', 'retroOil'].map(start => valuesOf({ start, changes: {} }));
  for (const { id, vessel } of KNOBS) if (vessel !== 'dry' && !['size', 'mirrors', 'reflectance', 'age'].includes(id)) assert.equal(its[id], retro[id], id);
  assert.deepEqual([retro.mirrors, its.mirrors], [3, 2]);
  assert.ok(its.size < 0.4 * retro.size);
});

test('what is not as in a real kaleidoscope is told for the knobs of the vessel in use, and only where it shows', () => {
  const told = (start, changes = {}, gems = true) => unreal(valuesOf({ start, changes }), gems).map(k => k.id);
  assert.deepEqual(told('gems'), ['mood', 'fall', 'idle', 'turn']);
  assert.deepEqual(told('gems', { glass: 1 }, false), ['fall', 'turn'], 'glass does not turn over by itself and keeps its colour');
  assert.deepEqual(told('gems', { mood: 0, idle: 0, turn: 0 }), ['fall']);
  assert.deepEqual(told('gems', { fall: 1 }), ['mood', 'fall', 'idle', 'turn'], 'the fall is slower than a real one at any value');
  assert.deepEqual(told('gemsOil'), ['mood', 'stream', 'whole']);
  assert.deepEqual(told('gemsOil', { mirrors: 3 }), ['mood', 'stream'], 'three mirrors have no lane');
  assert.deepEqual(told('gemsOil', {}, false), ['stream'], 'glass does not keep to it');
  assert.deepEqual(told('retro', {}, false), ['mood', 'fall', 'grip']);
  assert.deepEqual(told('retroOil', {}, false), ['mood', 'stream']);
  assert.deepEqual(told('retro', { retro: 0, small: 0 }, false), ['fall', 'grip'], 'only the traditional contents change their hues');
  assert.deepEqual(told('retro', { retro: 0 }, false), ['mood', 'fall', 'grip'], 'and the small bits');
  assert.deepEqual(told('gems', { vessel: 'wand' }), ['mood'], 'the wand is tipped over');
  assert.deepEqual(told('gemsOil', { vessel: 'dry' }), ['mood', 'fall', 'idle', 'turn']);
});

test('everything has a name, and everything but the groups a tooltip, in every language', () => {
  const inBoth = (text, of) => {
    assert.deepEqual(Object.keys(text).sort(), Object.keys(LANGUAGES).sort(), of);
    assert.match(text.en, /^[\x20-\x7e×]+$/, of);
    assert.match(text.ja, /[ぁ-んァ-ヶ一-龠]/, of);
  };
  for (const item of [...GROUPS, ...STARTS, ...KNOBS, ...VESSELS, PAUSE, UNREAL]) {
    const of = item.id ?? item.name.en;
    inBoth(item.name, of);
    if (!GROUPS.includes(item)) inBoth(item.tip, of);
  }
});

test('a tooltip calls a knob by the name it has in that language', () => {
  const items = [...STARTS, ...KNOBS, ...VESSELS, PAUSE, UNREAL], words = [...STARTS, ...KNOBS].map(k => k.name.en).filter(name => name.length > 1);
  for (const { id, tip } of items) for (const word of words) assert.ok(!tip.ja.includes(word), `${id}: ${word}`);
});

test('a kept state comes back; what cannot be read or is out of range does not break the page', () => {
  const state = { start: 'retro', changes: { n: 9, uneven: 0 } };
  assert.deepEqual(readState(JSON.stringify(state)), state);
  const v = valuesOf(state);
  assert.deepEqual([v.n, v.uneven, v.age], [9, 0, 0.4]);
  const fresh = { start: 'gems', changes: {} };
  for (const bad of [null, '', '{', 'null', '7', '{"start":"gone","changes":{"n":9}}', '{"start":"real","changes":{}}']) assert.deepEqual(readState(bad), fresh, String(bad));
  assert.deepEqual(readState('{"start":"gemsOil","changes":{"n":99,"mirrors":"3","speed":null,"gone":1}}'), { start: 'gemsOil', changes: { n: 12 } });
  assert.deepEqual(readState('{"start":"gemsOil"}'), { start: 'gemsOil', changes: {} });
  const wand = { start: 'gems', changes: { vessel: 'wand' } };
  assert.deepEqual(readState(JSON.stringify(wand)), wand);
  assert.equal(valuesOf(wand).vessel, 'wand');
  // Knobs and vessels that there are no more.
  assert.deepEqual(readState('{"start":"retro","changes":{"vessel":"eddies","speed":2,"wear":1,"petals":0.3}}'), { start: 'retro', changes: {} });
});

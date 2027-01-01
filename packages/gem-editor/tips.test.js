import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, METALS } from '../gem/gem-renderer.js';
import { REAL_STONES, RULES } from '../gem/realism.js';
import { breakdownTips, markTip } from './tips.js';

const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/;

test('the stone tooltip gives the range and every source, and stays under 1000 characters', () => {
  for (const language of ['en', 'ja']) for (const [gem, real] of Object.entries(REAL_STONES)) {
    const { stone } = breakdownTips(gem, language);
    for (const url of Object.values(real.sources).flat()) assert.ok(stone.includes(url), `${gem} ${url}`);
    for (const v of [...real.ior, ...real.disp ?? []]) assert.ok(stone.includes(v), `${gem} ${v}`);
    assert.ok(stone.length <= 1000, `${gem} ${language}: ${stone.length} characters`);
  }
});

test('a stone whose dispersion no source gives says so instead of a range', () => {
  assert.match(breakdownTips('phosphophyllite', 'en').stone, /^Real values: IOR 1\.595–1\.621, dispersion not known \(no source gives a number\)\.$/m);
  assert.match(breakdownTips('phosphophyllite', 'ja').stone, /^実物の値: 屈折率 1\.595–1\.621、分散は不明（数値のある資料が無い）。$/m);
});

test('every tooltip is in the language asked for', () => {
  const all = language => [...Object.keys(MATERIALS), null].flatMap(gem => Object.values(breakdownTips(gem, language)))
    .concat(Object.keys(METALS).flatMap(metal => Object.values(breakdownTips(null, language, metal))))
    .concat(['ior', 'disp', 'color', 'color2', 'dens', 'fluor', 'sat', 'spec', 'starI', 'bloomI', 'rain', 'dof', 'mblur', 'shimmer', 'linger', 'bLean', 'stamp'].map(k => markTip(k, 'ruby', language)));
  for (const tip of all('ja')) assert.match(tip, JAPANESE);
  for (const tip of all('en')) assert.doesNotMatch(tip, JAPANESE);
});

test('the tooltip of a metal tells what its picture is computed from, with the source of the measurement, and nothing of stones', () => {
  for (const language of ['en', 'ja']) for (const [metal, { source }] of Object.entries(METALS)) {
    const tips = breakdownTips(null, language, metal);
    assert.ok(tips.stone.includes(source) && tips.stone.includes('n') && tips.stone.length <= 1000, `${metal} ${language}`);
    for (const tip of [tips.stone, tips.altered]) assert.doesNotMatch(tip, /stone|石/, `${metal} ${language}`);
  }
  assert.equal(breakdownTips('ruby', 'en', 'unobtainium').stone, breakdownTips('ruby', 'en').stone, 'a metal there is not is no metal');
});

test('what differs from a real bar and the effects on how bright a light looks name what they rest on', () => {
  for (const language of ['en', 'ja']) {
    for (const key of ['bLean', 'stamp']) assert.ok(markTip(key, null, language).endsWith(`\n${RULES}`), `${key} ${language}`);
    for (const key of ['linger', 'shimmer']) assert.match(markTip(key, null, language), /\nhttps:\/\/doi\.org\/\S+$/, `${key} ${language}`);
    assert.match(markTip('bloomI', null, language), /\nhttps:\/\/doi\.org\/\S+\nhttps:\/\/hdl\.handle\.net\/\S+$/, `bloomI ${language}`);
  }
});

test('an unknown stone gets no real values', () => {
  assert.match(breakdownTips(null, 'en').stone, /none of the stones/);
});

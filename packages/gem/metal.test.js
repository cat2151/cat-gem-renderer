// How much light a metal mirrors and in what colour: Node only, no WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { METALS, MIRROR_STEPS, metalOf, mirrorColours, mirrorHex, mirrorShare } from './metal.js';

test('head-on, a surface mirrors the share that the textbook formula gives, for glass and for a metal', () => {
  for (const [n, k] of [[1.5, 0], [2.42, 0], [0.43, 2.455], [1.46, 1.958], [0.14, 4.542]]) {
    const formula = ((n - 1) ** 2 + k * k) / ((n + 1) ** 2 + k * k);
    assert.ok(Math.abs(mirrorShare(n, k, 1) - formula) < 1e-12, `${n} ${k}`);
  }
  assert.ok(Math.abs(mirrorShare(1.5, 0, 1) - 0.04) < 1e-12);
});

test('glass at a slant mirrors what Fresnel\'s equations for a clear medium give', () => {
  const n = 1.5;
  for (const c of [0.95, 0.7, 0.4, 0.1]) {
    const ct = Math.sqrt(1 - (1 - c * c) / (n * n)), rs = ((c - n * ct) / (c + n * ct)) ** 2, rp = ((n * c - ct) / (n * c + ct)) ** 2;
    assert.ok(Math.abs(mirrorShare(n, 0, c) - (rs + rp) / 2) < 1e-12, String(c));
  }
});

test('a surface mirrors all the light that grazes it, and never more than there is', () => {
  for (const [n, k] of [[1.5, 0], [0.43, 2.455], [1.46, 1.958]]) {
    assert.ok(mirrorShare(n, k, 1e-6) > 0.9999 && mirrorShare(n, k, 0) === 1);
    for (let c = 0.01; c <= 1; c += 0.01) { const share = mirrorShare(n, k, c); assert.ok(share > 0 && share <= 1, `${n} ${k} ${c}: ${share}`); }
  }
});

test('the table of gold covers the light that the picture is made of, in order', () => {
  const { nk } = METALS.gold;
  assert.ok(nk[0][0] <= 0.4 && nk.at(-1)[0] >= 0.7);
  for (let i = 1; i < nk.length; i++) assert.ok(nk[i][0] > nk[i - 1][0]);
  assert.match(METALS.gold.source, /^https:\/\//);
});

test('gold mirrors red and green light well and blue light poorly, and at a grazing angle every colour', () => {
  const colours = mirrorColours('gold'), at = s => Array.from(colours.subarray(s * 3, s * 3 + 3));
  assert.equal(colours.length, MIRROR_STEPS * 3);
  const [r, g, b] = at(MIRROR_STEPS - 1);
  assert.ok(r > 0.9 && r <= 1 && g > 0.6 && g < r && b > 0.2 && b < 0.6 * g, `head-on ${[r, g, b]}`);
  for (const v of at(0)) assert.ok(Math.abs(v - 1) < 1e-6, `grazing ${at(0)}`);
  // towards the grazing angle the blue comes up to the others
  assert.ok(at(3)[2] > 2 * b && at(3)[2] < 1, `near grazing ${at(3)}`);
  for (const v of colours) assert.ok(v >= 0 && v <= 1);
  assert.equal(mirrorColours('gold'), colours, 'worked out once');
});

test('the colour of gold as a hex colour is a deep yellow', () => {
  const hex = mirrorHex('gold'), [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  assert.match(hex, /^#[0-9a-f]{6}$/);
  assert.ok(r > 240 && g > 190 && g < 235 && b > 90 && b < 180, hex);
});

test('params are of a metal only when they name one there is', () => {
  assert.equal(metalOf({ metal: 'gold' }), METALS.gold);
  for (const metal of ['', 'toString', 'unobtainium', undefined]) assert.equal(metalOf({ metal }), null, String(metal));
});

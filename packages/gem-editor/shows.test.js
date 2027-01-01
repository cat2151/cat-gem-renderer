import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PARAMS, SUBJECTS, PLACES, buildGeometry, normalizeParams } from '../gem/gem-renderer.js';
import { camera } from '../gem/optics.js';
import { stage } from '../gem/places.js';
import { SHOW_NAMES } from './labels.js';
import { showsOf, usual } from './shows.js';

test('every gem but the opals has several ways to show it, the usual one first and places before the rest, each with a name and with params that exist', () => {
  const used = new Set();
  for (const gem of Object.keys(SUBJECTS)) {
    const ways = Object.entries(showsOf(gem)), names = ways.map(([name]) => name), places = names.map(name => Object.hasOwn(PLACES, name));
    assert.equal(ways.length >= 2, !['opal', 'blackOpal'].includes(gem), gem);
    assert.deepEqual(ways[0][1], usual(gem), gem);
    assert.deepEqual(places, [...places].sort((a, b) => Number(b) - Number(a)), `${gem}: ${names}`);
    for (const [name, params] of ways) {
      used.add(name);
      assert.deepEqual(Object.keys(params).filter(k => !Object.hasOwn(DEFAULT_PARAMS, k)), [], `${gem} ${name}`);
      if (Object.hasOwn(PLACES, name)) assert.equal(params.bg, name, gem);
    }
  }
  assert.deepEqual([...used].sort(), Object.keys(SHOW_NAMES).sort());
});

const all = () => Object.keys(SUBJECTS).flatMap(gem => Object.entries(showsOf(gem)).map(([name, params]) => ({ gem, name, params })));

test('a way with an afterglow or with shimmering rays has what they need to be in the picture: motion, a star', () => {
  for (const { gem, name, params: p } of all()) {
    if (p.linger > 0) assert.ok(p.anim !== 'none' && p.amount !== 0 && p.frames > 1, `${gem} ${name} stands still`);
    if (p.shimmer > 0) assert.ok(p.starI > 0 && p.starN > 0, `${gem} ${name} has no star`);
  }
});

test('every way to show a cut stone has the two effects on how bright a sparkle looks, and no way to show a round stone or the gold bar has them', () => {
  for (const { gem, name, params } of all()) {
    const cut = !['cabochon', 'bar'].includes(usual(gem).cut);
    assert.deepEqual([params.linger, params.shimmer], cut ? [5, 0.6] : [0, 0], `${gem} ${name}`);
  }
  // nothing on these flashes for a frame or two: what is bright on them is wide and moves slowly
  assert.deepEqual(Object.keys(SUBJECTS).filter(gem => usual(gem).linger === 0), ['jade', 'amber', 'opal', 'blackOpal', 'goldBar']);
});

test('the gold bar lies with its narrower face up in two places, and in a third way only the one who looks at it moves', () => {
  const ways = showsOf('goldBar'), bar = usual('goldBar');
  assert.deepEqual(Object.keys(ways), ['cabinet', 'salon', 'flowing']);
  for (const [name, p] of Object.entries(ways)) {
    assert.ok(p.metal === 'gold' && p.cut === 'bar' && p.bLean > 0 && p.stamp > 0, name);
    assert.ok(p.tilt > PLACES[p.bg].look && p.tilt === bar.tilt, `${name}: from higher than a gem, so that the marks on top can be read`);
    assert.equal(p.starI, 0, `${name}: no star, which draws a lattice along an edge as it turns past the rows of pixels`);
  }
  assert.ok(ways.salon.bloomI > 0 && ways.salon.bloomF > 0, 'in the salon, where a face mirrors a window several times as bright as white, the glow thins out away from the light');
  const { flowing } = ways;
  assert.deepEqual(Object.keys(flowing).filter(k => flowing[k] !== bar[k]).sort(), ['amount', 'anim', 'facing', 'yaw'], 'the room, its lights and the bar are the usual ones');
  assert.ok(flowing.anim === 'sway' && flowing.amount <= 15 && flowing.tilt - 0.35 * flowing.amount > PLACES[flowing.bg].look, 'the head moves a little, and never so low that the marks cannot be read');
  assert.equal(flowing.facing, 180, 'turned round, so that the marks are read from the side to which the top mirrors a lamp');
});

// The corners of a thing with flat faces alone: where three faces meet and no other face cuts the point off.
function cornersOf({ planes, count }) {
  const face = i => [planes[i * 4], planes[i * 4 + 1], planes[i * 4 + 2], planes[i * 4 + 3]], corners = [];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) for (let k = j + 1; k < count; k++) {
    const a = face(i), b = face(j), c = face(k), bc = cross(b, c), ca = cross(c, a), ab = cross(a, b), det = dot(a, bc);
    if (Math.abs(det) < 1e-9) continue;
    const x = [0, 1, 2].map(n => (a[3] * bc[n] + b[3] * ca[n] + c[3] * ab[n]) / det);
    if (Array.from({ length: count }, (_, n) => face(n)).every(f => dot(f, x) <= f[3] + 1e-6)) corners.push(x);
  }
  return corners;
}

test('the gold bar comes nearer than a gem, which needs room for its rays, and all of it stays in what the editor shows of the picture throughout every way to show it', () => {
  assert.ok(usual('goldBar').pad < DEFAULT_PARAMS.pad);
  // The picture of the editor is wider than its view where that is narrower than it is tall, and only its middle is seen.
  const shown = 100 / Number(readFileSync(new URL('./index.html', import.meta.url), 'utf8').match(/\.view canvas\{[^}]*width:(\d+)cqmin/)[1]);
  assert.ok(shown > 0.8 && shown < 0.9, String(shown));
  for (const [name, way] of Object.entries(showsOf('goldBar'))) {
    const p = normalizeParams(way), geo = buildGeometry(p), corners = cornersOf(geo), { camD, view } = camera(p, geo.radius);
    assert.equal(corners.length, 8, name);
    let far = 0;
    for (let frame = 0; frame < p.frames; frame++) {
      const { M } = stage(p, geo, frame / p.frames);
      for (const x of corners) {
        const [right, up, near] = [0, 1, 2].map(i => M[i * 3] * x[0] + M[i * 3 + 1] * x[1] + M[i * 3 + 2] * x[2]);
        far = Math.max(far, Math.abs(right) / ((camD - near) * view), Math.abs(up) / ((camD - near) * view));
      }
    }
    // 0.76 is as far as a gem comes at its own distance
    assert.ok(far > 0.76 && far < shown - 0.015, `${name}: its corners come to ${far.toFixed(3)} of the way from the middle of the picture to its edge`);
  }
});

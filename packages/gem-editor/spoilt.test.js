import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PARAMS } from '../gem/gem-renderer.js';
import { spoiltBy, spreadOf } from './spoilt.js';

/** Draws a square gem, whose pixels are `shade`, before a white background, as a renderer would. */
const drawn = shade => (params, { size }) => {
  const data = new Uint8ClampedArray(4 * size * size), table = params.bg === 'garden';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const gem = x > size / 4 && x < size * 3 / 4 && y > size / 4 && y < size * 3 / 4, v = !gem ? [255, 255, 255] : params.exp === 0 ? [0, 0, 0] : params.exp === 1e5 ? [255, 255, 255] : shade(x, y);
    data.set([...v, gem || table || params.bg !== 'transparent' ? 255 : 0], 4 * (y * size + x));
  }
  return { data };
};
const stripes = (a, b) => x => x % 4 < 2 ? a : b;

test('a gem that is white, black or flat is spoilt, and what lies around it does not count', () => {
  for (const bg of ['garden', 'color']) {
    const why = shade => spoiltBy({ ...DEFAULT_PARAMS, bg }, drawn(shade));
    assert.equal(why(stripes([200, 40, 60], [120, 10, 30])), '', bg);
    assert.equal(why(stripes([60, 10, 200], [20, 0, 130])), '', `${bg}: a deep colour is not black`);
    assert.equal(why(() => [255, 255, 250]), 'white', bg);
    assert.equal(why(stripes([10, 8, 8], [160, 30, 30])), 'black', bg);
    assert.equal(why(stripes([70, 60, 60], [90, 85, 80])), 'black', `${bg}: dim all over`);
    assert.equal(why(() => [150, 130, 130]), 'flat', bg);
  }
});

test('a gem is spoilt when at one moment the glow covers more than its own area, around it or on it', () => {
  const SIDE = 47;   // of the square gem, in pixels
  const why = (wide, only) => spoiltBy({ ...DEFAULT_PARAMS, bg: 'color', bloomI: 1, starI: 0 }, (p, options) => {
    const { data } = drawn(stripes([200, 40, 60], [120, 10, 30]))(p, options), { size, time } = options;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (p.exp !== 0 && p.exp !== 1e5 && !(x > size / 4 && x < size * 3 / 4 && y > size / 4 && y < size * 3 / 4)) {
      const v = p.bloomI && y * size + x < wide * SIDE * SIDE && (only === undefined || time === only) ? 200 : 20;
      data.set([v, v, v], 4 * (y * size + x));
    }
    return { data };
  });
  assert.equal(why(0.5), '');
  assert.equal(why(2), 'glow');
  assert.equal(why(2, 0.37), 'glow', 'at one moment only');
});

test('a gem so far out of focus that a playing preview shows it several times over is spoilt, and a slight blur is not', () => {
  const why = more => spoiltBy({ ...DEFAULT_PARAMS, bg: 'color', ...more }, drawn(stripes([200, 40, 60], [120, 10, 30])));
  assert.equal(why({ fov: 42, pad: 0.25, dof: 0.44, focus: 1.34 }), 'double');
  assert.equal(why({ dof: 0.05, focus: 0 }), '');
  assert.equal(why({ dof: 1, focus: 1.34, persp: false }), '', 'without perspective there is no lens');
  const spread = more => spreadOf({ ...DEFAULT_PARAMS, ...more });
  assert.equal(spread({ dof: 0, focus: 1.34 }), 0);
  assert.ok(spread({ dof: 0.3, focus: 1.34 }) > spread({ dof: 0.3, focus: 0 }) && spread({ dof: 0.3, focus: -1.5 }) > spread({ dof: 0.3, focus: 0 }), 'sharpest with the gem in focus');
});

test('a gem that is nowhere in the picture is spoilt', () => {
  assert.equal(spoiltBy({ ...DEFAULT_PARAMS, bg: 'color' }, (p, { size }) => ({ data: new Uint8ClampedArray(4 * size * size) })), 'black');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffuser, environment, gathered, glints, smoothed, unevenness } from './light.js';

// Linear radiance (green) of the equirect in direction (x, y, z), with the core's mapping.
function radiance(env, x, y, z) {
  const u = Math.atan2(z, x) / (2 * Math.PI) + 0.5, v = Math.acos(y) / Math.PI;
  const col = Math.min(env.width - 1, Math.floor(u * env.width)), row = Math.min(env.height - 1, Math.floor(v * env.height));
  return env.data[(row * env.width + col) * 4 + 1];
}

test('the diffuser is an opaque image, brightest at the centre', () => {
  const d = diffuser({ size: 64 });
  assert.equal(d.data.length, 64 * 64 * 4);
  for (let i = 3; i < d.data.length; i += 4) assert.equal(d.data[i], 1);
  const at = (col, row) => d.data[(row * 64 + col) * 4 + 1];
  assert.ok(at(32, 32) > at(32, 2));
  assert.ok(diffuser({ size: 64, softness: 1 }).data[(2 * 64 + 32) * 4 + 1] >= at(32, 2), 'a softer plate is more even');
});

test('the environment is bright behind (−z) and dark in front (+z); the small lights are all around but below', () => {
  const e = environment(), lit = environment({ sparkle: 1 });
  assert.ok(radiance(e, 0, 0, -1) > 20 * radiance(e, 0, 0, 1));
  // The brightest light in each quarter around the viewer's axis, in the upper half.
  const peaks = [0, 0, 0, 0], low = [];
  for (let i = 0; i < lit.data.length; i += 4) {
    const p = i / 4, col = p % lit.width, row = Math.floor(p / lit.width), more = lit.data[i + 1] - e.data[i + 1];
    if (row < lit.height * 0.5) { const q = Math.floor(4 * col / lit.width); peaks[q] = Math.max(peaks[q], more); }
    else if (row > lit.height * 0.7) low.push(more);
  }
  for (const p of peaks) assert.ok(p > 5, `${peaks}`);
  assert.ok(Math.max(...low.filter((_, i) => i % 97 === 0)) < 0.2);
});

test('glass gathers the light behind it as it is, and a varied light from the sides', () => {
  const e = gathered(), side = [];
  assert.ok(Math.abs(radiance(e, 0.01, 0.01, -1) - 1) < 0.01);
  for (let a = 0; a < 2 * Math.PI; a += 0.3) side.push(radiance(e, Math.cos(a), Math.sin(a), 0));
  assert.ok(Math.max(...side) > 1.4 && Math.min(...side) < 0.6, `${side}`);
  assert.ok(e.data.every(v => v > 0 && v < 2));
});

test('the glints of glass are small lights without the plate', () => {
  const one = glints();
  assert.ok(one.data.some((v, k) => k % 4 < 3 && v > 1));
  assert.ok(one.data.filter((v, k) => k % 4 === 1 && v < 0.3).length > 0.8 * one.width * one.height);
});

// The mean radiance over the directions where `where(z)` holds, z toward the viewer, weighted by solid angle.
function mean({ width, height, data }, where) {
  let sum = 0, all = 0;
  for (let row = 0; row < height; row++) {
    const s = Math.sin((row + 0.5) / height * Math.PI);
    for (let col = 0; col < width; col++) {
      if (!where(s * Math.sin(((col + 0.5) / width - 0.5) * 2 * Math.PI))) continue;
      const i = (row * width + col) * 4;
      sum += s * (data[i] + data[i + 1] + data[i + 2]) / 3; all += s;
    }
  }
  return sum / all;
}
const front = z => z > 0, back = z => z <= 0;

test('the jeweller\'s lights add to what the gems see, mostly from the viewer\'s side, and not at all at 0', () => {
  for (const knobs of [{}, { backlight: 0.02, sparkle: 1 }, { backlight: 0, sparkle: 1.2 }]) {
    const without = environment(knobs), half = environment({ ...knobs, jewelry: 0.5 }), full = environment({ ...knobs, jewelry: 1 });
    assert.deepEqual(environment({ ...knobs, jewelry: 0 }).data, without.data);
    const share = e => mean(e, front) / (mean(e, front) + mean(e, back));
    assert.ok(share(half) > share(without) && share(full) > share(half), `${share(without)} ${share(half)} ${share(full)}`);
    assert.ok(full.data.every((v, i) => v >= without.data[i]));
    const more = [half, full].map(e => mean(e, () => true) - mean(without, () => true));
    assert.ok(Math.abs(more[1] / more[0] - 2) < 1e-3);
  }
});

test('a dome sees as much light as a faceted gem, but from no small lamps', () => {
  const all = () => true, peak = e => e.data.reduce((a, v, i) => i % 4 === 3 ? a : Math.max(a, v), 0);
  for (const knobs of [{ sparkle: 1 }, { sparkle: 0.8, jewelry: 1, backlight: 0 }]) {
    const many = environment(knobs), few = smoothed(knobs);
    assert.ok(Math.abs(mean(few, all) / mean(many, all) - 1) < 0.02, `${mean(few, all)} ${mean(many, all)}`);
    assert.ok(peak(few) < 0.5 * peak(many), `${peak(few)} ${peak(many)}`);
  }
  assert.deepEqual(smoothed({ sparkle: 0 }).data, environment({ sparkle: 0 }).data);
});

test('the jeweller\'s lights leave the light behind a gem to the plate', () => {
  const shop = environment({ backlight: 0, jewelry: 1 }), behind = z => z < Math.cos(110 * Math.PI / 180);
  assert.ok(mean(shop, behind) < 0.1 * mean(shop, front), `${mean(shop, behind)} ${mean(shop, front)}`);
  assert.ok(mean(shop, behind) > 0, 'a facet that sees no lamp is not black');
});

test('the uneven light is bright in one place and dim and brown far from it, within what two mirrors show too', () => {
  const { width: w, data } = unevenness(64), at = (x, y) => { const i = (Math.floor((1 - y) / 2 * w) * w + Math.floor((x + 1) / 2 * w)) * 4; return [...data.subarray(i, i + 4)]; };
  const near = at(0.05, -0.4), far = at(0, -0.95);
  assert.ok(near[1] > 5 * far[1], `${near} ${far}`);
  assert.ok(far[0] / far[2] > 1.2 * near[0] / near[2]);
  assert.ok(data.every(v => v > 0 && v < 2));
});

test('Backlight and Sparkle are each one factor, and nothing is left at 0', () => {
  const sum = d => d.reduce((a, v, i) => i % 4 === 3 ? a : a + v, 0);
  const one = environment(), half = environment({ backlight: 0.5 }), small = environment({ backlight: 0, sparkle: 1 }), large = environment({ backlight: 0, sparkle: 2 });
  assert.ok(Math.abs(sum(half.data) / sum(one.data) - 0.5) < 1e-6);
  assert.ok(Math.abs(sum(large.data) / sum(small.data) - 2) < 1e-6);
  assert.equal(sum(environment({ backlight: 0, sparkle: 0 }).data), 0);
  assert.equal(sum(diffuser({ size: 16, backlight: 0 }).data), 0);
  assert.ok(sum(diffuser({ size: 16, backlight: 0.5 }).data) < sum(diffuser({ size: 16 }).data));
});

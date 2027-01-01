// How the rays of the star flutter: Node only, no WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flutter } from './shimmer.js';

const FRAMES = [24, 96, 240, 480];
const loop = (shimmer, ray, frames) => Array.from({ length: frames }, (_, i) => flutter(shimmer, ray, i / frames, frames));

test('without shimmer every ray stays as it is', () => {
  for (const frames of FRAMES) for (let ray = 0; ray < 8; ray++) for (const { gain, turn } of loop(0, ray, frames)) assert.deepEqual({ gain, turn: turn + 0 }, { gain: 1, turn: 0 });
});

test('a ray flutters around its strength and its angle: over the loop it is neither brighter nor turned', () => {
  for (const frames of FRAMES) for (let ray = 0; ray < 8; ray++) {
    const all = loop(1, ray, frames), mean = k => all.reduce((s, f) => s + f[k], 0) / frames;
    assert.ok(Math.abs(mean('gain') - 1) < 1e-9 && Math.abs(mean('turn')) < 1e-9, `${frames} ${ray}: ${mean('gain')} ${mean('turn')}`);
  }
});

test('the loop closes: the frame after the last is the first', () => {
  for (const frames of FRAMES) for (let ray = 0; ray < 8; ray++) {
    const first = flutter(0.6, ray, 0, frames), again = flutter(0.6, ray, 1, frames);
    assert.ok(Math.abs(first.gain - again.gain) < 1e-9 && Math.abs(first.turn - again.turn) < 1e-9, `${frames} ${ray}`);
  }
});

test('a ray is never darker than nothing, turns 7 degrees at most, and both grow with the shimmer', () => {
  for (const frames of FRAMES) for (let ray = 0; ray < 8; ray++) {
    const full = loop(1, ray, frames), half = loop(0.5, ray, frames);
    for (const { gain, turn } of full) assert.ok(gain >= 0 && gain <= 2 && Math.abs(turn) <= 7, `${frames} ${ray}: ${gain} ${turn}`);
    full.forEach(({ gain, turn }, i) => assert.ok(Math.abs(half[i].gain - 1 - (gain - 1) / 2) < 1e-12 && Math.abs(half[i].turn - turn / 2) < 1e-12));
    const swing = Math.max(...full.map(f => f.gain)) - Math.min(...full.map(f => f.gain));
    assert.ok(swing > 0.5, `${frames} ${ray}: the strength swings by ${swing}`);
  }
});

test('the rays do not flutter together, and a ray swells over many frames, not from one to the next', () => {
  for (const frames of [240, 480]) {
    for (let ray = 1; ray < 8; ray++) {
      const one = loop(1, 0, frames), other = loop(1, ray, frames);
      const apart = one.reduce((s, f, i) => s + Math.abs(f.gain - other[i].gain), 0) / frames;
      assert.ok(apart > 0.2, `${frames}: rays 0 and ${ray} differ by ${apart} on average`);
    }
    for (let ray = 0; ray < 8; ray++) {
      const all = loop(1, ray, frames), turns = all.filter((f, i) => (f.gain - all[(i + frames - 1) % frames].gain) * (all[(i + 1) % frames].gain - f.gain) < 0).length;
      // a strength that went up and down with every frame would turn as often as there are frames
      assert.ok(turns >= 8 && turns <= frames / 5, `${frames}: the strength of ray ${ray} turns ${turns} times`);
    }
  }
});

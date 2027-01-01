import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPace, LEVELS } from './pace.js';

// A machine on which a frame takes `ms(detail)`, for `frames` frames: the details it was drawn with, one for each stretch.
const play = (pace, ms, frames) => {
  const out = [];
  for (let i = 0; i < frames; i++) { if (out.at(-1) !== pace.detail) out.push(pace.detail); pace.took(ms(pace.detail, i)); }
  return out;
};

test('a quick machine draws ever finer, up to the finest detail', () => {
  const pace = createPace(), list = play(pace, () => 2, 1000);
  assert.deepEqual(list, LEVELS.filter(d => d >= list[0]).toReversed());
  assert.equal(pace.detail, LEVELS[0]);
});

test('a slow one goes down within a second, and no further than the coarsest', () => {
  const pace = createPace(), start = pace.detail;
  play(pace, () => 40, 50);
  assert.ok(pace.detail < start);
  play(pace, () => 40, 1000);
  assert.equal(pace.detail, LEVELS.at(-1));
});

test('it settles where a frame fits, whatever the machine\'s speed, and does not go back and forth', () => {
  for (let k = 3; k < 14; k += 0.5) {
    const ms = d => k * (1 + 0.6 * d * d), pace = createPace();
    play(pace, ms, 1000);
    const list = play(pace, (d, i) => ms(d) * (1 + 0.08 * Math.sin(i)), 3000);
    assert.equal(new Set(list).size, list.length, `${k}: ${list}`);
    assert.ok(list.length <= 2 && ms(pace.detail) < 15 || pace.detail === LEVELS.at(-1), `${k}: ${ms(pace.detail)} ms`);
  }
});

test('a single slow frame changes nothing', () => {
  const pace = createPace(), start = pace.detail;
  assert.deepEqual(play(pace, (_, i) => i % 40 === 35 ? 90 : 12, 1000), [start]);
});

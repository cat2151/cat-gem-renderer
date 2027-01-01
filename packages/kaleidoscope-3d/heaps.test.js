import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrip } from '../arc-trip/path.js';
import { weightsOf } from './heaps.js';

const at = (base, ball, inside = false) => ({ inside, uniforms: { uBase: [base], BALL: [ball] } });
const most = weights => weights.indexOf(Math.max(...weights));

test('on the road the wall that the camera comes to next counts most', () => {
  for (let base = 0; base < 8; base++) assert.equal(most(weightsOf(at(base, 9))), (base + 1) % 4);
});

test('a ball counts most in it, and before it while the walls in front of it are left out', () => {
  // The balls from 14 on have the mood of 14/7.
  assert.equal(most(weightsOf(at(10, 4, true))), 2);
  assert.ok(weightsOf(at(11, 3))[2] >= 4);
});

test('every mood is painted at some time, all along the trip', () => {
  const trip = createTrip();
  for (let time = 0; time < 300; time += 0.5) assert.ok(weightsOf(trip.at(time)).every(weight => weight > 0), `${time} s`);
});

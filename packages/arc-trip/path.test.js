import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrip, HALF, ROUND, SPEED, WALL } from './path.js';

const LENGTH = 700, STEP = 1/20;
const angle = (a, b) => Math.acos(Math.min(1, a.reduce((sum, v, i) => sum + v*b[i], 0)))*180/Math.PI;
const flat = ({ inside, uniforms }) => ({ inside, ...uniforms, ball: uniforms.uBase[0] + uniforms.BALL[0] });
const trip = createTrip(), frames = Array.from({ length: LENGTH/STEP }, (_, i) => flat(trip.at(i*STEP)));

test('the camera meets ball after ball, each at another place and a while after the last', () => {
  const ways = frames.flatMap((f, i) => (f.inside && !frames[i - 1].inside ? [{ time: i*STEP, ball: f.ball, rooms: String(f.uRooms) }] : []));
  assert.ok(ways.length >= 8, `${ways.length} balls`);
  for (const [i, way] of ways.entries()) {
    assert.equal(way.ball % 12, 9);   // a wall with curls that keeps its shape
    if (!i) continue;
    assert.ok(way.time - ways[i - 1].time > 30 && way.time - ways[i - 1].time < 100, `${way.time - ways[i - 1].time} s`);
    assert.notEqual(way.rooms, ways[i - 1].rooms);
  }
});

test('the view turns without a jerk, in the balls and around them', () => {
  for (let i = 2; i < frames.length; i++) {
    const [a, b, c] = frames.slice(i - 2, i + 1);
    if (!(a.uCam[0] && c.uCam[0]) || a.inside !== c.inside) continue;   // the space changes at the way in and out
    for (const axis of ['uF', 'uU']) {
      const first = angle(a[axis], b[axis])/STEP, second = angle(b[axis], c[axis])/STEP;
      assert.ok(second < 60, `${axis} turns ${second.toFixed(0)} degrees a second at ${i*STEP} s`);
      assert.ok(Math.abs(second - first)/STEP < 60, `${axis} jerks at ${i*STEP} s`);
    }
  }
});

test('the way through a ball starts and ends in its holes', () => {
  const near = (p, q) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.05, `${p} is not at ${q}`);
  for (let i = 1; i < frames.length; i++) {
    const [before, now] = [frames[i - 1], frames[i]];
    if (now.inside && !before.inside) { near(now.uP, [0, 0, -0.5]); assert.ok(Math.abs(before.uT[0]*SPEED - (WALL*before.BALL[0] - HALF)) < 0.05); }
    if (!now.inside && before.inside) near(before.uP, [1, 1, 1.5]);
  }
});

test('a time gives the same view whatever was asked before', () => {
  for (const time of [300, 64, 650]) assert.deepEqual(createTrip().at(time), trip.at(time));
});

test('the trip begins again after a round, dark at both ends', () => {
  const light = (trip, time) => trip.at(time).uniforms.uLight[0];
  assert.equal(light(trip, 0), 0);
  assert.ok(light(createTrip(), ROUND - 1e-6) < 1e-6);
  assert.equal(light(trip, 60), 1);
  assert.deepEqual(trip.at(ROUND + 60), trip.at(60));
});

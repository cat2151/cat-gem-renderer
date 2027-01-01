// A stream of oil without end: only what the mirrors show is filled. A stone that has gone out of it waits unseen for a while and comes in
// again at the other side, so the wand is never tipped over and never runs empty, and small stones by the hundred cost little.
import { aim, assignLayers, LEAN, neighbours, overlap, push, rng, shape, turnedOver, wandering } from './chamber.js';

const RAD = Math.PI / 180;

/** Lengths in radii of the mirrors' opening, times in seconds. */
export const STREAM = Object.freeze({
  speed: 0.14,         // of the average stone, at viscosity 0.5 in an upright wand
  thick: 50,           // how many times faster everything goes at viscosity 0 than at 1
  range: [0.55, 1.6],  // the slowest and the fastest stone, × the average: by their size alone the small ones would hardly move
  slip: 0.35,          // how far a leaning stone glides aside, × its speed
  follow: 6,           // how fast a stone takes up its speed, 1/s
  apart: 0.0015,       // the farthest that stones push each other in a step
  roll: 0.35, fastest: 1.1,   // a stone turns over by this much per radius gone, up to this many rad/s
  beyond: 0.06,        // how far out of the view a stone is taken away and put in, besides 1.3 of its radius
  wait: 5,             // the longest that stones wait to come in again. It wanders between this and none, so that they come now thickly and now sparsely
  away: 0.65,          // at the start up to this share of the stones waits, more of them at some heights than at others: with all of them in view the first picture would be the most crowded of all
  back: 15,            // the longest that these wait: were they back sooner, they would make a crowd a little later
  fill: 0.4,           // how full a layer may be
});

/** @typedef {{ wide: number, low: number, high: number }} Zone  what the mirrors show: `wide` to either side, from `low` to `high` */
/** The area of what is filled, in discs of radius 1, for stones of the radius `r`. */
export const streamArea = ({ wide, low, high }, r) => 2 * wide * (high - low + 2 * (1.3 * r + STREAM.beyond)) / Math.PI;

/**
 * @param {{ seed: number, radii: number[], motion: { viscosity: number, tilt: number }, zone: Zone, bodies?: import('./chamber.js').Body[] }} o  as for createWand
 * @returns  as the wand's: `step`, `refill`, `poses` and `angle`
 */
export function createStream({ seed, radii, motion: _, zone, bodies }) {
  const { wide, low, high } = zone, list = [], R = rng(seed ^ 0x4c1d90b7), wander = wandering(rng(seed ^ 0x1f83d9ab));
  const reach = s => 1.3 * s.r + STREAM.beyond, down = s => s.sink >= 0;
  const hold = s => { const most = wide + 0.5 * s.r; s.x = Math.max(-most, Math.min(most, s.x)); };
  // The least crowded of a few places across the stream.
  const enter = (s, y, others) => {
    let best = Infinity;
    s.y = y;
    for (let tries = 0; tries < 6 && best > 0; tries++) {
      const x = (2 * R() - 1) * wide, over = others.reduce((m, o) => o !== s && o.layer === s.layer && Math.abs(o.y - y) < o.r + s.r ? Math.max(m, overlap({ ...s, x, y }, o)) : m, 0);
      if (over < best) { best = over; s.x = x; }
    }
  };
  const refill = (radii, { bodies = [] } = {}) => {
    list.length = Math.min(list.length, radii.length);
    const kept = list.length;
    radii.forEach((r, i) => {
      if (i >= kept) list.push({ id: i, x: 0, y: 0, vx: 0, vy: 0, layer: -1, angle: 0, yaw: R() * 360, roll: R() * 360, phase: R() * 2 * Math.PI, side: R() * 2 * Math.PI, pace: 0.7 + 0.6 * R(), spin: (R() - 0.5) * 0.9, wait: 0 });
      shape(list[i], r, bodies[i]);
    });
    if (!list.length) return;
    assignLayers(list, STREAM.fill * streamArea(zone, list.reduce((m, s) => m + s.r, 0) / list.length), wide);
    const mean = list.reduce((m, s) => m + s.r * s.r * Math.abs(s.sink), 0) / list.length;
    for (const s of list) s.quick = Math.min(STREAM.range[1], Math.max(STREAM.range[0], Math.sqrt(s.r * s.r * Math.abs(s.sink) / mean)));
    for (let i = kept; i < list.length; i++) { const s = list[i]; enter(s, low - reach(s) + (high - low + 2 * reach(s)) * R(), list.slice(0, i)); }
    if (kept) return;
    const from = R() * 2 * Math.PI;
    for (const s of list) if (R() < STREAM.away * (1 + Math.sin(from + 2 * Math.PI * (s.y - low) / (high - low))) / 2) { s.y = down(s) ? high + reach(s) : low - reach(s); s.wait = R() * STREAM.back; }
    const going = list.filter(s => s.wait <= 0);
    push(going, neighbours(going), 20, hold);
  };
  refill(radii, { bodies });

  return {
    stones: list, refill,
    step(dt, motion) {
      const speed = STREAM.speed * STREAM.thick ** (0.5 - motion.viscosity) * Math.sin(motion.tilt * RAD), follow = 1 - Math.exp(-STREAM.follow * dt), hush = STREAM.wait * ((1 + wander(dt)) / 2) ** 2;
      const going = list.filter(s => {
        if (s.wait <= 0) return true;
        s.wait -= dt;
        if (s.wait > 0) return false;
        enter(s, down(s) ? high + reach(s) : low - reach(s), list.filter(o => o.wait <= 0));
        s.vx = s.vy = 0;
        return true;
      });
      const were = going.map(s => [s.x, s.y]);
      for (const s of going) {
        const v = speed * s.quick * (down(s) ? -1 : 1);
        s.vx += (STREAM.slip * v * Math.sin(2 * s.phase + s.side) - s.vx) * follow;
        s.vy += (v * (0.8 + 0.4 * Math.sin(s.phase) ** 2) - s.vy) * follow;
        s.x += s.vx * dt; s.y += s.vy * dt;
      }
      const free = going.map(s => [s.x, s.y, s.angle]);
      push(going, neighbours(going), 4, hold, 0);
      going.forEach((s, i) => {
        const [x, y, angle] = free[i], d = Math.max(Math.hypot(s.x - x, s.y - y), Math.abs(s.angle - angle) * s.half);
        if (d > STREAM.apart) { const k = STREAM.apart / d; s.x = x + (s.x - x) * k; s.y = y + (s.y - y) * k; s.angle = angle + (s.angle - angle) * k; }
        const gone = Math.hypot(s.x - were[i][0], s.y - were[i][1]) / dt, w = Math.min(STREAM.fastest, STREAM.roll * gone / s.r) * s.pace * dt;
        s.phase += w; s.angle += s.spin * w; aim(s);
        if (down(s) ? s.y < low - reach(s) : s.y > high + reach(s)) s.wait = dt + hush * (0.6 + 0.8 * R());
      });
    },
    poses: () => list.map(s => ({
      // A yaw would point a bar another way than it lies.
      x: s.x, y: s.y, r: s.r, layer: s.layer, yaw: s.half ? 0 : s.yaw, roll: s.roll + s.angle / RAD,
      tilt: 90 + LEAN * Math.sin(s.phase), gemTilt: turnedOver(s.phase),
    })),
    angle: () => 0,
  };
}

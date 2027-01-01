// The oil wand: a long, narrow tube of oil lying across the mirrors, which look at its middle. The stones sink from one end to
// the other past the mirrors; once they are through, the view is empty until the wand is tipped over and they stream back.
//
// Oil this thick leaves a stone no momentum worth the name: each sinks at a speed of its own, and stones of a layer only push each
// other aside. So there is none of the chamber's friction here. What comes to rest lies at the ends, out of the mirrors' view.
//
// The wand is tipped toward or away from the viewer, so what pulls the stones sideways presses them against the glass and not to one side of the picture.
import { aim, assignLayers, LEAN, neighbours, overlap, push, rng, shape, turnedOver } from './chamber.js';
import { createLane } from './lane.js';

const RAD = Math.PI / 180;

/** Lengths in radii of the mirrors' opening, times in seconds. */
export const WAND = Object.freeze({
  half: 3,             // half the wand's length
  wide: 0.62,          // half its width, enough for the wedge between two mirrors
  fill: 0.4,           // how full a layer may make the part of an end that the mirrors do not show; a pile that reached farther would never leave the view empty
  view: [1.05, 0.5],   // how far the mirrors see down and up the wand from its middle, and a little more
  // A stone sinks with the square of its size (Stokes), so `sink` is the speed of glass for a radius of 1, at viscosity 0.5 in an upright wand.
  sink: 8.9,
  thick: 50,           // how many times faster everything sinks at viscosity 0 than at 1
  most: 0.7,           // no stone sinks faster than this: the drag grows faster than the speed
  slip: 0.45,          // how far a leaning stone glides aside, × its speed
  follow: 6,           // how fast a stone takes up its speed, 1/s
  apart: 0.0015,       // the farthest that stones push each other in a step: overlaps left by a refill would else end in a leap
  roll: 0.6, fastest: 1.1,   // a stone turns over by this much per radius gone, up to this many rad/s
  tip: 2,              // how long it takes to tip the wand over
  left: 0.1,           // the share of the stones that may still be on their way when it is tipped, once the view is empty: the smallest take minutes
  early: 0.6,          // the same share where a lane keeps the gems whole: tipped before the view grows sparse, it never empties
  heap: 1.6,           // how long the heap is that the stones start from
  gone: 2.24,          // how far the average stone has sunk from there at the start: they then fill the view
});

/**
 * @typedef {{ viscosity: number, tilt: number, lane?: number }} WandMotion
 *   how thick the oil is, 0..1, and how steeply the wand is held (degrees; 90 is upright); `lane` is half the angle (rad) of the wedge that `whole` stones keep to, 0 for none
 */
/**
 * @param {{ seed: number, radii: number[], motion: WandMotion, bodies?: import('./chamber.js').Body[], wide?: number, endless?: boolean }} o
 *   as for createChamber, in radii of the mirrors' opening. `wide` is half the wand's width: it must reach beyond what the mirrors show.
 *   Stones wider than the wand are made to fit. An `endless` wand is never tipped over: a stone that has gone out of the view comes in again at the other side.
 * @returns {{ stones: object[], step(dt: number, motion: WandMotion): void, refill(radii: number[], more?: { bodies?: import('./chamber.js').Body[] }): void, poses(): { x: number, y: number, r: number, layer: number, yaw: number, roll: number, tilt: number, gemTilt: number, shown: number }[], angle(): number }}
 *   As the dry room's, and `shown`, 0..1, is how much of a stone is to be seen. The stones start on their way through the view. The picture of a wand does not turn, so `angle()` is 0.
 */
export function createWand({ seed, radii, motion, bodies, wide = WAND.wide, endless = false }) {
  const { half } = WAND, list = [], lane = createLane(list), R = rng(seed ^ 0x3c6ef372);
  // `down` is the end the heavy stones sink to, −1 or 1, and `tipping` how much of the way over the wand has come.
  let down = -1, tipping = 1;
  const hold = s => {
    const mx = wide - s.w - Math.abs(s.ux), my = half - s.w - Math.abs(s.uy);
    s.x = Math.max(-mx, Math.min(mx, s.x)); s.y = Math.max(-my, Math.min(my, s.y));
  };
  // Where a stone of an endless wand comes in and where it has gone out, both out of the view.
  const ends = s => { const [far, near] = WAND.view; return s.sink < 0 ? [-far - s.r, near + s.r] : [near + s.r, -far - s.r]; };
  // At the least crowded of a few places across the wand.
  const enter = s => {
    const others = list.filter(o => o !== s && o.layer === s.layer);
    let best = Infinity;
    [s.y] = ends(s); s.vx = 0; s.lane = undefined;
    for (let tries = 0, x; tries < 6 && best > 0; tries++) {
      x = (2 * R() - 1) * (wide - s.w - Math.abs(s.ux));
      const over = others.reduce((m, o) => Math.abs(o.y - s.y) < o.r + s.r ? Math.max(m, overlap({ ...s, x }, o)) : m, 0);
      if (over < best) { best = over; s.x = x; }
    }
  };
  const refill = (radii, { bodies = [] } = {}) => {
    list.length = Math.min(list.length, radii.length);
    const kept = list.length;
    // Each stone has its own numbers, so it is the same stone however many there are.
    const places = radii.map((r, i) => {
      if (i >= kept) {
        const R = rng(seed ^ 0x77a1b3c5 ^ Math.imul(i + 1, 0x9e3779b1));
        list.push({ id: i, x: (2 * R() - 1) * wide, y: 0, vx: 0, vy: 0, layer: -1, angle: 0, yaw: R() * 360, roll: R() * 360, phase: R() * 2 * Math.PI, side: R() * 2 * Math.PI, pace: 0.7 + 0.6 * R(), spin: (R() - 0.5) * 0.9 });
        shape(list[i], Math.min(r, 0.9 * wide), bodies[i]);
        return [R(), R()];
      }
      shape(list[i], Math.min(r, 0.9 * wide), bodies[i]);
      if (!list[i].whole) list[i].lane = undefined;   // or the gems in the lane would make room for it
      return null;
    });
    // In the end's own area, in units of a disc of radius 1, as assignLayers counts the stones.
    const fill = WAND.fill * (half - WAND.view[0]) * 2 * wide / Math.PI, backs = list.filter(s => s.back);
    assignLayers(list.filter(s => !s.back), fill, wide);
    // Theirs count down from -1. In a layer with the whole gems they would push those over the mirror lines.
    for (const s of backs) s.layer = -1 - s.layer;
    assignLayers(backs, fill, wide);
    for (const s of backs) s.layer = -1 - s.layer;
    // Light stones start from the other end.
    const mean = list.reduce((m, s) => m + s.r * s.r * Math.abs(s.sink), 0) / list.length;
    for (let i = kept; i < list.length; i++) {
      const s = list[i], [a, b] = places[i], [from, to] = ends(s);
      s.y = endless ? from + (to - from) * a : kept ? list[Math.floor(a * kept)].y + 0.4 * (b - 0.5) : down * Math.sign(s.sink) * (s.r + a * WAND.heap - half + WAND.gone * s.r * s.r * Math.abs(s.sink) / mean);
    }
    list.forEach(hold);
    // In a moving wand the steps push them apart, little by little. Here it takes several goes: stones pushed apart meet others that they were far from.
    if (kept) return;
    for (let i = 0; i < 12; i++) push(list, neighbours(list), 10, hold);
    lane.settle(lead => { for (let i = 0; i < 12; i++) push(list, neighbours(list), 10, s => { lead(s); hold(s); }); });
  };
  lane.set(motion.lane);
  refill(radii, { bodies });

  const wand = {
    stones: list, refill,
    step(dt, motion) {
      // The pull along the wand, × that on an upright one, toward +y.
      const pull = down * -Math.cos(Math.PI * tipping) * Math.sin(motion.tilt * RAD), thin = WAND.thick ** (0.5 - motion.viscosity);
      const sinking = v => v / (1 + Math.abs(v) / WAND.most);
      const were = list.map(s => [s.x, s.y]), follow = 1 - Math.exp(-WAND.follow * dt);
      for (const s of list) {
        const v = sinking(WAND.sink * s.r * s.r * s.sink * thin * pull);
        s.vx += (WAND.slip * v * Math.sin(2 * s.phase + s.side) - s.vx) * follow;
        s.vy += (v * (0.8 + 0.4 * Math.sin(s.phase) ** 2) - s.vy) * follow;
        s.x += s.vx * dt; s.y += s.vy * dt;
        hold(s);
      }
      const free = list.map(s => [s.x, s.y, s.angle]);
      // No more rounds for bars: the piles at the ends, where nobody sees them, would take most of the time.
      // Nor for the gems in the lane, which part by themselves: a push from the side would hold them on the mirror line when they turn back into the narrow.
      push(list, neighbours(list).filter(([a, b]) => !(a.whole && b.whole && (a.lane || b.lane))), 4, hold, 0);
      list.forEach((s, i) => {
        const [x, y, angle] = free[i], d = Math.max(Math.hypot(s.x - x, s.y - y), Math.abs(s.angle - angle) * s.half);
        if (d > WAND.apart) { const k = WAND.apart / d; s.x = x + (s.x - x) * k; s.y = y + (s.y - y) * k; s.angle = angle + (s.angle - angle) * k; }
        // What has really been gone, or stones that lie at an end would keep turning.
        const gone = Math.hypot(s.x - were[i][0], s.y - were[i][1]) / dt, w = Math.min(WAND.fastest, WAND.roll * gone / s.r) * s.pace * dt;
        s.phase += w; s.angle += s.spin * w; aim(s);
        hold(s);
      });
      lane.set(motion.lane, down < 0);
      const from = new Map(list.map((s, i) => [s, were[i][1]]));
      lane.step(dt, s => Math.abs(s.y - from.get(s)));
      if (endless) { for (const s of list) if (s.sink < 0 ? s.y > ends(s)[1] : s.y < ends(s)[1]) enter(s); return; }
      if (tipping < 1) { tipping = Math.min(1, tipping + dt / WAND.tip); return; }
      // Which stones have not gone out of the view yet, and whether any of them is in it.
      let coming = 0, seen = false;
      for (const s of list) {
        const to = down * Math.sign(s.sink), [far, near] = to < 0 ? WAND.view : WAND.view.toReversed();
        if (to * s.y >= far + s.r) continue;
        coming++; seen ||= to * s.y > -near - s.r;
      }
      if (list.length && (motion.lane ? coming <= WAND.early * list.length : !seen && coming <= WAND.left * list.length)) { down = -down; tipping = 0; }
    },
    poses: () => list.map(s => ({
      // A yaw would point a bar another way than it lies.
      x: s.x, y: s.y, r: s.r, layer: s.layer, yaw: s.half ? 0 : s.yaw, roll: s.roll + s.angle / RAD,
      tilt: 90 + LEAN * Math.sin(s.phase), gemTilt: turnedOver(s.phase), shown: lane.shown(s),
    })),
    angle: () => 0,
  };
  return wand;
}

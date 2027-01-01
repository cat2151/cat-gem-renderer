// The dry round room: the tube, its mirrors and its stones swing to and fro together, as when a hand turns a kaleidoscope.
// Seen from the mirrors a stone lies still but for the moments when the pile collapses, and for the turning over of the gems.
//
// The picture turns by itself, evenly and one way. Turned with the swing it would go back and forth like a washing machine;
// and a tube turned one way for ever loses its stones from the mirrors' view whenever the mirrors point up.
import { createChamber, PHYSICS } from './chamber.js';

const RAD = Math.PI / 180;
/** Time constant (s) at which the swing follows a change of its size: at once, the tube would jump. */
const FOLLOW = 1;
/** How full a layer of the stones at the `back` may be: so full that they hardly slide and leave few gaps. */
const BACK_FILL = 0.7;

/**
 * @typedef {{ swing: number, period: number, fall: number, idle: number, turn: number, grip?: number }} DryMotion
 *   the tube swings by `swing` degrees to either side, there and back in `period` seconds. `fall` is how strongly the stones are pulled down
 *   (as the chamber's `weight`), `idle` how fast a gem at rest turns over, `turn` how fast the picture turns (degrees a second) and `grip` how unevenly the pile gives way (the chamber's `loose`).
 */
/**
 * @param {{ seed: number, radii: number[], motion: DryMotion, bodies?: import('./chamber.js').Body[], fill?: number, room?: { size: number, down: number } }} o
 *   as for createChamber, so `radii` are in radii of the room. In radii of the mirrors' opening, `room.size` is the radius of the room, and
 *   the opening's middle lies `room.down` below the room's.
 * @returns {{ step(dt: number, motion: DryMotion): void, refill(radii: number[], more?: { bodies?: import('./chamber.js').Body[], fill?: number }): void, poses(): ReturnType<ReturnType<typeof createChamber>['poses']>, angle(): number }}
 *   `poses()` are as the chamber's, but seen from the mirrors and in radii of their opening. `angle()` is how far the picture has turned (rad, counter-clockwise).
 */
export function createDry({ seed, radii, motion, room: { size, down } = { size: 1, down: 0 }, bodies = [], ...contents }) {
  const inside = (/** @type {DryMotion} */ { fall, idle, grip }, speed) => ({ speed, weight: fall, idle: idle * RAD, loose: grip });
  // The stones at the back are a pile of their own, which turns with the other and never touches it.
  const parted = (radii, bodies) => [false, true].map(back => {
    const mine = radii.map((_, i) => i).filter(i => !!bodies[i]?.back === back);
    return { radii: mine.map(i => radii[i]), bodies: mine.map(i => bodies[i]) };
  });
  let isBack = radii.map((_, i) => !!bodies[i]?.back);
  const [first, second] = parted(radii, bodies), pile = createChamber({ seed, motion: inside(motion, 0), ...first, ...contents });
  const heap = ({ radii, bodies }, motion) => radii.length ? createChamber({ seed: seed ^ 0x39e2d7a1, motion: inside(motion, 0), radii, bodies, fill: BACK_FILL }) : null;
  let behind = heap(second, motion), beat = 0, swing = motion.swing, tube = 0, picture = 0, latest = motion, held = [JSON.stringify([first, contents]), JSON.stringify(second)];
  return {
    step(dt, motion) {
      beat += 2 * Math.PI * dt / motion.period;
      swing += (motion.swing - swing) * (1 - Math.exp(-dt / FOLLOW));
      const to = swing * RAD * Math.sin(beat);
      const speed = (to - tube) / dt / PHYSICS.turn;
      pile.step(dt, inside(motion, speed));
      behind?.step(dt, inside(motion, speed));
      latest = motion;
      tube = to;
      picture += motion.turn * RAD * dt;
    },
    refill(radii, { bodies = [], ...more } = {}) {
      const [front, back] = parted(radii, bodies);
      isBack = radii.map((_, i) => !!bodies[i]?.back);
      // A refill pushes the stones a little, so a pile that stays as it is gets none.
      const were = held;
      held = [JSON.stringify([front, more]), JSON.stringify(back)];
      if (held[0] !== were[0]) pile.refill(front.radii, { bodies: front.bodies, ...more });
      if (held[1] === were[1]) return;
      if (behind && back.radii.length) behind.refill(back.radii, { bodies: back.bodies, fill: BACK_FILL }); else behind = heap(back, latest);
    },
    poses: () => {
      const front = pile.poses(tube).values(), back = (behind?.poses(tube) ?? []).values();
      return isBack.map(b => { const p = (b ? back : front).next().value; return { ...p, x: p.x * size, y: p.y * size + down, r: p.r * size, layer: b ? -1 - p.layer : p.layer }; });
    },
    angle: () => picture,
  };
}

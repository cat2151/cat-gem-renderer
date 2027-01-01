// Keeps the gems of the oil wand uncut: beyond the middle, the two mirror lines are walls that no gem crosses. No real
// kaleidoscope does this. The lane is the part of the wand between the lines, from the middle down to the wall.
//
// Near the middle the lane is too narrow for a whole gem. Only there do gems come in from the side; cut by the mirrors they make the
// star in the middle, and grow whole on their way out.

/** Lengths in radii of the mirrors' opening, speeds per second. */
const LANE = Object.freeze({
  open: 0.03,          // above this depth, and beyond the wall, it is decided anew which gems are in the lane
  catch: 0.75,         // how far aside of the middle a gem still comes in, × the slope of the mirror lines
  pack: 0.4,           // how near to each other gems come in at the middle, × the sum of their radii: the lane widens before them
  drift: 0.1,          // how fast a gem is led to its side of a line, at rest
  lead: 1.7,           // and more for each length that it sinks, × the slope of the lines: the wider the lane, the nearer to the middle gems must be whole
  part: 0.4,           // how fast gems that overlap part, at rest
  hurry: 0.8,          // and more for each length that they sink: in thin oil one gem catches up with another sooner than they part
  rounds: 6,
  star: [0.85, 1.15],  // where a gem beside the lane fades out, × the depth at which the lane is as wide as the gem
});

/**
 * @param {any[]} stones  the wand's own list. Those with `whole` keep to the lane or out of it; `lane` tells which.
 */
export function createLane(stones) {
  let angle = 0, sin = 0, cos = 1, outward = true;
  const throat = s => s.r / sin;
  const reach = (s, side) => (-s.y * sin + side * s.r) / cos;
  const ruled = () => stones.filter(s => s.whole);

  const join = s => {
    const depth = -s.y, slope = sin / cos, wall = Math.max(0, reach(s, -1)), x = Math.max(-wall, Math.min(wall, s.x));
    // On the way in the lane narrows until the gems pass one by one, so they need that room from the start.
    const meet = outward ? (o, sum) => Math.hypot(o.x - x, o.y - s.y) < LANE.pack * sum : (o, sum) => Math.abs(o.y - s.y) < sum;
    s.lane = depth > -0.1 && depth < 1 + 4 * s.r && Math.abs(s.x) < slope * Math.max(LANE.catch, depth)
      && !stones.some(o => o !== s && o.lane && meet(o, o.r + s.r));
  };
  const lead = (s, most) => {
    const depth = -s.y;
    if (s.lane === undefined || depth < LANE.open || depth > 1 + s.r) join(s);
    if (depth < LANE.open || depth > 1 + s.r) return;
    const side = s.x < 0 ? -1 : 1, x = Math.abs(s.x), to = s.lane ? Math.min(x, Math.max(0, reach(s, -1))) : Math.max(x, reach(s, 1));
    if (to === x) return;
    s.x = side * (x + Math.max(-most, Math.min(most, to - x)));
    // Turned back at the line: from here on it glides the other way.
    if (s.vx * (s.lane ? side : -side) > 0) { s.vx = -s.vx; s.side += Math.PI; }
  };
  const part = (mostOf, rounds) => {
    const inside = stones.filter(s => s.lane && -s.y > 0.45 * throat(s) && -s.y < 1 + 4 * s.r), were = inside.map(s => [s.x, s.y, mostOf(s)]);   // the most before they part: what they part by would count as sunk
    for (let k = 0; k < rounds; k++) {
      inside.forEach((a, i) => {
        for (const b of inside.slice(i + 1)) {
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-9, o = (a.r + b.r - d) / 2 / d;
          if (o > 0) { a.x -= dx * o; a.y -= dy * o; b.x += dx * o; b.y += dy * o; }
        }
      });
      inside.forEach((s, i) => { const wall = Math.max(Math.abs(were[i][0]), reach(s, -1), 0); s.x = Math.max(-wall, Math.min(wall, s.x)); });
    }
    inside.forEach((s, i) => {
      const [x, y, most] = were[i], d = Math.hypot(s.x - x, s.y - y);
      if (d > most) { s.x = x + (s.x - x) * most / d; s.y = y + (s.y - y) * most / d; }
    });
  };

  return {
    /** Half the angle between the mirror lines (rad), 0 for no lane, and whether the gems sink from the middle to the wall. */
    set(to = 0, out = true) {
      if (to !== angle) for (const s of stones) s.lane = undefined;
      angle = to; outward = out; sin = Math.sin(to); cos = Math.cos(to);
    },
    /** Puts the gems of a wand that has just been filled where the lane wants them, at once. */
    settle(push) {
      if (!angle) return;
      push(s => { if (s.whole) lead(s, 1); });
      // Gems that part may push each other to where the lane is too narrow, so both go on by turns.
      for (let i = 0; i < 100; i++) { part(() => 1, 2); for (const s of ruled()) lead(s, 1); }
    },
    /** Leads the gems on after a step; `sunk(s)` is how far one has sunk in it. */
    step(dt, sunk) {
      if (!angle) return;
      for (const s of ruled()) lead(s, LANE.drift * dt + LANE.lead * sin / cos * sunk(s));
      part(s => LANE.part * dt + LANE.hurry * sunk(s), LANE.rounds);
    },
    /** How much of a stone is to be seen, 0..1: gems beside the lane only near the middle, where they are part of the star. */
    shown(s) {
      if (!angle || !s.whole || s.lane && s.y < 0) return 1;
      const [full, none] = LANE.star, at = Math.hypot(s.x, s.y) / throat(s);
      return Math.max(0, Math.min(1, (none - at) / (none - full)));
    },
  };
}

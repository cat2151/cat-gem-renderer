// The stones inside a dry tube: discs and bars in the tube's cross-section (radius 1, +y up), moved by
// gravity (toward −y, fixed to the world), the turning wall's friction and each
// other. Pure JS without the DOM, deterministic for a seed and a fixed dt.
//
// Contacts are solved with sequential impulses on velocities (normal impulse ≥ 0, Coulomb
// friction and rolling resistance bounded by the normal impulse), then overlaps left over are
// projected out. No restitution: bouncing stones would not come to rest soon after the tube stops.
//
// Cut stones are not round. A disc rolls freely on the turning wall, and the pile then spins in
// place for ever; rolling resistance that sticks harder than it slides makes the stones ride up
// with the wall and tumble back, as flat-sided stones do.
//
// The stones lie in layers along the tube, and only stones of the same layer touch each other: in a
// single layer they could never overlap in the view, and the gaps between them would stay open.
//
// A long stone (a rod, a cord) is a straight bar with round ends, which touches with its ends and its sides. A disc is
// the bar of length 0, so both go through the same formulas.

/** Units: tube radii and seconds. */
export const PHYSICS = Object.freeze({
  gravity: 24,         // at weight 1; the terminal speed is gravity / drag
  drag: 3,             // on the velocity and the spin, 1/s
  friction: { stick: 0.9, slide: 0.4 },       // sliding at a contact, × normal impulse
  rolling: { stick: 0.5, slide: 0.15 },       // rolling at a contact, × normal impulse × radius
  stick: 0.02,         // relative speed at the rim below which the sticking coefficients hold, tube radii/s
  catch: 0.1,          // where a bar touches, the coefficients go from sticking to sliding over about this speed instead: with a step, a bar on a slope as steep as the sliding friction creeps on for many seconds
  turn: 0.3,           // the wall's angular velocity at speed 1, rad/s (counter-clockwise)
  iterations: 30,
});
/** Largest share of the tube's cross-section the stones of one layer take up, unless the maker of the chamber gives another. */
export const LAYER_FILL = 0.6;
/** Step the page uses (s). */
export const DT = 1 / 120;
const SETTLE = 3;      // seconds simulated at creation, enough for a dry pile to come to rest

/** Deterministic uniform numbers in [0, 1) for a seed (the same generator as the core's). */
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/**
 * @typedef {{ speed: number, weight: number, idle?: number, loose?: number }} Motion
 *   how fast the tube turns; how strongly the stones are pulled down, 0..1; `idle` is how fast a cut gem turns over by itself, on average (rad/s);
 *   `loose`, 0..1, is how much the stones' grip on each other and on the wall wanders, so that the pile gives way now early and now late
 */
/**
 * @typedef {{ sink?: number, slim?: number, whole?: boolean, back?: boolean }} Body
 *   `sink` is how strongly oil lets the stone sink: 1 as glass does, below 0 it rises. In a dry tube all fall alike.
 *   `slim` is half the stone's width × its radius: below 1 it is a bar along its own x axis, `r` being half its length.
 *   `whole` stones are those that a wand's lane keeps uncut (see lane.js), and those at the `back` lie in layers of their own behind all others, which they never touch: the wand and the dry room (dry.js) see to that, not the chamber.
 */
/**
 * @param {{ seed: number, radii: number[], motion: Motion, bodies?: Body[], fill?: number }} o  one stone per radius; a stone's place and orientation at the start follow the seed and its index.
 *   `bodies` goes by the same index, and a stone without one is a disc of glass. `fill` is the largest share of the cross-section a layer takes up.
 *   Stones turn over by their motion against the tube, for a viewer who turns with it: else those that only ride along would.
 *   The stones start strewn over the tube and have settled for SETTLE seconds under `motion` with the tube still.
 * @returns {{ stones: object[], step(dt: number, motion: Motion): void, refill(radii: number[], more?: { bodies?: Body[], fill?: number }): void, poses(turned?: number): ReturnType<typeof pose>[] }}
 *   `stones` is the state (x, y, vx, vy, spin, angle, r, layer, …); `poses()` gives what the page draws, as seen by a viewer who has turned by `turned` (rad, counter-clockwise).
 *   `refill` changes the stones and their number in the moving tube: the last ones go, new ones drop in, the others stay where they are, unless `fill` changes: that shares them out among the layers anew.
 */
export function createChamber({ seed, radii, motion, bodies, fill }) {
  const list = [];
  let full;
  const refill = (radii, { bodies = [], fill = LAYER_FILL } = {}) => {
    list.length = Math.min(list.length, radii.length);
    const kept = list.length;
    // Each stone has its own numbers, so it is the same stone however many there are.
    const randoms = radii.map((r, i) => {
      if (i < kept) { shape(list[i], r, bodies[i]); return null; }
      const R = rng(seed ^ Math.imul(i + 1, 0x9e3779b1));
      list.push({
        id: i, x: 0, y: 0, vx: 0, vy: 0, r, layer: -1, angle: 0, spin: 0,
        yaw: R() * 360, tilt: R() * 360, roll: R() * 360,
        // How far rolling in the screen's plane also turns the gem out of it (degrees per degree).
        yawRate: R() - 0.5, tiltRate: R() - 0.5,
      });
      // Taken from the numbers above: another draw would move every stone to another place.
      const s = list[i];
      shape(s, r, bodies[i]);
      s.phase = s.tilt * Math.PI / 180; s.phaseRate = TURNOVER.least + (1 - TURNOVER.least) * 2 * Math.abs(s.tiltRate);
      return R;
    });
    // Stones that keep to their layers would never move together into fuller ones.
    if (fill !== full) for (const s of list) s.layer = -1;
    assignLayers(list, full = fill);
    for (let i = kept; i < list.length; i++) drop(list, i, randoms[i]);
    push(list, neighbours(list), SPREAD);
  };
  refill(radii, { bodies, fill });
  // The contacts of the last step, by which stones touch.
  let pressed = new Map();
  const wander = wandering(rng(seed ^ 4710));
  const c = {
    stones: list, refill,
    step: (dt, motion) => { pressed = step(list, dt, motion, pressed, motion.loose ? Math.exp(WANDER.all * motion.loose * wander(dt)) : 1); },
    poses: (turned = 0) => list.map(s => pose(s, turned)),
  };
  for (let t = 0; t < SETTLE; t += DT) c.step(DT, { ...motion, speed: 0 });
  return c;
}

/** Gives a stone its size and its body: `w` is half its width, (ux, uy) reaches from its middle to the middle of its round end. */
export function shape(s, r, { sink = 1, slim = 1, whole = false, back = false } = {}) {
  s.r = r; s.sink = sink; s.whole = whole; s.back = back; s.w = slim < 1 ? r * slim : r; s.half = r - s.w;
  // Twice the moment of inertia of mass 1: a disc's and a thin rod's.
  s.inertia = s.w * s.w + 2 / 3 * s.half * s.half;
  aim(s);
}
/** Points a stone's (ux, uy) the way its angle says. */
export function aim(s) {
  if (!s.half) { s.ux = s.uy = 0; return; }
  const a = s.roll * Math.PI / 180 + s.angle;
  s.ux = s.half * Math.cos(a); s.uy = s.half * Math.sin(a);
}

// A stone stays in its layer while there is room and else takes the first layer with room, so a change of the stones moves few
// of them. A bar takes the room of a disc of its length: it needs that to turn, and what a stone is then moves no other to another layer. Sharing the stones out evenly would make every pile lower whenever a layer is added: more stones would then cover less.
/** Shares the stones out among layers, each at most `fill` full (in areas of a disc of radius 1), in a vessel `half` wide to either side. */
export function assignLayers(S, fill, half = 1) {
  const load = [], largest = [];
  // Two stones side by side need the vessel's width, however little of the area they take. A stone alone always has room.
  const room = (l, r) => !load[l] || load[l] + r * r <= fill && largest[l] + r <= half;
  for (const s of S) {
    if (s.layer < 0 || !room(s.layer, s.r)) for (s.layer = 0; !room(s.layer, s.r);) s.layer++;
    load[s.layer] = (load[s.layer] ?? 0) + s.r * s.r;
    largest[s.layer] = Math.max(largest[s.layer] ?? 0, s.r);
  }
}

// Puts stone i at a free spot of its layer, or at the least crowded of the spots tried.
function drop(S, i, R) {
  const s = S[i], others = S.slice(0, i).filter(o => o.layer === s.layer);
  let best = Infinity;
  for (let tries = 0; tries < 200 && best > 0; tries++) {
    const a = R() * 2 * Math.PI, d = Math.sqrt(R()) * (1 - s.r), x = d * Math.cos(a), y = d * Math.sin(a);
    const over = others.reduce((m, o) => Math.max(m, overlap({ ...s, x, y }, o)), 0);
    if (over < best) { best = over; s.x = x; s.y = y; }
  }
}

/**
 * Where two stones touch or nearly do: the normal (a → b), how far apart their middle lines are (below 0 when they cross), which end it is, and the points
 * of their middle lines, from their middles, nearest to each other. Discs have one such place, bars up to four.
 */
export function touching(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (!a.half && !b.half) return d > 1e-9 ? [{ nx: dx / d, ny: dy / d, apart: d, end: 0, px: 0, py: 0, qx: 0, qy: 0 }] : [];
  const found = [];
  let crossing = false;
  if (a.half && b.half) {
    const cross = a.ux * b.uy - a.uy * b.ux;
    if (cross) crossing = Math.abs(dx * b.uy - dy * b.ux) < Math.abs(cross) && Math.abs(dx * a.uy - dy * a.ux) < Math.abs(cross);
  }
  // Each end of one against the other's middle line; two ends that face each other count once.
  const ends = (s, o, ox, oy, flip) => {
    for (let side = s.half ? -1 : 1; side <= 1; side += 2) {
      const ex = side * s.ux, ey = side * s.uy, t = o.half ? ((ex - ox) * o.ux + (ey - oy) * o.uy) / (o.half * o.half) : 0;
      if (flip && !(o.half && Math.abs(t) < 1)) continue;
      const at = Math.max(-1, Math.min(1, t)), fx = at * o.ux, fy = at * o.uy, gx = ox + fx - ex, gy = oy + fy - ey, g = Math.hypot(gx, gy);
      if (g < 1e-9) continue;
      const nx = (flip ? -gx : gx) / g, ny = (flip ? -gy : gy) / g, end = (flip ? 2 : 0) + (side + 1) / 2;
      found.push(flip ? { nx, ny, apart: g, end, px: fx, py: fy, qx: ex, qy: ey } : { nx, ny, apart: g, end, px: ex, py: ey, qx: fx, qy: fy });
    }
  };
  ends(a, b, dx, dy, false); ends(b, a, -dx, -dy, true);
  // Bars that cross come apart the shortest way: the end that is least far through goes back.
  if (crossing && found.length) {
    const k = found.reduce((m, f) => f.apart < m.apart ? f : m);
    return [{ ...k, nx: -k.nx, ny: -k.ny, apart: -k.apart }];
  }
  return found;
}
/**
 * Whether two stones surely lie more than `gap` apart, so that touching() has nothing nearer. Most pairs do, and touching() costs many times as much.
 * It may say no for two bars that do lie that far apart, but never yes for a pair that does not.
 */
function clear(a, b, gap) {
  const dx = b.x - a.x, dy = b.y - a.y, reach = a.w + b.w + gap + 1e-9;
  if (a.half && b.half) {
    // Beside either bar's line the other one reaches no nearer than its middle's distance less its own extent that way.
    const cross = Math.abs(a.ux * b.uy - a.uy * b.ux);
    return Math.abs(dx * a.uy - dy * a.ux) - cross > reach * a.half || Math.abs(dx * b.uy - dy * b.ux) - cross > reach * b.half;
  }
  const bar = a.half ? a : b.half ? b : null;
  if (!bar) return dx * dx + dy * dy > reach * reach;
  const t = Math.max(-1, Math.min(1, (dx * bar.ux + dy * bar.uy) / (bar.half * bar.half) * (bar === a ? 1 : -1))) * (bar === a ? 1 : -1);
  const x = dx - t * bar.ux, y = dy - t * bar.uy;
  return x * x + y * y > reach * reach;
}
/** How deep two stones overlap; below 0 it is the gap between them. */
export const overlap = (a, b) => touching(a, b).reduce((m, k) => Math.max(m, a.w + b.w - k.apart), -Infinity);
// The lever arms of an impulse at a contact about the stone's middle: along the normal, and along the tangent at its rim.
const across = (x, y, nx, ny) => x * ny - y * nx, along = (x, y, nx, ny) => x * nx + y * ny;

/** Largest angle between the view axis and the up axis of a flat stone (degrees). The glasses at the cell's ends are close together, so flat stones stay face on. */
export const LEAN = 35;
/** A gem turns by itself at up to this much more or less than the average, as a share of it: in step, they would all flash at once. */
const IDLE_SPREAD = 0.4;
/**
 * How a cut gem turns over while it moves. Its phase only goes forward: if it went back whenever the stone rolls back, some
 * gems would never show their other side. It follows the rolling and the way gone rather than the time, so without `idle` a gem at rest is still.
 */
const TURNOVER = Object.freeze({
  least: 0.5,          // the phase rate of the slowest stone, × the fastest one's
  travel: 0.6,         // the phase per way gone in radii of the stone, × that per angle rolled: a stone moves for a moment only, and must show it turned
  most: 2,             // rad/s; falling stones would else flicker
  dwell: 0.7,          // 0 turns evenly; toward 1 the gem stays longer near face on, where it is brightest
});

/** The tilt (degrees) of a cut gem whose phase is `phase` (rad). */
export const turnedOver = phase => 90 + (phase - TURNOVER.dwell * Math.sin(phase)) * 180 / Math.PI;

// Where a stone is for a viewer who has turned by `turned`.
function turnedBack({ x, y }, turned) {
  if (!turned) return [x, y];
  const c = Math.cos(turned), s = Math.sin(turned);
  return [x * c + y * s, y * c - x * s];
}
/**
 * Position, radius, layer (0 is the farthest) and orientation (degrees, the core's yaw/tilt/roll) of a stone. What the stone is
 * the chamber does not know: `tilt` is for a flat one, `gemTilt` in its place for a cut gem, which turns all the way over.
 */
function pose(s, turned) {
  const a = (s.angle - turned) * 180 / Math.PI, [x, y] = turnedBack(s, turned);
  return {
    // A yaw would point a bar another way than it lies; without one it leans about its length.
    x, y, r: s.r, layer: s.layer, yaw: s.half ? 0 : s.yaw + s.yawRate * a, roll: s.roll + a,
    tilt: 90 + LEAN * Math.sin((s.tilt + s.tiltRate * a) * Math.PI / 180),
    gemTilt: turnedOver(s.phase),
  };
}

const NEAR = 0.05;     // gap below which two stones may touch within a step
const SPREAD = 60;     // rounds of pushing apart after a refill

/** Pairs of stones of the same layer at most NEAR apart. */
export function neighbours(S) {
  const pairs = [], order = [...S].sort((a, b) => a.layer - b.layer || a.x - b.x), largest = S.reduce((m, s) => Math.max(m, s.r), 0);
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) {
    const a = order[i], b = order[j], dx = b.x - a.x;
    if (b.layer !== a.layer || dx > a.r + largest + NEAR) break;
    const reach = a.r + b.r + NEAR, dy = b.y - a.y;
    if (dx * dx + dy * dy < reach * reach) pairs.push([a, b]);
  }
  return pairs;
}

// Bars are so thin that what
// is little for a disc is deep for them: as long as one overlaps by more than BAR_DEEP, there are up to `more` rounds more.
const BAR_DEEP = 0.03, BAR_ROUNDS = 40;
/** Pushes overlapping stones apart; the wall goes last, so no stone ends outside the vessel: `hold` moves a stone back into it. */
export function push(S, pairs, rounds, hold = contain, more = BAR_ROUNDS) {
  let deep = true;
  for (let i = 0; i < rounds || deep && i < rounds + more; i++) {
    deep = false;
    for (const [a, b] of pairs) {
      if (a.half || b.half) { if (!clear(a, b, 0) && part(a, b)) deep = true; continue; }
      // The same as part(), written out for two discs: they are most pairs.
      const dx = b.x - a.x, dy = b.y - a.y, reach = a.w + b.w + 1e-9;
      if (dx * dx + dy * dy > reach * reach) continue;
      const d = Math.hypot(dx, dy), over = a.w + b.w - d;
      if (over <= 0 || d <= 1e-9) continue;
      const nx = dx / d, ny = dy / d, o = over / 2;
      a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
    }
    for (const s of S) hold(s);
  }
}
// Pushes two stones apart, one of them a bar, and says whether they overlapped deeply.
function part(a, b) {
  let deep = false;
  for (const { nx, ny, apart, px, py, qx, qy } of touching(a, b)) {
    const over = a.w + b.w - apart;
    if (over <= 0) continue;
    if (over > BAR_DEEP * Math.min(a.w, b.w)) deep = true;
    const ca = across(px, py, nx, ny), cb = across(qx, qy, nx, ny), ta = ca * 2 / a.inertia, tb = cb * 2 / b.inertia, o = over / (2 + ca * ta + cb * tb);
    a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
    if (a.half) { a.angle -= ta * o; aim(a); }
    if (b.half) { b.angle += tb * o; aim(b); }
  }
  return deep;
}

// Moves a stone that reaches beyond the wall to the nearest place inside. Both ends of a bar must lie in the tube, so its middle must lie in two discs at once.
function contain(s) {
  const m = 1 - s.w, x = s.x, y = s.y;
  if (!s.half) { const d = Math.hypot(x, y); if (d > m) { const k = m / d; if (k < 1) { s.x = x * k; s.y = y * k; } } return; }
  const into = (ex, ey) => {
    const d = Math.hypot(x + ex, y + ey), k = d > m ? m / d : 1;
    return k < 1 && /** @type {[number, number]} */ ([(x + ex) * k - ex, (y + ey) * k - ey]);
  };
  const one = into(s.ux, s.uy);
  const two = into(-s.ux, -s.uy), inside = ([x, y], e) => Math.hypot(x + e * s.ux, y + e * s.uy) <= m;
  if (!one && !two) return;
  if (one && inside(one, -1)) [s.x, s.y] = one;
  else if (two && inside(two, 1)) [s.x, s.y] = two;
  else {
    // The bar is a chord: its middle lies on the line across it.
    const h = Math.sqrt(m * m - s.half * s.half) / s.half * (s.x * -s.uy + s.y * s.ux < 0 ? -1 : 1);
    s.x = -s.uy * h; s.y = s.ux * h;
  }
}

// Relative motion of b against a at the contact: along the normal (a → b), along the tangent
// (normal turned +90°, b's rim minus a's rim) and in spin. With b null, b is the wall turning at W.
function slip({ a, b, nx, ny, ca, la, cb, lb }, W) {
  const tx = -ny, ty = nx;
  if (b) return {
    vn: (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + b.spin * cb - a.spin * ca,
    vt: (b.vx - a.vx) * tx + (b.vy - a.vy) * ty - b.spin * lb - a.spin * la,
    w: b.spin - a.spin,
  };
  return { vn: -(a.vx * nx + a.vy * ny + a.spin * ca), vt: W - (a.vx * tx + a.vy * ty + a.spin * la), w: W - a.spin };
}

// slip()'s `vn` alone.
const closing = ({ a, b, nx, ny, ca, cb }) => b ? (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + b.spin * cb - a.spin * ca : -(a.vx * nx + a.vy * ny + a.spin * ca);

// Impulses along the normal, along the tangent at the rims and in spin, on b (or the wall), and their opposites on a.
// Every stone has mass 1, whatever its size: only what pulls it down differs.
function impulse({ a, b, nx, ny, ca, la, cb, lb }, jn, jt, jr) {
  a.vx -= nx * jn - ny * jt; a.vy -= ny * jn + nx * jt; a.spin -= (jt * la + jr + jn * ca) * 2 / a.inertia;
  if (b) { b.vx += nx * jn - ny * jt; b.vy += ny * jn + nx * jt; b.spin -= (jt * lb - jr - jn * cb) * 2 / b.inertia; }
}

// One iteration of a contact between two stones: slip() and impulse() written out, since nearly all the time of a step goes here.
function solve(k, b) {
  const { a, nx, ny, ca, la, cb, lb } = k, tx = -ny, ty = nx, ia = a.inertia, ib = b.inertia;
  let avx = a.vx, avy = a.vy, as = a.spin, bvx = b.vx, bvy = b.vy, bs = b.spin;
  const vn = (bvx - avx) * nx + (bvy - avy) * ny + bs * cb - as * ca, vt = (bvx - avx) * tx + (bvy - avy) * ty - bs * lb - as * la;
  const jn = Math.max(0, k.jn + (k.most - vn) / k.mn), hold = k.mu * jn, jt = Math.max(-hold, Math.min(hold, k.jt - vt / k.mt));
  const n = jn - k.jn, t = jt - k.jt, x = nx * n - ny * t, y = ny * n + nx * t;
  avx -= x; avy -= y; as -= (t * la + n * ca) * 2 / ia;
  bvx += x; bvy += y; bs -= (t * lb - n * cb) * 2 / ib;
  const lim = k.rho * jn * k.r, jr = Math.max(-lim, Math.min(lim, k.jr - (bs - as) / k.mr)), r = jr - k.jr;
  as -= r * 2 / ia; bs -= -r * 2 / ib;
  a.vx = avx; a.vy = avy; a.spin = as; b.vx = bvx; b.vy = bvy; b.spin = bs;
  k.jn = jn; k.jt = jt; k.jr = jr;
}

/** How far the grip goes from its usual strength at `loose` 1, as powers of e: of all stones together with time, and of one layer and one stone against the others. */
const WANDER = Object.freeze({ all: 1.5, layer: 0.7, stone: 0.245, stay: [1.2, 6], change: 0.8 });
/** From one value in -1..1 to the next, each kept for a time (s) of its own. It begins once a chamber's stones have settled. */
export function wandering(R) {
  let clock = -SETTLE, from = 0, to = 0, since = 0, until = 0;
  return dt => {
    clock += dt;
    if (clock > until) { from = to; to = 2 * R() - 1; since = until; until = clock + WANDER.stay[0] * (WANDER.stay[1] / WANDER.stay[0]) ** R(); }
    const x = Math.min(1, Math.max(0, (clock - since) / WANDER.change));
    return from + (to - from) * x * x * (3 - 2 * x);
  };
}
// How much better than the others a stone grips.
const evenly = (n, step) => 2 * ((n * step + 0.37) % 1) - 1;
const gripOf = (s, loose) => Math.exp(loose * (WANDER.layer * evenly(s.layer, 0.618034) + WANDER.stone * evenly(s.id, 0.7548777)));

// The coefficient of friction or of rolling at the relative speed v.
const between = ({ stick, slide }, v, bar) => bar ? slide + (stick - slide) * Math.exp(-Math.abs(v) / PHYSICS.catch) : Math.abs(v) < PHYSICS.stick ? stick : slide;

function step(S, dt, { speed, weight, idle = 0, loose = 0 }, pressed, all) {
  const P = PHYSICS, W = P.turn * speed;
  if (loose) for (const s of S) s.grip = gripOf(s, loose);
  const held = (a, b) => loose ? all * (b ? Math.sqrt(a.grip * b.grip) : a.grip) : 1;

  // Contacts from the positions at the start of the step. A gap g closes by at most g this step (speculative contact).
  const contacts = [];
  // (qx, qy) is b's arm to the contact; the wall has none. `most` is the speed along the normal at which the gap just closes.
  const add = (a, b, nx, ny, gap, end, px, py, qx = 0, qy = 0) => {
    const k = {
      a, b, nx, ny, gap, most: -Math.max(0, gap) / dt, id: (a.id * 65536 + (b ? b.id + 1 : 0)) * 4 + end, r: b ? (a.w + b.w) / 2 : a.w, jn: 0, jt: 0, jr: 0,
      ca: across(px, py, nx, ny), la: along(px, py, nx, ny) + a.w, cb: b ? across(qx, qy, nx, ny) : 0, lb: b ? b.w - along(qx, qy, nx, ny) : 0,
    };
    // How far an impulse of 1 along the normal, along the tangent and in spin changes the speed there: by 1 for each mass, and by the squared lever × 2 / inertia.
    const masses = b ? 2 : 1, ia = 2 / a.inertia, ib = b ? 2 / b.inertia : 0;
    k.mn = masses + k.ca * k.ca * ia + k.cb * k.cb * ib;
    k.mt = masses + k.la * k.la * ia + k.lb * k.lb * ib;
    k.mr = ia + ib;
    // Sticking is judged on the motion before this step's gravity, which would make every resting contact look like sliding.
    const m = slip(k, W), bar = a.half || b?.half;
    const grip = held(a, b);
    k.mu = between(P.friction, m.vt, bar) * grip;
    k.rho = between(P.rolling, m.w * k.r, bar) * grip;
    contacts.push(k);
  };
  for (const s of S) {
    for (const side of s.half ? [-1, 1] : [1]) {
      const px = side * s.ux, py = side * s.uy, x = s.x + px, y = s.y + py, d = Math.hypot(x, y);
      if (d > 1e-9 && d + s.w > 1 - NEAR) add(s, null, x / d, y / d, 1 - d - s.w, (side + 1) / 2, px, py);
    }
  }
  const pairs = neighbours(S);
  for (const [a, b] of pairs) {
    if (!a.half && !b.half) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), gap = d - a.w - b.w;
      if (d > 1e-9 && gap < NEAR) add(a, b, dx / d, dy / d, gap, 0, 0, 0, 0, 0);
    } else if (!clear(a, b, NEAR)) for (const { nx, ny, apart, end, px, py, qx, qy } of touching(a, b)) {
      const gap = apart - a.w - b.w;
      if (gap < NEAR) add(a, b, nx, ny, gap, end, px, py, qx, qy);
    }
  }

  const keep = Math.exp(-P.drag * dt), fall = -P.gravity * weight / P.drag;
  for (const s of S) { s.vx *= keep; s.vy = fall + (s.vy - fall) * keep; s.spin *= keep; }

  // Each contact starts from the impulses it ended the last step with. From zero, the iterations are too few to carry a high
  // pile of small stones: it sinks into itself, and never comes quite to rest.
  for (const k of contacts) {
    const o = pressed.get(k.id);
    if (o) impulse(k, k.jn = o.jn, k.jt = o.jt, k.jr = o.jr);
  }
  // Layers never touch each other, so each can go through all its iterations by itself: what it needs then stays in the processor's cache.
  const layers = [];
  for (const k of contacts) (layers[k.a.layer] ??= []).push(k);
  for (const layer of layers) if (layer) for (let it = 0; it < P.iterations; it++) for (const k of layer) {
    // Most contacts are only near ones that no impulse goes through, and leave everything as it is.
    if (k.jn === 0 && k.jt === 0 && k.jr === 0 && closing(k) >= k.most) continue;
    if (k.b) { solve(k, k.b); continue; }
    let m = slip(k, W);
    const jn = Math.max(0, k.jn + (k.most - m.vn) / k.mn);
    const jt = Math.max(-k.mu * jn, Math.min(k.mu * jn, k.jt - m.vt / k.mt));
    impulse(k, jn - k.jn, jt - k.jt, 0); k.jn = jn; k.jt = jt;
    m = slip(k, W);
    const lim = k.rho * jn * k.r, jr = Math.max(-lim, Math.min(lim, k.jr - m.w / k.mr));
    impulse(k, 0, 0, jr - k.jr); k.jr = jr;
  }

  for (const s of S) {
    // The contacts hold a resting stone to the wall's speed at its place before it moves on.
    const gone = Math.hypot(s.vx + W * s.y, s.vy - W * s.x);
    s.x += s.vx * dt; s.y += s.vy * dt; s.angle += s.spin * dt; aim(s);
    s.phase += (Math.min(TURNOVER.most, s.phaseRate * (Math.abs(s.spin - W) + TURNOVER.travel * gone / s.r)) + idle * (1 + IDLE_SPREAD * 2 * s.yawRate)) * dt;
  }

  // What the impulses left overlapping.
  push(S, pairs, 4);
  return new Map(contacts.map(k => [k.id, k]));
}

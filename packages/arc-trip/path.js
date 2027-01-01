// Where the camera of the arc trip is and where it looks: along a winding path, and through the balls on it.
// In a ball one smooth curve leads through the holes where the balls in it touch, and the camera looks along it without haste.

/** How far the camera flies in a second, the distance between two walls, half the length of a ball, and how wide the path swings. */
export const SPEED = 0.25, WALL = 0.75, HALF = 0.45, BEND = 4.6;
/** Seconds until the trip begins again, dark at both ends. It keeps the balls that are remembered few. */
export const ROUND = 3600;
export const FADE = 4;

const add = (a, b, k = 1) => a.map((v, i) => v + k*b[i]), dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2], times = (a, k) => a.map(v => v*k);
const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]], length = a => Math.hypot(a[0], a[1], a[2]), unit = a => times(a, 1/length(a));
const ease = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a)/(b - a))); return k*k*k*(k*(6*k - 15) + 10); };
// SLOW: the speed in the middle of a ball, against outside. EDGE: seconds around a ball in which the view is worked out ahead.
const Y = [0, 1, 0], SLOW = 0.8, EDGE = 7, START = [0, 0, -0.5], END = [1, 1, 1.5];
/** How far the path swings, as uSway in the shader; `bend` is 1 for the usual path. */
export const swayOf = bend => 0.075*BEND*bend;
let sway = swayOf(1);   // of the trip that is being worked out
// The path outside, as offset() in the shader.
const path = z => { const b = -sway; return [b*(Math.cos(z) + Math.cos(z*Math.sqrt(0.75))), b*(Math.sin(z*Math.SQRT2) + Math.sin(z*Math.sqrt(0.5))), z]; };
const slope = z => times(add(path(z + 0.1), path(z - 0.1), -1), 5);
const square = (u, f) => unit(add(u, f, -dot(u, f)));
// The way through the ball that is wall BALL. way: 0 to 7, the same way with right, left, up and down exchanged.
// quarter: by how many quarter turns the camera has rolled when it comes out.
function ballOf(BALL, way, quarter) {
  const IN = (WALL*BALL - HALF)/SPEED, OUT = (WALL*BALL + HALF)/SPEED;
  const pIn = path(IN*SPEED), pOut = path(OUT*SPEED), along = unit(add(pOut, pIn, -1)), right = unit(cross(Y, along)), up = cross(along, right), sx = way & 1 ? -1 : 1, sy = way & 2 ? -1 : 1;
  const frame = way & 4 ? [times(up, sx), times(right, sy), along] : [times(right, sx), times(up, sy), along];
  const local = v => frame.map(axis => dot(v, axis)), world = v => add(add(times(frame[0], v[0]), frame[1], v[1]), frame[2], v[2]);
  const tc = [1, 0, -1, 0][quarter], ts = [0, 1, 0, -1][quarter];
  const turned = v => [tc*v[0] - ts*v[1], ts*v[0] + tc*v[1], v[2]], back = v => [tc*v[0] + ts*v[1], tc*v[1] - ts*v[0], v[2]];
  // A cubic spline through the holes. It starts and ends the way the path outside does.
  const HOLES = [START, [0, 0, 0.5], [0.5, 0, 1], [1, 0.5, 1], END], v0 = local(slope(IN*SPEED)), v1 = turned(local(slope(OUT*SPEED)));
  const steps = HOLES.slice(1).map((p, i) => length(add(p, HOLES[i], -1)));
  const speeds = [0, 1, 2].map(c => {   // the speed at each hole, so that the bend never jumps
    const m = HOLES.map((_, i) => (i ? 0 : unit(v0)[c])); m[4] = unit(v1)[c];
    for (let n = 0; n < 200; n++) for (let i = 1; i < 4; i++) {
      const h = steps[i - 1], g = steps[i], p = HOLES[i][c];
      m[i] = (3*((p - HOLES[i - 1][c])*g/h + (HOLES[i + 1][c] - p)*h/g) - g*m[i - 1] - h*m[i + 1])/(2*(g + h));
    }
    return m;
  });
  // At both ends the curve also bends as much as the path outside.
  const bendOf = z => { const v = slope(z), a = times(add(slope(z + 0.05), slope(z - 0.05), -1), 10), f = unit(v); return times(add(a, f, -dot(a, f)), 1/dot(v, v)); };
  const b0 = local(bendOf(IN*SPEED)), b1 = turned(local(bendOf(OUT*SPEED))), h0 = steps[0], h3 = steps[3];
  const more0 = b0.map((b, c) => b - 6*(HOLES[1][c] - HOLES[0][c])/h0**2 + (4*speeds[c][0] + 2*speeds[c][1])/h0);
  const more1 = b1.map((b, c) => b - 6*(HOLES[3][c] - HOLES[4][c])/h3**2 - (2*speeds[c][3] + 4*speeds[c][4])/h3);
  const curve = [];   // points close together, with the way up to each
  for (let i = 0; i < 4; i++) for (let k = i ? 1 : 0; k <= 500; k++) {
    const x = k/500, h = steps[i], p = [0, 1, 2].map(c => (1 + 2*x)*(1 - x)**2*HOLES[i][c] + x*(1 - x)**2*h*speeds[c][i] + x*x*(3 - 2*x)*HOLES[i + 1][c] + x*x*(x - 1)*h*speeds[c][i + 1]
      + (i === 0 ? 0.5*h*h*more0[c]*x*x*(1 - x)**3 : i === 3 ? 0.5*h*h*more1[c]*x**3*(1 - x)**2 : 0));
    curve.push({ p, way: curve.length ? curve.at(-1).way + length(add(p, curve.at(-1).p, -1)) : 0 });
  }
  const LENGTH = curve.at(-1).way, RATE = 120, walk = [0];
  while (walk.at(-1) < LENGTH) {
    const u = walk.at(-1)/LENGTH, fast = SPEED*(length(v0)*(1 - u) + length(v1)*u);
    walk.push(walk.at(-1) + fast*(1 - (1 - SLOW)*ease(0, 0.2, u)*ease(1, 0.8, u))/RATE);
  }
  const STAY = (walk.length - 1 - (walk.at(-1) - LENGTH)/(walk.at(-1) - walk.at(-2)))/RATE, LATE = STAY - (OUT - IN);
  function placeIn(t) {   // seconds after the way in
    const j = Math.min(walk.length - 2, Math.floor(t*RATE)), way = Math.min(LENGTH, walk[j] + (walk[j + 1] - walk[j])*(t*RATE - j));
    let a = 0, b = curve.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (curve[m].way <= way) a = m; else b = m; }
    const k = (way - curve[a].way)/(curve[b].way - curve[a].way);
    return add(times(curve[a].p, 1 - k), curve[b].p, k);
  }
  const place = t => (t < IN ? add(START, local(add(path(t*SPEED), pIn, -1))) : t < IN + STAY ? placeIn(t - IN) : add(END, turned(local(add(path((t - LATE)*SPEED), pOut, -1)))));
  const upOutside = t => {
    const z = (t < IN ? t : t - LATE)*SPEED, up = local(unit(add(Y, times(add(slope(z + 0.1), slope(z - 0.1), -1), 1.25), 3)));
    return t < IN ? up : turned(up);
  };
  // The view, for every 1/RATE s from FROM on.
  const FROM = IN - EDGE, COUNT = Math.ceil((STAY + 2*EDGE)*RATE), timeOf = j => FROM + j/RATE;
  // Plain numbers instead of add(): this is most of the work, and it must fit between two frames.
  const soften = (list, wide) => {
    const shares = [], flat = Float64Array.from(list.flat());
    for (let k = -3*wide; k <= 3*wide; k += 4) shares.push([k, Math.exp(-0.5*(k/wide)**2)]);
    return list.map((_, j) => {
      let x = 0, y = 0, z = 0;
      for (const [k, share] of shares) {
        const i = 3*Math.min(list.length - 1, Math.max(0, j + k));
        x += share*flat[i]; y += share*flat[i + 1]; z += share*flat[i + 2];
      }
      return unit([x, y, z]);
    });
  };
  const straight = Array.from({ length: COUNT }, (_, j) => unit(add(place(timeOf(j) + 0.48), place(timeOf(j)), -1)));
  const inner = j => ease(FROM, FROM + 4, timeOf(j))*ease(FROM + STAY + 2*EDGE, FROM + STAY + 2*EDGE - 4, timeOf(j));
  const views = soften(straight, 0.75*RATE).map((f, j) => unit(add(times(straight[j], 1 - inner(j)), f, inner(j))));
  // Up is carried along without rolling. What is missing at the end is spread over the whole way.
  const ups = [square(upOutside(FROM), views[0])];
  for (let j = 1; j < COUNT; j++) ups.push(square(ups[j - 1], views[j]));
  const last = COUNT - 1, goal = square(upOutside(timeOf(last)), views[last]), ROLL = Math.atan2(dot(cross(ups[last], goal), views[last]), dot(ups[last], goal));
  ups.forEach((u, j) => { const a = ROLL*ease(0, last, j); ups[j] = add(times(u, Math.cos(a)), cross(views[j], u), Math.sin(a)); });
  function viewAt(t) {
    const x = (t - FROM)*RATE, j = Math.floor(x);
    if (j < 0 || j >= last) return null;
    return [views, ups].map(list => unit(add(times(list[j], 1 - x + j), list[j + 1], x - j)));
  }
  return { BALL, way, IN, OUT, STAY, LATE, ROLL, place, viewAt, back, world, frame, hand: Math.sign(dot(cross(frame[0], frame[1]), frame[2])) };
}
// The balls are at walls that keep their shape and have curls: every twelfth. Of the next two such walls the one that
// lies straighter ahead is taken, so that the ball is in sight on the way to it.
const aside = n => [2.1, 1.6, 1.2, 0.8].reduce((sum, d) => { const z = WALL*n - d; return sum + Math.acos(Math.min(1, dot(unit(add(path(z + 0.12), path(z), -1)), unit(add(path(WALL*n), path(z), -1))))); }, 0);
// How well a way suits the path outside: it should turn first to where the path is drifting on the way in, and last to
// where the path drifts on the way out.
const suits = (n, way) => {
  const a = path(WALL*n - HALF), b = path(WALL*n + HALF), along = unit(add(b, a, -1)), right = unit(cross(Y, along)), up = cross(along, right);
  const x = times(way & 4 ? up : right, way & 1 ? -1 : 1), y = times(way & 4 ? right : up, way & 2 ? -1 : 1);
  return dot(unit(slope(WALL*n - HALF)), x) + dot(unit(slope(WALL*n + HALF)), y);
};
// What the balls look like inside, in turn: the three patterns, and when their windows are open.
const INSIDES = [[[14, 22, 7], [3.0, 15.5, 0.0]], [[3, 45, 23], [20.0, -3.5, 15.5]], [[10, 43, 2], [1.7, 8.8, 8.5]]];

/** The trip on a path that swings `bend` times as far as usual. The balls on it are worked out as they come near, each from the one before. */
export function createTrip(bend = 1) {
  const balls = [], tries = [];
  // Works out a quarter of ball k, which has to be the next one: a whole ball would hold the picture up.
  function work(k) {
    sway = swayOf(bend);
    const old = balls[k - 1], from = old ? old.BALL : -3, n = aside(from + 12) < aside(from + 24) ? from + 12 : from + 24;
    const way = [0, 1, 2, 3, 4, 5, 6, 7].filter(w => !old || w !== old.way).reduce((a, b) => (suits(n, b) > suits(n, a) ? b : a));
    tries.push(ballOf(n, way, tries.length));
    if (tries.length < 4) return;
    balls[k] = {
      ...tries.reduce((a, b) => (Math.abs(b.ROLL) < Math.abs(a.ROLL) ? b : a)), inside: INSIDES[k % INSIDES.length],   // the one that has to roll least
      before: old ? old.before + old.LATE : 0   // how much longer than on the path outside it has taken so far
    };
    tries.length = 0;
  }
  const gone = (b, t) => t >= b.before + b.IN + b.STAY + EDGE;
  function ballAt(t) {   // the one that is next, or that the camera is in or has just left
    for (let k = 0; ; k++) {
      while (!balls[k]) work(k);
      const b = balls[k];
      if (gone(b, t)) continue;
      if (!balls[k + 1]) work(k + 1);
      return b;
    }
  }
  return {
    /** Works for about `ms` on the balls up to the moment `time`. Returns whether at(time) is quick now. After a leap far ahead there are many of them. */
    reach(time, ms) {
      const end = performance.now() + ms;
      for (let k = 0; ; k++) {
        while (!balls[k]) { if (performance.now() > end) return false; work(k); }
        if (!gone(balls[k], time % ROUND)) return true;
      }
    },
    /** `time` seconds after the start: whether the camera is in a ball, and the uniforms of the shader by name. */
    at(time) {
      time %= ROUND; sway = swayOf(bend);
      const ball = ballAt(time), { IN, OUT, STAY, LATE, place, viewAt, back, world } = ball, t = time - ball.before;
      const within = t >= IN && t < IN + STAY, view = viewAt(t);
      const [f, u] = !view ? [Y, Y] : within ? view : view.map(v => world(t < IN ? v : back(v)));
      const bright = Math.min(1, time/FADE, (ROUND - time)/FADE);
      const T = t < IN ? t : within ? OUT : t - LATE, base = Math.floor(T*SPEED/WALL), from = base*WALL;   // see uBase in the shader
      return {
        inside: within,
        uniforms: {
          uBase: [base], uPhase: [1, Math.SQRT2, Math.sqrt(0.75), Math.sqrt(0.5)].map(wave => from*wave % (2*Math.PI)),
          uT: [T - from/SPEED], uS: [(t < IN ? t : t - LATE) - from/SPEED], uLight: [bright*bright*(3 - 2*bright)],
          BALL: [ball.BALL - base], uRooms: ball.inside[0], uPassed: ball.inside[1], uBall: [t - IN],
          uFrame: ball.frame.flat(), uOut: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(v => world(back(v))), uHand: [ball.hand],
          uCam: [view ? 1 : 0], uWide: [ease(IN - 2, IN + 4, t)*ease(IN + STAY + 2, IN + STAY - 4, t)],
          uP: view ? place(t) : Y, uF: f, uU: u
        }
      };
    }
  };
}

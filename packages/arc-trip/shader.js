// What the arc trip looks like: walls across a winding path, and balls with a space of their own.
// The walls began as "Truchet + Kaleidoscope FTW" (CC0), https://www.shadertoy.com/view/7lKSWW ; see REFERENCES.md.
import { HALF, SPEED, WALL } from './path.js';

/**
 * What the walls look like. The space (the path, the walls across it, the balls and the way of the light through them) is the same for
 * every look; a look is these parts of the shaders:
 * - `changes`: kindOf(), turnAt() and flowAt(), by which the walls change.
 * - `wall`: plane(), which draws a wall at a place; lay(), which puts it behind what the ray has met, with `fog` as its share that is
 *   lost in the far light and `shade` for the inside of a ball; and lightBehind(), called when a ray sets out into the walls or, with
 *   `room` set, into a ball.
 * - `finish`: main(), from what effect() leaves behind to the pixel.
 * - `raised`: whether things stand out from the walls. A ray that just misses a ball then still gets its wall drawn, with `ballHit` unset, and
 *   the haze in a ball counts from where the ray enters it: counted from the camera, the ball would look filled up from outside.
 * - `tunnelSteps`: into how many steps a ray is cut to find the tunnel along the path, 48 if unset. Fewer are much faster, but lose bits of the tunnel's outline.
 */
export const LINES = {
  changes: `// The walls take turns: 0 keeps its shape, 1 turns the pattern in its segments, 2 flows out from the middle.
int kindOf(float n) { return int(mod(n, 3.0) + 0.5) % 3; }
float turnAt() { return kind == 1 ? -0.025*left : 0.0; }
float flowAt() { return kind == 2 ? 0.055*left : 0.0; }
`,
  wall: `// One wall at the place p. l: how far away, aa: size of a pixel there, n: which wall, or which of the three in the ball.
vec4 plane(vec2 p, float l, float aa, float n) {
  float wall = room ? n : n + uBase, seed = seedOf(wall), h_ = hashf(seed);
  float h0 = fract(1777.0*h_);
  float h1 = fract(2087.0*h_);
  float h3 = fract(3167.0*h_);
  float h4 = fract(3499.0*h_);

  float spin = 2.0*h4 - 1.0;
  p *= ROT((spin < 0.0 ? -1.0 : 1.0)*mix(0.15, 0.25, abs(spin))*(room ? 0.0 : spun()));   // slower than 0.15 looks as if it stood still
  float rep = room ? roomSeg[int(n + 0.5)] : segments[clamp(int(round(n)), 0, 7)];
  float sm = 0.05*20.0/rep;
  vec2 at = p;
  smoothKaleidoscope(p, sm, rep);
  float phi = atan(p.y, p.x);
  kind = room ? 2 : kindOf(wall);   // in the ball the pattern flows out of every hole
  vine = room || vineOf(wall);
  bool still = kind == 0;
  left = uFlow*(room ? LIVELY*(uPassed[int(n + 0.5)] - uBall) : still ? 0.0 : max(n*WALL/SPEED - uS, 0.0));
  float rho = length(p), turn = 2.0*PI*h0 + 0.025*3.0*seed;
  p.x += flowAt();
  p *= ROT(turn + turnAt());
  float z = uScale*mix(0.2, 0.4, h3);
  p /= z;
  p += 0.5 + floor(h1*1000.0);
  float tl = tanh_approx(0.33*l);
  float r = room ? roomR[int(n + 0.5)] : holeR[clamp(int(round(n)), 0, 7)];
  vec2 d2 = truchet_df(r, p);
  d2 *= z;
  float road = r*z;
  onRoad = rho < road;
  float ring = kind == 2 ? min(rho - road, max(d2.y, road + 0.125*z - rho)) : d2.y;
  // The lines turn into rings bit by bit, the further the opening is from the holes of the pattern.
  d2 = vec2(min(mix(d2.x, abs(ring), smoothstep(0.0, 0.3*z, abs(ring - d2.y))), abs(ring)), ring);
  float lw = 0.025*z;
  if (d2.y < 2.0*lw) {
    float spoke = spokes(at, phi, rep, sm, turn, z, r, lw, still);
    if (spoke > d2.y) d2 = vec2(abs(spoke), spoke);
  }
  float d = d2.x - lw;
  vec3 col = mix(vec3(1.0), vec3(0.0), smoothstep(aa, -aa, d));
  col = mix(col, vec3(0.0), smoothstep(mix(1.0, -0.5, tl), 1.0, sin(PI*100.0*d)));
  col = mix(col, vec3(0.0), step(d2.y, 0.0));
  float t = smoothstep(aa, -aa, -d2.y-3.0*lw)*mix(0.5, 1.0, smoothstep(aa, -aa, -d2.y-lw));
  // Where the pattern is too fine for the pixels, it melts into an even tone.
  return mix(vec4(col, t), vec4(vec3(0.25), 1.0), smoothstep(0.10*z, 0.30*z, aa));
}

// This look goes by the paint alone and is lit nowhere.
void lay(vec4 wall, float fog, float shade) { acol = alphaBlend(wall, acol); }
void lightBehind(vec3 sky) {}
`,
  finish: `// From linear light to the screen: more contrast, stronger colours, darker corners. q: place on the screen, 0 to 1.
vec3 postProcess(vec3 light, vec2 q) {
  vec3 c = pow(clamp(light, 0.0, 1.0), vec3(1.0/2.2));
  c = mix(c, smoothstep(0.0, 1.0, c), 0.4);
  c = mix(vec3(dot(c, vec3(0.33))), c, 1.4);
  vec2 edge = q*(1.0 - q);
  return c*(0.5 + 0.5*pow(19.0*edge.x*edge.y, 0.7));
}

// Everything is drawn in grey first. These sets of ink, middle tone and paper then colour it, by the place on the path.
const vec3 INK[5]   = vec3[5](vec3(0.02,0.04,0.13), vec3(0.00,0.09,0.10), vec3(0.12,0.05,0.01), vec3(0.13,0.02,0.06), vec3(0.07,0.03,0.15));
const vec3 TONE[5]  = vec3[5](vec3(0.25,0.42,0.69), vec3(0.22,0.57,0.55), vec3(0.74,0.55,0.26), vec3(0.75,0.38,0.44), vec3(0.48,0.38,0.70));
const vec3 PAPER[5] = vec3[5](vec3(0.95,0.98,1.00), vec3(0.95,1.00,0.97), vec3(1.00,0.98,0.90), vec3(1.00,0.96,0.94), vec3(0.98,0.95,1.00));   // the far light
// place: counted in walls.
vec3 tint(float light, float place, bool wall) {
  float at = mod(STEP_ON*place, 5.0);
  int a = int(at), b = (a + 1) % 5;
  float f = smoothstep(0.0, 1.0, fract(at));
  vec3 ink = mix(INK[a], INK[b], f), tone = mix(TONE[a], TONE[b], f), paper = wall ? mix(NEAR[a], NEAR[b], f) : mix(PAPER[a], PAPER[b], f);
  return light < 0.5 ? mix(ink, tone, 2.0*light) : mix(tone, paper, 2.0*light - 1.0);
}

void main() {
  vec2 q = gl_FragCoord.xy/uRes, p = 2.0*q - 1.0;
  p.x *= uRes.x/uRes.y;
  float light = clamp(dot(postProcess(effect(p)*uLight, q), vec3(0.3333)), 0.0, 1.0), here = uS*SPEED/WALL, rest = 1.0;
  vec3 col = vec3(0.0);
  for (int i = 0; i < 7; ++i) {
    // The still walls keep their colours. The others change on the way, and reach the ones of their place when they are passed.
    float n = floor(here) + float(i);
    col += share[i]*tint(light, uBase + (kindOf(uBase + n) == 0 ? n : n - 0.64*(n - here)), true);
    rest -= share[i];
  }
  for (int i = 0; i < HITS; ++i) { col += part[i]*tint(light, hue[i], true); rest -= part[i]; }
  col += max(rest, 0.0)*tint(light, uBase + here + 6.0, false);
  force *= uLight;
  outColor = vec4(graded(col*(1.0 - force.w) + force.xyz), 1.0);
}
`
};

const common = look => `const float PI = 3.141592654, SPEED = ${SPEED}, WALL = ${WALL};
uniform vec2 uRes;
// The knobs, see knobs.js and draw() in view.js.
uniform float uScale;        // how large the patterns of the walls are drawn, and with them the openings in the middle
uniform float uSway;         // how far the path swings
uniform float uFlow, uDrift; // how much the patterns change, and by how many seconds they are ahead
uniform float uSize, uAmount;   // of what a look has on its walls, against usual
// Places on the path, times and walls are counted from the last wall that was passed, since large numbers would be too coarse
// for the camera. Only what a wall looks like goes by its number from the start, which is uBase more.
uniform float uBase;
uniform vec4 uPhase;         // where the four waves of the path are at that wall
uniform float uT;            // seconds along the path outside
uniform float uS;            // seconds for what turns and changes there; other than uT only while the camera is in a ball
uniform float uLight;        // 0 black, 1 as bright as it is
uniform float BALL;          // the wall that is the ball which comes next, or that the camera is in
uniform mat3 uFrame, uOut;   // right, up and ahead of the space in it, seen from the path at the way in and at the way out
uniform float uHand;         // -1 where that space is a mirror image
uniform float uBall;         // seconds since the way in; it runs on evenly, for the patterns in the ball
uniform float uCam;          // 1 where the view below is used, in the ball and around it
uniform float uWide;         // how much wider the view is there
uniform vec3 uP, uF, uU;     // that view: place, ahead, up
// Seconds by which the walls outside have turned.
float spun() { return (uS + uBase*WALL/SPEED)*uFlow + uDrift; }
bool room = false;           // whether the wall being drawn belongs to the inside of the ball
FLAT float roomR[3], roomSeg[3];     // of the walls in the ball: size of the holes, number of segments
FLAT float holeR[8], segments[8], opening[8];   // of the walls outside; opening: how wide the way through is

// front over back
vec4 alphaBlend(vec4 back, vec4 front) {
  float behind = back.w*(1.0 - front.w), w = front.w + behind;
  return w > 0.0 ? vec4((front.xyz*front.w + back.xyz*behind)/w, w) : vec4(0.0);
}
mat2 ROT(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
// Numbers from 0 to 1 that look random. Which patterns the walls get depends on these constants.
float hashf(float n) { return fract(sin(n*12.9898)*13758.5453); }
float hashv(vec2 cell) { return fract(sin(dot(cell, vec2(127.1, 311.7)))*43758.5453123); }
// Close to tanh(x), and 1 from x = 3 on.
float tanh_approx(float x) { float s = x*x; return clamp(x*(27.0 + s)/(27.0 + 9.0*s), -1.0, 1.0); }
// |x| with its corner rounded off over the width k.
float roundAbs(float x, float k) { return abs(x) < 0.5*k ? x*x/k + 0.25*k : abs(x); }
// Folds the plane into one of rep equal segments around the middle, every other one mirrored. sm: how round the fold is.
void smoothKaleidoscope(inout vec2 p, float sm, float rep) {
  vec2 polar = vec2(length(p), atan(p.y, p.x));
  float size = 2.0*PI/rep, which = floor(polar.y/size + 0.5), angle = polar.y - which*size;
  if (mod(which, 2.0) < 0.5) angle = -angle;
  polar.y = sign(angle)*(PI/rep - roundAbs(PI/rep - abs(angle), sm));
  p = polar.x*vec2(cos(polar.y), sin(polar.y));
}

// The path, and its first two derivatives.
vec3 offset(float z) {
  return vec3(-uSway*(vec2(cos(z + uPhase.x), sin(z*sqrt(2.0) + uPhase.y)) + vec2(cos(z*sqrt(0.75) + uPhase.z), sin(z*sqrt(0.5) + uPhase.w))), z);
}
vec3 doffset(float z) { return 5.0*(offset(z + 0.1) - offset(z - 0.1)); }
vec3 ddoffset(float z) { return 1.25*(doffset(z + 0.1) - doffset(z - 0.1)); }

int kind = 0;   // which of the three kinds the wall is, see kindOf()
bool vine = false;   // whether the wall has curls, see vineOf()
const float CURL = 4.0;   // how far the lines curl, in radians
// One cell of the Truchet pattern: holes around its corners, and lines between them as the cell's number has it.
// x: distance to the nearest line, y: signed distance to the edge of the holes, below 0 in them.
vec2 truchet_df(float r, vec2 p) {
  vec2 mp = fract(p + 0.5) - 0.5;
  float h = hashv(floor(p + 0.5)), corner = length(abs(mp) - 0.5), d = min(corner, abs(corner - r));
  // The lines curl up in the middle of the cell. Out at the holes they are straight.
  float curl = vine ? CURL : 0.0, wide = sqrt(0.5) - r, near = 1.0 - min(length(mp)/wide, 1.0);
  float steep = curl*1.5*sqrt(near)*length(mp)/wide;
  mp *= ROT(curl*near*sqrt(near));
  float a = dot(vec2(sqrt(0.5)), mp), b = dot(vec2(sqrt(0.5), -sqrt(0.5)), mp);
  // How steeply the two change from here: this turns them back into true distances.
  float far = max(length(mp), 1e-4);
  float da = abs(a)*far/max(length(vec2(a + steep*b, b)), 1e-4), db = abs(b)*far/max(length(vec2(b - steep*a, a)), 1e-4);
  if (abs(b) > sqrt(0.5)) da = corner;
  if (abs(a) > sqrt(0.5)) db = corner;
  if (h > 0.85) d = min(d, min(da, db));
  else if (h > 0.5) d = min(d, da);
  else if (h > 0.15) d = min(d, db);
  return vec2(d, corner - r);
}

// How a changing wall changes. left is the time in seconds until the camera passes it, and at 0 every wall
// has the shape that holeOf() has checked for windows. It stays 0 in the walls that keep their shape.
float left = 0.0;
bool onRoad = false;   // whether the last wall was met inside the opening that the path goes through
uniform vec3 uRooms;    // the patterns of the balls in the ball, as seedOf() gives them for the walls
const float LIVELY = 0.4;   // how fast the patterns in the ball flow, compared to the walls outside
uniform vec3 uPassed;   // when each of them has its windows open: while the camera is in it
// Every fourth wall has curls. The kinds repeat after three walls, so each kind gets its turn.
bool vineOf(float n) { return int(mod(n, 4.0) + 0.5) % 4 == 1; }
// The number that the pattern of a wall is drawn from. The walls with curls take theirs from this list, in which the
// curls look like vines. By kind: 1, 2, 0, and so on.
const float VINES[9] = float[9](43.0, 14.0, 10.0, 7.0, 5.0, 31.0, 2.0, 13.0, 45.0);
float seedOf(float n) { return room ? uRooms[int(n + 0.5)] : vineOf(n) ? VINES[int(mod(floor(n/4.0), 9.0) + 0.5) % 9] : n; }
${look.changes}
// Spokes. Where a gap runs all the way around, the middle of the wall would float, so spokes hold it.
// Signed distance to the edge of a hole of the pattern, at a place given within one segment.
float holeAt(float rho, float phi, float turn, float z, float r) {
  vec2 q = rho*vec2(cos(phi), sin(phi));
  q.x += flowAt();
  q *= ROT(turn + turnAt());
  float h = (length(abs(fract(q/z) - 0.5) - 0.5) - r)*z;
  float road = r*z;
  return kind == 2 ? min(rho - road, max(h, road + 0.125*z - rho)) : h;
}

// How far the gap at this radius is from being closed anywhere around the wall. Above 0 it runs all the way around.
float gapAt(float rho, float wide, float turn, float z, float r) {
  float m = -1.0;
  for (int i = -4; i <= 4; ++i) m = max(m, holeAt(rho, wide*float(i)/4.0, turn, z, r));
  return -m;
}

// Signed distance to the spokes, above 0 inside. at is the place on the wall, phi its angle within the segment.
float spokes(vec2 at, float phi, float rep, float sm, float turn, float z, float r, float lw, bool still) {
  const float STEP = 0.0125;
  float rho = length(at), wide = PI/rep - 0.25*sm;
  float best = -1.0, inner = rho;
  for (int way = -1; way <= 1; way += 2) {
    bool inside = false;
    for (int i = 0; i < 30; ++i) {
      float x = STEP*(round(rho/STEP) + float(way*i));
      if (x <= 0.0) return -1.0;   // the opening in the middle
      float h = holeAt(x, phi, turn, z, r);
      if (h < 0.0) inside = true;
      else if (inside || float(i)*STEP > 2.0*lw + 2.0*STEP) break;
      best = max(best, gapAt(x, wide, turn, z, r));
      inner = min(inner, x);
    }
  }
  if (best <= 0.0) return -1.0;
  // As many spokes as the segments allow evenly, or else as many as fit.
  float pairs = 0.5*rep, count = 0.0;
  for (float k = 1.0; k < 6.5; k += 1.0)
    if (count == 0.0 && abs(pairs/k - round(pairs/k)) < 0.01 && pairs/k <= 4.2/z && pairs/k >= 4.5) count = round(pairs/k);
  if (count == 0.0) count = round(2.9/z);
  float every = 2.0*PI/count;
  float a = atan(at.y, at.x) - PI/rep;
  float near = abs(mod(a + 0.5*every, every) - 0.5*every);
  float between = abs(mod(a, every) - 0.5*every);
  float w = mix(-3.2, 2.5, still ? step(1.5*lw, best) : smoothstep(0.0, 5.0*lw, best))*lw;          // they grow as the gap opens
  float w2 = mix(-3.2*lw, w, smoothstep(0.42, 0.56, inner));           // more of them in the outer gaps
  return max(w - rho*sin(min(near, 1.5)), w2 - rho*sin(min(between, 1.5)));
}
`;

/** Works out for the walls in sight what is the same all over them, since that is far too slow for every pixel. */
export const vertex = (look = LINES) => `#version 300 es
precision highp float;
#define FLAT flat out
${common(look)}
// The size of the holes in wall n: small in the still walls, large in the others, and in each as much larger as it takes
// to have windows near the middle. If that is not enough, the wall gets half the segments. x: size, y: segments.
vec2 holeOf(float n) {
  kind = room ? 0 : kindOf(n);
  float seed = seedOf(n), h_ = hashf(seed), wide_ = 0.5*float(kind);
  float rep = 2.0*round(mix(5.0, 30.0, fract(2687.0*h_))), z = uScale*mix(0.2, 0.4, fract(3167.0*h_));
  if (room) rep = 4.0*max(round(0.25*rep), 2.0);
  float turn = 2.0*PI*fract(1777.0*h_) + 0.025*3.0*seed;
  float r, enough = mix(0.14, 0.26, wide_);
  for (int pass = 0; pass < 3; ++pass) {
    float wide = PI/rep - 0.25*0.05*20.0/rep, share = 0.0;
    r = mix(0.30, 0.34, 0.5 + 0.5*cos(0.1*seed)) + 0.08*wide_;
    for (int k = 0; k < 18; ++k) {
      float open = 0.0, all = 0.0;
      for (int i = 0; i < 28; ++i) for (int j = -4; j <= 4; ++j) {
        float rho = 0.06 + 0.0125*float(i);
        all += rho;
        if (rho > r*z + 0.02*z && holeAt(rho, wide*float(j)/4.0, turn, z, r) < -0.075*z) open += rho;
      }
      share = open/all;
      if (share >= enough || r > 0.465) break;
      r += 0.01;
    }
    if (share >= 0.12 || rep < 20.0) break;
    rep = room ? 4.0*max(round(0.125*rep), 2.0) : 2.0*round(0.25*rep);
  }
  return vec2(r, rep);
}
void main() {
  for (int i = 0; i < 8; ++i) {
    vec2 hole = holeOf(uBase + float(i));
    holeR[i] = hole.x; segments[i] = hole.y;
    // The black frame reaches 0.075 inwards from the edge of the hole.
    opening[i] = (hole.x - 0.075)*uScale*mix(0.2, 0.4, fract(3167.0*hashf(seedOf(uBase + float(i)))));
  }
  room = true;
  for (int i = 0; i < 3; ++i) { vec2 hole = holeOf(float(i)); roomR[i] = hole.x; roomSeg[i] = hole.y; }
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** `inside` is for the pictures from within a ball. Each of the two leaves out what only the other needs, as they take seconds to compile. */
export const fragment = (inside, look = LINES) => `#version 300 es
precision highp float;
#define INSIDE ${Number(inside)}
#define FLAT flat in
${common(look)}
vec4 acol = vec4(0.0);   // what the ray has met so far
float scene = 0.0;       // the place that gives the wall being drawn its colours, counted in walls
const bool RAISED = ${Boolean(look.raised)};
// How the ray meets the wall being drawn, for looks with things that stand out from it: the way it goes along the wall, and how straight it meets it, 1 from the front.
vec2 rayAlong = vec2(1.0, 0.0);
float rayFacing = 1.0;
// Of a ball seen from outside: its radius, the ray from its middle, the direction of the place on it, the size of a pixel there, and whether the ray meets it at all.
bool onBall = false, ballHit = true;
float ballR = 1.0, ballFine = 0.0;
vec3 ballO, ballD, ballN = vec3(0.0, 0.0, -1.0);
${look.wall}
// The far light, where the path leads.
vec3 skyColor(vec3 ro, vec3 rd) { return vec3(pow(max(dot(rd, normalize(offset(ro.z + 4.5) - ro)), 0.0), 20.0)); }

const float STEP_ON = 0.75;   // how many sets one wall is ahead of the one before it
const vec3 NEAR[5]  = vec3[5](vec3(0.52,0.76,0.98), vec3(0.48,0.89,0.80), vec3(1.00,0.83,0.46), vec3(1.00,0.66,0.64), vec3(0.79,0.67,1.00));   // one after the other along the path
vec4 force = vec4(0.0);   // the tunnel in front of this pixel: colour times cover, cover
float share[7];           // how much of this pixel each wall has
// A colour from the far side of the round of sets, so that it stands out from the wall behind it.
vec3 forceColor(float place) {
  float at = mod(STEP_ON*place + 2.0, 5.0);
  int a = int(at), b = (a + 1) % 5;
  vec3 c = mix(NEAR[a], NEAR[b], smoothstep(0.0, 1.0, fract(at)));
  return mix(clamp(mix(vec3(dot(c, vec3(0.3333))), c, 1.8) + 0.12, 0.0, 1.0), vec3(1.0), 0.40);
}
// Half the length of a ball along the path, and how many walls are left out before it.
const float HALF = ${HALF}, ROOM = 2.0;
// As wide as the way through at each wall, and an even passage from one width to the next in between.
float tube(float z) {
  float n = clamp(z/WALL, 0.0, 6.999);
  int i = int(n);
  float even = mix(opening[i], opening[i + 1], smoothstep(0.0, 1.0, fract(n)));
  // All the way through the ball it is as wide as the holes of the ball.
  float near = smoothstep(HALF + 0.25, HALF, abs(z - WALL*BALL));
  return near > 0.0 ? mix(even, opening[clamp(int(BALL + 0.5), 0, 7)], near) : even;
}
// How far x is outside the tunnel. v: from the path to x, square to the path. on: where on the path that is.
const vec4 WAVES = vec4(1.0, sqrt(2.0), sqrt(0.75), sqrt(0.5)), SLOPES = sin(0.1*WAVES)/0.1;
float outside(vec3 x, out vec3 v, out float on) {
  on = x.z;
  for (int i = 0; i < 2; ++i) {
    // offset() and doffset() together, with a third of the sines: this runs for every step of every ray.
    vec4 at = on*WAVES + uPhase, c = cos(at), s = sin(at);
    vec3 along = vec3(uSway*(SLOPES.x*s.x + SLOPES.z*s.z), -uSway*(SLOPES.y*c.y + SLOPES.w*c.w), 1.0);
    on += dot(x - vec3(-uSway*(c.x + c.z), -uSway*(s.y + s.w), on), along)/dot(along, along);
  }
  v = x - offset(on);
  return length(v) - tube(on);
}
// A clear tunnel around the path: the part of it between two distances on the ray. gate: how far ahead the wall is that this part lies behind.
vec4 field(vec3 ro, vec3 rd, float from, float to, float gate) {
  const int STEPS = ${look.tunnelSteps ?? 48};
  vec4 all = vec4(0.0);
  vec3 v;
  float on;
  to = clamp(to, from, from + 3.0);
  float behind = smoothstep(0.0, 0.5, gate);
  float a = from, ga = outside(ro + rd*a, v, on);
  for (int i = 1; i <= STEPS; ++i) {
    float b = mix(from, to, float(i)/float(STEPS)), gb = outside(ro + rd*b, v, on);
    if ((ga < 0.0) != (gb < 0.0)) {
      float t = mix(a, b, ga/(ga - gb));
      vec3 x = ro + rd*t;
      outside(x, v, on);
      float seen = smoothstep(0.05, 0.25, t);   // hardly there right around the camera
      float graze = 1.0 - abs(dot(rd, normalize(v)));
      float w = seen*mix(0.06, 0.32, behind)*(0.75 + 0.6*pow(graze, 6.0));
      all = alphaBlend(vec4(forceColor(uBase + on/WALL), clamp(w, 0.0, 0.9)), all);
    }
    a = b; ga = gb;
  }
  return all;
}

// The place of a point as the wall sees it: right, up, along the path.
mat3 frameAt(vec3 across) { vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), across)); return mat3(right, cross(across, right), across); }
float ran = 0.0;         // how far the ray had come before it entered the space that is being drawn
// The space in the ball: balls on all sides, one unit wide, with their middles at whole numbers, so that each touches six
// others. There they have their holes. The way in is at (0, 0, -0.5), the way out at (1, 1, 1.5).
const int CELLS = 13, HITS = 26;
float part[HITS], hue[HITS];   // as share[]; hue: the place that gives the colour
const float SIZE = 2.1;   // how large the pattern is drawn
// Returns whether the ray left through the way out; then x is where.
bool rooms(vec3 ro, vec3 rd, float pix, bool open, out vec3 x) {
  room = true;
  lightBehind(vec3(0.0));
  vec3 way = vec3(rd.x < 0.0 ? -1.0 : 1.0, rd.y < 0.0 ? -1.0 : 1.0, rd.z < 0.0 ? -1.0 : 1.0), cell = floor(ro + 0.5);
  bool left_ = false;
  for (int i = 0; i < CELLS && acol.w < 0.97 && !left_; ++i) {
    vec3 o = ro - cell;
    float b = dot(o, rd), h = b*b - dot(o, o) + 0.25;
    if (h > 0.0) {
      h = sqrt(h);
      for (int k = 0; k < 2; ++k) {
        float t = k == 0 ? -b - h : -b + h, far = t + ran, deep_ = RAISED ? t : far;
        if (t <= 1e-3 || acol.w >= 0.97) continue;
        vec3 q = 2.0*(o + rd*t), m = abs(q);
        // The pattern lies around each of the six holes and meets its mirror image half way to the next.
        int axis = m.x > m.y ? (m.x > m.z ? 0 : 2) : (m.y > m.z ? 1 : 2);
        float grow = 2.0/(1.0 + m[axis]);
        vec2 at = 0.5*grow*(axis == 0 ? m.yz : axis == 1 ? m.zx : m.xy);
        if (RAISED) {
          // The next place on the ray tells the way it goes along the wall.
          vec3 on = abs(q + 0.002*rd);
          vec2 next = 1.0/(1.0 + on[axis])*(axis == 0 ? on.yz : axis == 1 ? on.zx : on.xy) - at;
          if (at.y > at.x) next = next.yx;
          rayFacing = abs(dot(normalize(q), rd)); rayAlong = next/max(length(next), 1e-7);
        }
        if (at.y > at.x) at = at.yx;
        float aa = 3.0*pix*far*grow/max(abs(dot(q, rd)), 0.12);
        scene = uBase + BALL + cell.x + cell.y + cell.z;
        vec4 w = clamp(plane(at/SIZE, deep_, aa/SIZE, mod(cell.x + cell.y + cell.z, 3.0)), 0.0, 1.0);
        if (k == 1) w.xyz *= 0.80;   // the inside of a ball
        // The far balls lose their lines, and the last ones close.
        w = mix(w, vec4(vec3(k == 1 ? 0.5 : 0.62), w.w), smoothstep(1.8, 4.5, deep_));
        w.w = mix(w.w, 1.0, smoothstep(3.0, 5.0, deep_));
        int j = 2*i + k;
        part[j] = (1.0 - acol.w)*w.w;
        hue[j] = uBase + BALL - 55.1 + 0.75*(cell.x + cell.y + cell.z) + 0.25*(q.x + q.y + q.z);
        lay(w, smoothstep(0.5, 3.2, deep_), k == 1 ? 0.75 : 1.0);
        if (open && onRoad && k == 1 && axis == 2 && q.z > 0.0 && cell == vec3(1.0)) { left_ = true; ran = far; x = ro + rd*t; break; }
      }
    }
    vec3 ts = (cell + 0.5*way - ro)/rd;
    int n = ts.x < ts.y ? (ts.x < ts.z ? 0 : 2) : (ts.y < ts.z ? 1 : 2);
    cell[n] += way[n];
  }
  room = false;
  return left_;
}
// The walls ahead, from near to far, and the far light behind them.
vec3 color(vec3 ro, vec3 rd, vec3 nrd) {
  const int FURTHEST = 6;
  const float FADE_FROM = WALL, FADE_TO = WALL*float(FURTHEST), CLOSED = 0.95;   // from this cover on nothing behind is seen
  float nz = floor(ro.z/WALL), pix = length(nrd - rd);
  vec3 skyCol = skyColor(ro, rd);
  lightBehind(skyCol);
  float behind = ro.z, before = 0.0;   // the last wall that this ray went through: where on the path, and how far along the ray

  for (int i = 0; i <= FURTHEST; ++i) {
    float pz = WALL*(nz + float(i));
    vec3 off = offset(pz), across = normalize(doffset(pz));
    mat3 fr = frameAt(across);
    vec3 o = (ro - off)*fr, d = rd*fr, nd = nrd*fr;
    float n = nz + float(i);
    if (n < BALL && n >= BALL - ROOM) continue;   // room to see the ball from outside
#if !INSIDE
    if (n == BALL) {
      // A ball around the path: in through the hole at the front, out through the one at the back. Both holes lie on the path.
      vec3 in_ = offset(pz - HALF), out_ = offset(pz + HALF);
      float R = 0.5*length(out_ - in_);
      fr = frameAt(normalize(out_ - in_));
      o = (ro - 0.5*(in_ + out_))*fr; d = rd*fr;
      float b = dot(o, d), c = dot(o, o) - R*R, h = b*b - c;
      bool hit = h > 0.0;
      if (!hit && (!RAISED || h < -0.5*R*R)) continue;
      h = sqrt(max(h, 0.0));
      float t = -b - h;
      if (t <= 0.0 || acol.w >= CLOSED) continue;
      vec4 road = field(ro, rd, before, t, behind - ro.z);
      force += (1.0 - acol.w)*(1.0 - force.w)*vec4(road.xyz*road.w, road.w);
      vec3 q = (o + d*t)/R;
      if (RAISED) { q = normalize(q); onBall = true; ballHit = hit; ballR = R; ballO = o; ballD = d; ballN = q; ballFine = 3.0*pix*t; }
      // Both halves carry the wall, seen from the far pole: circles stay circles, and the halves meet at the middle.
      float grow = 2.0/(1.0 + abs(q.z));
      vec2 at = R*q.xy*grow;
      float aa = 3.0*pix*t*grow/max(abs(dot(q, d)), 0.12);
      scene = uBase + n;
      vec4 c4 = plane(at, t, aa, n);
      onBall = false; ballHit = true;
      // It comes out of the far light as the walls do.
      c4.xyz = mix(skyCol, c4.xyz, smoothstep(FADE_TO, FADE_FROM, pz - ro.z));
      c4 = clamp(c4, 0.0, 1.0);
      share[i] += (1.0 - acol.w)*c4.w*smoothstep(FADE_TO, FADE_TO - WALL, pz - ro.z);
      lay(c4, smoothstep(2.5*WALL, FADE_TO, pz - ro.z), 1.0);
      if (!hit) continue;
      // Behind its holes is the space in the ball.
      if (acol.w < CLOSED) {
        vec3 end, start = (ro + rd*t - in_)*uFrame;
        start.z = max(start.z, 1e-4);
        ran = t;
        rooms(start - vec3(0.0, 0.0, 0.5), rd*uFrame, pix, false, end);
        acol.w = 1.0;
      }
      break;
    }
#endif
    if (i == 0 || n == BALL) continue;
    if (acol.w >= CLOSED) break;
    float pd = -o.z/d.z;
    if (pd <= 0.0) continue;
    vec4 road = field(ro, rd, before, pd, behind - ro.z);
    force += (1.0 - acol.w)*(1.0 - force.w)*vec4(road.xyz*road.w, road.w);
    before = pd; behind = pz;
    vec2 at = (o + d*pd).xy;
    float aa = 3.0*length(at - (o - nd*o.z/nd.z).xy)*(pd + ran)/max(pd, 1e-4), ahead = pz - ro.z;
    scene = uBase + n;
    rayFacing = abs(d.z); rayAlong = d.xy/max(length(d.xy), 1e-4);
    vec4 pcol = plane(at, pd + ran, aa, n);
    pcol.xyz = mix(skyCol, pcol.xyz, smoothstep(FADE_TO, FADE_FROM, ahead));
    pcol.w *= smoothstep(0.0, 0.1*WALL, ahead);
    pcol = clamp(pcol, 0.0, 1.0);
    // A new wall takes its own colours out of the far light at once, and then keeps them.
    share[i] = (1.0 - acol.w)*pcol.w*smoothstep(FADE_TO, FADE_TO - WALL, ahead);
    // The first wall behind a ball is as clear as a near one, since the walls before the ball are left out.
    float nearer = n > BALL ? clamp(WALL*BALL - ro.z, 0.0, ROOM*WALL) : 0.0;
    lay(pcol, max(smoothstep(0.8*WALL, 4.5*WALL, ahead - nearer), smoothstep(4.6*WALL, 5.9*WALL, ahead)), 1.0);
  }
  return mix(skyCol, acol.xyz, acol.w);
}
uniform float uZoom;    // below 1 for a wider view
vec3 effect(vec2 p) {
  float z = uT*SPEED;
  vec3 ro = offset(z), ww = normalize(offset(z + 0.12) - ro), uu = normalize(cross(normalize(vec3(0.0, 1.0, 0.0) + 3.0*ddoffset(z)), ww)), vv = normalize(cross(ww, uu));
  if (uCam > 0.5) { ww = uF; uu = normalize(cross(uU, ww)); vv = cross(ww, uu); }
#if INSIDE
  uu *= uHand;
#endif
  vec2 np = p + 1.0/uRes;
  float rdd = mix(2.0 + tanh_approx(length(p)), 1.35, uWide)*uZoom;
  vec3 rd = normalize(p.x*uu + p.y*vv + rdd*ww), nrd = normalize(np.x*uu + np.y*vv + rdd*ww), x;
  for (int i = 0; i < 7; ++i) share[i] = 0.0;
  for (int i = 0; i < HITS; ++i) { part[i] = 0.0; hue[i] = 0.0; }
#if INSIDE
  if (!rooms(uP, rd, length(nrd - rd), true, x)) return acol.xyz*acol.w + 0.5*(1.0 - acol.w);
  // Out of the way out and on along the path.
  return color(offset(WALL*BALL + HALF) + uOut*(x - vec3(1.0, 1.0, 1.5)), uOut*rd, uOut*nrd);
#else
  return color(ro, rd, nrd);
#endif
}
// The colours as the knobs have them. uGrade: by which angle the hue is turned, how strong the colours are, how bright all is.
uniform vec3 uGrade;
vec3 graded(vec3 c) {
  if (uGrade == vec3(0.0, 1.0, 1.0)) return c;
  const vec3 EYE = vec3(0.299, 0.587, 0.114), AXIS = vec3(0.57735);
  float grey = dot(c, EYE), turn = cos(uGrade.x);
  c = c*turn + cross(AXIS, c)*sin(uGrade.x) + AXIS*dot(AXIS, c)*(1.0 - turn);
  return clamp((grey + (c - dot(c, EYE))*uGrade.y)*uGrade.z, 0.0, 1.0);
}
out vec4 outColor;
${look.finish}`;

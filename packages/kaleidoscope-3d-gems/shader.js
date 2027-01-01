// What the walls look like when they hold gems: a look for ../arc-trip/shader.js. The walls outside are dull black stone, cut through between
// the gems; the balls are glass. All is dark but the gems, and the gaps show the space beyond.
import { ACROSS, changes, COLOURS, finishOf, SLIDE } from '../kaleidoscope-3d/shader.js';
import { createTiles, G } from './gems.js';

const wall = `${COLOURS}const float ACROSS = ${ACROSS};
vec3 pane = vec3(1.0);         // for lay(): the colour that plane() drew
vec3 lit = vec3(0.0), seen = vec3(1.0);   // the light that has reached the eye, and how much of what lies behind still can
vec3 backlight = vec3(0.0);
uniform highp sampler2DArray uTiles;   // see gems.js: the gems of the rings, those of the rim; a row for each colour
// Pink and cyan change places among the walls outside: a wall of pink tourmaline just before one of ruby looks like two red ones.
const int ORDER[9] = int[9](0, 1, 2, 3, 4, 8, 6, 7, 5);
// Which of WHEEL a place has, or the one that comes \`on\` places later.
int colourAt(float place, int on) { int at = (stepAt(place) + on) % 9; return room ? at : ORDER[at]; }
vec4 over(vec4 front, vec4 back) { return front + back*(1.0 - front.w); }
#define APART (0.50/uAmount)   // in cells: from ring to ring
float armsOf(float rep) { return rep > 11.0 ? 0.5*rep : rep; }
float turned = 0.0;            // how far the wall has turned, since the light does not turn with it
float far_ = 1.0;              // how far away the wall is at this pixel
// Whether the gem at a distance and an angle from the opening lies whole on its sixth of a ball: 1, else 0. The sixths meet in circles.
float wholeAt(float dist, float angle, float z) {
  if (!room) return 1.0;
  vec2 c = 2.1*dist*abs(vec2(cos(angle), sin(angle)));   // 2.1: SIZE, how large a ball's pattern is drawn
  return smoothstep(0.0, 0.05, sqrt(2.0) - length(vec2(max(c.x, c.y) + 1.0, min(c.x, c.y))) - 2.1*${(1.1*G).toFixed(3)}*uSize*z);
}
// How far a ring has turned around the opening, in turns. Of three rings the first is full and goes one way; the other two go the other way together.
float asideOf(float ring, float start, float z) {
  if (kind != 1 || room) return 0.0;
  float group = floor(ring/3.0), inGroup = ring - 3.0*group, mid = start + APART*(3.0*group + (inGroup < 0.5 ? 0.0 : 1.5))*z;
  return (inGroup < 0.5 ? 1.0 : -1.0)*(mod(group, 2.0) < 0.5 ? 1.0 : -1.0)*ACROSS*left/(2.0*PI*max(mid, z));
}
// The thin glass of the balls, on which the gems sit.
vec4 glass(vec2 at, float rho, float z, float road, float aa, vec3 fall) {
  if (rho < road) return vec4(0.0);
  // Around the way through, the glass thins out to nothing, so that no hole is seen in it.
  float here = smoothstep(0.0, 1.1, (rho - road)/z);
  // The reflections of two tall windows, broad and soft. They stay nearly where they are on the screen and slip a little with the wall.
  vec2 s = gl_FragCoord.xy/uRes.y + 0.22*at*ROT(-turned);
  // On a ball they bend with it.
  if (onBall) s = 1.1*ballN.xy;
  float one = fract(0.9*(s.x*0.86 + s.y*0.50 + 0.05*sin(2.6*s.y + scene)) + 0.31*scene);
  float window = smoothstep(0.10, 0.22, one)*smoothstep(0.46, 0.38, one) + 0.6*smoothstep(0.50, 0.54, one)*smoothstep(0.62, 0.58, one);
  // Seen aslant, glass mirrors more.
  float slant = clamp(aa*uRes.y/max(far_, 1e-3)/3.0, 1.0, 5.0), mirrored = 0.034 + 0.034*(slant - 1.0);
  vec3 tint = mix(vec3(0.75, 0.92, 1.0), hueColor(WHEEL[colourAt(scene, 0)]), 0.35);
  // The light of colourless gems would look like dirt on the glass.
  float most = max(fall.x, max(fall.y, fall.z));
  fall *= 0.12 + 0.88*(most - min(fall.x, min(fall.y, fall.z)))/max(most, 1e-3);
  vec3 light = tint*(0.003 + mirrored*window + 0.006*(slant - 1.0)) + 0.22*min(fall, vec3(0.45));
  float cover = 0.05 + 0.04*min(slant - 1.0, 2.0);
  // Far away many walls lie behind each other, and their glass would add up to a haze.
  return vec4(light, cover)*here*mix(1.0, 0.3, smoothstep(0.7, 2.0, far_));
}
// Joins a shape to the openwork, with a round corner between them. web: how far outside it, in cells, and the direction in which that grows.
void join(inout vec3 web, float d, vec2 g) {
  const float ROUND = 0.11;
  float h = clamp(0.5 + 0.5*(web.x - d)/ROUND, 0.0, 1.0);
  web = mix(web, vec3(d, g), h);
  web.x -= ROUND*h*(1.0 - h);
}
// The wall: dull black stone, cut through between the gems. px: size of a pixel in cells, tilt: the way the ray goes along the wall.
vec4 stone(vec3 web, vec2 at, vec2 tilt, vec2 lamp, float px, vec3 fall, float dent) {
  const float THICK = 0.17;
  vec2 g = web.yz/max(length(web.yz), 1e-3);
  float steep = sqrt(max(1.0 - rayFacing*rayFacing, 0.0))/max(rayFacing, 0.25), toEdge = dot(web.yz, tilt)*steep, light = dot(g, lamp);
  vec3 tint = mix(vec3(0.85, 0.92, 1.0), hueColor(WHEEL[colourAt(scene, 0)]), 0.22);
  float bevel = smoothstep(-0.050 - px, -0.005, web.x);
  vec3 face = tint*0.0125*(1.0 - 0.6*dent) + 0.11*min(fall, vec3(0.45));
  face = mix(face, tint*(0.021 + 0.030*light), bevel);
  vec4 c = vec4(face, 1.0)*smoothstep(px, -px, web.x);
  // Through an opening the cut side of the wall shows its thickness.
  float down = clamp(web.x/max(-toEdge*THICK, 1e-4), 0.0, 1.0), side = toEdge < 0.0 ? smoothstep(px, -px, web.x + toEdge*THICK) : 0.0;
  return over(c, vec4(tint*(0.012 - 0.008*light)*(1.0 - 0.65*down), 1.0)*side);
}
// Rings of gems, each with a number of its own that it keeps while it widens. A ring begins with BASE gems; where they have moved far enough
// apart, others come up between them, so that none ever jumps. On rings that are not full only those on the arms are there.
vec4 rings(vec2 at, float rep, float z, float road, float aa, float seed) {
  float FULL = 0.62*uSize/uAmount;   // in cells: how close gems of a ring may be
  float rho = length(at), a = atan(at.y, at.x), base = room ? 8.0 : armsOf(rep), flow = kind == 1 ? 0.0 : ${SLIDE}*left/z;
  // In cells, from the opening to where a ring has come up: far enough for its first gems to have room beside each other.
  float NEAR = max(0.24*uSize, 0.56*uSize*base/(2.0*PI) - road/z);
  float first = floor((rho - road)/z/APART + (flow - NEAR)/APART);
  // Seen aslant, a gem hides more of the wall behind it, so gems from further away have to be looked at. The more aslant, the smaller lean is.
  float lean = max(rayFacing, 0.38), fine = onBall ? ballFine : aa*lean;
  vec2 tilt = rayAlong*ROT(turned), lamp = normalize(vec2(-0.64, 0.77))*ROT(turned);
  bool wide = onBall || lean < 0.85;
  vec4 c = vec4(0.0);
  float nearest = 1e9, dent = 0.0;
  vec3 web = vec3(1e3, 1.0, 0.0);
  vec3 fall = vec3(0.0);   // the coloured light that the gems let fall on the wall
  for (int i = -2; i < 3; ++i) {
    if (!wide && (i < 0 || i > 1) || !onBall && i < -1) continue;
    float ring = first + float(i), out_ = NEAR + APART*ring - flow;
    if (out_ < NEAR - 0.2) continue;
    float mid = road + out_*z, dice = hashf(seed*1.37 + 7.1*ring + 3.0), dice2 = hashf(seed*2.11 + 5.3*ring + 1.0), dice3 = hashf(seed*0.73 + 9.7*ring + 2.0);
    // The two rings that come up last, when the camera arrives, are full.
    bool full = mod(ring, 3.0) < 0.5 || ring > -0.5 && ring < 1.5, pair = !full && !room && dice2 > 0.5 && 2.0*PI*mid/base > 1.1*uSize*z;
    // As the ring widens, the one gem makes room for the other.
    float apart = smoothstep(1.1, 1.45, 2.0*PI*mid/base/z/uSize);
    float around = 2.0*PI*mid/z, more = full && !room ? max(floor(log2(around/base/FULL)), 0.0) : 0.0, count = base*exp2(more);
    float phase = room || full && dice3 > 0.5 ? 0.5/base : 0.0, aside = asideOf(ring, road + NEAR*z, z);
    float up = smoothstep(NEAR - 0.2, NEAR - 0.04, out_), turnOf = (a/(2.0*PI) - phase - aside)*count;
    // Each ring runs on a band of stone.
    join(web, abs(rho - mid)/z - mix(-0.10, 0.072, up), at/max(rho, 1e-4)*sign(rho - mid));
    if (!onBall && !room) {
      // Bridges to the next ring, staggered from ring to ring, or the bands alone would look like stripes. Near the opening the gems are close enough without. As a ring widens, others grow between them.
      float many = base*exp2(max(floor(log2(around/base/1.05)), 0.0)), from = phase + aside + (0.25 + 0.5*mod(ring, 2.0))/base, near = round((a/(2.0*PI) - from)*many);
      bool grown = many > 1.5*base && mod(near, 2.0) > 0.5;
      float to_ = 2.0*PI*(near/many + from);
      vec2 along = vec2(cos(to_), sin(to_)), e = at - along*(mid + clamp(dot(at, along) - mid, 0.0, APART*z));
      join(web, length(e)/z - mix(-0.10, 0.060, up*smoothstep(1.7, 2.5, around/base)*(grown ? smoothstep(1.05, 1.35, around/many) : 1.0)), e/max(length(e), 1e-4));
    }
    for (int k = -1; k < 3; ++k) {
      if (!wide && (k < 0 || k > 1)) continue;
      float one = floor(turnOf) + float(k), place = one/count + phase, angle = 2.0*PI*(place + aside);
      bool later = more > 0.5 && mod(one, 2.0) > 0.5;
      float there = up*wholeAt(mid, angle, z)*(later ? smoothstep(FULL, FULL + 0.10, around/count) : 1.0);
      if (there <= 0.0) continue;
      vec2 to = vec2(cos(angle), sin(angle)), by = vec2(-to.y, to.x);
      float pick = floor(4.0*fract(dice + (later ? 0.37 : 0.0))), sheet = (dice3 > 0.6 ? 0.0 : 3.0) + float(colourAt(scene, 0)/4), half_ = (sheet > 2.5 ? 0.50 : 0.60)*uSize*z;
      vec2 cell = vec2(pick, float(colourAt(scene, 0) % 4)) + 0.5;
      // Some places on the arms have a pair of gems, one on each side of the middle line. All others have one, turned over on every other side of an arm.
      for (int j = 0; j < 2; ++j) {
        if (j > 0 && !pair) break;
        float turn = pair ? (j > 0 ? -1.0 : 1.0) : fract((place - phase)*base) > 0.51 ? -1.0 : 1.0;
        vec2 center = mid*to + (pair ? 0.27*apart*uSize*z*turn*by : vec2(0.0)), flat_ = at - center, off = flat_;
        join(web, length(flat_)/z - mix(-0.05, 0.30*uSize, there*(j > 0 ? smoothstep(0.7, 1.0, apart) : 1.0)), flat_/max(length(flat_), 1e-4));
        float here = there*(j > 0 ? smoothstep(0.7, 1.0, apart) : 1.0), shown = here, depth;
        if (onBall) {
          // Where the gem is on the ball, and how far from its middle the ray passes.
          vec2 Y = center*ROT(-turned)/(2.0*ballR);
          float yy = dot(Y, Y), size = 1.0/(1.0 + yy), side = ballN.z < 0.0 ? -1.0 : 1.0;
          if (yy > 0.86) continue;
          vec3 P = 1.03*ballR*vec3(2.0*Y, side*(1.0 - yy))*size;
          depth = dot(P - ballO, ballD);
          // Around the border only the gems in front are left; those behind them would crowd there.
          shown *= smoothstep(0.10, 0.30, dot(normalize(P), normalize(ballO - P)));
          vec3 e = ballO + ballD*depth - P, ex = normalize(vec3(1.0, 0.0, 0.0) - ballD*ballD.x);
          off = vec2(dot(e, ex), dot(e, cross(ballD, ex)))/size*ROT(turned);
        } else {
          off -= tilt*dot(off, tilt)*(1.0 - lean);
          depth = dot(center, tilt);
        }
        // The light falls on the side away from the lamp. It comes from a blurred picture of the gem.
        vec2 spot = flat_ + 0.19*z*lamp;
        spot = vec2(dot(spot, to), turn*dot(spot, by))/half_;
        dent = max(dent, here*smoothstep(0.27, 0.20, length(flat_)/z/uSize));
        if (ballHit && max(abs(spot.x), abs(spot.y)) < 0.98) fall += here*smoothstep(0.90, 0.20, length(spot))*textureLod(uTiles, vec3((cell + 0.5*spot)/4.0, sheet), 6.0).xyz;
        vec2 in_ = vec2(dot(off, to), turn*dot(off, by))/half_;
        if (shown <= 0.0 || max(abs(in_.x), abs(in_.y)) > 0.98) continue;
        vec4 top = textureLod(uTiles, vec3((cell + 0.5*in_)/4.0, sheet), log2(max(fine/3.0/(2.0*half_)*float(textureSize(uTiles, 0).x)/4.0, 1.0)));
        // A gem comes up a little dark, and soon hides what is behind it. Darker, it would look like a lump of coal; clearer, it would mix with the gems behind it.
        top *= smoothstep(0.0, 0.7, shown);
        top.xyz *= mix(0.55, 1.0, shown);
        c = depth < nearest ? over(top, c) : over(c, top);
        if (top.w > 0.5) nearest = min(nearest, depth);
      }
    }
  }
  if (!onBall && !room) return over(c, stone(web, at, tilt, lamp, 0.5*aa/3.0/z, fall, dent));
  return ballHit ? over(c, glass(at, rho, z, road, aa, fall)) : c;
}
// One wall at the place p. l: how far away, aa: size of a pixel there, n: which wall, or which of the three in the ball. Only its cover counts, the rest is left for lay().
vec4 plane(vec2 p, float l, float aa, float n) {
  float wall = room ? n : n + uBase, seed = seedOf(wall), h_ = hashf(seed), spin = 2.0*fract(3499.0*h_) - 1.0;
  far_ = l;
  turned = (spin < 0.0 ? -1.0 : 1.0)*mix(0.15, 0.25, abs(spin))*(room ? 0.0 : spun());
  p *= ROT(turned);
  float rep = 4.0*clamp(round(0.125*(room ? roomSeg[int(n + 0.5)] : segments[clamp(int(round(n)), 0, 7)])), 2.0, 4.0);
  kind = room ? 2 : kindOf(wall);
  left = uFlow*LIVELY*(room ? uPassed[int(n + 0.5)] - uBall : max(n*WALL/SPEED - uS, 0.0));
  // All walls have the pattern at nearly the same scale, or their gems would differ in size. In a ball it is smaller: large gems would overlap around the holes.
  float z = uScale*(room ? 0.55 : 1.0)*mix(0.28, 0.32, fract(3167.0*h_)), road = z*(room ? roomR[int(n + 0.5)] : holeR[clamp(int(round(n)), 0, 7)]);
  onRoad = length(p) < road;
  vec4 all = rings(p, rep, z, road, aa, seed);
  pane = all.xyz/max(all.w, 1e-3);
  return vec4(vec3(1.0), all.w);
}
void lay(vec4 wall, float fog, float shade) {
  // Walls fade quickly, or their gems look like tiny ones among the large. Those behind a ball do not while it comes near: before it there is no other wall.
  float ahead = uBase + BALL + 0.5, slow = !room && scene > ahead ? 1.0 - smoothstep(BALL - 1.6, BALL - 0.7, uS*SPEED/WALL) : 0.0;
  float far = 1.0 - pow(1.0 - fog, mix(8.0, 2.5, slow));
  lit += seen*wall.w*mix(pane*shade, backlight, far);
  seen *= 1.0 - wall.w;
  acol = alphaBlend(wall, acol);
}
vec3 deep(float place) { return pow(mix(glowOf(colourAt(place, 0)), glowOf(colourAt(place, 1)), fract(place + 0.25)), vec3(1.5)); }
void lightBehind(vec3 sky) {
  if (room) { backlight = 0.006*deep(uBase + BALL + 1.0); return; }
  // Behind a ball the colours go on from another place, so there one passes into the other.
  float place = uBase + uS*SPEED/WALL + 2.0, ball = uBase + BALL + 0.5;
  backlight = mix(deep(min(place, ball - 0.001)), deep(max(place, ball + 0.001)), smoothstep(-1.0, 1.0, place - ball))*(0.012 + 0.035*sky);
}
`;

/** Puts what the graphics card drew on a canvas; the brightest places shine a little over their borders. */
function develop(c, drawn, width, height) {
  c.imageSmoothingQuality = 'high';
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.filter = 'none'; c.drawImage(drawn, 0, 0, width, height);
  c.globalCompositeOperation = 'screen'; c.globalAlpha = 0.10; c.filter = `brightness(0.8) contrast(2.6) blur(${width/300}px)`; c.drawImage(drawn, 0, 0, width, height);
}

const knobs = [
  { id: 'amount', group: 'contents', min: 0.7, max: 1.4, step: 0.05, start: 1, name: { en: 'Amount of gems', ja: '宝石の量' },
    tip: { en: 'How close the rings of gems, and the gems on them, lie.', ja: '宝石の輪の間隔と、輪の上の宝石の間隔を変えます。' } },
  { id: 'size', group: 'contents', min: 0.7, max: 1.3, step: 0.05, start: 1, name: { en: 'Size of gems', ja: '宝石の大きさ' },
    tip: { en: 'How large the gems are.', ja: '宝石の大きさを変えます。' } },
  { id: 'cut', group: 'contents', slow: true, start: 'mixed', name: { en: 'Cut', ja: 'カット' },
    options: [{ id: 'mixed', name: { en: 'Mixed', ja: 'いろいろ' } }, { id: 'brilliant', name: { en: 'Brilliant', ja: 'ブリリアント' } }, { id: 'step', name: { en: 'Step', ja: 'ステップ' } }, { id: 'octa', name: { en: 'Octahedron', ja: '八面体' } }] },
];
export const GEMS = { knobs, raised: true, changes, wall, finish: finishOf(), createTiles, develop };

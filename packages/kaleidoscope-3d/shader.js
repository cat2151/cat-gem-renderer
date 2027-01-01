// What the walls look like when they are made of the pieces of the retro kaleidoscope: a look for ../arc-trip/shader.js.
// Light shines through the walls from behind, through one after the other; the gaps between the pieces show the space beyond.
import { CORES, createTiles, LASTS } from './heaps.js';

// How the walls change, by the second. Those of kind 2 come forth from the opening. Those of kind 1 pass it sideways: pieces come in at one side
// of a mirror and leave at the other. Everything moves as fast near the opening as far out; turning, which moves the outside most, is only slight.
const TURN = 0.03;
export const SLIDE = 0.068, ACROSS = 0.075;

export const changes = `int kindOf(float n) { return 1 + int(mod(n, 2.0) + 0.5) % 2; }
float turnAt() { return kind == 1 ? 0.0 : ${TURN}*left*(room ? 1.6 : 1.0); }
float flowAt() { return kind == 1 ? 0.0 : ${SLIDE}*left; }
`;

/** The colours of the walls and of the light behind them. */
export const COLOURS = `// The main colour goes on by one from wall to wall: red, orange, yellow, lime, green, cyan, blue, violet, pink, as hues in degrees.
// They are chosen to look different. In even steps of hue, all from green to cyan looks like one colour.
const float WHEEL[9] = float[9](0.0, 30.0, 53.0, 86.0, 128.0, 195.0, 226.0, 262.0, 316.0);
// In a ball it goes on from room to room. For the wall after it to go on from there, every ball passed adds three; which of the three
// kinds of ball comes next tells how many that were.
int stepAt(float place) {
  float gone = (uRooms.x > 12.0 ? 0.0 : uRooms.x < 5.0 ? 1.0 : 2.0) + (!room && place > uBase + BALL + 0.5 ? 1.0 : 0.0);
  return int(mod(floor(place + 0.25) + 3.0*gone, 9.0) + 0.5) % 9;
}
vec3 hueColor(float deg) { return clamp(abs(mod(deg/60.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
// The light behind the walls has a little of the colour ahead. It fills every gap, where red would be too loud: pink stands in for it.
vec3 glowOf(int at) { return hueColor(at == 0 ? 322.0 : WHEEL[at])*0.9 + 0.05; }
`;

const wall = `${COLOURS}const float ACROSS = ${ACROSS};
const float THROUGH = 0.45;    // how much of the wall behind shows through a piece; the rest is the light of frosted glass right behind the wall
const float LASTS = ${LASTS.toFixed(1)};
const vec3 BACK = vec3(1.0, 0.965, 0.90);
vec3 pane = vec3(1.0);         // for lay(): the colour of the glass that plane() drew
vec3 lit = vec3(0.0), seen = vec3(1.0);   // the light that has reached the eye, and how much of what lies behind still can
// Turns the hue by deg degrees, and keeps the lightness and the strength.
vec3 hueTurned(vec3 c, float deg) {
  float hi = max(c.x, max(c.y, c.z)), lo = min(c.x, min(c.y, c.z)), d = hi - lo;
  if (d < 1e-4) return c;
  float h = hi == c.x ? (c.y - c.z)/d : hi == c.y ? 2.0 + (c.z - c.x)/d : 4.0 + (c.x - c.y)/d;
  return lo + d*hueColor(60.0*h + deg);
}
vec3 plateAt(float place) {
  return mix(BACK, mix(glowOf(stepAt(place)), glowOf((stepAt(place) + 1) % 9), fract(place + 0.25)), 0.50);
}
vec3 backlight = vec3(0.0);
uniform highp sampler2DArray uTiles;   // see heaps.js: four heaps of pieces, the bundles of the rim, the bundles of the rings
const float SPAN = 3.0;        // how many cells of the pattern a heap is wide; CORES counts in these cells too
// Which heap and bundles: others at every wall, the same all through a ball.
int moodAt() { return room ? int(mod(floor(scene/LASTS), 4.0) + 0.5) % 4 : int(mod(floor(scene + 0.25), 4.0) + 0.5) % 4; }
// Turns the main colour of the heap into that of the wall. The colours beside it move closer to it, those opposite stay as accents.
const float GATHER = 0.30;
float hueMain() { return vec4(357.0, 230.0, 335.0, 140.0)[moodAt()]; }
vec3 painted(vec3 c) {
  float hi = max(c.x, max(c.y, c.z)), lo = min(c.x, min(c.y, c.z)), d = hi - lo;
  if (d < 1e-4) return c;
  float h = 60.0*(hi == c.x ? (c.y - c.z)/d : hi == c.y ? 2.0 + (c.z - c.x)/d : 4.0 + (c.x - c.y)/d);
  float off = mod(h - hueMain() + 180.0, 360.0) - 180.0, far = abs(off);
  off = sign(off)*(far < 100.0 ? GATHER*far : mix(GATHER*100.0, 180.0, (far - 100.0)/80.0));
  // Red outshouts all others. Only a red wall has it: elsewhere the yellows end at orange and the violets at deep pink.
  float mid = WHEEL[stepAt(scene)], is = mod(mid + off + 180.0, 360.0) - 180.0, from = mod(mid + 180.0, 360.0) - 180.0;
  if (stepAt(scene) != 0) {
    bool warm = far < 100.0 ? from > 0.0 : is > 0.0;
    if (warm && is > -90.0 && is < 90.0) is = max(is, min(36.0, from > 0.0 ? from : 36.0));
    if (!warm && is > -90.0 && is < 90.0) is = min(is, -min(45.0, from < 0.0 ? -from : 45.0));
  }
  vec3 seenAs = lo + d*hueColor(is);
  // Dark orange and yellow would look brown.
  return stepAt(scene) == 1 || stepAt(scene) == 2 ? pow(max(seenAs, 0.0), vec3(0.85)) : seenAs;
}
// Shadows are not black: light comes in through the coloured glass around.
vec3 scattered(vec4 c, vec4 around) {
  vec3 own = c.xyz/max(c.w, 1e-3), near = around.xyz/max(around.w, 1e-3);
  float dark = 1.0 - smoothstep(0.0, 0.40, max(own.x, max(own.y, own.z)));
  return (own + dark*0.42*near)*c.w;
}
const vec2 CORES[12] = vec2[12](${CORES.map(c => `vec2(${c.map(v => v.toFixed(4))})`).join(', ')});
// Yellow to cyan have no dark neighbours as blue and violet are, so there thicker glass gives light and shade.
bool pale() { int at = stepAt(scene); return !room && at >= 2 && at <= 5; }
vec2 fromCore = vec2(0.0);     // in cells, from where the richest part of the heap is to lie when the camera arrives
// The heap at the place p, in cells: the colour of the glass, and how much of the pixel it covers. px: size of a pixel.
vec4 pieces(vec2 p, float px, float seed) {
  float size = float(textureSize(uTiles, 0).x);
  float level = log2(max(px/3.0/SPAN*size, 1.0));
  // Outside, the heap's richest part has reached the opening just when the camera does.
  if (!room) p = CORES[3*moodAt() + int(3.0*hashf(seed*1.23 + 8.0)) % 3] + fromCore;
  vec4 c = textureLod(uTiles, vec3(p/SPAN, float(moodAt())), level), under = textureLod(uTiles, vec3(p*ROT(1.13)*0.79/SPAN + 0.37, float(moodAt())), max(level - 0.34, 0.0));
  // Outside there is no second heap below, so that the space behind shows through the gaps.
  if (room) c += under*(1.0 - c.w);
  vec4 around = textureLod(uTiles, vec3(p/SPAN, float(moodAt())), max(level, 0.0) + 5.0);
  c.xyz = scattered(c, around);
  // Deeper where pieces lie on each other, as bright as before where there is one.
  if (pale()) c = vec4(pow(max(c.xyz/max(c.w, 1e-3), 1e-3), vec3(mix(1.0, 1.25, smoothstep(0.35, 0.9, around.w))))*c.w, c.w);
  return vec4(c.xyz/max(c.w, 1e-3), c.w);
}
float thru = THROUGH;          // for lay(): how much of what lies behind shows
vec3 shine = vec3(0.0);        // for lay(): the light from the surface and the inside of the glass rods
float turned = 0.0;            // how far the wall has turned, since the light does not turn with it
// A clear glass rod. off: from its middle line, along: along it, wide: half its width, z: size of the pattern, side: the direction across it.
vec4 rod(float off, float along, float wide, float aa, float which, float z, vec2 side) {
  // Glass drawn by hand is not quite even.
  wide *= 1.0 + 0.07*sin(along/wide*0.21) + 0.05*sin(along/wide*0.083 + 1.7);
  float t = off/wide, w = aa/wide;
  if (abs(t) > 1.0 + w) return vec4(0.0);
  float cover = smoothstep(1.0 + w, 1.0 - w, abs(t));
  t = clamp(t, -1.0, 1.0);
  // It has the main colour of the wall, or amber where yellow would be lost against the light. painted() turns it later, so it is turned back here.
  int at12 = stepAt(scene);
  bool amber = at12 >= 1 && at12 <= 2;
  float back = hueMain() - WHEEL[at12] + (amber ? (31.0 - WHEEL[at12])*(1.0/GATHER - 1.0) : 0.0);
  vec3 tone = hueTurned(amber ? vec3(0.97, 0.56, 0.12) : mix(vec3(1.0), pow(0.08 + 0.85*hueColor(WHEEL[at12]), vec3(1.6)), 0.76), back);
  float thick = sqrt(1.0 - t*t), edge = abs(t);
  // Near its edges it shows the pieces around it, small and mirrored; the middle is clear.
  float size = float(textureSize(uTiles, 0).x), bent = -t*(0.35 + 0.9*t*t);
  vec4 seenIn = textureLod(uTiles, vec3((vec2(along/z, bent*1.3) + 0.21)/SPAN, float(moodAt())), log2(max(aa/3.0/z/SPAN*size*2.5, 1.0)));
  vec3 c = mix(vec3(1.0), seenIn.xyz + 1.0 - seenIn.w, 0.75*smoothstep(0.35, 0.75, edge));
  c *= exp(log(tone)*0.75*thick);
  // the dark lines along its edges
  c *= mix(vec3(1.0), amber ? hueTurned(vec3(0.50, 0.27, 0.04), back) : 0.16 + 0.34*tone*tone, smoothstep(amber ? 0.30 : 0.50, 0.95, edge));
  // The light comes from the upper left of the screen. That side is darker, and the light gathered in the glass brightens the other.
  vec2 lamp = normalize(vec2(-0.64, 0.77)), across = side*ROT(-turned)*t;
  float to = dot(across, lamp);
  c *= 1.0 - 0.28*smoothstep(0.0, 0.9, to);
  vec3 glow = mix(tone, vec3(1.0), 0.25)*0.50*smoothstep(0.05, 0.60, -to)*(1.0 - smoothstep(0.60, 0.98, -to));
  // The highlight is wide, as of a window, and broken by the waves of the glass.
  float wave = 0.5 + 0.28*sin(along/wide*0.37 + 2.0*sin(along/wide*0.11)) + 0.22*sin(along/wide*0.93 + 1.3);
  float spark = 0.30*wave*pow(max(dot(vec3(across, thick), normalize(vec3(lamp*0.95, 1.0))), 0.0), 14.0);
  shine = mix(shine, glow*(0.7 + 0.5*wave) + spark, cover);
  return vec4(c, 1.0)*cover;
}
vec4 over(vec4 front, vec4 back) { return front + back*(1.0 - front.w); }
const float FIRST = 0.48;      // in cells: from the opening to the first ring of bundles
#define APART (0.50/uAmount)   // and from ring to ring
// The rod around the opening that the path goes through.
vec4 frame(vec2 at, float z, float road, float aa) {
  float rho = length(at), inner = road + 0.10*z;
  return rod(rho - inner, atan(at.y, at.x)*inner, (room ? 0.020 : 0.026)*z, aa, 0.0, z, at/max(rho, 1e-4));
}
// Coloured glass, thick times as thick: green gets deep green and yellow amber, not black.
vec4 thicker(vec4 c, float thick) { return vec4(pow(max(c.xyz/max(c.w, 1e-3), 1e-3), vec3(thick))*c.w, c.w); }
// Bundles of pieces hold the wall: two full rings around the opening, a few wide arms going out from them, and full rings that join the
// arms. The rest is left open in large gaps. Around the opening the bundles are small from afar, and grow together before the camera arrives.
const float FAR = 0.45;       // their size from afar, against 1 when grown
#define ARM (0.30*uAmount)    // how much of the way to the next arm an arm is wide
bool gappy() { return !room && abs(scene - uBase - BALL) > 0.25; }   // not the balls, neither outside nor inside
float coming = 0.0;   // seconds times LIVELY until the camera passes the wall
float closing(float dice) { return smoothstep(1.55, 0.50, coming + 0.25*(dice - 0.5)); }
float grownAt(float ring, float dice) { return gappy() && ring < 1.5 ? mix(FAR, 1.0, closing(dice)) : 1.0; }
float armsOf(float rep) { return rep > 11.0 ? 0.5*rep : rep; }
// Where the heap is kept: on the arms, and around the opening when the camera is near.
float kept(vec2 at, float rep, float z, float road, float aa) {
  if (!gappy()) return 1.0;
  float rho = length(at), arms = armsOf(rep), side = abs(fract((atan(at.y, at.x)/(2.0*PI) + 0.5)*arms + 0.5) - 0.5)*2.0;
  float arm = (side - ARM)*PI*rho/arms, core = rho - road - (FIRST + 1.5*APART)*z*closing(0.5);
  return smoothstep(aa, -aa, min(arm, core));
}
vec4 rosette(vec2 at, float rep, float z, float road, float aa, float seed) {
  float rho = length(at), a = atan(at.y, at.x)/(2.0*PI) + 0.5, first = floor((rho - road)/z/APART - FIRST/APART);
  vec4 c = vec4(0.0);
  for (int i = -1; i < 3; ++i) {
    // Only large or crowded bundles reach over the next ring.
    if (uSize <= 1.0 && uAmount <= 1.0 && (i < 0 || i > 1)) continue;
    float ring = first + float(i);
    if (ring < 0.0) continue;
    float mid = road + (FIRST + APART*ring)*z, dice = hashf(seed*1.37 + 7.1*ring + 3.0), dice2 = hashf(seed*2.11 + 5.3*ring + 1.0), dice3 = hashf(seed*0.73 + 9.7*ring + 2.0);
    bool full = ring < 0.5 || !room && (gappy() ? ring < 1.5 || mod(ring, 4.0) < 0.5 : mod(ring + floor(2.0*hashf(seed*1.91 + 4.0)), 2.0) < 0.5 || dice3 > 0.45);
    bool arm = gappy() && !full;
    float count = arm ? armsOf(rep) : rep*(full ? max(round(2.0*PI*mid/(0.60*uSize/uAmount*z)/rep), 1.0) : max(round(2.0*PI*mid/((room ? 1.25 : 0.95)*uSize/uAmount*z)/rep), 1.0)), aside = arm ? 0.0 : kind == 1 ? (mod(ring, 2.0) < 0.5 ? 0.10 : -0.10)*left*z/(2.0*PI*mid) : ring < 0.5 ? 0.045*left : 0.0, turnOf = (a + aside)*count + (full && dice3 > 0.4 ? 0.0 : 0.5);
    float unit = min((room ? 0.36 : 0.60)*uSize*z, 2.2*PI*mid/count)*grownAt(ring, dice);
    for (int k = 0; k < 2; ++k) {
      float one = floor(turnOf - 0.5) + float((k + int(mod(floor(turnOf - 0.5), 2.0))) % 2), odd = mod(one, 2.0), off = (turnOf - one - 0.5)*2.0*PI/count;
      // A bundle is folded, so both its sides are alike. In some rings every other one is of another kind.
      bool other = odd > 0.5 && (room ? dice3 > 0.35 : full && dice3 > 0.80);
      vec2 in_ = vec2(rho*cos(off) - mid, abs(rho*sin(off)))/(unit*(other ? 0.88 : 1.0));
      // It turns behind its fold, always so that the pieces move outwards.
      in_ *= ROT((full ? 0.25*PI*floor(4.0*dice2) : 0.0) + (kind == 1 ? 0.0 : room ? 1.2 : mix(1.0, 0.35, min(ring/3.0, 1.0)))*left);
      if (max(abs(in_.x), abs(in_.y)) > 0.98) continue;
      float pick = room ? mod(floor(4.0*hashf(seed)) + ring + (other ? 2.0 : 0.0), 4.0) : other ? 4.0 + floor(4.0*dice) : mod(floor(4.0*hashf(seed*0.57 + 6.0)) + ring, 4.0), sheet = pick < 4.0 ? 5.0 : 4.0;
      vec2 cell = vec2(mod(pick, 4.0), float(moodAt())) + 0.5;
      vec4 top = textureLod(uTiles, vec3((cell + 0.5*in_)/4.0, sheet), log2(max(aa/3.0/(2.0*unit)*float(textureSize(uTiles, 0).x)/4.0, 1.0)));
      top.xyz = scattered(top, textureLod(uTiles, vec3((cell + 0.3*in_)/4.0, sheet), 7.0));
      if (pale()) top = thicker(top, mod(ring + floor(2.0*hashf(seed*2.9 + 1.0)), 2.0) < 0.5 ? 2.6 : 1.0);
      c = over(c, top);
    }
  }
  return c;
}
// One wall at the place p. l: how far away, aa: size of a pixel there, n: which wall, or which of the three in the ball. Only its cover counts, the rest is left for lay().
vec4 plane(vec2 p, float l, float aa, float n) {
  float wall = room ? n : n + uBase, seed = seedOf(wall), h_ = hashf(seed), h1 = fract(2087.0*h_), spin = 2.0*fract(3499.0*h_) - 1.0;
  turned = (spin < 0.0 ? -1.0 : 1.0)*mix(0.15, 0.25, abs(spin))*(room ? 0.0 : spun());
  p *= ROT(turned);
  float rep = 4.0*clamp(round(0.125*(room ? roomSeg[int(n + 0.5)] : segments[clamp(int(round(n)), 0, 7)])), 2.0, 4.0);
  vec2 at = p;
  smoothKaleidoscope(p, 0.0, rep);
  kind = room ? 2 : kindOf(wall);
  coming = LIVELY*(room ? uPassed[int(n + 0.5)] - uBall : max(n*WALL/SPEED - uS, 0.0));
  left = uFlow*coming;
  float rho = length(p), turn = 2.0*PI*fract(1777.0*h_) + 0.025*3.0*seed, z = uScale*mix(0.2, 0.4, fract(3167.0*h_));
  // The heap slides aslant into the mirrors, so that shapes come and go at the folds.
  p.x += flowAt();
  p.y += kind == 1 ? -ACROSS*left : 0.7*flowAt();
  p *= ROT(turn + turnAt());
  p /= z;
  float r = room ? roomR[int(n + 0.5)] : holeR[clamp(int(round(n)), 0, 7)], road = r*z;
  fromCore = p - vec2((room ? 0.0 : r) + 0.50, 0.0)*ROT(turn + turnAt());
  p += 0.5 + floor(h1*1000.0);
  onRoad = rho < road;
  vec4 heap = pieces(p, aa/z, seed);
  heap.w *= smoothstep(-aa, aa, rho - road - 0.10*z)*kept(at, rep, z, road, aa);
  shine = vec3(0.0);
  vec4 bones = frame(at, z, road, aa), rings = rosette(at, rep, z, road, aa, seed), all = over(vec4(heap.xyz*heap.w, heap.w), over(rings, bones));
  float bare = bones.w*(1.0 - heap.w)*(1.0 - rings.w);
  // The rim of the opening: bundles that overlap a little, all the way around.
  float unit = (room ? 0.20 : 0.25)*uSize*z, mid = road + 0.75*unit;
  if (abs(rho - mid) < 1.05*unit) {
    float count = 4.0*round(2.0*PI*mid/(1.05*unit)/4.0), turnOf = (atan(at.y, at.x)/(2.0*PI) + 0.5 - (room ? 0.10 : 0.055)*left)*count;
    float level = log2(max(aa/3.0/(2.0*unit)*float(textureSize(uTiles, 0).x)/4.0, 1.0));
    for (int k = 0; k < 2; ++k) {
      float one = floor(turnOf - 0.5) + float((k + int(mod(floor(turnOf - 0.5), 2.0))) % 2), off = (turnOf - one - 0.5)*2.0*PI/count;
      vec2 in_ = vec2(rho*cos(off) - mid, rho*sin(off))/unit*ROT(0.45*sin((room ? 2.4 : 1.2)*left + 2.0*one)), cell = vec2(mod(one, 4.0), float(moodAt())) + 0.5;
      if (max(abs(in_.x), abs(in_.y)) > 0.98) continue;
      vec4 top = textureLod(uTiles, vec3((cell + 0.5*in_)/4.0, 4.0), level);
      top.xyz = scattered(top, textureLod(uTiles, vec3((cell + 0.3*in_)/4.0, 4.0), 7.0));
      all = over(top, all);
      bare *= 1.0 - top.w;
    }
  }
  pane = painted(all.xyz/max(all.w, 1e-3));
  thru = mix(THROUGH, 0.88, bare/max(all.w, 1e-3));
  shine = painted(shine*bare);
  return vec4(vec3(1.0), all.w);
}
void lay(vec4 wall, float fog, float shade) {
  lit += seen*wall.w*mix(pane*(1.0 - thru)*shade*BACK, backlight, fog);
  lit += seen*shine*(1.0 - fog)*0.8;
  seen *= mix(vec3(1.0), pane*thru*(1.0 - fog), wall.w);
  acol = alphaBlend(vec4(wall.xyz, wall.w*(1.0 - thru*(1.0 - fog))), acol);
}
void lightBehind(vec3 sky) {
  backlight = room ? 0.8*mix(BACK, plateAt(uBase + BALL + 1.0), 0.3) : mix(BACK, plateAt(uBase + uS*SPEED/WALL + 2.0), 0.75)*(0.60 + 0.38*sky);
}
`;

/** From the light that reached the eye to the pixel. `before`: what is still to be done with the light `c` before that. */
export const finishOf = (before = '') => `void main() {
  vec2 q = gl_FragCoord.xy/uRes, p = 2.0*q - 1.0, edge = q*(1.0 - q);
  p.x *= uRes.x/uRes.y;
  effect(p);
  vec3 c = (lit + seen*backlight)*1.15*uLight;
${before}  c *= 1.12;
  c = mix(c, 1.0 - exp(-(c - 0.55)/0.45)*0.45, step(0.55, c));   // the bright parts go softly towards white
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0/2.2));
  c = clamp(mix(vec3(dot(c, vec3(0.3333))), mix(c, smoothstep(0.0, 1.0, c), 0.32), 1.16), 0.0, 1.0);
  c = 0.012 + 0.988*c;
  c *= (0.6 + 0.4*pow(19.0*edge.x*edge.y, 0.7));
  outColor = vec4(graded(c), 1.0);
}`;

/** Puts what the graphics card drew on a canvas, with a soft glow. The blur goes by the width, so the look does not depend on the size. */
function develop(c, drawn, width, height) {
  c.imageSmoothingQuality = 'high';
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.filter = 'none'; c.drawImage(drawn, 0, 0, width, height);
  c.globalCompositeOperation = 'soft-light'; c.globalAlpha = 0.22; c.filter = `blur(${width/60}px)`; c.drawImage(drawn, 0, 0, width, height);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.09; c.filter = `blur(${width/240}px)`; c.drawImage(drawn, 0, 0, width, height);
}

// The tunnel along the path lies over everything, but so faintly that a third of the steps will do.
const knobs = [
  { id: 'amount', group: 'contents', min: 0.7, max: 1.4, step: 0.05, start: 1, name: { en: 'Amount of pieces', ja: '具材の量' },
    tip: { en: 'How close the rings of pieces lie, and how wide the arms are.', ja: '具材の輪の間隔と、腕の太さを変えます。' } },
  { id: 'size', group: 'contents', slow: true, min: 0.6, max: 1.3, step: 0.05, start: 1, name: { en: 'Size of pieces', ja: '具材の大きさ' },
    tip: { en: 'How large the pieces and their bundles are.', ja: '具材と、その束の大きさを変えます。' } },
  { id: 'kind', group: 'contents', slow: true, start: 'mixed', name: { en: 'Kind', ja: '種類' },
    options: [{ id: 'mixed', name: { en: 'Mixed', ja: 'いろいろ' } }, { id: 'cellophane', name: { en: 'Cellophane', ja: 'セロハン' } }, { id: 'coated', name: { en: 'Coated flakes', ja: '薄片' } }, { id: 'tiny', name: { en: 'Beads', ja: 'ビーズ' } }] },
];
export const PIECES = { knobs, changes, wall, tunnelSteps: 16, finish: finishOf('  c = mix(c, force.xyz, force.w*0.45);\n'), createTiles, develop };

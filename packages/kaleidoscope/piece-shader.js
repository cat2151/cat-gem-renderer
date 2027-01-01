// How the pieces of a traditional kaleidoscope that are not shards of glass look: one fragment shader for each shape.
//
// Lengths are × the piece's bounding radius, in the piece's own coordinates (y is toward the viewer at tilt 90). There are three ways to tell a shape:
// - a solid, by `float solid(vec3 p)`, the signed distance to its surface. A ray is followed through it, so a tilt shows its side,
//   and what is inside it turns with it. `vec3 look(vec3 p, vec3 n, vec3 d)` is the light that comes from its surface at p, normal n, against the ray d.
// - a flat sheet, by the straight sides of its outline in the xz plane.
// - a cord, by the points it goes through.
// look() reads what lies behind the piece itself.
//
// All light comes from the plate or from the front lights. Nothing shines by itself, or it would show in the dark.

import { FALL, LAMP } from './stone-shader.js';

const f = v => v.toFixed(4);

/** How far from its own pixel a piece shows what lies behind it, at most, × its bounding radius. */
export const LENS = 1.8;
/** How far beyond the piece its shadow reaches, × its bounding radius. */
export const SHADOW = 0.3;
export const VS = `#version 300 es
uniform vec4 uQuad;                        // centre, bounding radius and half the drawn square's side, in cell coordinates
out vec2 vCell;
void main() {
  vCell = uQuad.xy + (vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0) * uQuad.w;
  gl_Position = vec4(vCell, 0.0, 1.0);
}`;

const KIT = `#version 300 es
precision highp float;
uniform sampler2D uBehind, uBack;
uniform vec4 uQuad;
uniform mat3 uPose;                        // from the piece to the view
uniform float uPixel;                      // a pixel of the cell, in cell coordinates
uniform float uFront, uSolid;
uniform int uSide;                         // samples along a pixel's side
uniform vec3 uShown[3];                    // the sides of what the mirrors show: normal and place
uniform float uWithin;                     // how far from there something can still be seen, through a piece in front
uniform uint uSeed;
uniform vec4 uForm;                        // the shape's own measures
uniform float uThick;                      // half the piece's smallest width
uniform vec3 uTone;
in vec2 vCell;
// The same in each: a piece can be drawn into several pictures at once.
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;

const float IOR = 1.5;
const vec3 WAVE = vec3(0.61, 0.54, 0.46);  // micrometres
vec3 plate, ahead;                         // the plate's light here, and what of it comes through all that lies behind
float px;                                  // from one sample of the pixel to the next

uint mixed(uint h) { h ^= h >> 15; h *= 0x2c1b3c6du; h ^= h >> 12; h *= 0x297a2d39u; return h ^ h >> 15; }
float hash(int i, int k) { return float(mixed(uint(i) * 0x9e3779b1u ^ uint(k) * 0x85ebca77u ^ uSeed * 0xc2b2ae3du) >> 8) / 16777216.0; }
// Smooth from -1 to 1.
float noise(vec3 p, int k) {
  vec3 c = floor(p), t = p - c; t = t * t * (3.0 - 2.0 * t);
  ivec3 i = ivec3(c) + 512;
  float s = 0.0;
  for (int j = 0; j < 8; j++) {
    ivec3 e = ivec3(j & 1, j >> 1 & 1, j >> 2);
    vec3 w = mix(1.0 - t, t, vec3(e));
    ivec3 q = i + e;
    s += w.x * w.y * w.z * hash(q.x + 1024 * q.y + 1048576 * q.z, k);
  }
  return 2.0 * s - 1.0;
}

// The lights on the viewer's side, all together: brighter from the upper left, without any edge. A shape in them, like a window's, would show on every smooth piece and make it look like plastic.
float sky(vec3 d) { return 0.22 + 0.16 * dot(d, vec3(-0.45, 0.5, 0.74)); }
// What the surface of glass at p mirrors from the direction d, both the piece's own: the lights on the viewer's side, dull and uneven as on a worn surface, and what lies behind on the other.
vec3 aroundPiece(vec3 p, vec3 d) {
  vec3 w = uPose * d;
  // The plate is at the end of a long tube: a little to the side of it there is only the dark wall.
  return mix(ahead * smoothstep(0.55, 0.97, -w.z), vec3(uFront * sky(w) * (1.0 + 0.35 * noise(p * 5.0, 9))) + 0.05 * plate, smoothstep(-0.1, 0.1, w.z));
}
float fresnel(float c) { return 0.04 + 0.96 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }

vec3 cellAt(vec2 at) { return texture(uBehind, at * min(1.0, (1.0 - 2.0 * uPixel) / max(length(at), 1e-6)) * 0.5 + 0.5).rgb; }
// What a ray that leaves the piece at p sees behind it, \`depth\` away. To the sides there is the tube's dark wall.
vec3 beyond(vec3 p, vec3 d, float depth) {
  vec3 q = uPose * p, w = uPose * d;
  vec2 to = w.xy / max(-w.z, 0.15) * (q.z + depth);
  to *= min(1.0, ${f(LENS - 1)} / max(length(to), 1e-6));
  return cellAt(uQuad.xy + uQuad.z * (q.xy + to)) * mix(0.12, 1.0, smoothstep(0.15, 0.7, -w.z));
}
// How much a surface with the normal m in the view faces the window.
float facing(vec3 m) { return max(dot(m, vec3(-0.45, 0.5, 0.74)), 0.0); }
`;

const SOLID = `
float solid(vec3 p);
vec3 look(vec3 p, vec3 n, vec3 d);
vec3 normal(vec3 p);
// From just inside the surface along d to where it comes out.
float across(vec3 p, vec3 d) {
  float t = 0.0;
  for (int i = 0; i < 48; i++) { float s = -solid(p + d * t); if (s < 0.0) break; t += max(s, 0.01 * uThick); }
  return t;
}
// Follows a ray inside glass until it gets out: p and d become the place and the direction outside, len the way in the glass.
bool leave(inout vec3 p, inout vec3 d, out float len) {
  len = 0.0;
  for (int i = 0; i < 3; i++) {
    float t = across(p, d);
    p += d * t; len += t;
    vec3 n = normal(p), w = refract(d, -n, IOR);
    if (dot(w, w) > 0.0) { d = w; return true; }
    d = reflect(d, -n); p -= 0.03 * uThick * n;
  }
  return false;
}
// Goes along the ray to the surface; gives how near it came, 0 where it hits.
float reach(vec2 q, out vec3 p, out vec3 d) {
  d = vec3(0.0, 0.0, -1.0) * uPose; p = vec3(q, 0.0) * uPose;
  float t = -1.02, near = 1e3, at = t;
  if (dot(q, q) > 2.0) return near;
  for (int i = 0; i < 72 && t < 1.02; i++) {
    float s = solid(p + d * t);
    if (s < near) { near = s; at = t; }
    if (s < 0.004 * uThick) { near = 0.0; break; }
    t += s;
  }
  p += d * at;
  return near;
}
vec4 seen(vec2 q) {
  vec3 p, d;
  float cover = 1.0 - smoothstep(0.0, px, reach(q, p, d));
  if (cover <= 0.0) return vec4(0.0);
  vec3 n = normal(p);
  // Beside the outline the nearest point's normal may look away from the viewer.
  n = normalize(n - d * max(dot(n, d) + 0.02, 0.0));
  vec3 c = look(p, n, d);
  return cover * vec4(max(c, 0.0), 1.0);
}
float away(vec2 q) { vec3 p, d; return reach(q, p, d); }
`;

// Cellophane: folds part it into flat faces, each leaning its own way.
const CELLOPHANE = `
uniform vec3 uCut[6];                      // each side's direction in the sheet, and its distance from the middle
uniform int uCuts;
float outline(vec2 p) { float s = -1e3; for (int i = 0; i < uCuts; i++) s = max(s, dot(p, uCut[i].xy) - uCut[i].z); return s; }
vec3 land(vec2 q) {
  vec3 d = vec3(0.0, 0.0, -1.0) * uPose, p = vec3(q, 0.0) * uPose;
  float down = d.y < 0.0 ? min(d.y, -0.2) : max(d.y, 0.2);
  for (int i = 0; i < 4; i++) p -= d * p.y / down;
  return p;
}
vec3 look(vec3 p) {
  vec2 lean = vec2(0.0); float line = 1e3, bright = 0.0, twice = 0.0;
  for (int i = 0; i < 6; i++) {
    float a = 6.2832 * hash(i, 31), off = 0.9 * hash(i, 32) - 0.45; vec2 dir = vec2(cos(a), sin(a));
    float s = dot(p.xz, dir) - off + 0.05 * noise(p * 2.5, 40 + i), by = (0.15 + 0.35 * hash(i, 33)) * (hash(i, 34) < 0.5 ? -1.0 : 1.0);
    lean += dir * by * (smoothstep(-0.05, 0.05, s) * 2.0 - 1.0);
    line = min(line, abs(s)); bright = max(bright, smoothstep(0.05, 0.02, abs(s - 0.04)) * hash(i, 35));
    if (i == 0) twice = smoothstep(-0.008, 0.008, s - 0.25);
  }
  vec3 m = normalize(uPose * vec3(lean.x, 1.0, lean.y));
  // The further a face leans, the more film the light crosses; a corner is folded over and lies double.
  vec3 film = exp(log(uTone) * 0.24 * (1.0 + twice) / max(abs(m.z), 0.35));
  vec3 light = ahead * film * (0.95 + 0.6 * dot(m.xy, ${LAMP})) * (1.0 - 0.45 * smoothstep(0.02, 0.0, line));
  return mix(light, ahead * sqrt(film), 0.6 * bright);
}
vec4 seen(vec2 q) {
  vec3 p = land(q);
  float cover = clamp(0.5 - outline(p.xz) / px, 0.0, 1.0);
  return cover <= 0.0 ? vec4(0.0) : cover * vec4(max(look(p), 0.0), 1.0);
}
float away(vec2 q) { return outline(land(q).xz); }
`;

const MAIN = `
vec4 seen(vec2 q);                         // the light at a place in the view and how much is covered, premultiplied
float away(vec2 q);                        // how far that place is from the piece
void main() {
  if (dot(vCell, vCell) > 1.0) discard;     // nothing is seen beyond the tube's wall
  for (int i = 0; i < 3; i++) if (dot(uShown[i], vec3(vCell, -1.0)) > uWithin) discard;
  plate = texture(uBack, vCell * 0.5 + 0.5).rgb; ahead = cellAt(vCell);
  vec2 q = (vCell - uQuad.xy) / uQuad.z;
  px = uPixel / uQuad.z / float(uSide);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < uSide * uSide; i++) {
    vec2 at = q + (vec2(i % uSide, i / uSide) + 0.5 - 0.5 * float(uSide)) * px;
    sum += seen(at);
  }
  sum /= float(uSide * uSide);
  float shade = 0.0;
  if (uSolid > 0.0 && sum.a < 1.0) {
    float size = min(1.0, 2.0 * uThick);
    shade = 0.8 * uSolid * (1.0 - smoothstep(0.0, 0.15 * size, away(q + ${f(FALL)} * size * ${LAMP})));
  }
  o = o1 = o2 = vec4(sum.rgb, 1.0 - (1.0 - shade) * (1.0 - sum.a));
}`;

// The normal of a solid without sharp edges.
const SMOOTH = `
vec3 normal(vec3 p) {
  const vec2 e = vec2(1.0, -1.0);
  float h = 0.02 * uThick;
  return normalize(e.xyy * solid(p + h * e.xyy) + e.yyx * solid(p + h * e.yyx) + e.yxy * solid(p + h * e.yxy) + e.xxx * solid(p + h * e.xxx));
}
`;

// A glass rod: two balls with the skin stretched over them.
const TURNED = `
float solid(vec3 p) {                      // uForm: where the first ball is, how far the second is from it, their radii
  vec2 q = vec2(p.x - uForm.x, length(p.yz));
  float s = (uForm.z - uForm.w) / uForm.y, c = sqrt(1.0 - s * s), k = q.x * c - q.y * s;
  if (k < 0.0) return length(q) - uForm.z;
  if (k > c * uForm.y) return length(q - vec2(uForm.y, 0.0)) - uForm.w;
  return dot(q, vec2(s, c)) - uForm.z;
}
vec3 look(vec3 p, vec3 n, vec3 d) {
  vec3 v = refract(d, n, 1.0 / IOR), q = p - 0.03 * uThick * n, e = q, w = v;
  float len;
  bool free = leave(e, w, len);
  vec3 absorb = -log(uTone) * 0.42 / uThick;
  // The things behind lie so far away that a ball shows them upside down.
  vec3 c = (free ? beyond(e, w, 2.6 * uThick) : 0.1 * plate) * exp(-absorb * len);
  c += plate * uTone * 0.16 * min(1.0, len / (2.0 * uThick));
  return mix(c, aroundPiece(p, reflect(d, n)), min(1.0, 1.4 * fresnel(-dot(n, d))));
}`;

// A thin flake of plate glass with ground edges and a dichroic coating on its back.
const COATED = `
const float NF = 1.8;
uniform vec3 uCut[6];                      // each side's direction in the plate, and its distance from the middle
uniform int uCuts;
const vec2 GROUND = vec2(0.01, 0.01);        // the depth and width of the ground edge
float solid(vec3 p) {
  float s = abs(p.y) - uForm.x;
  for (int i = 0; i < uCuts; i++) {
    float e = dot(p.xz, uCut[i].xy) - uCut[i].z;
    s = max(s, max(e, dot(vec2(e + GROUND.y, p.y - uForm.x), normalize(GROUND))));
  }
  return s;
}
// Of the face that p lies on. From the distances around p, as in SMOOTH, the edges would mirror lamps in directions that no face has.
vec3 normal(vec3 p) {
  float s = abs(p.y) - uForm.x;
  vec3 n = vec3(0.0, p.y < 0.0 ? -1.0 : 1.0, 0.0);
  vec2 g = normalize(GROUND);
  for (int i = 0; i < uCuts; i++) {
    float e = dot(p.xz, uCut[i].xy) - uCut[i].z, ground = dot(vec2(e + GROUND.y, p.y - uForm.x), g);
    if (e > s) { s = e; n = vec3(uCut[i].x, 0.0, uCut[i].y); }
    if (ground > s) { s = ground; n = vec3(g.x * uCut[i].x, g.y, g.x * uCut[i].y); }
  }
  return n;
}
// The share of the light that the coating passes, at the cosine \`c\` of the way inside it. It mirrors the rest.
vec3 passed(float thick, float c) {
  // A real coating is many layers; one alone would hardly change its colour with the slant, so the slant counts more than in one.
  vec3 wave = 0.5 - 0.5 * cos(6.2832 * 2.0 * NF * thick * pow(c, 3.0) / WAVE);
  return 1.0 - 0.85 * smoothstep(0.05, 0.95, wave);
}
vec3 look(vec3 p, vec3 n, vec3 d) {
  bool flatTop = n.y > 0.95;
  // Fused glass is never quite even.
  n = normalize(n + 0.035 * vec3(noise(p * 3.0, 1), 0.0, noise(p * 3.0, 2)));
  vec3 v = refract(d, n, 1.0 / IOR), q = p - 0.03 * uThick * n;
  float len;
  bool free = leave(q, v, len);
  float thick = uForm.y * (1.0 + 0.02 * noise(p * 1.2, 3));
  float c = sqrt(1.0 - (1.0 - v.y * v.y) / (NF * NF));
  vec3 through = passed(thick, c), mirrored = 1.0 - passed(thick, sqrt(1.0 - (1.0 - d.y * d.y) / (NF * NF)));
  vec3 light = (free ? beyond(q, v, 0.5) : 0.35 * plate) * through * 0.95 + 0.02 * plate;
  light += mirrored * aroundPiece(p, reflect(d, vec3(0.0, 1.0, 0.0))) * 0.35;
  if (!flatTop) light *= 0.8 + 0.35 * dot((uPose * n).xy, ${LAMP});
  return mix(light, aroundPiece(p, reflect(d, n)), fresnel(-dot(n, d)));
}`;

// A short tube with round edges: a clear bead with a hole.
const TINY = `
float solid(vec3 p) {                      // uForm: the radii of the hole and of the bead, half its height, how round its edges are
  vec2 q = abs(vec2(length(p.xz) - 0.5 * (uForm.x + uForm.y), p.y)) - vec2(0.5 * (uForm.y - uForm.x), uForm.z) + uForm.w;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uForm.w;
}
vec3 look(vec3 p, vec3 n, vec3 d) {
  vec3 v = refract(d, n, 1.0 / IOR), q = p - 0.03 * uThick * n, absorb = -log(uTone) * 0.45 / uThick;
  float len;
  bool free = leave(q, v, len);
  vec3 c = (free ? beyond(q, v, 1.0) : 0.1 * plate) * exp(-absorb * len) + plate * uTone * 0.08 * min(1.0, len / uThick);
  return mix(c, aroundPiece(p, reflect(d, n)), min(1.0, 1.4 * fresnel(-dot(n, d))));
}`;

/** How many points a cord goes through. */
export const POINTS = 160;
/** How many steps between them make one part, for each of which `uPart` has a circle around it. */
export const PART = 16;
const PARTS = Math.ceil((POINTS - 1) / PART);
// Braided cord: dull, and half of the light comes through it. Its points come in the view's coordinates, so nothing of it has to be turned here.
const CORD = `
uniform vec3 uPath[${POINTS}];
uniform vec3 uPart[${PARTS}];                    // centre and radius
// uForm.x is the cord's radius. Gives how far its middle line is, and the place and the way along it of what is seen: of the parts that lie over one another the nearest to the viewer.
// Where neither the cord nor its shadow can be, it only says that the cord is far away: most of the square is such, and to go along all of the path there takes most of the time.
float follow(vec2 q, out vec3 off, out vec3 way) {
  float near = 1e3, top = -1e3, at = 0.0;
  int hit = -1; bool on = false;
  float room = uForm.x + max(px, 0.3 * uForm.x) + 0.001;   // 0.3: how far the shadow in main() reaches
  off = vec3(0.0); way = vec3(1.0, 0.0, 0.0);
  for (int k = 0; k < ${PARTS}; k++) if (length(q - uPart[k].xy) < uPart[k].z + room) for (int i = k * ${PART}; i < min(k * ${PART} + ${PART}, ${POINTS - 1}); i++) {
    vec3 a = uPath[i], b = uPath[i + 1] - a;
    vec2 w = q - a.xy;
    float u = clamp(dot(w, b.xy) / max(dot(b.xy, b.xy), 1e-9), 0.0, 1.0);
    w -= b.xy * u;
    float s = length(w);
    if (s < uForm.x) {
      float up = sqrt(uForm.x * uForm.x - s * s), z = a.z + b.z * u + up;
      if (z > top) { top = z; hit = i; at = u; off = vec3(w, up); on = true; }
    } else if (!on && s < near) { hit = i; at = u; off = vec3(w, 0.0); }
    near = min(near, s);
  }
  if (hit < 0) return near;
  // The way along it is smoothed between the points, or each piece of the path would show as a flat.
  vec3 before = uPath[hit] - uPath[max(hit - 1, 0)], here = uPath[hit + 1] - uPath[hit], after = uPath[min(hit + 2, ${POINTS - 1})] - uPath[hit + 1];
  way = normalize(mix(before + here, here + after, at));
  return near;
}
vec4 seen(vec2 q) {
  vec3 off, way;
  float cover = 1.0 - smoothstep(0.0, px, follow(q, off, way) - uForm.x);
  if (cover <= 0.0) return vec4(0.0);
  vec3 n = normalize(off - 0.98 * way * dot(off, way));
  float braid = 0.94 + 0.06 * sin(2.6 * dot(q, normalize(way.xy + 1e-5)) / uForm.x + 2.0 * dot(off.xy, vec2(-way.y, way.x)) / uForm.x);
  return cover * vec4(uTone * (braid * (0.5 * ahead + plate * (0.44 + 0.1 * n.z + 0.05 * dot(n.xy, ${LAMP})))), 1.0);
}
float away(vec2 q) { vec3 off, way; return max(follow(q, off, way) - uForm.x, 0.0); }
`;

/** The fragment shader of each shape. */
export const SHAPES = Object.freeze(Object.fromEntries([
  [SOLID, { turned: SMOOTH + TURNED, coated: COATED, tiny: SMOOTH + TINY }],
  ['', { cellophane: CELLOPHANE, cord: CORD }],
].flatMap(([way, shapes]) => Object.entries(shapes).map(([id, glsl]) => [id, KIT + way + glsl + MAIN]))));

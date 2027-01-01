// How a stone lies over what is behind it in the cell: the thickness, shadow and bending of
// Solidity. The core draws a stone alone, so all that needs its surroundings is here.
//
// The white edge of glass scatters the plate's light, and so is as bright as the plate is there: with a brightness of its own it
// would shine in the dark.

/** How far Solidity 1 moves the point that glass shows of what lies behind it, at most, × the stone's radius. */
export const BEND = 0.3;
/** How far beyond the stone's sprite its shadow reaches, × the stone's radius. */
export const SHADE = 0.3;
/** Pixels along a side of the soft silhouette. */
export const SOFT = 96;

const f = v => v.toFixed(4);
// The soft silhouette's Gaussian: samples to each side, their distance and the width, × the stone's radius.
const TAPS = 4, STEP = 0.04, SIGMA = 0.06;
// Where the light on the edges comes from, on the screen, and how far the shadow falls to the other side.
export const LAMP = 'vec2(-0.64, 0.77)', FALL = 0.12;

/** The stone's silhouette, blurred, over the square its shadow can reach: the edges' slope and the shadow are read from it. */
export const SOFT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform float uSpan, uLod;                 // half the square's side × half the sprite's, and the sprite's level to read
in vec2 vUv;
out vec4 o;
void main() {
  float sum = 0.0, all = 0.0;
  for (int y = -${TAPS}; y <= ${TAPS}; y++) for (int x = -${TAPS}; x <= ${TAPS}; x++) {
    vec2 d = vec2(x, y) * ${f(STEP)};
    float w = exp(-dot(d, d) / ${f(2 * SIGMA * SIGMA)});
    vec2 uv = ((vUv * 2.0 - 1.0) * uSpan + d) * 0.5 + 0.5;
    all += w;
    if (uv == clamp(uv, 0.0, 1.0)) sum += w * textureLod(uTex, uv, uLod).a;
  }
  o = vec4(sum / all);
}`;

/** `decode` is GLSL that defines `vec4 lit(sampler2D sprite, vec2 uv, bool through)`: the sprite's linear light, premultiplied, at a pixel of the cell. */
export const stoneFS = decode => `#version 300 es
precision highp float;
uniform sampler2D uTex, uSoft, uBehind, uBack;
uniform vec3 uQuad;                        // the square drawn, of the stone and its shadow
uniform vec2 uSize;                        // half the sprite's side and the stone's radius, in cell coordinates
uniform bool uGlass, uOld;                 // uOld: dull glass with dark edges, of a traditional kaleidoscope
uniform float uSolid, uPixel, uShare;   // uPixel: a pixel of the cell, in cell coordinates; uShare: how much of the stone is there
in vec2 vUv, vCell;
out vec4 o;
${decode}
float soft(vec2 d) { return texture(uSoft, d / uQuad.z * 0.5 + 0.5).r; }

void main() {
  if (dot(vCell, vCell) > 1.0) discard;     // nothing is seen beyond the tube's wall
  vec2 d = vCell - uQuad.xy, uv = d / uSize.x * 0.5 + 0.5;
  vec4 s = lit(uTex, uv, uGlass);
  vec3 c = s.a > 0.0 ? s.rgb / s.a : vec3(0.0);
  float shade = 0.0, lit = 0.0, dark = 0.0, rim = 0.0;
  vec2 bend = vec2(0.0);
  if (uSolid > 0.0) {
    shade = 0.8 * uSolid * soft(d + ${f(FALL)} * uSize.y * ${LAMP});
    vec2 e = vec2(0.04 * uSize.y, 0.0), slope = vec2(soft(d - e.xy) - soft(d + e.xy), soft(d - e.yx) - soft(d + e.yx));
    slope /= max(length(slope), 0.02);
    float edge = 1.0 - smoothstep(0.55, 0.98, soft(d)), side = dot(slope, ${LAMP});
    rim = 1.0 - smoothstep(0.5, 0.8, soft(d));
    lit = uSolid * edge * max(side, 0.0); dark = uSolid * edge * max(-side, 0.0);
    // Thick glass shows what lies behind it smaller, and at the edges from further out.
    bend = 0.18 * d + 0.2 * uSize.y * edge * slope;
    bend *= uSolid * min(1.0, ${f(BEND)} * uSize.y / max(length(bend), 1e-6));
  }
  if (uGlass) {
    vec3 plate = texture(uBack, vCell * 0.5 + 0.5).rgb;
    vec3 behind = texelFetch(uBehind, ivec2(gl_FragCoord.xy), 0).rgb;
    if (uSolid > 0.0) {
      vec2 at = vCell + bend;
      behind = texture(uBehind, at * min(1.0, (1.0 - 2.0 * uPixel) / length(at)) * 0.5 + 0.5).rgb;
    }
    if (uOld) c *= pow(clamp(max(max(c.r, c.g), c.b), 0.02, 1.0), 0.2);
    vec3 through = behind * c;
    // Light that the body of the glass gathers itself, so that glass over glass does not go black.
    through = mix(through, plate * c, (uOld ? 0.12 : 0.4) * uSolid);
    through *= mix(vec3(1.0), 0.4 * c, dark);
    // A white light along the edge makes a shard look like plastic.
    if (uOld) through *= 1.0 - 0.6 * uSolid * rim; else through = mix(through, plate, 0.85 * lit);
    c = through;
  } else {
    c *= (1.0 + 0.6 * lit) * (1.0 - 0.6 * dark);
  }
  o = uShare * vec4(s.a * c, 1.0 - (1.0 - shade) * (1.0 - s.a));   // over what is there, darkened by the shadow around the stone
}`;

// Folds an object-cell texture over the screen with the reflection group of the
// kaleidoscope's mirrors, turned as a whole on the screen. This is written twice, as pure JS (`screenToCell`,
// `foldPoint`) and in the fragment shader; the page test compares the two, so a
// change to one must be made to the other.
//
// Cell coordinates: the tube's cross-section is the unit circle centred at the
// origin, +y up. The cell texture holds the square [-1,1]² with GL's convention
// (v = 0 is y = -1), premultiplied alpha; only its unit circle is shown, black beyond.

/** Circumradius of the three-mirror triangle (centroid at the tube's centre, one vertex pointing down). */
export const TRIANGLE_R = 0.9;
/** Screen half-size (half of the smaller side) in tube radii, per mirror count. */
export const SCREEN_HALF = {
  // The whole wedge out to the tube's wall, as through an eyepiece: the corners beyond the wall are black.
  // With the corners kept inside the tube (0.7), stones resting on the wall were mostly off screen.
  2: 1,
  // Nearly four triangles across the screen, for a pattern that repeats all over it: 1.9 sides of the triangle.
  3: 1.9 * Math.sqrt(3) * TRIANGLE_R,
};
/**
 * The point of the cell plane in the middle of the screen, about which the picture turns. With three mirrors it is the triangle's
 * lower corner, where the seams meet: with the middle of the triangle there, one would look at the room itself and not at the pattern.
 */
const MIDDLE = { 2: [0, 0], 3: [0, -TRIANGLE_R] };

// Outward normals of the downward-pointing triangle's edges: top, lower right, lower left.
const TRI_N = [[0, 1], [Math.sqrt(3) / 2, -0.5], [-Math.sqrt(3) / 2, -0.5]];
const MAX_FOLDS = 64;
// How far askew mirrors take an image: the spread of its shift along each axis and of its turn (rad), up to twice each, and the radius of the blur.
const ASKEW = { shift: 0.03, turn: 0.035, blur: 0.016 };
/** How far beyond the part of the cell that three mirrors show askew ones reach. */
export const ASKEW_REACH = Math.SQRT2 * ASKEW.shift + ASKEW.turn * TRIANGLE_R + ASKEW.blur;

/**
 * Screen pixel (GL convention: origin bottom-left, pixel centres at +0.5) to cell coordinates
 * before folding, in a picture turned by `angle` (rad, counter-clockwise).
 */
export function screenToCell(px, py, width, height, mirrors, angle = 0) {
  const s = SCREEN_HALF[mirrors] / (Math.min(width, height) / 2), x = (px - width / 2) * s, y = (py - height / 2) * s;
  const c = Math.cos(angle), d = Math.sin(angle), [mx, my] = MIDDLE[mirrors];
  return { x: x * c + y * d + mx, y: y * c - x * d + my };
}

/** The screen point that screenToCell() takes to (x, y). */
export function cellToScreen(x, y, width, height, mirrors, angle = 0) {
  const s = SCREEN_HALF[mirrors] / (Math.min(width, height) / 2), c = Math.cos(angle), d = Math.sin(angle), [mx, my] = MIDDLE[mirrors];
  return { x: ((x - mx) * c - (y - my) * d) / s + width / 2, y: ((y - my) * c + (x - mx) * d) / s + height / 2 };
}

/**
 * Folds a point into the fundamental region and returns it with k, the number of mirror
 * reflections between the image and the region.
 * Two mirrors: a wedge of 180°/n opening downward from the centre; k = min(m, 2n − m) for wedge m.
 * Three mirrors: the triangle; k is the number of reflections made by repeatedly reflecting
 * across an edge the point lies outside of. In both cases k is the number of mirror lines between
 * the point and the region, i.e. the bounces of a straight light path to that image.
 */
export function foldPoint(x, y, { mirrors, n = 6 }) {
  if (mirrors === 2) {
    const a = Math.PI / n, TAU = 2 * Math.PI;
    let p = Math.atan2(x, -y) + a / 2;                       // angle from straight down, shifted so wedge 0 starts at 0
    p = ((p % TAU) + TAU) % TAU;
    const m = Math.min(2 * n - 1, Math.floor(p / a));
    let t = p - m * a;
    if (m % 2) t = a - t;
    const phi = t - a / 2, r = Math.hypot(x, y);
    return { x: r * Math.sin(phi), y: -r * Math.cos(phi), k: Math.min(m, 2 * n - m) };
  }
  const h = TRIANGLE_R / 2;                                  // inradius
  let k = 0;
  for (; k < MAX_FOLDS; k++) {
    let best = -1, over = 1e-12;
    for (let i = 0; i < 3; i++) { const d = x * TRI_N[i][0] + y * TRI_N[i][1] - h; if (d > over) { over = d; best = i; } }
    if (best < 0) break;
    x -= 2 * over * TRI_N[best][0]; y -= 2 * over * TRI_N[best][1];
  }
  return { x, y, k };
}

// Corners of the part of the cell the mirrors show, counter-clockwise: of the wedge (its far side touches the tube's wall) or of the triangle.
function corners({ mirrors, n = 6 }) {
  const w = Math.tan(Math.PI / n / 2), s = Math.sqrt(3) / 2 * TRIANGLE_R;
  return mirrors === 2 ? [[0, 0], [-w, -1], [w, -1]] : [[0, -TRIANGLE_R], [s, TRIANGLE_R / 2], [-s, TRIANGLE_R / 2]];
}

/** The smallest upright box around the part of the cell the mirrors show: `wide` to either side of x = 0, from `low` to `high`. */
export function shownBox(view) {
  const P = corners(view), ys = P.map(p => p[1]);
  return { wide: Math.max(...P.map(p => p[0])), low: Math.min(...ys), high: Math.max(...ys) };
}

/** The three sides of the part of the cell the mirrors show, each as [nx, ny, c]: a point is x nx + y ny - c outside of it. */
export function shownSides(view) {
  const P = corners(view);
  return P.map(([ax, ay], i) => {
    const [bx, by] = P[(i + 1) % 3], l = Math.hypot(by - ay, ax - bx), nx = (by - ay) / l, ny = (ax - bx) / l;
    return [nx, ny, ax * nx + ay * ny];
  });
}

/** Whether the square of half-size `half` around (x, y) reaches into the part of the cell the mirrors show: nothing else of the cell is ever on the screen. */
export function inView(x, y, half, view) {
  const P = corners(view);
  // Two convex shapes are apart exactly when a side of one of them separates them.
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  if (x + half < Math.min(...xs) || x - half > Math.max(...xs) || y + half < Math.min(...ys) || y - half > Math.max(...ys)) return false;
  return P.every(([ax, ay], i) => {
    const [bx, by] = P[(i + 1) % 3], nx = by - ay, ny = ax - bx;   // outward: the corners run counter-clockwise
    return (x - ax) * nx + (y - ay) * ny - half * (Math.abs(nx) + Math.abs(ny)) <= 0;
  });
}

/** Whether the disc of radius `r` around (x, y) lies wholly in the part of the cell the mirrors show, so that no mirror and no wall cuts it. */
export const fits = (x, y, r, view) => shownSides(view).every(([nx, ny, c], i) =>
  view.mirrors === 2 && i === 1 ? Math.hypot(x, y) + r <= 1 : x * nx + y * ny - c <= -r);   // the wedge's far side is the round wall

/**
 * Directions of the rays of a star that, drawn over every bright spot of the folded picture, keeps the mirrors' symmetry:
 * `count` rays from `angle` (radians, from +x) on, evenly apart. They run along the mirrors, also in a picture turned by the given `angle`.
 */
export function starRays({ mirrors, n = 6, angle = 0 }) {
  if (mirrors === 3) return { count: 6, angle };
  // The first mirror's line and its images. The second mirror's lie between them; a star of two or three rays takes those too.
  return { count: n < 4 ? 2 * n : n, angle: angle - Math.PI / 2 + Math.PI / n / 2 };
}

const VS = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uCell;
uniform vec2 uSize, uTurn, uMiddle;        // uTurn: cosine and sine of the picture's angle
uniform float uHalf, uTriR, uR, uAge;
uniform int uMirrors, uN;
uniform bool uLinear, uAskew;
out vec4 o;
const float PI = 3.141592653589793;
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
// What is seen at a point of the screen, from its middle, px being a pixel's side: linear light, and in alpha whether it is inside the tube's wall.
vec4 seen(vec2 p, float px) {
  p = vec2(p.x * uTurn.x + p.y * uTurn.y, p.y * uTurn.x - p.x * uTurn.y) + uMiddle;
  vec2 at = p, from = p - uMiddle;
  float k = 0.0, seam;                       // seam: distance to the nearest mirror line
  if (uMirrors == 2) {
    float n = float(uN), a = PI / n;
    float ph = mod(atan(p.x, -p.y) + a * 0.5, 2.0 * PI);
    float m = min(2.0 * n - 1.0, floor(ph / a));
    float t = ph - m * a;
    if (mod(m, 2.0) > 0.5) t = a - t;
    float phi = t - a * 0.5, r = length(p);
    p = vec2(r * sin(phi), -r * cos(phi));
    k = min(m, 2.0 * n - m);
    seam = r * sin(a * 0.5 - abs(phi));
  } else {
    vec2 N[3] = vec2[3](vec2(0.0, 1.0), vec2(0.8660254037844386, -0.5), vec2(-0.8660254037844386, -0.5));
    float h = uTriR * 0.5;
    for (int i = 0; i < ${MAX_FOLDS}; i++) {
      int best = -1; float over = 1e-7;
      for (int j = 0; j < 3; j++) { float d = dot(p, N[j]) - h; if (d > over) { over = d; best = j; } }
      if (best < 0) break;
      p -= 2.0 * over * N[best];
      k += 1.0;
    }
    seam = h - max(dot(p, N[0]), max(dot(p, N[1]), dot(p, N[2])));
  }
  // Beyond the tube's wall there is nothing to see (and the texture's clamped edge would smear into spokes).
  float inside = clamp((1.0 - length(p)) / px + 0.5, 0.0, 1.0);
  vec3 c = vec3(0.0);
  if (uAskew) {
    // Which of the triangles this is: the lines of each direction lie 3 inradii apart. It alone decides how far the image is off, so that images part at the seams only.
    vec3 tri = floor((vec3(at.y, 0.8660254 * at.x - 0.5 * at.y, -0.8660254 * at.x - 0.5 * at.y) - 0.5 * uTriR) / (1.5 * uTriR));
    vec4 own = fract(sin(vec4(dot(tri, vec3(12.99, 78.23, 37.72)), dot(tri, vec3(39.35, 11.14, 83.16)), dot(tri, vec3(73.16, 52.24, 9.15)), dot(tri, vec3(27.17, 61.41, 45.33)))) * 43758.5453);
    float keep = 1.0;
    if (k > 0.5) {
      vec3 off = (own.xyz - 0.5) * vec3(${ASKEW.shift}, ${ASKEW.shift}, ${ASKEW.turn}) * min(k, 2.0);
      p = vec2(p.x - off.z * p.y, p.y + off.z * p.x) + off.xy; keep = mix(0.7, 1.0, own.w);
    }
    // The images further out lie off the eye's focus and off the middle of the light.
    float away = length(from) / uHalf, soft = ${ASKEW.blur} * smoothstep(0.4, 1.4, away);
    for (int i = 0; i < 16; i++) {
      float a = 2.39996 * float(i); vec2 q = p + soft * sqrt((float(i) + 0.5) / 16.0) * vec2(cos(a), sin(a));
      c += texture(uCell, q * min(1.0, 1.0 / max(length(q), 1e-6)) * 0.5 + 0.5).rgb / 16.0;
    }
    c *= keep * (1.35 - 0.95 * smoothstep(0.2, 1.35, away));
  } else c = texture(uCell, p * min(1.0, 1.0 / max(length(p), 1e-6)) * 0.5 + 0.5).rgb;
  if (!uLinear) c = toLin(c);
  c *= pow(uR, k) * inside;
  if (uAge > 0.0) {
    // Tarnish takes light and colour at each reflection; the light it scatters is that of the picture, or a dark one would glow.
    c = mix(c, dot(c, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.62, 0.54, 0.43), 1.0 - pow(1.0 - 0.22 * uAge, k));
    float w = max(px, 0.002 + 0.004 * uAge);
    c *= 1.0 - 0.9 * sqrt(uAge) * smoothstep(w + px, w - px, seam);
  }
  return vec4(c, inside);
}
void main() {
  float px = uHalf / (min(uSize.x, uSize.y) * 0.5);
  vec2 p = (gl_FragCoord.xy - uSize * 0.5) * px;
  // At a single point a glint of a pixel's size would be brighter in one image and dimmer in the next, as it happens to lie.
  vec4 c = 0.25 * (seen(p + px * vec2(0.25, 0.25), px) + seen(p + px * vec2(-0.25, 0.25), px) + seen(p + px * vec2(0.25, -0.25), px) + seen(p - px * vec2(0.25, 0.25), px));
  o = uLinear ? c : vec4(toSRGB(c.rgb), 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('mirror shader: ' + gl.getShaderInfoLog(s));
  return s;
}

/**
 * Takes the caller's WebGL2 context, so the cell can be composed and folded without reading it back.
 * `draw` renders into the bound framebuffer over (0, 0, width, height), opaque (premultiplied colour
 * over black), and leaves its program, vertex array and the texture on unit 0 bound.
 * `angle` is how far the picture is turned about the middle of the screen (rad, counter-clockwise).
 * `age` 0..1 is how old the mirrors look: dark seams between them, and images duller the more often they are reflected.
 * With `askew` three mirrors are set a little out of true, as in a tube made by hand: every image is slightly off, has a brightness of its own, and is blurred and darker toward the rim. foldPoint() knows nothing of it.
 * The cell and the picture are sRGB, or with `linear` both in linear light; the picture's alpha is then the pixel's share inside the tube's wall.
 */
export function createMirror(gl) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('mirror program: ' + gl.getProgramInfoLog(prog));
  const vao = gl.createVertexArray();
  const u = name => gl.getUniformLocation(prog, name);
  const U = { cell: u('uCell'), size: u('uSize'), turn: u('uTurn'), middle: u('uMiddle'), half: u('uHalf'), triR: u('uTriR'), R: u('uR'), age: u('uAge'), mirrors: u('uMirrors'), n: u('uN'), linear: u('uLinear'), askew: u('uAskew') };
  return {
    draw(cellTex, { mirrors, n = 6, R = 1, age = 0, angle = 0, linear = false, askew = false, width, height }) {
      if (mirrors !== 2 && mirrors !== 3) throw new Error('mirrors must be 2 or 3');
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cellTex);
      gl.uniform1i(U.cell, 0);
      gl.uniform2f(U.size, width, height);
      gl.uniform2f(U.turn, Math.cos(angle), Math.sin(angle));
      gl.uniform2f(U.middle, MIDDLE[mirrors][0], MIDDLE[mirrors][1]);
      gl.uniform1f(U.half, SCREEN_HALF[mirrors]);
      gl.uniform1f(U.triR, TRIANGLE_R);
      gl.uniform1f(U.R, R);
      gl.uniform1f(U.age, age);
      gl.uniform1i(U.mirrors, mirrors);
      gl.uniform1i(U.n, n);
      gl.uniform1i(U.linear, linear);
      gl.uniform1i(U.askew, askew && mirrors === 3);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() { gl.deleteProgram(prog); gl.deleteVertexArray(vao); },
  };
}

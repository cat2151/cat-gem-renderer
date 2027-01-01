// Composes the object cell (the tube's cross-section) in the kaleidoscope's own WebGL2 context:
// a background image, then one sprite per stone drawn by the core renderer. The result stays a
// texture of this context, so the mirror folds it without a read-back.
// It is in linear light and keeps what is brighter than white, for the glow and the tone curve after the fold.
//
// The cell texture covers the square [-1,1]² of cell coordinates with GL's convention (v = 0 is
// y = -1), premultiplied alpha, transparent outside the tube's circle.
import { DEFAULT_PARAMS, UNCURVE } from '../gem/gem-renderer.js';
import { shownSides } from '../mirror/mirror.js';
import { pieceBend, pieceHalf, pieceSees } from './pieces.js';
import { BEND, SHADE, SOFT, SOFT_FS, stoneFS } from './stone-shader.js';
/** @import { SomeParams } from '../gem/gem-renderer.js' */

/**
 * Core params that let a stone's radiance through the core's 8-bit canvas: its `reinhard` curve is undone
 * in the shader below. No glow and no saturation, which could not be undone; the glow is the whole picture's.
 * @type {SomeParams}
 */
const RADIANCE = { tone: 'reinhard', sat: 1, bloomI: 0, starI: 0 };
/**
 * The same for what a glass stone lets through; the viewer's head does not darken it.
 * @type {SomeParams}
 */
const THROUGH = { ...RADIANCE, hs: 0 };

/** Half the side of the square a stone's sprite covers: the gem's radius is r. */
export const spriteHalf = ({ r, params }) => r * (1 + (params.pad ?? DEFAULT_PARAMS.pad));
/** Half the side of the square a stone or a piece changes in a cell of `size` pixels: with Solidity its shadow lies around it. */
export const reachHalf = (s, solidity, size) => s.kind ? pieceHalf(s.r, solidity, size) : spriteHalf(s) + (solidity > 0 ? SHADE * s.r : 0);
/** How far from a pixel of the stone what it shows there can lie. A piece can turn the view over, and show at one side what lies beyond the other. */
export const bendOf = (s, solidity) => s.kind ? pieceBend(s) : s.glass ? BEND * solidity * s.r : 0;
/** How far from the middle of the stone what it shows can lie. */
export const seesOf = (s, solidity) => s.kind ? pieceSees(s) : s.r * 1.1 + bendOf(s, solidity);

// Pixels × passes traced before the GPU is waited for. Passes queued up for seconds make Windows reset the graphics driver, and
// the picture is lost. A picture of the screen's size stays below it.
const BATCH = 2e7;

const BRIGHTEST = 24;

const VS = `#version 300 es
uniform vec3 uQuad;                        // centre x, y and half-size, in cell coordinates
out vec2 vUv, vCell;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vUv = q * 0.5 + 0.5;
  vCell = uQuad.xy + q * uQuad.z;
  gl_Position = vec4(vCell, 0.0, 1.0);
}`;

const DECODE = `${UNCURVE}
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 light(vec4 s, bool through) {
  vec3 c = s.a > 0.0 ? toLin(min(s.rgb / s.a, 1.0)) : vec3(0.0);
  // Near white one step of the 8 bits is a large jump of radiance, and at white it has no end: ${BRIGHTEST} is the most that is told apart.
  c = unreinhard(c, ${BRIGHTEST.toFixed(1)});
  // The core's mixing of the channels would wash out the colour of glass behind glass.
  return through ? unbleed(c) : c;
}
uniform vec2 uPrint;                       // what one pixel of the cell covers of the sprite: its side in uv, and in the sprite's pixels rounded up
// The sprite's light over that square, premultiplied. The pixels are averaged after they are decoded: a mean of the coded
// ones loses most of a small glint, and the picture would get darker with every coarser sprite.
vec4 lit(sampler2D tex, vec2 uv, bool through) {
  ivec2 last = textureSize(tex, 0) - 1;
  vec2 side = vec2(last + 1);
  int n = int(uPrint.y);
  vec4 sum = vec4(0.0);
  for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
    vec2 p = (uv + ((vec2(x, y) + 0.5) / uPrint.y - 0.5) * uPrint.x) * side - 0.5, at = floor(p), f = p - at;
    for (int k = 0; k < 4; k++) {
      ivec2 d = ivec2(k & 1, k >> 1), q = ivec2(at) + d;
      if (q != clamp(q, ivec2(0), last)) continue;
      vec4 s = texelFetch(tex, q, 0);
      vec2 w = mix(1.0 - f, f, vec2(d));
      sum += w.x * w.y * vec4(s.a * light(s, through), s.a);
    }
  }
  return sum / float(n * n);
}`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform int uKind;                         // 0: the back, linear already; 1: a sprite's light; 2: a factor, as much of it as uShare
uniform float uShare;
in vec2 vUv, vCell;
out vec4 o;
${DECODE}
void main() {
  if (dot(vCell, vCell) > 1.0) discard;     // nothing is seen beyond the tube's wall
  o = uKind == 1 ? lit(uTex, vUv, false) : texture(uTex, vUv);
  if (uKind == 2) o = vec4(mix(vec3(1.0), o.rgb, uShare), 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('cell shader: ' + gl.getShaderInfoLog(s));
  return s;
}

function program(gl, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('cell program: ' + gl.getProgramInfoLog(p));
  const at = {};
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
  return { p, at };
}

function texture(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
  return t;
}

// Images have the top row first, textures v = 0 at the bottom.
function load(gl, tex, { width, height, data }) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);   // the core shares the context and expects the default
}

/**
 * @param {WebGL2RenderingContext} gl  the kaleidoscope's context (the same one the mirror draws with)
 * @param {number} size  cell resolution in pixels
 */
export function createCell(gl, size) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float render targets are not available');
  const flat = program(gl, FS), blur = program(gl, SOFT_FS), stone = program(gl, stoneFS(DECODE));
  const vao = gl.createVertexArray();

  const target = side => {
    const tex = texture(gl), fb = gl.createFramebuffer();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, side, side, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb };
  };
  // A draw cannot read the texture it draws into, so glass reads what lies behind it from a copy, made once for each layer.
  // Beside being quicker than one for each stone, it keeps glass from showing its neighbours, which lie beside it and not behind.
  const cell = target(size), behind = target(size), soft = target(SOFT);
  const bgTex = texture(gl), unevenTex = texture(gl);
  let hasBg = false;

  const use = ({ p, at }, textures) => {
    gl.useProgram(p);
    Object.entries(textures).forEach(([id, tex], unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(at[id], unit); });
    gl.activeTexture(gl.TEXTURE0);
  };
  const square = ({ at }, x, y, half) => { gl.uniform3f(at.uQuad, x, y, half); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  // Not less than a pixel of the sprite, whose edges are hard and whose hues are dithered.
  const print = ({ at }, half, width) => gl.uniform2f(at.uPrint, Math.max(1 / (half * size), 1 / width), Math.max(2, Math.ceil(width / (half * size) - 0.05)));
  const quad = (tex, x, y, half, kind, share = 1, width = 1) => {
    use(flat, { uTex: tex });
    print(flat, half, width);
    gl.uniform1i(flat.at.uKind, kind); gl.uniform1f(flat.at.uShare, share);
    square(flat, x, y, half);
  };
  // The stone in the sprite, over what the cell holds.
  const lay = (s, { texture: spriteTex, size: width }, solidity) => {
    const half = spriteHalf(s), reach = reachHalf(s, solidity, size), { x, y, r } = s;
    if (solidity > 0) {
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, soft.fb); gl.viewport(0, 0, SOFT, SOFT);
      use(blur, { uTex: spriteTex });
      gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.uniform1f(blur.at.uSpan, reach / half);
      gl.uniform1f(blur.at.uLod, Math.max(0, Math.log2(width * 0.04 / 2)));   // a sample is as wide as their distance
      square(blur, 0, 0, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, cell.fb); gl.viewport(0, 0, size, size);
      gl.enable(gl.BLEND);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    use(stone, { uTex: spriteTex, uSoft: soft.tex, uBehind: behind.tex, uBack: bgTex });
    const { at } = stone;
    print(stone, half, width);
    gl.uniform2f(at.uSize, half, r); gl.uniform1i(at.uGlass, s.glass ? 1 : 0); gl.uniform1i(at.uOld, s.old ? 1 : 0);
    gl.uniform1f(at.uSolid, solidity); gl.uniform1f(at.uPixel, 2 / size); gl.uniform1f(at.uShare, s.share ?? 1);
    square(stone, x, y, reach);
  };

  return {
    texture: cell.tex,

    /** The tube's back: { width, height, data } of the square [-1,1]², RGBA float in linear light, top row first. Only the tube's circle is used. */
    setBackground(image) { load(gl, bgTex, image); hasBg = true; },

    /** The factor on the light of each place at `uneven` 1, in the form of setBackground(). */
    setUneven(image) { load(gl, unevenTex, image); },

    /**
     * Redraws the cell. Each stone is { x, y, r, layer, glass, old, params } in cell coordinates, from the back to the front; stones that overlap have different layers. A gem
     * hides what lies behind it, glass colours it and adds its own glints. `params` go to the core, but its tone curve and its glow are left out. A gem with a `share` below 1 lets as much of what lies behind it through.
     * `sprites` are a createSprites() of this context with the lights 'all' for gems, 'smooth' for cabochons but opals, whose colours need many lights, 'through' for what glass lets through
     * and 'glints' for what it adds. The plate is not among the glints: it comes through the glass already.
     * `passes` is the anti-aliasing per stone, `detail` how many pixels a stone's side has for each of the cell's.
     * With `gradual` a new detail spreads over several pictures.
     * `solidity` and `uneven` are the knobs' values.
     * Among the stones there may be pieces, as createPieces().draw() takes them but with a `layer`. For them
     * `pieces` must be a createPieces() of this context; `front` is the brightness of the lights they see on the viewer's side. With `mirrors` and `n`, the pieces that have a `within` are drawn only so far from what the mirrors show.
     * A generator that yields after each stone, so that a slow picture can be drawn in parts: the context may be used for
     * other things between them, and the texture holds the picture at the end.
     * Leaves this module's program, vertex array and framebuffer state changed (callers rebind what they use).
     */
    *composing(stones, sprites, /** @type {{ passes?: number, detail?: number, gradual?: boolean, solidity?: number, uneven?: number, pieces?: any, front?: number, mirrors?: number, n?: number }} */ { passes = 1, detail = 1, gradual = false, solidity = 0, uneven = 0, pieces, front = 0, mirrors, n } = {}) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, cell.fb);
      gl.viewport(0, 0, size, size);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (hasBg) quad(bgTex, 0, 0, 1, 0);
      const px = new Float32Array(4);
      let queued = 0;
      const wait = samples => { if ((queued += samples) > BATCH) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px); queued = 0; } };
      sprites.begin(gradual);
      const sprite = (s, light, params, put) => {
        gl.disable(gl.BLEND);
        const drawn = sprites.draw(light, { ...s.params, ...params }, spriteHalf(s), size * detail, passes);
        if (!drawn) return;
        gl.bindFramebuffer(gl.FRAMEBUFFER, cell.fb);
        gl.viewport(0, 0, size, size);
        gl.enable(gl.BLEND);
        put(drawn);
        wait(drawn.size ** 2 * passes);
      };
      // As many samples in a pixel as the stones have.
      const side = Math.max(1, Math.round(detail * Math.sqrt(passes)));
      const sides = mirrors && shownSides({ mirrors, n });
      let layer = null;
      for (const s of stones) {
        if (s.layer !== layer) { layer = s.layer; gl.bindFramebuffer(gl.FRAMEBUFFER, cell.fb); gl.bindTexture(gl.TEXTURE_2D, behind.tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, size, size); }
        if (s.kind) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, cell.fb); gl.viewport(0, 0, size, size);
          pieces.draw(s, { behind: behind.tex, back: bgTex, size, front, solidity, side, sides });
          wait((reachHalf(s, solidity, size) * size * side) ** 2);
          yield;
          continue;
        }
        sprite(s, s.glass ? 'through' : s.params.cut === 'cabochon' && !s.params.opal ? 'smooth' : 'all', s.glass ? THROUGH : RADIANCE, drawn => lay(s, drawn, solidity));
        if (s.glass) sprite(s, 'glints', RADIANCE, drawn => {
          gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
          quad(drawn.texture, s.x, s.y, spriteHalf(s), 1, 1, drawn.size);
        });
        yield;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, cell.fb); gl.viewport(0, 0, size, size); gl.enable(gl.BLEND);
      // All light comes from the lamps around the tube, so where these are dim everything is, whatever lies there.
      if (uneven > 0) { gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); quad(unevenTex, 0, 0, 1, 2, uneven); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    /** composing() all at once. */
    compose(stones, sprites, options) { for (const _ of this.composing(stones, sprites, options)); },

    dispose() {
      for (const { p } of [flat, blur, stone]) gl.deleteProgram(p);
      gl.deleteVertexArray(vao);
      for (const t of [cell, behind, soft]) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
      for (const t of [bgTex, unevenTex]) gl.deleteTexture(t);
    },
  };
}

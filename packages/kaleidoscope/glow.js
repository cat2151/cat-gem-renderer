// The last step of the picture: the glow of its bright spots, then the tone curve. Both work on the folded picture in linear
// light. Toned stone by stone, a spot would have lost how bright it was before the mirrors dim it and the glow spreads it.

/** How much of the glow Bloom 1 adds. */
const GAIN = 4;
/** Shares of the glow's layers, each twice as wide as the one before: a bright core with a faint wide halo. */
const LAYERS = [0.4, 0.3, 0.2, 0.1];
/** The rays of the star over a bright spot: brightness, and length (where they are down to 1/e, in pixels of the glow). */
const STAR = 0.25, STAR_LENGTH = 4;
// Pixels along the shorter side of the finest layer. Fixed, so that the glow is as wide at every size of the picture.
const GLOW = 400;
// Radiance from which a spot glows, and half the width of the soft start. The plate at Backlight 1 stays below.
const THRESHOLD = 2, KNEE = 0.4;
// Brighter spots count as this bright: a single glint would light up half the picture.
const CAP = 12;
const SATURATION = 1.1;
// GLSL takes no whole number for a float.
const f = v => v.toFixed(4);

/** What the screen shows of a linear colour, in 0..1 and still linear: the shader's tone() in JS, for the tests. */
export function tone(rgb) {
  const f = rgb.map(x => Math.min(1, Math.max(0, x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14))));
  const y = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  return f.map(v => Math.min(1, Math.max(0, y + (v - y) * SATURATION)));
}

const VS = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
`;

const FS = {
  // The mean of the picture around the glow's pixel, however many of the picture's pixels that covers: fewer would make small
  // spots blink. It fades out towards the neighbours' centres, or a spot would glow more in the middle of a pixel than between two.
  bright: `${HEAD}
uniform sampler2D uTex;
uniform vec2 uPixel;                       // a pixel of the target, in uv
uniform int uTaps;                         // to a pixel of the target along each axis
void main() {
  vec3 c = vec3(0.0);
  for (int y = 0; y < 2 * uTaps; y++) for (int x = 0; x < 2 * uTaps; x++) {
    vec2 d = (vec2(x, y) + 0.5) / float(uTaps) - 1.0, w = 1.0 - abs(d);
    c += w.x * w.y * min(texture(uTex, vUv + uPixel * d).rgb, vec3(${f(CAP)}));
  }
  c /= float(uTaps * uTaps);
  float m = max(c.r, max(c.g, c.b)), k = clamp(m - ${f(THRESHOLD - KNEE)}, 0.0, ${f(2 * KNEE)});
  o = vec4(c * max(k * k / ${f(4 * KNEE)}, m - ${f(THRESHOLD)}) / max(m, 1e-4), 1.0);
}`,
  blur: `${HEAD}
uniform sampler2D uTex;
uniform vec2 uStep;                        // to the next pixel of the target along one axis, in uv
void main() {
  vec3 c = vec3(0.0); float sum = 0.0;
  for (int i = -6; i <= 6; i++) { float w = exp(-float(i * i) / 8.0); c += w * texture(uTex, vUv + float(i) * uStep).rgb; sum += w; }
  o = vec4(c / sum, 1.0);
}`,
  // The star's rays of all the bright spots that reach this pixel. Fewer or more rays give the same light in all.
  star: `${HEAD}
uniform sampler2D uTex;
uniform vec2 uPixel;
uniform int uRays;
uniform float uAngle;
void main() {
  vec3 c = vec3(0.0);
  for (int r = 0; r < uRays; r++) {
    float a = uAngle + 6.283185307179586 * float(r) / float(uRays);
    vec2 d = uPixel * vec2(cos(a), sin(a));
    for (int i = 1; i <= ${3 * STAR_LENGTH}; i++) c += exp(-float(i) / ${f(STAR_LENGTH)}) * texture(uTex, vUv - float(i) * d).rgb;
  }
  o = vec4(c * 6.0 / float(uRays), 1.0);
}`,
  // The picture's alpha is 0 beyond the tube's wall, which stays black.
  show: `${HEAD}
uniform sampler2D uTex, uStar, ${LAYERS.map((_, i) => `uL${i}`).join(', ')};
uniform float uBloom;
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 tone(vec3 x) {
  vec3 f = clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return clamp(mix(vec3(dot(f, vec3(0.2126, 0.7152, 0.0722))), f, ${f(SATURATION)}), 0.0, 1.0);
}
void main() {
  vec4 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0);
  vec3 glow = ${LAYERS.map((w, i) => `${f(w)} * texture(uL${i}, vUv).rgb`).join(' + ')};
  glow = ${f(GAIN)} * glow + ${f(STAR)} * texture(uStar, vUv).rgb;
  o = vec4(toSRGB(tone(c.rgb + c.a * uBloom * glow)), 1.0);
}`,
};

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('glow shader: ' + gl.getShaderInfoLog(s));
  return s;
}

/**
 * Works in the caller's WebGL2 context: the picture is drawn into `framebuffer` (linear light, alpha 1 where there is
 * something to see), then draw() shows it on the canvas. resize() comes before both.
 */
export function createGlow(gl) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float render targets are not available');
  const vs = compile(gl, gl.VERTEX_SHADER, VS), vao = gl.createVertexArray();
  const programs = Object.fromEntries(Object.entries(FS).map(([name, src]) => {
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, src)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`glow program ${name}: ` + gl.getProgramInfoLog(p));
    return [name, p];
  }));
  const target = (w, h) => {
    const tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  };
  let picture, bright, star, layers = [], taps;
  const free = () => { for (const t of [picture, bright, star, ...layers.flat()]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } };

  const pass = (name, to, textures, /** @type {(at: (id: string) => WebGLUniformLocation) => void} */ set = () => {}) => {
    const p = programs[name];
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null);
    gl.viewport(0, 0, (to ?? picture).w, (to ?? picture).h);
    Object.entries(textures).forEach(([id, t], unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(gl.getUniformLocation(p, id), unit); });
    set(id => gl.getUniformLocation(p, id));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return {
    get framebuffer() { return picture.fb; },
    resize(width, height) {
      free();
      picture = target(width, height);
      const scale = Math.min(1, GLOW / Math.min(width, height)), size = i => [width, height].map(v => Math.max(1, Math.round(v * scale / 2 ** i)));
      taps = Math.ceil(1 / scale / 2);   // one bilinear sample averages two pixels
      bright = target(...size(0)); star = target(...size(0));
      layers = LAYERS.map((_, i) => [target(...size(i)), target(...size(i))]);
    },
    /** Shows the picture on the canvas, with `bloom` (0..1) of the glow; `rays` are starRays() of the mirrors. */
    draw({ bloom, rays }) {
      gl.disable(gl.BLEND);
      gl.bindVertexArray(vao);
      if (bloom > 0) {
        pass('bright', bright, { uTex: picture }, u => { gl.uniform2f(u('uPixel'), 1 / bright.w, 1 / bright.h); gl.uniform1i(u('uTaps'), taps); });
        pass('star', star, { uTex: bright }, u => { gl.uniform2f(u('uPixel'), 1 / bright.w, 1 / bright.h); gl.uniform1i(u('uRays'), rays.count); gl.uniform1f(u('uAngle'), rays.angle); });
        let from = bright;
        for (const [across, done] of layers) {
          pass('blur', across, { uTex: from }, u => gl.uniform2f(u('uStep'), 1 / across.w, 0));
          pass('blur', done, { uTex: across }, u => gl.uniform2f(u('uStep'), 0, 1 / done.h));
          from = done;
        }
      }
      pass('show', null, { uTex: picture, uStar: star, ...Object.fromEntries(layers.map(([, done], i) => [`uL${i}`, done])) }, u => gl.uniform1f(u('uBloom'), bloom));
      gl.activeTexture(gl.TEXTURE0);
    },
  };
}

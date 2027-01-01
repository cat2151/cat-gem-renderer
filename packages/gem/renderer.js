// The WebGL2 renderer: traces the gem, then bloom, star, tone mapping and downsampling.
/** @import { Params, SomeParams } from './params.js' */
import { normalizeParams } from './params.js';
import { flakesOf } from './flakes.js';
import { barHalf, buildGeometry, specks, D2R, GEO_KEYS, MAX_PLANES, SPECKS } from './geometry.js';
import { ENV_KEYS, blurEnvironment, generateEnvironment, hex2lin } from './environment.js';
import { metalOf, mirrorColours } from './metal.js';
import { WAYS, absorption, camera, colMajor, colMajorT, escape, frameMatrices, frameState, glowAlongWays, spectral } from './optics.js';
import { FS, VS, gemFS, metalFS, placeFS } from './shaders.js';
import { flutter } from './shimmer.js';
import { STAMP_SHARE, STAMP_SIZE, stampImage } from './stamp.js';
import { scarsOn, scarUniforms } from './wear.js';
import { PLACES, addRoom, ceilingOver, grainOf, lampsOf, nearness, onTable, sceneryOf, stage, underLight, unitOf } from './places.js';

const PI = Math.PI;

/** Passes render() averages when the caller does not say. */
const DEFAULT_PASSES = 16;
/** Passes drawToCanvas({ trail: true }) averages: as many as the `ring` shader has inputs. */
const TRAIL = 8;
/**
 * The targets of the glimpses that drawToCanvas keeps (renderPasses()): it keeps twice as many frames as one frame asks
 * for, as a preview skips frames, and with the longest afterglow a frame asks for 9.
 */
const GLIMPSES = Array.from({ length: 18 }, (_, i) => 'g' + i);
/** The optical depth, at `opal` 1, of a flake that mirrors most, at the wavelength it mirrors best. */
const OPAL_POWER = 5;
/** Radical inverse of k in base b: the first n values of it are spread evenly over [0,1) for any n. */
const radicalInverse = (k, b) => { let v = 0, f = 1 / b; for (; k > 0; k = Math.floor(k / b), f /= b) v += f * (k % b); return v; };
/**
 * What pass k of a frame samples: where in the pixel (-0.5 to 0.5), when in the shutter (-0.5 to 0.5), where on the
 * unit lens disk, how far into each wavelength band (0-1), and by how much the tilts that a matt metal is looked at
 * with are shifted (0-1 each). Every sequence stays evenly spread however many passes are taken, and pass 0 is the
 * pixel's centre at the frame's own time.
 */
function passSample(k) {
  const mid = v => (v + 0.5) % 1, r = Math.sqrt(radicalInverse(k, 5)), a = 2 * PI * radicalInverse(k, 7);
  return {
    pixel: [mid(k * 0.7548776662) - 0.5, mid(k * 0.5698402910) - 0.5], time: mid(radicalInverse(k, 3)) - 0.5,
    lens: [r * Math.cos(a), r * Math.sin(a)], wave: mid(radicalInverse(k, 2)), tilts: [radicalInverse(k, 11), radicalInverse(k, 13)]
  };
}

/** @typedef {{ width: number, height: number, data: Float32Array, ldr?: boolean }} EnvironmentImage */
/** @typedef {{ framebuffer: WebGLFramebuffer | null, size: number }} Target  what drawToCanvas() draws on (null = the canvas), `size` pixels a side */

/**
 * Create a renderer that owns one WebGL2 context.
 * @param {HTMLCanvasElement|OffscreenCanvas} [canvas]  Drawn to by drawToCanvas(); created if omitted.
 */
export function createRenderer(canvas) {
  if (!canvas) canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
  const gl = /** @type {WebGL2RenderingContext} */ (canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true }));
  if (!gl) throw Error('WebGL2 is not available');
  const core = createSharedCore(gl), r = core.createRenderer({ framebuffer: null, get size() { return canvas.width; } });
  const { setEnvironment, clearEnvironment, dispose } = r;
  // Nobody else uses this core, so an image that is replaced is not needed any more.
  let data = null;
  const replace = next => { if (data) core.forgetEnvironment(data); data = next; };
  return Object.assign(r, {
    canvas,
    setEnvironment(/** @type {EnvironmentImage} */ img) { replace(img.data); setEnvironment(img); },
    clearEnvironment() { replace(null); clearEnvironment(); },
    /** Whether drawing these params does not have to wait for shaders: see createSharedCore(). */
    ready: core.ready,
    dispose() { dispose(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  });
}

/**
 * The core in a WebGL2 context of the caller's, for any number of renderers that share its programs and the uploads of
 * their environments. Each keeps one shape ready and has targets of its own size.
 * Drawing leaves the context's program, vertex array, framebuffer, viewport, clear colour, active texture unit and
 * texture bindings changed. It needs blending off and the default UNPACK_FLIP_Y_WEBGL.
 * @param {WebGL2RenderingContext} gl
 */
export function createSharedCore(gl) {
  const floatOK = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const vao = gl.createVertexArray();

  // The GPU process works on programs by itself, several at a time, until someone asks how one went: begin() returns at once and ready() waits.
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const making = {}, PR = {}, vs = sh(gl.VERTEX_SHADER, VS);
  const begin = k => {
    if (making[k]) return making[k];
    const p = gl.createProgram(), fs = sh(gl.FRAGMENT_SHADER, FS[k] ?? (k.startsWith('place') ? placeFS : k.startsWith('metal') ? metalFS : gemFS)(k));
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    return making[k] = { p, fs };
  };
  const ready = k => {
    const { p, fs } = begin(k);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error([k + ': ' + gl.getProgramInfoLog(p), ...[vs, fs].map(s => gl.getShaderInfoLog(s))].join('\n'));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, '')] = { l: gl.getUniformLocation(p, a.name), t: a.type }; }
    return { p, u };
  };
  const program = k => PR[k] ??= ready(k);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const compiled = {}, made = k => compiled[k] ||= !!PR[k] || !parallel || gl.getProgramParameter(begin(k).p, parallel.COMPLETION_STATUS_KHR);
  // The gem's shader takes half a second and more to compile, so all but its plainest form wait for prepare() or the first gem that needs them.
  for (const k of ['gem', ...Object.keys(FS)]) begin(k);

  // What stands for the glow of a picture that has none.
  const dark = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, dark);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);

  let speckTex = null;
  function speckled() {
    if (speckTex) return speckTex;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, speckTex = gl.createTexture());
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, SPECKS, SPECKS, SPECKS, 0, gl.RGBA, gl.UNSIGNED_BYTE, specks());
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, side, gl.LINEAR);
    return speckTex;
  }

  let stampTex = null;
  function stamped() {
    if (stampTex) return stampTex;
    const { width, height, data } = stampImage();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, stampTex = gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    return stampTex;
  }

  /** The uploads that have the mipmaps an opal looks up. @type {WeakSet<WebGLTexture>} */
  const blurs = new WeakSet();
  function blurable(tex) {
    if (blurs.has(tex) || !floatOK) return;
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    blurs.add(tex);
  }
  /** @param {EnvironmentImage} img */
  function uploadEnv(tex, img) {
    blurs.delete(tex);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, img.width, img.height, 0, gl.RGBA, gl.FLOAT, img.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  /** @type {WeakMap<ImageBitmap, WebGLTexture>} */
  const tops = new WeakMap();
  function sharedTop(/** @type {ImageBitmap} */ img) {
    if (tops.has(img)) return tops.get(img);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); tops.set(img, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return tex;
  }
  /** @type {Map<Float32Array, WebGLTexture>} */
  const uploads = new Map();
  /** @param {EnvironmentImage} img */
  function sharedEnv(img) {
    let tex = uploads.get(img.data);
    if (!tex) uploads.set(img.data, tex = uploadEnv(gl.createTexture(), img));
    return tex;
  }

  const shared = { gl, floatOK, vao, program, dark, uploadEnv, sharedEnv, sharedTop, blurable, speckled, stamped };
  return {
    /**
     * A renderer whose drawToCanvas() draws on `target`, which is read at every drawing: its `size` may change.
     * The framebuffer holds straight what a canvas would: sRGB with premultiplied alpha, v = 0 at the bottom.
     * @param {Target} target
     */
    createRenderer: target => rendererOn(shared, target),
    /** Starts to compile what a gem of these params is drawn with, and does not wait for it. */
    prepare(/** @type {SomeParams} */ params) { const p = normalizeParams(params); begin(kindOf(p)); if (PLACES[p.bg]) begin(placeKindOf(p)); },
    /** Whether a gem of these params can be drawn without a wait for its shaders. Starts to compile them if nothing has. Always true where the browser does not tell. */
    ready(/** @type {SomeParams} */ params) { const p = normalizeParams(params); return [kindOf(p), ...(PLACES[p.bg] ? [placeKindOf(p)] : []), ...Object.keys(FS)].filter(k => !made(k)).length === 0; },
    /**
     * Drops the upload of the `data` of an image given to setEnvironment(). Uploads are kept until then, one for all
     * renderers. One that still has the image uploads it anew when it draws.
     * @param {Float32Array} data
     */
    forgetEnvironment(data) { gl.deleteTexture(uploads.get(data) ?? null); uploads.delete(data); },
  };
}

/**
 * A face with `ripple` 1, as tangents: SWELL = how far it leans away from the middle of the solid where the solid ends,
 * across a bar and along it; SKIN_SLOPE = how steep the grains of its skin get (half of it in the mean, seldom more
 * than it) where the face has neither more nor less of them than in its other parts; LUMP_SLOPES = the same of its dimples,
 * its lumps and its waves. Twice these lumps make a bar look wrapped in foil.
 * STAMP_SLOPE = how steep the edges of marks with `stamp` 1 are.
 */
const SWELL = [Math.tan(12 * D2R), Math.tan(3 * D2R)], SKIN_SLOPE = 0.05, LUMP_SLOPES = [0.021, 0.018, 0.01], STAMP_SLOPE = 1.6;
/**
 * How much the normal of an uneven face leans for each unit of distance from the middle of the solid, along x, y and z.
 * A bar swells less along its length: with the same lean there, what a long face mirrors breaks into patches.
 * @param {Params} p
 * @param {number} radius  the bounding radius of the solid
 */
function swellOf(p, radius) {
  const [long, high, wide] = p.cut === 'bar' ? barHalf(p) : [radius, radius, radius];
  return [SWELL[p.cut === 'bar' ? 1 : 0] / long, SWELL[0] / high, SWELL[0] / wide].map(v => v * p.ripple);
}
/**
 * Where the marks lie on the top of a bar, whose flat part `top` gives (rounding() in geometry.js): their middle
 * (x, z) and half their length and width. They keep the proportions of their picture.
 * @param {number[]} top
 */
function stampAt([x, z, long, wide]) {
  const half = Math.min(STAMP_SHARE * wide, 0.9 * long * STAMP_SIZE[1] / STAMP_SIZE[0]);
  return [x, z, half * STAMP_SIZE[0] / STAMP_SIZE[1], half];
}

/** Which of the shaders of a gem, or of a solid of metal, draws it. @param {Params} p */
const kindOf = p => metalOf(p) ? 'metal' + (p.cut === 'cabochon' ? ' ROUND' : '') + (p.cut === 'bar' && p.bEdge > 0 ? ' EDGES' : '') + (p.ripple > 0 ? ' RIPPLE' : '') + (p.wear > 0 ? ' WEAR' : '') + (p.cut === 'bar' && p.stamp > 0 ? ' STAMP' : '')
  : 'gem' + (p.cut === 'cabochon' ? ' ROUND' : '') + (p.milk > 0 ? ' MILK' : '') + (p.mottle > 0 && p.dens > 0 ? ' MOTTLE' : '') + (p.patch > 0 && p.dens > 0 ? ' PATCHES' : '') + (Math.round(p.bubbles) > 0 ? ' BUBBLES' : '') + (p.opal > 0 ? ' OPAL' : '') + (p.under > 0 ? ' UNDER' : '');
/** Which shader draws the place around it. @param {Params} p */
const placeKindOf = p => 'place' + (p.cut === 'cabochon' ? ' ROUND' : '');

function rendererOn({ gl, floatOK, vao, program, dark, uploadEnv, sharedEnv, sharedTop, blurable, speckled, stamped }, /** @type {Target} */ target) {
  const HF = floatOK ? { i: gl.RGBA16F, t: gl.HALF_FLOAT } : { i: gl.RGBA8, t: gl.UNSIGNED_BYTE };
  const B8 = { i: gl.RGBA8, t: gl.UNSIGNED_BYTE };

  const TG = {};
  function tgt(name, w, h, f) {
    let t = TG[name];
    if (t && t.w === w && t.h === h && t.f === f) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, f.i, w, h, 0, gl.RGBA, f.t, null);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return TG[name] = { tex, fb, w, h, f };
  }
  /** Draws on `to`, one of the targets above, or on the caller's target (null). */
  function draw(name, to, U) {
    const pr = program(name), side = target.size; gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : target.framebuffer);
    gl.viewport(0, 0, to ? to.w : side, to ? to.h : side);
    let unit = 0; U.uEnc = !floatOK;
    for (const [k, v] of Object.entries(U)) {
      const u = pr.u[k]; if (!u) continue;
      switch (u.t) {
        case gl.FLOAT: typeof v === 'number' ? gl.uniform1f(u.l, v) : gl.uniform1fv(u.l, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.l, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.l, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.l, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(u.l, +v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.l, false, v); break;
        case gl.SAMPLER_2D: case gl.SAMPLER_3D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(u.t === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D, v); gl.uniform1i(u.l, unit++); break;
      }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // cached scene state, rebuilt only when the relevant params change
  // envTex = the environment to draw with: an upload shared by its data, or ownEnv, which holds the image envKey tells of
  // envImage = the image of envTex, ownImage = that of ownEnv
  // scars = where the longer scratches of geo lie (wear.js), once a worn metal has asked for them
  let geo = null, geoKey = '', scars = null, envKey = '', custom = null, customId = 0, envTex = null, ownEnv = null, envImage = null, ownImage = null;
  /** @param {Params} p */
  function prepare(p) {
    const gk = JSON.stringify(GEO_KEYS.map(k => p[k]));
    if (gk !== geoKey) { geo = buildGeometry(p); geoKey = gk; scars = null; }
    if (onTable(p.bg)) { envImage = sceneryOf(p.bg).env; envTex = sharedEnv(envImage); return; }
    const useCustom = p.env === 'custom' && custom;
    if (useCustom && !custom.ldr) { envTex = sharedEnv(custom); envImage = custom; return; }
    const inRoom = p.bg === 'room' && p.walls > 0, ek = JSON.stringify([...ENV_KEYS.map(k => p[k]), ...(inRoom ? [p.walls, p.envYaw, p.envPitch] : [])]) + (useCustom ? '#' + customId : '');
    if (ek !== envKey) {
      let img;
      if (useCustom) {
        // stretch the top of an 8-bit image into HDR highlights
        const o = new Float32Array(custom.data);
        for (let i = 0; i < o.length; i += 4) { const m = Math.max(o[i], o[i + 1], o[i + 2]); if (m > 0.8) { const k = 1 + (p.ldrBoost - 1) * ((m - 0.8) / 0.2) ** 2; o[i] *= k; o[i + 1] *= k; o[i + 2] *= k; } }
        img = { width: custom.width, height: custom.height, data: o };
      } else img = generateEnvironment(p.env === 'custom' ? { ...p, env: 'studio' } : p);
      if (inRoom) addRoom(img, p);
      uploadEnv(ownEnv ??= gl.createTexture(), img); envKey = ek; ownImage = img;
    }
    envTex = ownEnv; envImage = ownImage;
  }

  // The HDR target holding the last running mean, the drawing it belongs to, and how many passes it averages,
  // so drawToCanvas can add a pass to it (see `pass` there).
  let accTgt = null, accPlace = null, accKey = '', accN = 0;
  // The glimpses that drawToCanvas keeps (renderPasses()): the name of the target of each by its key, the one used last
  // at the end.
  /** @type {Map<string, string>} */
  const glimpsed = new Map();

  // Waits until the GPU has drawn the bound target. Passes queued up for seconds make Windows reset the graphics driver
  // when another program uses the GPU too, and every context is lost.
  const px1 = floatOK ? new Float32Array(4) : new Uint8Array(4);
  const settle = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, floatOK ? gl.FLOAT : gl.UNSIGNED_BYTE, px1);

  // runs every pass; leaves the final image in `out` (one of the targets above) or the caller's target (null)
  // t = loop time of the frame, dt = loop time one frame lasts (the motion blur shutter is a share of it)
  // k = passes already averaged in accTgt (0 = start over), add = passes this call adds to them
  // trail = show the mean of the last TRAIL passes instead of all
  // sub = side of the pixel block (of the size·ss target) whose fragments take different wavelength offsets
  // even = take out the dither of such a block, until the passes have done so
  /** @param {Params} p */
  function renderPasses(p, size, ss, out, t, dt, k, add, sub = ss, trail = false, even = false) {
    prepare(p);
    gl.bindVertexArray(vao);
    const IN = size * ss, frames = Math.round(1 / dt), fp = p.env === 'custom' && !custom ? { ...p, env: 'studio' } : p;
    const sp = spectral(p), ab = absorption(p), cam = camera(p, geo.radius);
    const kind = kindOf(p), place = PLACES[p.bg];
    const cloud = p.milk > 0 && { uMilk: p.milk, uWall: 2 / 3 * (2 / escape(p.ior) - 1), uWay: WAYS.flat() }, soft = cloud && blurEnvironment(envImage);
    const air = geo.bubbles.length > 0 && {
      uBubN: geo.bubbles.length, uBubC: geo.bubbles.flatMap(b => [...b.center, 1 / b.radius]), uBubA: geo.bubbles.flatMap(b => [...b.axis, 1 / b.flat - 1])
    };
    const metal = metalOf(p) && {
      uMirror: mirrorColours(p.metal), uRough: p.rough, uTexels: envImage.width * envImage.height / (4 * PI),
      ...(geo.round && { uRound: geo.round.radius, uEdgeA: geo.round.edges.flatMap(e => e[0]), uEdgeB: geo.round.edges.flatMap(e => e[1]) }),
      ...(kind.includes('RIPPLE') && { uSpecks: speckled(), uSwell: swellOf(p, geo.radius), uSkin: SKIN_SLOPE * p.ripple, uLumps: LUMP_SLOPES.map(v => v * p.ripple) }),
      ...(kind.includes('WEAR') && { uSpecks: speckled(), uWear: p.wear, ...scarUniforms(scars ??= scarsOn(geo), p.wear) }),
      ...(kind.includes('STAMP') && { uStamp: stamped(), uStampAt: stampAt(geo.round.top), uStampD: STAMP_SLOPE * p.stamp })
    };
    if (p.opal > 0 || metal) blurable(envTex);
    const f = flakesOf(p), level = tells => tells ? Math.max(0, Math.log2(envImage.width / tells)) : 0;
    const play = p.opal > 0 && { uOpal: p.opal * OPAL_POWER, uSize: f.size, uShare: f.share, uCrowd: f.crowd, uHues: [f.from, f.to], uGain: f.gain, uVeil: f.veil, uSoft: level(f.tells), uGloss: level(f.gloss) };
    const traceGem = (to, s, when = t) => {
      const at = when + s.time * p.mblur * dt, set = place ? stage(fp, geo, at) : { ...frameMatrices(fp, at), V: null, raised: 0 }, { M, E } = set;
      const under = p.under > 0 && underLight(p, set);
      draw(kind, to, {
        ...(cloud && { ...cloud, uGlow: glowAlongWays(soft, { M, E }, p, under || undefined) }), ...(under && { uUnder: under }), uUp: set.raised,
        ...air, ...play, ...(metal && { ...metal, uTilts: s.tilts }),
        uPX: geo.quads[0], uPY: geo.quads[1], uPZ: geo.quads[2], uPD: geo.quads[3], uNQ: Math.ceil(geo.count / 4),
        ...(geo.dome && { uDomeC: geo.dome.center, uDomeI: geo.dome.axes.map(a => 1 / a) }), uR: geo.radius, uM: colMajor(M), uJit: s.pixel.map(v => v / to.w),
        uView: cam.view, uPersp: cam.persp ? 1 : 0, uCamD: cam.camD, uDof: cam.dof ? 1 : 0, uLens: s.lens.map(v => v * cam.lensRadius), uFocD: cam.focD,
        uEnv: envTex, uEnvM: colMajorT(E), uEnvI: p.envI, uHS: p.hs, uAbs: ab.along, uPol: ab.pleochroic ? 1 : 0, uAbs2: ab.across, uFl: p.fluor, uSk: p.silk, ...(kind.includes('MOTTLE') && { uMottle: p.mottle }), ...(kind.includes('PATCHES') && { uPatch: p.patch }), ...(/MOTTLE|PATCHES|OPAL/.test(kind) && { uSpecks: speckled() }),
        uBn: p.bounces, uNS: sp.n, uCA: sp.A, uCB: sp.B, uSub: sub, uU: s.wave / (ss * ss), uBgEnv: p.bg === 'env' ? 1 : 0
      });
    };
    /** The mean of what the first k passes and `add` more show of the place around the gem. */
    const drawPlace = () => {
      const photo = place.photo && sceneryOf(p.bg), name = placeKindOf(p);
      let mean = k ? accPlace : tgt('pa', IN, IN, HF);
      if (photo) blurable(sharedEnv(photo.photo));
      for (let i = k; i < k + add; i++) {
        const s = passSample(i), at = t + s.time * p.mblur * dt, { M, V, floor, raised } = stage(fp, geo, at), turn = frameState(fp, at).yaw * D2R, to = i ? tgt('ps', IN, IN, HF) : mean;
        draw(name, to, {
          uPX: geo.quads[0], uPY: geo.quads[1], uPZ: geo.quads[2], uPD: geo.quads[3], uNQ: Math.ceil(geo.count / 4),
          ...(geo.dome && { uDomeC: geo.dome.center, uDomeI: geo.dome.axes.map(a => 1 / a) }), uR: geo.radius, uM: colMajor(M), uV: colMajor(V), uJit: s.pixel.map(v => v / IN),
          uKind: place.kind, uPersp: cam.persp ? 1 : 0, uView: cam.view, uCamD: cam.camD, uUp: raised, uK: unitOf(p, geo), uFloor: floor, uCeil: ceilingOver(p.bg, floor), uLamp: lampsOf(p, i, floor),
          uTurns: place.turns ? 1 : 0, uTurn: [Math.cos(turn), Math.sin(turn)],
          // a sampler left alone reads what was bound last, and where that is the target the draw fails
          ...(photo ? { uPhoto: sharedEnv(photo.photo), uTop: sharedTop(photo.top), uSun: photo.table, uNear: nearness(p), uGrain: grainOf(p), uFar: place.far, uDusk: place.dusk ? 1 : 0 } : { uPhoto: dark, uTop: dark })
        });
        if (i) { const next = tgt(mean === TG.pa ? 'pb' : 'pa', IN, IN, HF); draw('avg', next, { uA: mean.tex, uB: to.tex, uW: 1 / (i + 1) }); mean = next; }
        if (out) settle();
      }
      return accPlace = mean;
    };
    // One running mean over all passes, taken before bloom and star, so those see the finished picture once.
    let hdr = k ? accTgt : tgt('hdr', IN, IN, HF);
    // With trail the last TRAIL passes are kept one by one. They always hold the same TRAIL samples, whichever came last,
    // so what stands still does not shimmer.
    if (trail) {
      const slot = i => tgt('ring' + i, IN, IN, HF);
      for (let i = k; i < k + add; i++) traceGem(slot(i % TRAIL), passSample(i % TRAIL));
      const n = Math.min(k + add, TRAIL), U = { uN: n };
      for (let i = 0; i < TRAIL; i++) U['uR' + i] = slot(i < n ? i : 0).tex;
      hdr = tgt('hdr', IN, IN, HF);
      draw('ring', hdr, U);
    } else for (let i = k; i < k + add; i++) {
      if (!i) { traceGem(hdr, passSample(0)); if (out) settle(); }
      else {
        const s = tgt('hs', IN, IN, HF), next = tgt(hdr === TG.hdr ? 'ha' : 'hdr', IN, IN, HF);
        traceGem(s, passSample(i));
        draw('avg', next, { uA: hdr.tex, uB: s.tex, uW: 1 / (i + 1) });
        if (out) settle();
        hdr = next;
      }
    }
    accTgt = hdr;
    // What the frames before leave is worked out from `few` passes of a frame traced at half the size, the size of what
    // is bright (bright()): for this frame and for those alike, so where nothing has changed nothing is left. Two at
    // the least: in a single pass a sparkle takes a pixel whole or not at all, and the one pass of a preview would leave
    // 1.7 times the light that the sixteen of render() leave.
    const past = frames > 1 && p.anim !== 'none' && p.amount !== 0 ? Math.ceil(p.linger) : 0, fresh = past > 0 && (trail || !k);
    const few = Math.max(2, Math.ceil(add / 4)), H2 = Math.max(4, IN >> 1);
    // drawToCanvas keeps each of them (`glimpsed`): a motion that is played asks for nearly the same frames again with
    // the next one it shows. render() works them out anew, so that its picture depends on nothing drawn before.
    const kept = fresh && !out ? JSON.stringify([p, H2, ss, sub, dt, few, customId]) : null;
    /** What is bright in the frame at loop time `when`: a target that holds it until the next glimpse. */
    const glimpse = when => {
      // the time to a 64th of a frame: the same frame comes with a time that differs in its last digits
      const key = kept && kept + Math.round(when * frames * 64), known = key && glimpsed.get(key);
      if (known) { glimpsed.delete(key); glimpsed.set(key, known); return TG[known]; }
      if (key && glimpsed.size >= Math.min(GLIMPSES.length, 2 * (past + 1))) glimpsed.delete(glimpsed.keys().next().value);
      const taken = new Set(glimpsed.values()), name = key ? GLIMPSES.find(g => !taken.has(g)) : 'l1';
      let mean = tgt('la', H2, H2, HF);
      for (let q = 0; q < few; q++) {
        const to = q ? tgt('ls', H2, H2, HF) : mean;
        traceGem(to, passSample(q), when);
        if (q) { const next = tgt(mean === TG.la ? 'lb' : 'la', H2, H2, HF); draw('avg', next, { uA: mean.tex, uB: to.tex, uW: 1 / (q + 1) }); mean = next; }
        if (out) settle();
      }
      const found = bright(p, mean, H2, name, 0);
      if (key) glimpsed.set(key, name);
      return found;
    };
    /** What was bright in the `past` frames before and has not gone out yet, beyond what is bright in this one. */
    const leftOver = () => {
      let held = null;
      for (let j = 1; j <= past; j++) {
        const when = t - j * dt, was = glimpse(when - Math.floor(when)), next = tgt(held === TG.l2 ? 'l3' : 'l2', H2, H2, HF);
        draw('held', next, { uA: held ? held.tex : dark, uB: was.tex, uW: 1 - j / (p.linger + 1) });
        held = next;
      }
      const left = tgt('left', H2, H2, HF);
      draw('beyond', left, { uA: held.tex, uB: glimpse(t).tex });
      return left;
    };
    // While passes are added to a frame, what the frames before left stays as it was worked out with the frame's first passes.
    const left = fresh ? leftOver() : past ? TG.left : null;
    const glow = p.bloomI || p.starI ? glowOf(p, hdr, IN, left, t, frames) : { bloom: dark, star: dark };
    const around = place ? drawPlace().tex : dark, comp = tgt('comp', IN, IN, HF);
    draw('comp', comp, {
      uHdr: hdr.tex, uBloom: glow.bloom, uStar: glow.star, uLinger: left ? left.tex : dark, uExp: p.exp, uBI: p.bloomI, uSI: p.starI, uSat: p.sat,
      uTone: { aces: 0, reinhard: 1, clamp: 2 }[p.tone] ?? 0, uBg: place ? 3 : { transparent: 0, color: 1, env: 2 }[p.bg] ?? 0, uBgC: hex2lin(p.bgCol), uPlace: around,
      // the first four passes give every pixel the four offsets of a block
      uEven: even && sp.n > 1 && k + add < 4 ? 1 : 0
    });
    draw('fin', out, { uComp: comp.tex, uSS: ss, uPre: out ? 0 : 1 });
  }

  /**
   * What is bright in `src`, in the target `name` of `side` pixels a side. A pixel is worked out from four points of
   * `src` that lie `apart` of its pixels from each other: 1 for the four pixels that one of half the size covers, 0
   * for the one pixel of the same size.
   * @param {Params} p
   */
  function bright(p, src, side, name, apart) {
    const br = tgt(name, side, side, HF);
    draw('bright', br, { uSrc: src.tex, uTx: [apart / src.w, apart / src.h], uThr: p.thr, uKnee: p.knee });
    return br;
  }

  /**
   * The textures of the bloom and the star around what is bright in `hdr`, IN pixels a side, and around what the
   * frames before `left` (or null), at loop time t of a loop of `frames` frames.
   * @param {Params} p
   */
  function glowOf(p, hdr, IN, left, t, frames) {
    const H2 = Math.max(4, IN >> 1), now = bright(p, hdr, H2, 'br', 1), br = left ? tgt('bl', H2, H2, HF) : now;
    if (left) draw('add', br, { uA: now.tex, uB: left.tex, uG: 1 });
    // bloom: dual-filter down/up chain
    const L = Math.max(1, Math.min(5, Math.floor(Math.log2(H2 / 8)))), dn = [br];
    for (let i = 1; i <= L; i++) { const s = dn[i - 1], w = Math.max(1, s.w >> 1), d = tgt('d' + i, w, w, HF); draw('down', d, { uSrc: s.tex, uH: [p.bloomR / s.w, p.bloomR / s.h] }); dn.push(d); }
    let cur = dn[L];
    for (let i = L - 1; i >= 0; i--) { const u = tgt('u' + i, dn[i].w, dn[i].h, HF); draw('up', u, { uSrc: cur.tex, uAdd: dn[i].tex, uH: [p.bloomR * 0.5 / cur.w, p.bloomR * 0.5 / cur.h], uKeep: 1 - p.bloomF }); cur = u; }
    // star: three streak passes per ray direction, summed; and finer ones before them in a large picture, where the first
    // of the three takes its samples more than a pixel apart and would make a dotted line of a small light
    let acc = tgt('sa', H2, H2, HF), acc2 = tgt('sb', H2, H2, HF);
    gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (p.starI > 0) {
      const sc = H2 / 256, first = -Math.max(0, Math.ceil(Math.log2(sc) / 2));
      for (let k = 0; k < p.starN; k++) {
        const { gain, turn } = flutter(p.shimmer, k, t, frames), a = (p.starA + k * 360 / p.starN + turn) * D2R; let src = br;
        for (let q = first; q < 3; q++) {
          const d = tgt('s' + (q & 1), H2, H2, HF);
          draw('streak', d, { uSrc: src.tex, uTx: [1 / H2, 1 / H2], uDir: [Math.cos(a), Math.sin(a)], uStep: Math.pow(4, q) * sc, uAtt: Math.pow(p.starL, 1 / Math.max(sc, 0.25)), uRain: p.rain, uLast: q === 2 ? 1 : 0 });
          src = d;
        }
        draw('add', acc2, { uA: acc.tex, uB: src.tex, uG: gain }); [acc, acc2] = [acc2, acc];
      }
    }
    return { bloom: cur.tex, star: acc.tex };
  }

  const framesOf = (p, o) => Math.max(1, (o.frames ?? p.frames) | 0);
  const timeOf = (p, o) => o.time ?? ((o.frame ?? 0) / framesOf(p, o));

  return {
    info: { floatTargets: floatOK, maxPlanes: MAX_PLANES },

    /**
     * Render one frame and read it back.
     * @param {SomeParams} params
     * Each pass traces the gem once at another place in the pixel, wavelength, shutter time and lens point; the mean of
     * all of them is the anti-aliased picture.
     * @param {{size?:number, supersample?:number, passes?:number, frame?:number, frames?:number, time?:number}} [opts]  time (0-1) overrides frame/frames
     * @returns {{width:number, height:number, data:Uint8ClampedArray}} straight-alpha sRGB RGBA, top row first
     */
    render(params, opts = {}) {
      const p = normalizeParams(params), S = Math.max(1, opts.size | 0 || 256), ss = Math.max(1, Math.min(4, opts.supersample | 0 || 2));
      const out = tgt('out', S, S, B8);
      accKey = '';
      renderPasses(p, S, ss, out, timeOf(p, opts), 1 / framesOf(p, opts), 0, Math.max(1, opts.passes | 0 || DEFAULT_PASSES));
      const px = new Uint8Array(S * S * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // A lost context reads back as an empty picture without any error, and isContextLost() tells only seconds later.
      const alive = new Uint8Array(4);
      gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, alive);
      if (alive[0] !== 255) throw Error('the graphics context was lost while drawing');
      const data = new Uint8ClampedArray(S * S * 4);
      for (let y = 0; y < S; y++) data.set(px.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
      return { width: S, height: S, data };
    },

    /**
     * Render one frame straight onto the renderer's own canvas, or its target in a shared core (for previews), at that one's size.
     * `add` passes (default 1) are traced; with `pass` k > 0 they are averaged with the k passes drawn so far, so a
     * still view gets smoother edges, fire and blur the more passes are added.
     * It starts over instead when the last drawToCanvas call drew a different frame (params, time, size, supersample,
     * environment) or not k passes, when render() ran in between, and when float targets are missing
     * (`info.floatTargets`).
     * `trail` is for playing a motion in which the gem stands still and the light creeps: the passes of the frames
     * before count too, whatever their time, and the picture is the mean of the last 8. `pass` is then ignored.
     * Without supersampling each 2 × 2 pixel block shows four wavelength offsets, so even one pass shows the colours
     * between the spec bands as a fine dither instead of separate stripes; render() keeps one offset per pixel at
     * supersample 1, as an exported frame should not carry that dither.
     * `even` takes the dither out of a picture of fewer than four passes, which makes it a little softer. It is for a
     * canvas shown pixel for pixel; whoever scales the picture down averages the dither anyway.
     * @param {SomeParams} params
     * @param {{supersample?:number, frame?:number, frames?:number, time?:number, pass?:number, add?:number, trail?:boolean, even?:boolean}} [opts]
     * @returns {number} how many passes the canvas now shows the average of
     */
    drawToCanvas(params, opts = {}) {
      const p = normalizeParams(params), S = target.size, ss = Math.max(1, opts.supersample | 0 || 1);
      const t = timeOf(p, opts), dt = 1 / framesOf(p, opts);
      const trail = !!opts.trail;
      const key = JSON.stringify([p, S, ss, trail ? 'trail' : t, dt, customId]);
      const k = floatOK && key === accKey && (trail || (opts.pass | 0) === accN) ? accN : 0;
      const add = Math.max(1, opts.add | 0);
      renderPasses(p, S, ss, null, t, dt, k, add, ss === 1 ? 2 : ss, trail, ss === 1 && !!opts.even);
      accKey = key; accN = k + add;
      return accN;
    },

    /** Use an image as the 'custom' environment: its data is linear RGBA. @param {EnvironmentImage} img */
    setEnvironment(img) { custom = img; customId++; },
    clearEnvironment() { custom = null; customId++; },
    get hasEnvironment() { return !!custom; },

    /** Frees what is this renderer's alone; in a shared core the context, the programs and the uploads of images stay. */
    dispose() {
      for (const t of Object.values(TG)) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
      gl.deleteTexture(ownEnv);
    }
  };
}

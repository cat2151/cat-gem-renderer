// The pieces of a traditional kaleidoscope that are not shards of glass: what each one is, by its seed and hue, and how it is drawn into the cell.
// They do not go through the core, which draws only clear convex stones, each on its own (piece-shader.js has the looks).
import { frameMatrices } from '../gem/gem-renderer.js';
import { rng } from '../chamber/chamber.js';
import { LENS, PART, POINTS, SHADOW, SHAPES, VS } from './piece-shader.js';

/** The kinds of piece that take the place of stones: folded cellophane, flakes of coated glass, thin rods and soft cord. */
export const KINDS = Object.freeze(['cellophane', 'coated', 'rods', 'cord']);
/** The small see-through bits that lie between the stones, nearly all beads with a hole. Not one of the KINDS: they are added to the stones and take the place of none. */
export const TINY = 'tiny';
/** The hues of those five, by their number: red, orange, yellow, green, cyan, blue, violet and pink. */
export const HUES = Object.freeze([[0.93, 0.1, 0.13], [0.98, 0.55, 0.06], [1, 0.82, 0.08], [0.06, 0.62, 0.25], [0.08, 0.66, 0.8], [0.1, 0.24, 0.92], [0.52, 0.16, 0.86], [0.95, 0.25, 0.52]]);
/** Between these thicknesses (micrometres) the coating of a flake has each of the hues when it leans a little; as it tilts it goes on to others. */
const COATS = Object.freeze([[0.386, 0.394], [0.376, 0.386], [0.348, 0.376], [0.318, 0.348], [0.3, 0.318], [0.264, 0.3], [0.416, 0.444], [0.394, 0.416]]);

const CLEAR = [0.93, 0.95, 0.93];

// Never quite 0: the shaders take its logarithm.
const linear = c => c.map(v => Math.max(v ** 2.2, 0.004));

/** The points a cord goes through in one loose bend, three numbers each, within `room` of the middle and lengthwise along x. */
function bent(from, room) {
  const f = 2 * Math.PI * 0.6, size = from(0.5, 1), phase = from(0, 2 * Math.PI), at = [];
  let x = 0, z = 0;
  for (let i = 0; i < POINTS; i++) {
    const t = i / (POINTS - 1), a = size * Math.sin(f * t + phase);
    x += Math.cos(a) / POINTS; z += Math.sin(a) / POINTS;
    at.push([x, 0.15 * (t - 0.5), z]);
  }
  const mean = k => at.reduce((sum, p) => sum + p[k], 0) / POINTS, mx = mean(0), mz = mean(2);
  let xx = 0, zz = 0, xz = 0;
  for (const p of at) { p[0] -= mx; p[2] -= mz; xx += p[0] ** 2; zz += p[2] ** 2; xz += p[0] * p[2]; }
  const lie = 0.5 * Math.atan2(2 * xz, xx - zz), c = Math.cos(lie), s = Math.sin(lie);
  for (const p of at) [p[0], p[2]] = [p[0] * c + p[2] * s, p[2] * c - p[0] * s];
  const fit = room / Math.max(...at.map(p => Math.hypot(...p)));
  return at.map(p => p.map(v => v * fit));
}

// A flat piece with straight sides: each side's direction and its distance from the middle, at half the thickness `half`.
function polygon(R, from, corners, half) {
  const turn = from(0, 2 * Math.PI), angles = Array.from({ length: corners }, (_, i) => turn + (i + 0.35 * (R() - 0.5)) * 2 * Math.PI / corners);
  const far = angles.map(() => from(0.72, 1));
  // The corners decide how large it is, so the sides are drawn in until the farthest corner lies on the bounding circle.
  const corner = angles.map((a, i) => { const j = (i + 1) % corners, s = Math.sin(angles[j] - a); return Math.hypot((far[i] * Math.sin(angles[j]) - far[j] * Math.sin(a)) / s, (far[j] * Math.cos(a) - far[i] * Math.cos(angles[j])) / s); });
  const fit = Math.sqrt(1 - half * half) / Math.max(...corner);
  return angles.map((a, i) => [Math.cos(a), Math.sin(a), far[i] * fit]);
}


/**
 * What the piece of `kind`, one of the KINDS or TINY, with this seed is: `shape` names its shader, `thick` is half its smallest width × its bounding radius,
 * `form` (what the four numbers are, the shader tells) and the rest are its uniforms. `lean` is how far a bead lies on its side, in degrees.
 * `hue` is the number of one of the HUES. It leaves the shape alone, so a piece can take another.
 * Rods and cords lie along their own x axis.
 */
export function pieceLook(kind, seed, hue = 0) {
  const R = rng(Math.imul(seed, 0x9e3779b1) ^ 0x3c6ef372), from = (a, b) => a + (b - a) * R(), pick = list => list[Math.floor(R() * list.length)], tone = linear(HUES[hue]);
  if (kind === 'cellophane') return { shape: 'cellophane', thick: 0.03, form: [0, 0, 0, 0], tone, cuts: polygon(R, from, pick([3, 4, 5]), 0.03) };
  if (kind === 'coated') return { shape: 'coated', thick: 0.03, form: [0.03, from(...COATS[hue]), 0, 0], tone: linear(CLEAR), cuts: polygon(R, from, pick([3, 4, 5]), 0.03) };
  if (kind === 'rods') { const thick = 0.055; return { shape: 'turned', thick, form: [thick - 1, 2 - 2 * thick, thick, thick], tone }; }
  // So pale that a cord alone on the white plate hardly shows: in a colour of its own it looks like a hair.
  if (kind === 'cord') { const thick = 0.034; return { shape: 'cord', thick, form: [thick, 0, 0, 0], tone: tone.map(v => v + (1 - v) * 0.62), path: bent(from, 1 - thick) }; }
  if (kind !== TINY) throw new Error(`no such piece: ${kind}`);
  const pale = from(0.3, 0.65), own = linear(R() < 0.04 ? CLEAR : HUES[hue].map(v => v + (1 - v) * pale));
  if (R() < 1 / 8) { const thick = from(0.2, 0.3); return { shape: 'turned', thick, form: [thick - 1, 2 - 2 * thick, thick, thick], tone: own }; }
  return { shape: 'tiny', thick: 0.3, form: [0.34, 0.95, from(0.32, 0.42), 0.2], tone: own, lean: pick([0, 10, 25, 50]) };
}

/** How strongly oil lets each kind sink (the chamber's `sink`): thin and soft things are light. The chamber goes by the bounding radius, by which the long, thin rods would race past all else. */
const SINK = Object.freeze({ [TINY]: 1, cellophane: 0.5, coated: 1, rods: 0.33, cord: -0.4 });

/** The chamber's body of a piece: how it sinks and how slim it is. */
export function pieceBody(kind, seed) {
  const look = pieceLook(kind, seed);
  return {
    sink: SINK[kind],
    // The small bits are all discs: as bars they would take most of the time of a step, and nobody sees how such a small one leans on another.
    slim: kind === 'rods' ? look.thick : look.path ? Math.min(1, look.thick + Math.max(...look.path.map(p => Math.abs(p[2])))) : 1,
  };
}

/** Half the side of the square a piece changes in a cell of `size` pixels; the last two are for its smoothed outline. */
export const pieceHalf = (r, solidity, size) => r * (solidity > 0 ? 1 + SHADOW : 1) + 4 / size;

// How far from its own pixel each kind shows what lies behind it, × its bounding radius: clear glass from one side of it to beyond the other, the rest nothing but what is straight behind.
const BENDS = Object.freeze({ [TINY]: 1 + LENS, cellophane: 0, coated: 1 + LENS, rods: 1 + LENS, cord: 0 });
/** How far from its own pixel a piece shows what lies behind it. */
export const pieceBend = ({ kind, r }) => r * BENDS[kind];
/** How far from the middle of the piece what it shows can lie. */
export const pieceSees = ({ kind, r }) => r * Math.min(LENS, 1 + BENDS[kind]);

// For each part of a cord's path, three numbers a point, the centre and the radius of a circle around it. The margin is for the shader's rounding.
function partsOf(path) {
  const parts = [];
  for (let i = 0; i < path.length - 1; i += PART) {
    const part = path.slice(i, i + PART + 1), [x, y] = [0, 1].map(k => (Math.min(...part.map(p => p[k])) + Math.max(...part.map(p => p[k]))) / 2);
    parts.push(x, y, Math.max(...part.map(p => Math.hypot(p[0] - x, p[1] - y))) + 1e-4);
  }
  return parts;
}

// The GPU process works on a program by itself until someone asks how it went, so make() returns at once and ready() waits.
function make(gl, fs) {
  const p = gl.createProgram(), shaders = [];
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    shaders.push(s);
  }
  gl.linkProgram(p);
  return { p, shaders };
}
function ready(gl, { p, shaders }) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('piece program: ' + [gl.getProgramInfoLog(p), ...shaders.map(s => gl.getShaderInfoLog(s))].join('\n'));
  for (const s of shaders) gl.deleteShader(s);
  const at = {};
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
  return { p, at };
}

/** Draws pieces with the cell's context. */
export function createPieces(gl) {
  const vao = gl.createVertexArray(), making = {}, programs = {}, looks = new Map();
  const lookOf = (kind, seed, hue) => { const id = `${kind} ${seed} ${hue}`; if (!looks.has(id)) looks.set(id, pieceLook(kind, seed, hue)); return looks.get(id); };
  const begin = shape => making[shape] ??= make(gl, SHAPES[shape]);
  const program = shape => programs[shape] ??= ready(gl, begin(shape));
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  return {
    /** Starts to make all the programs, each of which takes up to a second and would else be made when it is first needed. */
    prepare() { for (const shape of Object.keys(SHAPES)) begin(shape); },
    /** Whether the piece can be drawn without a wait for its program. Always true where the browser does not tell. */
    ready({ kind, seed, hue }) { return !parallel || gl.getProgramParameter(begin(lookOf(kind, seed, hue).shape).p, parallel.COMPLETION_STATUS_KHR); },
    /**
     * Draws a piece `{ kind, seed, hue, x, y, r, yaw, tilt, roll }` (the chamber's coordinates and angles) over what the bound framebuffer holds, in linear light, premultiplied. A framebuffer with two or three pictures gets the same in each.
     * `behind` is a texture of the cell without this piece and `back` one of the plate alone, both of the square [-1,1]². The
     * framebuffer is `size` pixels wide. `front` is the brightness of the lights on the viewer's side, `solidity` the shadow's
     * depth, `side` the samples along a pixel's side, at least 2 for a cord, whose thin line would flicker in motion with a single one. With `sides`, which are shownSides(), the piece is left out farther than its `within` from what the mirrors show.
     * Leaves the program, the vertex array, the blending and the textures 0 and 1 changed.
     */
    draw({ kind, seed, hue, x, y, r, yaw, tilt, roll, within }, { behind, back, size, front = 0, solidity = 0, side = 2, sides }) {
      const look = lookOf(kind, seed, hue), { p, at } = program(look.shape);
      gl.useProgram(p); gl.bindVertexArray(vao);
      [[at.uBehind, behind], [at.uBack, back]].forEach(([where, tex], unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(where, unit); });
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4f(at.uQuad, x, y, r, pieceHalf(r, solidity, size));
      // Two and more is all of the cell.
      gl.uniform1f(at.uWithin, sides && within !== undefined ? within : 9);
      gl.uniform3fv(at['uShown[0]'], sides ? sides.flat() : new Float32Array(9));
      const { M } = frameMatrices({ yaw, tilt: tilt - (look.lean ?? 0), roll }, 0);
      gl.uniformMatrix3fv(at.uPose, true, M);
      gl.uniform1f(at.uPixel, 2 / size); gl.uniform1f(at.uFront, front); gl.uniform1f(at.uSolid, solidity);
      gl.uniform1i(at.uSide, kind === 'cord' ? Math.max(2, side) : side); gl.uniform1ui(at.uSeed, seed);
      gl.uniform4fv(at.uForm, look.form); gl.uniform1f(at.uThick, look.thick); gl.uniform3fv(at.uTone, look.tone);
      if (look.cuts) { gl.uniform1i(at.uCuts, look.cuts.length); gl.uniform3fv(at['uCut[0]'], look.cuts.flat()); }
      if (look.path) {
        const path = look.path.map(([a, b, c]) => [0, 3, 6].map(i => M[i] * a + M[i + 1] * b + M[i + 2] * c));
        gl.uniform3fv(at['uPath[0]'], path.flat()); gl.uniform3fv(at['uPart[0]'], partsOf(path));
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      for (const { p } of Object.values(making)) gl.deleteProgram(p);
      gl.deleteVertexArray(vao);
    },
  };
}

// Draws the arc trip on a canvas.
import { KNOBS, valuesOf } from './knobs.js';
import { createTrip, swayOf } from './path.js';
import { fragment, LINES, vertex } from './shader.js';
import { stepper } from '../wait/wait.js';

/** The context of a canvas, the same one at every call; null without WebGL2. */
export const contextOf = canvas => canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });

const SETTERS = { 1: 'uniform1fv', 3: 'uniform3fv', 4: 'uniform4fv' };

function createProgram(gl, inside, look) {
  const program = gl.createProgram(), places = new Map();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex(look)], [gl.FRAGMENT_SHADER, fragment(inside, look)]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  let checked = false;
  return {
    /** Whether use() would not have to wait. Always true where the browser does not tell. */
    ready: () => checked || !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR),
    use() {
      if (!checked && !gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error([gl.getProgramInfoLog(program), ...gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s))].join('\n'));
      checked = true;
      gl.useProgram(program);
    },
    place: name => places.get(name) ?? places.set(name, gl.getUniformLocation(program, name)).get(name)
  };
}

/** The knobs of a look, see knobs.js. */
export const knobsOf = look => [...KNOBS, ...look.knobs ?? []];

/** Draws at the size that the canvas has at the time. `look` is what the walls look like, see shader.js; `values` has a value for each of knobsOf(). */
export function createView(canvas, look = LINES, values = valuesOf(knobsOf(look))) {
  const gl = contextOf(canvas), sheets = look.createTiles?.(gl, values);
  let trip = createTrip(values.bend);
  // The time by which the patterns go. `drift` keeps it where it is when `flow` changes.
  const flown = (time, drift) => time*values.flow + drift;
  // The browser compiles both at once in the background until one is used.
  const road = createProgram(gl, false, look), ball = createProgram(gl, true, look), corners = gl.createVertexArray();
  const ready = time => (trip.at(time).inside ? ball : road).ready();
  function* opening(time, drift) {
    // The shaders are compiled meanwhile, and take as long again.
    const share = 0.6;
    if (sheets) for (const { done, idle } of sheets.opening(flown(time, drift))) yield { done: share * done, idle };
    while (!ready(time)) yield { done: sheets ? share : undefined, idle: true };
  }
  return {
    /** Whether draw(time) can draw at once. Before that it holds the page up for seconds. */
    ready,
    /** Makes what draw(time) needs without holding the page up: see stepper(). */
    opening: (time, drift = 0) => stepper(gl, opening(time, drift)),
    /** Works for a while, up to 40 ms and a ball, towards the moment `time`. Returns whether the other functions are quick there now. */
    reach: time => trip.reach(time, 40),
    /** Takes other values for the knobs. After a change of one that is `slow`, opening() has to be done again. */
    set(to) {
      if (to.bend !== values.bend) trip = createTrip(to.bend);
      values = to;
      sheets?.set?.(values);
    },
    /** Brings what the walls are made of to the moment `time`, for looks with such sheets: all of it, or with `whole` unset as much as fits in a frame. */
    prepare(time, whole, drift = 0) { sheets?.update(flown(time, drift), whole, trip.at(time)); },
    /** The moment `time` seconds after the start. */
    draw(time, drift = 0) {
      const { bend, wide, scale, hue, strength, light, size = 1, amount = 1 } = values;
      const { inside, uniforms } = trip.at(time), { use, place } = inside ? ball : road;
      use();
      gl.bindVertexArray(corners);
      if (sheets) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheets.tiles);
        gl.uniform1i(place('uTiles'), 0);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(place('uRes'), canvas.width, canvas.height);
      const knobs = { uSway: [swayOf(bend)], uZoom: [1/wide], uScale: [0.6*scale], uFlow: [values.flow], uDrift: [drift], uSize: [size], uAmount: [amount], uGrade: [hue*Math.PI/180, strength, light] };
      for (const [name, value] of Object.entries({ ...uniforms, ...knobs })) {
        if (value.length === 9) gl.uniformMatrix3fv(place(name), false, value);
        else gl[SETTERS[value.length]](place(name), value);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}

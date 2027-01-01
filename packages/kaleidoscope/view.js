// Draws the tube on a canvas: the stones into the cell, the cell folded by the mirrors, the glow over the folded picture.
import { GEM_CUT, MATERIALS } from '../gem/gem-renderer.js';
import { createMirror, SCREEN_HALF, starRays } from '../mirror/mirror.js';
import { diffuser, environment, gathered, glints, smoothed, unevenness } from '../light/light.js';
import { createCell } from './cell.js';
import { createGlow } from './glow.js';
import { createPieces } from './pieces.js';
import { GEMS, sceneOf, seen } from './scene.js';
import { createSprites } from './sprites.js';
import { stepper } from '../wait/wait.js';

/** Samples of the stones in each pixel of a still picture. */
const STILL = 4;
// The plate changes so slowly from place to place that a larger image shows nothing more.
const PLATE = 256;
/** The lights that pieces see on the viewer's side at sparkle 1. */
const FRONT = 3;

/** A canvas's drawing context, the same one at every call. */
export const contextOf = canvas => canvas.getContext('webgl2', { preserveDrawingBuffer: true, alpha: false, antialias: false });

// A lost context draws nothing and reports no error, and isContextLost() tells only seconds later.
function alive(gl) {
  const fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), px = new Uint8Array(4);
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
  gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb);
  return px[0] === 255;
}

/** The options of draw() for so many samples of the stones in each pixel of the cell. Pixels are quicker than passes, but take memory for each shape. */
export const sampling = samples => { const detail = Math.min(2, Math.sqrt(samples)); return { detail, passes: Math.round(samples / detail ** 2) }; };

/** Draws on a canvas of any size and shape as the screen shows it. resize() comes before the first draw(). */
export function createView(canvas) {
  const gl = contextOf(canvas), mirror = createMirror(gl), glow = createGlow(gl), sprites = createSprites(gl), pieces = createPieces(gl);
  sprites.setLight('through', gathered());
  sprites.prepare(GEMS.map(gem => ({ ...MATERIALS[gem], ...GEM_CUT[gem] })));
  let cell, size, plate, gemLight;
  /**
   * Draws in parts, as the cell does; the canvas changes only at the end. Yields how much is done, below 1. With `patient` it
   * first waits for the shaders, which else hold up the page: `idle` says that the page should come first, also between the long steps before them.
   * @returns {Generator<{ done: number, idle?: boolean }>}
   */
  function* drawing(poses, looks, values, /** @type {{ all?: boolean, passes?: number, detail?: number, gradual?: boolean, angle?: number, patient?: boolean }} */ { all = false, passes, detail, gradual, angle = 0, patient = false }) {
    const { backlight, sparkle, jewelry, bloom, mirrors, n, reflectance: R, age, retro } = values;
    // The cell has the pixels the screen shows of it. A coarser one blurs every stone however finely it is drawn.
    const px = Math.max(1, Math.round(Math.min(canvas.width, canvas.height) / SCREEN_HALF[mirrors]));
    if (size !== px) {
      size = px; plate = null;
      cell?.dispose();
      cell = createCell(gl, size);
      if (patient) yield { done: 0.03, idle: true };
      cell.setUneven(unevenness());
    }
    if (plate !== backlight) { plate = backlight; cell.setBackground(diffuser({ size: PLATE, backlight })); }
    if (patient) yield { done: 0.06, idle: true };
    const gems = `${backlight} ${sparkle} ${jewelry}`;
    if (gemLight !== gems) { gemLight = gems; sprites.setLight('all', environment({ backlight, sparkle, jewelry })); if (patient) yield { done: 0.08, idle: true }; sprites.setLight('smooth', smoothed({ backlight, sparkle, jewelry })); }
    sprites.setLight('glints', glints(), sparkle);
    const scene = sceneOf(poses, looks, values), stones = all ? scene : seen(scene, values, size), waited = 0.1, before = patient ? 0.5 : 0;
    if (patient) for (;;) {
      const ready = stones.filter(s => (s.kind ? pieces.ready(s) : sprites.ready(s.params))).length;
      if (ready === stones.length) break;
      yield { done: waited + (before - waited) * ready / stones.length, idle: true };
    }
    let drawn = 0;
    for (const _ of cell.composing(stones, sprites, { ...values, passes, detail, gradual, pieces, front: FRONT * sparkle })) yield { done: before + (1 - before) * ++drawn / (stones.length + 1) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, glow.framebuffer);
    mirror.draw(cell.texture, { mirrors, n, R, age, angle, linear: true, askew: retro > 0, width: canvas.width, height: canvas.height });
    glow.draw({ bloom, rays: starRays({ mirrors, n, angle }) });
  }
  return {
    canvas,
    resize(width, height) {
      canvas.width = width; canvas.height = height;
      glow.resize(width, height);
    },
    /**
     * `poses` and `looks` come from a createVessel(), `values` are all the knobs'.
     * `detail` is how many pixels of its own a stone has along each side of the cell's, `passes` how often it is drawn over: see sampling().
     * With `gradual` a new detail takes a few pictures to reach all the stones, so that a motion does not falter.
     * `angle` is how far the picture is turned on the screen (rad, counter-clockwise).
     * `all` draws also the stones the mirrors do not show; the picture is the same.
     */
    draw(poses, looks, values, options) {
      for (const _ of drawing(poses, looks, values, options));
    },
    /**
     * The same picture as fine as the screen can show it, which takes many frames' time. Returns a function that works on it
     * for about `ms`, and gives how much is done, 1 once the picture is on the canvas. It is worthless after a call of draw() or resize().
     */
    still(poses, looks, values, /** @type {{ angle?: number }} */ { angle } = {}) {
      return stepper(gl, drawing(poses, looks, values, { ...sampling(STILL), angle }));
    },
    /** The picture of draw(), worked on like that of still(). It waits for the shaders without holding up the page: the first time they take seconds. */
    opening(poses, looks, values, options) { return stepper(gl, drawing(poses, looks, values, { ...options, patient: true })); },
    /** Starts to make what the pieces are drawn with, so that the first one of a kind does not hold up the picture. */
    prepare() { pieces.prepare(); },
    alive: () => alive(gl),
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

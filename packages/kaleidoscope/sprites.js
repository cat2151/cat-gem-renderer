// Draws single stones with the core renderer, into textures of the caller's own WebGL2 context.
//
// The core keeps one shape and one environment ready and rebuilds them when a stone has another, which takes longer than
// drawing the stone; and all its drawings have the size of its target. So there is one core renderer for each light,
// shape and size, all in one context, where they share their programs and nothing is copied from context to context.
import { createSharedCore } from '../gem/gem-renderer.js';

/** The coarsest level a sprite's mipmaps go to, when the caller makes them. */
const LEVELS = 3;
/** Sizes to a doubling. A stone is drawn in the next larger one. */
const STEPS = 3;
// Pixels a side that every stone has: fewer take no less time, and miss glints, so that the picture's brightness jumps with the detail.
const LEAST = 128;
// Renderers not used for this many begin() calls are dropped: moving Stone size leaves many behind.
const IDLE = 600;
// Renderers resized in one gradual picture. All at once take the time of three frames.
const RESIZES = 2;

/** draw() leaves the context's program, vertex array, framebuffer, viewport and texture bindings changed, and needs blending off. */
export function createSprites(gl) {
  const shared = createSharedCore(gl), renderers = new Map(), lights = {};
  let now = 0, resizes;

  const make = () => {
    const texture = gl.createTexture(), framebuffer = gl.createFramebuffer();
    const target = { framebuffer, size: 0 }, core = shared.createRenderer(target);
    return {
      core, texture, target,
      resize(size) {
        target.size = size;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAX_LEVEL, LEVELS]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      },
      dispose() { core.dispose(); gl.deleteTexture(texture); gl.deleteFramebuffer(framebuffer); },
    };
  };

  return {
    /** Starts to make what stones of these core params are drawn with, several at a time: the first draw() of each would else wait for its own. */
    prepare(/** @type {import('../gem/gem-renderer.js').SomeParams[]} */ stones) { stones.forEach(shared.prepare); },
    /** Whether the stone of these core params can be drawn without a wait for its shaders. */
    ready: (/** @type {import('../gem/gem-renderer.js').SomeParams} */ params) => shared.ready(params),
    /** Sets the light `name` to an environment for the core, `gain` times as bright; at 0 it is off. Another gain costs nothing, another image an upload. */
    setLight(name, image, gain = 1) {
      const { image: last } = lights[name] ?? {};
      if (last && last !== image) shared.forgetEnvironment(last.data);
      lights[name] = { image, gain };
    },
    /** To be called before each picture. In a `gradual` one some stones may still have the size of the pictures before. */
    begin(gradual) {
      now++; resizes = gradual ? RESIZES : Infinity;
      for (const [key, r] of renderers) if (now - r.used > IDLE) { r.dispose(); renderers.delete(key); }
    },
    /**
     * Draws the stone of the core params `params`, which have no glow (bloomI and starI 0), in the light `name` with `passes`
     * of anti-aliasing, in a square with at least the share `half` of `full` pixels a side.
     * Returns { texture, size }, valid until the next draw() (sRGB, premultiplied alpha, v = 0 at the bottom, no mipmaps), or
     * null when the light is off.
     * @param {string} name
     * @param {import('../gem/gem-renderer.js').SomeParams} params
     * @param {number} half
     * @param {number} full
     * @param {number} passes
     */
    draw(name, params, half, full, passes) {
      const light = lights[name];
      if (!light?.gain) return null;
      // Another `full` only resizes the renderers, which is far quicker than making others.
      const step = Math.max(0, Math.floor(STEPS * -Math.log2(half))), px = Math.max(LEAST, Math.round(full * 2 ** (-step / STEPS)));
      // The core would take another seed for another shape in any cut.
      const seed = params.cut === 'shard' ? params.shardSeed : 1, key = `${name} ${step} ${params.cut} ${seed} ${params.aspect} ${params.bubbles}`;
      let r = renderers.get(key);
      if (!r) renderers.set(key, r = make());
      if (r.target.size !== px && (!r.target.size || resizes-- > 0)) r.resize(px);
      if (r.image !== light.image) { r.image = light.image; r.core.setEnvironment(light.image); }
      r.used = now;
      r.core.drawToCanvas({ ...params, shardSeed: seed, envI: light.gain }, { add: passes });
      return { texture: r.texture, size: r.target.size };
    },
  };
}

// Tells from small drawings whether a picture is worth to be shown: whether there is anything to see on the gem.
import { camera, onTable } from '../gem/gem-renderer.js';
/** @import { Params } from '../gem/params.js' */

const SIZE = 96, TIMES = [0, 0.37, 0.7];   // the gem turns, so one moment does not tell
const LIMITS = { white: 0.35, black: 0.15, dim: 100, flat: 6, glow: 1, spread: 0.04 };

/** How far the lens moves any part of the gem out of its place in the picture, as a share of the gem's radius there. @param {Params} params */
export function spreadOf(params) {
  const { dof, lensRadius, camD, focD } = camera(params, 1);
  return dof ? lensRadius * camD * Math.max(...[camD - 1, camD + 1].map(depth => Math.abs(1 / depth - 1 / focD))) : 0;
}

/**
 * What is wrong with the gem of these params: 'white' or 'black' where too much of it has lost its shades, 'flat' where its
 * facets hardly differ, 'glow' where the glow and the rays hide its shape, or 'double' where it is so far out of focus that
 * the few passes of a preview that plays show several gems side by side instead of a blur. '' if nothing is. The limits are set by eye.
 * @param {Params} params
 * @param {(params: Params, options: { size: number, supersample: number, passes: number, time: number }) => { data: Uint8ClampedArray }} render
 */
export function spoiltBy(params, render) {
  if (spreadOf(params) > LIMITS.spread) return 'double';
  const table = onTable(params.bg), bare = /** @type {Params} */ ({ ...params, bloomI: 0, starI: 0, tone: 'clamp', bg: table ? params.bg : 'transparent' });
  let count = 0, white = 0, black = 0, peak = 0, pairs = 0, steps = 0, glow = 0;
  for (const time of TIMES) {
    const draw = (p, passes) => render(p, { size: SIZE, supersample: 1, passes, time }).data;
    const plain = params.bloomI || params.starI ? draw({ ...params, bloomI: 0, starI: 0 }, 4) : null;
    let gem = 0, veiled = 0;
    // The exposure changes the gem and not the place around it.
    const dark = draw({ ...bare, exp: 0 }, 4), light = draw({ ...bare, exp: 1e5 }, 4), shown = draw(params, 4);
    const inside = i => table ? Math.max(light[i] - dark[i], light[i + 1] - dark[i + 1], light[i + 2] - dark[i + 2]) > 60 : light[i + 3] > 128;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = 4 * (y * SIZE + x);
      // around the gem too: there the glow hides its outline
      if (plain && Math.min(shown[i] - plain[i], shown[i + 1] - plain[i + 1], shown[i + 2] - plain[i + 2]) > 50) veiled++;
      if (!inside(i)) continue;
      const most = Math.max(shown[i], shown[i + 1], shown[i + 2]);
      gem++; count++; peak += most;
      if (Math.min(shown[i], shown[i + 1], shown[i + 2]) > 210) white++;
      if (most < 40) black++;
      for (const j of [x < SIZE - 1 && i + 4, y < SIZE - 1 && i + 4 * SIZE]) if (j && inside(j)) {
        pairs++;
        steps += (Math.abs(shown[i] - shown[j]) + Math.abs(shown[i + 1] - shown[j + 1]) + Math.abs(shown[i + 2] - shown[j + 2])) / 3;
      }
    }
    glow = Math.max(glow, veiled / Math.max(1, gem));   // at the worst moment: the others do not make up for it
  }
  if (!count || black > LIMITS.black * count || peak < LIMITS.dim * count) return 'black';
  if (white > LIMITS.white * count) return 'white';
  if (glow > LIMITS.glow) return 'glow';
  // A thing of metal has wide even faces at its best too.
  return !params.metal && steps < LIMITS.flat * pairs ? 'flat' : '';
}

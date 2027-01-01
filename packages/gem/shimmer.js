// How the rays of the star flutter, as the glare around a light does in the eye (docs/adr/0034).

const PI = Math.PI;
/** Frames one swell of a ray lasts, about: each ray has a slow one and a fast one. */
const SWELL = [37, 14];
/** The share of the slow swell in what a ray does; the fast one has the rest. */
const SLOW = 0.65;
/** Degrees a ray turns to either side at `shimmer` 1. */
const TURN = 7;

/**
 * What ray `ray` of the star does at loop time t of a loop of `frames` frames: the gain of its light, 1 on average over
 * the loop, and the degrees it is turned by. Every swell fits into the loop a whole number of times, so the loop has no
 * seam, and each ray has its own.
 * @param {number} shimmer  the param, 0-1
 * @param {number} ray
 * @param {number} t
 * @param {number} frames
 */
export function flutter(shimmer, ray, t, frames) {
  // 0 and 1 swell the gain, 2 and 3 the angle
  const swell = which => {
    const cycles = Math.max(1, Math.round(frames / SWELL[which % 2])) + (ray * 2 + which) % 3;
    return Math.sin(2 * PI * (cycles * t + (ray * 4 + which + 1) * 0.6180339887 % 1));
  };
  const both = from => SLOW * swell(from) + (1 - SLOW) * swell(from + 1);
  return { gain: 1 + shimmer * both(0), turn: TURN * shimmer * both(2) };
}

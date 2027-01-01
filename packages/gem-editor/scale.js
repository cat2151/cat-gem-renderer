// The line that tells how large the thing in the picture really is.
/** @import { Params } from '../gem/gem-renderer.js' */

/**
 * The line of a scale for a picture of these params: how many mm it stands for, and its length as a share of the
 * picture's side. Lengths are those at the thing's own distance; what lies before or behind it is larger or smaller.
 * Only 1, 10, 100 mm and so on, the longest that takes no more than `most` of the side: from one thing to the next
 * the number changes by a digit or not at all, and so tells at a glance which is the larger. Null when the params
 * do not tell how large the thing is.
 * @param {Params} p
 * @returns {{ mm: number, share: number } | null}
 */
export function scaleLine(p, most = 0.4) {
  if (!(p.mm > 0)) return null;
  // the picture's side at the thing: the ball that holds it and the padding fill the view (camera() in optics.js)
  const side = p.mm * (1 + p.pad) / (p.persp ? Math.cos(p.fov * Math.PI / 360) : 1);
  if (!(side > 0)) return null;
  const mm = 10 ** Math.floor(Math.log10(side * most) + 1e-9);
  return { mm, share: mm / side };
}

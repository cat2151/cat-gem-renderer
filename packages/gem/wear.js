// What use leaves on a solid of metal: where its longer scratches lie.
import { D2R, dot, rng } from './geometry.js';

/** How many of the longer scratches a solid has at most. */
export const SCARS = 24;
/** How far under the surface the points lie from which the scratches are placed. */
const SHELL = 0.02;
/** The share of `wear` over which a scratch grows from nothing to its full width. */
const RISE = 0.3;

/** @typedef {number[]} Vec */
/** @type {(a: Vec, b: Vec) => Vec} */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** @type {(v: Vec) => Vec} */
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]); return v.map(x => x / l); };
/** @type {(at: Vec, way: Vec, far: number) => Vec} */
const moved = (at, way, far) => at.map((v, i) => v + way[i] * far);

/**
 * The longer scratches of a solid (buildGeometry() in geometry.js), the same for the same solid: `at` = the middle of
 * one, `radius` = half its length, `across` = the direction across it in the face, `width` = half its width, `from` =
 * the `wear` at which it begins to show.
 * @param {{ planes: Float32Array, count: number, dome: { center: number[], axes: number[] } | null, radius: number }} solid
 */
export function scarsOn({ planes, count, dome, radius }) {
  const R = rng(23), L = Array.from({ length: count }, (_, i) => Array.from(planes.subarray(i * 4, i * 4 + 4)));
  /** The face nearest a point: how far inside it the point is, and which way it looks there. @param {Vec} x */
  const nearest = x => {
    let deep = Infinity, out = [0, 1, 0];
    for (const q of L) { const d = q[3] - dot(q, x); if (d < deep) { deep = d; out = q; } }
    if (dome) {
      const e = x.map((v, i) => (v - dome.center[i]) / dome.axes[i]), d = (1 - Math.hypot(...e)) * Math.min(...dome.axes);
      if (d < deep) { deep = d; out = unit(e.map((v, i) => v / dome.axes[i])); }
    }
    return { deep, out };
  };
  /** A point of the surface, any part of which is as likely as another, or null for a solid without room. */
  const somewhere = () => {
    for (let tries = 0; tries < 20000; tries++) {
      const x = [0, 1, 2].map(() => (2 * R() - 1) * radius), { deep, out } = nearest(x);
      if (deep >= 0 && deep < SHELL) return { at: moved(x, out, deep), out };
    }
    return null;
  };
  /** A direction in the face that looks towards `out`. @param {Vec} out */
  const along = out => unit(cross(out, unit([R() - 0.5, R() - 0.5, R() - 0.5])));

  /** @type {{ at: Vec, radius: number, across: Vec, width: number, from: number }[]} */
  const scars = [];
  /**
   * Adds a scratch of half the length `half` through `at`, shortened until it ends on the face it began on.
   * @param {Vec} at  @param {Vec} out  @param {Vec} way  @param {number} half  @param {number} width  @param {number} from
   */
  const scratch = (at, out, way, half, width, from) => {
    const ends = () => [-1, 1].every(side => nearest(moved(moved(at, way, side * half), out, -1e-3)).deep >= 0);
    for (let tries = 0; tries < 6 && !ends(); tries++) half *= 0.7;
    if (ends()) scars.push({ at, radius: half, across: cross(out, way), width, from });
  };
  // Scratches by themselves: most of them short, a few long.
  for (let i = 0; i < SCARS - 6; i++) {
    const spot = somewhere();
    if (!spot) break;
    scratch(spot.at, spot.out, along(spot.out), 0.03 + 0.3 * R() ** 3, 0.0011 + 0.0013 * R(), 0.85 * R());
  }
  // Scratches side by side, as a thing leaves them that was drawn over the face.
  for (let k = 0; k < 2; k++) {
    const spot = somewhere();
    if (!spot) break;
    const way = along(spot.out), across = cross(spot.out, way), half = 0.06 + 0.12 * R(), from = 0.7 * R();
    let far = 0;
    for (let j = 0; j < 3; j++) {
      const turn = (R() - 0.5) * 8 * D2R, bent = unit(way.map((v, i) => v * Math.cos(turn) + across[i] * Math.sin(turn)));
      scratch(moved(moved(spot.at, across, far), way, (R() - 0.5) * 0.3 * half), spot.out, bent, half * (0.5 + 0.6 * R()), 0.001 + 0.001 * R(), from + 0.1 * R());
      far += 0.008 + 0.02 * R();
    }
  }
  return scars;
}

/**
 * What the shader of a metal takes of the scratches at this `wear`: see `worn` in shaders.js.
 * @param {ReturnType<typeof scarsOn>} scars
 * @param {number} wear
 */
export function scarUniforms(scars, wear) {
  const s = scars.filter(m => wear > m.from);
  // an array for the shader is never empty
  /** @type {(values: number[]) => number[]} */
  const some = values => values.length ? values : [0, 0, 0, 0];
  return {
    uScars: s.length, uScarAt: some(s.flatMap(m => [...m.at, m.radius])),
    uScarTo: some(s.flatMap(m => [...m.across, m.width * (0.5 + 0.5 * Math.min(1, (wear - m.from) / RISE))]))
  };
}

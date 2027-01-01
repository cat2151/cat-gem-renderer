// What the shaders are told about a frame: wavelengths, rotations, camera and absorption.
/** @import { Params, SomeParams } from './params.js' */
import { D2R } from './geometry.js';
import { hex2lin } from './environment.js';

const PI = Math.PI;

/* ------------------------------------------------------------ spectral sampling */

// The wavelengths themselves are picked in the gem shader (see `waveOffset` there); this gives their count and the
// Cauchy fit n(λ) = A + B/λ² (λ in µm) to n_d and the B–G spread. spec 1 is one ray with no dispersion: B = 0, A = ior.
/** @param {Params} p */
export function spectral(p) {
  const n = Math.max(1, Math.min(8, p.spec | 0));
  if (n <= 1) return { n: 1, A: p.ior, B: 0 };
  const B = p.disp / (1 / 0.4308 ** 2 - 1 / 0.6867 ** 2);
  return { n, A: p.ior - B / 0.5893 ** 2, B };
}

/* ------------------------------------------------------------ animation and matrices */

/** @typedef {Pick<Params, 'yaw' | 'tilt' | 'roll'> & SomeParams} Pose  without the environment's angles only the gem's rotation is of use */
const HORIZON_ENVS = new Set(['custom', 'soft', 'rings']);
/**
 * Orientation and light rotation at loop time t in [0,1). Without a horizon in the environment the lights turn around
 * the view axis so the dome stays in front; in environments with a horizon they turn around the
 * environment's own vertical axis (envSpin) so the horizon stays level.
 * @param {Pose} p
 */
export function frameState(p, t) {
  let yaw = p.yaw, tilt = p.tilt, ey = p.envYaw, ep = p.envPitch, er = 0, es = 0;
  const a = p.amount, s = Math.sin(2 * PI * t), c = Math.cos(2 * PI * t), level = HORIZON_ENVS.has(p.env);
  if (p.anim === 'spin') yaw += a * t;
  else if (p.anim === 'lights') { if (level) es += a * t; else er += a * t; }
  else if (p.anim === 'both') { yaw += a * t; if (level) es -= a * t; else er -= a * t; }
  else if (p.anim === 'twinkle') { ey += a * s; ep += a * 0.5 * c; }
  else if (p.anim === 'sway') { yaw += a * s; tilt += a * 0.35 * c; }
  return { yaw, tilt, roll: p.roll, envYaw: ey, envPitch: ep, envRoll: er, envSpin: es };
}
export const mm = (a, b) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; };
export const Rx = t => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const Ry = t => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
export const Rz = t => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
/**
 * Gem and environment rotations at loop time t, as row-major 3×3 arrays: a gem point x is at M·x in the view
 * space (camera on +z looking down −z, +y up), and a view-space direction d sees the environment map at Eᵀ·d.
 * @param {Pose} p
 * @param {number} t
 */
export function frameMatrices(p, t) {
  const fr = frameState(p, t), M = mm(Rz(fr.roll * D2R), mm(Rx(fr.tilt * D2R), Ry(fr.yaw * D2R)));
  // envSpin is the innermost factor: the shader looks up E^T * d, so it turns the map around its own up axis
  const E = mm(Rz(fr.envRoll * D2R), mm(Ry(fr.envYaw * D2R), mm(Rx(fr.envPitch * D2R), Ry(fr.envSpin * D2R))));
  return { M, E };
}

/**
 * Camera for a gem of bounding radius r, in view space. Orthographic: rays along −z from z = camD, the image spans
 * ±half in x and y. Perspective: eye at (0, 0, camD), view = tan(fov/2) in x and y; with dof a thin lens of
 * lensRadius focused at distance focD.
 * @param {Params} p
 * @param {number} r
 */
export function camera(p, r) {
  const persp = p.persp, half = r * (1 + p.pad), tf = Math.tan(p.fov * D2R / 2);
  const camD = persp ? half / Math.sin(p.fov * D2R / 2) : r * 3;
  return { persp, half, view: persp ? tf : half, camD, dof: persp && p.dof > 0, lensRadius: p.dof * r, focD: Math.max(camD - p.focus * r, 1e-3 * r) };
}

/**
 * Beer-Lambert absorption per unit of path length (linear RGB): light travelling `len` keeps exp(−a·len).
 * `along` is for light along the optical axis (y), `across` for light across it (pleochroism, `color2`).
 * @param {Params} p
 */
export function absorption(p) {
  const f = h => hex2lin(h).map(v => -Math.log(Math.max(v, 0.002)) * p.dens), along = f(p.color), pleochroic = p.color2 !== '';
  return { along, across: pleochroic ? f(p.color2) : along, pleochroic };
}

const GOLDEN = (1 + Math.sqrt(5)) / 2;
/** The lines through opposite corners of an icosahedron, spread evenly, along which a cloudy gem gathers its light. */
export const WAYS = Object.freeze([1, -1].flatMap(s => {
  const l = Math.hypot(1, GOLDEN), a = 1 / l, b = s * GOLDEN / l;
  return [[0, a, b], [a, b, 0], [b, 0, a]];
}));

/** Share of evenly spread light that passes from the inside of a glass of this index to the outside. */
export function escape(ior) {
  let passed = 0;
  const N = 256;
  for (let i = 0; i < N; i++) {
    const c = (i + 0.5) / N, s2 = (1 - c * c) * ior * ior;
    if (s2 >= 1) continue;
    const t = Math.sqrt(1 - s2), rs = (ior * c - t) / (ior * c + t), rp = (c - ior * t) / (c + ior * t);
    passed += (1 - (rs * rs + rp * rp) / 2) * 2 * c / N;
  }
  return passed;
}

/**
 * The environment that a matt surface facing each of WAYS would show, and one facing the other way, in linear RGB,
 * one after the other.
 * @param {{ d: number[], light: number[] }[]} soft  blurEnvironment() of the environment
 * @param {{ M: number[], E: number[] }} frame  frameMatrices()
 * @param {Params} p
 * @param {number[]} [under]  underLight() in places.js, for a gem that has it
 */
export function glowAlongWays(soft, { M, E }, p, under) {
  const times = (m, v) => [0, 1, 2].map(i => m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2]);
  const ways = WAYS.map(w => times(M, w)), out = new Float32Array(WAYS.length * 6);
  // Hundreds of lamps for every pass: written out, as small arrays would nearly triple the time it takes.
  const shine = (x, y, z, light) => {
    const t = Math.min(1, Math.max(0, (z - 0.90) / 0.085)), shade = p.envI * (1 - p.hs * t * t * (3 - 2 * t));
    for (let i = 0; i < ways.length; i++) {
      const w = ways[i], c = shade * (w[0] * x + w[1] * y + w[2] * z), at = i * 6 + (c > 0 ? 0 : 3), much = Math.abs(c);
      out[at] += much * light[0]; out[at + 1] += much * light[1]; out[at + 2] += much * light[2];
    }
  };
  for (const { d, light } of soft) {
    shine(E[0] * d[0] + E[1] * d[1] + E[2] * d[2], E[3] * d[0] + E[4] * d[1] + E[5] * d[2], E[6] * d[0] + E[7] * d[1] + E[8] * d[2], light);
  }
  if (under) {       // the cap of light that the gem's shader adds, as rings of 8 lamps
    const [x, y, z, power] = under, s = Math.hypot(x, z), u = s > 1e-6 ? [z / s, 0, -x / s] : [1, 0, 0], v = [y * u[2], z * u[0] - x * u[2], -y * u[0]];
    for (let j = 0; j < 6; j++) {
      const c = 0.7 + 0.05 * (j + 0.5), r = Math.sqrt(1 - c * c), q = Math.min(1, (c - 0.7) / 0.15), much = power * q * q * (3 - 2 * q) * 0.05 / 4;
      for (let k = 0; k < 8; k++) { const f = k * PI / 4, a = r * Math.cos(f), b = r * Math.sin(f); shine(c * x + a * u[0] + b * v[0], c * y + b * v[1], c * z + a * u[2] + b * v[2], [much, much, much]); }
    }
  }
  return out;
}

export const colMajor = m => new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
export const colMajorT = m => new Float32Array(m);

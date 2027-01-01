// The cut gem as half-spaces n·x <= d, and for the cabochon an ellipsoid too.
/** @import { Params } from './params.js' */

const PI = Math.PI;
export const D2R = PI / 180;
/** Seeded random numbers in [0,1): the same seed gives the same stone and the same lights. */
export function rng(seed) { let s = seed * 2654435761 >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plane = (n, p) => { const l = Math.hypot(n[0], n[1], n[2]) || 1; const u = [n[0] / l, n[1] / l, n[2] / l]; return [u[0], u[1], u[2], dot(u, p)]; };
const facet = (hx, hz, ang, up, p) => { const s = Math.sin(ang * D2R), c = Math.cos(ang * D2R); return plane([hx * s, up ? c : -c, hz * s], p); };

/** @param {Params} p */
function brilliant(p) {
  const n = 2 + p.square * 10;
  const rad = f => { const c = Math.abs(Math.cos(f)), s = Math.abs(Math.sin(f)); return Math.pow(Math.pow(c, n) + Math.pow(s, n), -1 / n); };
  const at = f => {
    const r = rad(f), x = r * Math.cos(f), z = r * Math.sin(f);
    const gx = Math.sign(x) * Math.pow(Math.abs(x), n - 1), gz = Math.sign(z) * Math.pow(Math.abs(z), n - 1), l = Math.hypot(gx, gz) || 1;
    return { x, z, hx: gx / l, hz: gz / l, r };
  };
  const g = p.gird / 2, L = [];
  const yT = g + (1 - p.table) * Math.tan(p.crown * D2R);
  L.push([0, 1, 0, yT]);
  for (let k = 0; k < 8; k++) {
    const a = at(k * PI / 4);
    L.push(facet(a.hx, a.hz, p.crown, 1, [a.x, g, a.z]));        // bezel
    L.push(facet(a.hx, a.hz, p.pav, 0, [a.x, -g, a.z]));         // pavilion main
    const fs = k * PI / 4 + PI / 8, s = at(fs), rho = p.table * s.r / Math.cos(PI / 8);
    L.push(facet(s.hx, s.hz, Math.max(2, p.crown - p.starD), 1, [rho * Math.cos(fs), yT, rho * Math.sin(fs)])); // star
  }
  for (let k = 0; k < 16; k++) {
    const a = at(k * PI / 8 + PI / 16);
    L.push(facet(a.hx, a.hz, Math.min(89, p.crown + p.upD), 1, [a.x, g, a.z]));  // upper girdle
    L.push(facet(a.hx, a.hz, Math.min(89, p.pav + p.loD), 0, [a.x, -g, a.z]));   // lower girdle
  }
  for (let k = 0; k < p.segs; k++) { const a = at(k * 2 * PI / p.segs); L.push(plane([a.hx, 0, a.hz], [a.x, 0, a.z])); }
  return L.map(q => { const m = [q[0] / p.aspect, q[1], q[2]], l = Math.hypot(...m); return [m[0] / l, m[1] / l, m[2] / l, q[3] / l]; });
}

/** @param {Params} p */
function stepCut(p) {
  const ax = p.sAspect, c = p.corner, g = p.sGird / 2, r2 = Math.SQRT1_2;
  const sides = [[1, 0, ax], [-1, 0, ax], [0, 1, 1], [0, -1, 1]];
  for (const sx of [1, -1]) for (const sz of [1, -1]) sides.push([sx * r2, sz * r2, (ax + 1 - c) * r2]);
  const L = sides.map(([hx, hz, off]) => [hx, 0, hz, off]);
  const wC = (1 - p.sTable) / p.stepsC; let yC = g, ins = 0; const crownRows = [];
  for (let k = 0; k < p.stepsC; k++) { const a = Math.max(3, p.sCrown - k * p.stepDA); crownRows.push([a, ins, yC]); yC += wC * Math.tan(a * D2R); ins += wC; }
  L.push([0, 1, 0, yC]);
  const wP = 0.72 / p.stepsP; let yP = -g; ins = 0; const pavRows = [];
  for (let k = 0; k < p.stepsP; k++) { const a = Math.max(5, p.sPav - k * p.stepDA * 0.7); pavRows.push([a, ins, yP]); yP -= wP * Math.tan(a * D2R); ins += wP; }
  for (const [hx, hz, off] of sides) {
    for (const [a, i, y] of crownRows) L.push(facet(hx, hz, a, 1, [hx * (off - i), y, hz * (off - i)]));
    for (const [a, i, y] of pavRows) L.push(facet(hx, hz, a, 0, [hx * (off - i), y, hz * (off - i)]));
  }
  return L;
}

/** @param {Params} p */
function crystal(p) {
  const L = [], R = p.cRad, h = p.len / 2;
  for (let k = 0; k < p.sides; k++) {
    const f = k * 2 * PI / p.sides, hx = Math.cos(f), hz = Math.sin(f);
    L.push([hx, 0, hz, R]);
    L.push(facet(hx, hz, p.term, 1, [hx * R, h, hz * R]));
    if (p.dbl) L.push(facet(hx, hz, p.term, 0, [hx * R, -h, hz * R]));
  }
  if (!p.dbl) L.push([0, -1, 0, h]);
  return L;
}

/** @param {Params} p */
function octa(p) {
  const L = [], s = 1 / Math.sqrt(3);
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) L.push([x * s, y * s, z * s, 1]);
  const c = Math.sqrt(3) * (1 - p.trunc);
  for (const a of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) L.push([...a, c]);
  return L;
}

// Only convex shapes can be traced, so a shard has no chipped-in notches: a plate cut by uneven side faces.
// The side directions are jittered by at most 0.2 of their spacing, so no gap between neighbours reaches
// 180° and the plate stays closed even with 3 sides.
/** @param {Params} p */
function shard(p) {
  const n = Math.max(3, Math.min(MAX_PLANES - 2, Math.round(p.shardN))), R = rng(p.shardSeed), h = p.shardT / 2;
  const L = [[0, 1, 0, h], [0, -1, 0, h]], f0 = R() * 2 * PI;
  for (let k = 0; k < n; k++) {
    const f = f0 + (k + 0.4 * (R() - 0.5)) * 2 * PI / n, lean = (R() - 0.5) * 30 * D2R, d = 0.7 + 0.3 * R();
    L.push([Math.cos(f) * Math.cos(lean), Math.sin(lean), Math.sin(f) * Math.cos(lean), d]);
  }
  return L;
}

/** The least that is left of the half-width and the half-length of a bar at its narrower face, however far its sides lean. */
const BAR_LEAST = 0.12;
/** Half the length, the height and the width of a bar, the first and the last at its wider face. @param {Params} p */
export const barHalf = p => [Math.max(1, p.bLen) / 2, Math.max(0.02, p.bHigh) / 2, 0.5];
/**
 * A cast bar: top, base, the two long sides (across z) and the two ends (across x). The wider face is the base when the
 * sides lean inwards (bLean > 0), and the top when they lean outwards.
 * @param {Params} p
 */
function bar(p) {
  const [long, h, across] = barHalf(p), wide = [long, across];
  const lean = Math.sign(p.bLean) * Math.min(Math.abs(p.bLean) * D2R, Math.atan((0.5 - BAR_LEAST) / (2 * h)));
  const c = Math.cos(lean), s = Math.sin(lean), off = half => half * c - h * Math.abs(s);
  return [[0, 1, 0, h], [0, -1, 0, h], [0, s, c, off(wide[1])], [0, s, -c, off(wide[1])], [c, s, 0, off(wide[0])], [-c, s, 0, off(wide[0])]];
}

/** Where three planes meet. */
function corner(a, b, c) {
  const x = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const bc = x(b, c), ca = x(c, a), ab = x(a, b), det = dot(a, bc);
  return [0, 1, 2].map(i => (a[3] * bc[i] + b[3] * ca[i] + c[3] * ab[i]) / det);
}

/**
 * The rounding of a bar's edges and corners: the bar is what a ball of `radius` covers as its centre moves all through
 * the bar whose faces lie that much further in. `edges` are the twelve edges of that inner bar, each as its two ends.
 * `top` is the part of the top that stays flat: its middle (x, z) and half its length and width.
 * @param {number[][]} L  the planes of bar()
 * @param {Params} p
 */
function rounding(L, p) {
  const narrow = Math.min(...[2, 4].map(i => (L[i][3] - L[0][3] * Math.abs(L[i][1])) / Math.hypot(L[i][0], L[i][2])));
  const radius = Math.max(0, Math.min(p.bEdge, 0.45 * L[0][3], 0.45 * narrow));
  const inner = L.map(q => [q[0], q[1], q[2], q[3] - radius]), pairs = [[0, 1], [2, 3], [4, 5]], edges = [];
  for (let k = 0; k < 3; k++) {
    const along = pairs[k], [one, other] = pairs.filter((_, i) => i !== k);
    for (const i of one) for (const j of other) edges.push(along.map(e => corner(inner[i], inner[j], inner[e])));
  }
  const far = corner(inner[0], inner[2], inner[4]), near = corner(inner[0], inner[3], inner[5]);
  return { radius, edges, top: [(far[0] + near[0]) / 2, (far[2] + near[2]) / 2, (far[0] - near[0]) / 2, (far[2] - near[2]) / 2] };
}

/** Height of a cabochon, in half-widths. */
const DOME = 0.9;

// The rounded top is not built from planes: even MAX_PLANES of them show their edges.
/** The flat base and the upper half of an ellipsoid standing on it, centred. @param {Params} p */
function cabochon(p) {
  const base = DOME / 2, widest = Math.max(p.aspect, 1);
  return {
    planes: [[0, -1, 0, base]], dome: { center: [0, -base, 0], axes: [p.aspect, DOME, 1] },
    radius: Math.hypot(widest, base) * 1.001     // the rim is the farthest part, as the dome is lower than half the width
  };
}

export const MAX_PLANES = 120;
export const MAX_BUBBLES = 12;
/** How thick a disc-shaped bubble is against its width. */
const DISC = 0.06;

/**
 * Bubbles of air inside the solid: { center, radius, axis, flat }, a ball of that radius squeezed to `flat` of its size
 * along `axis`. Each keeps its place when more are added. A ball that would touch the surface or another one is tried
 * elsewhere, a little smaller each time, so a stone of any shape has room for all of them.
 */
function bubblesIn({ planes, dome }, count) {
  const R = rng(10), out = [], gap = 0.02;
  // how far a point inside is from the surface, at least
  const room = x => Math.min(...planes.map(q => q[3] - dot(q, x)),
    dome ? (1 - Math.hypot(...x.map((v, i) => (v - dome.center[i]) / dome.axes[i]))) * Math.min(...dome.axes) : Infinity);
  const reach = u => {
    let d = Math.min(...planes.map(q => { const k = dot(q, u); return k > 1e-6 ? q[3] / k : Infinity; }));
    if (dome) {
      const e = u.map((v, i) => v / dome.axes[i]), q = dome.center.map((v, i) => -v / dome.axes[i]), a = dot(e, e), b = dot(q, e);
      d = Math.min(d, (Math.sqrt(b * b - a * (dot(q, q) - 1)) - b) / a);
    }
    return d;
  };
  for (let i = 0; i < count; i++) {
    const disc = i % 3 === 1, lean = disc ? (20 + R() * 50) * D2R : 0, turn = R() * 2 * PI;
    const axis = [Math.sin(lean) * Math.cos(turn), Math.cos(lean), Math.sin(lean) * Math.sin(turn)];
    let radius = disc ? 0.16 + 0.1 * R() : 0.04 + 0.08 * R() ** 2, center;
    do {
      const y = 2 * R() - 1, f = 2 * PI * R(), r = Math.sqrt(1 - y * y), u = [r * Math.cos(f), y, r * Math.sin(f)], d = reach(u) * Math.cbrt(R());
      center = u.map(v => v * d);
      radius *= 0.98;
    } while (room(center) < radius + gap * radius || out.some(b => Math.hypot(...center.map((v, k) => v - b.center[k])) < (radius + b.radius) * (1 + gap)));
    out.push({ center, radius, axis, flat: disc ? DISC : 1 });
  }
  return out;
}

/** @type {(keyof Params)[]} */
export const GEO_KEYS = ['cut', 'table', 'crown', 'pav', 'gird', 'starD', 'upD', 'loD', 'aspect', 'square', 'segs', 'sTable', 'sCrown', 'sPav', 'stepDA', 'stepsC', 'stepsP', 'sAspect', 'corner', 'sGird', 'sides', 'len', 'term', 'cRad', 'dbl', 'trunc', 'shardN', 'shardT', 'shardSeed', 'bLen', 'bHigh', 'bLean', 'bEdge', 'bubbles'];

/**
 * Distance from the origin to the farthest corner of the solid n·x <= d (planes as [nx,ny,nz,d]). Each face starts as
 * a square of half-side `size`, larger than the solid, and is cut by every other plane.
 */
function farthestCorner(L, size) {
  const EPS = 1e-9;                  // keeps both of two coinciding planes: each would cut the other's face away
  let far = 0;
  for (const f of L) {
    const a = Math.abs(f[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], k = dot(a, f), l = Math.sqrt(1 - k * k);
    const u = [(a[0] - k * f[0]) / l, (a[1] - k * f[1]) / l, (a[2] - k * f[2]) / l];
    const w = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    let face = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, t]) => [0, 1, 2].map(i => f[i] * f[3] + size * (s * u[i] + t * w[i])));
    for (const q of L) {
      if (q === f) continue;
      let i = 0;
      while (i < face.length && dot(q, face[i]) - q[3] <= EPS) i++;
      if (i === face.length) continue;             // most planes cut nothing off
      const cut = [];
      let A = face[face.length - 1], oa = dot(q, A) - q[3];
      for (const B of face) {
        const ob = dot(q, B) - q[3];
        if (oa <= EPS !== ob <= EPS) { const t = oa / (oa - ob); cut.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), A[2] + t * (B[2] - A[2])]); }
        if (ob <= EPS) cut.push(B);
        A = B; oa = ob;
      }
      face = cut;
      if (!face.length) break;
    }
    for (const v of face) far = Math.max(far, Math.hypot(v[0], v[1], v[2]));
  }
  return far;
}

/** Side of the cube of random values that the uneven colour of a gem and the flakes of an opal are made of; it repeats after that. */
export const SPECKS = 32;
/**
 * Those values, 0-255, four to a cell. The uneven colour takes the first; its seed is picked for how the clouds lie in a
 * jade seen from the front. The others tell the flakes apart.
 */
export const specks = () => { const first = rng(4), others = rng(11); return Uint8Array.from({ length: 4 * SPECKS ** 3 }, (_, i) => (i % 4 ? others() : first()) * 256); };

/** Planes moved so that the solid is centred, and its bounding radius. @param {Params} p */
function polyhedron(p) {
  const builder = { brilliant, step: stepCut, crystal, octa, shard, bar }[p.cut] || brilliant;
  let L = builder(p).slice(0, MAX_PLANES);
  const N = 700, ga = PI * (3 - Math.sqrt(5)), hits = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), t = ga * i, u = [Math.cos(t) * r, y, Math.sin(t) * r];
    let d = 1e9; for (const q of L) { const dn = dot(q, u); if (dn > 1e-6) d = Math.min(d, q[3] / dn); }
    hits.push([u[0] * d, u[1] * d, u[2] * d]);
  }
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const h of hits) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], h[i]); mx[i] = Math.max(mx[i], h[i]); }
  const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
  L = L.map(q => [q[0], q[1], q[2], q[3] - dot(q, c)]);
  // The shader draws nothing outside this radius, and sampled directions miss sharp tips. It also sets the picture's
  // scale, so shapes the sampled radius already holds keep it instead of the exact one.
  const sampled = Math.max(...hits.map(h => Math.hypot(h[0] - c[0], h[1] - c[1], h[2] - c[2])));
  const radius = Math.max(sampled * 1.03, farthestCorner(L, sampled * 100) * 1.001);
  return { planes: L, dome: null, radius, round: p.cut === 'bar' ? rounding(L, p) : null };
}

/**
 * Build the gem as planes [nx,ny,nz,d], centred, with its bounding radius. With `dome`, an ellipsoid whose half-axes
 * lie along x, y and z, the gem is the part of the ellipsoid inside the planes. `bubbles`: see bubblesIn().
 * `round`, of a bar only: see rounding(). The planes are those of the bar before its edges are rounded.
 * @param {Params} p
 */
export function buildGeometry(p) {
  const solid = p.cut === 'cabochon' ? { ...cabochon(p), round: null } : polyhedron(p), { planes: L, dome, radius, round } = solid;
  const bubbles = bubblesIn(solid, Math.max(0, Math.min(MAX_BUBBLES, Math.round(p.bubbles))));
  const planes = new Float32Array(MAX_PLANES * 4); L.forEach((q, i) => planes.set(q, i * 4));
  // the same planes one component per array, for the shader; the unused end is planes nothing ever meets
  const quads = [0, 1, 2, 3].map(c => Float32Array.from({ length: MAX_PLANES }, (_, i) => i < L.length ? L[i][c] : c === 3 ? 1 : 0));
  return { planes, quads, count: L.length, dome, bubbles, radius, round };
}

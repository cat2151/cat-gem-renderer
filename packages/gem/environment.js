// Environments: equirect, linear HDR, RGBA float.
/** @import { Params, SomeParams } from './params.js' */
import { D2R, dot, rng } from './geometry.js';

const PI = Math.PI;
const EW = 1024, EH = 512;
/** @type {(keyof Params)[]} */
export const ENV_KEYS = ['env', 'fill', 'rings', 'duty', 'spN', 'spSize', 'spPow', 'backI', 'seed', 'ldrBoost'];

/** @type {WeakMap<Float32Array, { d: number[], light: number[] }[]>} */
const blurred = new WeakMap();
/**
 * The environment as a few hundred lamps: the direction of each in the map's space, and its radiance × solid angle / π.
 * Kept for as long as the image's data.
 * @param {{ width: number, height: number, data: Float32Array }} img
 */
export function blurEnvironment({ width, height, data }) {
  const known = blurred.get(data);
  if (known) return known;
  const W = 32, H = 16, lamps = Array.from({ length: W * H }, () => ({ d: [0, 0, 0], light: [0, 0, 0] }));
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height * PI, share = Math.sin(v) * 2 * PI / width / height;   // solid angle / π
    for (let x = 0; x < width; x++) {
      const f = ((x + 0.5) / width - 0.5) * 2 * PI, i = (y * width + x) * 4, lamp = lamps[Math.floor(y * H / height) * W + Math.floor(x * W / width)];
      const n = [Math.sin(v) * Math.cos(f), Math.cos(v), Math.sin(v) * Math.sin(f)];
      for (let k = 0; k < 3; k++) { lamp.d[k] += n[k] * share; lamp.light[k] += data[i + k] * share; }
    }
  }
  for (const { d } of lamps) { const l = Math.hypot(...d) || 1; for (let k = 0; k < 3; k++) d[k] /= l; }
  blurred.set(data, lamps);
  return lamps;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// studio light rings around the camera axis: [inner deg, outer deg, panels, rotation, gap per side (0-0.5), strengths]
// Uneven strengths make neighbouring facets differ, which reads as sparkle instead of flat grey. The wide panels sit near
// the camera, where the gem's inside finds them; further out, where the crown's outer faces mirror them as a veil
// over the inside, they are narrow and far apart.
/** @type {[number, number, number, number, number, number[]][]} */
const STUDIO_RINGS = [
  [12, 40, 9, 0.25, 0.13, [6.4, 1.6, 4.2, 0.8, 5.4, 2.4, 1.1, 4.7, 2]],
  [46, 66, 14, 0.6, 0.31, [0.8, 0.5, 1.6, 3, 0.3, 2, 0.7, 2.4, 0.4, 1.3, 2.8, 0.6, 1.7, 0.9]],
  [76, 100, 9, 0.1, 0.38, [1.3, 0.4, 1.7, 0.6, 1, 0.2, 1.4, 0.4, 0.8]]
];
/**
 * Bare bulbs between the panels: small and far brighter than white, they are what the dispersion splits into fire.
 * The seed is picked so that no bulb crosses the large table during a twinkle, which would flash the whole face at once.
 */
const STUDIO_BULBS = { count: 56, seed: 30, power: 34, sigma: 0.55 };
/**
 * One of the large lights in a dim room, for smooth stones: a dome mirrors every light there is, so the many of the
 * studio cover it with specks. `at` is its direction, w and h half its width and height as tangents, `col` its colour,
 * `soft` the share of it that its edge takes. Where on it a point lies is told by x and y, -1 to 1 from edge to edge.
 * @typedef {{ at: number[], w: number, h: number, power: number, col: number[], soft: number,
 *   round?: boolean,       // an ellipse; otherwise a rectangle with rounded corners
 *   narrow?: number,       // its height at the left end, as a share of that at the right end
 *   slant?: number,        // how far its right end hangs lower
 *   glow?: (x: number, y: number) => number }} Lamp   how bright it is from place to place
 */
/** Colour of a light from warm (0) to daylight (1), at about the same luminance. */
const tint = u => [1.16 - 0.32 * u, 1.01 - 0.02 * u, 0.78 + 0.46 * u];
/** Brightest a little above the middle. */
const lamplit = (x, y) => 0.6 + 0.4 * Math.exp(-x * x - (y - 0.4) ** 2);
/** The light behind the stone, which makes its lower half glow. */
const BEHIND = { at: [0.1, 0.42, -1], w: 0.9, h: 0.3, power: 1, col: tint(0.35), soft: 0.8 };
const GREENISH = [0.86, 1.04, 0.88];
/** An oval light without an edge: it fades from its middle outwards, the faster the higher `fade`. @returns {Lamp} */
const oval = (at, w, h, power, fade, u = 0.7) => ({ at, w, h, power, col: tint(u), soft: 1, round: true, glow: (x, y) => Math.max(0, 1 - x * x - y * y) ** fade });
/** The two faint lights that the flakes of an opal answer to. The small bright ones beside them are for the polish of its surface. */
const OPAL_LIGHTS = [oval([-0.32, 0.86, 0.52], 1.5, 0.75, 3, 1.5, 0.55), oval([0.95, 0.25, 0.1], 0.35, 0.9, 1.6, 2, 0.9), BEHIND];
/** @type {Record<string, Lamp[]>} */
const ROOMS = {
  // The mirror images on a jade in a photograph. An evenly lit panel looks like a sticker on the stone: this one fades
  // into the stone at its left end.
  window: [
    { at: [0.06, 0.78, 0.62], w: 1.05, h: 0.55, power: 7, col: GREENISH, soft: 0.07, narrow: 0.1, slant: 0.38,
      glow: (x, y) => (0.05 + 0.95 * (0.75 * sstep(-1, 0, x) + 0.25 * sstep(-0.2, 0.7, x))) * (0.4 + 0.6 * Math.exp(-(((x - 0.4) / 0.65) ** 2) - 0.6 * (y - 0.2) ** 2)) },
    BEHIND,
    { at: [-0.75, 0.75, -0.55], w: 0.9, h: 0.6, power: 0.55, col: GREENISH, soft: 0.35, glow: () => 1 },
    { at: [0.8, -0.34, -0.2], w: 0.09, h: 0.09, power: 26, col: tint(0.6), soft: 0.6, round: true, glow: () => 1 }
  ],
  // for amber: nothing with an edge lies over the pattern inside
  haze: [oval([-0.5, 0.7, 0.62], 0.95, 1.3, 7, 4), BEHIND],
  glint: [...OPAL_LIGHTS, oval([-0.42, 0.72, 0.62], 0.2, 0.17, 24, 0.7)],
  // two thin lights that follow the edge of the stone, as on black opals in photographs
  arcs: [...OPAL_LIGHTS, oval([0.15, 1, -0.1], 0.8, 0.1, 40, 1.2), oval([0.98, 0.2, 0.05], 0.09, 0.55, 9, 1.2)]
};

/** Add a round light with a Gaussian profile (sig in radians) around the unit direction L to an equirect image. */
function addLight(a, L, sig, I, col) {
  const ph = Math.atan2(L[2], L[0]), th0 = Math.acos(L[1]), y0 = Math.max(0, Math.floor((th0 - 4 * sig) / PI * EH)), y1 = Math.min(EH - 1, Math.ceil((th0 + 4 * sig) / PI * EH));
  for (let y = y0; y <= y1; y++) {
    const th = (y + 0.5) / EH * PI, sy = Math.sin(th), cy = Math.cos(th), span = sy < 0.02 ? PI : Math.min(PI, 4 * sig / sy);
    const x0 = Math.floor(((ph - span) / (2 * PI) + 0.5) * EW), x1 = Math.min(x0 + EW - 1, Math.ceil(((ph + span) / (2 * PI) + 0.5) * EW));
    for (let xx = x0; xx <= x1; xx++) {
      const x = ((xx % EW) + EW) % EW, p2 = ((x + 0.5) / EW - 0.5) * 2 * PI;
      const d = Math.acos(Math.min(1, sy * Math.cos(p2) * L[0] + cy * L[1] + sy * Math.sin(p2) * L[2])); if (d > 4 * sig) continue;
      const w = I * Math.exp(-d * d / (2 * sig * sig)), i = (y * EW + x) * 4;
      for (let c = 0; c < 3; c++) a[i + c] += w * col[c];
    }
  }
}

/**
 * Procedural environments. Returns { width, height, data: Float32Array RGBA }.
 * @param {SomeParams} P  only the lighting params that `env` uses
 */
export function generateEnvironment(P) {
  const a = new Float32Array(EW * EH * 4), t = P.env;
  const lamps = (ROOMS[t] ?? []).map(({ at, power, round = false, narrow = 1, slant = 0, glow = lamplit, ...lamp }) => {
    const L = at.map(v => v / Math.hypot(...at)), l = Math.hypot(L[2], L[0]), u = [L[2] / l, 0, -L[0] / l];
    return { ...lamp, L, u, v: [L[1] * u[2], L[2] * u[0] - L[0] * u[2], -L[1] * u[0]], power: power * (at[2] < 0 ? P.backI : 1), corner: round ? 2 : 12, narrow, slant, glow };
  });
  const put = (i, r, g, b) => { a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = 1; };
  for (let y = 0; y < EH; y++) {
    const th = (y + 0.5) / EH * PI, dy = Math.cos(th);
    for (let x = 0; x < EW; x++) {
      const ph = ((x + 0.5) / EW - 0.5) * 2 * PI, i = (y * EW + x) * 4;
      let v = 0;
      if (t === 'rings') {
        if (dy > -0.05) { const f = (th / PI * P.rings * 2) % 1; v = f < P.duty ? 2.6 : 0.02; } else v = 0.006;
        v += 4 * sstep(0.965, 0.975, dy);
        put(i, v, v, v);
      } else if (t === 'soft') {
        const s = sstep(-0.05, 1, dy);
        if (dy >= 0) put(i, (0.55 + s) * 0.95, (0.6 + s) * 0.98, (0.7 + 1.05 * s) * 1.05);
        else { const g = 0.14 + 0.06 * (1 + dy); put(i, g * 1.05, g, g * 0.92); }
      } else if (t === 'sparkle') {
        v = 0.01 + 0.02 * Math.max(dy, 0);
        put(i, v, v, v * 1.1);
      } else if (lamps.length) {
        const s = Math.sin(th), d = [s * Math.cos(ph), dy, s * Math.sin(ph)], room = 0.02 + 0.09 * sstep(-0.7, 1, dy), rt = tint(sstep(-0.8, 0.8, dy)), c = rt.map(q => q * room);
        for (const { L, u: across, v: up, w, h, power, col, soft, corner, narrow, slant, glow } of lamps) {
          const f = dot(d, L); if (f <= 0.05) continue;
          const x = dot(d, across) / f / w, y = (dot(d, up) / f + slant * x) / (h * (narrow + (1 - narrow) * Math.min(1, Math.max(0, (x + 1) / 2))));
          const lit = power * glow(x, y) * (1 - sstep(1 - soft, 1, (Math.abs(x) ** corner + Math.abs(y) ** corner) ** (1 / corner)));
          for (let q = 0; q < 3; q++) c[q] += lit * col[q];
        }
        put(i, c[0], c[1], c[2]);
      } else { // studio: a dome of lights around the camera (+z) with gaps between them, like a jewelry light tent
        const sy = Math.sin(th), z = sy * Math.sin(ph), xx = sy * Math.cos(ph);
        const off = Math.acos(Math.max(-1, Math.min(1, z))) / D2R, b = ((Math.atan2(dy, xx) / (2 * PI)) % 1 + 1) % 1;
        // the room: dim, cool above and warm below, so the dark facets keep some colour and depth
        const room = 0.015 + 0.03 * sstep(-0.6, 1, dy), rt = tint(sstep(-0.8, 0.8, dy)), c = rt.map(q => q * room);
        for (const [lo, hi, n, rot, gap, S] of STUDIO_RINGS) {
          const u = (b * n + rot) % 1, k = Math.floor((b * n + rot) % n);
          const across = sstep(gap, gap + 0.05, u) * (1 - sstep(1 - gap - 0.05, 1 - gap, u));
          const along = sstep(lo, lo + 2, off) * (1 - sstep(hi - 2, hi, off));
          // each panel is brightest at its lamp, in one corner, and falls off across its face
          const fall = 0.18 + 0.82 * Math.exp(-3 * ((u - 0.35) ** 2 + ((off - lo) / (hi - lo) - 0.3) ** 2) / 0.6);
          const w = S[k] * across * along * fall, tc = tint(((k * 5) % n) / (n - 1));
          for (let q = 0; q < 3; q++) c[q] += w * tc[q];
        }
        // dark card above the camera: flat tables reflect it instead of a softbox. Behind the gem, a soft panel that coloured stones glow with.
        const card = 0.08 + 0.92 * sstep(0.04, 0.055, Math.abs(b - 0.25)), back = 0.8 * sstep(110, 170, off);
        put(i, c[0] * card + back, c[1] * card + back, c[2] * card + back);
      }
    }
  }
  if (P.fill > 0) for (let y = EH >> 1; y < EH; y++) {
    const dy = Math.cos((y + 0.5) / EH * PI), f = P.fill * sstep(0, -0.35, dy);
    for (let x = 0; x < EW; x++) { const i = (y * EW + x) * 4; a[i] += f; a[i + 1] += f; a[i + 2] += f * 0.98; }
  }
  if (t === 'studio') {
    const R = rng(STUDIO_BULBS.seed), n = STUDIO_BULBS.count;
    for (let k = 0; k < n; k++) { // a spiral around the camera axis keeps the bulbs apart
      const off = (14 + 86 * Math.sqrt((k + 0.5) / n)) * D2R, f = k * PI * (3 - Math.sqrt(5)) + 0.5 * R(), s = Math.sin(off);
      addLight(a, [s * Math.cos(f), s * Math.sin(f), Math.cos(off)], STUDIO_BULBS.sigma * (0.7 + 0.6 * R()) * D2R, STUDIO_BULBS.power * (0.4 + 1.2 * R()), tint(R()));
    }
  }
  if (t === 'sparkle') {
    const R = rng(P.seed);
    for (let n = 0; n < P.spN; n++) {
      const dy = -0.25 + 1.25 * R(), ph = R() * 2 * PI, s = Math.sqrt(Math.max(0, 1 - dy * dy));
      const L = [s * Math.cos(ph), dy, s * Math.sin(ph)];
      const sig = P.spSize * (0.6 + 0.8 * R()) * D2R, I = P.spPow * (12 + 40 * R()) * Math.pow(1.2 / Math.max(0.3, P.spSize), 2);
      const hue = R(), col = [1 + 0.25 * (hue < 0.33 ? 0.6 : -0.2), 1, 1 + 0.25 * (hue > 0.66 ? 0.7 : -0.2)];
      addLight(a, L, sig, I, col);
    }
    for (let y = 0; y < EH; y++) {
      const f = 0.15 * sstep(0.55, 1, Math.cos((y + 0.5) / EH * PI));
      if (f > 0) for (let x = 0; x < EW; x++) { const i = (y * EW + x) * 4; a[i] += f; a[i + 1] += f; a[i + 2] += f; }
    }
  }
  return { width: EW, height: EH, data: a };
}

/** Parse a Radiance .hdr (RGBE) file into { width, height, data: Float32Array RGBA linear }. */
export function parseHDR(buf) {
  const b = new Uint8Array(buf); let p = 0;
  const line = () => { let s = ''; while (p < b.length && b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s; };
  if (!line().startsWith('#?')) throw Error('not an HDR file');
  while (line() !== '') if (p >= b.length) throw Error('broken header');
  const m = line().match(/-Y\s+(\d+)\s+\+X\s+(\d+)/); if (!m) throw Error('unsupported orientation');
  const H = +m[1], W = +m[2], out = new Float32Array(W * H * 4), sc = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    if (W >= 8 && W < 32768 && b[p] === 2 && b[p + 1] === 2 && !(b[p + 2] & 128)) {
      p += 4;
      for (let c = 0; c < 4; c++) { let x = 0; while (x < W) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) sc[(x++) * 4 + c] = v; } else while (n--) sc[(x++) * 4 + c] = b[p++]; } }
    } else { for (let x = 0; x < W; x++) { sc.set(b.subarray(p, p + 4), x * 4); p += 4; } }
    for (let x = 0; x < W; x++) { const e = sc[x * 4 + 3], f = e ? Math.pow(2, e - 136) : 0, o = (y * W + x) * 4; out[o] = sc[x * 4] * f; out[o + 1] = sc[x * 4 + 1] * f; out[o + 2] = sc[x * 4 + 2] * f; out[o + 3] = 1; }
  }
  return { width: W, height: H, data: out };
}

/** Halve an RGBA float image until its width is at most maxW. */
export function shrinkImage(img, maxW = 2048) {
  let { width: w, height: h, data } = img;
  while (w > maxW) {
    const nw = w >> 1, nh = Math.max(1, h >> 1), o = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 4; c++) {
      let s = 0; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) s += data[(Math.min(h - 1, y * 2 + dy) * w + x * 2 + dx) * 4 + c];
      o[(y * nw + x) * 4 + c] = s / 4;
    }
    w = nw; h = nh; data = o;
  }
  return { width: w, height: h, data };
}

export const srgbToLinear = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
export const hex2lin = h => [1, 3, 5].map(i => srgbToLinear(parseInt(String(h).slice(i, i + 2), 16) / 255 || 0));

/** Convert 8-bit sRGB RGBA pixels (e.g. ImageData.data) into a linear float environment. */
export function environmentFromSRGB(width, height, rgba8) {
  const o = new Float32Array(width * height * 4);
  for (let i = 0; i < width * height; i++) { for (let c = 0; c < 3; c++) o[i * 4 + c] = srgbToLinear(rgba8[i * 4 + c] / 255); o[i * 4 + 3] = 1; }
  return { width, height, data: o, ldr: true };
}

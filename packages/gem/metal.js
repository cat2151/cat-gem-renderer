// Metals: how much of the light their surface mirrors, by the angle it meets them at.

/**
 * The index of refraction n and the extinction k of each metal by wavelength (µm), as measured, across the visible
 * range and a little beyond. `source` is where the table is from.
 * @type {Readonly<Record<string, { label: string, nk: readonly (readonly number[])[], source: string }>>}
 */
export const METALS = Object.freeze({
  // P. B. Johnson and R. W. Christy, Optical constants of the noble metals, Phys. Rev. B 6, 4370-4379 (1972)
  gold: {
    label: 'Gold',
    nk: [
      [0.3542, 1.50, 1.866], [0.3679, 1.48, 1.895], [0.3815, 1.46, 1.933], [0.3974, 1.47, 1.952], [0.4133, 1.46, 1.958], [0.4305, 1.45, 1.948],
      [0.4509, 1.38, 1.914], [0.4714, 1.31, 1.849], [0.4959, 1.04, 1.833], [0.5209, 0.62, 2.081], [0.5486, 0.43, 2.455], [0.5821, 0.29, 2.863],
      [0.6168, 0.21, 3.272], [0.6595, 0.14, 3.697], [0.7045, 0.13, 4.103], [0.7560, 0.14, 4.542]
    ],
    source: 'https://github.com/polyanskiy/refractiveindex.info-database/blob/main/database/data/main/Au/nk/Johnson.yml'
  }
});

/** The metal of these params, or null for a stone. @param {{ metal?: string }} p */
export const metalOf = p => Object.hasOwn(METALS, p.metal ?? '') ? METALS[p.metal ?? ''] : null;

/**
 * The share of unpolarised light that a metal of index n + ik mirrors when the light meets it at the cosine `c` to
 * the normal, coming through air (Fresnel's equations for an absorbing medium).
 */
export function mirrorShare(n, k, c) {
  if (c <= 0) return 1;
  const s2 = 1 - c * c, e = n * n - k * k - s2, ab = Math.sqrt(e * e + 4 * n * n * k * k), a = Math.sqrt(Math.max(0, (ab + e) / 2));
  const rs = (ab - 2 * a * c + c * c) / (ab + 2 * a * c + c * c), st = s2 / c;        // st = sin θ · tan θ
  return 0.5 * rs * (1 + (ab - 2 * a * st + st * st) / (ab + 2 * a * st + st * st));
}

const lobe = (x, m, a, b) => { const t = (x - m) / (x < m ? a : b); return Math.exp(-0.5 * t * t); };
/**
 * Linear sRGB of a monochromatic light of wavelength l (nm), by the fit to the CIE 1931 matching functions that the gem's
 * shader has too (`cie` there). The negative values stay, unlike there: a colour as deep as gold's comes out paler without them.
 */
function cie(l) {
  const X = 1.056 * lobe(l, 599.8, 37.9, 31) + 0.362 * lobe(l, 442, 16, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2);
  const Y = 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
  const Z = 1.217 * lobe(l, 437, 11.8, 36) + 0.681 * lobe(l, 459, 26, 13.8);
  return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
}

/** How many angles mirrorColours() gives the colour at. */
export const MIRROR_STEPS = 32;
/** @type {Map<string, Float32Array>} */
const known = new Map();
/**
 * The colour a metal gives to white light that it mirrors, in linear RGB, at MIRROR_STEPS cosines to the normal from 0
 * (grazing) to 1 (head-on), one after the other. White is light with as much of every wavelength from 400 to 700 nm,
 * as in the gem's shader.
 * @param {string} metal  a key of METALS
 */
export function mirrorColours(metal) {
  if (known.has(metal)) return known.get(metal);
  const { nk } = METALS[metal], out = new Float32Array(MIRROR_STEPS * 3), white = [0, 0, 0], waves = [];
  for (let l = 400; l <= 700; l += 5) {
    const um = l / 1000, i = Math.max(1, nk.findIndex(row => row[0] >= um)), [w0, n0, k0] = nk[i - 1], [w1, n1, k1] = nk[i], f = (um - w0) / (w1 - w0);
    const rgb = cie(l);
    waves.push({ n: n0 + (n1 - n0) * f, k: k0 + (k1 - k0) * f, rgb });
    for (let q = 0; q < 3; q++) white[q] += rgb[q];
  }
  for (let s = 0; s < MIRROR_STEPS; s++) for (const { n, k, rgb } of waves) {
    const share = mirrorShare(n, k, s / (MIRROR_STEPS - 1));
    for (let q = 0; q < 3; q++) out[s * 3 + q] += share * rgb[q] / white[q];
  }
  // a colour deeper than the screen's red, green and blue can mix: the nearest that they can
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, out[i]));
  known.set(metal, out);
  return out;
}

/** The colour a metal mirrors white light with head-on, as `#rrggbb` (sRGB). @param {string} metal  a key of METALS */
export const mirrorHex = metal => '#' + [...mirrorColours(metal).slice(-3)].map(v => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('');

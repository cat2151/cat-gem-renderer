// The params: their defaults, the presets built from them, and the reading of params that callers give.

const DEFAULTS = {
  // shape
  cut: 'brilliant',                 // brilliant | step | cabochon | crystal | octa | shard | bar
  table: 0.56, crown: 34.5, pav: 40.8, gird: 0.035, starD: 13, upD: 4.5, loD: 1.6, aspect: 1, square: 0, segs: 32,
  sTable: 0.55, sCrown: 44, sPav: 50, stepDA: 8, stepsC: 3, stepsP: 4, sAspect: 1.45, corner: 0.2, sGird: 0.04,
  sides: 6, len: 1.7, term: 50, cRad: 0.55, dbl: true,
  trunc: 0.12,
  // shard: a broken piece of plate glass, shardT thick, with shardN side faces placed by shardSeed
  shardN: 6, shardT: 0.35, shardSeed: 1,
  // bar: a cast bar, 1 wide at its wider face, bLen long and bHigh high: the proportions of the 250 × 70 × 35 mm that
  // the London market names for a bar of gold. Its four sides lean by bLean degrees: inwards to the top, or with a
  // negative angle to the base, as a bar lies when it has left the mould. bEdge is the radius its edges and corners
  // are rounded with.
  bLen: 3.57, bHigh: 0.5, bLean: 14, bEdge: 0.045,
  // material: disp = refractive index spread between 430.8 and 686.7 nm,
  // color = transmitted color, dens = absorption strength
  ior: 2.417, disp: 0.044, color: '#ffffff', dens: 0,
  // pleochroism of a uniaxial gem whose optical axis is the gem's up axis: `color` is the transmitted color for light
  // travelling along the axis, color2 for light travelling across it, mixed by sin² of the angle between them
  // (same dens). Empty = color, no pleochroism.
  color2: '',
  // red fluorescence (chromium): the share of the green and blue light absorbed inside the gem that comes back out as
  // deep red. Emitted evenly in all directions; the light absorbed along each stretch of a ray is taken as the
  // environment seen along that stretch. Has no effect without absorption (dens 0).
  fluor: 0,
  // silk: fine needles inside the gem that scatter light into a soft haze and sheen. The share scattered per unit of
  // path length (the gem's girdle radius is about 1); the scattered light comes from directions set by the needles,
  // which lie across the optical axis in three directions. No asterism (star).
  silk: 0,
  // milk: cloudiness. How much light is scattered, evenly in all directions, per unit of path length; 0 = clear. Unlike
  // silk, the scattered light has been all through the gem: it glows in the gem's colour, brightest where it is thin.
  milk: 0,
  // mottle: unevenness of the colour inside, 0-1: clouds and faint fibres where the gem absorbs more or less. The mean
  // stays about that of `dens`, and where they lie is fixed. Has no effect without absorption (dens 0).
  mottle: 0,
  // patch: another unevenness of the colour, 0-1: a few tones side by side in irregular patches, and small specks
  patch: 0,
  // bubbles: how many bubbles of air are inside, 0-12: round ones, and thin discs like the cracks in amber that flash as
  // it turns. Where they are is fixed.
  bubbles: 0,
  // opal: play of colour, 0-1. Flakes just under the surface each mirror one colour, bluer the more slanted the light
  // meets them. Where they lie is fixed; flakes = what they look like, a key of FLAKES in flakes.js.
  opal: 0, flakes: 'fine',
  // metal: a key of METALS in metal.js, or empty for a stone. A metal lets no light in: all of the material above is
  // without effect, and its surface mirrors the share of the light that was measured for that metal.
  // rough: how matt that surface is, 0 = a mirror; the width of the microfacets' slopes (GGX) is its square.
  // ripple: how uneven the faces of a metal are, 0-1, as a casting has them: each swells towards its middle, a bar's
  // less along its length, and has a skin of fine grains over dimples, lumps and waves, more of each in one part than
  // in another. 0 = flat and smooth.
  // wear: how much use shows on a metal, 0-1: a film that dulls it in streaks, thin everywhere and thicker in parts,
  // and fine scratches, many of them along its length. 0 = none.
  // stamp: how deep marks are stamped into the top of a bar (stamp.js), 0 = none.
  // Where the grains, the streaks, the scratches and the marks lie is fixed.
  metal: '', rough: 0.2, ripple: 0, wear: 0, stamp: 0,
  // lighting (hs = head shadow)
  env: 'studio',                    // studio | window | haze | glint | arcs | sparkle | rings | soft | custom
  envI: 1, envYaw: 0, envPitch: 0, hs: 0.9, fill: 0, rings: 7, duty: 0.35,
  spN: 90, spSize: 1.2, spPow: 1, backI: 0.9, seed: 7, ldrBoost: 6,
  // under: light that comes in through the base of the gem and turns with it, which lights up a cloudy one from inside;
  // walls: how brightly the light squares of the walls show in a gem in the `room`
  under: 0, walls: 0.07,
  // camera and quality (persp: without it every ray enters a facet at the same angle, so a facet shows one flat colour;
  // spec = wavelength bands, 1-8: one ray per band and pass, at a wavelength that moves within the band
  // from sub-pixel to sub-pixel and pass to pass, see `waveOffset` in the gem shader). Output size, supersampling
  // and passes are render()/drawToCanvas() options, not params.
  tilt: 65, yaw: 0, roll: 0, persp: true, fov: 30, pad: 0.32, bounces: 20, spec: 3,
  // depth of field, perspective only (an orthographic view has no depth to focus): dof = lens radius and
  // focus = distance of the sharp plane in front of the gem's centre (negative = behind), both as a share of the
  // gem's bounding radius. Each pass of a frame looks from another point of the lens.
  dof: 0, focus: 0,
  // effects
  exp: 1, tone: 'aces',             // aces | reinhard | clamp
  // bloomF: how much weaker each blur of the glow is than the blur half as wide before it, 0-0.9. 0 = all alike: a
  // glow as strong far from a light as near it, which lays a soft veil over the whole stone. 0.45 thins it out as the
  // light scattered inside an eye thins out with the angle from a light, and bloomI 0.4 is then about as much as an eye
  // scatters (docs/adr/0036).
  sat: 1.1, thr: 2.5, knee: 0.5, bloomI: 0.4, bloomR: 1, bloomF: 0.45,
  starI: 0.6, starN: 4, starL: 0.94, starA: 45, rain: 0.25,
  bg: 'transparent', bgCol: '#14111c', // transparent | color | env, or a key of PLACES in places.js
  // facing: how far the gem is turned where it lies on the table of a place, in degrees about the upright: 180 shows
  // its other side to the same lights. Without a table it has no effect; there `yaw` turns the gem itself.
  facing: 0,
  // mm: how large the thing is in reality, in mm: the width of the ball that just holds it. On the table of a
  // photographed place, the table, the weave of its top and the blur before and behind the thing are as large as they
  // are beside a thing of that size. 0 = not told: the place grows with the thing, whatever it is.
  mm: 0,
  // animation (a seamless loop of `frames` frames; frame i is at time i/frames; amount in degrees)
  anim: 'twinkle',                  // lights | spin | both | twinkle | sway | none
  amount: 2.5, frames: 120,
  // motion blur: the shutter, as the share of one frame's time that is exposed (0 = sharp, 1 = the whole frame),
  // centred on the frame's time. Each pass of a frame is traced at another moment of it.
  mblur: 0,
  // linger: over how many frames what was bright goes out, 0-8; 0 = at once. Without it a sparkle is there for one
  // frame, a 60th of a second, and a flash looks brightest when it lasts 50 to 100 ms (docs/adr/0034).
  // shimmer: how much each ray of the star flutters in strength and angle, 0-1, as the glare around a light does in the eye.
  linger: 0, shimmer: 0
};
export const DEFAULT_PARAMS = Object.freeze(DEFAULTS);
// DEFAULTS has a name of its own because inside Object.freeze({ ... }) every value would be its own type, and a table of 0.6 an error.
/** @typedef {typeof DEFAULTS} Params  every param, as normalizeParams() returns them */
/** @typedef {Partial<Params>} SomeParams  params as callers give them; missing keys use defaults */

export const MATERIALS = Object.freeze(/** @satisfies {Record<string, SomeParams & { label: string }>} */ ({
  diamond:    { label: 'Diamond',          ior: 2.417, disp: 0.044, color: '#ffffff', dens: 0 },
  // ruby: purplish red along the optical axis, orange red across it, with chromium's red glow. At a denser colour the
  // green and blue are absorbed on every path and the two colours look the same.
  ruby:       { label: 'Ruby',             ior: 1.77,  disp: 0.018, color: '#ff3355', dens: 0.8, color2: '#ff6a2a', fluor: 0.15 },
  sapphire:   { label: 'Sapphire',         ior: 1.77,  disp: 0.018, color: '#3a6cff', dens: 1.53 },
  emerald:    { label: 'Emerald',          ior: 1.577, disp: 0.014, color: '#22d07a', dens: 1.53 },
  amethyst:   { label: 'Amethyst',         ior: 1.544, disp: 0.013, color: '#c86cff', dens: 1.36 },
  topaz:      { label: 'Topaz',            ior: 1.62,  disp: 0.014, color: '#ffaa40', dens: 1.19 },
  citrine:    { label: 'Citrine',          ior: 1.544, disp: 0.013, color: '#ffd84a', dens: 1.02 },
  aquamarine: { label: 'Aquamarine',       ior: 1.577, disp: 0.014, color: '#7fe0ff', dens: 1.02 },
  peridot:    { label: 'Peridot',          ior: 1.66,  disp: 0.02,  color: '#b5f03a', dens: 1.19 },
  tourmaline: { label: 'Pink tourmaline',  ior: 1.624, disp: 0.017, color: '#ff7ac0', dens: 1.19 },
  garnet:     { label: 'Garnet',           ior: 1.79,  disp: 0.027, color: '#d0142e', dens: 1.7 },
  phosphophyllite: { label: 'Phosphophyllite', ior: 1.61, disp: 0.013, color: '#8fe8d0', dens: 1 },   // disp is a guess: no source gives one
  sphalerite: { label: 'Sphalerite',       ior: 2.37,  disp: 0.156, color: '#ffb040', dens: 0.6 },
  demantoid:  { label: 'Demantoid',        ior: 1.888, disp: 0.057, color: '#8fe860', dens: 0.7 },
  // drawn without its strong double refraction, which doubles the back edges of the real stone
  zircon:     { label: 'Blue zircon',      ior: 1.95,  disp: 0.039, color: '#58c4f0', dens: 1 },
  // jadeite; disp is a guess: no source gives one
  jade:       { label: 'Jade',             ior: 1.66,  disp: 0.013, color: '#0c9a14', dens: 1.1, milk: 2.4, mottle: 0.5 },
  // Baltic amber; disp is a guess: no source gives one
  amber:      { label: 'Amber',            ior: 1.54,  disp: 0.013, color: '#d88018', dens: 1.8, milk: 2, patch: 0.12 },
  // white precious opal; disp is a guess: no source gives one
  opal:       { label: 'Opal',             ior: 1.45,  disp: 0.01,  color: '#e9ecef', dens: 0.5, milk: 5, opal: 0.7 },
  blackOpal:  { label: 'Black opal',       ior: 1.45,  disp: 0.01,  color: '#73849a', dens: 2, milk: 6, opal: 0.9, flakes: 'flame' }
}));

/** Things of metal that are chosen and shown as the gems are: the params that make each. */
export const METALWORK = Object.freeze(/** @satisfies {Record<string, SomeParams & { label: string }>} */ ({
  goldBar: { label: 'Gold bar', metal: 'gold', cut: 'bar', rough: 0.14, ripple: 0.5, wear: 0.5, stamp: 0.6 }
}));
/** All there is to choose: the gems, then the things of metal. @type {Readonly<Record<string, SomeParams & { label: string }>>} */
export const SUBJECTS = Object.freeze({ ...MATERIALS, ...METALWORK });

const OVAL = { aspect: 1.2 };
/** The cut each gem is usually seen in, and the light that suits it; the others keep the default round brilliant in the studio. */
export const GEM_CUT = Object.freeze(/** @satisfies {Record<string, SomeParams>} */ ({
  ruby: OVAL, sapphire: OVAL, amethyst: OVAL, peridot: OVAL, phosphophyllite: OVAL, demantoid: OVAL, topaz: { aspect: 1.35 },
  emerald: { cut: 'step' }, aquamarine: { cut: 'step', sAspect: 1.6 }, tourmaline: { cut: 'step', sAspect: 1.9 },
  jade: { cut: 'cabochon', aspect: 1.3, env: 'window' }, amber: { cut: 'cabochon', aspect: 1.3, env: 'haze', backI: 0.6, exp: 1.7 },
  // without star and bloom: the flakes mirror the small lights so brightly that stars and coloured haze would leave the stone
  opal: { cut: 'cabochon', aspect: 1.33, env: 'glint', exp: 1.15, starI: 0, bloomI: 0 },
  blackOpal: { cut: 'cabochon', aspect: 1.33, env: 'arcs', backI: 0.3, exp: 1.6, starI: 0, bloomI: 0 }
}));

/**
 * Default amount of motion for each animation mode, in degrees. Twinkle stays small: through the pavilion the large
 * table sees only a few directions of the studio dome, so a larger sway carries them across panel edges and the whole
 * table brightens at once, while the small crown facets sparkle about as much at 2.5° as at 5°.
 */
export const ANIM_AMOUNT = Object.freeze({ lights: 360, spin: 360, both: 360, twinkle: 2.5, sway: 3, none: 0 });
/** Default loop length for each animation mode, meant for 60 frames a second. A full turn at 240 frames moves 1.5° a frame; in larger steps the facets swap their whole pattern from one frame to the next and flicker. */
export const ANIM_FRAMES = Object.freeze({ lights: 240, spin: 240, both: 240, twinkle: 120, sway: 120, none: 1 });
const ANIM_DEFAULTS = { amount: ANIM_AMOUNT, frames: ANIM_FRAMES };

/**
 * Fill missing keys from the defaults and coerce types. Unknown keys are dropped.
 * A missing `amount` or `frames` takes the default of the params' `anim` (ANIM_AMOUNT / ANIM_FRAMES).
 * @param {SomeParams} [p]
 */
export function normalizeParams(p = {}) {
  const out = /** @type {Params} */ ({}), anim = String(p.anim ?? DEFAULT_PARAMS.anim);
  for (const [k, d] of Object.entries(DEFAULT_PARAMS)) {
    const v = p[k];
    if (v === undefined || v === null) out[k] = ANIM_DEFAULTS[k]?.[anim] ?? d;
    else if (typeof d === 'number') out[k] = Number.isFinite(+v) ? +v : d;
    else if (typeof d === 'boolean') out[k] = v === true || v === 'true' || v === 1;
    else out[k] = String(v);
  }
  return out;
}

// The ways to show each gem: a place, a light, an angle, a motion and effects that go together, chosen as one.
import { DEFAULT_PARAMS, SUBJECTS, GEM_CUT, GEM_PLACE, viewIn } from '../gem/gem-renderer.js';
/** @import { SomeParams } from '../gem/params.js' */

/** The params of a gem, or of a thing of metal, as it usually comes. @param {string} gem  a key of SUBJECTS */
export const usual = gem => { const { label, ...material } = SUBJECTS[gem]; return { ...DEFAULT_PARAMS, ...material, ...GEM_CUT[gem], ...GEM_PLACE[gem] }; };

/** Another place than the usual one, with a `facing` of its own: which way a gem lies best depends on where the lights are. */
const place = (bg, facing = 0) => ({ bg, envI: 1, ...viewIn(bg), facing });
/** Afloat in the dark, seen aslant: from right above the facets are all alike. In a room with more light the table mirrors it and pales. */
const afloat = more => ({ bg: 'room', walls: 0.03, tilt: 66, yaw: 0, envI: 1, hs: 0.95, anim: 'sway', amount: 14, frames: 360, bloomI: 0.24, rain: 0, ...more });
/**
 * Wide lamps, which show the gem's own colour: small ones would split into others. The `seed` of each gem is one with
 * which the table mirrors hardly any lamp; as white dots there they would look unlike a real stone.
 */
const lamps = (seed, more) => afloat({ env: 'sparkle', spN: 90, seed, spSize: 4, spPow: 0.2, exp: 1.6, starI: 0.2, ...more });
/** Thin bright lines on black: facets flash one by one, and split the lines' edges into a rainbow where the gem disperses enough. */
const lines = more => afloat({ env: 'rings', rings: 9, duty: 0.12, tilt: 60, exp: 1.7, starI: 0.3, rain: 0.3, ...more });

/**
 * What a way changes of `usual`, after the place the gem usually comes in. A cut stone keeps in every way what `usual`
 * gives its sparkles: they go out slowly, and the rays flutter (GEM_PLACE).
 * @type {Readonly<Record<string, Readonly<Record<string, SomeParams>>>>}
 */
const MORE = Object.freeze({
  diamond: {
    salon: place('salon', 160), garden: place('garden', 155),
    fire: lines({ hs: 0.9, exp: 1.6, starI: 0.35, starN: 6, rain: 0.5, sat: 1.3 }),
    white: afloat({ walls: 0.15, tilt: 52, env: 'studio', envI: 1.3, hs: 0.9, starI: 0.8, bloomI: 0.4, rain: 0.05, sat: 0.9 })
  },
  ruby: {
    garden: place('garden'),
    glow: lamps(76, { spSize: 1.2, spPow: 0.85, exp: 1.5, starI: 0.25, rain: 0.1 }),
    deep: lines({ exp: 1.9, bloomI: 0.3, rain: 0.1 })
  },
  sapphire: { garden: place('garden'), deepBlue: lamps(28) },
  emerald: {
    garden: place('garden'),
    deepGreen: lamps(57, { spN: 60, spPow: 0.3, exp: 1.7, amount: 12, starI: 0.25 }),
    clearGreen: lamps(1, { under: 0.25, exp: 2.4, amount: 12, starI: 0.25 })
  },
  amethyst: { cabinet: place('cabinet', 115), clearViolet: lamps(1), glitterViolet: lines() },
  topaz: { garden: place('garden'), sunset: lamps(1), glowOrange: lines() },
  citrine: { garden: place('garden'), honey: lamps(1), glitterGold: lines() },
  aquamarine: { clearWater: lamps(4), deepSea: lines() },
  peridot: { garden: place('garden'), youngLeaf: lamps(4) },
  tourmaline: { garden: place('garden'), vividPink: lamps(8) },
  garnet: { deep: lamps(28, { exp: 2.4 }) },
  phosphophyllite: { garden: place('garden'), clearTeal: lamps(4) },
  sphalerite: { garden: place('garden', 150), glowOrange: lamps(28), fire: lines() },
  demantoid: { cabinet: place('cabinet', 180), vividGreen: lamps(28), fire: lines() },
  zircon: { garden: place('garden'), clearBlue: lamps(28), glitterBlue: lines() },
  // The round stones keep the lights made for them, in which photographs of real ones were matched.
  jade: { garden: place('garden'), mellowGreen: { ...viewIn('room'), bg: 'room', walls: 0.1, tilt: 62, anim: 'sway', amount: 14, frames: 360 } },
  amber: { salon: place('salon'), clearAmber: { ...viewIn('room'), bg: 'room', walls: 0.1, tilt: 62, anim: 'sway', amount: 14, frames: 360 } },
  // The opals have none: in the lights made for them another angle or motion looks the same.
  // The bar has no garden: it mirrors a sky brighter than the screen's white and pales to it. In the other place it is
  // seen from the height it usually is (GEM_PLACE). A face that mirrors the window there is several times as bright as
  // the screen's white: a glow as strong far from the light as near it (`bloomF` 0) swells such a face into a ball of
  // light (docs/adr/0036). In `flowing` nothing
  // in the room moves but the one who looks: the head goes a little to the sides and up and down, as before a thing
  // that lies on a table, and a lamp of the room that the top of the bar mirrors comes over it and leaves again. How
  // the picture on a surface moves tells the eye whether the surface shines, more than a still picture does
  // (docs/adr/0034). The top mirrors that lamp only to the side from which the marks stand on their heads, so the bar
  // is turned round where it lies (`facing`).
  goldBar: {
    salon: { ...place('salon'), tilt: GEM_PLACE.goldBar.tilt },
    flowing: { yaw: 132, facing: 180, anim: 'sway', amount: 10, frames: 480 }
  }
});

/** The ways to show a gem by their names, the usual one first, then the other places, then the rest. Each holds all its params. */
export const showsOf = gem => ({ [String(GEM_PLACE[gem].bg)]: usual(gem), ...Object.fromEntries(Object.entries(MORE[gem] ?? {}).map(([name, more]) => [name, { ...usual(gem), ...more }])) });

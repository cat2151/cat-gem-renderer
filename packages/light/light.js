// The light of a kaleidoscope: a frosted plate at the far end of the tube, lit from behind, and small
// bright lights all around that make the stones glitter. One module makes both what the plate looks
// like (the object cell's back) and what the stones see (the core's 'custom' environment), so the two
// stay one light. Pure functions: no DOM, importable from Node.
//
// Glass is drawn in two parts, so it has two lights of its own: gathered() for what it lets through of the
// plate and the stones behind it, glints() for what it adds.
//
// A jeweller's shop's lights, around the viewer, can be added to the gems': gems sparkle in them, while glass looks best in the
// light that comes through it.
//
// Core coordinates: the viewer looks along −z, the plate is toward −z, +y is up.
import { generateEnvironment } from '../gem/gem-renderer.js';

const PI = Math.PI;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Default knobs: softness 0..1 (how widely the plate spreads the light behind it), backlight (the plate's brightness), sparkle (the small lights') and jewelry (a jeweller's shop's). */
export const LIGHT = Object.freeze({ softness: 0.5, backlight: 1, sparkle: 0, jewelry: 0 });

const TINT = [1, 0.975, 0.94];                     // daylight through slightly warm frosted glass
const PLATE = 1.6;                                 // the plate's radiance at its centre: nearly white once toned
/** The small lights at sparkle 1. `fill` lights the stones a little from below, where there are none. */
const LIGHTS = { env: 'sparkle', spN: 110, spSize: 1.1, spPow: 0.5, fill: 0.1, seed: 7 };

// A less soft plate scatters forward: bright straight behind, darker toward the tube's wall.
const falloff = softness => 0.45 * (1 - softness);
const lobe = softness => 1 + 7 * (1 - softness);

/**
 * The plate as seen through the tube: an image of the square [-1,1]² in cell coordinates, top row
 * first, RGBA float in linear light, opaque.
 */
export function diffuser({ softness = LIGHT.softness, backlight = LIGHT.backlight, size = 512 } = {}) {
  const data = new Float32Array(size * size * 4), a = falloff(softness);
  for (let row = 0; row < size; row++) {
    const y = 1 - (row + 0.5) / size * 2;
    for (let col = 0; col < size; col++) {
      const x = (col + 0.5) / size * 2 - 1, r2 = Math.min(1, x * x + y * y), i = (row * size + col) * 4;
      const v = backlight * PLATE * (1 - a * r2);
      for (let c = 0; c < 3; c++) data[i + c] = v * TINT[c];
      data[i + 3] = 1;
    }
  }
  return { width: size, height: size, data };
}

/**
 * How the light of an old lamp varies over the tube's cross-section, in the form of diffuser(): a factor for each place and colour.
 * Bright and warm around a spot off the centre, dim and brown far from it, with a few cooler and warmer patches.
 */
export function unevenness(size = 128) {
  const data = new Float32Array(size * size * 4);
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    const x = (col + 0.5) / size * 2 - 1, y = 1 - (row + 0.5) / size * 2, i = (row * size + col) * 4;
    const near = Math.exp(-((x - 0.12) ** 2 + (y + 0.38) ** 2) / 0.17), warm = Math.sin(4.1 * x + 5.3 * y + 0.7), dim = Math.sin(6.7 * x - 7.9 * y + 4);
    const v = (0.09 + 1.2 * near) * (1 + 0.3 * dim), brown = 0.6 * (1 - near) + 0.5 * warm;
    data.set([v * (1 + 0.12 * brown), v, v * (0.92 - 0.35 * brown), 1], i);
  }
  return { width: size, height: size, data };
}

// The plate at backlight 1: itself behind (−z), a faint light on the tube's wall around it, the viewer's dark side in front (+z).
function plate(softness, width, height) {
  const data = new Float32Array(width * height * 4), m = lobe(softness);
  for (let row = 0; row < height; row++) {
    const s = Math.sin((row + 0.5) / height * PI);
    for (let col = 0; col < width; col++) {
      const back = -s * Math.sin(((col + 0.5) / width - 0.5) * 2 * PI), i = (row * width + col) * 4;
      const v = PLATE * Math.max(back, 0) ** m * sstep(0, 0.15, back), around = back > 0 ? 0.08 : 0.005;
      for (let c = 0; c < 3; c++) data[i + c] = v * TINT[c] + around;
    }
  }
  return data;
}

// Where the jeweller's lights end, as an angle from the viewer's axis (degrees): before the soft panel behind the stone.
const LAST_LAMP = 104;
/** About the radiance of the shop's dim room, which keeps the facets that see no lamp from turning black. */
const ROOM = 0.03;
let shop = null;
/**
 * The jeweller's shop at jewelry 1: the core's own, but with the dim room in place of the panel behind the stone. What shines from there is
 * the plate, by its own knob; through a clear gem the panel is one flat pale grey that hides the facets.
 */
function jeweller() {
  if (shop) return shop;
  const made = generateEnvironment({ env: 'studio' }), { width, height, data } = made, end = Math.cos(LAST_LAMP * PI / 180);
  for (let row = 0; row < height; row++) {
    const s = Math.sin((row + 0.5) / height * PI);
    for (let col = 0; col < width; col++) {
      if (s * Math.sin(((col + 0.5) / width - 0.5) * 2 * PI) > end) continue;
      const i = (row * width + col) * 4;
      for (let c = i; c < i + 3; c++) data[c] = Math.min(data[c], ROOM);
    }
  }
  return shop = made;
}

let lights = null, last = null;   // both take long to make next to mixing them, which happens at every move of a knob
/** What a stone sees, for the core's `setEnvironment` (equirect, linear RGBA float; use with `env: 'custom'`): the plate, the small lights and the jeweller's, each times its knob. */
export function environment({ softness = LIGHT.softness, backlight = LIGHT.backlight, sparkle = LIGHT.sparkle, jewelry = LIGHT.jewelry } = {}) {
  lights ??= generateEnvironment(LIGHTS);
  const { width, height } = lights;
  if (last?.softness !== softness) last = { softness, data: plate(softness, width, height) };
  const data = new Float32Array(width * height * 4);
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 1 : backlight * last.data[i] + sparkle * lights.data[i];
  if (jewelry > 0) { const more = jeweller().data; for (let i = 0; i < data.length; i++) if (i % 4 < 3) data[i] += jewelry * more[i]; }
  return { width, height, data };
}

// The mean radiance over all directions.
function mean({ width, height, data }) {
  let sum = 0;
  for (let row = 0; row < height; row++) {
    let line = 0;
    for (let i = row * width * 4; i < (row + 1) * width * 4; i += 4) line += data[i] + data[i + 1] + data[i + 2];
    sum += line * Math.sin((row + 0.5) / height * PI);
  }
  return sum * PI / (6 * width * height);
}

// Large enough for a glint and not a speck, and small enough that the flat back of a dome does not mirror one all over and turn white.
const DOME_LIGHTS = { ...LIGHTS, spN: 9, spSize: 5, spPow: 1, fill: 0 };
let few = null;
/**
 * What a gem with a dome and no play of colour sees, in the form of environment(): the plate, and as much light as the small lights and the jeweller's give,
 * but from a few larger lamps. A dome mirrors every light there is, so the many small ones would cover it with white specks.
 */
export function smoothed({ backlight = LIGHT.backlight, sparkle = LIGHT.sparkle, jewelry = LIGHT.jewelry } = {}) {
  const { width, height, data } = environment({ backlight, sparkle: 0, jewelry: 0 });
  if (!few) { const image = generateEnvironment(DOME_LIGHTS), all = mean(image); few = { image, small: mean(lights) / all, shop: mean(jeweller()) / all }; }
  const gain = sparkle * few.small + jewelry * few.shop, more = few.image.data;
  if (gain > 0) for (let i = 0; i < data.length; i++) if (i % 4 < 3) data[i] += gain * more[i];
  return { width, height, data };
}

// Smaller and more than the gems' lights: the flat face of a shard shows each as it is, and a large one looks like a white blot.
const GLINTS = { ...LIGHTS, spN: 160, spSize: 0.5, spPow: 1 };
let small = null;
/** The small lights as glass sees them at sparkle 1, in the form of environment(), always the same object. The plate is not among them: it is seen through the glass. */
export const glints = () => small ??= generateEnvironment(GLINTS);

/** How far the light glass gathers from the sides sways around 1, and how much of it the viewer's side lacks. */
const SWAY = 0.8, FRONT = 0.4;
// Patches from -1 to 1 with rather sharp borders: where the light changes slowly, dispersion parts no colours.
const patches = (x, y) => Math.tanh(3 * Math.sin(20 * x + 12 * y + 1) * Math.cos(16 * y - 8 * x));
/**
 * How much light glass gathers from each direction, in the form of environment(): 1 from straight behind, so a flat
 * pane shows what lies behind it as bright as it is, and bright and dim patches to the sides. In a light that is the
 * same all around, every facet of a colour would have one flat shade, like coloured paper.
 */
export function gathered() {
  const width = 256, height = 128, data = new Float32Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const th = (row + 0.5) / height * PI, s = Math.sin(th), y = Math.cos(th);
    for (let col = 0; col < width; col++) {
      const ph = ((col + 0.5) / width - 0.5) * 2 * PI, x = s * Math.cos(ph), z = s * Math.sin(ph), i = (row * width + col) * 4;
      data.fill((1 + SWAY * sstep(0, 0.6, 1 + z) * patches(x, y)) * (1 - FRONT * sstep(0.2, 0.9, z)), i, i + 3);
      data[i + 3] = 1;
    }
  }
  return { width, height, data };
}

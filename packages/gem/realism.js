// What the real stones measure, to tell which parts of a params object are not real.

import { MATERIALS, METALWORK, metalOf, normalizeParams, absorption, buildGeometry } from './gem-renderer.js';
import { ACCURACY } from './accuracy.js';
import { flakesOf } from './flakes.js';
/** @import { Params, SomeParams } from './gem-renderer.js' */

const LIBRE = 'https://geo.libretexts.org/Bookshelves/Geology/Gemology/07%3A_Optical_Properties_of_Gemstones/7.16%3A_Dispersion';
const SMITH = 'https://www.gutenberg.org/files/60990/60990-h/60990-h.htm';   // Herbert Smith, Gem-Stones (3rd ed., 1919), tables II-IV
const GEMSELECT = 'https://www.gemselect.com/gem-info/dispersion-chart.php';
const IGS_INDEX = 'https://www.gemsociety.org/article/table-refractive-index-double-refraction-gems/';
const IGS_DEMANTOID = 'https://www.gemsociety.org/article/demantoid/';
const igs = gem => `https://www.gemsociety.org/article/${gem}-jewelry-and-gemstone-information/`;
const gia = gem => `https://www.gia.edu/${gem}`;
const wiki = page => `https://en.wikipedia.org/wiki/${page}`;
const measured = path => `https://github.com/polyanskiy/refractiveindex.info-database/blob/main/database/data/${path}.yml`;
/** The Good Delivery Rules of the London Bullion Market Association: the sizes of a bar of gold, the slope of its sides, what marks it bears and where. */
export const RULES = 'https://www.lbma.org.uk/publications/good-delivery-rules/technical-specifications';

// the low end is that of Mexican opal; every body colour is named
const OPAL = {
  ior: [1.37, 1.47], disp: null, typical: { ior: 1.45 }, color: null,
  sources: { ior: [igs('opal'), wiki('Opal'), gia('opal')], color: [] }
};

// ior, disp: [lowest, highest] value the sources give, for any direction in a doubly refracting stone. disp is the
// spread between 430.8 and 686.7 nm, as in MATERIALS; many sources print the C-F spread instead, roughly half of it.
// disp null = no source gives a number, so the dispersion is not compared.
// typical: the value a setting outside the range is compared with.
// color: hues = the arc of HSV hues, in degrees from the first clockwise to the second, that the name can carry, with
// the doubtful ones included; under the saturation `pale`, any hue can. null = the name does not limit the colour.
export const REAL_STONES = Object.freeze({
  diamond: {
    ior: [2.417, 2.42], disp: [0.044, 0.044], typical: { ior: 2.417, disp: 0.044 }, color: null,
    sources: { ior: [SMITH, IGS_INDEX, gia('diamond'), measured('main/C/nk/Peter')], disp: [SMITH, LIBRE, measured('main/C/nk/Peter')], color: [] }
  },
  ruby: {
    ior: [1.757, 1.779], disp: [0.018, 0.018], typical: { ior: 1.77, disp: 0.018 }, color: { hues: [300, 40], pale: 0 },
    sources: { ior: [SMITH, igs('ruby'), gia('ruby'), measured('main/Al2O3/nk/Malitson-o')], disp: [SMITH, igs('ruby'), measured('main/Al2O3/nk/Malitson-o')], color: [igs('ruby'), wiki('Ruby')] }
  },
  // only red is ruled out: a red corundum is a ruby, but where pink ends and red begins is disputed
  sapphire: {
    ior: [1.757, 1.779], disp: [0.018, 0.018], typical: { ior: 1.77, disp: 0.018 }, color: { hues: [15, 345], pale: 0.5 },
    sources: { ior: [SMITH, igs('sapphire'), gia('sapphire'), measured('main/Al2O3/nk/Malitson-o')], disp: [SMITH, igs('sapphire'), measured('main/Al2O3/nk/Malitson-o')], color: [igs('sapphire'), gia('sapphire')] }
  },
  emerald: {
    ior: [1.564, 1.602], disp: [0.014, 0.014], typical: { ior: 1.577, disp: 0.014 }, color: { hues: [75, 195], pale: 0 },
    sources: { ior: [wiki('Emerald'), IGS_INDEX, gia('emerald')], disp: [SMITH, igs('emerald')], color: [igs('emerald'), gia('emerald')] }
  },
  amethyst: {
    ior: [1.543, 1.554], disp: [0.013, 0.013], typical: { ior: 1.544, disp: 0.013 }, color: { hues: [250, 335], pale: 0 },
    sources: { ior: [SMITH, wiki('Quartz'), gia('amethyst'), measured('main/SiO2/nk/Ghosh-o')], disp: [SMITH, igs('amethyst'), measured('main/SiO2/nk/Ghosh-o')], color: [igs('amethyst'), wiki('Amethyst')] }
  },
  topaz: {
    ior: [1.606, 1.649], disp: [0.014, 0.014], typical: { ior: 1.62, disp: 0.014 }, color: null,
    sources: { ior: [SMITH, igs('topaz'), gia('topaz'), wiki('Topaz')], disp: [SMITH, igs('topaz')], color: [] }
  },
  citrine: {
    ior: [1.543, 1.554], disp: [0.013, 0.013], typical: { ior: 1.544, disp: 0.013 }, color: { hues: [5, 80], pale: 0 },
    sources: { ior: [SMITH, wiki('Quartz'), gia('citrine'), measured('main/SiO2/nk/Ghosh-o')], disp: [SMITH, GEMSELECT, measured('main/SiO2/nk/Ghosh-o')], color: [gia('citrine'), wiki('Citrine')] }
  },
  aquamarine: {
    ior: [1.564, 1.596], disp: [0.014, 0.014], typical: { ior: 1.577, disp: 0.014 }, color: { hues: [120, 255], pale: 0.05 },
    sources: { ior: [IGS_INDEX, igs('aquamarine'), gia('aquamarine')], disp: [SMITH, igs('aquamarine')], color: [igs('aquamarine'), gia('aquamarine')] }
  },
  peridot: {
    ior: [1.64, 1.703], disp: [0.02, 0.02], typical: { ior: 1.66, disp: 0.02 }, color: { hues: [25, 165], pale: 0.05 },
    sources: { ior: [SMITH, IGS_INDEX, gia('peridot'), wiki('Peridot')], disp: [SMITH, igs('peridot')], color: [igs('peridot'), wiki('Peridot')] }
  },
  // the index is that of elbaite, the species pink tourmalines usually belong to
  tourmaline: {
    ior: [1.603, 1.655], disp: [0.017, 0.017], typical: { ior: 1.624, disp: 0.017 }, color: { hues: [280, 30], pale: 0 },
    sources: { ior: [SMITH, igs('tourmaline'), gia('tourmaline')], disp: [SMITH, igs('tourmaline')], color: [igs('tourmaline'), wiki('Tourmaline')] }
  },
  // the red garnets, pyrope to almandine; the sources disagree on which of the two disperses more
  garnet: {
    ior: [1.714, 1.82], disp: [0.022, 0.027], typical: { ior: 1.79, disp: 0.027 }, color: { hues: [280, 35], pale: 0 },
    sources: { ior: [SMITH, IGS_INDEX, wiki('Pyrope'), wiki('Almandine')], disp: [SMITH, LIBRE, wiki('Almandine')], color: [SMITH, wiki('Almandine')] }
  },
  phosphophyllite: {
    ior: [1.595, 1.621], disp: null, typical: { ior: 1.61 }, color: { hues: [90, 220], pale: 0.05 },
    sources: { ior: [igs('phosphophyllite'), wiki('Phosphophyllite')], color: [igs('phosphophyllite'), wiki('Phosphophyllite')] }
  },
  sphalerite: {
    ior: [2.37, 2.5], disp: [0.156, 0.156], typical: { ior: 2.37, disp: 0.156 }, color: null,
    sources: { ior: [igs('sphalerite'), wiki('Sphalerite')], disp: [igs('sphalerite'), GEMSELECT, LIBRE], color: [] }
  },
  demantoid: {
    ior: [1.88, 1.889], disp: [0.057, 0.057], typical: { ior: 1.888, disp: 0.057 }, color: { hues: [55, 170], pale: 0 },
    sources: { ior: [SMITH, IGS_DEMANTOID, wiki('Demantoid')], disp: [SMITH, IGS_DEMANTOID, wiki('Demantoid'), GEMSELECT, LIBRE], color: [IGS_DEMANTOID, wiki('Demantoid')] }
  },
  // the index is that of the high type; the colours are those of the blue stones only, as the label says
  zircon: {
    ior: [1.92, 2.015], disp: [0.039, 0.039], typical: { ior: 1.95, disp: 0.039 }, color: { hues: [165, 255], pale: 0 },
    sources: { ior: [igs('zircon'), gia('zircon'), wiki('Zircon')], disp: [igs('zircon'), GEMSELECT, LIBRE], color: [gia('zircon'), wiki('Zircon')] }
  },
  // jadeite, not nephrite, the other jade; it comes in every colour
  jade: {
    ior: [1.64, 1.693], disp: null, typical: { ior: 1.66 }, color: null,
    sources: { ior: [igs('jadeite'), wiki('Jadeite'), gia('jade')], color: [] }
  },
  // yellow to brown as a rule, but white, red, green, blue and violet amber are named too
  amber: {
    ior: [1.539, 1.545], disp: null, typical: { ior: 1.54 }, color: null,
    sources: { ior: [igs('amber'), IGS_INDEX, gia('amber')], color: [] }
  },
  opal: OPAL, blackOpal: OPAL
});

const COLORLESS = 0.05;   // HSV saturation under which a hue no longer names a colour
const BLACK = 0.15;       // HSV value under which any dark stone looks the same

// False only when a stone of that name clearly cannot have the colour; doubtful colours are true.
export function colorFits(gem, hex) {
  const range = REAL_STONES[gem].color;
  if (!range) return true;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b), c = v - Math.min(r, g, b), s = v && c / v;
  if (v < BLACK || s < range.pale) return true;
  if (s < COLORLESS) return false;
  const hue = 60 * (v === r ? ((g - b) / c + 6) % 6 : v === g ? (b - r) / c + 2 : (r - g) / c + 4);
  const [from, to] = range.hues;
  return from <= to ? hue >= from && hue <= to : hue >= from || hue <= to;
}

/* ------------------------------------------------------------ judging a params object */

const SHAPE = ['cut', 'table', 'crown', 'pav', 'gird', 'starD', 'upD', 'loD', 'aspect', 'square', 'segs', 'sTable', 'sCrown', 'sPav', 'stepDA', 'stepsC', 'stepsP', 'sAspect', 'corner', 'sGird', 'sides', 'len', 'term', 'cRad', 'dbl', 'trunc', 'shardN', 'shardT', 'shardSeed', 'bLen', 'bHigh', 'bLean', 'bEdge', 'bubbles'];

// Where each param is reported. `none` never shows in stone, cameraEffects or altered; the shape, silk, milk, mottle, patch and bounces still
// count for the accuracy. ior and disp off the real value are listed in altered too. Of the shape, only the slope of a
// bar's sides is reported: it tells which face the marks are on.
export const PARAM_GROUPS = Object.freeze({
  stone: ['ior', 'disp', 'color', 'color2', 'dens', 'fluor', 'metal'],
  cameraEffects: ['starI', 'starN', 'starL', 'starA', 'rain', 'shimmer', 'bloomI', 'bloomR', 'bloomF', 'thr', 'knee', 'linger', 'dof', 'focus', 'mblur'],
  altered: ['sat', 'spec', 'opal', 'flakes', 'under', 'bLean', 'stamp'],
  none: [...SHAPE.filter(k => k !== 'bLean'), 'silk', 'milk', 'mottle', 'patch', 'bounces', 'rough', 'ripple', 'wear',
    'env', 'envI', 'envYaw', 'envPitch', 'hs', 'fill', 'rings', 'duty', 'spN', 'spSize', 'spPow', 'backI', 'seed', 'ldrBoost', 'walls',
    'tilt', 'yaw', 'roll', 'persp', 'fov', 'pad', 'exp', 'tone', 'bg', 'bgCol', 'facing', 'mm', 'anim', 'amount', 'frames']
});

// Largest color difference still called close. Not the FLIP mean: it puts a diamond that looks the same as the
// reference further off than an amethyst of a visibly different color.
const DELTA_E_LIMIT = 2;
const VALUES = { ior: 'IOR', disp: 'Dispersion' };
const COLOR_CHANGED = 'Color changed from the example';

/**
 * The stone whose material the params have exactly, or the thing of metal whose metal and shape they have, or null.
 * @param {SomeParams} p
 */
export const gemOf = p => (metalOf(p) ? Object.keys(METALWORK).find(k => METALWORK[k].metal === p.metal && METALWORK[k].cut === p.cut)
  : Object.keys(MATERIALS).find(k => ['ior', 'disp', 'color', 'dens'].every(q => MATERIALS[k][q] === p[q]))) ?? null;
const nameOf = gem => MATERIALS[gem].label.toLowerCase();

// two decimals, or as many as it takes to not read as 1× or 0× when it is neither
function times(r) {
  let d = 2, n = +r.toFixed(d);
  while (d < 15 && ((n === 1 && r !== 1) || (n === 0 && r !== 0))) n = +r.toFixed(++d);
  return `${n}×`;
}

/**
 * What the picture gets from the colour params. Equal for settings that differ only in params without effect.
 * @param {Params} p
 */
function tint(p) {
  const { along, across } = absorption(p), glow = [...along, ...across].some(a => a > 0) ? Math.max(0, p.fluor) : 0;
  return { twoTone: String(along) !== String(across), glows: glow > 0, key: JSON.stringify([along, across, glow]) };
}

/**
 * Text per colour param whose own change from the example shows in the picture.
 * @param {Params} p
 * @param {string} gem
 */
function colorMarks(p, gem) {
  const example = normalizeParams(MATERIALS[gem]), now = tint(p).key, marks = {};
  for (const k of ['color', 'color2', 'dens', 'fluor']) {
    if (tint({ ...p, [k]: example[k] }).key === now) continue;
    const seen = k === 'dens' ? (p.dens > 0 ? '' : '#ffffff') : k === 'fluor' ? '' : p[k];   // without density any colour is clear
    marks[k] = seen && !colorFits(gem, seen) ? `⚠ Not ${/^[aeiou]/.test(nameOf(gem)) ? 'an' : 'a'} ${nameOf(gem)} color` : COLOR_CHANGED;
  }
  return marks;
}

/**
 * The index and dispersion outside the real range: [{ key, ratio, text, detail }].
 * @param {Params} p
 * @param {string} gem
 */
function unrealValues(p, gem) {
  const real = REAL_STONES[gem];
  return Object.entries(VALUES).filter(([k]) => real[k] && (p[k] < real[k][0] || p[k] > real[k][1])).map(([k, label]) => {
    const ratio = times(p[k] / real.typical[k]);
    return { key: k, ratio, text: `${label} ${ratio}`, detail: `${label} ${ratio} (${nameOf(gem)} ${real.typical[k]} → ${+p[k].toPrecision(6)})` };
  });
}

// what the reference does not model, as far as it shows in these params
/** @param {Params} p */
function unmodelled(p) {
  const { twoTone, glows } = tint(p);
  return [twoTone && 'two-tone color', p.silk > 0 && 'silk', (p.mottle > 0 || p.patch > 0) && p.dens > 0 && 'uneven color', p.opal > 0 && 'play of color', glows && p.milk > 0 && 'fluorescence in a cloudy stone'].filter(Boolean);
}

/** Whether flakes are in the picture that mirror more light than real ones. @param {Params} p */
const brighter = p => p.opal > 0 && flakesOf(p).gain !== 1;

// Built shapes are compared, not the shape params: most of them belong to another cut.
const shapeOf = p => { const { planes, dome, bubbles } = buildGeometry(p); return JSON.stringify([[...planes], dome, bubbles]); };
const sameShape = (a, b) => SHAPE.every(k => a[k] === b[k]) || shapeOf(a) === shapeOf(b);

/**
 * @param {Params} p
 * @param {string|null} gem
 */
function accuracyOf(p, gem) {
  const missing = unmodelled(p), record = ACCURACY[gem];
  if (missing.length) return `Not confirmed: ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]}`;
  // a record taken with something the reference lacks confirms nothing about the settings without it
  if (!record || unmodelled(record.params).length) return 'Not checked yet';
  const m = record.params;
  if (['ior', 'disp', 'spec', 'bounces', 'milk'].some(k => p[k] !== m[k]) || tint(p).key !== tint(m).key || !sameShape(p, m)) return 'Checked for the default settings only';
  return `${record.deltaE <= DELTA_E_LIMIT ? 'Close to' : 'Differs from'} the reference (ΔE ${record.deltaE.toFixed(1)})`;
}

/**
 * @param {SomeParams} params
 * @param {string|null} gem
 */
function judge(params, gem) {
  // A metal has none of what a stone is judged by: the params of a stone are without effect in its picture.
  const p = normalizeParams(params), metal = metalOf(p), known = metal ? null : Object.hasOwn(MATERIALS, gem ?? '') ? gem : gemOf(p);
  const star = p.starI > 0 && p.starN > 0, moves = p.anim !== 'none' && p.amount !== 0;
  // The marks of a bar name no refiner and no date, and its number is no bar's: a bar of the London market bears
  // all of these, on its wider face, which is the top in the mould (RULES).
  const marks = !!metal && p.cut === 'bar' && p.stamp > 0;
  return {
    p, gem: known, metal, unreal: known ? unrealValues(p, known) : [], colors: known ? colorMarks(p, known) : {}, noDispersion: !metal && p.spec < 2,
    brighter: !metal && brighter(p), under: !metal && p.under > 0,
    marks, turned: marks && p.bLean > 0,
    effects: [
      ['starI', 'Star', star], ['bloomI', 'Bloom', p.bloomI > 0], ['rain', 'Rainbow rays', star && p.rain > 0], ['shimmer', 'Shimmering rays', star && p.shimmer > 0],
      ['linger', 'Afterglow', p.linger > 0 && moves && p.frames > 1],
      ['dof', 'Depth of field', p.persp && p.dof > 0], ['mblur', 'Motion blur', p.mblur > 0 && moves]
    ].filter(e => e[2])
  };
}

function stoneText({ gem, metal, unreal, colors }) {
  if (metal) return `Real values (${metal.label.toLowerCase()})`;
  if (!gem) return 'Unknown stone (nothing to compare with)';
  const texts = Object.values(colors), color = texts.find(t => t !== COLOR_CHANGED) ?? texts[0];
  const unknown = !REAL_STONES[gem].disp;
  return [
    unreal.length ? `Not real: ${unreal.map(u => u.detail).join(', ')}` : `Real ${unknown ? 'IOR' : 'values'} (${nameOf(gem)})`,
    unknown && 'Real dispersion not known', color
  ].filter(Boolean).join(' · ');
}

/**
 * How the picture of these params differs from a real stone, as the texts the app shows and exports.
 * @param {SomeParams} params
 * @param {string|null} gem  key of MATERIALS; anything else is looked up from the values, never guessed
 */
export function realismOf(params, gem) {
  const j = judge(params, gem);
  return {
    stone: stoneText(j),
    accuracy: j.metal ? 'Not checked yet' : accuracyOf(j.p, j.gem),   // no reference of a metal has been drawn
    cameraEffects: j.effects.map(e => e[1]),
    altered: [
      ...(j.brighter ? [`Play of color ${times(flakesOf(j.p).gain)}`] : []),
      ...(j.under ? ['Light from below'] : []),
      ...(j.marks ? [`Made-up marks${j.turned ? ' on the narrower face' : ''}`] : []),
      ...(j.p.sat !== 1 ? [`Saturation ${times(j.p.sat)}`] : []),
      // with one wavelength the dispersion value is not in the picture
      ...j.unreal.filter(u => !(j.noDispersion && u.key === 'disp')).map(u => u.text),
      ...(j.noDispersion ? ['No dispersion'] : [])
    ]
  };
}

/**
 * The text to show beside each control that makes the picture differ from a real stone: { param key: text }.
 * @param {SomeParams} params
 * @param {string|null} gem  as for realismOf()
 */
export function marksOf(params, gem) {
  const j = judge(params, gem);
  return {
    ...Object.fromEntries(j.unreal.map(u => [u.key, `⚠ ${u.ratio} real`])), ...j.colors,
    ...(j.p.sat !== 1 ? { sat: 'Altered' } : {}), ...(j.brighter ? { opal: 'Altered' } : {}), ...(j.under ? { under: 'Altered' } : {}), ...(j.noDispersion ? { spec: 'No dispersion' } : {}),
    ...(j.marks ? { stamp: 'Altered' } : {}), ...(j.turned ? { bLean: 'Altered' } : {}),
    ...Object.fromEntries(j.effects.map(e => [e[0], 'Camera effect']))
  };
}

// The explanations behind the texts of realism.js, in each language of language.js.
// Each source is listed once, however many values rest on it: a `title` has no scrolling.

import { METALS } from '../gem/gem-renderer.js';
import { METAL_NAMES } from '../gem/gem-names.js';
import { REAL_STONES, RULES } from '../gem/realism.js';

const range = ([lo, hi]) => lo === hi ? `${lo}` : `${lo}–${hi}`;

const EFFECT = {
  en: 'Added by the camera, not by the stone. Shown while it has an effect on the picture.',
  ja: 'カメラの効果です。石そのものの光り方ではありません。'
};
const STONE = {
  en: {
    unknown: 'These values belong to none of the stones here, so there is no real stone to compare them with.',
    values: r => `Real values: IOR ${range(r.ior)}, dispersion ${r.disp ? range(r.disp) : 'not known (no source gives a number)'}.`,
    color: 'The color is an example, not a measured value: real stones of one name differ in color.',
    sources: 'Sources:'
  },
  ja: {
    unknown: 'どの宝石の値とも違うので、実物とは比べられません。',
    values: r => `実物の値: 屈折率 ${range(r.ior)}、${r.disp ? `分散 ${range(r.disp)}` : '分散は不明（数値のある資料が無い）'}。`,
    color: '色は一例です。実物の色は、同じ種類の石でも1つずつ違います。',
    sources: '出典:'
  }
};
const METAL = {
  en: {
    values: name => `How much of the light the surface mirrors, by color and by angle, is computed from the optical constants (n and k) measured for ${name.toLowerCase()}.`,
    finish: 'How matt the surface is and the shape are settings, not measured values: real pieces differ in them.',
    altered: 'What is not as it is on the real thing.'
  },
  ja: {
    values: name => `${name}の光の反射を、実測された光学定数（n と k）から計算しています。`,
    finish: 'つやと形は一例です。実物も1つずつ違います。',
    altered: '実物と違うところです。'
  }
};
const OTHERS = {
  en: {
    accuracy: 'How close the stone is to a slow, physically exact rendering of it (Mitsuba). ΔE (CIEDE2000) is the difference between the average colors of the two stones: about 1 is just visible, above 2 shows at a glance. It says nothing about facets out of place. Compared in one view and one lighting only, without the camera effects. The view, lighting, exposure and saturation you set are not part of this check.',
    cameraEffects: EFFECT.en,
    altered: 'Values that are not those of the real stone, whether stronger or weaker.'
  },
  ja: {
    accuracy: '物理計算で正確に描いた画（Mitsuba）と、石の色を比べた結果です。ΔE（CIEDE2000）は石全体の平均の色の差で、1 くらいでようやく見分けられ、2 を超えると一目で分かります。模様の位置のずれは含みません。比べたのは1つの向きと照明だけで、カメラの効果は切っています。向き・照明・露出・彩度を変えても、この表示は変わりません。',
    cameraEffects: EFFECT.ja,
    altered: '実物の石と違う値にしたところです。'
  }
};
// What the effects on how bright a light looks rest on.
const SOURCES = {
  sums: 'https://doi.org/10.1038/284164a0',   // Burr, Motion smear (1980): the eye sums up signals over about 120 ms in daylight
  flash: 'https://doi.org/10.1073/pnas.1213170109',   // Rieiro et al. (2012): perceived contrast peaks at durations of 50-100 ms
  glare: 'https://doi.org/10.1111/j.1467-8659.2009.01357.x',   // Ritschel et al., Temporal Glare (2009)
  veil: 'https://doi.org/10.1145/1394281.1394297',   // Yoshida et al., Brightness of the glare illusion (2008): a glow makes a light look 20-35% brighter
  scatter: 'https://hdl.handle.net/1765/102424'   // Łabuz, Ocular Straylight and Artificial Lenses (2017), chapter 2: the CIE formula of the light scattered inside an eye
};
const MARK = {
  en: {
    value: (r, k) => `The real value is ${range(r[k])}.`,
    sat: 'Colors are made stronger or weaker than the light gives. 1 leaves them as they are.',
    opal: 'The play of color is made brighter than on the real stone, to bring out its beauty. 0 takes it away.',
    under: 'No lamp of the place gives this light. It turns with the stone, to show the inside of a cloudy one. 0 takes it away.',
    spec: 'With one wavelength the stone does not split light into colors, as every real stone does.',
    bLean: `The bars of the London market are marked on their wider face, the top in the mould. Here the bar lies turned over and has its marks on the narrower one. With a negative slope it lies as it was cast.\n${RULES}`,
    stamp: `The marks are made up. A bar of the London market bears the stamp of its refiner, the year and month it was made, its fineness and a number of its own: here are a fineness and a number that is no bar's. 0 takes the marks away.\n${RULES}`,
    linger: `What was bright goes out over this many frames instead of at once. The eye sums up light over about a tenth of a second, and how bright a flash looks peaks when it lasts 50 to 100 ms: a sparkle that is there for a single frame, a 60th of a second, is shorter than that. 0 takes it away.\n${SOURCES.sums}\n${SOURCES.flash}`,
    shimmer: `Each ray of the star swells, fades and turns a little by itself. The glare that the eye sees around a light fluctuates in time too, and glare that changes in time makes a light look brighter. 0 keeps the rays still.\n${SOURCES.glare}`,
    bloomI: `A screen cannot show a light brighter than its white. The glow adds the veil that such a light would scatter inside the eye, and a light with a veil around it looks brighter than the white of the screen: by 20 to 35% in one study. Bloom falloff weakens the veil away from the light: at about 0.45 it thins out as the scatter inside a young eye does. 0 takes the glow away.\n${SOURCES.veil}\n${SOURCES.scatter}`,
    effect: EFFECT.en
  },
  ja: {
    value: (r, k) => `実物の値は ${range(r[k])} です。`,
    sat: '色の鮮やかさを変えています。1 で計算どおりの色になります。',
    opal: '虹色の斑を実物より明るくして、美しさを強調しています。0 で消えます。',
    under: '濁った石の中を見せるために足した光で、その場所の照明ではありません。石と一緒に回ります。0 で消えます。',
    spec: '波長が1つだけなので、実物のような虹色の光が出ません。',
    bLean: `ロンドン市場の延べ棒は、広い面（鋳型の上側）に刻印があります。ここでは裏返して置き、狭い面に刻印しています。傾きをマイナスにすると、鋳造したときの向きになります。\n${RULES}`,
    stamp: `刻印は作り物です。ロンドン市場の延べ棒には、精錬所の刻印・製造年月・純度・固有の番号が入りますが、ここでは純度と架空の番号だけにしています。0 で消えます。\n${RULES}`,
    linger: `輝きが、このコマ数をかけてゆっくり消えます。輝きがいちばん強く見えるのは 50〜100 ミリ秒続いたときで、1コマ（毎秒60コマで約 17 ミリ秒）では短すぎるためです。目は 0.1 秒ほどの光をまとめて感じます。0 で余韻が無くなります。\n${SOURCES.sums}\n${SOURCES.flash}`,
    shimmer: `光条の1本1本が、明るさと向きを少しずつ変えて揺れます。実際に目で見る光のにじみも揺れていて、揺れると光はより明るく感じられます。0 で止まります。\n${SOURCES.glare}`,
    bloomI: `強い光を見たときに、目の中で光が散ってできるにじみを再現します。にじみがあると、光は画面の白より明るく見えます（ある実験では 20〜35%）。「にじみの先細り」を上げると、光から離れたところのにじみが弱まり、0.45 くらいで若い人の目に近くなります。0 でにじみが消えます。\n${SOURCES.veil}\n${SOURCES.scatter}`,
    effect: EFFECT.ja
  }
};

function stoneTip(gem, language, metal) {
  const t = STONE[language], real = REAL_STONES[gem];
  if (Object.hasOwn(METALS, metal)) return [METAL[language].values(METAL_NAMES[metal][language]), METAL[language].finish, t.sources, METALS[metal].source].join('\n');
  if (!real) return t.unknown;
  return [t.values(real), t.color, t.sources, ...new Set(Object.values(real.sources).flat())].join('\n');
}

/**
 * Tooltips of the four lines under the picture, by the keys of realismOf().
 * @param {string|null} gem  key of MATERIALS
 * @param {string} language  key of LANGUAGES
 * @param {string} [metal]  the `metal` of the params: a key of METALS, or anything else for a stone
 */
export function breakdownTips(gem, language, metal = '') {
  return { stone: stoneTip(gem, language, metal), ...OTHERS[language], ...(Object.hasOwn(METALS, metal) ? { altered: METAL[language].altered } : {}) };
}

/** Tooltip of the mark marksOf() puts on the control of one param. */
export function markTip(key, gem, language) {
  const t = MARK[language];
  if (key === 'ior' || key === 'disp') return t.value(REAL_STONES[gem], key);
  if (['color', 'color2', 'dens', 'fluor'].includes(key)) return STONE[language].color;
  return t[key] ?? t.effect;
}

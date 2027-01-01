// The names of the gems, of the things of metal and of the metals in each language of language.js, for the editor.
import { METALS, SUBJECTS } from './gem-renderer.js';

const JAPANESE = {
  diamond: 'ダイヤ', ruby: 'ルビー', sapphire: 'サファイア', emerald: 'エメラルド', amethyst: 'アメジスト', topaz: 'トパーズ',
  citrine: 'シトリン', aquamarine: 'アクアマリン', peridot: 'ペリドット', tourmaline: 'ピンクトルマリン', garnet: 'ガーネット',
  phosphophyllite: 'フォスフォフィライト', sphalerite: 'スファレライト', demantoid: 'デマントイド', zircon: 'ブルージルコン', jade: '翡翠', amber: '琥珀', opal: 'オパール', blackOpal: 'ブラックオパール',
  goldBar: '金の延べ棒', gold: '金'
};
const named = table => Object.freeze(Object.fromEntries(Object.entries(table).map(([key, { label }]) => [key, { en: label, ja: JAPANESE[key] }])));

/** `{ en, ja }` by the keys of SUBJECTS. The English name stays in the tables of params.js: the exported JSON is made with it. */
export const GEM_NAMES = named(SUBJECTS);
/** `{ en, ja }` by the keys of METALS. */
export const METAL_NAMES = named(METALS);

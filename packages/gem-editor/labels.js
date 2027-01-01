// Every text of the editor that changes with the language, each as `{ en, ja }`. The names of the gems are in
// gem-names.js and the explanations of the breakdown in tips.js. The breakdown's values and the marks are not here:
// they are the texts of realism.js, which the exported JSON holds too.

import { TO_PAGES } from '../language/language.js';

const RESET = { en: 'Reset', ja: '最初に戻す' }, LOAD = { en: 'Load params', ja: '設定を読み込む' };
const TILT = { en: 'Tilt', ja: '傾き' }, YAW = { en: 'Yaw', ja: '左右の向き' }, ROLL = { en: 'Roll', ja: '回転' };

/** The texts outside the controls. index.html names them in `data-text`, `data-title` and `data-aria`. */
export const TEXTS = Object.freeze({
  pages: TO_PAGES.name,
  canvas: { en: 'Gem preview. Drag to rotate, pinch with two fingers or turn the wheel to zoom', ja: '宝石のプレビュー。ドラッグで回転、2本指かホイールで拡大・縮小' },
  pause: { en: '❚❚ Pause', ja: '❚❚ 止める' },
  play: { en: '▶ Play', ja: '▶ 動かす' },
  reset: RESET,
  resetTip: {
    en: 'Back to the first diamond. Export and preview settings stay',
    ja: '最初のダイヤに戻します。書き出しとプレビューの設定はそのままです'
  },
  tour: { en: 'Auto-rotate until touched', ja: '触るまで自動で回す' },
  tourTip: {
    en: `Turns the gem by itself until you drag it or move ${TILT.en}, ${YAW.en} or ${ROLL.en}. ${RESET.en} starts it again`,
    ja: `宝石が自動で回ります。ドラッグするか「${TILT.ja}」「${YAW.ja}」「${ROLL.ja}」を動かすと止まり、「${RESET.ja}」でまた回ります`
  },
  frame: { en: 'Frame', ja: 'コマ' },
  render: { en: 'Render', ja: '描画' },
  passes: { en: 'Passes', ja: '重ね描き' },
  drag: { en: 'Drag to rotate, pinch or scroll to zoom', ja: 'ドラッグで回す・2本指かホイールで拡大' },

  gems: { en: 'Gem', ja: '宝石' },
  random: { en: 'Random', ja: 'ランダム' },
  randomTip: { en: 'Another gem, in one of its ways to show it', ja: '宝石と見せ方をランダムに選びます' },
  tuned: { en: 'adjusted', ja: '調整中' },
  details: { en: 'Detailed adjustment', ja: '詳細な調整' },
  randomDetails: { en: 'Random details', ja: '詳細ランダム' },
  randomDetailsTip: { en: 'Moves all the controls for the look at once, even to where the picture breaks', ja: '見た目の設定を全部ランダムに変えます。画が崩れることもあります' },
  randomAmount: { en: 'Amount', ja: '効き具合' },
  randomAmountTip: { en: 'Further left is nearer the picture before the press. The picture jumps at some places on the way', ja: '左に動かすほど、「詳細ランダム」を押す前の画に近づきます。途中で急に変わることもあります' },
  back: { en: 'One back', ja: '1つ前へ' },
  backTip: { en: 'Back to how it was before the last random details', ja: '「詳細ランダム」を押す前に戻します' },
  material: { en: 'Material', ja: '素材' },
  shape: { en: 'Shape', ja: '形' },
  lighting: { en: 'Light and placement', ja: '光と置き方' },
  animation: { en: 'Motion', ja: '動き' },
  camera: { en: 'Shooting', ja: '撮影' },
  effects: { en: 'Effects', ja: '演出' },
  export: { en: 'Quality and export', ja: '計算と書き出し' },

  exportZip: { en: 'Export frames (ZIP)', ja: 'コマを書き出す（ZIP）' },
  exportZipTip: { en: 'The frames as numbered PNGs, together with the parameters', ja: 'コマ（連番の PNG）と設定を、ZIP で保存します' },
  still: { en: 'Save this frame (PNG)', ja: 'このコマを保存（PNG）' },
  stillTip: {
    en: `The PNG also holds the parameters: open it with ${LOAD.en} to get them back`,
    ja: `今のコマを保存します。この PNG を「${LOAD.ja}」で開くと、今の設定に戻せます`
  },
  saveParams: { en: 'Save params (JSON)', ja: '設定を保存（JSON）' },
  loadParams: LOAD,
  copyParams: { en: 'Copy params', ja: '設定をコピー' },
  json: { en: 'Params JSON', ja: '設定の JSON' }
});

/** The headings of the breakdown, by the keys of realismOf(). */
export const LINES = Object.freeze({
  stone: { en: 'Stone', ja: '石' },
  accuracy: { en: 'Accuracy', ja: '正確さ' },
  cameraEffects: { en: 'Camera effects', ja: 'カメラの効果' },
  altered: { en: 'Altered', ja: '変えた値' }
});
/** The heading of the first line of the breakdown while a thing of metal is shown. */
export const METAL_LINE = Object.freeze({ en: 'Metal', ja: '金属' });

/** The ways to show a gem, each named by what is seen. */
export const SHOW_NAMES = Object.freeze({
  cabinet: { en: 'Lights of the collection room', ja: 'コレクションルームの灯り' }, salon: { en: 'Lamps of the salon', ja: '貴賓室の灯り' }, garden: { en: 'Daylight in the garden', ja: '庭の自然光' },
  checkTable: { en: 'Turning on checkers', ja: 'チェック柄の上で回る' }, check: { en: 'Seen all around on checkers', ja: 'チェック柄の上を一周' }, room: { en: 'Floating in the dark', ja: '暗がりに浮かぶ' },
  fire: { en: 'Rainbow fire', ja: '虹色の輝き' }, white: { en: 'White sparkle', ja: '白いきらめき' }, glow: { en: 'Glowing red', ja: '燃えるような赤' }, deep: { en: 'Deep red', ja: '深い赤' }, deepBlue: { en: 'Deep blue', ja: '深い青' },
  deepGreen: { en: 'Deep green', ja: '深い緑' }, clearGreen: { en: 'Clear green', ja: '澄んだ緑' },
  clearViolet: { en: 'Clear violet', ja: '澄んだ紫' }, glitterViolet: { en: 'Violet glitter in the dark', ja: '闇にきらめく紫' }, sunset: { en: 'Sunset colors', ja: '夕焼け色' },
  glowOrange: { en: 'Glowing orange', ja: '燃えるような橙' }, honey: { en: 'Honey', ja: '蜂蜜色' }, glitterGold: { en: 'Golden glitter', ja: '金色のきらめき' },
  clearWater: { en: 'Clear water', ja: '澄んだ水色' }, deepSea: { en: 'Blue of the deep sea', ja: '深い海の青' }, youngLeaf: { en: 'Young leaves', ja: '若葉の緑' },
  vividPink: { en: 'Vivid pink', ja: '鮮やかなピンク' }, glitterBlue: { en: 'Blue glitter in the dark', ja: '闇にきらめく青' }, clearTeal: { en: 'Clear blue-green', ja: '澄んだ青緑' },
  vividGreen: { en: 'Vivid green', ja: '鮮やかな緑' }, clearBlue: { en: 'Clear blue', ja: '澄んだ青' }, mellowGreen: { en: 'Mellow green', ja: 'とろりとした緑' },
  clearAmber: { en: 'Clear amber', ja: '透きとおる飴色' },
  flowing: { en: 'Light flowing over gold', ja: '金の上を流れる光' }
});
/** The heading of the ways to show the gem picked last. */
export const showsFor = gem => ({ en: `Ways to show ${gem.en}`, ja: `${gem.ja}の見せ方` });

/** The button that resets the gem picked last. `gem` is its entry of GEM_NAMES, or undefined when none is picked. */
export const resetFor = (gem = { en: 'this gem', ja: 'この宝石' }) => ({ en: `Reset for ${gem.en}`, ja: `${gem.ja}の初期値に戻す` });

/** What a ZIP would hold: `count` frames of a loop of `seconds`, to be played at `fps`. */
export const zipText = (count, seconds, fps) => {
  const s = Number(seconds.toFixed(1)), f = Number(fps.toFixed(1));
  return { en: `${count} frames (${s} s at ${f} fps)`, ja: `${count} コマ（${s} 秒ぶん・${f} fps）` };
};
/** How far an export is. `seconds` is the time left, undefined where nobody knows yet. */
export const exportingText = (done, total, seconds = undefined) => {
  const left = seconds === undefined ? null : Math.ceil(seconds), min = Math.floor((left ?? 0) / 60), s = (left ?? 0) % 60;
  return {
    en: `Exporting ${done}/${total}${left === null ? '' : `, about ${min ? `${min} min ` : ''}${s} s left`}. The preview stands still meanwhile`,
    ja: `書き出し中 ${done}/${total} コマ${left === null ? '' : `・残り約 ${min ? `${min} 分 ` : ''}${s} 秒`}（終わるまでプレビューの動きを止めています）`
  };
};

/** The controls by their key, with the `options` that are words. An option that is a number is shown as it is. */
export const CONTROLS = Object.freeze({
  cut: {
    en: 'Cut', ja: 'カット',
    options: {
      brilliant: { en: 'Brilliant', ja: 'ブリリアント' }, step: { en: 'Step cut', ja: 'ステップカット' }, cabochon: { en: 'Cabochon', ja: 'カボション' },
      crystal: { en: 'Crystal', ja: '結晶' }, octa: { en: 'Octahedron', ja: '八面体' }
    }
  },
  table: { en: 'Table', ja: 'テーブル' },
  crown: { en: 'Crown angle', ja: 'クラウンの角度' },
  pav: { en: 'Pavilion angle', ja: 'パビリオンの角度' },
  gird: { en: 'Girdle', ja: 'ガードル' },
  starD: { en: 'Star offset', ja: 'スターのずれ' },
  upD: { en: 'Upper girdle', ja: '上側ガードル' },
  loD: { en: 'Lower girdle', ja: '下側ガードル' },
  aspect: { en: 'Aspect', ja: '縦横比' },
  square: { en: 'Squareness', ja: '四角さ' },
  segs: { en: 'Girdle sides', ja: 'ガードルの面数' },
  sTable: { en: 'Table', ja: 'テーブル' },
  sCrown: { en: 'Crown angle', ja: 'クラウンの角度' },
  sPav: { en: 'Pavilion angle', ja: 'パビリオンの角度' },
  stepDA: { en: 'Step angle', ja: '段の角度' },
  stepsC: { en: 'Crown steps', ja: 'クラウンの段数' },
  stepsP: { en: 'Pavilion steps', ja: 'パビリオンの段数' },
  sAspect: { en: 'Aspect', ja: '縦横比' },
  corner: { en: 'Corner cut', ja: '角の切り落とし' },
  sGird: { en: 'Girdle', ja: 'ガードル' },
  sides: { en: 'Sides', ja: '面の数' },
  len: { en: 'Length', ja: '長さ' },
  cRad: { en: 'Thickness', ja: '太さ' },
  term: { en: 'Tip angle', ja: '先端の角度' },
  dbl: { en: 'Point both ends', ja: '両端を尖らせる' },
  trunc: { en: 'Truncation', ja: '頂点の切り落とし' },
  bLen: { en: 'Length', ja: '長さ' },
  bHigh: { en: 'Height', ja: '高さ' },
  bLean: { en: 'Slope of the sides', ja: '側面の傾き' },
  bEdge: { en: 'Rounded edges', ja: '角の丸み' },

  rough: { en: 'Matt finish', ja: 'つや消し' },
  ripple: { en: 'Uneven faces', ja: '面の凹凸' },
  wear: { en: 'Weathering', ja: '汚し' },
  stamp: { en: 'Stamped marks', ja: '刻印の深さ' },
  ior: { en: 'IOR', ja: '屈折率' },
  disp: { en: 'Dispersion', ja: '分散' },
  color: { en: 'Color', ja: '色' },
  color2: { en: 'Color 2', ja: '色 2' },
  dens: { en: 'Density', ja: '色の濃さ' },
  fluor: { en: 'Fluorescence', ja: '蛍光' },
  silk: { en: 'Silk', ja: 'シルク' },
  milk: { en: 'Cloudiness', ja: '濁り' },
  mottle: { en: 'Cloudy veins', ja: '筋の色むら' },
  patch: { en: 'Color patches', ja: 'かたまりの色むら' },
  bubbles: { en: 'Bubbles', ja: '気泡' },
  opal: { en: 'Play of color', ja: '虹色の斑' },

  env: {
    en: 'Environment', ja: '環境',
    options: {
      studio: { en: 'Studio', ja: 'スタジオ' }, window: { en: 'Window light', ja: '窓の光' }, haze: { en: 'Hazy light', ja: 'ぼけた光' }, glint: { en: 'Small glint', ja: '小さな白い光' }, arcs: { en: 'Arcs along the edge', ja: '縁に沿う光' }, sparkle: { en: 'Point lights', ja: '点の光' }, rings: { en: 'Rings', ja: '輪' },
      soft: { en: 'Soft sky', ja: 'やわらかい空' }, custom: { en: 'Load HDRI or image', ja: 'HDRI か画像を読み込む' }
    }
  },
  file: { en: 'File', ja: 'ファイル' },
  ldrBoost: { en: 'Highlight boost', ja: '明るい所の強調' },
  envI: { en: 'Intensity', ja: '明るさ' },
  envYaw: { en: 'Light rotation', ja: '光の回転' },
  envPitch: { en: 'Light tilt', ja: '光の傾き' },
  hs: { en: 'Head shadow', ja: '頭の影' },
  fill: { en: 'Bottom fill', ja: '下からの光' },
  rings: { en: 'Ring count', ja: '輪の数' },
  duty: { en: 'Ring width', ja: '輪の太さ' },
  spN: { en: 'Light count', ja: '光の数' },
  spSize: { en: 'Light size', ja: '光の大きさ' },
  spPow: { en: 'Light power', ja: '光の強さ' },
  backI: { en: 'Light from behind', ja: '後ろの光' },
  seed: { en: 'Seed', ja: '乱数の種' },
  under: { en: 'Light from below', ja: '石の底からの光' },
  walls: { en: 'Walls in the gem', ja: '壁の映り込み' },

  tilt: TILT,
  yaw: YAW,
  roll: ROLL,
  pad: { en: 'Padding', ja: '余白' },
  persp: { en: 'Perspective', ja: '遠近感' },
  fov: { en: 'Field of view', ja: '画角' },
  dof: { en: 'Depth of field', ja: '被写界深度' },
  focus: { en: 'Focus', ja: 'ピント' },
  bounces: { en: 'Bounces', ja: '反射の回数' },
  spec: { en: 'Wavelengths', ja: '波長の数', options: { 1: { en: '1 (no dispersion)', ja: '1（分散なし）' } } },
  pscale: { en: 'Preview scale', ja: 'プレビューの解像度' },

  exp: { en: 'Exposure', ja: '露出' },
  tone: {
    en: 'Tone map', ja: 'トーンマップ',
    options: { aces: { en: 'ACES', ja: 'ACES' }, reinhard: { en: 'Reinhard', ja: 'Reinhard' }, clamp: { en: 'None', ja: 'なし' } }
  },
  sat: { en: 'Saturation', ja: '彩度' },
  thr: { en: 'Glow threshold', ja: 'にじむ明るさ' },
  bloomI: { en: 'Bloom', ja: '光のにじみ' },
  bloomR: { en: 'Bloom radius', ja: 'にじみの広さ' },
  bloomF: { en: 'Bloom falloff', ja: 'にじみの先細り' },
  starI: { en: 'Star', ja: '光条' },
  starN: { en: 'Star rays', ja: '光条の本数' },
  starL: { en: 'Ray length', ja: '光条の長さ' },
  starA: { en: 'Ray angle', ja: '光条の角度' },
  rain: { en: 'Rainbow rays', ja: '光条の虹色' },
  shimmer: { en: 'Shimmering rays', ja: '光条のゆらぎ' },
  linger: { en: 'Afterglow', ja: '輝きの余韻' },
  bg: {
    en: 'Background', ja: '背景',
    options: { transparent: { en: 'Transparent', ja: '透明' }, color: { en: 'Color', ja: '色' }, env: { en: 'Environment', ja: '環境' },
      room: { en: 'Checkers, floating', ja: 'チェック柄（宙に浮く）' },
      checkTable: { en: 'Checkers, turntable', ja: 'チェック柄（台が回る）' }, check: { en: 'Checkers, orbit', ja: 'チェック柄（周りを回る）' },
      salon: { en: 'Salon', ja: '貴賓室' }, cabinet: { en: 'Collection room', ja: 'コレクションルーム' }, garden: { en: 'Garden', ja: '庭' }
    }
  },
  bgCol: { en: 'Background color', ja: '背景の色' },
  facing: { en: 'Turned on the table', ja: '台の上での向き' },
  mm: { en: 'Real size', ja: '実物の大きさ' },

  anim: {
    en: 'Motion', ja: '動き方',
    options: {
      lights: { en: 'Rotate lights', ja: '照明を回す' }, spin: { en: 'Spin gem', ja: '宝石を回す' }, both: { en: 'Counter-rotate both', ja: '両方を逆に回す' },
      twinkle: { en: 'Twinkle (gem still)', ja: 'きらめき（宝石は止める）' }, sway: { en: 'Sway gem', ja: '宝石を揺らす' }, none: { en: 'Still', ja: '止める' }
    }
  },
  amount: { en: 'Amount', ja: '動く量' },
  frames: { en: 'Frames', ja: 'コマ数' },
  mblur: { en: 'Motion blur', ja: '動きのぶれ' },
  fps: { en: 'Preview speed', ja: 'プレビューの速さ' },

  name: { en: 'Name', ja: '名前' },
  size: { en: 'Frame size', ja: 'コマの大きさ' },
  ss: { en: 'Supersampling', ja: '重ねる細かさ' },
  zipFps: {
    en: 'Frames in the ZIP', ja: 'ZIP に入れるコマ',
    options: {
      0: { en: 'All', ja: '全部' },
      ...Object.fromEntries([30, 20, 15, 10, 5, 2, 1].map(n => [n, { en: `Digest at ${n} fps`, ja: `ダイジェスト（${n} fps）` }]))
    }
  }
});

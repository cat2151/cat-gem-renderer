// Every knob, starting point and vessel of the kaleidoscope: the page and its tests are both made from these tables.
// `name` is what the screen shows and `tip` its tooltip, each in every language of language.js.

/** The starting points: each gives every knob a value, and has a vessel. */
export const STARTS = Object.freeze([
  { id: 'gems', vessel: 'dry', name: { en: 'Gems', ja: '宝石' }, tip: { en: 'Colourful gems packed tightly together.', ja: '色とりどりの宝石をぎっしり詰めます。' } },
  { id: 'retro', vessel: 'dry', name: { en: 'Cellophane', ja: '色セロハン' }, tip: { en: 'Folded cellophane, seed beads, thin rods and shards, as in a kaleidoscope covered with patterned paper.', ja: '千代紙を貼った昔の万華鏡のように、色セロハン・穴あきの小粒・細い棒・ガラス片を入れます。' } },
  { id: 'gemsOil', vessel: 'wand', name: { en: 'Gems in oil', ja: '宝石（オイルワンド）' }, tip: { en: 'Whole gems that stream over a pattern of dimmer ones.', ja: '暗めの宝石がつくる模様の手前を、宝石が1つずつ丸ごと流れます。' } },
  { id: 'retroOil', vessel: 'wand', name: { en: 'Cellophane in oil', ja: '色セロハン（オイルワンド）' }, tip: { en: 'Cellophane, beads and other pieces stream slowly and without end through oil, and the colours change with the stream.', ja: '色セロハンやビーズなどの具材が、オイルの中をゆっくり流れ続けます。色調も、流れに乗って移り変わります。' } },
]);

export const GROUPS = Object.freeze([
  { id: 'contents', name: { en: 'Contents', ja: '中に入れる物' } },
  { id: 'glass', name: { en: 'Glass', ja: 'ガラスの質' } },
  { id: 'tube', name: { en: 'Tube and mirrors', ja: '筒と鏡' } },
  { id: 'light', name: { en: 'Light', ja: '光' } },
  { id: 'turning', name: { en: 'Turning', ja: '回し方' } },
  { id: 'effects', name: { en: 'Effects', ja: '演出' } },
]);

// Retro in oil has the contents, colours and light of Retro, but a tube and mirrors of its own. Its stones are a third as large, since two mirrors show them three times as large as three do.
const at = (gems, gemsOil, retro, retroOil = retro) => ({ gems, gemsOil, retro, retroOil });

const TIMES = Object.freeze({ en: '×', ja: '倍' });

/**
 * `start` is the value at each starting point. `vessel` is the one the knob belongs to. `unit` is written right after the value.
 * A knob with `real` makes the motion unlike a real kaleidoscope's, but for that value; at null, any value does.
 */
export const KNOBS = Object.freeze([
  { id: 'glass', group: 'contents', name: { en: 'Glass', ja: '色ガラスの割合' }, min: 0, max: 1, step: 0.01, start: at(0, 0, 1),
    tip: { en: 'How many of the stones are coloured glass instead of gems.', ja: '宝石の代わりに色ガラスにする石の割合を変えます。' } },
  { id: 'retro', group: 'contents', name: { en: 'Cellophane and more', ja: '色セロハンなどの具材' }, min: 0, max: 1, step: 1, start: at(0, 0, 1),
    tip: { en: 'When on, the stones are folded cellophane, coated flakes, thin rods, cord and dull shards, and three mirrors are set slightly askew.', ja: 'オンにすると、石が、折り目のある色セロハン・色の変わる薄片・細い棒・ひも・つやの無いガラス片になります。鏡3枚のときは、手作りのように鏡が少しずれます。' } },
  { id: 'small', group: 'contents', name: { en: 'Small clear bits', ja: '小さな半透明の粒' }, min: 0, max: 0.6, step: 0.01, start: at(0, 0, 0.6),
    tip: { en: 'How much of the view small see-through beads with a hole and short rods fill. They are added between the stones.', ja: '石の間に足す、色付きの小さな穴あきビーズと短い棒の量を変えます。どれも光を通します。' } },
  { id: 'size', group: 'contents', name: { en: 'Stone size', ja: '石の大きさ' }, min: 0.05, max: 0.35, step: 0.01, start: at(0.13, 0.08, 0.17, 0.06),
    tip: { en: 'The average size of the stones.', ja: '石の平均の大きさを変えます。' } },
  { id: 'variation', group: 'contents', name: { en: 'Size variation', ja: '大きさのばらつき' }, min: 0, max: 1, step: 0.01, start: at(0.5, 0.3, 0.45),
    tip: { en: 'How much the stones differ in size.', ja: '石の大きさのばらつきを変えます。' } },
  { id: 'density', group: 'contents', name: { en: 'Density', ja: '密度' }, min: 0, max: 1, step: 0.01, start: at(0.5, 0.8, 0.94),
    tip: { en: 'How much of the view the stones fill. In the dry room dimmer gems lie behind the gems and show between them.', ja: '石が画面を埋める割合を変えます。ドライチェンバーでは、減らすほど、奥に敷いた暗めの宝石が見えてきます。' } },

  { id: 'depth', group: 'glass', name: { en: 'Color depth', ja: '色の濃さ' }, min: 0, max: 3, step: 0.01, start: at(1, 1, 0.7),
    tip: { en: 'How deep the colour of the glass is.', ja: 'ガラスの色の濃さを変えます。' } },
  { id: 'solidity', group: 'glass', name: { en: 'Solidity', ja: '物体感' }, min: 0, max: 1, step: 0.01, start: at(0.3, 0.3, 1),
    tip: { en: 'How solid the stones look: their shadows, their edges, and how thick glass bends what lies behind it.', ja: '石の影や縁の厚みを強めて、立体的に見せます。' } },

  { id: 'fill', group: 'tube', vessel: 'dry', name: { en: 'Filling', ja: '詰め具合' }, min: 0.3, max: 0.6, step: 0.01, start: at(0.35, 0.4, 0.55),
    tip: { en: 'How tightly the stones are packed: the looser, the more of them move when the pile collapses.', ja: '石の詰め具合を変えます。ゆるいほど、崩れるときに多くの石が動きます。' } },
  { id: 'viscosity', group: 'tube', vessel: 'wand', name: { en: 'Oil viscosity', ja: 'オイルの粘り' }, min: 0, max: 1, step: 0.01, start: at(0.72, 0.5, 0.52),
    tip: { en: 'How thick the oil is: the thicker, the slower the stones sink.', ja: 'オイルの粘りを変えます。粘るほど、石がゆっくり沈みます。' } },
  { id: 'mirrors', group: 'tube', name: { en: 'Mirrors', ja: '鏡の枚数' }, min: 2, max: 3, step: 1, start: at(2, 2, 3, 2),
    tip: { en: 'Two mirrors make a round pattern, three fill the whole window.', ja: '鏡の枚数を変えます。2枚は円の模様、3枚は窓全体を埋める模様になります。' } },
  { id: 'n', group: 'tube', name: { en: 'n', ja: '模様の数 n' }, min: 2, max: 12, step: 1, start: at(4, 6, 6),
    tip: { en: 'How many times the pattern repeats around the centre (two mirrors only).', ja: '中心のまわりで模様が繰り返す数を変えます（鏡2枚のときだけ）。' } },
  { id: 'reflectance', group: 'tube', name: { en: 'Mirror reflectance', ja: '鏡の反射率' }, min: 0.5, max: 1, step: 0.01, start: at(0.95, 0.95, 0.87, 0.92),
    tip: { en: 'How much light each reflection keeps: lower values darken the pattern away from the directly seen part.', ja: '鏡が光を返す割合を変えます。下げると、何度も反射した所ほど暗くなります。' } },
  { id: 'age', group: 'tube', name: { en: 'Mirror age', ja: '鏡の古さ' }, min: 0, max: 1, step: 0.01, start: at(0, 0, 0.4, 0.1),
    tip: { en: 'Seams between the mirrors, and a haze that grows with each reflection.', ja: '鏡の継ぎ目と、反射するほど増える曇りの強さを変えます。' } },

  { id: 'backlight', group: 'light', name: { en: 'Backlight', ja: '後ろの光' }, min: 0, max: 1, step: 0.01, start: at(0.01, 0, 1),
    tip: { en: 'The brightness of the plate behind the stones.', ja: '石の後ろの板の明るさを変えます。' } },
  { id: 'uneven', group: 'light', name: { en: 'Uneven light', ja: '光のむら' }, min: 0, max: 1, step: 0.01, start: at(0, 0, 0.3),
    tip: { en: 'How much the brightness and colour of the light vary from place to place.', ja: '光の明るさと色が、場所によって変わる度合いを変えます。' } },
  { id: 'sparkle', group: 'light', name: { en: 'Sparkle', ja: 'きらめき' }, min: 0, max: 2, step: 0.01, start: at(0.6, 0.8, 0),
    tip: { en: 'Small lights that make gems and coloured glass sparkle. The other pieces only get softly brighter.', ja: '宝石と色ガラスをきらめかせる小さな光の強さを変えます。ほかの具材は、やわらかく明るくなるだけです。' } },

  { id: 'swing', group: 'turning', vessel: 'dry', name: { en: 'Swing angle', ja: '回す角度' }, min: 0, max: 120, step: 1, start: at(90, 90, 120),
    tip: { en: 'How far the tube is turned to either side before it is turned back (degrees).', ja: '筒を左右へ何度まで回して戻すかを変えます。' } },
  { id: 'period', group: 'turning', vessel: 'dry', name: { en: 'Swing time', ja: '往復の時間' }, min: 4, max: 20, step: 0.5, start: at(8, 8, 8),
    tip: { en: 'How many seconds the tube takes to turn there and back.', ja: '筒が1往復する秒数を変えます。' } },
  { id: 'tilt', group: 'turning', vessel: 'wand', name: { en: 'Wand tilt', ja: 'ワンドの傾き' }, min: 10, max: 90, step: 1, start: at(90, 90, 90),
    tip: { en: 'How steeply the wand is held (90 is upright): the flatter, the slower the stones sink.', ja: 'ワンドの傾きを変えます（90 が縦）。寝かせるほど、石がゆっくり沈みます。' } },

  { id: 'mood', group: 'effects', real: 0, name: { en: 'Changing colors', ja: '時間で色が変わる' }, min: 0, max: 1, step: 1, start: at(1, 1, 1),
    tip: { en: 'When on, the gems, the cellophane and the pieces that go with it keep to two or three hues at a time, and take the next ones out of sight or, without oil, while they tumble. When off, all colours are mixed at all times, as in a real kaleidoscope.', ja: 'オンにすると、全体が2〜3色にまとまり、時間がたつと次の色に移り変わります。オフにすると、実物と同じように、いつも全部の色が混ざります。宝石と「色セロハンなどの具材」に効きます。' } },
  { id: 'iorX', group: 'effects', unit: TIMES, name: { en: 'IOR', ja: '屈折の強さ' }, min: 0.5, max: 2, step: 0.01, start: at(1, 1, 1),
    tip: { en: 'How many times as strongly as in reality the stones bend light (1× is real).', ja: '石が光を曲げる強さを、現実の何倍にするか変えます。1倍が現実と同じです。' } },
  { id: 'dispX', group: 'effects', unit: TIMES, name: { en: 'Dispersion', ja: '虹色の強さ' }, min: 0, max: 12, step: 0.1, start: at(1, 1, 1),
    tip: { en: 'How many times as strong as in reality the rainbow colours in the stones are (1× is real).', ja: '石の中に出る虹色の強さを、現実の何倍にするか変えます。1倍が現実と同じです。' } },
  { id: 'jewelry', group: 'effects', name: { en: 'Jewelry light', ja: '宝石店の照明' }, min: 0, max: 1, step: 0.01, start: at(1, 1, 0),
    tip: { en: 'The lights of a jewelry shop, which shine on the gems and not on the glass.', ja: '宝石店の照明の強さを変えます。宝石だけを照らし、ガラスには当たりません。' } },
  { id: 'bloom', group: 'effects', name: { en: 'Bloom', ja: '光のにじみ' }, min: 0, max: 1, step: 0.01, start: at(0.1, 0.2, 0),
    tip: { en: 'How strongly bright spots glow over what is around them.', ja: '明るい所からあふれる光のにじみを変えます。' } },
  { id: 'fall', group: 'effects', vessel: 'dry', real: null, name: { en: 'Falling speed', ja: '落ちる速さ' }, min: 0.1, max: 1, step: 0.01, start: at(0.3, 0.3, 1),
    tip: { en: 'How fast the stones fall when the pile collapses. In a real kaleidoscope they fall faster than at 1.', ja: '崩れるときに石が落ちる速さを変えます。現実の万華鏡では、1 よりもっと速く落ちます。' } },
  { id: 'grip', group: 'effects', vessel: 'dry', real: 0, name: { en: 'Uneven collapses', ja: '崩れ方のむら' }, min: 0, max: 1, step: 0.01, start: at(0, 0, 1),
    tip: { en: 'How much the grip of the stones wanders with time, so that the pile gives way now early and now late. In a real kaleidoscope it stays the same: 0.', ja: '石が早く崩れたり遅く崩れたりして、動きに変化が付きます。実物と同じにするなら 0 です。' } },
  { id: 'idle', group: 'effects', vessel: 'dry', real: 0, name: { en: 'Gems turning at rest', ja: '止まっている宝石の自転' }, min: 0, max: 60, step: 1, start: at(25, 25, 0),
    tip: { en: 'How fast the gems turn over by themselves while they lie still (degrees a second). In a real kaleidoscope they do not: 0. Glass never does.', ja: '止まっている宝石を自転させる速さ（1秒あたりの角度）です。ガラスは回りません。実物と同じにするなら 0 です。' } },
  { id: 'turn', group: 'effects', vessel: 'dry', real: 0, name: { en: 'Picture rotation', ja: '画面の回転' }, min: 0, max: 12, step: 0.1, start: at(6, 6, 0),
    tip: { en: 'How fast the whole picture turns, evenly and one way (degrees a second). In a real kaleidoscope it does not: 0.', ja: '画面全体をゆっくり回す速さ（1秒あたりの角度）です。実物と同じにするなら 0 です。' } },
  { id: 'stream', group: 'effects', vessel: 'wand', real: 0, name: { en: 'Endless stream', ja: '途切れない流れ' }, min: 0, max: 1, step: 1, start: at(0, 1, 1),
    tip: { en: 'When on, stones that have flowed out of sight come in again at the other side, so the stream never ends and never turns back. When off, as in a real kaleidoscope, the wand is tipped over by itself and the stones stream back.', ja: 'オンにすると、石が同じ向きに途切れず流れ続けます。オフにすると、実物のように、流れたあと自動で傾け直して、逆向きに戻ります。' } },
  { id: 'whole', group: 'effects', vessel: 'wand', real: 0, name: { en: 'Whole gems', ja: '宝石を丸ごと見せる' }, min: 0, max: 1, step: 1, start: at(0, 1, 0),
    tip: { en: 'When on, gems turn back at the mirrors and keep clear of each other, so none is cut outside the star in the middle; dimmer gems behind them fill the dark (two mirrors only). In a real kaleidoscope they do not: off.', ja: 'オンにすると、中心の模様の外で、宝石が途中で切れずに丸ごと見えます（鏡2枚のときだけ）。実物と同じにするならオフです。' } },
]);

/** Whether a knob has only the values 0 and 1: the screen shows it as a switch. */
export const isSwitch = ({ min, max, step }) => min === 0 && max === 1 && step === 1;

/** What the screen shows as the value of a knob that is no switch. @type {(knob: { step: number, unit?: Record<string, string> }, value: number, language: string) => string} */
export const valueText = ({ step, unit }, value, language) => unit ? value.toFixed(step < 0.1 ? 2 : 1) + unit[language] : step < 1 ? value.toFixed(2) : String(value);

/** What holds the stones: `vessel` of a starting point is its own, and any other can be chosen for it. */
export const VESSELS = Object.freeze([
  { id: 'dry', name: { en: 'Dry room', ja: 'ドライチェンバー' }, tip: { en: 'A round room without oil: the stones lie still, and collapse when the tube is turned.', ja: 'オイルの無い円い部屋です。石は止まっていて、筒を回すと崩れます。' } },
  { id: 'wand', name: { en: 'Oil wand', ja: 'オイルワンド' }, tip: { en: 'A long tube of oil: the stones stream past, and back once it is tipped over.', ja: 'オイルの入った細長い筒です。石が流れ、流れ切ると傾け直して逆へ流れます。' } },
]);

/** The heading of the line that names what is not real, and what the mark beside such a knob says. */
export const UNREAL = Object.freeze({
  name: { en: 'Not as in a real kaleidoscope', ja: '実物と違う所' },
  tip: { en: 'The motion this knob makes is not as in a real kaleidoscope.', ja: 'このつまみの動きは、実物の万華鏡と違います。' },
});

/** What that line says of the opals, whose colours are drawn brighter than a mirror's and whose surface is softened. */
export const OPAL_GLOW = Object.freeze({ id: 'opals', name: { en: 'Opal glow', ja: 'オパールの輝き' } });

/** The knobs that make the motion unlike a real kaleidoscope's at these values. Two of them are for gems only, `whole` for two mirrors and `mood` for gems, the traditional contents and the small bits: elsewhere they do nothing. */
export const unreal = (values, gems) => KNOBS.filter(k => k.real !== undefined && (k.vessel ?? values.vessel) === values.vessel && values[k.id] !== k.real 
  && (gems || k.id !== 'idle' && k.id !== 'whole') && (values.mirrors === 2 || k.id !== 'whole') && (values.retro || values.small || gems || k.id !== 'mood'));

/** What a click on the picture does while the panel is there. */
export const PAUSE = Object.freeze({
  name: { en: 'Click the picture to pause or resume', ja: '画をクリックすると止まる・動く' },
  tip: { en: 'Stops the motion; click again to start it. While this menu is away, the first click only brings it.', ja: '動きを止めます。もう一度クリックすると動き出します。このメニューが消えている間は、最初のクリックではメニューが出るだけです。' },
});

/** Every knob's value and the `vessel`: the starting point's, except what was changed since it was chosen. */
export const valuesOf = ({ start, changes }) => ({ vessel: changes.vessel ?? STARTS.find(s => s.id === start).vessel, ...Object.fromEntries(KNOBS.map(k => [k.id, changes[k.id] ?? k.start[start]])) });

/**
 * The state `{ start, changes }` kept in a string by JSON.stringify; the first starting point when there is none or it
 * is unreadable. Only the changes are kept, so an adjusted table reaches every knob that was left alone.
 */
export function readState(json) {
  let saved;
  try { saved = JSON.parse(json); } catch { /* unreadable: start afresh */ }
  if (!STARTS.some(s => s.id === saved?.start)) return { start: STARTS[0].id, changes: {} };
  const changes = {};
  for (const { id, min, max } of KNOBS) {
    const v = saved.changes?.[id];
    if (Number.isFinite(v)) changes[id] = Math.min(max, Math.max(min, v));
  }
  if (VESSELS.some(v => v.id === saved.changes?.vessel)) changes.vessel = saved.changes.vessel;
  return { start: saved.start, changes };
}

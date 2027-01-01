// The knobs of the trips. `name` is what the screen shows and `tip` its tooltip, each in every language of language.js.

/** The knobs that every look has. A look adds its own as `knobs`. `start` is the value with which a trip looks as it was made. */
export const KNOBS = [
  { id: 'speed', group: 'motion', min: 0.1, max: 4, step: 0.05, start: 1, name: { en: 'Speed', ja: '進む速さ' },
    tip: { en: 'How fast the camera flies. The patterns change as much faster.', ja: 'カメラの進む速さを変えます。模様の動きも一緒に速くなります。' } },
  { id: 'flow', group: 'motion', min: 0, max: 3, step: 0.05, start: 1, name: { en: 'Pattern speed', ja: '模様の速さ' },
    tip: { en: 'How much the patterns change on the way. At 0 they stand still.', ja: '進む間に模様がどれだけ動くかを変えます。0 で模様が止まります。' } },
  { id: 'bend', group: 'space', min: 0, max: 1.4, step: 0.05, start: 1, name: { en: 'Winding', ja: '道の曲がり具合' },
    tip: { en: 'How far the path swings to the sides. At 0 it is straight.', ja: '道の曲がりの大きさを変えます。0 でまっすぐになります。' } },
  { id: 'wide', group: 'space', min: 0.6, max: 1.8, step: 0.05, start: 1, name: { en: 'Field of view', ja: '視野の広さ' },
    tip: { en: 'How much of the space is seen at once.', ja: '一度に見える範囲を変えます。' } },
  { id: 'scale', group: 'space', min: 0.7, max: 1.4, step: 0.05, start: 1, name: { en: 'Pattern size', ja: '模様の大きさ' },
    tip: { en: 'How large the patterns are drawn, and with them the openings that the path goes through.', ja: '模様の大きさを変えます。通り抜ける穴の大きさも変わります。' } },
  { id: 'hue', group: 'colour', min: -180, max: 180, step: 5, start: 0, name: { en: 'Hue', ja: '色合い' },
    tip: { en: 'Turns all colours around the colour circle.', ja: '画全体の色合いを変えます。' } },
  { id: 'strength', group: 'colour', min: 0, max: 2, step: 0.05, start: 1, name: { en: 'Colour strength', ja: '鮮やかさ' },
    tip: { en: 'How strong the colours are. At 0 everything is grey.', ja: '色の鮮やかさを変えます。0 で白黒になります。' } },
  { id: 'light', group: 'colour', min: 0.4, max: 2, step: 0.05, start: 1, name: { en: 'Brightness', ja: '明るさ' },
    tip: { en: 'How bright the picture is.', ja: '画全体の明るさを変えます。' } },
];

export const GROUPS = [
  { id: 'motion', name: { en: 'Motion', ja: '動き' } },
  { id: 'space', name: { en: 'Space', ja: '空間' } },
  { id: 'colour', name: { en: 'Colour', ja: '色' } },
  { id: 'contents', name: { en: 'Contents', ja: '中に入れる物' } },
];

/** A value for every knob: those of `changes` that the knob allows, or else its start. */
export function valuesOf(knobs, changes = {}) {
  const allowed = (k, v) => k.options ? k.options.some(o => o.id === v) : typeof v === 'number' && v >= k.min && v <= k.max;
  return Object.fromEntries(knobs.map(k => [k.id, allowed(k, changes?.[k.id]) ? changes[k.id] : k.start]));
}

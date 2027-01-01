// The knobs of a trip on the screen, built from the tables of knobs.js.
import { CLOSE, comeAndGo, createNames, el, lastRow } from '../panel/panel.js';
import { GROUPS } from './knobs.js';
import { ROUND } from './path.js';

const PAUSE = { name: { en: 'Click the picture to stop and go on.', ja: '画をクリックすると、止まる・動くが切り替わります。' }, tip: { en: 'While this menu is away, the first click only brings it.', ja: 'このメニューが消えている間は、最初のクリックではメニューが出るだけです。' } };
const RESET = { name: { en: 'Back to the start values', ja: '初期値に戻す' } };
const TIME = { name: { en: 'Place on the trip', ja: '旅の位置' }, tip: { en: 'Leaps ahead or back. After an hour the trip begins again.', ja: '好きな場面へ飛びます。旅は1時間で始めに戻ります。' } };
const clock = s => `${Math.floor(s/60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Fills `root` with `knobs`. `onChange(id, value, settled)` is called for a changed knob, with `settled` once the finger or the mouse lets go of it;
 * `onReset()` for the button that puts all back; `onTime(seconds)` for a leap.
 */
export function createPanel(root, knobs, { onChange, onReset, onTime }) {
  const { named, begin } = createNames(), other = el('button', { id: 'language', type: 'button' }), rows = [];
  const slider = (item, props, digits) => {
    const input = el('input', { type: 'range', ...props }), output = el('output'), name = el('span'), row = el('label', {}, name, input, output);
    named(name, item, row);
    rows.push({ group: item.group, row });
    return { input, show: value => { input.value = value; output.textContent = digits(value); } };
  };
  const time = slider({ ...TIME, group: 'motion' }, { id: 'time', min: 0, max: ROUND - 1, step: 1 }, clock);
  time.input.addEventListener('input', () => { onTime(Number(time.input.value)); time.show(Number(time.input.value)); });
  const shows = knobs.map(k => {
    if (k.options) {
      const buttons = k.options.map(o => named(el('button', { id: `${k.id}-${o.id}`, type: 'button', onclick: () => onChange(k.id, o.id, true) }), o));
      rows.push({ group: k.group, row: el('div', { className: 'row' }, ...buttons) });
      return value => k.options.forEach((o, i) => buttons[i].setAttribute('aria-pressed', o.id === value));
    }
    const { input, show } = slider(k, { id: k.id, min: k.min, max: k.max, step: k.step }, v => k.step < 1 ? v.toFixed(2) : String(v));
    for (const type of ['input', 'change']) input.addEventListener(type, () => onChange(k.id, Number(input.value), type === 'change'));
    return show;
  });
  root.append(el('div', { className: 'row' }, named(el('button', { id: 'reset', type: 'button', onclick: onReset }), RESET)));
  for (const g of GROUPS) {
    const here = rows.filter(r => r.group === g.id).map(r => r.row);
    if (here.length) root.append(named(el('h2'), g), ...here);
  }
  root.append(named(el('p'), PAUSE), named(el('p'), CLOSE), lastRow(named, other));
  begin(other);
  comeAndGo(root);
  return {
    /** Puts the values on the screen. */
    show(values) { knobs.forEach((k, i) => shows[i](values[k.id])); },
    /** Puts the place on the trip on the screen. */
    at(seconds) { if (!root.classList.contains('away') && !time.input.matches(':active')) time.show(seconds % ROUND); }
  };
}

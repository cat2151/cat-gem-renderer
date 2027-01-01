// The kaleidoscope's knobs on the screen, built from the tables of `knobs.js`. The panel stays away until a click
// or a tap on the picture, and goes away at a click on its edge.
import { CLOSE, comeAndGo, createNames, el, lastRow } from '../panel/panel.js';
import { GROUPS, isSwitch, KNOBS, PAUSE, STARTS, UNREAL, valueText, VESSELS } from './knobs.js';

/** Where the ids of the open groups are kept, apart from the knobs: a starting point puts those back, and leaves the groups as they are. */
const OPEN = 'kaleidoscope-open';

/**
 * Fills `root` with the starting points, the knobs and the vessels, the link to the repository, the language button, and a line that names what is not real.
 * `onStart(id)` is called for a chosen starting point, also the current one; `onChange({ id: value, … })` for changed knobs and for the `vessel`.
 * `show(start, values, unreal)` puts a state on the screen; `unreal` is what is not as in a real kaleidoscope, knobs and others, as `{ id, name }`.
 */
export function createPanel(root, { onStart, onChange }) {
  const { named, begin } = createNames();
  const button = (id, item, onclick) => named(el('button', { id, type: 'button', onclick }), item);

  const other = el('button', { id: 'language', type: 'button' });
  // Below the knobs: its height changes with what it names, which would move those under it while one is dragged.
  const line = el('p', { id: 'unreal' });
  let language, marked = [], shown;
  const tellValues = () => { if (shown) for (const k of knobs) if (!isSwitch(k)) k.output.textContent = valueText(k, shown[k.id], language); };
  const tell = () => {
    line.hidden = !marked.length;
    line.textContent = `⚠ ${UNREAL.name[language]}: ${marked.map(k => k.name[language]).join(' · ')}`;
  };
  const write = to => {
    language = to;
    for (const { mark } of knobs) mark.title = UNREAL.tip[language];
    tell();
    tellValues();
  };

  const starts = STARTS.map(s => button(`start-${s.id}`, s, () => onStart(s.id)));
  const vessels = VESSELS.map(v => button(`vessel-${v.id}`, v, () => onChange({ vessel: v.id })));
  const knobs = KNOBS.map(k => {
    const input = el('input', isSwitch(k) ? { id: k.id, type: 'checkbox' } : { id: k.id, type: 'range', min: k.min, max: k.max, step: k.step }), output = el('output');
    input.addEventListener('input', () => onChange({ [k.id]: Number(isSwitch(k) ? input.checked : input.value) }));
    const name = el('span'), mark = el('i', { textContent: '⚠', hidden: true }), row = el('label', {}, name, input, output, mark);
    named(name, k, row);
    return { ...k, input, output, mark, row };
  });

  root.append(el('div', { className: 'row' }, ...starts));
  const wereOpen = (localStorage.getItem(OPEN) ?? '').split(' ');
  const groups = GROUPS.map(g => {
    const rows = knobs.filter(k => k.group === g.id).map(k => k.row);
    if (g.id === 'tube') rows.unshift(el('div', { className: 'row' }, ...vessels));
    return el('details', { id: `group-${g.id}`, open: wereOpen.includes(g.id) }, el('summary', {}, named(el('h2'), g)), ...rows);
  });
  for (const e of groups) e.addEventListener('toggle', () => localStorage.setItem(OPEN, GROUPS.filter((_, i) => groups[i].open).map(g => g.id).join(' ')));
  root.append(...groups, named(el('p'), PAUSE), named(el('p'), CLOSE), lastRow(named, other), line);
  begin(other, write);

  comeAndGo(root);

  return {
    show(start, values, unreal) {
      STARTS.forEach((s, i) => starts[i].setAttribute('aria-pressed', s.id === start));
      VESSELS.forEach((v, i) => vessels[i].setAttribute('aria-pressed', v.id === values.vessel));
      marked = unreal; tell();
      shown = values; tellValues();
      for (const k of knobs) {
        const { id, vessel, input, mark, row } = k;
        if (isSwitch(k)) input.checked = values[id] === 1;
        else input.value = values[id];
        row.hidden = vessel !== undefined && vessel !== values.vessel;
        mark.hidden = !unreal.some(k => k.id === id);
      }
      // n is the two-mirror wedge's; three mirrors always make the triangle.
      const n = knobs.find(k => k.id === 'n');
      n.input.disabled = values.mirrors === 3;
    },
  };
}

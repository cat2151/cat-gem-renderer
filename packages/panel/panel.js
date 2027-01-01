// What the panels of knobs over a picture have in common: how they come and go, and texts in two languages. Their looks are in panel.css.
import { TO_PAGES, languageButton } from '../language/language.js';

/** How far a finger goes sideways to send the panel away (px). */
const SWIPE = 40;

/** How the panel goes away. */
export const CLOSE = { name: { en: 'Click › at the left, or swipe right, to close', ja: '左端の › をクリックか、右へスワイプで閉じる' } };

/** @type {(tag: string, props?: object, ...children: any[]) => any} */
export const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };

/** The last row of knobs in every panel, as in the gem editor: the links to the page list and to the repository, and the button `other` that changes the language. `named` is from createNames(). */
export const lastRow = (named, other) => el('div', { className: 'row' },
  named(el('a', { id: 'pages', href: '../start/' }), TO_PAGES),
  el('a', { id: 'repository', href: 'https://github.com/cat2151/cat-gem-renderer', textContent: 'cat2151/cat-gem-renderer' }), other);

/** Names of things in the language of the page. */
export function createNames() {
  // Changing the language writes these again instead of building new elements, which would lose the focus.
  const texts = [];
  return {
    /** Lets `e` show the name of `item`, and `titled` its tip. Returns `e`. */
    named: (e, item, titled = e) => { texts.push({ e, item, titled }); return e; },
    /** Writes all names, and lets `button` change the language. `write(language)` does what is left. */
    begin(button, write = _language => {}) {
      languageButton(button, language => {
        for (const { e, item, titled } of texts) {
          e.textContent = item.name[language];
          if (item.tip) titled.title = item.tip[language];
        }
        write(language);
      });
    }
  };
}

/** Lets `root` come at a click or a tap on the picture, and go at a click on its edge towards the middle of the window or at a swipe to the right. Nothing else does either. */
export function comeAndGo(root) {
  const edge = el('div', { id: 'edge', textContent: '›' });
  const drawer = el('div', { id: 'drawer' });
  root.before(drawer);
  drawer.append(edge, root);
  const go = () => root.classList.add('away');
  // The click that brings the panel does nothing else, or it would also pause the motion.
  addEventListener('click', e => {
    if (!root.classList.contains('away') || root.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    root.classList.remove('away');
  }, true);
  edge.addEventListener('click', go);
  // A swipe on a slider moves its knob.
  let from = null;
  drawer.addEventListener('pointerdown', ({ pointerType, pointerId, target, clientX: x, clientY: y }) => {
    from = pointerType === 'touch' && target.type !== 'range' ? { pointerId, x, y } : null;
  });
  addEventListener('pointermove', e => {
    if (from?.pointerId !== e.pointerId) return;
    const far = e.clientX - from.x;
    if (far > SWIPE && far > 2*Math.abs(e.clientY - from.y)) { from = null; go(); }
  });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { from = null; });
}

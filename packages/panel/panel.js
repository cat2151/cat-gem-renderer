// What the panels of knobs over a picture have in common: how they come and go, and texts in two languages. Their looks are in panel.css.
import { languageButton } from '../language/language.js';

/** How long a panel stays after the last movement or key (ms). */
export const LINGER = 3000;

/** @type {(tag: string, props?: object, ...children: any[]) => any} */
export const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };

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

/** Lets `root` come when the mouse moves, a key is pressed or a finger touches the picture, and go when nothing has been done for a while. */
export function comeAndGo(root) {
  let timer, held = false, mouse = null;
  const appear = () => {
    root.classList.remove('away');
    clearTimeout(timer);
    if (!held) timer = setTimeout(() => root.classList.add('away'), LINGER);
  };
  addEventListener('mousemove', e => {
    // Browsers also send this when the page changes under a mouse that lies still, such as when it opens or the panel goes away.
    const moved = mouse && (mouse.x !== e.screenX || mouse.y !== e.screenY);
    mouse = { x: e.screenX, y: e.screenY };
    if (moved) appear();
  });
  // The touch that brings the panel does nothing else, or it would also pause the motion or press what comes up under it.
  let bringing = false;
  addEventListener('pointerdown', e => {
    bringing = e.pointerType === 'touch' && root.classList.contains('away');
    if (bringing) appear();
  }, true);
  addEventListener('click', e => { if (bringing) { bringing = false; e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener('keydown', appear);
  root.addEventListener('pointerdown', () => { held = true; appear(); });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { if (held) { held = false; appear(); } });
}

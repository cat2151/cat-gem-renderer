// What a page shows while it gets ready to draw: a turning mark, how far it is, and for how long it has been at it.
import { readLanguage } from '../language/language.js';

const WORDS = {
  en: (percent, s) => `Preparing…${percent} (${s} s)`,
  ja: (percent, s) => `準備しています…${percent}（${s}秒）`
};
// The mark is turned by the browser's compositor, so it goes on while the page is held up.
const STYLE = `#wait{position:absolute;inset:0;z-index:1;margin:auto;width:min(260px,90%);height:max-content;box-sizing:border-box;padding:14px;border-radius:12px;background:rgba(13,11,19,.75);text-align:center;color:#ddd;font:15px system-ui,sans-serif;pointer-events:none}
#wait[hidden]{display:none}
#wait i{display:block;width:26px;height:26px;margin:0 auto 12px;box-sizing:border-box;border:3px solid #453d58;border-top-color:#dcd3f0;border-radius:50%;animation:wait-turn 1s linear infinite!important;will-change:transform}
#wait progress{width:100%;accent-color:#dcd3f0}
@keyframes wait-turn{to{transform:rotate(1turn)}}`;
// A step of the work lasts about this long (ms) before the page shows how far it is.
const WORK = 30;

const pause = ms => new Promise(ok => setTimeout(ok, ms));

/** The sign in the middle of `host`, whose position is not static, or of the window. Hidden until it is told something. */
export function createWait(host = document.body) {
  const root = document.createElement('div'), bar = document.createElement('progress'), words = document.createElement('div'), style = document.createElement('style');
  root.id = 'wait'; root.role = 'status'; root.hidden = true;
  root.append(document.createElement('i'), bar, words);
  style.textContent = STYLE;
  document.head.append(style);
  host.append(root);
  let since = 0;
  const wait = {
    /** `done` is from 0 to 1, or undefined where nobody knows. */
    tell(/** @type {number | undefined} */ done = undefined) {
      if (root.hidden) { since = performance.now(); root.hidden = false; }
      if (done === undefined) bar.removeAttribute('value'); else bar.value = done;
      const text = WORDS[readLanguage()](done === undefined ? '' : ` ${Math.floor(100 * done)}%`, Math.floor((performance.now() - since) / 1000));
      if (words.textContent !== text) words.textContent = text;
    },
    end() { root.hidden = true; words.textContent = ''; },
    /** Shows the sign, and gives the browser the time to paint it before work that holds up the page. */
    async begin(/** @type {number | undefined} */ done = undefined) { wait.tell(done); await pause(30); },
    /** Calls a stepper() until its work is done, and shows how far it is in between. */
    async until(work) { for (let done; (done = work(WORK)) !== 1;) { wait.tell(done); await pause(10); } },
  };
  return wait;
}

/**
 * Takes generators apart that yield `{ done, idle }`: `done` as tell() takes it, below 1, and `idle` when the page should come first, as while a shader is
 * compiled. Gives a function that goes on for about `ms` at each call and returns `done`, 1 at the end.
 * @param {WebGL2RenderingContext} gl  what the generator draws with; the default framebuffer is bound after each step
 * @param {Iterator<{ done?: number, idle?: boolean }>} parts
 */
export function stepper(gl, parts) {
  const px = new Uint8Array(4);
  return ms => {
    const end = performance.now() + ms;
    for (;;) {
      const { done, value } = parts.next();
      if (done) return 1;
      if (value.idle) return value.done;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // waits for the GPU
      if (performance.now() > end) return value.done;
    }
  };
}

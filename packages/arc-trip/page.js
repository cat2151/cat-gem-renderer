// The page of a trip: it flies on by itself, a click brings the panel with its knobs, and the next one stops the trip or lets it go on.
import { createTimer } from '../kaleidoscope/pace.js';
import { valuesOf } from './knobs.js';
import { createPanel } from './panel.js';
import { FADE } from './path.js';
import { LINES } from './shader.js';
import { contextOf, createView, knobsOf } from './view.js';
import { createWait } from '../wait/wait.js';

// Milliseconds of the GPU: above this for so many frames in a row, 60 frames a second are at risk.
const SLOW = 14, FRAMES = 8;
// The longest step of the trip in one frame, so that a stall holds the camera up instead of making it jump.
const MAX_FRAME = 0.1;
// How far into the trip `?random` may begin, in seconds. All balls up to there are worked out first: for the whole hour that takes 3 s, for this much 0.6 s.
const BEGIN = 600;

const fail = msg => { const e = document.getElementById('err'); e.style.display = 'block'; e.textContent = msg; };

/** Starts the trip on the page's canvas. `look` is what the walls look like, see shader.js; its `develop`, if it has one, puts each picture on the screen. */
export async function fly(look = LINES) {
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view')), drawn = look.develop ? new OffscreenCanvas(1, 1) : canvas;
  if (!contextOf(drawn)) return fail('WebGL2 is not available in this browser.');
  const wait = createWait();
  await wait.begin();
  // The knobs are kept for each page on its own. `?random` leaves them out, as one may have forgotten them; they stay kept until a knob is moved, and until then a reload is random again.
  const random = new URLSearchParams(location.search).has('random');
  const knobs = knobsOf(look), store = `trip ${location.pathname}`, kept = () => { try { return JSON.parse(localStorage.getItem(store)); } catch { return null; } };
  let values = valuesOf(knobs, random ? null : kept());
  const view = createView(drawn, look, values), screen = look.develop && canvas.getContext('2d');
  // `share` of the window's pixels are drawn. It only goes down until the window changes: back and forth would show.
  let share = 1, slow = 0, size = '';
  const timer = createTimer(contextOf(drawn), (ms, width) => {
    if (width !== canvas.width) return;
    slow = ms > SLOW ? slow + 1 : 0;
    if (slow === FRAMES) { slow = 0; share = Math.max(0.3, share*0.8); }
  });
  const fit = () => {
    const now = [innerWidth, innerHeight, devicePixelRatio].join();
    if (now !== size) { size = now; share = 1; slow = 0; }
    const [w, h] = [innerWidth, innerHeight].map(v => Math.max(1, Math.round(v*devicePixelRatio*share)));
    for (const c of new Set([canvas, drawn])) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  };

  let shot = null;
  window.arcTrip = {
    /**
     * A canvas of the trip `time` seconds after the start, with the knobs as they are now.
     * The same arguments give the same picture, and the screen is left alone.
     * The canvas is drawn over by the next call.
     */
    picture({ width, height, time }) {
      if (!shot) {
        const large = new OffscreenCanvas(1, 1);
        shot = { large, view: createView(large, look, values), small: new OffscreenCanvas(1, 1) };
      }
      const { large, view, small } = shot;
      // twice the size, for smooth lines
      if (large.width !== 2*width || large.height !== 2*height) { large.width = 2*width; large.height = 2*height; small.width = width; small.height = height; }
      view.set(values);
      view.prepare(time, true);
      view.draw(time);
      const c = small.getContext('2d');
      if (look.develop) look.develop(c, large, width, height);
      else { c.imageSmoothingQuality = 'high'; c.drawImage(large, 0, 0, width, height); }
      return small;
    }
  };

  // drift: see view.js. making: the work on what the walls hold, after a change of a knob that is slow.
  let paused = false, time = 0, drift = 0, making = null;
  // `?random` begins somewhere on the way, after the dark of the start.
  if (random) time = FADE + Math.random()*(BEGIN - FADE);
  const change = (to, settled) => {
    drift += (values.flow - to.flow)*time;
    // A slow knob waits until it is let go of.
    const slow = knobs.filter(k => k.slow), redo = settled && slow.some(k => to[k.id] !== made[k.id]);
    values = to;
    if (redo) made = to;
    view.set({ ...values, ...Object.fromEntries(slow.map(k => [k.id, made[k.id]])) });
    if (redo) making = view.opening(time, drift);
    size = '';   // other values may leave time for all pixels again
    localStorage.setItem(store, JSON.stringify(values));
    if (location.search) history.replaceState(null, '', location.pathname);
    panel.show(values);
  };
  let made = values;
  const panel = createPanel(document.getElementById('panel'), knobs, {
    onChange: (id, value, settled) => change({ ...values, [id]: value }, settled),
    onReset: () => { drift = 0; change(valuesOf(knobs), true); drift = 0; },
    onTime: to => { drift = 0; time = to; }
  });
  panel.show(values);
  canvas.addEventListener('click', () => { paused = !paused; });
  fit();
  try { await wait.until(() => view.reach(time) ? 1 : undefined); await wait.until(view.opening(time)); }
  catch (e) { fail(e.message); throw e; }
  let last = performance.now();
  const frame = now => {
    requestAnimationFrame(frame);
    if (making) {
      const done = making(30);
      if (done !== 1) { wait.tell(done); last = now; return; }
      making = null;
    }
    if (!view.reach(time)) { wait.tell(); last = now; return; }
    if (!view.ready(time)) { last = now; return; }
    if (!paused) time += values.speed*Math.min(MAX_FRAME, Math.max(0, now - last)/1000);
    last = now;
    fit();
    // Not timed: fewer pixels would not make it faster.
    view.prepare(time, false, drift);
    timer.begin();
    view.draw(time, drift);
    timer.end(canvas.width);
    look.develop?.(screen, drawn, canvas.width, canvas.height);
    wait.end();
    panel.at(time);
    document.body.dataset.ready = '1';
  };
  requestAnimationFrame(frame);
}

import { DT } from '../chamber/chamber.js';
import { contextOf, createView, sampling } from './view.js';
import { OPAL_GLOW, readState, STARTS, unreal, valuesOf } from './knobs.js';
import { isOpal, SEED } from './scene.js';
import { createVessel, MOODS } from './vessel.js';
import { createPanel } from './panel.js';
import { createWait } from '../wait/wait.js';
import { createPace, createTimer } from './pace.js';
{
const $ = id => /** @type {any} */ (document.getElementById(id));   // any kind of element
const fail = msg => { const e = $('err'); e.style.display = 'block'; e.textContent = msg; };
// While paused, a frame works this long (ms) on the fine still picture, so the knobs stay quick.
const STILL_WORK = 8;
// Simulated time per frame is capped: a slow frame then slows the motion instead of making the stones jump.
const MAX_FRAME = 0.1;
// The same when a thousand small stones take long to move: a frame spends at most this long (ms) on it.
const MOTION_WORK = 11;
const STORE = 'kaleidoscope';

const view = $('view');
if (!contextOf(view)) fail('WebGL2 is not available in this browser.');
else {
  const wait = createWait();
  await wait.begin(0);

  let state = readState(localStorage.getItem(STORE)), values, vessel, dirty;
  // A link may ask for a starting point. It counts only once: a later reload keeps what was chosen since.
  const query = new URLSearchParams(location.search), random = query.has('random'), { id: asked } = STARTS.find(s => s.id === query.get('start')) ?? {};
  // `?random` leaves out the knobs of an earlier visit, which one may have forgotten, and begins with any of the moods. To begin later in the motion instead would take seconds: the stones have to be moved all the way there.
  let first = random ? Math.floor(Math.random() * MOODS.length) : 0;
  if (random || asked && asked !== state.start) state = { start: asked ?? state.start, changes: {} };
  const setState = (to, keep = true) => {
    state = to; values = valuesOf(state); dirty = true;
    if (vessel) vessel.set(values); else vessel = createVessel(values, SEED, first);
    if (keep) {
      localStorage.setItem(STORE, JSON.stringify(state));
      if (location.search) history.replaceState(null, '', location.pathname);
    }
    panel.show(state.start, values, [...unreal(values, vessel.looks.some(l => l.kind === 'gem')), ...(vessel.looks.some(isOpal) ? [OPAL_GLOW] : [])]);
  };
  const panel = createPanel($('panel'), {
    // Fresh stones: those left by the last starting point may just have gone out of the wand's view.
    onStart: start => { vessel = null; first = 0; setState({ start, changes: {} }); },
    onChange: changes => setState({ start: state.start, changes: { ...state.changes, ...changes } }),
  });

  const screen = createView(view), pace = createPace();
  // A frame's time is the script's and the GPU's; `tag` holds the script's and the detail it was drawn with.
  const timer = createTimer(contextOf(view), (ms, { script, detail }) => { if (detail === pace.detail) pace.took(script + ms); });
  const show = since => {
    const { detail } = pace;
    timer.begin();
    screen.draw(vessel.poses(), vessel.looks, values, { detail, gradual: true, angle: vessel.angle() });
    timer.end({ script: performance.now() - since, detail });
  };
  // Resizing clears the canvas, so it is done right before a draw and only when the window's size in device pixels changed.
  const fit = () => {
    const [w, h] = [view.clientWidth, view.clientHeight].map(v => Math.max(1, Math.round(v * devicePixelRatio)));
    if (view.width !== w || view.height !== h) { screen.resize(w, h); dirty = true; }
  };
  setState(state, !random);   // until a knob is moved, the earlier ones stay kept and a reload is random again
  screen.resize(view.width, view.height); fit();
  try { await wait.until(screen.opening(vessel.poses(), vessel.looks, values, { detail: pace.detail, gradual: true, angle: vessel.angle() })); }
  catch (e) { fail(e.message); throw e; }
  finally { wait.end(); }
  screen.prepare();

  let paused = false, still = null;
  view.addEventListener('click', () => { paused = !paused; });

  let shot = null;
  window.kaleidoscope = {
    /**
     * A size × size canvas of the tube `time` seconds after the page would have opened with the knobs as they are now.
     * `passes` is how many samples of the stones each pixel has. The same arguments give the same picture, and the screen is left alone.
     * Throws when the GPU lost the drawing, and the next call starts afresh.
     * The canvas is drawn over by the next call; times in ascending order are the fast way to make a movie.
     */
    picture({ size, passes, time }) {
      const key = JSON.stringify([size, passes, values, first]);
      if (shot?.key !== key) {
        shot?.view.dispose();
        shot = { key, view: createView(new OffscreenCanvas(size, size)), vessel: null, steps: 0 };
        shot.view.resize(size, size);
      }
      const steps = Math.round(time / DT);
      if (!shot.vessel || steps < shot.steps) { shot.vessel = createVessel(values, SEED, first); shot.steps = 0; }
      for (; shot.steps < steps; shot.steps++) shot.vessel.step(DT);
      const { view, vessel } = shot;
      view.draw(vessel.poses(), vessel.looks, values, { ...sampling(passes), angle: vessel.angle() });
      if (!view.alive()) { shot = null; throw Error('the graphics context was lost while drawing'); }
      return view.canvas;
    },
  };
  document.body.dataset.ready = '1';
  let last = performance.now(), due = 0;
  const frame = now => {
    const since = performance.now();
    if (!paused) due += Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    for (; due >= DT && performance.now() - since < MOTION_WORK; due -= DT) { vessel.step(DT); dirty = true; }
    due %= DT;
    fit();
    if (dirty) { show(since); still = null; }
    else if (paused) {
      still ??= { work: screen.still(vessel.poses(), vessel.looks, values, { angle: vessel.angle() }), done: false };
      still.done ||= still.work(STILL_WORK) === 1;
    }
    dirty = false;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
}

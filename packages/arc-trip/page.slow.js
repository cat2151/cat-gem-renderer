// Opens packages/arc-trip/, packages/kaleidoscope-3d/ and packages/kaleidoscope-3d-gems/ in headless Chromium and looks at what they draw. Skipped when Playwright's Chromium is not installed.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { CHROMIUM_ARGS } from '../gem-cli/chromium-args.mjs';
import { GEMS } from '../kaleidoscope-3d-gems/shader.js';
import { PIECES } from '../kaleidoscope-3d/shader.js';
import { start } from '../start/start.mjs';
import { KNOBS } from './knobs.js';

const here = dirname(fileURLToPath(import.meta.url));
let browser, served, skip = false;

before(async () => {
  const { chromium } = await import('playwright');
  try { browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS }); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) { skip = true; return; } throw e; }
  served = await start(0);
});
after(async () => {
  await browser?.close();
  if (served) { served.server.closeAllConnections(); served.server.close(); await once(served.server, 'close'); }
});

// At the left edge, where the panel does not reach.
const bring = async page => { if (await page.evaluate(() => document.getElementById('panel').classList.contains('away'))) await page.mouse.click(20, 200); };
/** Stops the trip or lets it go on: the first click only brings the panel. */
const toggle = async page => { await bring(page); await page.mouse.click(20, 200); };

// least: the mean and the spread that a picture has at least. The gems lie in the dark.
for (const { name, least } of [{ name: 'arc-trip', least: [30, 20] }, { name: 'kaleidoscope-3d', least: [30, 20] }, { name: 'kaleidoscope-3d-gems', least: [20, 10] }]) describe(name, () => {
  let page;
  const errors = [];
  before(async () => {
    if (skip) return;
    page = await browser.newPage({ viewport: { width: 480, height: 270 } });
    page.on('pageerror', e => errors.push(e.message));
    // How often the page shows how far it is before it flies.
    await page.addInitScript(() => { window.told = new Set(); const look = () => { const wait = document.getElementById('wait'); if (wait && !wait.hidden) window.told.add(wait.textContent); requestAnimationFrame(look); }; look(); });
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(new URL(`../${name}/`, served.url).href);
    await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 });
  });

  after(() => page?.close());

  /** What picture() draws: its size, the mean of its pixels, how much they differ from that, and how colourful they are; `data` for comparing. */
  const look = (time, width = 320, height = 180) => page.evaluate(view => {
    const canvas = window.arcTrip.picture(view), { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let mean = 0, spread = 0, colour = 0;
    for (let i = 0; i < data.length; i += 4) { mean += data[i + 1]; colour += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]); }
    const n = data.length/4;
    mean /= n; colour /= n;
    for (let i = 0; i < data.length; i += 4) spread += Math.abs(data[i + 1] - mean)/n;
    return { size: [canvas.width, canvas.height], mean, spread, colour, data: [...data].join() };
  }, { width, height, time });

  test('file:// shows how to open the page', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const page = await browser.newPage();
    t.after(() => page.close());
    await page.goto(pathToFileURL(join(here, '..', name, 'index.html')).href);
    assert.match(await page.textContent('#err'), /npx serve \./);
  });

  test('the page tells that it gets ready, until it flies', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const told = await page.evaluate(() => [...window.told]);
    assert.match(told[0], /^Preparing….* \(0 s\)$/);
    if (name !== 'arc-trip') assert.ok(told.length > 5, told.join());   // it has sheets to paint, whose share is known
    assert.equal(await page.isVisible('#wait'), false);
  });

  test('pictures of the road, of the ball ahead and in balls are colourful patterns, and all different', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const seen = new Set();
    for (const time of [10, 58, 66, 112, 195, 3000]) {
      const { size, mean, spread, colour, data } = await look(time);
      assert.deepEqual(size, [320, 180]);
      assert.ok(mean > least[0] && mean < 225 && spread > least[1] && colour > 10, `${time} s: mean ${mean}, spread ${spread}, colour ${colour}`);
      seen.add(data);
    }
    assert.equal(seen.size, 6);
  });

  test('the same moment is the same picture, also after another size and a later time', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const first = await look(66);
    assert.deepEqual((await look(130, 200, 200)).size, [200, 200]);
    assert.equal((await look(66)).data, first.data);
  });

  test('the page flies on by itself, stops at a click and goes on at the next', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const shown = () => page.evaluate(() => new Promise(ok => requestAnimationFrame(() => ok(/** @type {HTMLCanvasElement} */ (document.getElementById('view')).toDataURL()))));
    const later = async () => { await page.waitForTimeout(500); return shown(); };
    assert.notEqual(await shown(), await later());
    await toggle(page);
    await page.waitForTimeout(1000);   // the pieces and gems of the 3D kaleidoscopes take some frames to catch up with the moment
    assert.equal(await shown(), await later());
    await toggle(page);
    assert.notEqual(await shown(), await later());
  });

  // As a finger moves a knob: many values on the way, and then it lets go.
  const setKnob = (id, value) => page.evaluate(([id, value]) => {
    const e = /** @type {HTMLInputElement} */ (document.getElementById(id));
    e.value = String(value);
    for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true }));
  }, [id, value]);
  // The page takes a frame to begin with what a knob asks for.
  const settled = async () => { await page.waitForTimeout(100); await page.waitForFunction(() => document.getElementById('wait').hidden, null, { timeout: 30000 }); };
  const knobs = [...KNOBS, ...({ 'kaleidoscope-3d': PIECES, 'kaleidoscope-3d-gems': GEMS }[name]?.knobs ?? [])];

  test('every knob but the speed changes the picture, and back at the start values it is the one before', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const before = await look(27);
    for (const k of knobs.filter(k => k.id !== 'speed')) {
      if (k.options) await page.evaluate(id => document.getElementById(id).click(), `${k.id}-${k.options.at(-1).id}`);
      else await setKnob(k.id, k.max);
      assert.notEqual((await look(27)).data, before.data, k.id);
      await page.evaluate(() => document.getElementById('reset').click());
      await settled();
    }
    assert.equal((await look(27)).data, before.data);
  });

  test('a leap far ahead and a faster trip', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    // The panel tells the place only while it is there.
    const place = async () => { await bring(page); await page.waitForTimeout(300); return Number(await page.inputValue('#time')); };
    await setKnob('time', 3000);
    await settled();
    const from = await place();
    assert.ok(from >= 3000 && from < 3010, `${from}`);
    await setKnob('speed', 4);
    await page.waitForTimeout(1500);
    const to = await place();
    assert.ok(to - from >= 4, `${to}`);
    await setKnob('speed', 1);
  });

  test('the knobs are kept for the next visit, and the button puts them back', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    await setKnob('hue', 90);
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 });
    assert.equal(await page.inputValue('#hue'), '90');
    await page.evaluate(() => document.getElementById('reset').click());
    assert.equal(await page.inputValue('#hue'), '0');
  });

  test('?random begins somewhere on the trip with the start values, and leaves the kept knobs alone until one is moved', async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
    t.after(() => page.close());
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { Math.random = () => 0.5; });
    const place = async () => {
      await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 });
      await bring(page);
      await page.waitForTimeout(300);
      return Number(await page.inputValue('#time'));
    };
    const plain = new URL(`../${name}/`, served.url).href, knob = id => page.inputValue(id);
    const move = (id, value) => page.evaluate(([id, value]) => { const e = /** @type {HTMLInputElement} */ (document.getElementById(id)); e.value = value; for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true })); }, [id, value]);
    await page.goto(plain);
    await place();
    await move('hue', '90');
    await page.goto(`${plain}?random`);
    for (const again of [false, true]) {
      if (again) await page.reload();
      const from = await place();
      assert.ok(from >= 302 && from < 312, `${from}`);
      assert.equal(await knob('#hue'), '0');
    }
    await page.goto(plain);
    assert.ok(await place() < 10);
    assert.equal(await knob('#hue'), '90', 'still kept');
    await page.goto(`${plain}?random`);
    await place();
    await move('speed', '2');
    assert.equal(new URL(page.url()).search, '');
    await page.reload();
    await place();
    assert.deepEqual([await knob('#hue'), await knob('#speed')], ['0', '2']);
  });

  test('no errors on the page', t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    assert.deepEqual(errors, []);
  });
});

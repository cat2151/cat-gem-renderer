// Drives packages/gem-editor/index.html in headless Chromium: the help on file://; choosing a Motion
// sets Frames (and Amount) to that motion's defaults; the rows and the motions that show and hide; Color 2's empty value; Fluorescence; Silk;
// a paused preview adding passes; a playing preview's fire; the preview reacting to each control; a saved frame matching the CLI's render page (packages/gem-cli/harness.html);
// the resets and Auto-rotate; two fingers on the picture; the cut that comes with a gem; settings remembered with a gem or a cut that is not offered; the breakdown under the picture and the marks on the controls;
// the JSON in each export, and drawing and opening a saved PNG again from it; the button that changes the language;
// the order of the sections and of what is in them.
// Skipped when Playwright's Chromium is not installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ANIM_AMOUNT, ANIM_FRAMES, DEFAULT_PARAMS, GEM_CUT, GEM_PLACE, MATERIALS, METALS, METALWORK, VERSION } from '../gem/gem-renderer.js';
import { RULES } from '../gem/realism.js';
import { GEM_NAMES } from '../gem/gem-names.js';
import { realismOf } from '../gem/realism.js';
import { CONTROLS, LINES, SHOW_NAMES, TEXTS, resetFor } from './labels.js';
import { jsonIn, withJSON } from './png-json.js';
import { readPNG, compare, stats } from '../../tools/frame-stats.mjs';
import { CHROMIUM_ARGS } from '../gem-cli/chromium-args.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };

let browser, srv, base, skip = false;
before(async () => {
  const { chromium } = await import('playwright');
  try { browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS }); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) { skip = true; return; } throw e; }
  srv = await new Promise(ok => {
    const s = createServer(async (req, res) => {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const p = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
      if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
      try { const body = await readFile(p); res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(body); }
      catch { res.writeHead(404).end(); }
    }).listen(0, '127.0.0.1', () => ok(s));
  });
  base = `http://127.0.0.1:${srv.address().port}/packages/gem-editor/`;
});
// Auto-rotate turns a fresh page's gem; tests that compare pictures or passes need it to stand still.
// The checkbox is hidden while the gem lies on a table, so it is not clicked.
const tour = (page, on) => page.evaluate(on => { const e = document.getElementById('c-tour'); if (e.checked !== on) { e.checked = on; e.dispatchEvent(new Event('input')); } }, on);
const holdStill = async page => { await tour(page, false); await page.click('#reset'); };
// The gem alone, twinkling, for the tests of how a gem itself is drawn.
const bare = page => input(page, 'c-bg', 'transparent');
// The paused preview once all its passes are in. Pictures taken earlier average as many passes as the load let through, and
// differ by that alone.
const finished = async page => readPNG(Buffer.from((await page.evaluate(() => new Promise(done => {
  const look = () => {
    const [passes, all] = document.getElementById('pass').textContent.split('/');
    if (passes === all) done(/** @type {HTMLCanvasElement} */ (document.getElementById('cv')).toDataURL('image/png')); else requestAnimationFrame(look);
  };
  requestAnimationFrame(() => requestAnimationFrame(look));   // the first tick after a change draws it, and counts from 1 again
}))).split(',')[1], 'base64'));
// The preview right after the tick that draws the last change, which may have to wait for shaders.
const firstShot = async page => readPNG(Buffer.from((await page.evaluate(() => new Promise(done => {
  const look = () => { if (document.getElementById('wait').hidden) done(/** @type {HTMLCanvasElement} */ (document.getElementById('cv')).toDataURL('image/png')); else requestAnimationFrame(look); };
  requestAnimationFrame(look);
}))).split(',')[1], 'base64'));
after(async () => { await browser?.close(); srv?.close(); });

test('file:// shows how to open the page', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.goto(pathToFileURL(resolve(root, 'packages/gem-editor/index.html')).href);
  assert.match(await page.textContent('#err'), /npx serve \./);
  assert.ok(await page.isVisible('#err'));
});

test('choosing a Motion sets Frames and Amount to its defaults, also after Frames was changed by hand', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#c-frames');
  const read = () => page.evaluate(() => ({ frames: +document.getElementById('c-frames').value, shown: document.getElementById('o-frames').textContent, amount: +document.getElementById('c-amount').value, json: JSON.parse(document.getElementById('json').value) }));
  await bare(page);   // on a table the motions of the lights cannot be chosen
  for (const anim of ['lights', 'both', 'spin', 'twinkle', 'sway', 'none']) {
    await page.selectOption('#c-anim', anim);
    const s = await read();
    assert.equal(s.frames, ANIM_FRAMES[anim], `${anim}: Frames slider`);
    assert.equal(s.shown, String(ANIM_FRAMES[anim]), `${anim}: Frames label`);
    assert.equal(s.json.frames, ANIM_FRAMES[anim], `${anim}: params JSON`);
    if (anim !== 'none') assert.equal(s.amount, ANIM_AMOUNT[anim], `${anim}: Amount slider`);
  }
  await page.evaluate(() => { const e = document.getElementById('c-frames'); e.value = 24; e.dispatchEvent(new Event('input')); });
  assert.equal((await read()).json.frames, 24);
  await page.selectOption('#c-anim', 'lights');
  assert.equal((await read()).json.frames, ANIM_FRAMES.lights);
  await page.selectOption('#c-anim', 'none');
  await page.click('[data-w="white"]');
  assert.equal((await read()).json.frames, 360, 'a way to show the gem brings the frames of its motion');
});

test('on a table the motions that turn the lights are neither listed nor to be chosen, afloat all motions are', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  const motions = () => page.evaluate(() => {
    const all = [.../** @type {HTMLSelectElement} */ (document.getElementById('c-anim')).options];
    return [all.filter(o => o.hidden && o.disabled).map(o => o.value), all.filter(o => !o.hidden && !o.disabled).map(o => o.value)];
  });
  assert.deepEqual(await motions(), [['lights', 'both', 'twinkle'], ['spin', 'sway', 'none']], 'the diamond in its room');
  await page.selectOption('#c-bg', 'checkTable');
  assert.deepEqual((await motions())[0], ['lights', 'both', 'twinkle'], 'on the table that turns');
  await bare(page);
  assert.deepEqual(await motions(), [[], ['lights', 'spin', 'both', 'twinkle', 'sway', 'none']], 'afloat');
  await page.selectOption('#c-anim', 'lights');
  await page.selectOption('#c-bg', 'cabinet');
  assert.equal((await params(page)).anim, 'spin', 'a table brings a motion that it has');
  assert.deepEqual((await motions())[0], ['lights', 'both', 'twinkle']);
});

test('Depth of field shows only with Perspective, and Focus only when Depth of field is above 0', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#c-dof', { state: 'attached' });
  const shown = () => page.evaluate(() => ['dof', 'focus'].map(k => document.getElementById('row-' + k).style.display !== 'none'));
  const set = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);
  await set('c-persp', false);
  assert.deepEqual(await shown(), [false, false]);
  await set('c-persp', true);
  assert.deepEqual(await shown(), [true, false]);
  await set('c-dof', 0.4);
  assert.deepEqual(await shown(), [true, true]);
  await set('c-focus', -0.5);
  const json = await page.evaluate(() => JSON.parse(document.getElementById('json').value));
  assert.equal(json.dof, 0.4);
  assert.equal(json.focus, -0.5);
});

test('Color 2 stays empty and shows Color until picked, and a material chip empties it again', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#c-color2', { state: 'attached' });
  const read = () => page.evaluate(() => ({ shown: document.getElementById('c-color2').value, json: JSON.parse(document.getElementById('json').value).color2 }));
  const set = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);
  await page.evaluate(() => document.querySelector('[data-m="diamond"]').click());
  await set('c-color', '#123456');
  assert.deepEqual(await read(), { shown: '#123456', json: '' });
  await set('c-color2', '#ff6633');
  assert.deepEqual(await read(), { shown: '#ff6633', json: '#ff6633' });
  await page.evaluate(() => document.querySelector('[data-m="sapphire"]').click());
  assert.deepEqual(await read(), { shown: '#3a6cff', json: '' });
  await page.evaluate(() => document.querySelector('[data-m="ruby"]').click());
  assert.deepEqual(await read(), { shown: '#ff6a2a', json: '#ff6a2a' });
  await page.evaluate(() => document.querySelector('[data-m="sapphire"]').click());
  assert.deepEqual(await read(), { shown: '#3a6cff', json: '' });
});

test('Fluorescence shows only with absorption, and a material chip resets it', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#c-fluor', { state: 'attached' });
  const read = () => page.evaluate(() => ({ shown: document.getElementById('row-fluor').style.display !== 'none', json: JSON.parse(document.getElementById('json').value).fluor }));
  const set = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);
  await page.evaluate(() => document.querySelector('[data-m="diamond"]').click());
  assert.equal((await read()).shown, false);
  await page.evaluate(() => document.querySelector('[data-m="ruby"]').click());
  assert.deepEqual(await read(), { shown: true, json: 0.15 });
  await set('c-fluor', 0.6);
  assert.deepEqual(await read(), { shown: true, json: 0.6 });
  await page.evaluate(() => document.querySelector('[data-m="sapphire"]').click());
  assert.deepEqual(await read(), { shown: true, json: 0 });
});

test('Silk goes into the params JSON, and a material chip resets it', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#c-silk', { state: 'attached' });
  const silk = () => page.evaluate(() => JSON.parse(document.getElementById('json').value).silk);
  await page.evaluate(() => document.querySelector('[data-m="ruby"]').click());
  await page.evaluate(() => { const e = document.getElementById('c-silk'); e.value = 0.8; e.dispatchEvent(new Event('input')); });
  assert.equal(await silk(), 0.8);
  await page.evaluate(() => document.querySelector('[data-m="sapphire"]').click());
  assert.equal(await silk(), 0);
});

test('a paused preview adds passes up to the limit, comes nearer to the finished picture, and starts over when a slider moves', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 400 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#c-spec', { state: 'attached' });
  const set = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);
  await holdStill(page);
  await bare(page);
  const png = url => readPNG(Buffer.from(url.split(',')[1], 'base64'));
  // Runs in the rAF callback right after the editor's tick, so it sees the canvas and counter that tick left.
  // `change` is [id, value] of a slider to move just before that tick; moved in a call of its own, more ticks slip in between.
  const afterTick = change => page.evaluate(change => new Promise(r => {
    if (change) { const e = document.getElementById(change[0]); e.value = change[1]; e.dispatchEvent(new Event('input')); }
    requestAnimationFrame(() => r({
      url: document.getElementById('cv').toDataURL('image/png'), shown: !document.getElementById('passw').hidden,
      pass: document.getElementById('pass').textContent
    }));
  }), change);
  // The same params drawn by a fresh renderer: once as the preview does (`single`), and spec 8 at 4x supersampling (`truth`).
  const reference = (add = 1) => page.evaluate(async add => {
    const { createRenderer } = await import('../gem/gem-renderer.js');
    const P = JSON.parse(document.getElementById('json').value), cv = document.getElementById('cv');
    const frame = +document.getElementById('fno').textContent.split('/')[0] - 1;
    const c = document.createElement('canvas'); c.width = c.height = cv.width;
    const r = createRenderer(c); r.drawToCanvas(P, { frame, add, even: true }); const single = c.toDataURL('image/png');
    const img = r.render({ ...P, spec: 8 }, { size: cv.width, supersample: 4, passes: 1, frame }); r.dispose();
    return { single, truth: { width: img.width, height: img.height, data: Array.from(img.data) } };
  }, add);
  const passesStayHidden = async () => { for (let i = 0; i < 12; i++) assert.equal((await afterTick()).shown, false); };

  await set('c-disp', 0.16);
  await set('c-spec', 3);
  await passesStayHidden(); // playing (twinkle)
  // Stopped in the middle of the loop, where the picture has the most detail.
  await page.waitForFunction(() => {
    const frame = parseInt(document.getElementById('fno').textContent);
    if (frame < 40 || frame > 80) return false;
    document.getElementById('play').click();
    return true;
  });
  await page.waitForFunction(() => parseInt(document.getElementById('pass').textContent) >= 32, null, { timeout: 180000 });
  const full = png((await afterTick()).url), ref = await reference(), truth = { ...ref.truth, data: Uint8Array.from(ref.truth.data) }, single = png(ref.single);
  const d1 = compare(single, truth).mean, d32 = compare(full, truth).mean;
  t.diagnostic(`vs truth: 1 pass ${d1.toFixed(3)} -> 32+ passes ${d32.toFixed(3)}`);
  assert.ok(d32 < d1, 'closer to the truth');

  const moved = await afterTick(['c-disp', 0.2]);
  const n = parseInt(moved.pass);
  assert.ok(n >= 1 && n <= 16, `the counter starts over: ${moved.pass}`);
  const fresh = png((await reference(n)).single);
  assert.ok(compare(png(moved.url), fresh).max <= 2, 'the first draw after the change has passes of the new value only');
  await page.waitForFunction(() => parseInt(document.getElementById('pass').textContent) >= 4, null, { timeout: 60000 });

  await page.click('#play');
  await passesStayHidden();
  await set('c-spec', 1);
  await page.click('#play');
  await page.waitForFunction(() => parseInt(document.getElementById('pass').textContent) >= 4, null, { timeout: 60000 }); // one wavelength still gets smoother edges
});

test('a playing preview shows the colours between the wavelength bands, without more flicker', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 400 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#c-spec', { state: 'attached' });
  await holdStill(page);
  await bare(page);
  await input(page, 'c-disp', 0.16);
  await input(page, 'c-spec', 3);
  // Six reads of the playing preview (twinkle), each a different frame from the read before. It shows the mean of its last
  // 8 passes, so after a change or a hitch (the GPU busy with another test) it still holds passes of long-gone frames and
  // catches up over the next ones: the reads start over once 8 new passes are in.
  const reads = await page.evaluate(async () => {
    const text = id => document.getElementById(id).textContent, pass = () => parseInt(text('pass')), HITCH = 6;
    const [frame, loop] = [() => +text('fno').split('/')[0] - 1, +text('fno').split('/')[1]];
    let out = [], last = frame(), settled = null;
    while (out.length < 6) {
      await new Promise(requestAnimationFrame);
      const f = frame();
      if (settled === null || pass() < settled - 8 || (f - last + loop) % loop > HITCH) { out = []; settled = pass() + 8; }
      if (pass() >= settled && f !== out.at(-1)?.frame) out.push({ url: document.getElementById('cv').toDataURL('image/png'), frame: f });
      last = f;
    }
    return out;
  });
  // The same frames with one wavelength offset per pixel (render() at supersample 1): the look without the 2 × 2 dither.
  const refs = await page.evaluate(async frames => {
    const { createRenderer } = await import('../gem/gem-renderer.js');
    const P = JSON.parse(document.getElementById('json').value), size = document.getElementById('cv').width, r = createRenderer();
    const out = frames.map(frame => { const img = r.render(P, { size, supersample: 1, passes: 1, frame }); return { width: img.width, height: img.height, data: Array.from(img.data) }; });
    r.dispose(); return out;
  }, reads.map(r => r.frame));
  const now = reads.map(r => readPNG(Buffer.from(r.url.split(',')[1], 'base64')));
  const before = refs.map(r => ({ ...r, data: Uint8Array.from(r.data) }));
  const rough = imgs => imgs.reduce((s, m) => s + stats(m, { x: 0, y: 0, w: m.width, h: m.height }).rough, 0) / imgs.length;
  const flicker = imgs => imgs.slice(1).reduce((s, m, i) => s + compare(m, imgs[i]).mean, 0) / (imgs.length - 1);
  t.diagnostic(`frames ${reads.map(r => r.frame).join(',')}: rough ${rough(before).toFixed(3)} -> ${rough(now).toFixed(3)}; flicker ${flicker(before).toFixed(3)} -> ${flicker(now).toFixed(3)}`);
  assert.ok(rough(now) < rough(before), 'rough goes down');
  assert.ok(flicker(now) <= 1.5 * flicker(before), 'flicker stays within 1.5 times');
});

test('each new control changes the preview, and Save this frame matches the CLI render of the same params', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#c-mblur', { state: 'attached' });
  const set = (id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);
  await holdStill(page);
  await bare(page);
  // The canvas right after the tick that follows a change: the first passes of the new value (paused, the preview goes on
  // adding passes, which would change the pixels without any control).
  const shot = async () => {
    return firstShot(page);
  };
  await page.evaluate(() => document.querySelector('[data-m="ruby"]').click());
  await page.selectOption('#c-anim', 'spin');
  await set('c-spec', 1);
  await page.click('#play');
  await set('c-persp', true);
  // mblur comes before the parts that are slow to draw: with all of them on, a tick has one pass, and one pass has no blur
  let prev = await shot();
  for (const [k, v] of [['color2', '#00ff00'], ['fluor', 0.6], ['silk', 0.8], ['mblur', 1], ['milk', 1], ['mottle', 1], ['patch', 1], ['bubbles', 9], ['opal', 1], ['dof', 0.5], ['focus', -0.5]]) {
    assert.notEqual(await page.evaluate(k => document.getElementById('row-' + k).style.display, k), 'none', `${k}: row shown`);
    await set('c-' + k, v);
    const img = await shot();
    assert.ok(compare(img, prev).max > 0, `${k}: preview pixels change`);
    prev = img;
  }

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#still')]);
  const still = readPNG(await readFile(await download.path()));
  const params = await page.evaluate(() => JSON.parse(document.getElementById('json').value));
  const [frame, frames] = (await page.textContent('#fno')).split('/').map(n => +n);
  const cli = await browser.newPage();
  t.after(() => cli.close());
  await cli.goto(new URL('../gem-cli/harness.html', base).href);
  await cli.waitForFunction('window.gsrReady === true');
  const png = await cli.evaluate(async ([q, o]) => { window.gsr.init(); return (await window.gsr.frame(window.gsr.normalize(q), o, false)).png; },
    [params, { size: 512, supersample: 2, frame: frame - 1, frames }]);
  assert.ok(compare(still, readPNG(Buffer.from(png, 'base64'))).mean <= 1, 'editor still vs CLI render: mean difference <= 1/255');
});

// `saved`: what an earlier visit left in localStorage.
const open = async (t, { saved, ...options } = {}) => {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 900, height: 700 }, ...options });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  if (saved) await page.addInitScript(s => localStorage.setItem('cat-gem-renderer', s), JSON.stringify(saved));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('ms').textContent !== '–');
  return page;
};
const params = page => page.evaluate(() => JSON.parse(document.getElementById('json').value));
const view = page => page.evaluate(() => ['c-yaw', 'c-tilt'].map(id => +document.getElementById(id).value));
const input = (page, id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);
const chip = (page, k) => page.evaluate(k => document.querySelector(`[data-m="${k}"]`).click(), k);
const turns = async page => { const a = await view(page); await page.waitForTimeout(400); const b = await view(page); return a[0] !== b[0]; };

test('Reset brings back the first diamond and keeps the export settings', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await tour(page, false);
  await chip(page, 'ruby'); await input(page, 'c-crown', 45); await input(page, 'c-yaw', 90); await input(page, 'c-size', 128);
  await page.click('#play');
  await page.click('#reset');
  assert.deepEqual(await params(page), { ...DEFAULT_PARAMS, ...GEM_PLACE.diamond });
  assert.equal(await page.inputValue('#c-size'), '128');
  assert.match(await page.textContent('#play'), /Pause/);
  assert.equal(await page.textContent('#gemReset'), 'Reset for Diamond');
});

test('every pick of a gem, and its reset, brings that gem as it usually comes with nothing set before', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await page.click('#play');
  for (const gem of ['aquamarine', 'opal', 'emerald', 'amber', 'ruby']) {
    const { label, ...material } = MATERIALS[gem], usual = { ...DEFAULT_PARAMS, ...material, ...GEM_CUT[gem], ...GEM_PLACE[gem] };
    await chip(page, gem);
    assert.deepEqual(await params(page), usual, gem);
    await input(page, 'c-exp', 3); await input(page, 'c-silk', 0.8); await input(page, 'c-tilt', 30); await input(page, 'c-color', '#123456');
    await page.click('#gemReset');
    assert.deepEqual(await params(page), usual, `${gem} after its reset`);
    await input(page, 'c-exp', 3); await input(page, 'c-silk', 0.8); await input(page, 'c-tilt', 30); await input(page, 'c-starI', 2);   // for the next pick to clear
  }
  await page.reload();
  assert.equal(await page.textContent('#gemReset'), 'Reset for Ruby');
});

test('the gem turns by itself until touched, and the checkbox turns that off and on', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  assert.equal(await turns(page), false, 'a gem on a table');
  await bare(page);
  assert.equal(await turns(page), true, 'fresh page');
  await page.click('#play');
  assert.equal(await turns(page), false, 'paused');
  const p = await params(page), [yaw, tilt] = await view(page);
  assert.ok(Math.abs(p.yaw - yaw) <= 0.5 && Math.abs(p.tilt - tilt) <= 0.5, 'the params hold the view on screen');
  await page.click('#play');
  assert.equal(await turns(page), true, 'playing again');
  await page.click('#cv');
  const held = await view(page);
  assert.equal(await turns(page), false, 'touched');
  assert.ok(Math.abs(held[0]) > 1, 'a touch keeps the angle on screen');
  await page.reload();
  assert.equal(await turns(page), false, 'still manual after a reload');
  await page.click('#reset'); await bare(page);
  assert.equal(await turns(page), true, 'Reset');
  await input(page, 'c-tilt', 30);
  assert.equal(await turns(page), false, 'a view slider is a touch');
  await page.uncheck('#c-tour'); await page.click('#reset'); await bare(page);
  assert.equal(await turns(page), false, 'off');
  await page.check('#c-tour');
  assert.equal(await turns(page), true, 'on');
  await page.selectOption('#c-anim', 'none');
  assert.equal(await turns(page), true, 'also with Motion Still');
});

test('two fingers on the picture bring the gem nearer and take it back, as far as Padding goes; a finger that stays turns it on; the way to show it stays', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t, { viewport: { width: 810, height: 910 }, hasTouch: true, isMobile: true });
  const touches = await page.context().newCDPSession(page), to = (type, points) => touches.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const [cx, cy] = await page.evaluate(() => { const { left, top, right, bottom } = document.querySelector('.view').getBoundingClientRect(); return [(left + right) / 2, (top + bottom) / 2]; });
  // two fingers side by side, `apart` px from each other, and a third below them
  const two = apart => [{ x: cx - apart / 2, y: cy, id: 1 }, { x: cx + apart / 2, y: cy, id: 2 }], third = y => ({ x: cx, y, id: 3 });
  const pinch = async (from, to_) => { await to('touchStart', two(from).slice(0, 1)); await to('touchStart', two(from)); await to('touchMove', two(to_)); };
  const held = () => page.evaluate(() => [/** @type {HTMLInputElement} */ (document.getElementById('c-pad')).value, document.getElementById('o-pad').textContent]);
  const now = async () => { const { pad, yaw, tilt } = await params(page); return [pad, yaw, tilt]; };
  const way = () => page.evaluate(() => [...document.querySelectorAll('#shows button')].filter(b => b.ariaPressed === 'true').map(b => b.dataset.w + (b.lastChild.textContent && ' ' + b.lastChild.textContent)));
  const [pad, yaw, tilt] = await now();
  assert.deepEqual([pad, yaw], [DEFAULT_PARAMS.pad, 0]);

  await pinch(100, 110);
  await to('touchEnd', []);
  assert.deepEqual(await now(), [0.2, yaw, tilt], 'the gem is as large as the fingers are apart, and two fingers do not turn it');
  await pinch(100, 400);
  assert.deepEqual(await held(), ['-0.25', '-0.25'], 'no nearer than Padding goes, and the slider follows the fingers');
  await to('touchEnd', []);
  assert.deepEqual(await now(), [-0.25, yaw, tilt]);
  await pinch(400, 40);
  await to('touchEnd', []);
  assert.deepEqual(await now(), [1.5, yaw, tilt], 'no farther than Padding goes');

  await pinch(100, 125);
  await to('touchEnd', two(125).slice(1));   // the second finger lifts
  const [stays] = two(125);
  await to('touchMove', [{ ...stays, x: stays.x + 40, y: stays.y - 10 }]);
  await to('touchEnd', []);
  assert.deepEqual(await now(), [1, yaw + 20, tilt - 4], 'the finger that stays turns the gem from where it is, without a jump');

  await to('touchStart', two(100).slice(0, 1)); await to('touchStart', two(100)); await to('touchStart', [...two(100), third(cy + 80)]);
  await to('touchMove', [...two(160), third(cy + 120)]);
  await to('touchEnd', []);
  assert.deepEqual(await now(), [1, yaw + 20, tilt - 4], 'three fingers do nothing');

  assert.deepEqual(await way(), ['cabinet'], 'how near the gem is does not count as an adjustment');
  await input(page, 'c-pad', 0.5);
  assert.deepEqual(await way(), ['cabinet'], 'nor does the slider');
  await page.click('[data-w="cabinet"]');
  assert.deepEqual(await now(), [pad, yaw, tilt], 'the way to show it brings its own distance and angle back');
});

test('the mouse wheel brings the gem nearer and takes it back, as far as Padding goes, and does not scroll the panel', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t, { viewport: { width: 1280, height: 720 } });
  const pad = async () => (await params(page)).pad, wheel = async dy => { const was = await pad(); await page.mouse.wheel(0, dy); await page.waitForFunction(w => JSON.parse(document.getElementById('json').value).pad !== w, was); return pad(); };
  await page.mouse.move(420, 360);
  const first = await pad(), near = await wheel(-100);
  assert.ok(Math.abs((1 + first) / (1 + near) - Math.exp(0.1)) < 0.002, `up makes it larger: ${first} -> ${near}`);
  assert.ok(Math.abs(await wheel(100) - first) < 0.002, 'down takes it back');
  assert.equal(await wheel(-5000), -0.25);
  assert.equal(await page.inputValue('#c-pad'), '-0.25', 'the slider follows');
  assert.equal(await wheel(5000), 1.5);
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.mouse.move(1100, 500); await page.mouse.wheel(0, 300);
  await page.waitForFunction(() => scrollY > 0);
  assert.equal(await pad(), 1.5, 'over the panel it scrolls');
});

test('loading params keeps their view and names their gem', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  const load = async p => { await page.setInputFiles('#loadParams', { name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(p)) }); await page.waitForFunction(y => +document.getElementById('c-yaw').value === y, p.yaw); };
  const { label, ...ruby } = MATERIALS.ruby;
  await load({ ...ruby, yaw: 33 });
  assert.equal(await turns(page), false);
  assert.equal(await page.textContent('#gemReset'), 'Reset for Ruby');
  await load({ ior: 1.9, yaw: 34 });
  assert.equal(await page.isDisabled('#gemReset'), true);
});

const lines = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#real > div')].map(d => [d.querySelector('dt').textContent, d.querySelector('dd').textContent])));
const marks = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.row small')].filter(m => m.textContent).map(m => [m.parentElement.id.slice(4), m.textContent])));

test('the breakdown and the marks follow the controls', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t, { locale: 'ja-JP' });
  const first = { 石: 'Real values (diamond)', 正確さ: 'Close to the reference (ΔE 1.2)', カメラの効果: 'Star, Bloom, Rainbow rays, Shimmering rays, Afterglow', 変えた値: 'Saturation 1.1×' };
  const firstMarks = { sat: 'Altered', bloomI: 'Camera effect', starI: 'Camera effect', rain: 'Camera effect', shimmer: 'Camera effect', linger: 'Camera effect' };
  assert.deepEqual(await lines(page), first);
  assert.deepEqual(await marks(page), firstMarks);

  await input(page, 'c-disp', 0.088);
  assert.deepEqual(await lines(page), { ...first, 石: 'Not real: Dispersion 2× (diamond 0.044 → 0.088)', 正確さ: 'Checked for the default settings only', 変えた値: 'Saturation 1.1×, Dispersion 2×' });
  assert.deepEqual(await marks(page), { ...firstMarks, disp: '⚠ 2× real' });
  assert.equal(await page.getAttribute('#row-disp', 'title'), '実物の値は 0.044 です。');
  await input(page, 'c-disp', 0.044);
  assert.deepEqual(await lines(page), first);
  assert.deepEqual(await marks(page), firstMarks);
  assert.equal(await page.getAttribute('#row-disp', 'title'), '');

  await chip(page, 'ruby');
  assert.equal((await lines(page)).石, 'Real values (ruby)');
  assert.equal((await lines(page)).正確さ, 'Not confirmed: two-tone color');
  await input(page, 'c-color', '#2040ff');
  assert.equal((await lines(page)).石, 'Real values (ruby) · ⚠ Not a ruby color');
  assert.equal((await marks(page)).color, '⚠ Not a ruby color');
  await input(page, 'c-color', '#ff3f70');
  assert.equal((await lines(page)).石, 'Real values (ruby) · Color changed from the example');
  assert.equal((await marks(page)).color, 'Color changed from the example');

  await page.hover('#real-stone dd');
  const tip = await page.evaluate(() => document.querySelector('#real-stone dd:hover')?.closest('[title]').title);
  assert.match(tip, /https:\/\/www\.gia\.edu\/ruby/);
  assert.match(tip, /一例/);

  await chip(page, 'diamond');
  assert.equal((await lines(page)).石, 'Real values (diamond)');
  await input(page, 'c-sat', 1); await input(page, 'c-starI', 0); await input(page, 'c-bloomI', 0); await input(page, 'c-linger', 0);
  const bare = await lines(page);
  assert.deepEqual([bare.カメラの効果, bare.変えた値], ['None', 'None']);
  assert.deepEqual(await marks(page), {});
});

const GLASS = { ior: 1.52, disp: 0.013, color: '#3a8cff', dens: 2.5, cut: 'shard' };

test('the gems are those of MATERIALS and after them the things of metal, and neither a broken plate of glass nor a bar can be chosen as a cut', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  const offered = await page.evaluate(() => ({
    gems: [...document.querySelectorAll('[data-m]')].map(b => b.dataset.m), cuts: [...document.getElementById('c-cut').options].map(o => o.value),
    rows: ['shardN', 'shardT', 'shardSeed'].filter(k => document.getElementById('row-' + k))
  }));
  assert.deepEqual(offered, { gems: [...Object.keys(MATERIALS), ...Object.keys(METALWORK)], cuts: ['brilliant', 'step', 'cabochon', 'crystal', 'octa'], rows: [] });
  assert.equal(offered.gems.length, 20);
  assert.ok(!offered.gems.includes('glass'));
});

test('the gold bar comes as a bar of gold with the controls of a metal in place of those of a stone, and tells what of it is made up', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t, { locale: 'ja-JP' });
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#g-mat .row, #g-shape .row')].filter(r => /** @type {HTMLElement} */ (r).offsetParent).map(r => r.id.slice(4)));
  const ways = () => page.evaluate(() => [...document.querySelectorAll('#shows button')].map(b => (b.ariaPressed === 'true' ? '*' : '') + /** @type {HTMLElement} */ (b).dataset.w));
  const { label, ...bar } = METALWORK.goldBar, effects = { sat: 'Altered', bloomI: 'Camera effect' };
  await chip(page, 'goldBar');
  assert.deepEqual(await params(page), { ...DEFAULT_PARAMS, ...bar, ...GEM_PLACE.goldBar });
  assert.deepEqual(await rows(), ['rough', 'ripple', 'wear', 'stamp', 'bLen', 'bHigh', 'bLean', 'bEdge']);
  assert.equal(await page.textContent('#gemReset'), '金の延べ棒の初期値に戻す');
  assert.deepEqual(await lines(page), { 金属: 'Real values (gold)', 正確さ: 'Not checked yet', カメラの効果: 'Bloom', 変えた値: 'Made-up marks on the narrower face, Saturation 1.1×' });
  assert.deepEqual(await marks(page), { ...effects, stamp: 'Altered', bLean: 'Altered' });
  for (const [row, word] of [['stamp', '作り物'], ['bLean', '裏返して']]) {
    const tip = await page.getAttribute(`#row-${row}`, 'title');
    assert.ok(tip.includes(word) && tip.endsWith(RULES), `${row}: ${tip}`);
  }
  await page.hover('#real-stone dd');
  const tip = await page.evaluate(() => document.querySelector('#real-stone dd:hover')?.closest('[title]').title);
  assert.ok(tip.includes(METALS.gold.source) && tip.includes('光学定数'), tip);

  await input(page, 'c-bLean', -14);
  assert.equal((await lines(page)).変えた値, 'Made-up marks, Saturation 1.1×', 'as it was cast');
  assert.deepEqual(await marks(page), { ...effects, stamp: 'Altered' });
  await input(page, 'c-stamp', 0);
  assert.equal((await lines(page)).変えた値, 'Saturation 1.1×');
  assert.deepEqual(await marks(page), effects);
  await page.click('#gemReset');
  assert.deepEqual(await params(page), { ...DEFAULT_PARAMS, ...bar, ...GEM_PLACE.goldBar });

  assert.deepEqual(await ways(), ['*cabinet', 'salon', 'flowing']);
  await page.click('[data-w="flowing"]');
  const flowing = await params(page);
  assert.deepEqual([flowing.bg, flowing.anim, flowing.amount, flowing.yaw, flowing.facing, flowing.metal, flowing.cut], ['cabinet', 'sway', 10, 132, 180, 'gold', 'bar']);
  assert.equal((await lines(page)).カメラの効果, 'Bloom', 'the room and its lights are the usual ones');
  assert.deepEqual(await marks(page), { ...effects, stamp: 'Altered', bLean: 'Altered' });
  const shown = row => page.evaluate(row => !!/** @type {HTMLElement} */ (document.getElementById('row-' + row)).offsetParent, row);
  assert.equal(await shown('facing'), true, 'on a table the bar can be turned where it lies');
  await page.selectOption('#c-bg', 'room');
  assert.equal(await shown('facing'), false, 'afloat, Yaw turns it');

  await chip(page, 'ruby');
  const stone = await rows();
  assert.ok(stone.includes('ior') && stone.includes('cut') && !stone.some(k => ['rough', 'ripple', 'wear', 'stamp', 'bLen'].includes(k)), String(stone));
  assert.equal((await lines(page)).石, 'Real values (ruby)');
  assert.equal((await params(page)).metal, '');
});

test('Save this frame of the gold bar, turned round on its table, with its marks and an afterglow, matches the CLI render of the same params', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await chip(page, 'goldBar');
  await page.click('[data-w="flowing"]');
  await input(page, 'c-linger', 5);
  await page.click('#play');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#still')]);
  const still = readPNG(await readFile(await download.path())), p = await params(page);
  const [frame, frames] = (await page.textContent('#fno')).split('/').map(n => +n);
  assert.deepEqual([p.metal, p.facing, p.linger, p.stamp > 0, frames], ['gold', 180, 5, true, 480]);
  const cli = await browser.newPage();
  t.after(() => cli.close());
  await cli.goto(new URL('../gem-cli/harness.html', base).href);
  await cli.waitForFunction('window.gsrReady === true');
  const png = await cli.evaluate(async ([q, o]) => { window.gsr.init(); return (await window.gsr.frame(window.gsr.normalize(q), o, false)).png; },
    [p, { size: 512, supersample: 2, frame: frame - 1, frames }]);
  const off = compare(still, readPNG(Buffer.from(png, 'base64')));
  t.diagnostic(JSON.stringify(off));
  assert.ok(off.mean <= 1, `editor still vs CLI render: mean difference ${off.mean} of 255`);
});

test('Cut offers a cabochon: the stone turns round, and of the shape controls only Aspect stays', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await page.click('#play');
  await chip(page, 'sapphire');
  const shown = () => page.evaluate(() => [...document.querySelectorAll('#g-shape .row')].filter(r => /** @type {HTMLElement} */ (r).style.display !== 'none').map(r => r.id.slice(4)));
  const shot = () => firstShot(page);
  const cut = await shot();
  await page.selectOption('#c-cut', 'cabochon');
  assert.equal((await params(page)).cut, 'cabochon');
  assert.deepEqual(await shown(), ['cut', 'aspect']);
  const round = await shot();
  assert.ok(compare(cut, round).mean > 5);
  await input(page, 'c-aspect', 1.6);
  const long = await shot();
  assert.ok(compare(round, long).mean > 5, 'Aspect changes the cabochon');
  assert.equal((await lines(page)).Accuracy, 'Checked for the default settings only');
  await page.selectOption('#c-cut', 'brilliant');
  assert.ok((await shown()).includes('table'));
});

test('jade comes as a cloudy cabochon, and a stone with facets after it in its usual cut and clear', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await page.click('#play');
  const shot = () => finished(page);
  const stone = async () => { const { cut, aspect, env, milk, mottle, color } = await params(page); return { cut, aspect, env, milk, mottle, color }; };
  await chip(page, 'emerald');
  const emerald = await shot();
  await chip(page, 'jade');
  assert.deepEqual(await stone(), { cut: 'cabochon', aspect: 1.3, env: 'window', milk: MATERIALS.jade.milk, mottle: MATERIALS.jade.mottle, color: MATERIALS.jade.color });
  assert.equal((await lines(page)).Stone, 'Real IOR (jade) · Real dispersion not known');
  assert.equal((await lines(page)).Accuracy, 'Not confirmed: uneven color');
  assert.ok(compare(emerald, await shot()).mean > 5);
  await chip(page, 'emerald');
  assert.deepEqual(await stone(), { cut: 'step', aspect: 1, env: 'studio', milk: 0, mottle: 0, color: MATERIALS.emerald.color });
  const back = compare(emerald, await shot()).mean;
  t.diagnostic(`the emerald before and after the jade: mean difference ${back.toFixed(3)}`);
  assert.ok(back < 2, `the emerald is as it was before the jade: ${back}`);
  await chip(page, 'jade'); await chip(page, 'ruby');
  assert.deepEqual(await stone(), { cut: 'brilliant', aspect: 1.2, env: 'studio', milk: 0, mottle: 0, color: MATERIALS.ruby.color });
});

test('amber comes as a cloudy cabochon with patches of colour and its own light, and a citrine after it in its usual cut, light and exposure and without', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await page.click('#play');
  const shot = () => finished(page);
  const stone = async () => { const { cut, aspect, env, backI, exp, milk, patch, bubbles, color } = await params(page); return { cut, aspect, env, backI, exp, milk, patch, bubbles, color }; };
  const { env, backI, exp } = DEFAULT_PARAMS, clear = { cut: 'brilliant', aspect: 1, env, backI, exp, milk: 0, patch: 0, bubbles: 0, color: MATERIALS.citrine.color };
  await chip(page, 'citrine');
  const citrine = await shot();
  await chip(page, 'amber');
  const { milk, patch, color } = MATERIALS.amber;
  assert.deepEqual(await stone(), { cut: 'cabochon', aspect: 1.3, env: 'haze', backI: GEM_CUT.amber.backI, exp: GEM_CUT.amber.exp, milk, patch, bubbles: 0, color });
  assert.ok(GEM_CUT.amber.backI !== backI && GEM_CUT.amber.exp !== exp, 'the amber has a light and an exposure to take back');
  assert.equal((await lines(page)).Stone, 'Real IOR (amber) · Real dispersion not known');
  assert.equal((await lines(page)).Accuracy, 'Not confirmed: uneven color');
  const amber = await shot();
  assert.ok(compare(citrine, amber).mean > 5);
  await input(page, 'c-patch', 0);
  assert.ok(compare(amber, await shot()).max > 5, 'the patches are in the picture');
  await chip(page, 'citrine');
  assert.deepEqual(await stone(), clear);
  await chip(page, 'amber'); await chip(page, 'citrine');
  assert.deepEqual(await stone(), clear);
  const back = compare(citrine, await shot()).mean;
  t.diagnostic(`the citrine before and after the amber: mean difference ${back.toFixed(3)}`);
  assert.ok(back < 2, `the citrine is as it was before the amber: ${back}`);
});

test('each opal comes as a cloudy cabochon with its own play of color and light, and a diamond after it in its usual cut and without', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await page.click('#play');
  const shot = () => finished(page);
  const stone = async () => { const { cut, aspect, env, backI, exp, starI, bloomI, milk, opal, flakes, color } = await params(page); return { cut, aspect, env, backI, exp, starI, bloomI, milk, opal, flakes, color }; };
  const { backI, exp, starI, bloomI } = DEFAULT_PARAMS, usual = { env: 'studio', backI, exp, starI, bloomI, flakes: 'fine' };
  await chip(page, 'diamond');
  const diamond = await shot();
  for (const [gem, name] of [['blackOpal', 'black opal'], ['opal', 'opal']]) {
    await chip(page, gem);
    const { milk, opal, color, flakes = 'fine' } = /** @type {any} */ (MATERIALS[gem]);
    assert.deepEqual(await stone(), { ...usual, ...GEM_CUT[gem], milk, opal, flakes, color });
    assert.equal((await lines(page)).Stone, `Real IOR (${name}) · Real dispersion not known`);
    assert.match((await lines(page)).Altered, /Play of color [\d.]+×/);
  }
  assert.equal((await lines(page)).Accuracy, 'Not confirmed: play of color');
  const patches = await shot();
  await input(page, 'c-opal', 0);
  assert.ok(compare(patches, await shot()).max > 60, 'the patches are in the picture');
  await chip(page, 'blackOpal'); await chip(page, 'diamond');
  assert.deepEqual(await stone(), { ...usual, cut: 'brilliant', aspect: 1, milk: 0, opal: 0, color: MATERIALS.diamond.color });
  const back = compare(diamond, await shot()).mean;
  t.diagnostic(`the diamond before and after the opal: mean difference ${back.toFixed(3)}`);
  assert.ok(back < 2, `the diamond is as it was before the opal: ${back}`);
});

test('settings remembered with a gem that is not offered open as an unknown stone, and a chip picks a gem', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t, { saved: { params: GLASS, editor: { gem: 'glass' } } });
  assert.match((await lines(page)).Stone, /^Unknown stone/);
  assert.equal(await page.isDisabled('#gemReset'), true);
  await chip(page, 'ruby');
  assert.equal((await lines(page)).Stone, 'Real values (ruby)');
  assert.equal((await params(page)).color, MATERIALS.ruby.color);
  assert.equal(await page.textContent('#gemReset'), 'Reset for Ruby');
});

test('settings remembered with a cut that is not offered are drawn as they are, and Cut replaces it', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t, { saved: { params: { ...GLASS, anim: 'none' }, editor: { touched: true } } });
  await page.click('#play');   // paused, the preview counts its passes
  // The preview's difference from the same number of passes drawn afresh in each cut, and how many of its pixels hold the stone.
  const look = async () => {
    await page.waitForFunction(() => !document.getElementById('passw').hidden && parseInt(document.getElementById('pass').textContent) >= 4, null, { timeout: 60000 });
    const shot = await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r({
      url: document.getElementById('cv').toDataURL('image/png'), add: parseInt(document.getElementById('pass').textContent), frame: parseInt(document.getElementById('fno').textContent) - 1 }))));
    const drawn = await page.evaluate(async ({ P, add, frame }) => {
      const { createRenderer, normalizeParams } = await import('../gem/gem-renderer.js');
      const c = document.createElement('canvas'); c.width = c.height = document.getElementById('cv').width;
      const r = createRenderer(c), out = ['shard', 'brilliant'].map(cut => { r.drawToCanvas(normalizeParams({ ...P, cut }), { frame, add, even: true }); return c.toDataURL('image/png'); });
      r.dispose(); return out;
    }, { P: { ...GLASS, anim: 'none' }, add: shot.add, frame: shot.frame });
    const png = url => readPNG(Buffer.from(url.split(',')[1], 'base64')), img = png(shot.url), [shard, brilliant] = drawn.map(u => compare(img, png(u)).max);
    return { shard, brilliant, stone: img.data.filter((v, i) => i % 4 === 3 && v > 0).length / (img.width * img.height) };
  };
  const before = await look();
  await page.selectOption('#c-cut', 'brilliant');
  assert.equal((await params(page)).cut, 'brilliant');
  const after = await look();
  t.diagnostic(`shard: ${JSON.stringify(before)}; brilliant: ${JSON.stringify(after)}`);
  assert.ok(before.stone > 0.1 && before.shard <= 2 && before.brilliant > 50, 'the remembered cut');
  assert.ok(after.stone > 0.1 && after.brilliant <= 2 && after.shard > 50, 'the picked cut');
});

for (const [width, height] of [[1280, 800], [390, 844]]) test(`the breakdown stays clear of the picture and inside the window, and marks keep the rows' height, at ${width}×${height}`, async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t, { viewport: { width, height } });
  await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
  const layout = () => page.evaluate(() => {
    const box = e => { const { top, bottom, left, right } = e.getBoundingClientRect(); return { top, bottom, left, right }; };
    const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const shown = [...document.querySelectorAll('.row small')].filter(m => m.textContent);
    return {
      picture: box(document.querySelector('.view')), real: [...document.querySelectorAll('#real dt, #real dd')].map(box), bar: box(document.querySelector('.bar')),
      scroll: document.documentElement.scrollWidth,
      rows: Object.fromEntries([...document.querySelectorAll('.row')].filter(r => r.offsetHeight).map(r => [r.id, r.getBoundingClientRect().height])),
      covering: shown.filter(m => [...m.parentElement.querySelectorAll('input[type=color], select, output')].some(e => overlap(box(m), box(e)))).map(m => m.parentElement.id),
      outside: shown.filter(m => box(m).top < box(m.parentElement).top || box(m).bottom > box(m.parentElement).bottom + 0.5).map(m => m.parentElement.id)
    };
  });
  const check = (l, name) => {
    for (const r of l.real) {
      assert.ok((r.top >= l.picture.bottom || r.left >= l.picture.right) && r.bottom <= l.bar.top, `${name}: beside the picture and above the buttons`);
      assert.ok(r.left >= 0 && r.right <= width, `${name}: inside the window`);
    }
    assert.ok(l.scroll <= width, `${name}: no sideways scrolling`);
    assert.deepEqual([l.covering, l.outside], [[], []], `${name}: marks cover nothing and stay in their row`);
  };
  await chip(page, 'ruby');
  await input(page, 'c-sat', 1); await input(page, 'c-starI', 0); await input(page, 'c-bloomI', 0); await input(page, 'c-linger', 0);
  assert.deepEqual(await marks(page), {});
  const plain = await layout(); check(plain, 'without marks');
  const changes = { sat: 2, starI: 1, bloomI: 1, rain: 0.5, shimmer: 0.6, linger: 5, mblur: 1, spec: 1, ior: 2.5, disp: 0.05, color: '#ff3f70', color2: '#ff7a2a', dens: 0.9, fluor: 0.4, dof: 0.3 };
  for (const [k, v] of Object.entries(changes)) await input(page, 'c-' + k, v);
  assert.deepEqual(Object.keys(await marks(page)).sort(), Object.keys(changes).sort());
  const marked = await layout(); check(marked, 'with every mark');
  delete marked.rows['row-focus'];   // appears with Depth of field
  assert.deepEqual(marked.rows, plain.rows);
});

test('Auto-rotate leaves the breakdown and the marks alone', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await bare(page);
  await page.evaluate(() => {
    window.changes = 0;
    const o = new MutationObserver(list => { window.changes += list.length; }), all = { childList: true, characterData: true, attributes: true, subtree: true };
    o.observe(document.getElementById('real'), all);
    for (const m of document.querySelectorAll('.row small')) o.observe(m, all);
  });
  assert.equal(await turns(page), true);
  assert.equal(await page.evaluate(() => window.changes), 0);
  await input(page, 'c-disp', 0.088);
  assert.ok(await page.evaluate(() => window.changes) > 0, 'the observer sees a real change');
});

const save = async (page, button) => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click(button)]);
  return { name: download.suggestedFilename(), data: await readFile(await download.path()) };
};
test('while a gem\'s shaders are compiled a sign lies over the picture before', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, get = P.getProgramParameter, COMPLETION_STATUS_KHR = 0x91B1;
    window.slow = true;
    P.getProgramParameter = function (p, what) { return what === COMPLETION_STATUS_KHR && window.slow ? false : get.call(this, p, what); };
  });
  const compiled = done => page.evaluate(done => { window.slow = !done; }, done);
  await page.goto(base);
  await page.waitForSelector('#wait', { state: 'visible' });
  await compiled(true);
  await page.waitForSelector('#wait', { state: 'hidden' });
  await compiled(false);
  await page.click('#mats button:has-text("Black opal")');
  await page.waitForSelector('#wait', { state: 'visible' });
  await compiled(true);
  await page.waitForSelector('#wait', { state: 'hidden' });
});
test('the params are copied also where the browser offers no clipboard, as on http pages of another machine', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.goto(base);
  await page.evaluate(() => document.addEventListener('copy', () => { window.copied = document.getSelection().toString() || /** @type {any} */ (document.activeElement).value; }));
  await page.click('#copyParams');
  await page.waitForFunction(() => document.getElementById('msg').textContent === 'Params copied');
  assert.equal(await page.evaluate(() => window.copied), await page.inputValue('#json'));
});
const openFile = (page, name, buffer) => page.setInputFiles('#loadParams', { name, mimeType: 'application/octet-stream', buffer });
const says = (page, text) => page.waitForFunction(text => document.getElementById('msg').textContent.includes(text), text);
// Files of a ZIP without compression, by name; `utf8` = every name is marked as UTF-8.
function unzip(b) {
  const files = {}; let o = 0, utf8 = true;
  while (b.readUInt32LE(o) === 0x04034b50) {
    const n = b.readUInt16LE(o + 26), size = b.readUInt32LE(o + 18), name = b.toString('utf8', o + 30, o + 30 + n);
    utf8 &&= !!(b.readUInt16LE(o + 6) & 0x800); files[name] = b.subarray(o + 30 + n, o + 30 + n + size); o += 30 + n + size;
  }
  return { files, utf8 };
}

test('a saved PNG is drawn again from its JSON alone, and opening it brings back the gem, the settings and the breakdown', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await chip(page, 'ruby');
  await input(page, 'c-color', '#2040ff'); await input(page, 'c-disp', 0.05); await input(page, 'c-yaw', 33.5);
  await page.selectOption('#c-anim', 'spin'); await input(page, 'c-size', 256); await input(page, 'c-name', 'ルビー 青');
  await page.waitForFunction(() => parseInt(document.getElementById('fno').textContent) > 5);   // a frame other than the first
  await page.click('#play');
  const saved = await save(page, '#still'), record = jsonIn(saved.data), before = { params: await params(page), lines: await lines(page) };
  const frame = parseInt(await page.textContent('#fno')) - 1;
  assert.equal(saved.name, `ルビー_青_${String(frame).padStart(3, '0')}.png`);
  assert.deepEqual(record, {
    renderer: 'cat-gem-renderer', version: VERSION, gem: 'ruby', size: 256, supersample: 2, frame, frames: ANIM_FRAMES.spin,
    params: before.params, realism: realismOf(before.params, 'ruby')
  });
  assert.match(record.realism.stone, /^Not real: Dispersion .* · ⚠ Not a ruby color$/);

  const cli = await browser.newPage();
  t.after(() => cli.close());
  await cli.goto(new URL('../gem-cli/harness.html', base).href);
  await cli.waitForFunction('window.gsrReady === true');
  const again = await cli.evaluate(async r => {
    window.gsr.init();
    const draw = async frame => (await window.gsr.frame(window.gsr.normalize(r.params), { size: r.size, supersample: r.supersample, frame, frames: r.frames }, false)).png;
    return [await draw(r.frame), await draw(0)];
  }, record);
  const [same, other] = again.map(png => compare(readPNG(saved.data), readPNG(Buffer.from(png, 'base64'))).mean);
  t.diagnostic(`drawn again: mean difference ${same}; frame 0 instead: ${other}`);
  assert.ok(same <= 1 && other > 1, 'the same picture, and only for the frame in the JSON');

  await page.click('#reset');
  assert.equal((await lines(page)).Stone, 'Real values (diamond)');
  await page.click('#play');
  for (let round = 0; round < 2; round++) {
    await openFile(page, saved.name, saved.data);
    await says(page, 'Params loaded');
    assert.deepEqual(await params(page), before.params);
    assert.deepEqual(await lines(page), before.lines);
    assert.equal(await page.textContent('#gemReset'), 'Reset for Ruby');
    assert.equal(await page.inputValue('#loadParams'), '', 'the same file can be picked again');
    await input(page, 'c-exp', 3);
  }
});

test('a file without params says why and leaves the settings alone', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await chip(page, 'emerald'); await input(page, 'c-crown', 40);
  const state = async () => [await params(page), await lines(page), await page.textContent('#gemReset')], before = await state();
  const plain = Buffer.from((await page.evaluate(() => document.getElementById('cv').toDataURL('image/png'))).split(',')[1], 'base64');
  const full = Buffer.from(withJSON(plain, { params: { ior: 2 } }));
  for (const [name, data, message] of [['plain.png', plain, 'This PNG holds no params'], ['cut.png', full.subarray(0, 80), 'Could not read'], ['bad.json', Buffer.from('{'), 'Could not read'], ['null.json', Buffer.from('null'), 'Could not read']]) {
    await page.evaluate(() => { document.getElementById('msg').textContent = ''; });
    await openFile(page, name, data);
    await says(page, message);
    assert.deepEqual(await state(), before, name);
  }
});

test('the JSON files have the form of the one in the PNG, and the frames in the ZIP carry none', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await chip(page, 'garnet'); await input(page, 'c-disp', 0.06);
  await input(page, 'c-frames', 2); await input(page, 'c-size', 64); await input(page, 'c-name', 'ガーネット');
  const p = await params(page), common = { renderer: 'cat-gem-renderer', version: VERSION, gem: 'garnet', params: p, realism: realismOf(p, 'garnet') };

  const json = await save(page, '#saveParams');
  assert.equal(json.name, 'ガーネット.json');
  assert.deepEqual(JSON.parse(json.data), common);
  await page.click('#reset');
  await openFile(page, json.name, json.data);
  await says(page, 'Params loaded');
  assert.deepEqual([await params(page), await page.textContent('#gemReset')], [p, 'Reset for Garnet'], 'the changed dispersion does not hide the gem');

  const zip = await save(page, '#exportZip'), { files, utf8 } = unzip(zip.data);
  assert.equal(utf8, true);
  assert.deepEqual(Object.keys(files), ['ガーネット/ガーネット_000.png', 'ガーネット/ガーネット_001.png', 'ガーネット/ガーネット.json']);
  assert.deepEqual(JSON.parse(files['ガーネット/ガーネット.json']), { ...common, size: 64, supersample: 2, frames: 2, fps: 60 });
  assert.equal(jsonIn(files['ガーネット/ガーネット_000.png']), null);
});

test('a digest holds every n-th frame of the whole loop, the same pictures as in the full ZIP, while the preview stands still and the progress is in sight', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await chip(page, 'goldBar');
  await input(page, 'c-frames', 13); await input(page, 'c-size', 64); await input(page, 'c-name', 'bar');
  const amount = () => page.textContent('#zipAmount');
  assert.equal(await amount(), '13 frames (0.2 s at 60 fps)');
  const all = unzip((await save(page, '#exportZip')).data).files;
  await page.selectOption('#c-zipFps', '10');
  assert.equal(await amount(), '3 frames (0.2 s at 10 fps)');
  await page.evaluate(() => {
    const text = id => document.getElementById(id).textContent, e = document.getElementById('msg');
    window.seen = [];
    new MutationObserver(() => { const r = e.getBoundingClientRect(); window.seen.push({ text: e.textContent, frame: text('fno'), inSight: r.top >= 0 && r.bottom <= innerHeight }); }).observe(e, { childList: true });
  });
  const some = unzip((await save(page, '#exportZip')).data).files;
  assert.deepEqual(Object.keys(some), ['bar/bar_000.png', 'bar/bar_001.png', 'bar/bar_002.png', 'bar/bar.json']);
  for (const [i, frame] of [[0, '000'], [1, '006'], [2, '012']]) assert.ok(some[`bar/bar_00${i}.png`].equals(all[`bar/bar_${frame}.png`]), `${i} is frame ${frame}`);
  const { frames, fps, every } = JSON.parse(some['bar/bar.json']);
  assert.deepEqual({ frames, fps, every }, { frames: 13, fps: 60, every: 6 });

  const seen = (await page.evaluate(() => window.seen)).filter(s => s.text.startsWith('Exporting'));
  assert.match(seen[0].text, /^Exporting 0\/3\. /);
  assert.match(seen.at(-1).text, /^Exporting 3\/3, about 0 s left\. /);
  assert.ok(seen.slice(1).every(s => s.inSight), 'the progress is scrolled into sight');
  assert.equal(new Set(seen.slice(1).map(s => s.frame)).size, 1, 'the preview stands still');
  const frame = await page.textContent('#fno');
  await page.waitForFunction(was => document.getElementById('fno').textContent !== was, frame);   // and goes on afterwards
});

test('a loaded environment image is named as missing from the JSON', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  assert.equal('environment' in JSON.parse((await save(page, '#saveParams')).data), false);
  const image = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 8; c.height = 4; c.getContext('2d').fillRect(0, 0, 4, 4); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  await page.setInputFiles('#c-file', { name: 'sky.png', mimeType: 'image/png', buffer: image });
  await says(page, 'Environment loaded');
  await input(page, 'c-size', 64);
  const png = await save(page, '#still');
  assert.equal(jsonIn(png.data).environment, 'custom image, not included');
  await openFile(page, png.name, png.data);
  await says(page, 'without the environment image');
});

const JAPANESE = /[ぁ-んァ-ヶ一-龠]/;
const switchLanguage = page => page.evaluate(() => document.getElementById('language').click());

test('every text of the tables has both languages, and the ones that name a button or a control use its name', () => {
  const items = [...Object.entries(TEXTS), ...Object.entries(LINES), ...Object.entries(SHOW_NAMES), ...Object.entries(GEM_NAMES),
    ...Object.entries(CONTROLS).flatMap(([k, c]) => [[k, c], ...Object.entries(c.options ?? {}).map(([v, o]) => [`${k}: ${v}`, o])])];
  for (const [key, { en, ja }] of items) {
    assert.ok(en, key);
    assert.doesNotMatch(en, JAPANESE, key);
    if (!['ACES', 'Reinhard'].includes(en)) assert.match(ja ?? '', JAPANESE, key);
  }
  for (const language of ['en', 'ja']) {
    assert.ok(TEXTS.stillTip[language].includes(TEXTS.loadParams[language]));
    for (const { [language]: name } of [CONTROLS.tilt, CONTROLS.yaw, CONTROLS.roll, TEXTS.reset]) assert.ok(TEXTS.tourTip[language].includes(name), name);
  }
});

// Every text and tooltip on the page, shown or not, without the values, the breakdown's texts, the marks and the message.
const labels = page => page.evaluate(() => {
  const found = [];
  const walk = e => {
    if (e.matches('script, style, output, textarea, #language, #ms, #fno, #pass, #msg, #err, #real dd, .row small')) return;
    for (const text of [e.title, e.ariaLabel]) if (text) found.push(text);
    for (const n of e.childNodes) if (n.nodeType === 1) walk(n); else if (n.nodeType === 3 && n.data.trim()) found.push(n.data.trim());
  };
  walk(document.body);
  return found;
});
// Each control with the text of its row and of its options, as the page shows them and as the table has them.
const controls = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.row[id^="row-"]')].map(r => [r.id.slice(4),
  [r.querySelector('span').textContent, ...[...r.querySelectorAll('option')].map(o => [o.value, o.textContent])]])));

test('it opens in the browser\'s language; the button changes every label and tooltip at once, and the choice is kept', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  for (const [locale, first] of [['ja-JP', 'ja'], ['en-US', 'en'], ['fr-FR', 'en']]) {
    const page = await open(t, { locale }), second = first === 'en' ? 'ja' : 'en';
    const check = async language => {
      await page.waitForSelector('#wait', { state: 'hidden' });
      assert.deepEqual(await page.evaluate(() => [document.documentElement.lang, document.getElementById('language').textContent]), { en: ['en', '日本語'], ja: ['ja', 'English'] }[language]);
      const rows = await controls(page), all = await labels(page);
      const shownWays = Object.entries(SHOW_NAMES).filter(([k]) => ['cabinet', 'salon', 'garden', 'fire', 'white'].includes(k));   // the diamond's
      assert.deepEqual(Object.keys(rows).sort(), Object.keys(CONTROLS).sort(), 'each control has its texts, and no text is left over');
      for (const [k, [name, ...options]] of Object.entries(rows)) {
        assert.equal(name, CONTROLS[k][language], k);
        for (const [v, text] of options) assert.ok(text === CONTROLS[k].options?.[v]?.[language] || (!CONTROLS[k].options?.[v] && /^\d+(px|%|×)?$/.test(text)), `${k}: ${v} is shown as ${text}`);
      }
      for (const [key, item] of [...Object.entries(TEXTS), ...Object.entries(LINES), ...shownWays, ...Object.entries(GEM_NAMES)]) if (!['play', 'tuned'].includes(key)) assert.ok(all.includes(item[language]), key);
      if (language === 'en') for (const text of all) assert.doesNotMatch(text, JAPANESE);
      else for (const text of all) assert.ok(JAPANESE.test(text) || /^(cat2151\/cat-gem-renderer|ACES|Reinhard|\d+(px|%|×| mm)?)$/.test(text), `stays English: ${text}`);
    };
    await check(first);
    await page.click('#language');
    await check(second);
    await page.reload();
    await check(second);
    await page.click('#language');
    await check(first);
  }
});

test('the texts that follow the state are right in both languages: the gem of the reset button, and Pause and Play', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t), shown = () => page.evaluate(() => ['gemReset', 'play'].map(id => document.getElementById(id).textContent));
  assert.deepEqual(await shown(), ['Reset for Diamond', '❚❚ Pause']);
  await switchLanguage(page);
  assert.deepEqual(await shown(), ['ダイヤの初期値に戻す', '❚❚ 止める']);
  await chip(page, 'ruby'); await page.click('#play');
  assert.deepEqual(await shown(), ['ルビーの初期値に戻す', '▶ 動かす']);
  await switchLanguage(page);
  assert.deepEqual(await shown(), ['Reset for Ruby', '▶ Play']);
  await openFile(page, 'p.json', Buffer.from('{"ior":1.9}'));
  await says(page, 'Params loaded');
  for (const language of ['en', 'ja']) {
    assert.equal((await shown())[0], resetFor()[language]);
    await switchLanguage(page);
  }
});

test('the language changes nothing but the labels: the values, the open sections, the picture, the marks, the message and the exported JSON stay', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await holdStill(page);
  await chip(page, 'ruby'); await input(page, 'c-disp', 0.05); await input(page, 'c-size', 64); await input(page, 'c-name', 'stone');
  await page.selectOption('#c-anim', 'spin');
  await page.evaluate(() => { document.getElementById('g-light').open = true; document.getElementById('g-shape').open = false; });
  await page.click('#play');
  await page.waitForFunction(() => document.getElementById('pass').textContent === '64/64', null, { timeout: 180000 });
  const state = async () => ({
    ...await page.evaluate(() => ({
      values: [...document.querySelectorAll('input:not([type=file]), select, textarea, output')].map(e => [e.id, e.type === 'checkbox' ? e.checked : e.value]),
      open: [...document.querySelectorAll('details')].map(d => d.open), picture: document.getElementById('cv').toDataURL('image/png'),
      breakdown: [...document.querySelectorAll('#real dd')].map(e => e.textContent), message: document.getElementById('msg').textContent,
      kept: localStorage.getItem('cat-gem-renderer'), frame: document.getElementById('fno').textContent, passes: document.getElementById('pass').textContent
    })),
    marks: await marks(page), json: (await save(page, '#saveParams')).data.toString(), png: jsonIn((await save(page, '#still')).data)
  });
  await page.evaluate(() => { document.getElementById('msg').textContent = 'a message'; });
  const before = await state();
  assert.equal(before.marks.disp, '⚠ 2.78× real');
  for (const language of ['ja', 'en']) {
    const kept = await page.evaluate(() => {
      const elements = () => [...document.body.querySelectorAll('*')], were = elements();
      document.getElementById('c-ior').focus();
      document.getElementById('language').click();
      const now = elements();
      return { same: now.length === were.length && now.every((e, i) => e === were[i]), focus: document.activeElement.id };
    });
    assert.deepEqual(kept, { same: true, focus: 'c-ior' });
    assert.equal(await page.getAttribute('html', 'lang'), language);
    await page.waitForTimeout(200);   // a picture drawn anew would start its passes over
    assert.deepEqual(await state(), before);
  }
});

for (const [name, width, height, seen] of /** @type {[string, number, number, number[]][]} */ ([['the upper half', 810, 910, [0, 0, 810, 455]], ['the left side', 1080, 700, [0, 0, 640, 700]], ['the left side', 1920, 1000, [0, 0, 1480, 1000]]])) for (const touch of [true, false]) test(`${touch ? 'on a touch screen' : 'in a window'} of ${width}×${height} the picture alone fills ${name}, and stays there while the rest scrolls`, async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t, { viewport: { width, height }, hasTouch: touch, isMobile: touch });
  const look = () => page.evaluate(() => {
    const box = e => { const { left, top, right, bottom } = e.getBoundingClientRect(); return [left, top, right, bottom].map(Math.round); };
    const view = document.querySelector('.view'), [left, top, right, bottom] = box(view), cv = document.getElementById('cv'), hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    const covered = [...document.querySelectorAll('header, #real, .bar, .panel, .picks')].filter(e => { const b = box(e); return scrollY === 0 && b[0] < right && b[1] < bottom; }).map(e => e.className || e.id || e.tagName);
    return { view: [left, top, right, bottom], text: view.textContent.trim(), scale: box(document.getElementById('scale')), square: cv.offsetWidth / Math.min(right - left, bottom - top), hit: hit === cv, covered, wide: document.documentElement.scrollWidth };
  });
  const first = await look();
  // nothing but the scale of the diamond, which lies wholly in the view, at its lower right
  assert.deepEqual([first.view, first.text, first.hit, first.covered], [seen, '10 mm', true, []]);
  assert.ok(first.scale[0] > (seen[0] + seen[2]) / 2 && first.scale[2] <= seen[2] - 16 && first.scale[1] > (seen[1] + seen[3]) / 2 && first.scale[3] <= seen[3] - 16, JSON.stringify(first));
  assert.ok(Math.abs(first.square - 1.2) < 0.01 && first.wide <= width, JSON.stringify(first));
  await page.evaluate(() => scrollTo(0, 600));
  const { view, hit } = await look();
  assert.deepEqual([view, hit], [seen, true]);
});

test('one way to show the gem is chosen at a time; it keeps the gem as it was changed, says when it was adjusted, and comes back at another press', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t), press = name => page.click(`[data-w="${name}"]`);
  const ways = () => page.evaluate(() => [document.getElementById('showsTitle').textContent, ...[...document.querySelectorAll('#shows button')].map(b => (b.ariaPressed === 'true' ? '*' : '') + b.dataset.w + (b.lastChild.textContent && ' ' + b.lastChild.textContent))]);
  const others = ['salon', 'garden', 'fire', 'white'];
  assert.deepEqual(await ways(), ['Ways to show Diamond', '*cabinet', ...others]);
  await input(page, 'c-disp', 0.06);   // of the gem itself, which no way changes
  await press('fire');
  const fire = await params(page);
  assert.deepEqual([fire.bg, fire.env, fire.tilt, fire.disp], ['room', 'rings', 60, 0.06]);
  assert.equal(await turns(page), false, 'it keeps its angle');
  assert.deepEqual(await ways(), ['Ways to show Diamond', 'cabinet', 'salon', 'garden', '*fire', 'white']);
  await input(page, 'c-tilt', 40);
  assert.equal((await ways())[4], '*fire', 'the gem may be turned');
  await input(page, 'c-exp', 0.5);
  assert.equal((await ways())[4], '*fire adjusted');
  await page.reload(); await page.waitForFunction(() => document.getElementById('ms').textContent !== '–');
  assert.equal((await ways())[4], '*fire adjusted', 'after a reload');
  await press('fire');
  assert.deepEqual(await params(page), fire);
  await press('garden');
  assert.deepEqual([(await params(page)).bg, (await params(page)).env], ['garden', 'studio'], 'nothing of the way before stays');
  await chip(page, 'ruby');
  assert.deepEqual(await ways(), ['Ways to show Ruby', '*salon', 'garden', 'glow', 'deep']);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#mats [aria-pressed=true]')].map(b => b.dataset.m)), ['ruby']);
  // a cut stone has the two effects on its sparkles as it usually comes, which show under the picture and at their controls
  const glowing = await params(page);
  assert.deepEqual([glowing.bg, glowing.linger, glowing.shimmer], ['salon', 5, 0.6]);
  assert.equal(await page.textContent('#real-cameraEffects dd'), 'Star, Bloom, Rainbow rays, Shimmering rays, Afterglow');
  const marked = await marks(page);
  for (const row of ['shimmer', 'linger']) {
    assert.equal(marked[row], 'Camera effect', row);
    assert.match(await page.getAttribute(`#row-${row}`, 'title'), /https:\/\/doi\.org\//, row);
  }
});

test('a link opens a gem in one of its ways in place of what was left, once, and ?random any of them', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t), names = () => page.evaluate(() => [...document.querySelectorAll('#mats [aria-pressed=true], #shows [aria-pressed=true]')].map(b => /** @type {HTMLElement} */ (b).dataset.m ?? /** @type {HTMLElement} */ (b).dataset.w));
  const drawn = () => page.waitForFunction(() => document.getElementById('ms').textContent !== '–');
  const visit = async search => { await page.goto(base + search); await drawn(); assert.equal(page.url(), base); };
  await chip(page, 'ruby'); await page.click('[data-w="glow"]');
  const glow = await params(page);
  await chip(page, 'topaz'); await input(page, 'c-disp', 0.06);
  await visit('?gem=ruby&show=glow');
  assert.deepEqual(await names(), ['ruby', 'glow']);
  assert.deepEqual(await params(page), glow, 'the same as by the buttons');
  await input(page, 'c-exp', 0.5);
  await page.reload(); await drawn();
  assert.deepEqual(await params(page), { ...glow, exp: 0.5 }, 'a reload keeps what was changed');
  await visit('?random');
  const pair = await names();
  assert.equal(pair.length, 2);
  assert.notDeepEqual(pair, ['ruby', 'glow']);
});

test('Random shows another gem in one of its ways; Random details moves the controls and keeps the quality, and One back undoes it press by press', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t), names = () => page.evaluate(() => [document.querySelector('#mats [aria-pressed=true]').dataset.m, document.querySelector('#shows [aria-pressed=true]').dataset.w, document.querySelector('#shows [aria-pressed=true]').lastChild.textContent]);
  const pairs = [await names()];
  for (let i = 0; i < 5; i++) {
    await page.click('#random');
    const pair = await names();
    assert.notDeepEqual(pair, pairs.at(-1));
    assert.equal(pair[2], '', 'as the way sets it');
    pairs.push(pair);
  }
  await page.reload(); await page.waitForFunction(() => document.getElementById('ms').textContent !== '–');
  await page.click('#random');
  pairs.push(await names());
  const gems = pairs.slice(1).map(pair => pair[0]);   // the gem a fresh page starts with was not drawn, and may come
  assert.equal(new Set(gems).size, gems.length, 'no gem twice, a reload in between or not');
  await chip(page, 'ruby'); await page.click('[data-w="glow"]');   // a way that keeps its angle, so that nothing moves by itself
  await input(page, 'c-bounces', 9);
  assert.ok(await page.isDisabled('#back'));
  const first = await params(page), states = [first];
  for (let i = 0; i < 3; i++) {
    const old = await page.inputValue('#json');
    await page.click('#randomDetails');
    await page.waitForFunction(old => document.getElementById('json').value !== old, old);
    states.push(await params(page));
  }
  for (const [i, p] of states.entries()) {
    assert.deepEqual([p.bounces, p.spec], [9, first.spec]);
    if (i) assert.ok(Object.keys(p).filter(k => p[k] !== states[i - 1][k]).length > 20, 'most of the look');
  }
  assert.deepEqual(await names(), ['ruby', 'glow', 'adjusted']);
  for (const p of states.slice(0, -1).reverse()) { await page.click('#back'); assert.deepEqual(await params(page), p); }
  assert.ok(await page.isDisabled('#back'));
  assert.deepEqual(await names(), ['ruby', 'glow', '']);
  await page.evaluate(() => { document.getElementById('randomDetails').click(); /** @type {HTMLElement} */ (document.querySelector('[data-m=topaz]')).click(); });
  await page.waitForFunction(() => document.getElementById('wait').hidden);
  assert.deepEqual(await names(), ['topaz', 'check', ''], 'a gem chosen meanwhile stays');
});

// The same draws on every run: which controls differ between the two ends, and where, is then the same too.
const fixChance = (page, seed) => page.evaluate(seed => {
  let a = seed;
  Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}, seed);
const pressDetails = async page => {
  const old = await page.inputValue('#json');
  await page.click('#randomDetails');
  await page.waitForFunction(old => document.getElementById('json').value !== old, old, { timeout: 120000 });   // up to 20 tries, each of which may compile a shader
  return params(page);
};
const fader = page => page.evaluate(() => {
  const row = document.getElementById('randomAmountRow');
  return row.offsetHeight ? [/** @type {HTMLInputElement} */ (document.getElementById('randomAmount')).value, document.getElementById('randomAmountOut').textContent] : null;
});
// The controls that have nothing between two values.
const APART = ['cut', 'segs', 'env', 'bg', 'anim', 'starN', 'tone', 'dbl', 'persp', 'seed'];
const gradual = (a, b) => Object.keys(a).filter(k => typeof a[k] === 'number' && !APART.includes(k) && a[k] !== b[k]);

test('the fader under Random details goes from the picture before the press to the one chosen, and is there until something else changes the picture', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await open(t);
  await fixChance(page, 1);
  await chip(page, 'ruby'); await page.click('[data-w="glow"]'); await page.click('#play');   // nothing moves by itself
  assert.equal(await fader(page), null, 'no fader before a press');
  const first = await params(page), picture = await finished(page);
  const hit = await pressDetails(page);
  assert.deepEqual(await fader(page), ['100', '100%']);
  assert.notDeepEqual(hit, first);
  const chosen = compare(await finished(page), picture);

  await input(page, 'randomAmount', 0);
  assert.deepEqual(await fader(page), ['0', '0%']);
  assert.deepEqual(await params(page), first);
  // The same params do not give the same pixels each time: the picture differs a little with how many passes a tick had time for.
  const again = compare(await finished(page), picture);
  assert.ok(again.mean < 1 && chosen.mean > 20 * again.mean, `at 0 the picture is the one before the press, not the one chosen: ${JSON.stringify([again, chosen])}`);
  await input(page, 'randomAmount', 100);
  assert.deepEqual(await params(page), hit);

  const steps = [];
  for (let v = 0; v <= 100; v += 10) {
    await input(page, 'randomAmount', v);
    const p = await params(page);
    assert.equal(await page.textContent('#o-exp'), p.exp.toFixed(2), `${v}: the controls show the params`);
    steps.push(p);
  }
  assert.deepEqual([steps[0], steps[10]], [first, hit]);
  const moved = gradual(first, hit);
  assert.ok(moved.includes('exp') && moved.length > 20, 'most of the numbers differ between the ends');
  for (const k of moved) {
    const way = Math.sign(hit[k] - first[k]);
    for (let i = 1; i < steps.length; i++) assert.ok((steps[i][k] - steps[i - 1][k]) * way >= 0, `${k} goes one way: ${steps.map(p => p[k])}`);
  }
  const changes = APART.filter(k => first[k] !== hit[k]).map(k => {
    const values = steps.map(p => p[k]), at = values.findIndex(v => v !== first[k]);
    assert.ok(values.every((v, i) => v === (i < at ? first[k] : hit[k])), `${k} changes over once: ${values}`);
    return at;
  });
  assert.ok(changes.length >= 3 && new Set(changes).size >= 3, `the choices change over at places of their own: ${changes}`);
  for (let v = 100; v >= 0; v -= 10) { await input(page, 'randomAmount', v); assert.deepEqual(await params(page), steps[v / 10], `back at ${v}`); }

  await input(page, 'randomAmount', 30);
  const part = await params(page), partly = await pressDetails(page);
  assert.deepEqual(await fader(page), ['30', '30%'], 'a press leaves the fader where it is');
  await input(page, 'randomAmount', 100);
  const fully = await params(page), far = (p, k) => Math.abs(p[k] - part[k]);
  const numbers = gradual(part, fully);
  assert.ok(numbers.length > 20);
  for (const k of numbers) assert.ok(far(partly, k) <= far(fully, k), `${k}: ${part[k]} ${partly[k]} ${fully[k]}`);
  assert.ok(numbers.filter(k => far(partly, k) < far(fully, k) * 0.5).length > numbers.length * 0.8, 'at 30 the numbers went less than half the way');
  await input(page, 'randomAmount', 0);
  assert.deepEqual(await params(page), part, 'the picture a press starts from is the one that was shown');
  await input(page, 'randomAmount', 30);
  assert.deepEqual(await params(page), partly);

  await page.click('#back');
  assert.deepEqual(await params(page), part);
  assert.equal(await fader(page), null, 'One back hides the fader');
  await pressDetails(page);
  assert.deepEqual(await fader(page), ['30', '30%'], 'the amount is kept for the next press');

  await input(page, 'c-exp', 1.11);
  assert.equal(await fader(page), null, 'a control moved by hand hides the fader');
  assert.equal((await params(page)).exp, 1.11);
  const hides = {
    'loaded params': async () => {
      await page.setInputFiles('#loadParams', { name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(first)) });
      await page.waitForFunction(() => document.getElementById('msg').textContent === 'Params loaded');
    },
    'a drag on the picture': async () => { await page.mouse.move(230, 350); await page.mouse.down(); await page.mouse.move(260, 350); await page.mouse.up(); },
    'another gem': () => chip(page, 'topaz'),
    'a way to show the gem': () => page.click('[data-w="sunset"]')
  };
  for (const [what, act] of Object.entries(hides)) {
    await pressDetails(page);
    assert.ok(await fader(page), `a press shows the fader again, before ${what}`);
    const old = await params(page);
    await act();
    assert.equal(await fader(page), null, `${what} hides the fader`);
    assert.notDeepEqual(await params(page), old, `${what} changed the picture`);
  }

  await pressDetails(page);
  await input(page, 'randomAmount', 0);
  const zero = await params(page);
  assert.notDeepEqual(await pressDetails(page), zero, 'at 0 a press would change nothing');
  assert.deepEqual(await fader(page), ['100', '100%']);
  await page.click('#back');
  assert.deepEqual(await params(page), zero);
});

test('no step of the fader waits for a shader, whichever of them the press itself did not draw with', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // A browser of its own: the shaders that the tests before compiled are ready in every page of theirs.
  const { chromium } = await import('playwright'), fresh = await chromium.launch({ headless: true, args: CHROMIUM_ARGS });
  const page = await fresh.newPage({ locale: 'en-US', viewport: { width: 900, height: 700 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  t.after(async () => { await fresh.close(); assert.deepEqual(errors, []); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('ms').textContent !== '–');
  await fixChance(page, 30);
  const inside = p => [p.milk, p.opal].map(v => v > 0);
  assert.deepEqual(inside(await params(page)), [false, false], 'a diamond is clear');
  assert.deepEqual(inside(await pressDetails(page)), [true, true], 'these draws choose a milky stone with an opal\'s colours');
  await page.waitForFunction(() => document.getElementById('wait').hidden);
  const { waited, kinds } = await page.evaluate(async () => {
    const wait = document.getElementById('wait'), fader = /** @type {HTMLInputElement} */ (document.getElementById('randomAmount'));
    const waited = [], kinds = new Set(), frame = () => new Promise(requestAnimationFrame);
    new MutationObserver(() => { if (!wait.hidden) waited.push(fader.value); }).observe(wait, { attributes: true, attributeFilter: ['hidden'] });
    for (let i = -20; i <= 20; i++) {
      fader.value = String(Math.abs(i) * 5); fader.dispatchEvent(new Event('input'));
      const p = JSON.parse(/** @type {HTMLTextAreaElement} */ (document.getElementById('json')).value);
      kinds.add([p.cut, p.bg, ...['milk', 'mottle', 'patch', 'bubbles', 'opal', 'under'].map(k => Math.round(p[k] * 100) > 0)].join());
      await frame(); await frame();   // the tick that draws it is the one that would wait
    }
    return { waited, kinds: kinds.size };
  });
  assert.ok(kinds > 2, `on the way the stone is drawn in ways that neither end has: ${kinds}`);
  assert.deepEqual(waited, [], 'the steps of the fader at which the sign came up');
});

test('no label is cut or lies over another, in either language', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  for (const locale of ['en-US', 'ja-JP']) for (const [width, height] of [[1280, 800], [390, 844]]) {
    const page = await open(t, { locale, viewport: { width, height } });
    await fixChance(page, 7);
    await pressDetails(page);   // the fader is there only after a press
    assert.ok(await fader(page));
    const { scroll, bad, right } = await page.evaluate(() => {
      for (const d of document.querySelectorAll('details')) d.open = true;
      for (const r of document.querySelectorAll('.row')) r.style.display = '';   // also the ones of another cut
      const bad = [], box = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
      const line = box(document.querySelector('.row output')).height * 1.7;   // lower than two lines
      for (const e of document.querySelectorAll('button, summary, .row > span, #real dt, .bar span')) if (e.offsetWidth && box(e).height > line) bad.push(`wraps: ${e.textContent}`);
      for (const r of document.querySelectorAll('.row:not(.chk)')) if (box(r.querySelector('span')).right > r.querySelector('input, select').getBoundingClientRect().left) bad.push(`over the control: ${r.id}`);
      for (const s of document.querySelectorAll('select')) {
        const has = s.offsetWidth;
        s.style.cssText = 'width:auto;min-width:max-content;justify-self:start';
        if (s.offsetWidth > has) bad.push(`an option is cut: ${s.id}`);
        s.style.cssText = '';
      }
      const button = document.getElementById('language').getBoundingClientRect(), header = document.querySelector('header').getBoundingClientRect();
      return { scroll: document.documentElement.scrollWidth, bad, right: header.right - button.right };
    });
    assert.deepEqual(bad, [], `${locale} ${width}`);
    assert.ok(scroll <= width, `${locale} ${width}: no sideways scrolling`);
    assert.ok(right <= 16.5, `${locale} ${width}: the language button is at the right edge`);
    await page.close();   // it would go on drawing its gem, and the next page would wait for the GPU
  }
});

// Written out, not taken from the tables of the page, which would agree with themselves in any order.
const ORDER = [
  ['Material', '素材', 'gemReset ior disp color color2 dens fluor silk milk mottle patch bubbles opal rough ripple wear stamp'],
  ['Shape', '形', 'cut table crown pav gird starD upD loD aspect square segs sTable sCrown sPav stepDA stepsC stepsP sAspect corner sGird sides len cRad term dbl trunc bLen bHigh bLean bEdge'],
  ['Light and placement', '光と置き方', 'env file ldrBoost envI envYaw envPitch hs fill backI rings duty spN spSize spPow seed under walls tilt yaw roll bg bgCol facing mm'],
  ['Motion', '動き', 'anim amount frames fps'],
  ['Shooting', '撮影', 'pad persp fov dof focus exp mblur'],
  ['Effects', '演出', 'bloomI bloomR bloomF thr starI starN starL starA rain shimmer linger tone sat'],
  ['Quality and export', '計算と書き出し', 'bounces spec pscale name size ss zipFps exportZip still saveParams loadBtn copyParams jsonBox']
];

test('the sections and what is in them go from what reality fixes to what is free, in either language', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  for (const [locale, column] of [['en-US', 0], ['ja-JP', 1]]) {
    const page = await open(t, { locale });
    const { opened, shown } = await page.evaluate(() => {
      const sections = [...document.querySelectorAll('.panel > details')], opened = sections.filter(d => d.open).map(d => d.id);
      for (const d of sections) d.open = true;
      for (const r of document.querySelectorAll('.row')) r.style.display = '';   // also the ones of another cut
      // as the eye reads them: from the top down, then from the left
      const read = elements => [...elements].map(e => ({ e, r: e.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left).map(({ e }) => e);
      return {
        opened, shown: read(sections).map(d => [d.querySelector('summary').textContent,
          read(d.querySelectorAll('.row, .chips, .acts button, details')).map(e => e.id.replace(/^row-/, '')).join(' ')])
      };
    });
    assert.deepEqual(shown, ORDER.map(section => [section[column], section[2]]), locale);
    assert.deepEqual(opened, ['g-mat', 'g-shape', 'g-light', 'g-anim', 'g-out'], locale);
  }
});

// Opens packages/kaleidoscope/ in headless Chromium and measures what it shows. One page load
// is shared by the checks. Skipped when Playwright's Chromium is not installed.
//
// The stones move, so where they are is read from the image: a stone pixel is a pixel of the
// k = 0 image (the cell seen directly) that differs from the light's diffuser plate. Checks that
// compare two images stop the tube first (Swing angle 0) and wait until two frames in a row agree.
// For this the shared page shows a few stones of one size before the bright plate (PLAIN); the starting points are packed
// with stones, and the checks of those are apart.
//
// With KALEIDOSCOPE_BEFORE set to an earlier copy of the repository's packages folder it also checks, in a test for each starting point,
// that it looks exactly as it did there and takes no longer to draw.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { basename, extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { foldPoint, TRIANGLE_R } from '../mirror/mirror.js';
import { TOL, BAND, readCanvas, sample, lin, srgb, symmetry, rotate, reflect, translate, toCell, mirrorDistance, againstTurned } from '../mirror/measure.js';
import { DT } from '../chamber/chamber.js';
import { LIGHT, diffuser } from '../light/light.js';
import { normalizeParams, MATERIALS } from '../gem/gem-renderer.js';
import { GLASS, PALETTE } from './scene.js';
import { tone } from './glow.js';
import { GROUPS, KNOBS, OPAL_GLOW, PAUSE, STARTS, UNREAL, valuesOf, VESSELS } from './knobs.js';
import { CLOSE } from '../panel/panel.js';
import { CHROMIUM_ARGS } from '../gem-cli/chromium-args.mjs';
import { start } from '../start/start.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json' };
const CFG = { mirrors: 2, n: 6 };
const CELL = 512;                                  // the page's cell resolution
const STILL = 0.5;                                 // mean absolute difference (0..255) below which two frames count as the same
// The plate as the screen shows it, in sRGB.
const PLATE = (() => {
  const { width: w, height: h, data } = diffuser({ ...LIGHT, size: CELL }), d = new Float32Array(data.length);
  for (let i = 0; i < d.length; i += 4) d.set(tone([...data.subarray(i, i + 3)]).map(srgb), i);
  return { w, h, d };
})();
const STONE_R = 0.19;
// Few gems of a middling size in the dark, with strong glints.
const DARK = { size: 0.11, variation: 0.5, density: 0.74, solidity: 0, sparkle: 1.2, jewelry: 0.2, whole: 0 };
const PLAIN = { density: 0.25, size: STONE_R, variation: 0, backlight: 1, sparkle: 0, jewelry: 0, bloom: 0, depth: 2.5, solidity: 0, idle: 0, turn: 0, mood: 0, n: CFG.n };   // eight stones; deep colours, which tell glass from the plate; no motion but the tube's
// Large glass before a bright plate, as changes to Gems.
const GLASSY = { glass: 1, size: 0.19, variation: 0.45, density: 0.9, depth: 1.3, solidity: 0.7, fill: 0.4, n: 6, reflectance: 0.92, backlight: 0.9, sparkle: 0.15, jewelry: 0, bloom: 0 };
// The same in the oil wand, where it bends the light more.
const IN_OIL = { ...GLASSY, vessel: 'wand', size: 0.2, density: 0.98, depth: 1.8, solidity: 0.3, viscosity: 0.69, reflectance: 0.95, backlight: 1, sparkle: 0.4, iorX: 1.7, dispX: 12, bloom: 0.2 };
const MIXED = 0.6;                                 // a Glass share with both gems and glass among the stones

const mad = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.d.length; i += 4) for (let c = 0; c < 3; c++) { s += Math.abs(a.d[i + c] - b.d[i + c]); n++; } return s / n; };
const setSlider = (page, id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = Number(v) === 1; else e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, [id, v]);
// The page's clock stands still except when the test steps it, so the stones lie the same way however fast the machine
// draws. One step is one animation frame FRAME_MS after the last (the longest step the page simulates in one frame).
const FRAME_MS = 100;
// Nor does it learn how long the GPU takes, so it draws every frame in the detail it opens with.
const holdClock = page => page.addInitScript(ms => {
  const get = WebGL2RenderingContext.prototype.getExtension;
  WebGL2RenderingContext.prototype.getExtension = function (name) { return name === 'EXT_disjoint_timer_query_webgl2' ? null : get.call(this, name); };
  let now = 0, queue = [];
  performance.now = () => now;
  window.requestAnimationFrame = cb => queue.push(cb);
  window.stepClock = n => { for (; n > 0; n--) { now += ms; const q = queue; queue = []; for (const cb of q) cb(now); } };
}, FRAME_MS);
// Without the gems at the back, so that the few stones of PLAIN can be told apart and from the plate.
const withoutBackdrop = async page => {
  const file = 'packages/kaleidoscope/scene.js', source = await readFile(resolve(root, file), 'utf8'), dry = 'dry: Object.freeze({ size: 0.28, variation: 0.4, density: 0.97,';
  assert.equal(source.split(dry).length, 2);
  await page.route('**/' + file, r => r.fulfill({ body: source.replace(dry, dry.replace('0.97', '0')), contentType: 'text/javascript' }));
};
const step = (page, n) => page.evaluate(n => window.stepClock(n), n);
const nextFrame = page => step(page, 1);
// Reads frames until three in a row agree (two could match only because no physics step fell between them);
// returns the last one and the larger difference of the two pairs.
async function settle(page, timeout = 90000) {
  const end = Date.now() + timeout;
  let prev = await readCanvas(page, 'view'), last = Infinity;
  for (;;) {
    await nextFrame(page);
    const img = await readCanvas(page, 'view'), d = mad(prev, img);
    if (Math.max(d, last) <= STILL || Date.now() > end) return { img, still: Math.max(d, last) };
    prev = img; last = d;
  }
}

// glassMoving: frames one second apart as the page opens (Glass at MIXED).
// moving: then with Glass 0 (gems only), frames one second apart.
const MOVING = 11, GLASS_MOVING = 3;
// view: after stopping the tube (Swing angle 0) and waiting for the stones to rest; Glass 0.
// mixed, allGlass: the same resting stones with Glass at MIXED, then at 1.
// knobs: with Glass back at 0 (`rest`, the same picture as view), one knob at a time is moved and put back:
// Dispersion × 10, IOR × 2, Sparkle 1, Jewelry light 1, Backlight 0, Mirror reflectance 0.6, Mirrors 3, n 4.
// mixedShop, glassShop: Glass at MIXED, then at 1, with Jewelry light 1.
// The mirror reflectance starts at 1 for all the other checks, since R < 1 darkens the folded images and breaks the symmetry.
let browser, srv, base, skip = false, glassMoving = [], moving = [], view, mixed, allGlass, defaults, still, errors = [];
const knobs = {};
// The address of a server of `root`.
const serve = root => new Promise(ok => {
  const s = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const p = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
    if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
    try { const body = await readFile(p); res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(body); }
    catch { res.writeHead(404).end(); }
  }).listen(0, '127.0.0.1', () => ok(s));
});
before(async () => {
  const { chromium } = await import('playwright');
  try { browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS }); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) { skip = true; return; } throw e; }
  srv = await serve(root);
  base = `http://127.0.0.1:${srv.address().port}/packages/kaleidoscope/`;
  const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
  page.on('pageerror', e => errors.push(e.message));
  await holdClock(page);
  await withoutBackdrop(page);
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000, polling: 50 });
  defaults = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#panel input')].map(e => [e.id, e.type === 'checkbox' ? Number(e.checked) : Number(e.value)])));
  // Where the stones come to rest depends on what the page opened with. From here, both gems and glass are among the few in view at MIXED.
  await page.evaluate(n => localStorage.setItem('kaleidoscope', JSON.stringify({ start: 'gems', changes: { n, size: 0.17 } })), CFG.n);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000, polling: 50 });
  for (const [id, v] of Object.entries(PLAIN)) await setSlider(page, id, v);
  await setSlider(page, 'reflectance', 1);
  await setSlider(page, 'glass', MIXED);
  const shoot = async (list, count) => { for (let i = 0; i < count; i++) { if (i) await step(page, 1000 / FRAME_MS); list.push(await readCanvas(page, 'view')); } };
  await step(page, 30);   // the stones that were high in the pile fall down
  await shoot(glassMoving, GLASS_MOVING);
  await setSlider(page, 'glass', 0);
  await nextFrame(page);
  await shoot(moving, MOVING);
  await setSlider(page, 'swing', 0);
  await step(page, 300);   // the tube swings out little by little
  ({ img: view, still } = await settle(page));
  const after = async (id, v) => { await setSlider(page, id, v); await nextFrame(page); return readCanvas(page, 'view'); };
  const shop = async name => { knobs[name + 'Shop'] = await after('jewelry', 1); await setSlider(page, 'jewelry', 0); };
  mixed = await after('glass', MIXED);
  await shop('mixed');
  allGlass = await after('glass', 1);
  await shop('glass');
  knobs.rest = await after('glass', 0);
  for (const [id, v, name] of [['dispX', 10, 'fire'], ['iorX', 2, 'bent'], ['sparkle', 1, 'lit'], ['jewelry', 1, 'shop'], ['backlight', 0, 'dark'], ['reflectance', 0.6, 'dim'], ['mirrors', 3, 'tri'], ['n', 4, 'square']]) {
    knobs[name] = await after(id, v);
    await setSlider(page, id, id === 'reflectance' ? 1 : PLAIN[id] ?? defaults[id]);
  }
  await page.close();
}, { timeout: 300000 });
after(async () => { await browser?.close(); srv?.close(); });

// Pixels of the k = 0 image, away from the mirrors and inside the tube.
function* directPixels(img, cfg = CFG) {
  for (let row = 0; row < img.h; row++) for (let col = 0; col < img.w; col++) {
    const p = toCell(img, col, row, cfg.mirrors);
    if (p.x * p.x + p.y * p.y > 1 || foldPoint(p.x, p.y, cfg).k !== 0 || mirrorDistance(img, p, cfg) < BAND) continue;
    yield (row * img.w + col) * 4;
  }
}
// The plate at the cell point seen at view pixel i (k = 0 only), channel c.
const plateAt = (img, i, c) => {
  const p = toCell(img, (i >> 2) % img.w, Math.floor((i >> 2) / img.w), CFG.mirrors);
  return sample(PLATE, (p.x + 1) / 2 * PLATE.w - 0.5, (1 - p.y) / 2 * PLATE.h - 0.5, c);
};
const isStone = (img, i) => {
  let m = 0;
  for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(img.d[i + c] - plateAt(img, i, c)));
  return m > 6;
};
// Distance in pixels from each pixel to the nearest stone pixel (chamfer 3-4, /3).
function stoneDistance(img) {
  const { w, h } = img, D = new Float64Array(w * h).fill(1e9);
  for (const i of directPixels(img)) if (isStone(img, i)) D[i >> 2] = 0;
  const relax = (x, y, dx, dy, c) => { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) D[y * w + x] = Math.min(D[y * w + x], D[Y * w + X] + c); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { relax(x, y, -1, 0, 3); relax(x, y, 0, -1, 3); relax(x, y, -1, -1, 4); relax(x, y, 1, -1, 4); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { relax(x, y, 1, 0, 3); relax(x, y, 0, 1, 3); relax(x, y, 1, 1, 4); relax(x, y, -1, 1, 4); }
  return D.map(v => v / 3);
}
// Direct pixels farther from every stone than a sprite's glare margin: only the back shows there.
const MARGIN = STONE_R * normalizeParams({}).pad / (1 / 400) + 4;   // pixels; 400 px per tube radius on the 800 px view
let backCache;
const backPixels = () => {
  if (!backCache) { const D = stoneDistance(view); backCache = [...directPixels(view)].filter(i => D[i >> 2] > MARGIN); }
  return backCache;
};
// Connected stone regions of the k = 0 image (4-neighbours), largest first: [{ pixels, cx, cy }] in view pixels.
function stoneRegions(img) {
  const mask = new Uint8Array(img.w * img.h);
  for (const i of directPixels(img)) if (isStone(img, i)) mask[i >> 2] = 1;
  const out = [];
  for (let s = 0; s < mask.length; s++) {
    if (mask[s] !== 1) continue;
    const q = [s], px = []; mask[s] = 2;
    while (q.length) {
      const p = q.pop(), x = p % img.w, y = (p - x) / img.w; px.push(p);
      for (const [X, Y] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (X < 0 || Y < 0 || X >= img.w || Y >= img.h || mask[Y * img.w + X] !== 1) continue;
        mask[Y * img.w + X] = 2; q.push(Y * img.w + X);
      }
    }
    out.push({ pixels: px, cx: px.reduce((a, p) => a + p % img.w, 0) / px.length, cy: px.reduce((a, p) => a + Math.floor(p / img.w), 0) / px.length });
  }
  return out.sort((a, b) => b.pixels.length - a.pixels.length);
}
const lum = (d, i) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
const wedgeSymmetry = (img, cfg = CFG) => {
  const a = Math.PI / cfg.n;
  return {
    r1: symmetry(img, cfg, rotate(2 * a)), r2: symmetry(img, cfg, rotate(-2 * a)),
    m: symmetry(img, cfg, reflect({ x: Math.sin(a / 2), y: -Math.cos(a / 2) })), half: symmetry(img, cfg, rotate(a)),
  };
};
const assertWedgeSymmetry = (t, img, tag, cfg = CFG) => {
  const { r1, r2, m, half } = wedgeSymmetry(img, cfg);
  t.diagnostic(`${tag}: rotation +: ${r1.mad.toFixed(3)} (${r1.n} px), rotation -: ${r2.mad.toFixed(3)}, reflection: ${m.mad.toFixed(3)} (${m.n} px), half-step rotation: ${half.mad.toFixed(3)}`);
  for (const r of [r1, r2, m]) { assert.ok(r.n > 10000); assert.ok(r.mad <= TOL, `${tag}: ${JSON.stringify(r)}`); }
  assert.ok(half.mad > 4 * TOL, `${tag}: a non-symmetry must show a difference`);
};

test('file:// shows how to open the page', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.goto(pathToFileURL(join(here, 'index.html')).href);
  assert.match(await page.textContent('#err'), /npx serve \./);
  assert.ok(await page.isVisible('#err'));
});

test('the page loads without errors', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  let y = 0;
  for (let i = 0; i < view.d.length; i += 4) y += lum(view.d, i);
  t.diagnostic(`mean linear luminance of the whole view: ${(y / (view.w * view.h)).toFixed(4)}`);
  assert.deepEqual(errors, []);
});

test('the stones move: frames one second apart differ, each with the mirrors\' symmetry', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const d = [mad(moving[0], moving[1]), mad(moving[1], moving[2]), mad(moving[0], moving[2])];
  t.diagnostic(`mean absolute differences 0-1, 1-2, 0-2: ${d.map(v => v.toFixed(3)).join(', ')}`);
  for (const v of d) assert.ok(v > 1, `frames differ by ${v}`);
  // The check that a non-symmetry differs needs a stone well in view; a sliver at the edge is too little.
  const full = moving.filter(img => stoneRegions(img)[0]?.pixels.length > 5000).slice(0, 3);
  assert.equal(full.length, 3);
  full.forEach(img => assertWedgeSymmetry(t, img, `frame ${moving.indexOf(img)}`));
});

test('with the tube stopped (Swing angle 0) the stones come to rest: frames in a row agree', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  t.diagnostic(`difference of the last frames: ${still.toFixed(4)}`);
  assert.ok(still <= STILL, `still ${still}`);
});

test('the back of the cell is the light\'s diffuser plate', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  let sum = 0, n = 0;
  for (const i of backPixels()) { for (let c = 0; c < 3; c++) sum += Math.abs(view.d[i + c] - plateAt(view, i, c)); n++; }
  t.diagnostic(`back pixels: ${n}, mean absolute difference from diffuser(): ${(sum / n / 3).toFixed(3)}`);
  assert.ok(n > 1000, `back pixels: ${n}`);
  assert.ok(sum / n / 3 <= TOL);
});

test('two mirrors, n=6: the gems are folded with the mirrors\' symmetry', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  assertWedgeSymmetry(t, view, 'at rest');
});

// Stone pixels seen directly (s) and those of them with a vivid colour, HSV S >= 0.5 and V >= 0.3 (v).
const saturated = img => {
  let s = 0, v = 0;
  for (const i of directPixels(img)) {
    if (!isStone(img, i)) continue;
    s++;
    const [r, g, b] = [img.d[i], img.d[i + 1], img.d[i + 2]], max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max / 255 >= 0.3 && (max - min) / max >= 0.5) v++;
  }
  return { s, v };
};

// Single stones drawn by the core in the light's environment, on a transparent background, in several
// orientations: [{ w, h, d }] straight-alpha sRGB. Any page of the server can import the modules.
async function renderStones(params, poses) {
  const page = await browser.newPage();
  try {
    await page.goto(new URL('../gem-cli/harness.html', base).href);
    const list = await page.evaluate(async ([params, poses]) => {
      const G = await import('/packages/gem/gem-renderer.js'), L = await import('/packages/light/light.js');
      const r = G.createRenderer(); r.setEnvironment(L.environment({}));
      return poses.map(pose => {
        const d = r.render({ ...params, ...pose, env: 'custom', anim: 'none', bg: 'transparent' }, { size: 128, supersample: 2 }).data;
        let s = ''; for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
        return btoa(s);
      });
    }, [params, poses]);
    return list.map(b => ({ w: 128, h: 128, d: new Uint8Array(Buffer.from(b, 'base64')) }));
  } finally { await page.close(); }
}
const hsv = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  const h = c === 0 ? 0 : mx === r ? 60 * ((g - b) / c) : mx === g ? 60 * (2 + (b - r) / c) : 60 * (4 + (r - g) / c);
  return { h: (h + 360) % 360, s: mx ? c / mx : 0, v: mx / 255 };
};
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const POSES = [20, 45, 70, 90].flatMap(tilt => [0, 30, 60].map(yaw => ({ tilt, yaw, roll: yaw / 2 })));
const BLUE = '#3a6cff';

test('a coloured glass shard lit from behind takes the glass\'s colour, with less rainbow than a diamond of the same shape', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const stone = ({ ior, disp, color, dens }) => ({ cut: 'shard', ior, disp, color, dens });
  const glass = stone({ ...GLASS, color: BLUE }), diamond = stone(MATERIALS.diamond);
  const [G, D] = [await renderStones(glass, POSES), await renderStones(diamond, POSES)];
  const body = hsv(0x3a, 0x6c, 0xff).h;
  // Rainbow: saturated pixels (the dispersion test's S >= 0.5, V >= 0.3) whose hue is away from the body colour.
  const rainbow = imgs => {
    let n = 0, k = 0;
    for (const img of imgs) for (let i = 0; i < img.d.length; i += 4) {
      if (img.d[i + 3] < 128) continue;
      n++;
      const c = hsv(img.d[i], img.d[i + 1], img.d[i + 2]);
      if (c.s >= 0.5 && c.v >= 0.3 && hueGap(c.h, body) > 45) k++;
    }
    return { n, k };
  };
  G.forEach((img, j) => {
    let n = 0, m = [0, 0, 0];
    for (let i = 0; i < img.d.length; i += 4) if (img.d[i + 3] >= 128) { n++; for (let c = 0; c < 3; c++) m[c] += img.d[i + c]; }
    const c = hsv(...m.map(v => v / n));
    t.diagnostic(`glass tilt ${POSES[j].tilt} yaw ${POSES[j].yaw}: ${n} px, mean hue ${c.h.toFixed(1)}°, saturation ${c.s.toFixed(3)}`);
    assert.ok(n > 1000, `stone pixels: ${n}`);
    assert.ok(c.h >= 200 && c.h <= 250, `hue ${c.h}`);
    assert.ok(c.s >= 0.3, `saturation ${c.s}`);
  });
  const g = rainbow(G), d = rainbow(D);
  t.diagnostic(`rainbow pixels: glass ${g.k} / ${g.n} (${(100 * g.k / g.n).toFixed(3)}%), diamond ${d.k} / ${d.n} (${(100 * d.k / d.n).toFixed(3)}%)`);
  assert.ok(d.k > 0, 'the diamond shard shows some fire');
  assert.ok(g.k / g.n < d.k / d.n);
});

test('each stone is drawn in its own orientation', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // The two largest stone regions seen directly, compared at the same offsets from their centroids where both are stone.
  // Stones in contact make one region, so the first frame that shows two apart is used.
  const frames = [view, ...moving], at = frames.findIndex(img => stoneRegions(img)[1]?.pixels.length > 1000);
  t.diagnostic(`stone regions per frame (px): ${frames.map(img => stoneRegions(img).slice(0, 3).map(r => r.pixels.length).join('/')).join(', ')}`);
  assert.ok(at >= 0, 'two stones are seen apart in some frame');
  const img = frames[at], [A, B] = stoneRegions(img), inB = new Set(B.pixels);
  let sum = 0, cnt = 0;
  for (const p of A.pixels) {
    const x = p % img.w, y = (p - x) / img.w, q = Math.round(y - A.cy + B.cy) * img.w + Math.round(x - A.cx + B.cx);
    if (!inB.has(q)) continue;
    for (let c = 0; c < 3; c++) { sum += Math.abs(img.d[p * 4 + c] - img.d[q * 4 + c]); cnt++; }
  }
  t.diagnostic(`common pixels: ${cnt / 3}, mean absolute difference: ${(sum / cnt).toFixed(3)}`);
  assert.ok(cnt / 3 > 1000, `common pixels: ${cnt / 3}`);
  assert.ok(sum / cnt > 0);
});

// What the screen's knobs show at a starting point.
const atStart = id => Object.fromEntries(KNOBS.map(k => [k.id, k.start[id]]));

const hexHue = c => hsv(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))).h;
const PALETTE_HUES = PALETTE.slice(0, -1).map(hexHue);   // the last colour is nearly clear
const meanHsv = (img, pixels) => { const m = [0, 0, 0]; for (const p of pixels) for (let c = 0; c < 3; c++) m[c] += img.d[p * 4 + c]; return hsv(...m.map(v => v / pixels.length)); };
const REGION = 500;   // px: smaller regions are slivers at the mirrors' edges
const describe = (img, regions) => regions.map(r => { const c = meanHsv(img, r.pixels); return `${r.pixels.length} px h ${c.h.toFixed(0)} s ${c.s.toFixed(2)}`; }).join('; ');

test('Glass 1 makes every stone glass in a palette colour, a share between only some of them', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const glass = stoneRegions(allGlass).filter(r => r.pixels.length > REGION);
  t.diagnostic(`Glass 1 regions: ${describe(allGlass, glass)}`);
  const coloured = glass.filter(r => meanHsv(allGlass, r.pixels).s >= 0.2);   // the others are the nearly clear glass
  assert.ok(coloured.length > 0);
  for (const r of coloured) {
    const c = meanHsv(allGlass, r.pixels), gap = Math.min(...PALETTE_HUES.map(h => hueGap(h, c.h)));
    assert.ok(c.s >= 0.3, `saturation ${c.s}`);
    assert.ok(gap <= 30, `hue ${c.h} is ${gap}° from the palette`);
  }
  const d = [mad(view, mixed), mad(mixed, allGlass), mad(view, allGlass)];
  t.diagnostic(`differences: Glass 0 to ${MIXED} ${d[0].toFixed(3)}, ${MIXED} to 1 ${d[1].toFixed(3)}, 0 to 1 ${d[2].toFixed(3)}`);
  assert.ok(d[0] > 0.1 && d[1] > 0.1);
});

test('the glass stones move too: their pixels shift between frames one second apart, each with the mirrors\' symmetry', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // Glass pixels: stone pixels seen directly with a strong colour (diamonds' fire is a few pixels of it).
  const glassMask = img => { const m = new Set(); for (const i of directPixels(img)) if (isStone(img, i) && hsv(img.d[i], img.d[i + 1], img.d[i + 2]).s >= 0.35) m.add(i >> 2); return m; };
  const masks = glassMoving.map(glassMask);
  const change = (a, b) => { let x = 0; for (const p of a) if (!b.has(p)) x++; for (const p of b) if (!a.has(p)) x++; return x / new Set([...a, ...b]).size; };
  const d = [change(masks[0], masks[1]), change(masks[1], masks[2])];
  t.diagnostic(`glass pixels per frame: ${masks.map(m => m.size).join(', ')}; changed share 0-1, 1-2: ${d.map(v => v.toFixed(3)).join(', ')}`);
  for (const m of masks) assert.ok(m.size > 300, `glass pixels: ${m.size}`);
  for (const v of d) assert.ok(v > 0.1, `changed share ${v}`);
  glassMoving.forEach((img, i) => assertWedgeSymmetry(t, img, `glass frame ${i}`));
});
test('the page first opens at the Gems starting point, with every knob on the screen', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  t.diagnostic(JSON.stringify(defaults));
  assert.deepEqual(defaults, atStart('gems'));
});

// The 10° bins of hue that at least 0.2% of the stones' pixels show vividly.
const hues = img => {
  const bins = new Array(36).fill(0);
  let n = 0;
  for (const i of directPixels(img)) {
    if (!isStone(img, i)) continue;
    n++;
    const c = hsv(img.d[i], img.d[i + 1], img.d[i + 2]);
    if (c.s >= 0.3 && c.v >= 0.3) bins[Math.floor(c.h / 10) % 36]++;
  }
  return { n, count: bins.filter(b => b > 0.002 * n).length };
};
test('Dispersion × 1 → 10 brings more hues into the stones', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const a = hues(knobs.rest), b = hues(knobs.fire);
  t.diagnostic(`hues: × 1 ${a.count} (${a.n} px), × 10 ${b.count} (${b.n} px)`);
  assert.ok(a.n > 5000 && b.n > 5000);
  assert.ok(b.count > a.count);
});

test('Sparkle lights the stones and not the plate; Backlight 0 takes the plate away', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const mean = (img, px) => px.reduce((a, i) => a + lum(img.d, i), 0) / px.length;
  const stone = [...directPixels(knobs.rest)].filter(i => isStone(knobs.rest, i)), back = backPixels();
  t.diagnostic(`stones: ${mean(knobs.rest, stone).toFixed(4)} → ${mean(knobs.lit, stone).toFixed(4)}; plate: ${mean(knobs.rest, back).toFixed(4)} → ${mean(knobs.lit, back).toFixed(4)}; Backlight 0: ${mean(knobs.dark, back).toFixed(4)}`);
  assert.ok(mean(knobs.lit, stone) > 1.1 * mean(knobs.rest, stone));
  let sum = 0; for (const i of back) for (let c = 0; c < 3; c++) sum += Math.abs(knobs.lit.d[i + c] - knobs.rest.d[i + c]);
  assert.ok(sum / back.length / 3 < 0.2, 'the plate stays');
  assert.equal(mean(knobs.dark, back), 0);
});

test('Jewelry light brightens the gems alone, neither the glass nor the plate', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const mean = (img, px) => px.reduce((a, i) => a + lum(img.d, i), 0) / px.length;
  const changed = (a, b, px) => px.filter(i => [0, 1, 2].some(c => a.d[i + c] !== b.d[i + c])).length;
  // The glass of `mixed` has another outline than the gems in its place.
  const D = stoneDistance(mixed), stones = [...directPixels(knobs.rest)].filter(i => isStone(knobs.rest, i)), plate = backPixels().filter(i => D[i >> 2] > MARGIN);
  // Of the same stones some are glass in `mixed`: there the picture is another than with gems alone.
  const same = i => [0, 1, 2].every(c => mixed.d[i + c] === knobs.rest.d[i + c]), gems = stones.filter(same), glass = stones.filter(i => !same(i));
  t.diagnostic(`gems ${gems.length} px: ${mean(mixed, gems).toFixed(4)} → ${mean(knobs.mixedShop, gems).toFixed(4)}; glass ${glass.length} px`);
  assert.ok(gems.length > 2000 && glass.length > 2000 && plate.length > 1000);
  assert.ok(mean(knobs.mixedShop, gems) > 1.1 * mean(mixed, gems));
  assert.equal(changed(mixed, knobs.mixedShop, glass), 0);
  assert.equal(changed(mixed, knobs.mixedShop, plate), 0, 'the plate stays');
  assert.ok(mad(knobs.rest, knobs.shop) > 1);
  assert.equal(mad(allGlass, knobs.glassShop), 0);
});

test('IOR × changes the stones\' pixels', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  let sum = 0, n = 0;
  for (const i of directPixels(knobs.rest)) if (isStone(knobs.rest, i)) { for (let c = 0; c < 3; c++) sum += Math.abs(knobs.rest.d[i + c] - knobs.bent.d[i + c]); n++; }
  t.diagnostic(`stone pixels: ${n}, mean absolute difference IOR × 1 vs 2: ${(sum / n / 3).toFixed(3)}`);
  assert.ok(n > 5000);
  assert.ok(sum > 0);
});

// Mean linear luminance per k over the folded images inside the tube, away from the mirror lines.
const luminanceOfK = (img, cfg = CFG) => {
  const acc = new Map();
  for (let row = 0; row < img.h; row++) for (let col = 0; col < img.w; col++) {
    const p = toCell(img, col, row, cfg.mirrors), q = foldPoint(p.x, p.y, cfg);
    if (q.x * q.x + q.y * q.y > 1 || mirrorDistance(img, p, cfg) < BAND) continue;
    const a = acc.get(q.k) ?? [0, 0]; a[0] += lum(img.d, (row * img.w + col) * 4); a[1]++; acc.set(q.k, a);
  }
  return new Map([...acc].map(([k, [s, n]]) => [k, { y: s / n, n }]));
};

test('Mirror reflectance 1 → 0.6 darkens the outer images and leaves the centre region as it was', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const a = luminanceOfK(knobs.rest), b = luminanceOfK(knobs.dim), outer = Math.max(...a.keys());
  t.diagnostic([...a.keys()].sort((x, y) => x - y).map(k => `k=${k}: ${a.get(k).y.toFixed(4)} → ${b.get(k).y.toFixed(4)} (${a.get(k).n} px)`).join(', '));
  const centre = b.get(0).y / a.get(0).y, out = b.get(outer).y / a.get(outer).y;
  t.diagnostic(`centre ×${centre.toFixed(4)}, outer (k=${outer}) ×${out.toFixed(4)} (0.6^${outer} = ${(0.6 ** outer).toFixed(4)})`);
  assert.equal(outer, CFG.n);
  assert.ok(Math.abs(centre - 1) <= 0.03, `centre ×${centre}`);
  assert.ok(out < 1, `outer ×${out}`);
});

test('Mirrors 2 → 3 gives the three-mirror symmetry the two-mirror view does not have', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const cfg = { mirrors: 3 }, T = 3 * TRIANGLE_R, h = TRIANGLE_R / 2;
  const maps = {
    up: translate(0, T), right: translate(T * Math.sqrt(3) / 2, -T / 2), left: translate(-T * Math.sqrt(3) / 2, -T / 2),
    edge: p => ({ x: p.x, y: 2 * h - p.y }),
    vertex120: p => { const q = rotate(2 * Math.PI / 3)({ x: p.x, y: p.y + TRIANGLE_R }); return { x: q.x, y: q.y - TRIANGLE_R }; },
  };
  const tri = Object.fromEntries(Object.entries(maps).map(([k, m]) => [k, symmetry(knobs.tri, cfg, m)]));
  const not = symmetry(knobs.tri, cfg, translate(T / 2, 0)), before = symmetry(knobs.rest, cfg, maps.up);
  t.diagnostic(Object.entries(tri).map(([k, r]) => `${k}: ${r.mad.toFixed(3)} (${r.n} px)`).join(', ') + `, non-symmetry: ${not.mad.toFixed(3)}, two-mirror view translated: ${before.mad.toFixed(3)}`);
  for (const r of Object.values(tri)) { assert.ok(r.n > 10000); assert.ok(r.mad <= TOL, JSON.stringify(r)); }
  assert.ok(not.mad > 4 * TOL && before.mad > 4 * TOL, 'a non-symmetry must show a difference');
});

test('n 6 → 4 gives the 90° symmetry in place of the 60°', t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  assertWedgeSymmetry(t, knobs.square, 'n=4', { mirrors: 2, n: 4 });
  const sixty = symmetry(knobs.square, { mirrors: 2, n: 4 }, rotate(Math.PI / 3));
  t.diagnostic(`n=4 rotated by 60°: ${sixty.mad.toFixed(3)}`);
  assert.ok(sixty.mad > 4 * TOL);
});

// Runs `measure(arg)` in a page of the server, with the modules `M` and helpers:
// `tube(start, changes, seed)` makes stones as the page does, `coverage(tube)` is the share of what its mirrors show
// that lies on a stone, read from the alpha of the cell without its back.
async function measure(fn, arg) {
  const page = await browser.newPage();
  try {
    await page.goto(new URL('../gem-cli/harness.html', base).href);
    return await page.evaluate(async ([fn, arg]) => {
      const M = Object.assign({}, ...await Promise.all(['gem/gem-renderer', 'chamber/chamber', 'mirror/mirror', 'kaleidoscope/cell', 'kaleidoscope/scene', 'kaleidoscope/knobs', 'kaleidoscope/view', 'kaleidoscope/sprites', 'kaleidoscope/pace', 'kaleidoscope/glow', 'kaleidoscope/pieces', 'kaleidoscope/vessel', 'light/light'].map(m => import(`/packages/${m}.js`))));
      M.tube = (start, changes, seed = M.SEED) => {
        const values = M.valuesOf({ start, changes }), vessel = M.createVessel(values, seed);
        return { values, vessel, looks: vessel.looks, run: s => { for (let i = 0; i < s / M.DT; i++) vessel.step(M.DT); } };
      };
      const S = 200, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S);
      // The createSprites() of a context, with these environments by the lights' names.
      M.lit = (gl, lights) => { const s = M.createSprites(gl); for (const [name, image] of Object.entries(lights)) s.setLight(name, image); return s; };
      const dark = { width: 1, height: 1, data: new Float32Array([0, 0, 0, 1]) }, sprites = M.lit(gl, { all: dark, smooth: dark, through: dark });
      const fb = gl.createFramebuffer(), px = new Float32Array(S * S * 4);
      const shownBy = ({ mirrors, n }) => { const out = []; for (let i = 0; i < S * S; i++) { const x = (i % S + 0.5) / S * 2 - 1, y = (Math.floor(i / S) + 0.5) / S * 2 - 1; if (x * x + y * y < 1 && M.foldPoint(x, y, { mirrors, n }).k === 0) out.push(i * 4 + 3); } return out; };
      M.coverage = ({ vessel, looks, values }) => {
        cell.compose(M.sceneOf(vessel.poses(), looks, values), sprites);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
        const shown = shownBy(values);
        return shown.filter(i => px[i] > 0.5).length / shown.length;
      };
      return (0, eval)(`(${fn})`)(M, arg);
    }, [String(fn), arg]);
  } finally { await page.close(); }
}

test('more Density covers more of what the mirrors show', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const densities = [0, 0.2, 0.4, 0.6, 0.8, 1];
  // The mean of three tubes at several moments: where a few stones happen to lie sways a single one.
  const rows = await measure((M, densities) => densities.map(density => [2, 3].map(mirrors => {
    const all = [];
    for (const seed of [1, 2, 3]) { const tube = M.tube('gems', { density, mirrors }, seed); for (let i = 0; i < 12; i++) { all.push(M.coverage(tube)); tube.run(1.7); } }
    return all.reduce((a, c) => a + c, 0) / all.length;
  })), densities);
  densities.forEach((d, i) => t.diagnostic(`density ${d}: two mirrors ${rows[i][0].toFixed(3)}, three ${rows[i][1].toFixed(3)}`));
  for (const k of [0, 1]) { assert.equal(rows[0][k], 0); for (let i = 1; i < rows.length; i++) assert.ok(rows[i][k] > rows[i - 1][k]); }
});

test('glass covers the cell as gems do', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const [two, three] = await measure((M, IN_OIL) => [2, 3].map(mirrors => M.coverage(M.tube('gems', { ...IN_OIL, mirrors }))), IN_OIL);
  t.diagnostic(`two mirrors ${two.toFixed(3)}, three ${three.toFixed(3)}`);
  assert.ok(two > 0.5 && three > 0.5);
});

test('Gems: during 20 s of turning the stones always cover at least 80% of what two mirrors show, and 60% of three', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const least = await measure(M => [2, 3].map(mirrors => { const tube = M.tube('gems', { mirrors }), out = []; for (let i = 0; i <= 80; i++) { out.push(M.coverage(tube)); tube.run(0.25); } return Math.min(...out); }));
  t.diagnostic(`least coverage: two mirrors ${least[0].toFixed(3)}, three ${least[1].toFixed(3)}`);
  assert.ok(least[0] >= 0.8 && least[1] >= 0.6);
});

test('leaving out the stones the mirrors do not show does not change the picture', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const list = await measure((M, { GLASSY, IN_OIL }) => {
    const out = [], canvas = new OffscreenCanvas(1, 1), view = M.createView(canvas), px = new Uint8Array(4 * 700 * 500), gl = M.contextOf(canvas);
    view.resize(700, 500);
    for (const [start, changes] of [['gems', {}], ['gems', { mirrors: 3 }], ['gems', { n: 2 }], ['gems', { n: 12 }], ['gemsOil', {}], ['gemsOil', { mirrors: 3 }], ['gems', IN_OIL], ['gems', { ...GLASSY, solidity: 1 }], ['gems', { solidity: 1, glass: 0.5 }], ['retro', {}], ['retro', { mirrors: 2 }], ['retro', { mirrors: 2, solidity: 0, n: 12 }], ['retroOil', {}], ['retroOil', { mirrors: 3 }]]) {
      const tube = M.tube(start, { ...changes, sparkle: 2 });   // the widest glare
      const read = all => { view.draw(tube.vessel.poses(), tube.looks, tube.values, { all, detail: 1 }); gl.readPixels(0, 0, 700, 500, gl.RGBA, gl.UNSIGNED_BYTE, px); return px.slice(); };
      let differing = 0, scene;
      for (let k = 0; k < 8; k++) {
        tube.run(1);
        const a = read(true), b = read(false);
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) differing++;
        scene = M.sceneOf(tube.vessel.poses(), tube.looks, tube.values);
      }
      out.push({ start, changes, differing, stones: scene.length, seen: M.seen(scene, tube.values, 200).length });
    }
    return out;
  }, { GLASSY, IN_OIL });
  for (const r of list) { t.diagnostic(JSON.stringify(r)); assert.equal(r.differing, 0); }
  // Bent glass with three mirrors shows nearly every stone somewhere, and so do pieces, which bend the view more.
  for (const r of list) if (['gems', 'gemsOil'].includes(r.start)) assert.ok(r.seen < 0.9 * r.stones);
});

test('a stone out of view is drawn when thick glass bends the view to it', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const r = await measure((M, IN_OIL) => {
    const canvas = new OffscreenCanvas(1, 1), view = M.createView(canvas), gl = M.contextOf(canvas), px = new Uint8Array(4 * 400 * 400);
    view.resize(400, 400);
    const looks = [{ kind: 'gem', material: 'ruby', cut: 'brilliant' }, { kind: 'glass', color: '#f4f8ff', cut: 'octa', shardSeed: 1 }], values = { ...M.valuesOf({ start: 'gems', changes: IN_OIL }), sparkle: 0 };
    // The gem lies beside the wedge the mirrors show, the glass over its border.
    const draw = (solidity, yaw, gem, all) => {
      const poses = [{ x: 0.3, y: -0.5, r: 0.1, layer: 0, yaw: 0, gemTilt: 90, roll: 0 }, { x: -0.15, y: -0.5, r: 0.3, layer: 1, yaw, tilt: 90, roll: 0 }];
      view.draw(gem ? poses : poses.slice(1), gem ? looks : looks.slice(1), { ...values, solidity }, { all, detail: 1 });
      gl.readPixels(0, 0, 400, 400, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px.slice();
    };
    const differing = (a, b) => a.reduce((n, v, i) => n + (v !== b[i]), 0), sum = { flat: 0, bent: 0, left: 0 };
    for (let yaw = 0; yaw < 90; yaw += 15) {
      const bent = draw(1, yaw, true, false);
      sum.flat += differing(draw(0, yaw, true, true), draw(0, yaw, false, true));
      sum.bent += differing(bent, draw(1, yaw, false, true));
      sum.left += differing(bent, draw(1, yaw, true, true));
    }
    return sum;
  }, IN_OIL);
  t.diagnostic(JSON.stringify(r));
  assert.equal(r.flat, 0, 'the gem is out of view');
  assert.ok(r.bent > 100, 'the glass shows it');
  assert.equal(r.left, 0);
});

test('Gems without Changing palette shows at least four colours far apart, and hardly any stone as a black lump', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t);
  await setSlider(page, 'turn', 0); await setSlider(page, 'mood', 0);
  await setSlider(page, 'density', 0.78);   // the gems at the back are dark on purpose: here they hardly show
  const { mirrors, n: wedges } = valuesOf({ start: 'gems', changes: {} });
  for (const time of [0, 5, 10, 15]) {
    await page.evaluate(time => {
      const c = window.kaleidoscope.picture({ size: 800, passes: 4, time }), k = Object.assign(document.createElement('canvas'), { id: 'shot', width: 800, height: 800 });
      document.getElementById('shot')?.remove(); document.body.append(k); k.getContext('2d').drawImage(c, 0, 0);
    }, time);
    const img = await readCanvas(page, 'shot'), bins = new Array(36).fill(0);
    let n = 0, black = 0;
    for (const i of directPixels(img, { mirrors, n: wedges })) {
      n++;
      const c = hsv(img.d[i], img.d[i + 1], img.d[i + 2]);
      if (c.s >= 0.4 && c.v >= 0.25) bins[Math.floor(c.h / 10) % 36]++;
      if (c.v < 0.12) black++;
    }
    // The most hues that lie at least 40° from each other.
    const strong = [...bins.keys()].filter(k => bins[k] > 0.01 * n).map(k => k * 10);
    const from = h => strong.map(x => (x - h + 360) % 360).sort((x, y) => x - y).reduce((set, x) => x - set.at(-1) >= 40 && x <= 320 ? [...set, x] : set, [0]).map(x => (x + h) % 360);
    const colours = strong.map(from).reduce((x, y) => y.length > x.length ? y : x, []);
    t.diagnostic(`${time} s: hues ${colours.join(', ')}; black ${(100 * black / n).toFixed(1)}%`);
    assert.ok(colours.length >= 4, `${colours}`);
    assert.ok(black < 0.15 * n, `${black} of ${n}`);
  }
});

// The page's picture() with the knobs as they are, after `changes` to the starting point.
async function pictureOf(page, start, changes, time) {
  await press(page, `start-${start}`);
  for (const [id, v] of Object.entries(changes)) await setSlider(page, id, v);
  await page.evaluate(time => {
    const c = window.kaleidoscope.picture({ size: 800, passes: 4, time }), k = Object.assign(document.createElement('canvas'), { id: 'shot', width: 800, height: 800 });
    document.getElementById('shot')?.remove(); document.body.append(k); k.getContext('2d').drawImage(c, 0, 0);
  }, time);
  return readCanvas(page, 'shot');
}

test('jade, amber and the opals show no black from any side, their flat backs too, and flicker less than a diamond as they turn', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const rows = await measure(M => {
    const S = 130, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S), fb = gl.createFramebuffer(), px = new Float32Array(S * S * 4), out = [];
    for (const start of ['gems', 'gemsOil']) {
      const values = M.valuesOf({ start, changes: {} }), sprites = M.lit(gl, { all: M.environment(values), smooth: M.smoothed(values) });
      // As the screen shows the stone, 0..255; null where it is not.
      const look = (material, cut, gemTilt) => {
        cell.compose([{ x: 0, y: 0, r: 0.8, layer: 0, glass: false, params: M.stoneParams({ yaw: 30, gemTilt, roll: 0 }, { kind: 'gem', material, cut }) }], sprites, { detail: 1 });
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
        return Array.from({ length: S * S }, (_, i) => px[i * 4 + 3] < 0.99 ? null : M.tone([px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]).map(v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));
      };
      for (const [material, cut] of [['jade', 'cabochon'], ['amber', 'cabochon'], ['opal', 'cabochon'], ['blackOpal', 'cabochon'], ['diamond', 'brilliant']]) {
        const black = [90, 45, 0, -45, -90].map(tilt => { const on = look(material, cut, tilt).filter(Boolean); return 100 * on.filter(c => Math.max(...c) < 20).length / on.length; });
        // What one frame changes and the next takes back, near face on and near the flat back.
        const flicker = [90, -90].map(from => {
          const frames = Array.from({ length: 12 }, (_, k) => look(material, cut, from + 1.5 * k));
          let sum = 0, n = 0;
          for (let k = 1; k < 11; k++) for (let i = 0; i < S * S; i++) {
            const [a, b, c] = [frames[k - 1][i], frames[k][i], frames[k + 1][i]];
            if (!a || !b || !c) continue;
            for (let j = 0; j < 3; j++) { const p = b[j] - a[j], q = c[j] - b[j]; sum += p * q < 0 ? Math.min(Math.abs(p), Math.abs(q)) : 0; n++; }
          }
          return sum / n;
        });
        out.push({ start, material, black, flicker });
      }
    }
    return out;
  });
  for (const { start, material, black, flicker } of rows) {
    t.diagnostic(`${start}: ${material}: black ${black.map(v => v.toFixed(1)).join(' / ')}% from face on to the back; flicker ${flicker.map(v => v.toFixed(2)).join(' and ')} of 255`);
    if (material === 'diamond') continue;
    assert.ok(black.every(v => v < 5), `${start} ${material} ${black}`);
    const diamond = rows.find(r => r.start === start && r.material === 'diamond').flicker;
    flicker.forEach((v, k) => assert.ok(v < diamond[k], `${start} ${material} ${v} ${diamond[k]}`));
  }
});

test('the lamps do not cover jade and amber with white specks', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const rows = await measure(M => {
    const S = 200, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), view = M.createView(gl.canvas), px = new Uint8Array(S * S * 4), out = [];
    view.resize(S, S);
    for (const start of ['gems', 'gemsOil']) for (const material of ['jade', 'amber']) for (const gemTilt of [90, 75, 60, 50, 20]) {
      const pose = { x: 0, y: 0, r: 0.8, layer: 0, yaw: 30, tilt: 0, gemTilt, roll: 0 };
      view.draw([pose], [{ kind: 'gem', material, cut: 'cabochon' }], { ...M.valuesOf({ start, changes: {} }), mirrors: 2, n: 2, bloom: 0 }, { all: true, passes: 4, detail: 2 });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // A speck is far brighter than what is a few pixels away on all four sides.
      const at = (x, y) => px[(y * S + x) * 4 + 2], D = 5;
      let specks = 0;
      for (let y = D; y < S - D; y++) for (let x = D; x < S - D; x++) if (at(x, y) > 60 + Math.max(at(x - D, y), at(x + D, y), at(x, y - D), at(x, y + D))) specks++;
      out.push({ start, material, gemTilt, specks });
    }
    return out;
  });
  t.diagnostic(JSON.stringify(rows));
  // A few glints have some 40 such pixels, the lights of the faceted gems more than 200.
  for (const r of rows) assert.ok(r.specks < 100, JSON.stringify(r));
});

test('the flat back of amber hardly ever turns white with a lamp it mirrors', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const rows = await measure(M => {
    const S = 80, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), view = M.createView(gl.canvas), px = new Uint8Array(S * S * 4), out = [];
    view.resize(S, S);
    for (const gemTilt of [-15, -25, -35, -45, -55, -65, -75]) for (let roll = 0; roll < 360; roll += 20) {
      view.draw([{ x: 0, y: 0, r: 0.8, layer: 0, yaw: 30, tilt: 0, gemTilt, roll }], [{ kind: 'gem', material: 'amber', cut: 'cabochon' }], { ...M.valuesOf({ start: 'gemsOil', changes: {} }), mirrors: 2, n: 2, bloom: 0 }, { all: true });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let on = 0, pale = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] > 40) { on++; if (px[i + 2] > 150) pale++; }
      out.push(100 * pale / on);
    }
    return out;
  });
  const pale = rows.reduce((a, v) => a + v, 0) / rows.length;
  t.diagnostic(`${pale.toFixed(1)}% white over ${rows.length} poses`);
  assert.ok(pale < 3.5, 'lamps wide enough to fill the face give 5%');
});

test('Gems in oil and Gems hardly blow out to white at any density', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t);
  for (const [start, density] of [['gemsOil', 0.2], ['gemsOil', 0.5], ['gemsOil', 0.9], ['gems', 0.5], ['gems', 0.94]]) {
    let most = 0;
    for (const time of [0, 5, 10, 20]) {
      const img = await pictureOf(page, start, { density }, time);
      let n = 0, white = 0, lit = 0;
      for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
        if (Math.hypot(x + 0.5 - img.w / 2, y + 0.5 - img.h / 2) > img.w / 2) continue;
        const i = (y * img.w + x) * 4;
        n++;
        if (Math.min(img.d[i], img.d[i + 1], img.d[i + 2]) >= 250) white++;
        if (Math.max(img.d[i], img.d[i + 1], img.d[i + 2]) >= 200) lit++;
      }
      t.diagnostic(`${start}, density ${density}, ${time} s: white ${(100 * white / n).toFixed(2)}%, a channel at 200 or more ${(100 * lit / n).toFixed(1)}%`);
      assert.ok(white < 0.05 * n, `${white} of ${n}`);
      most = Math.max(most, lit / n);
    }
    // At a low density a wand's view is empty for a while.
    assert.ok(most > 0.002, `something glitters at ${start} ${density}`);
  }
});

test('the starting points\' jeweller\'s light saves gems from turning black, and leaves the dark between them', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // What the cell holds of the stones, as the screen would show it without the glow. There is no plate, so all alpha is a stone's.
  const rows = await measure(M => {
    const S = 400, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S), fb = gl.createFramebuffer(), px = new Float32Array(S * S * 4);
    const code = v => v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055, out = [];
    for (const [start, changes] of [['gems', {}], ['gems', { density: 0.5 }], ['gemsOil', {}]]) {
      const tube = M.tube(start, changes), { backlight, sparkle, jewelry } = tube.values;
      const lights = [0, jewelry].map(jewelry => M.lit(gl, { all: M.environment({ backlight, sparkle, jewelry }), smooth: M.smoothed({ backlight, sparkle, jewelry }) }));
      let now = 0;
      for (const time of [5, 20, 40]) {
        tube.run(time - now); now = time;
        const [without, lit] = lights.map(sprites => {
          cell.compose(M.sceneOf(tube.vessel.poses(), tube.looks, tube.values), sprites, { detail: 1 });
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
          gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
          const bright = []; let black = 0, gap = 0;
          for (let i = 0; i < px.length; i += 4) {
            if (px[i + 3] === 0) gap = Math.max(gap, px[i], px[i + 1], px[i + 2]);
            if (px[i + 3] < 0.99) continue;
            const c = M.tone([px[i], px[i + 1], px[i + 2]]);
            if (Math.max(...c.map(code)) <= 10 / 255) black++;
            bright.push(code(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]));
          }
          bright.sort((a, b) => a - b);
          return { black: 100 * black / bright.length, glitter: bright.at(-1) / bright[bright.length >> 1], gap };
        });
        out.push({ start, density: tube.values.density, time, without, lit });
      }
    }
    return out;
  });
  for (const { start, density, time, without, lit } of rows) {
    t.diagnostic(`${start}, density ${density}, ${time} s: black ${without.black.toFixed(2)}% → ${lit.black.toFixed(2)}% of the stones, brightest to median ${without.glitter.toFixed(2)} → ${lit.glitter.toFixed(2)}`);
    assert.ok(lit.black < without.black || without.black === 0);
    assert.equal(lit.gap, 0, 'nothing between the stones');
  }
});

test('Bloom brightens what is around the bright spots and nothing far from them', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t), dark = { ...DARK, density: 0.2 };
  const off = await pictureOf(page, 'gemsOil', { ...dark, bloom: 0 }, 5), on = await pictureOf(page, 'gemsOil', { ...dark, bloom: 1 }, 5);
  // Spots that glow are at least this bright once toned.
  const spots = [], NEAR = 8, FAR = 130;
  for (let i = 0; i < off.d.length; i += 4) if (Math.max(off.d[i], off.d[i + 1], off.d[i + 2]) >= 240) spots.push([(i >> 2) % off.w, Math.floor((i >> 2) / off.w)]);
  const near = { n: 0, sum: 0 }, far = { n: 0, sum: 0 };
  let darker = 0;
  for (let y = 2; y < off.h; y += 4) for (let x = 2; x < off.w; x += 4) {
    if (Math.hypot(x + 0.5 - off.w / 2, y + 0.5 - off.h / 2) > off.w / 2 - 2) continue;
    const i = (y * off.w + x) * 4, d = Math.min(...spots.map(([u, v]) => Math.hypot(u - x, v - y)));
    const gain = [0, 1, 2].reduce((s, c) => s + on.d[i + c] - off.d[i + c], 0) / 3, z = d === 0 ? null : d < NEAR ? near : d > FAR ? far : null;
    if (gain < -2) darker++;
    if (z) { z.n++; z.sum += gain; }
  }
  t.diagnostic(`${spots.length} bright px; mean gain within ${NEAR} px ${(near.sum / near.n).toFixed(2)} (${near.n}), beyond ${FAR} px ${(far.sum / far.n).toFixed(3)} (${far.n}); darker: ${darker}`);
  assert.ok(near.n > 100 && far.n > 100);
  assert.ok(near.sum / near.n > 20);
  assert.ok(far.sum / far.n < 0.5);
  assert.equal(darker, 0);
  // Even the brightest plate does not glow: it would lay a haze over the whole picture.
  const plate = { density: 0, backlight: 1 };
  assert.equal(mad(await pictureOf(page, 'gemsOil', { ...plate, bloom: 0 }, 0), await pictureOf(page, 'gemsOil', { ...plate, bloom: 1 }, 0)), 0);
});

test('the glow and its stars keep the mirrors\' symmetry, and stay inside the tube', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // No backdrop: comparing the images pixel by pixel errs more the more edges there are, also without the glow.
  const page = await openPage(t), knobs = { reflectance: 1, bloom: 1, density: 0.7, whole: 0 };
  for (const n of [3, 5, 6]) {
    const img = await pictureOf(page, 'gemsOil', { ...knobs, n }, 5);
    assertWedgeSymmetry(t, img, `n=${n}`, { mirrors: 2, n });
    let outside = 0;
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (Math.hypot(x + 0.5 - img.w / 2, y + 0.5 - img.h / 2) > img.w / 2 + 1) outside = Math.max(outside, ...img.d.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 3));
    assert.equal(outside, 0);
  }
  // At the window's border the glow of the spots outside the window is missing.
  const img = await pictureOf(page, 'gemsOil', { ...knobs, density: 0.4, mirrors: 3 }, 5), cfg = { mirrors: 3 }, border = 30;
  // The seam across the middle of the screen takes whole pixels to whole pixels, also those of the glow. A repeat of the pattern does not: resampling alone gives 2.5.
  const seam = symmetry(img, cfg, p => ({ x: p.x, y: -2 * TRIANGLE_R - p.y }), border), up = symmetry(img, cfg, translate(0, 3 * TRIANGLE_R), border);
  t.diagnostic(`three mirrors: seam ${seam.mad.toFixed(3)}, translation ${up.mad.toFixed(3)}`);
  for (const [r, limit] of /** @type {const} */ ([[seam, TOL], [up, 1.5 * TOL]])) { assert.ok(r.n > 10000); assert.ok(r.mad <= limit, JSON.stringify(r)); }
});

test('an angle turns the picture, its glow and its stars about the middle of the screen', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // Resampling the sharp stones alone gives up to 3; a star that does not turn with the picture gives 9 and more.
  const S = 500, angle = 20 * Math.PI / 180, LIMIT = 6;
  const pictures = await measure((M, { S, angle, DARK }) => [2, 3].map(mirrors => {
    const tube = M.tube('gemsOil', { ...DARK, mirrors, bloom: 1 }), view = M.createView(new OffscreenCanvas(S, S)), gl = M.contextOf(view.canvas);
    tube.run(5);
    view.resize(S, S);
    const read = angle => {
      view.draw(tube.vessel.poses(), tube.looks, tube.values, { ...M.sampling(4), angle });
      const px = new Uint8Array(4 * S * S), rows = [];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let y = S - 1; y >= 0; y--) rows.push(...px.subarray(y * S * 4, (y + 1) * S * 4));
      return rows;
    };
    return [read(0), read(angle)];
  }), { S, angle, DARK });
  pictures.forEach(([rest, turned], i) => {
    const [a, b] = [rest, turned].map(d => ({ w: S, h: S, d }));
    // At the border the glow of the spots outside the picture is missing.
    const same = againstTurned(b, a, angle, 30), other = againstTurned(b, a, -angle, 30);
    t.diagnostic(`${i + 2} mirrors: ${same.toFixed(3)}, turned the other way ${other.toFixed(3)}`);
    assert.ok(same <= LIMIT, `${i + 2} mirrors: ${same}`); assert.ok(other > 4 * LIMIT);
  });
});

test('the cell holds the stones\' light in linear light, also far above white', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const means = await measure(M => [0.25, 1, 4, 8].map(v => {
    const S = 64, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S), sprites = M.lit(gl, { all: { width: 1, height: 1, data: new Float32Array([v, v, v, 1]) } });
    const look = { kind: 'gem', material: 'aquamarine', cut: 'step' };
    cell.compose([{ x: 0, y: 0, r: 0.8, layer: 0, params: M.stoneParams({ yaw: 0, gemTilt: 70, roll: 0 }, look) }], sprites, { detail: 2 });
    const px = new Float32Array(S * S * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
    gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
    const m = [0, 0, 0]; for (let i = 0; i < px.length; i++) if (i % 4 < 3) m[i % 4] += px[i] / S / S;
    return m.map(x => x / v);
  }));
  t.diagnostic(means.map(m => m.map(v => v.toFixed(4)).join(' ')).join(' | '));
  assert.ok(means[0][2] > 0.1);
  for (const m of means) m.forEach((v, c) => assert.ok(Math.abs(v / means[1][c] - 1) < 0.03, `${means}`));
});

test('glass colours the light behind it: red glass and blue glass over each other let through the product of what each does', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const r = await measure(M => {
    const S = 128, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S), fb = gl.createFramebuffer(), sprites = M.lit(gl, { through: M.gathered() });
    const PLATE = [1.6, 1.5, 1.4];
    cell.setBackground({ width: 1, height: 1, data: new Float32Array([...PLATE, 1]) });
    const stone = (color, x, depth, cut, tilt) => ({ x, y: 0, r: 0.6, layer: x, glass: true, params: M.stoneParams({ yaw: 20, tilt, roll: 0 }, { kind: 'glass', color, cut, shardSeed: 5 }, { ior: 1, disp: 1, depth }) });
    const draw = (stones, sparkle) => {
      sprites.setLight('glints', M.glints(), sparkle);
      cell.compose(stones, sprites, { detail: 2 });
      const px = new Float32Array(S * S * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
      gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
      return px;
    };
    const share = (px, p, c) => px[p * 4 + c] / PLATE[c], out = { shapes: [] };
    for (const [cut, tilt] of [['shard', 90], ['shard', 60], ['octa', 70]]) {
      const red = stone('#ff2338', -0.2, 1, cut, tilt), blue = stone('#2f62ff', 0.2, 1, cut, tilt);
      const [a, b, both, lit] = [draw([red], 0), draw([blue], 0), draw([red, blue], 0), draw([red, blue], 1)];
      let n = 0, error = 0, sum = 0, product = [0, 0, 0], A = [0, 0, 0], B = [0, 0, 0], darker = 0, added = 0;
      for (let p = 0; p < S * S; p++) {
        if (both[p * 4 + 3] === 0) continue;
        const changed = px => [0, 1, 2].some(c => Math.abs(share(px, p, c) - 1) > 0.02);
        for (let c = 0; c < 3; c++) { if (lit[p * 4 + c] < both[p * 4 + c] - 1e-3) darker++; added += lit[p * 4 + c] - both[p * 4 + c]; }
        if (!changed(a) || !changed(b)) continue;
        n++;
        for (let c = 0; c < 3; c++) { const want = share(a, p, c) * share(b, p, c); error += Math.abs(share(both, p, c) - want); sum += want; A[c] += share(a, p, c); B[c] += share(b, p, c); }
      }
      out.shapes.push({ cut, tilt, n, error: error / sum, red: A.map(v => v / n), blue: B.map(v => v / n), darker, added });
    }
    // The middle of a flat pane seen straight on.
    const middle = depth => { const px = draw([stone('#2f62ff', 0, depth, 'shard', 90)], 0); return [0, 1, 2].map(c => share(px, S / 2 * S + S / 2, c)); };
    out.depths = [0, 0.5, 1, 2, 3].map(middle);
    out.deep = middle(40);
    return out;
  });
  for (const s of r.shapes) {
    t.diagnostic(`${s.cut} tilt ${s.tilt}: ${s.n} px, error ${(100 * s.error).toFixed(3)}%, red ${s.red.map(v => v.toFixed(3))}, blue ${s.blue.map(v => v.toFixed(3))}`);
    assert.ok(s.n > 500 && s.error < 0.03);
    assert.ok(s.red[0] > 2 * s.red[2] && s.blue[2] > 2 * s.blue[0], 'each in its colour');
    assert.equal(s.darker, 0, 'the glints only add light');
    assert.ok(s.added > 0);
  }
  t.diagnostic(`a pane at Color depth 0, 0.5, 1, 2, 3: ${r.depths.map(d => d.map(v => v.toFixed(3)).join(' ')).join(' | ')}`);
  for (const v of r.depths[0]) assert.ok(Math.abs(v - 1) < 0.07, 'colourless glass leaves the plate as bright as it is');
  for (let i = 1; i < 5; i++) assert.ok(r.depths[i][0] < r.depths[i - 1][0] && r.depths[i][2] > 0.85);
  // Only the light reflected from the surface (4.3%) is left of the red. With the core's mixing of the channels it would be 6%.
  t.diagnostic(`at 40: ${r.deep.map(v => v.toFixed(4))}`);
  assert.ok(r.deep[0] < 0.05 && r.deep[2] > 0.85);
});

// Pixels [index, distance from the centre] of the tube's circle.
const discPixels = img => Array.from({ length: img.w * img.h }, (_, p) => [p * 4, Math.hypot(p % img.w + 0.5 - img.w / 2, Math.floor(p / img.w) + 0.5 - img.h / 2)]).filter(([, r]) => r < img.w / 2 - 3);
const NEW = { ...GLASSY, solidity: 0, uneven: 0, age: 0, turn: 0 };

test('Solidity, Uneven light and Mirror age each show at 1 more than in the sketch, and nowhere but where they belong', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t), off = await pictureOf(page, 'gems', NEW, 5), disc = discPixels(off);
  const change = (a, b, list) => list.reduce((s, [i]) => s + Math.abs(a.d[i] - b.d[i]) + Math.abs(a.d[i + 1] - b.d[i + 1]) + Math.abs(a.d[i + 2] - b.d[i + 2]), 0) / list.length / 3;
  // What each changed in the sketch that the look was modelled on, added one at a time to the same stones.
  for (const [id, sketch] of [['solidity', 34.5], ['uneven', 18.3], ['age', 12.9]]) {
    const on = await pictureOf(page, 'gems', { ...NEW, [id]: 1 }, 5), d = change(off, on, disc);
    t.diagnostic(`${id}: ${d.toFixed(2)}, sketch ${sketch}`);
    assert.ok(d > sketch, id);
    if (id === 'age') {
      const direct = disc.filter(([i]) => { const p = toCell(off, (i >> 2) % off.w, Math.floor((i >> 2) / off.w), 2); return foldPoint(p.x, p.y, CFG).k === 0 && mirrorDistance(off, p, CFG) > 6; });
      assert.ok(direct.length > 5000);
      assert.equal(change(off, on, direct), 0, 'the part seen directly stays');
    }
  }
});

test('the looks do not touch each other: uneven light is a factor, solidity stays near the stone', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const r = await measure(M => {
    const S = 256, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S), fb = gl.createFramebuffer(), sprites = M.lit(gl, { through: M.gathered() });
    cell.setBackground({ width: 1, height: 1, data: new Float32Array([1, 1, 1, 1]) }); cell.setUneven(M.unevenness(S));
    const field = M.unevenness(S).data;
    const draw = knobs => {
      const stone = { x: 0, y: 0, r: 0.5, layer: 0, glass: true, params: M.stoneParams({ yaw: 20, tilt: 75, roll: 0 }, { kind: 'glass', color: '#2f62ff', cut: 'shard', shardSeed: 5 }, { ior: 1, disp: 1, depth: 0.3 }) };
      cell.compose([stone], sprites, { ...knobs, detail: 2 });
      const px = new Float32Array(S * S * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
      gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
      return px;
    };
    const at = p => [(p % S + 0.5) / S * 2 - 1, (Math.floor(p / S) + 0.5) / S * 2 - 1];
    const disc = [...Array(S * S).keys()].filter(p => Math.hypot(...at(p)) < 0.97), out = { uneven: [] };
    for (const solidity of [0, 1]) {
      const a = draw({ solidity }), b = draw({ solidity, uneven: 1 });
      out.uneven.push(Math.max(...disc.map(p => { const f = field[((S - 1 - Math.floor(p / S)) * S + p % S) * 4 + 1]; return Math.abs(b[p * 4 + 1] - f * a[p * 4 + 1]); })));
    }
    const far = lim => disc.filter(p => Math.hypot(...at(p)) > lim), plain = draw({});
    const thick = draw({ solidity: 1 }), max = (a, list) => Math.max(...list.map(p => Math.abs(a[p * 4 + 1] - plain[p * 4 + 1])));
    out.outside = max(thick, far(0.86));
    // On the plate, right beside the stone.
    out.shadow = max(thick, far(0.3).filter(p => [0, 1, 2].every(c => Math.abs(plain[p * 4 + c] - 1) < 1e-3)));
    return out;
  });
  t.diagnostic(JSON.stringify(r));
  for (const e of r.uneven) assert.ok(e < 0.02);
  assert.equal(r.outside, 0);
  assert.ok(r.shadow > 0.1);
});

test('Sparkle is the strength of the glints of glass, down to none', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t), mean = img => img.d.reduce((a, v) => a + v, 0) / img.d.length, means = [];
  for (const sparkle of [0, 0.4, 1, 2]) means.push(mean(await pictureOf(page, 'gems', { ...GLASSY, sparkle }, 5)));
  t.diagnostic(`mean value at Sparkle 0, 0.4, 1, 2: ${means.map(v => v.toFixed(2))}`);
  for (let i = 1; i < means.length; i++) assert.ok(means[i] > means[i - 1] + 0.2);
});

test('Dispersion × 1 → 12 brings more hues into the glass', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // The hues (10° bins) inside beads of one colour, seen in several orientations over the bright plate.
  const DISP = [1, 3, 6, 12];
  const pixels = await measure((M, [palette, DISP, IN_OIL]) => {
    const S = 96, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S), fb = gl.createFramebuffer();
    const { sparkle, backlight, iorX, depth } = IN_OIL;
    const sprites = M.lit(gl, { through: M.gathered() }); sprites.setLight('glints', M.glints(), sparkle);
    cell.setBackground(M.diffuser({ size: S, backlight }));
    return palette.map(color => DISP.map(disp => {
      const out = [], px = new Float32Array(S * S * 4);
      for (let i = 0; i < 8; i++) {
        cell.compose([{ x: 0, y: 0, r: 0.8, layer: 0, glass: true, params: M.stoneParams({ yaw: 47 * i, tilt: 55 + 5 * i, roll: 0 }, { kind: 'glass', color, cut: 'octa', shardSeed: 1 }, { ior: iorX, disp, depth }) }], sprites, { detail: 2 });
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
        for (let p = 0; p < S * S; p++) if (Math.hypot(p % S - S / 2, Math.floor(p / S) - S / 2) < 0.3 * S) out.push([...px.subarray(p * 4, p * 4 + 3)]);
      }
      return out;
    }));
  }, [PALETTE, DISP, IN_OIL]);
  const count = list => {
    const bins = new Array(36).fill(0);
    for (const rgb of list) { const c = hsv(...tone(rgb).map(srgb)); if (c.s >= 0.1 && c.v >= 0.2) bins[Math.floor(c.h / 10) % 36]++; }
    return bins.filter(b => b > 0.001 * list.length).length;
  };
  const hues = pixels.map(row => row.map(count)), clear = hues.at(-1), sum = k => hues.reduce((a, h) => a + h[k], 0);
  t.diagnostic(`hues at × ${DISP}: ${hues.map((h, i) => `${PALETTE[i]} ${h}`).join('; ')}`);
  assert.ok(sum(3) > sum(0));
  // Glass of a deep colour swallows the others; the nearly clear one shows them.
  for (let i = 1; i < DISP.length; i++) assert.ok(clear[i] > clear[i - 1]);
  assert.ok(clear[3] >= 2 * clear[0]);
});

test('Density, Stone size and Size variation change the stones on the screen, and leave the ones there in the picture', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t), look = () => readCanvas(page, 'view');
  await toggle(page);   // paused, so only the knob changes the picture
  await page.clock.runFor(100);
  let before = await look();
  for (const [id, v] of [['density', 0.8], ['size', 0.25], ['variation', 0]]) {
    await setSlider(page, id, v);
    await page.clock.runFor(50);
    const now = await look();
    assert.ok(mad(before, now) > 1, `${id}: ${mad(before, now)}`);
    before = now;
  }
});

test('picture() gives the screen\'s pattern at a time and a size, finer, the same each time', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
  t.after(() => page.close());
  await holdClock(page);
  await page.goto(base);
  await page.waitForFunction(() => window.kaleidoscope, null, { polling: 50 });
  // A picture scaled to the view's 800 px, and a hash of its pixels at full size.
  const picture = async args => {
    const r = await page.evaluate(async args => {
      const c = window.kaleidoscope.picture(args), k = Object.assign(document.createElement('canvas'), { id: 'shot', width: 800, height: 800 });
      const full = new OffscreenCanvas(c.width, c.height), f = full.getContext('2d'); f.drawImage(c, 0, 0);
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', f.getImageData(0, 0, c.width, c.height).data))].join();
      document.getElementById('shot')?.remove(); document.body.append(k);
      const x = k.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, 800, 800);
      return { size: [c.width, c.height], hash };
    }, args);
    return { ...r, img: await readCanvas(page, 'shot') };
  };
  const SECONDS = 2, still = { size: 2048, passes: 64, time: SECONDS };
  await step(page, SECONDS * 1000 / FRAME_MS);
  const screen = await readCanvas(page, 'view');
  const large = await picture(still), later = await picture({ ...still, time: SECONDS + 1 }), again = await picture(still);
  assert.deepEqual(large.size, [2048, 2048]);
  assert.equal(again.hash, large.hash, 'the same time again, after another one');
  assert.notEqual(later.hash, large.hash);
  assert.equal(mad(await readCanvas(page, 'view'), screen), 0, 'the screen is left alone');

  const same = mad(large.img, screen), other = mad(later.img, screen);
  const twin = mad((await picture({ size: 800, passes: 1, time: SECONDS })).img, screen);
  // Finer: nearer than the screen to a picture of twice the size.
  const ideal = (await picture({ ...still, size: 4096 })).img, fine = mad(large.img, ideal), coarse = mad(screen, ideal);
  t.diagnostic(`difference from the screen: 800 px ${twin.toFixed(3)}, 2048 px ${same.toFixed(3)}, a second later ${other.toFixed(3)}; from a 4096 px picture: 2048 px ${fine.toFixed(3)}, screen ${coarse.toFixed(3)}`);
  assert.ok(twin < STILL, `twin ${twin}`);
  assert.ok(same < other / 4, `${same} against ${other}`);
  assert.ok(fine < coarse / 2, `${fine} against ${coarse}`);
});

test('the vessels, their knobs and the contents each show on the screen and in picture() alike', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  t.after(() => page.close());
  await holdClock(page);
  await page.goto(base);
  await page.waitForFunction(() => window.kaleidoscope, null, { polling: 50 });
  const shots = [];
  for (const [start, id, v] of [['gemsOil'], ['gemsOil', 'viscosity', 0], ['gemsOil', 'tilt', 20], ['retroOil'], ['retroOil', 'viscosity', 0], ['retro'], ['retro', 'mirrors', 2], ['gems', 'glass', 1],
    ['gems'], ['gems', 'vessel', 'wand'], ['gems', 'fill', 0.6], ['gems', 'swing', 20], ['gems', 'period', 4], ['gems', 'fall', 1], ['gems', 'idle', 60], ['gems', 'turn', 12]]) {
    await press(page, `start-${start}`);
    const SECONDS = 3;
    // picture() starts afresh with the knobs as they are, and so does a page that opens with them.
    if (id === 'vessel') await press(page, `vessel-${v}`); else if (id) await setSlider(page, id, v);
    // Not reload(): its clock would take the place of the one held here.
    if (id) { await page.reload(); await page.waitForFunction(() => window.kaleidoscope, null, { polling: 50 }); }
    await step(page, SECONDS * 1000 / FRAME_MS);
    const screen = await readCanvas(page, 'view');
    await page.evaluate(time => {
      const c = window.kaleidoscope.picture({ size: 400, passes: 1, time }), k = Object.assign(document.createElement('canvas'), { id: 'shot', width: 400, height: 400 });
      document.getElementById('shot')?.remove(); document.body.append(k); k.getContext('2d').drawImage(c, 0, 0);
    }, SECONDS);
    const same = mad(await readCanvas(page, 'shot'), screen), other = shots.map(s => mad(s, screen));
    t.diagnostic(`${start} ${id ?? ''}: screen to picture ${same.toFixed(3)}, to the others ${other.map(v => v.toFixed(2)).join(', ')}`);
    assert.ok(same < STILL, `${start} ${id}: ${same}`);
    for (const d of other) assert.ok(d > 1, `${start} ${id}: ${other}`);
    shots.push(screen);
  }
});

test('picture() fails instead of handing out a broken picture when a context is lost, and recovers', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
  t.after(() => page.close());
  await holdClock(page);
  await page.addInitScript(() => {
    const get = OffscreenCanvas.prototype.getContext;
    window.contexts = new Set();
    OffscreenCanvas.prototype.getContext = function (...a) { const c = get.apply(this, a); if (a[0] === 'webgl2') window.contexts.add(c); return c; };
  });
  await page.goto(base);
  await page.waitForFunction(() => window.kaleidoscope, null, { polling: 50 });
  assert.deepEqual(await page.evaluate(() => {
    const args = { size: 400, passes: 2, time: 0 };
    const draw = () => { try { window.kaleidoscope.picture(args); return 'drawn'; } catch (e) { return e.message; } };
    const results = [draw()], made = [...window.contexts].filter(c => c.canvas.width === 400);
    if (made.length !== 1) throw Error(`${made.length} contexts`);
    made[0].getExtension('WEBGL_lose_context').loseContext();
    return [...results, draw(), draw()];
  }), ['drawn', 'the graphics context was lost while drawing', 'drawn']);
});

test('another detail, and the still picture, leave the picture as bright as it was', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const rows = await measure(M => {
    const W = 1920, H = 1080, out = [], canvas = new OffscreenCanvas(1, 1), view = M.createView(canvas), gl = M.contextOf(canvas), px = new Uint8Array(4 * W * H);
    view.resize(W, H);
    const mean = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); let s = 0; for (let i = 0; i < px.length; i++) if (i % 4 < 3) s += px[i]; return s; };
    for (const { id: start } of M.STARTS) for (const mirrors of [2, 3]) {
      const tube = M.tube(start, { mirrors }), means = [];
      tube.run(3);
      const args = [tube.vessel.poses(), tube.looks, tube.values];
      const frame = detail => { view.draw(...args, { detail, gradual: true }); means.push(mean()); };
      view.draw(...args, { detail: M.LEVELS.at(-1) }); means.push(mean());
      // From the coarsest detail to the finest, long enough at each for all the stones to follow.
      for (const d of M.LEVELS.toReversed()) for (let i = 0; i < 35; i++) frame(d);
      for (let i = 0; i < 25; i++) frame(1);
      const work = view.still(...args); let parts = 1; while (work(0) < 1) parts++;
      means.push(mean());
      frame(1);
      out.push({ start, mirrors, parts, most: Math.max(...means.slice(1).map((v, i) => Math.abs(v / means[i] - 1))) });
    }
    return out;
  });
  for (const r of rows) { t.diagnostic(`${r.start}, ${r.mirrors} mirrors: at most ${(100 * r.most).toFixed(2)}% from one frame to the next; the still picture came in ${r.parts} parts`); assert.ok(r.parts > 5); }
  // Three mirrors show the small stones of Retro in oil hardly larger than the pixels.
  for (const r of rows) assert.ok(r.most < (r.start === 'retroOil' && r.mirrors === 3 ? 0.02 : 0.01), JSON.stringify(r));
});

test('a new detail reaches the stones one after another', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const changed = await measure((M, IN_OIL) => {
    const S = 1000, canvas = new OffscreenCanvas(1, 1), view = M.createView(canvas), gl = M.contextOf(canvas), tube = M.tube('gems', IN_OIL), args = [tube.vessel.poses(), tube.looks, tube.values];
    view.resize(S, S);
    const read = options => { view.draw(...args, options); const px = new Uint8Array(4 * S * S); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const fine = read({ detail: 2 });
    read({ detail: 1 });
    // The pixels that still differ from the finer picture, frame after frame.
    return Array.from({ length: 40 }, () => read({ detail: 2, gradual: true }).reduce((n, v, i) => n + (v !== fine[i]), 0));
  }, IN_OIL);
  t.diagnostic(changed.join(' '));
  assert.ok(changed[0] > 0 && changed[5] < changed[0] && changed[5] > 0);
  assert.equal(changed.at(-1), 0);
});

test('the still picture has smoother edges than the moving one', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const rows = await measure(M => M.STARTS.flatMap(({ id }) => [2, 3].map(mirrors => {
    const W = 1200, H = 1000, canvas = new OffscreenCanvas(1, 1), view = M.createView(canvas), gl = M.contextOf(canvas), tube = M.tube(id, { mirrors });
    view.resize(W, H);
    const read = () => { const px = new Uint8Array(4 * W * H); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    // With three mirrors the two are so close that in a single picture either may be the smoother one.
    const pictures = mirrors === 3 ? 5 : 1;
    let moving = 0, still = 0;
    for (let k = 0; k < pictures; k++) {
      tube.run(k ? 6 : 3);
      const args = [tube.vessel.poses(), tube.looks, tube.values];
      // With 36 samples in each pixel nearly nothing is left of the steps.
      view.draw(...args, { detail: 6 }); const smooth = read();
      const steps = () => read().reduce((s, v, i) => s + Math.abs(v - smooth[i]), 0) / (3 * W * H * pictures);
      view.draw(...args, { detail: 1 }); moving += steps();
      const work = view.still(...args); while (work(8) < 1);
      still += steps();
    }
    view.dispose();
    return { id, mirrors, moving, still };
  })));
  for (const r of rows) { t.diagnostic(`${r.id}, ${r.mirrors} mirrors: ${r.moving.toFixed(3)} in motion, ${r.still.toFixed(3)} still`); assert.ok(r.still < (r.mirrors === 3 ? 1.02 : 1) * r.moving); }
  // Three mirrors show the stones so small that they are drawn about as finely in motion.
  // So are the small gems in oil, though less so.
  for (const r of rows) if (r.mirrors === 2) assert.ok(r.still < (r.id === 'gemsOil' ? 0.8 : 0.6) * r.moving);
});

test('paused, the picture becomes finer within 2 s and then stays', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t, { viewport: { width: 600, height: 600 } }), look = () => readCanvas(page, 'view');
  await toggle(page);
  for (const { id } of STARTS) {
    await press(page, `start-${id}`);   // fresh stones, as picture() has them at 0
    await page.clock.runFor(16);        // a single frame, drawn as in motion
    const first = await look();
    await page.clock.runFor(2000);
    const still = await look();
    await page.evaluate(() => {
      const c = window.kaleidoscope.picture({ size: 600, passes: 4, time: 0 }), k = Object.assign(document.createElement('canvas'), { id: 'shot', width: 600, height: 600 });
      document.getElementById('shot')?.remove(); document.body.append(k); k.getContext('2d').drawImage(c, 0, 0);
    });
    t.diagnostic(`${id}: changed by ${mad(first, still).toFixed(3)}`);
    // In so small a window the small gems in oil are drawn as finely in motion.
    if (id !== 'gemsOil') assert.ok(mad(first, still) > 0);
    assert.equal(mad(still, await readCanvas(page, 'shot')), 0, 'as fine as picture() with 4 passes');
    await page.clock.runFor(3000);
    assert.equal(mad(still, await look()), 0);
  }
});

test('the stones are drawn coarser when the GPU takes too long, and finer when it has time', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const seen = [];
  for (const ms of [null, 40, 1]) {
    const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
    t.after(() => page.close());
    await holdClock(page);
    await withoutBackdrop(page);   // so dim that the detail shows less in them
    // A GPU that says it took `ms` for each frame.
    if (ms) await page.addInitScript(ms => {
      const P = WebGL2RenderingContext.prototype, get = P.getExtension, parameter = P.getParameter, query = P.getQueryParameter;
      P.getExtension = function (name) { return name === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: -1, GPU_DISJOINT_EXT: -2 } : get.call(this, name); };
      P.beginQuery = P.endQuery = () => {};
      P.getQueryParameter = function (q, what) { return what === this.QUERY_RESULT_AVAILABLE ? true : ms * 1e6; };
      P.getParameter = function (what) { return what === -2 ? false : parameter.call(this, what); };
    }, ms);
    await page.goto(base);
    await page.waitForFunction(() => window.kaleidoscope, null, { polling: 50 });
    await step(page, 100);
    await page.evaluate(() => { const c = window.kaleidoscope.picture({ size: 2000, passes: 4, time: 10 }), k = Object.assign(document.createElement('canvas'), { id: 'shot', width: 1000, height: 1000 }); document.body.append(k); const x = k.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, 1000, 1000); });
    seen.push(mad(await readCanvas(page, 'view'), await readCanvas(page, 'shot')));
  }
  const [plain, slow, quick] = seen;
  t.diagnostic(`difference from a fine picture: ${plain.toFixed(3)}; with a slow GPU ${slow.toFixed(3)}, with a quick one ${quick.toFixed(3)}`);
  assert.ok(slow > 1.1 * plain && quick < 0.95 * plain);
});

const unfold = page => page.evaluate(() => { for (const e of document.querySelectorAll('#panel details')) e.open = true; });
// A page of its own, with all groups of knobs unfolded unless `folded`, whose timers and frames run only when the test says so (page.clock.runFor).
async function openPage(t, { viewport = { width: 500, height: 400 }, locale = 'en-US', folded = false, ...options } = {}) {
  const context = await browser.newContext({ viewport, locale, ...options });
  const errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: 0 });
  await page.goto(base);
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  await page.clock.pauseAt(60000);
  if (!folded) await unfold(page);
  return page;
}
// The page's timers stand still too, and it waits between the parts of its first picture.
const reload = async page => { await page.reload(); while (!await page.evaluate(() => document.body.dataset.ready === '1')) await page.clock.runFor(10); };
const shown = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#panel input')].map(e => [e.id, e.type === 'checkbox' ? Number(e.checked) : Number(e.value)])));
const pressed = page => page.evaluate(() => [...document.querySelectorAll('#panel [aria-pressed=true]')].map(e => e.id));
const press = (page, id) => page.evaluate(id => document.getElementById(id).click(), id);
// At the left edge, where the panel does not reach.
const bring = async page => { if (await page.evaluate(() => document.getElementById('panel').classList.contains('away'))) await page.mouse.click(20, 200); };
/** Stops the motion or lets it go on: the first click only brings the panel. */
const toggle = async page => { await bring(page); await page.mouse.click(20, 200); };

test('the picture fills the window: a circle over the shorter side with two mirrors, everything with three', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  for (const [width, height, deviceScaleFactor] of [[1920, 1080, 1], [900, 1400, 1], [600, 400, 1.5]]) {
    const page = await openPage(t, { viewport: { width, height }, deviceScaleFactor });
    const [w, h] = [width * deviceScaleFactor, height * deviceScaleFactor];
    const box = await page.evaluate(() => { const r = document.getElementById('view').getBoundingClientRect(); return [r.x, r.y, r.width, r.height, innerWidth, innerHeight]; });
    assert.deepEqual(box, [0, 0, width, height, width, height]);
    const radius = Math.min(w, h) / 2;
    const count = img => {
      let ring = 0, black = 0, outside = 0, inOut = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, r = Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) - radius, dark = Math.max(img.d[i], img.d[i + 1], img.d[i + 2]) < 3;
        if (r > 2) { outside++; if (!dark) inOut++; } else if (r < -2 && r > -6) { ring++; if (dark) black++; }
      }
      return { outside, lit: inOut / outside, ringBlack: black / ring };
    };
    const two = await readCanvas(page, 'view');
    assert.deepEqual([two.w, two.h], [w, h]);
    await setSlider(page, 'mirrors', 3);
    await page.clock.runFor(50);
    const a = count(two), b = count(await readCanvas(page, 'view'));
    t.diagnostic(`${w} × ${h}: two mirrors ${JSON.stringify(a)}, three ${JSON.stringify(b)}`);
    assert.equal(a.lit, 0, 'black beyond the circle');
    assert.ok(a.ringBlack < 0.1, 'the circle reaches the shorter side');
    assert.ok(b.lit > 0.9, 'three mirrors fill the window');
  }
});

test('the picture follows the window when it is resized, also while paused', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t);
  await toggle(page);
  await page.clock.runFor(100);
  for (const [width, height] of [[700, 300], [300, 600]]) {
    await page.setViewportSize({ width, height });
    await page.clock.runFor(100);
    const img = await readCanvas(page, 'view'), i = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
    assert.deepEqual([img.w, img.h], [width, height]);
    assert.ok(Math.max(...img.d.subarray(i, i + 3)) > 0, 'drawn');
  }
});

test('the knobs are away at first, come at the right with a click and with nothing else, and stay until a click on their edge', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t, { viewport: { width: 900, height: 700 } }), visible = () => page.isVisible('#start-gems');
  const picture = () => readCanvas(page, 'view'), moves = async () => { const before = await picture(); await page.clock.runFor(500); return mad(before, await picture()) > STILL; };
  assert.equal(await visible(), false, 'as the page opens');
  await page.mouse.move(800, 500);
  await page.mouse.move(300, 400);
  assert.equal(await visible(), false, 'a movement does not bring them');
  await page.keyboard.press('Tab');
  assert.equal(await visible(), false, 'nor does a key');
  await page.mouse.click(300, 400);
  assert.equal(await visible(), true, 'a click does');
  const panel = await page.locator('#panel').boundingBox(), edge = await page.locator('#edge').boundingBox();
  assert.ok(panel.x + panel.width === 900 && Math.abs(edge.x + edge.width - panel.x) < 1 && edge.height === panel.height, 'at the right, with the edge towards the middle');
  assert.equal(await moves(), true, 'the click that brings them does not pause');
  await page.clock.runFor(20000);
  assert.equal(await visible(), true, 'they do not go by themselves');
  await page.mouse.click(edge.x + 5, 350);
  assert.equal(await visible(), false, 'a click on the edge sends them away');
  assert.equal(await moves(), true, 'and does not pause');
  // A button that comes up under the mouse is not pressed.
  const retro = await page.evaluate(() => { const r = document.getElementById('start-retro').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await page.mouse.click(retro[0], retro[1]);
  assert.equal(await visible(), true);
  assert.ok((await pressed(page)).includes('start-gems'));
});

test('on a touch screen a tap brings the knobs, only the next one pauses, and a swipe to the right sends them away', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t, { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
  const visible = () => page.isVisible('#start-gems'), picture = () => readCanvas(page, 'view');
  const moves = async () => { const before = await picture(); await page.clock.runFor(500); return mad(before, await picture()) > STILL; };
  const touch = await page.context().newCDPSession(page);
  const swipe = async (x, y, dx, dy) => {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 10, y: y + dy * i / 10 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  assert.equal(await page.evaluate(() => innerWidth), 820, 'as wide as the screen');
  assert.equal(await visible(), false);
  await page.touchscreen.tap(200, 900);
  assert.equal(await visible(), true);
  assert.equal(await moves(), true, 'the tap that brings the knobs does not pause');
  await page.touchscreen.tap(200, 900);
  await page.clock.runFor(1500);   // the paused picture gets finer first
  assert.equal(await moves(), false, 'the next one does');
  const row = async id => { await page.evaluate(id => document.getElementById(id).scrollIntoView({ block: 'center' }), id); return page.locator(`#${id}`).boundingBox(); };
  const knob = await row('density'), y = knob.y + knob.height / 2;
  await swipe(knob.x + 20, y, 100, 0);
  assert.equal(await visible(), true, 'a finger on a slider moves the knob');
  assert.notEqual((await shown(page)).density, atStart('gems').density);
  await swipe(knob.x - 100, y, 0, -150);
  await swipe(knob.x - 20, y, -100, 0);
  assert.equal(await visible(), true, 'up or to the left it does nothing');
  const edge = await page.evaluate(() => { const r = document.getElementById('edge').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await swipe(knob.x - 120, y, 100, 10);
  assert.equal(await visible(), false, 'a swipe to the right on a name');
  for (const gone of [() => swipe(edge.x, edge.y, 100, 0), () => page.touchscreen.tap(edge.x, edge.y)]) {
    await page.waitForTimeout(300);   // right after a swipe the browser makes no click of a tap
    await page.touchscreen.tap(200, 900);
    assert.equal(await visible(), true);
    await gone();
    assert.equal(await visible(), false, 'from the edge, and a tap on it');
  }
  await page.clock.runFor(1500);   // finer again after the knob
  assert.equal(await moves(), false, 'still paused');
  // A button that comes up under the finger is not pressed.
  const { x, y: top, width, height } = await page.evaluate(() => { const p = document.getElementById('panel'); p.scrollTop = 0; const r = document.getElementById('start-retro').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  await page.touchscreen.tap(x + width / 2, top + height / 2);
  assert.equal(await visible(), true);
  assert.ok((await pressed(page)).includes('start-gems'));
  await page.touchscreen.tap(x + width / 2, top + height / 2);
  assert.ok((await pressed(page)).includes('start-retro'), 'once it is there, it is');
});

test('while the first picture is made the page tells how far it is, and goes on counting while the shaders are compiled', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ viewport: { width: 500, height: 400 }, locale: 'ja-JP' });
  t.after(() => page.close());
  await page.addInitScript(() => {
    // Shaders that take 1.5 s, however fast this machine is or whatever it has cached.
    const P = WebGL2RenderingContext.prototype, get = P.getProgramParameter, COMPLETION_STATUS_KHR = 0x91B1, linked = performance.now();
    P.getProgramParameter = function (p, what) { return what === COMPLETION_STATUS_KHR && performance.now() - linked < 1500 ? false : get.call(this, p, what); };
    window.told = [];
    addEventListener('DOMContentLoaded', () => {
      const wait = document.getElementById('wait');
      const note = () => window.told.push({ share: wait.querySelector('progress').value, text: wait.textContent.trim() });
      // in every frame that the page is free to draw
      const look = () => { if (wait.hidden) return; note(); requestAnimationFrame(look); };
      look();   // the module has already told the first one
    });
  });
  await page.goto(base);
  assert.equal(await page.isVisible('#wait'), true);
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  assert.equal(await page.isVisible('#wait'), false);
  const told = await page.evaluate(() => window.told), shares = told.map(x => x.share);
  assert.match(told[0].text, /^準備しています… 0%（0秒）$/);
  assert.deepEqual(shares, shares.toSorted((a, b) => a - b), 'never goes back');
  assert.ok(new Set(shares).size > 6 && shares.at(-1) < 1, String(shares));
  assert.ok(told.filter(x => x.share < 0.5).length > 20, 'the page is not held up by the shaders');
});

test('a link opens a starting point once, and leaves the knobs alone when it is the one already chosen', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t), open = async start => { await page.goto(`${base}?start=${start}`); while (!await page.evaluate(() => document.body.dataset.ready === '1')) await page.clock.runFor(10); };
  await setSlider(page, 'n', 9);
  await open('gems');
  assert.equal((await shown(page)).n, 9);
  await open('retroOil');
  assert.deepEqual(await pressed(page), ['start-retroOil', 'vessel-wand']);
  await press(page, 'start-retro');
  await reload(page);
  assert.ok((await pressed(page)).includes('start-retro'), 'a reload keeps the later choice');
  await open('nonsense');
  assert.ok((await pressed(page)).includes('start-retro'));
});

test('?random begins with any of the moods, and a starting point chosen on the page with the first', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const pictures = [];
  for (const random of [null, 0, 0.3, 0.6, 0.9]) {
    const page = await browser.newPage({ viewport: { width: 300, height: 300 } });
    t.after(() => page.close());
    await holdClock(page);
    if (random !== null) await page.addInitScript(v => { Math.random = () => v; }, random);
    await page.goto(`${base}?start=gems${random === null ? '' : '&random'}`);
    await page.waitForFunction(() => document.body.dataset.ready === '1', null, { polling: 50 });
    await step(page, 1);
    pictures.push(await readCanvas(page, 'view'));
    if (random !== 0.9) continue;
    await press(page, 'start-gems'); await step(page, 1);
    pictures.push(await readCanvas(page, 'view'));
  }
  const [plain, ...moods] = pictures, again = moods.pop();
  assert.equal(mad(plain, moods[0]), 0);
  assert.ok(mad(plain, again) < mad(plain, moods[3]) / 4);
  moods.forEach((a, i) => moods.slice(i + 1).forEach(b => assert.ok(mad(a, b) > 5, String(mad(a, b)))));
});

test('?random opens with the values of the starting point, and leaves the kept knobs alone until one is moved', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t), ready = async () => { while (!await page.evaluate(() => document.body.dataset.ready === '1')) await page.clock.runFor(10); }, open = async search => { await page.goto(base + search); await ready(); };
  await setSlider(page, 'n', 9);
  for (const start of ['gems', 'retroOil']) {
    await open(`?start=${start}&random`);
    assert.deepEqual(await shown(page), atStart(start));
    await reload(page);
    assert.deepEqual(await shown(page), atStart(start), 'a reload too');
  }
  await open('?start=gems');
  assert.equal((await shown(page)).n, 9, 'still kept');
  await open('?start=retroOil&random');
  await setSlider(page, 'n', 8);
  assert.equal(new URL(page.url()).search, '');
  await reload(page);
  assert.deepEqual(await shown(page), { ...atStart('retroOil'), n: 8 });
});

test('a changed knob is kept over a reload, and choosing the starting point again puts its values back', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t);
  for (const { id } of STARTS) {
    await press(page, `start-${id}`);
    assert.deepEqual(await shown(page), atStart(id));
    assert.ok((await pressed(page)).includes(`start-${id}`));
  }
  await press(page, 'start-gems');
  const changed = { ...atStart('gems'), iorX: 1.33, jewelry: 0.4, mirrors: 3, n: 9 };
  for (const id of ['iorX', 'jewelry', 'n', 'mirrors']) await setSlider(page, id, changed[id]);
  assert.deepEqual(await shown(page), changed);
  await page.clock.runFor(50);
  await reload(page);
  assert.deepEqual(await shown(page), changed);
  assert.ok((await pressed(page)).includes('start-gems'));
  assert.equal(await page.isDisabled('#n'), true, 'n has no effect with three mirrors');
  await press(page, 'start-gems');
  assert.deepEqual(await shown(page), atStart('gems'));
  await reload(page);
  assert.deepEqual(await shown(page), atStart('gems'));
});

test('the small bits go away at 0 and cover more the higher their knob is, at every starting point, and leave the other stones as and where they are', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const rows = await measure(M => {
    const S = 400, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S), pieces = M.createPieces(gl), fb = gl.createFramebuffer(), px = new Float32Array(S * S * 4), out = [];
    const dark = { width: 1, height: 1, data: new Float32Array([0, 0, 0, 1]) }, sprites = M.lit(gl, { all: dark, smooth: dark, through: dark });
    for (const { id: start } of M.STARTS) {
      const values = { ...M.valuesOf({ start, changes: {} }), small: 0 }, vessel = M.createVessel(values), row = { start, covered: [], moved: 0, changed: 0 };
      for (const small of [0, 0.2, 0.4, 0.6]) {
        const before = vessel.looks, were = vessel.poses();
        vessel.set({ ...values, small });
        const { looks } = vessel, poses = vessel.poses();
        looks.forEach((l, i) => {
          if (l.kind === M.TINY) return;
          if (JSON.stringify(l) !== JSON.stringify(before[i])) row.changed++;
          else row.moved = Math.max(row.moved, Math.hypot(poses[i].x - were[i].x, poses[i].y - were[i].y));
        });
        // The pixels of the bits alone.
        cell.compose(M.sceneOf(poses, looks, values).filter(s => s.kind === M.TINY), sprites, { pieces });
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
        let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 0.3) n++;
        row.covered.push(n);
      }
      out.push(row);
    }
    return out;
  });
  for (const { start, covered, moved, changed } of rows) {
    t.diagnostic(`${start}, 0, 0.2, 0.4, 0.6: ${covered.join(', ')} px; the other stones moved by up to ${moved.toExponential(1)}, ${changed} became another`);
    assert.equal(covered[0], 0);
    for (let i = 1; i < 4; i++) assert.ok(covered[i] > covered[i - 1], `${start}: ${covered}`);
    assert.equal(changed, 0);
    // Where bars lie among the stones, a refill pushes their neighbours.
    if (!['retro', 'retroOil'].includes(start)) assert.ok(moved < 0.002, `${start}: ${moved}`);
  }
});

test('on the screen the small bits show as their knob is raised, and are gone when it is put back', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t, { viewport: { width: 500, height: 500 } });
  await toggle(page);   // paused, so only the knobs change the picture
  const look = async () => { await page.clock.runFor(50); return readCanvas(page, 'view'); };
  const differing = (a, b) => { let n = 0; for (let i = 0; i < a.d.length; i += 4) if ([0, 1, 2].some(c => Math.abs(a.d[i + c] - b.d[i + c]) > 12)) n++; return n; };
  for (const start of ['gems', 'gemsOil']) {
    await press(page, `start-${start}`);
    await setSlider(page, 'small', 0);
    const without = await look(), changed = [];
    for (const v of [0.2, 0.6]) { await setSlider(page, 'small', v); changed.push(differing(without, await look())); }
    await setSlider(page, 'small', 0);
    const back = differing(without, await look());
    t.diagnostic(`${start}: ${changed.join(', ')} px differ at 0.2 and 0.6, ${back} back at 0`);
    assert.ok(changed[0] > 100, start);
    assert.ok(changed[1] > changed[0], start);
    assert.equal(back, 0, start);
  }
});

test('Retro shows at least four kinds of piece at a time, with oil and without, hardly blow out to white, and leave little black', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const rows = await measure(M => {
    const S = 800, canvas = new OffscreenCanvas(S, S), view = M.createView(canvas), gl = M.contextOf(canvas), px = new Uint8Array(4 * S * S), out = [];
    view.resize(S, S);
    for (const start of ['retroOil', 'retro']) {
      const { values, looks, vessel, run } = M.tube(start, {});
      let at = 0;
      for (const time of [0, 3, 5, 8, 20]) {
        run(time - at); at = time;
        const poses = vessel.poses();
        // The picture without a kind of stone.
        const look = without => {
          const kept = looks.map(l => l.kind !== without);
          view.draw(poses.filter((_, i) => kept[i]), looks.filter((_, i) => kept[i]), values, { detail: 1 });
          gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return px.slice();
        };
        const all = look(), row = { start, time, white: 0, black: 0, kinds: {} }, inside = [];
        for (let i = 0; i < S * S; i++) if (Math.hypot(i % S + 0.5 - S / 2, Math.floor(i / S) + 0.5 - S / 2) < S / 2) inside.push(4 * i);
        for (const i of inside) { const [r, g, b] = all.subarray(i, i + 3); row.white += Math.min(r, g, b) >= 250; row.black += Math.max(r, g, b) <= 10; }
        for (const kind of [...M.KINDS, 'glass', M.TINY]) { const other = look(kind); row.kinds[kind] = inside.filter(i => [0, 1, 2].some(c => Math.abs(all[i + c] - other[i + c]) > 24)).length / inside.length; }
        row.white /= inside.length; row.black /= inside.length;
        out.push(row);
      }
    }
    return out;
  });
  const percent = v => (100 * v).toFixed(1);
  for (const { start, time, white, black, kinds } of rows) {
    const clear = Object.entries(kinds).filter(([, v]) => v > 0.01);
    t.diagnostic(`${start}, ${time} s: white ${percent(white)}%, black ${percent(black)}%; ${clear.map(([k, v]) => `${k} ${percent(v)}%`).join(', ')}`);
    assert.ok(white < 0.08 && black < 0.15);
    assert.ok(clear.length >= 4, `${start} ${time}: ${clear}`);
  }
});

test('the pieces of Retro hardly turn any of the picture white', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { twin } = await openTwin(t);
  for (const start of ['retro', 'retroOil']) {
    await twin('choose', start);
    const white = [];
    for (let i = 0; i < 6; i++) {
      await twin('run', 2 * SECOND);
      assert.ok(await twin('off') < STILL);
      white.push(100 * await twin('white') / (Math.PI * 250 ** 2));
    }
    const mean = white.reduce((a, b) => a + b, 0) / white.length;
    t.diagnostic(`${start}, every 2 s: ${white.map(v => v.toFixed(3)).join(', ')}%, mean ${mean.toFixed(3)}%`);
    assert.ok(mean < 0.12, `${start}: ${mean}`);
  }
});

test('rods and cord move without flickering', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const rows = await measure(M => {
    const S = 1080, FRAMES = 8, canvas = new OffscreenCanvas(S, S), view = M.createView(canvas), gl = M.contextOf(canvas), px = new Uint8Array(4 * S * S), sums = {};
    view.resize(S, S);
    for (const start of ['retroOil', 'retro']) for (const time of [2, 7]) {
      const { values, looks, vessel, run } = M.tube(start, {});
      run(time);
      const look = (options, without) => {
        const kept = looks.map(l => l.kind !== without);
        view.draw(vessel.poses().filter((_, i) => kept[i]), looks.filter((_, i) => kept[i]), values, options);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return px.slice();
      };
      const first = look({ detail: 1 }), where = {};
      for (const kind of ['rods', 'cord']) { const other = look({ detail: 1 }, kind); where[kind] = []; for (let i = 0; i < first.length; i++) if (Math.abs(first[i] - other[i]) > 24) where[kind].push(i); }
      const moving = [], fine = [];
      for (let f = 0; f < FRAMES; f++) { moving.push(look({ detail: 1 })); fine.push(look({ detail: 2, passes: 4 })); run(1 / 60); }
      // How far a frame is from the mean of its neighbours: much of it is the motion's, which a fine picture has too.
      const shake = (a, i) => { let s = 0; for (let f = 1; f < FRAMES - 1; f++) s += Math.abs(a[f][i] - (a[f - 1][i] + a[f + 1][i]) / 2); return s; };
      for (const [kind, list] of Object.entries(where)) { const sum = sums[kind] ??= { moving: 0, fine: 0 }; for (const i of list) { sum.moving += shake(moving, i); sum.fine += shake(fine, i); } }
    }
    return sums;
  });
  for (const [kind, { moving, fine }] of Object.entries(rows)) {
    t.diagnostic(`${kind}: ${(moving / fine).toFixed(2)} × the shake of a fine picture`);
    assert.ok(fine > 0 && moving < 1.35 * fine, `${kind}: ${moving} ${fine}`);
  }
});

// Two pages that show the starting point `start`: this code's, and that of KALEIDOSCOPE_BEFORE.
async function nowAndBefore(t, start) {
  const folder = resolve(String(process.env.KALEIDOSCOPE_BEFORE)), old = await serve(resolve(folder, '..')), pages = [];
  t.after(async () => { for (const p of pages) await p.close(); old.close(); });
  for (const url of [base, `http://127.0.0.1:${old.address().port}/${basename(folder)}/kaleidoscope/`]) {
    const page = await browser.newPage({ viewport: { width: 300, height: 300 } });
    pages.push(page);
    await page.addInitScript(() => { window.realNow = performance.now.bind(performance); });
    await holdClock(page);
    await page.goto(url);
    await page.waitForFunction(() => window.kaleidoscope, null, { polling: 50 });
    await press(page, `start-${start}`);
  }
  return pages;
}

for (const { id: start } of STARTS) {
  test(`${start} looks as before`, async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    if (!process.env.KALEIDOSCOPE_BEFORE) return t.skip('KALEIDOSCOPE_BEFORE is not set');
    const pages = await nowAndBefore(t, start);
    for (const mirrors of [2, 3]) {
      for (const page of pages) await setSlider(page, 'mirrors', mirrors);
      for (const time of [0, 5, 20]) {
        const [now, before] = await Promise.all(pages.map(page => page.evaluate(async time => {
          const c = window.kaleidoscope.picture({ size: 800, passes: 4, time }), k = new OffscreenCanvas(800, 800), x = k.getContext('2d');
          x.drawImage(c, 0, 0);
          const { data } = x.getImageData(0, 0, 800, 800);
          return { hash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].join(), lit: data.filter((v, i) => i % 4 < 3 && v > 40).length };
        }, time)));
        assert.ok(now.lit > 1000);
        assert.deepEqual(now, before, `${start}, ${mirrors} mirrors, ${time} s`);
      }
    }
  });

  test(`${start} takes no longer to draw than before`, async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    if (!process.env.KALEIDOSCOPE_BEFORE) return t.skip('KALEIDOSCOPE_BEFORE is not set');
    const pages = await nowAndBefore(t, start), took = [[], []];
    // In turns, so that whatever else the machine does slows both.
    for (let round = 0; round < 6; round++) for (const i of round % 2 ? [1, 0] : [0, 1]) took[i].push(...await pages[i].evaluate(round => {
      const out = [];
      for (let f = 0; f < 40; f++) {
        const since = window.realNow();
        window.kaleidoscope.picture({ size: 1080, passes: 1, time: 3 + round + f / 60 });   // waits for the GPU at its end
        if (f >= 10) out.push(window.realNow() - since);
      }
      return out;
    }, round));
    const [now, before] = took.map(list => list.sort((a, b) => a - b)[list.length >> 1]);
    t.diagnostic(`a frame takes ${now.toFixed(1)} ms, before ${before.toFixed(1)} ms: ${(now / before).toFixed(3)} ×`);
    assert.ok(now < 1.2 * before, `${now} ${before}`);
  });
}

test('choosing starting points and moving Stone size again and again does not pile up textures', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const r = await measure(M => {
    const canvas = new OffscreenCanvas(1, 1), gl = M.contextOf(canvas), { createTexture, deleteTexture } = gl, live = new Set();
    let made = 0;
    gl.createTexture = () => { const t = createTexture.call(gl); live.add(t); made++; return t; };
    gl.deleteTexture = t => { live.delete(t); deleteTexture.call(gl, t); };
    const view = M.createView(canvas);
    view.resize(400, 300);
    const show = (start, changes = {}) => { const tube = M.tube(start, changes); view.draw(tube.vessel.poses(), tube.looks, tube.values, { detail: 1 }); };
    const { min, max } = M.KNOBS.find(k => k.id === 'size'), rounds = [];
    for (let round = 0; round < 4; round++) {
      for (const { id } of M.STARTS) { show(id); for (const part of [0.3, 0.6, 1]) show(id, { size: min + part * (max - min) }); }
      rounds.push(live.size);
    }
    // Long after, only what the last one needs is left.
    const tube = M.tube('gemsOil', {});
    for (let i = 0; i < 650; i++) view.draw(tube.vessel.poses(), tube.looks, tube.values, { detail: 1 });
    return { rounds, made, end: live.size, error: gl.getError() };
  });
  t.diagnostic(JSON.stringify(r));
  assert.ok(r.made > r.rounds[0]);
  for (const n of r.rounds.slice(1)) assert.equal(n, r.rounds[0]);
  assert.ok(r.end < r.rounds[0] / 2);
  assert.equal(r.error, 0);
});

test('choosing a starting point shows its own stones: the same picture whatever was shown before', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t), look = () => readCanvas(page, 'view');
  await toggle(page);   // paused, so only the choice changes the picture
  const choose = async id => { await press(page, `start-${id}`); await page.clock.runFor(100); return look(); };
  const first = await choose('retro');
  await choose('gems');
  await toggle(page);
  await page.clock.runFor(2000);
  await toggle(page);
  assert.ok(mad(first, await look()) > 1);
  assert.equal(mad(first, await choose('retro')), 0);
});

// A page of its own whose animation frames the test steps, with `twin` in it: a vessel of the test's own beside the one on the screen, which tells what the picture alone cannot.
// It gets the same choices and steps. While off() is near 0 it is the vessel on the screen.
async function openTwin(t, { address = base, link, viewport = { width: 500, height: 500 }, kept } = /** @type {any} */ ({})) {
  const context = await browser.newContext({ viewport, locale: 'en-US' }), errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await holdClock(page);
  if (kept) await page.addInitScript(kept => { if (!sessionStorage.getItem('opened')) { sessionStorage.setItem('opened', '1'); localStorage.setItem('kaleidoscope', kept); } }, kept);
  await page.goto(address);
  if (link) await page.click(link);
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { polling: 50 });   // the page's animation frames are held
  await page.evaluate(async perFrame => {
    const M = Object.assign({}, ...await Promise.all(['chamber/chamber', 'kaleidoscope/knobs', 'kaleidoscope/pieces', 'kaleidoscope/scene', 'kaleidoscope/vessel', 'kaleidoscope/view', 'kaleidoscope/pace'].map(m => import(`/packages/${m}.js`))));
    const screen = document.getElementById('view'), { width: w, height: h } = screen, view = M.createView(new OffscreenCanvas(w, h));
    view.resize(w, h);
    const read = canvas => { const gl = M.contextOf(canvas), px = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const kept = () => M.valuesOf(JSON.parse(localStorage.getItem('kaleidoscope')));
    let vessel = M.createVessel(kept());
    const draw = (...without) => {
      const { looks } = vessel, there = looks.map(l => !without.includes(l.kind === 'tiny' ? 'small' : l.kind));
      view.draw(vessel.poses().filter((_, i) => there[i]), looks.filter((_, i) => there[i]), kept(), { detail: M.createPace().detail, angle: vessel.angle() });
      return read(view.canvas);
    };
    const count = kind => vessel.looks.filter(l => l.kind === kind || kind === 'small' && l.kind === 'tiny').length;
    const place = () => vessel.poses().map((p, i) => ({ ...p, look: vessel.looks[i], sink: M.bodyOf(vessel.looks[i]).sink ?? 1 }));
    window.twin = {
      choose(start) { document.getElementById(`start-${start}`).click(); vessel = M.createVessel(kept()); },
      hold(id) { document.getElementById(`vessel-${id}`).click(); vessel.set(kept()); },
      set(id, v) { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = Number(v) === 1; else e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); vessel.set(kept()); },
      place, angle: () => vessel.angle(), count, values: kept,
      // Returns the stones and the angle at the end of every frame.
      run(frames) {
        const path = [];
        for (let f = 0; f < frames; f++) {
          window.stepClock(1);
          if (f % 20 === 0) read(screen);   // waits for the GPU
          for (let i = 0; i < perFrame; i++) vessel.step(M.DT);
          path.push({ stones: place(), angle: vessel.angle() });
        }
        return path;
      },
      off() { const a = read(screen), b = draw(); return a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length; },
      // The pixels that are nearly white with the pieces and not without them.
      white() {
        const all = draw(), bare = draw(...M.KINDS, 'small');
        let n = 0;
        const nearlyWhite = (px, i) => Math.min(px[i], px[i + 1], px[i + 2]) >= 235;
        for (let i = 0; i < all.length; i += 4) if (nearlyWhite(all, i) && !nearlyWhite(bare, i)) n++;
        return n;
      },
      pieces: () => [...M.KINDS, 'small'].reduce((n, k) => n + count(k), 0),
      // The pixels in which a kind of piece shows.
      visible(kinds) {
        const all = draw();
        return kinds.map(kind => { const other = draw(kind); let n = 0; for (let i = 0; i < all.length; i += 4) if ([0, 1, 2].some(c => Math.abs(all[i + c] - other[i + c]) > 12)) n++; return n; });
      },
    };
  }, Math.round(FRAME_MS / 1000 / DT));
  return { page, twin: (name, ...args) => page.evaluate(([name, args]) => window.twin[name](...args), [name, args]) };
}
const SECOND = 1000 / FRAME_MS;
const kept = page => page.evaluate(() => JSON.parse(localStorage.getItem('kaleidoscope')));
// The knobs that are not hidden.
const offered = page => page.evaluate(() => [...document.querySelectorAll('#panel label')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.querySelector('input').id));
const knobsOf = vessel => KNOBS.filter(k => !k.vessel || k.vessel === vessel).map(k => k.id);
// The share of the stones that move against the mirrors in each frame, and how far the heavy ones go on average.
// A stone that leaps has come in again at the other side of an endless stream.
const movement = path => path.slice(1).map(({ stones }, f) => {
  const were = path[f].stones, far = stones.map((s, i) => Math.hypot(s.x - were[i].x, s.y - were[i].y) * SECOND), heavy = stones.flatMap((s, i) => s.sink > 0.5 && Math.abs(s.y - were[i].y) < 0.1 ? [s.y - were[i].y] : []);
  return { moving: far.filter(v => v > 0.05).length / far.length, down: -heavy.reduce((a, b) => a + b, 0) / heavy.length * SECOND };
});

test('each starting point lights its own vessel, shows the knobs of that one only, and moves as it does', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { page, twin } = await openTwin(t);
  for (const { id, vessel } of STARTS) {
    await twin('choose', id);
    assert.deepEqual(await pressed(page), [`start-${id}`, `vessel-${vessel}`]);
    assert.deepEqual(await offered(page), knobsOf(vessel));
    await twin('run', (vessel === 'dry' ? 8 : 1) * SECOND);
    const path = await twin('run', 8 * SECOND), off = await twin('off'), steps = movement(path), shares = steps.map(s => s.moving), least = Math.min(...steps.map(s => s.down));
    const turned = path.slice(1).map(({ angle }, f) => (angle - path[f].angle) * 180 / Math.PI * SECOND);
    t.diagnostic(`${id}: ${off.toFixed(3)} from the screen; moving ${(100 * Math.min(...shares)).toFixed(0)} to ${(100 * Math.max(...shares)).toFixed(0)}%, sinking by at least ${least.toFixed(3)} a second; the picture turns by ${Math.min(...turned).toFixed(2)} to ${Math.max(...turned).toFixed(2)}`);
    assert.ok(off < STILL, `${id}: ${off}`);
    if (vessel === 'dry') {
      assert.ok(Math.min(...shares) < 0.15 && Math.max(...shares) > 0.4, `${id}: ${shares}`);
      for (const v of turned) assert.ok(Math.abs(v - atStart(id).turn) < 1e-6, `${id}: ${v}`);
    } else {
      assert.ok(least > 0.02, `${id}: ${least}`);
      for (const v of turned) assert.equal(v, 0);
    }
  }
});

test('Gems in the oil wand are the same gems, streaming; choosing the starting point again puts them back into the dry room', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { page, twin } = await openTwin(t), looks = async () => (await twin('place')).map(s => s.look).filter(l => !l.back);
  await twin('choose', 'gems');
  await twin('set', 'mood', 0);
  const gems = await looks();
  await twin('choose', 'gems');
  await twin('run', 1);
  const first = await readCanvas(page, 'view');
  await twin('hold', 'wand');
  assert.deepEqual([await pressed(page), await kept(page)], [['start-gems', 'vessel-wand'], { start: 'gems', changes: { vessel: 'wand' } }]);
  assert.deepEqual(await shown(page), atStart('gems'));
  assert.deepEqual(await offered(page), knobsOf('wand'));
  await twin('set', 'mood', 0);
  assert.deepEqual(await looks(), gems);
  await twin('set', 'mood', 1);
  const steps = movement(await twin('run', 8 * SECOND));
  assert.ok(await twin('off') < STILL);
  assert.ok(steps.every(s => s.down > 0.02));
  // Pressed again, the lit button changes nothing.
  await twin('hold', 'wand');
  await twin('run', 1);
  assert.ok(await twin('off') < STILL);
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { polling: 50 });   // the page's animation frames are held
  assert.deepEqual(await pressed(page), ['start-gems', 'vessel-wand']);
  await press(page, 'start-gems');
  await step(page, 1);
  assert.deepEqual([await pressed(page), await kept(page)], [['start-gems', 'vessel-dry'], { start: 'gems', changes: {} }]);
  assert.equal(mad(first, await readCanvas(page, 'view')), 0);
});

test('Dry room on the screen: the picture turns evenly and one way, and but for that it stands still between the collapses', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { page } = await openTwin(t), look = () => readCanvas(page, 'view');
  await press(page, 'start-gems');
  for (const id of ['swing', 'idle']) await setSlider(page, id, 0);
  await step(page, 15 * SECOND);
  let last = await look();
  for (let k = 0; k < 4; k++) {
    await step(page, 4 * SECOND);
    const now = await look(), [forth, back, none] = [24, -24, 0].map(a => againstTurned(now, last, a * Math.PI / 180, 10));
    t.diagnostic(`4 s later: ${forth.toFixed(2)} from the picture turned by 24°, ${back.toFixed(2)} by -24°, ${none.toFixed(2)} as it was`);
    assert.ok(forth < 0.3 * Math.min(back, none), `${forth}, ${back}, ${none}`);
    last = now;
  }
  // Glass does not turn over by itself, so here only the collapses are left.
  await press(page, 'start-gems');
  await setSlider(page, 'glass', 1);
  await setSlider(page, 'turn', 0);
  await step(page, 8 * SECOND);
  const changes = [];
  last = await look();
  for (let f = 0; f < 8 * SECOND; f++) { await step(page, 1); const now = await look(); changes.push(mad(last, now)); last = now; }
  t.diagnostic(`changes in 0.1 s: ${changes.map(v => v.toFixed(1)).join(' ')}`);
  const sorted = changes.toSorted((a, b) => a - b);
  assert.ok(sorted[Math.floor(0.2 * sorted.length)] < 0.1 * sorted.at(-1), `${sorted}`);
});

test('glass with three mirrors fills the whole screen, at all times, around the corner where the mirrors meet', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { page, twin } = await openTwin(t, { viewport: { width: 900, height: 600 } });
  await twin('choose', 'gems');
  for (const [id, v] of Object.entries({ ...GLASSY, mirrors: 3, reflectance: 1, small: 0.15 })) await twin('set', id, v);
  for (let k = 0; k < 8; k++) {
    await twin('run', 1.1 * SECOND);
    const img = await readCanvas(page, 'view'), cfg = { mirrors: 3, angle: await twin('angle') };
    let black = 0;
    for (let i = 0; i < img.d.length; i += 4) if (Math.max(img.d[i], img.d[i + 1], img.d[i + 2]) < 12) black++;
    // About the middle of the screen, which is the triangle's lower corner.
    const about = turn => symmetry(img, cfg, p => { const q = rotate(turn)({ x: p.x, y: p.y + TRIANGLE_R }); return { x: q.x, y: q.y - TRIANGLE_R }; }, 2), third = about(2 * Math.PI / 3), other = about(Math.PI / 2);
    t.diagnostic(`${(1.1 * (k + 1)).toFixed(1)} s: black ${(100 * black / (img.w * img.h)).toFixed(2)}%, turned by 120° ${third.mad.toFixed(2)}, by 90° ${other.mad.toFixed(2)}`);
    assert.ok(black < 0.02 * img.w * img.h, `${black}`);
    assert.ok(third.mad < 0.35 * other.mad, `${third.mad} ${other.mad}`);
  }
  assert.ok(await twin('off') < STILL);
});

// The line in the panel, empty when it is hidden, and the knobs with a mark.
const told = page => page.evaluate(() => [(e => e.hidden ? '' : e.textContent)(document.getElementById('unreal')), [...document.querySelectorAll('#panel i')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.parentElement.querySelector('input').id)]);

test('what is not as in a real kaleidoscope is told in the panel and at its knobs, and leaves the pictures alone', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { page, twin } = await openTwin(t), all = [...KNOBS, OPAL_GLOW], line = (...ids) => [`⚠ ${UNREAL.name.en}: ${ids.map(id => all.find(k => k.id === id).name.en).join(' · ')}`, ids.filter(id => id !== 'opals')];
  assert.deepEqual(await told(page), line('mood', 'fall', 'idle', 'turn', 'opals'));
  assert.equal(await page.isVisible('#unreal'), false, 'nothing lies over the picture while the knobs are away');
  await page.evaluate(() => document.getElementById('panel').classList.remove('away'));
  assert.ok(await page.isVisible('#unreal'), 'it comes with the knobs');
  await unfold(page);
  // The window is too low for all the knobs: the line is there without scrolling, and covers none of them at the end.
  const places = scroll => page.evaluate(scroll => {
    const panel = document.getElementById('panel');
    panel.scrollTop = scroll;
    return { scrolls: panel.scrollHeight > panel.clientHeight, boxes: ['#panel', '#unreal', '#panel p:not(#unreal)'].map(s => document.querySelector(s).getBoundingClientRect().toJSON()) };
  }, scroll);
  for (const scroll of [0, 1e5]) {
    const { scrolls, boxes: [panel, box, pause] } = await places(scroll);
    assert.ok(scrolls && box.top > panel.top && Math.abs(box.bottom - panel.bottom) < 1, JSON.stringify([panel, box]));
    if (scroll) assert.ok(pause.bottom <= box.top, JSON.stringify([pause, box]));
  }
  await places(0);
  const covered = await page.evaluate(() => [...document.querySelectorAll('#panel input')].filter(e => {
    e.focus();
    const r = e.getBoundingClientRect();
    return r.width && r.bottom > document.getElementById('unreal').getBoundingClientRect().top;
  }).map(e => e.id));
  assert.deepEqual(covered, [], 'no knob with the focus lies under the line');
  await setSlider(page, 'turn', 0);
  assert.deepEqual(await told(page), line('mood', 'fall', 'idle', 'opals'));
  await setSlider(page, 'idle', 0);
  assert.deepEqual(await told(page), line('mood', 'fall', 'opals'));
  await setSlider(page, 'fall', 1);
  assert.deepEqual(await told(page), line('mood', 'fall', 'opals'), 'a real fall is faster still');
  await setSlider(page, 'idle', 25);
  assert.deepEqual(await told(page), line('mood', 'fall', 'idle', 'opals'));
  await press(page, 'vessel-wand');
  assert.deepEqual(await told(page), line('mood', 'opals'));
  await setSlider(page, 'glass', 1);
  assert.deepEqual(await told(page), ['', []], 'no line when there is nothing to tell');
  await press(page, 'start-gems');
  assert.deepEqual(await told(page), line('mood', 'fall', 'idle', 'turn', 'opals'));
  await setSlider(page, 'glass', 1);
  assert.deepEqual(await told(page), line('fall', 'turn'));
  await press(page, 'language');
  assert.deepEqual(await told(page), [`⚠ ${UNREAL.name.ja}: 落ちる速さ · 画面の回転`, ['fall', 'turn']]);
  assert.deepEqual(await page.evaluate(() => [...new Set([...document.querySelectorAll('#panel i')].map(e => e.title))]), [UNREAL.tip.ja]);

  // The canvas and picture() hold the stones and nothing else, whatever the line says.
  await twin('choose', 'gems');
  await twin('run', 3);
  assert.notEqual((await told(page))[0], '');
  assert.equal(await twin('off'), 0);
  const differing = await page.evaluate(async () => {
    const M = Object.assign({}, ...await Promise.all(['chamber/chamber', 'kaleidoscope/vessel', 'kaleidoscope/view'].map(m => import(`/packages/${m}.js`))));
    const S = 400, view = M.createView(new OffscreenCanvas(S, S)), values = window.twin.values(), vessel = M.createVessel(values);
    const read = canvas => { const k = new OffscreenCanvas(S, S), x = k.getContext('2d'); x.drawImage(canvas, 0, 0); return x.getImageData(0, 0, S, S).data; };
    for (let i = 0; i < 2 / M.DT; i++) vessel.step(M.DT);
    view.resize(S, S); view.draw(vessel.poses(), vessel.looks, values, { ...M.sampling(4), angle: vessel.angle() });
    const a = read(view.canvas), b = read(window.kaleidoscope.picture({ size: S, passes: 4, time: 2 }));
    view.dispose();
    return a.reduce((n, v, i) => n + (v !== b[i]), 0);
  });
  assert.equal(differing, 0);
});

test('a page that kept knobs and motions that are no more opens without them', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { page, twin } = await openTwin(t, { kept: JSON.stringify({ start: 'retro', changes: { speed: 2, wear: 1, petals: 0.3, density: 0.8 } }) });
  assert.deepEqual(await shown(page), { ...atStart('retro'), density: 0.8 });
  assert.deepEqual([await pressed(page), await kept(page)], [['start-retro', 'vessel-dry'], { start: 'retro', changes: { density: 0.8 } }]);
  await twin('run', SECOND);
  assert.ok(await twin('off') < STILL);
});

// Each text of the panel and its tooltip in the order of the screen, but for the language button's and the line of what is not real.
const panelTexts = page => page.evaluate(() => [...document.querySelectorAll('#panel h2, #panel button:not(#language), #panel label, #panel p:not(#unreal)')].map(e => {
  const name = e.querySelector('span') ?? e;
  return [name.textContent, e.title];
}));
const panelWant = language => {
  const text = ({ name, tip }) => [name[language], tip?.[language] ?? ''];
  return [
    ...STARTS.map(text),
    ...GROUPS.flatMap(g => [text(g), ...(g.id === 'tube' ? VESSELS.map(text) : []), ...KNOBS.filter(k => k.group === g.id).map(text)]),
    text(PAUSE), text(CLOSE),
  ];
};
// Written out, not taken from the tables of the page, which would agree with themselves in any order.
const ORDER = {
  dry: [
    ['Contents', '中に入れる物', 'glass retro small size variation density'],
    ['Glass', 'ガラスの質', 'depth solidity'],
    ['Tube and mirrors', '筒と鏡', 'vessel-dry vessel-wand fill mirrors n reflectance age'],
    ['Light', '光', 'backlight uneven sparkle'],
    ['Turning', '回し方', 'swing period'],
    ['Effects', '演出', 'mood iorX dispX jewelry bloom fall grip idle turn'],
  ],
  wand: [
    ['Contents', '中に入れる物', 'glass retro small size variation density'],
    ['Glass', 'ガラスの質', 'depth solidity'],
    ['Tube and mirrors', '筒と鏡', 'vessel-dry vessel-wand viscosity mirrors n reflectance age'],
    ['Light', '光', 'backlight uneven sparkle'],
    ['Turning', '回し方', 'tilt'],
    ['Effects', '演出', 'mood iorX dispX jewelry bloom stream whole'],
  ],
};

test('the knobs go from what reality fixes to what is free, for each vessel and in either language', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  for (const [locale, column] of [['en-US', 0], ['ja-JP', 1]]) {
    const page = await openPage(t, { locale });
    for (const [vessel, want] of Object.entries(ORDER)) {
      await press(page, `vessel-${vessel}`);
      const [starts, ...groups] = await page.evaluate(() => {
        // as the eye reads them: from the top down, then from the left; what is hidden has no box
        const seen = [...document.querySelectorAll('#panel h2, #panel button:not(#language), #panel input')].map(e => ({ e, r: e.getBoundingClientRect() }))
          .filter(({ r }) => r.width).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left), out = [['', []]];
        for (const { e } of seen) if (e.tagName === 'H2') out.push([e.textContent, []]); else out.at(-1)[1].push(e.id);
        return out;
      });
      assert.deepEqual(starts[1], ['gems', 'retro', 'gemsOil', 'retroOil'].map(id => `start-${id}`), `${locale} ${vessel}`);
      assert.deepEqual(groups.map(([name, ids]) => [name, ids.join(' ')]), want.map(group => [group[column], group[2]]), `${locale} ${vessel}`);
    }
  }
});

test('the groups are folded at first, open and close one by one, and are kept as they were left', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t, { viewport: { width: 900, height: 700 }, folded: true }), width = () => page.evaluate(() => document.getElementById('panel').getBoundingClientRect().width);
  const open = async () => { const out = []; for (const { id } of KNOBS) if (await page.isVisible(`#${id}`)) out.push(id); return out.join(' '); };
  const [[, , contents], , , [, , light], , [, , effects]] = ORDER.dry;
  await bring(page);
  for (const { id } of GROUPS) assert.ok(await page.isVisible(`#group-${id} h2`), id);
  assert.equal(await open(), '');
  const folded = await width();
  await page.click('#group-effects summary');
  assert.equal(await open(), effects);
  assert.equal(await width(), folded, 'the panel keeps its width');
  await page.click('#group-light summary');
  assert.equal(await open(), `${light} ${effects}`);
  await reload(page);
  await bring(page);
  assert.equal(await open(), `${light} ${effects}`);
  await page.click('#start-retro');
  assert.equal(await open(), `${light} ${effects}`, 'a starting point leaves them alone');
  await page.click('#group-effects summary');
  await page.click('#group-light summary');
  await page.click('#group-contents summary');
  assert.equal(await open(), contents);
  await reload(page);
  await bring(page);
  assert.equal(await open(), contents);
});

test('the switch of the changing colours is found under Effects: a click mixes all colours, and is kept', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t, { viewport: { width: 900, height: 700 }, folded: true });
  await bring(page);
  await page.click('#group-effects summary');
  assert.equal(await page.isChecked('#mood'), true);
  const before = await readCanvas(page, 'view');
  await toggle(page);   // stopped, so that only the switch changes the picture
  await page.click('label:has(#mood)');
  assert.equal(await page.isChecked('#mood'), false);
  await page.clock.runFor(100);
  assert.ok(mad(before, await readCanvas(page, 'view')) > 1);
  assert.deepEqual(await kept(page), { start: 'gems', changes: { mood: 0 } });
  await reload(page);
  assert.equal(await page.isChecked('#mood'), false);
});

// What the document says its language is, and the button that changes it.
const languageShown = page => page.evaluate(() => [document.documentElement.lang, document.getElementById('language').textContent]);
const SHOWN = { en: ['en', '日本語'], ja: ['ja', 'English'] };

test('it opens in the browser\'s language; the button changes every text at once, and the choice is kept', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  for (const [locale, first] of [['ja-JP', 'ja'], ['en-US', 'en'], ['fr-FR', 'en']]) {
    const page = await openPage(t, { locale }), second = first === 'en' ? 'ja' : 'en';
    const check = async (language, when) => {
      assert.deepEqual(await panelTexts(page), panelWant(language), `${locale} ${when}`);
      assert.deepEqual(await languageShown(page), SHOWN[language], `${locale} ${when}`);
      const values = await page.evaluate(() => ['iorX', 'dispX', 'bloom'].map(id => document.querySelector(`label:has(#${id}) output`).textContent));
      assert.deepEqual(values, { en: ['1.00×', '1.0×', '0.10'], ja: ['1.00倍', '1.0倍', '0.10'] }[language], `${locale} ${when}`);
    };
    await check(first, 'as it opens');
    await bring(page);
    await page.click('#language');
    await check(second, 'after a click');
    await reload(page);
    await check(second, 'opened again');
    await press(page, 'language');
    await check(first, 'changed back');
    await reload(page);
    await check(first, 'changed back and opened again');
  }
});

test('the language changes nothing but the texts: the knobs, the lit buttons, what is kept and the moving stones go on', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const context = await browser.newContext({ viewport: { width: 500, height: 500 }, locale: 'en-US' }), errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  const open = async () => {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await holdClock(page);
    await page.goto(base);
    await page.waitForFunction(() => document.body.dataset.ready === '1', null, { polling: 50 });   // the page's animation frames are held
    await unfold(page);
    await press(page, 'start-gemsOil');
    await press(page, 'vessel-dry');
    await setSlider(page, 'density', 0.77);
    await step(page, 30);
    return page;
  };
  const state = page => page.evaluate(() => ({
    knobs: [...document.querySelectorAll('#panel input')].map(e => [e.id, e.value, e.checked, e.disabled]), outputs: [...document.querySelectorAll('#panel output')].map(e => e.textContent.replace(/[×倍]$/, '')),
    lit: [...document.querySelectorAll('#panel [aria-pressed=true]')].map(e => e.id), kept: localStorage.getItem('kaleidoscope'),
  }));
  const look = page => readCanvas(page, 'view');
  const [page, alone] = [await open(), await open()], before = await state(page), first = await look(page);
  assert.deepEqual(before.lit, ['start-gemsOil', 'vessel-dry']);
  assert.equal(mad(first, await look(alone)), 0, 'the two pages show the same stones');
  let last = first;
  for (const language of ['ja', 'en']) {
    // In one go, because only a panel that is not away can have the focus.
    const kept = await page.evaluate(() => {
      const elements = () => [...document.querySelectorAll('#panel *')], were = elements();
      document.getElementById('panel').classList.remove('away');
      document.getElementById('density').focus();
      document.getElementById('language').click();
      const now = elements();
      return { same: now.length === were.length && now.every((e, i) => e === were[i]), focus: document.activeElement.id };
    });
    assert.deepEqual(kept, { same: true, focus: 'density' });
    assert.equal((await languageShown(page))[0], language);
    assert.deepEqual(await state(page), before);
    for (const p of [page, alone]) await step(p, 10);
    const now = await look(page);
    assert.ok(mad(last, now) > 1, 'it goes on moving');
    assert.equal(mad(now, await look(alone)), 0, 'as if the button had not been pressed');
    last = now;
  }
});

test('no text of the panel is cut, wraps in its row or lies over another, in either language', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  for (const locale of ['en-US', 'ja-JP']) for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 700 }]) {
    const page = await openPage(t, { locale, viewport });
    await setSlider(page, 'dispX', 12);   // the longest value
    for (const vessel of VESSELS) {
      await press(page, `vessel-${vessel.id}`);
      const { wide, bad } = await page.evaluate(() => {
        const panel = document.getElementById('panel'), bad = [];
        const box = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
        const single = box(document.querySelector('#size ~ output')).height * 1.7;   // lower than two lines
        for (const e of document.querySelectorAll('#panel button, #panel h2, #panel p:not(#unreal), #panel label span, #panel output')) if (box(e).height > single) bad.push(`wraps: ${e.textContent}`);
        for (const e of document.querySelectorAll('#panel output:not(:empty)')) if (box(e).left < e.getBoundingClientRect().left - 0.5) bad.push(`out of its column: ${e.textContent}`);
        for (const row of document.querySelectorAll('#panel label')) if (box(row.querySelector('span')).right > row.querySelector('input').getBoundingClientRect().left) bad.push(`over the slider: ${row.textContent}`);
        for (const mark of document.querySelectorAll('#panel i')) { const { left, right } = mark.getBoundingClientRect(); if (right && (left < panel.getBoundingClientRect().left || right > box(mark.parentElement.querySelector('span')).left)) bad.push(`mark: ${mark.parentElement.textContent}`); }
        return { wide: panel.scrollWidth - panel.clientWidth, bad };
      });
      assert.deepEqual([wide, bad], [0, []], `${locale} ${viewport.width} ${vessel.id}`);
    }
  }
});

test('a click on the picture stops the motion and another one starts it; the knobs still work while it is stopped', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await openPage(t), look = () => readCanvas(page, 'view');
  const a = await look();
  await page.clock.runFor(1000);
  const b = await look();
  assert.ok(mad(a, b) > 1, 'moves as the page opens');
  await toggle(page);
  await page.clock.runFor(100);   // the finer picture of a stopped tube comes at once here, where the clock stands still while a frame is drawn
  const c = await look();
  await page.clock.runFor(3000);
  assert.equal(mad(c, await look()), 0, 'stopped');
  await setSlider(page, 'glass', 1);
  await page.clock.runFor(100);
  const d = await look();
  assert.ok(mad(c, d) > 0.1, 'a knob changes the stopped picture');
  await toggle(page);
  await page.clock.runFor(1000);
  assert.ok(mad(d, await look()) > 1, 'moves again');
});

test('a whole visit: from the page list to a moving picture, the knobs, the starting points, each knob, and back to where it was left', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const context = await browser.newContext({ viewport: { width: 1000, height: 600 }, locale: 'en-US' }), errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  const look = page => readCanvas(page, 'view'), visible = page => page.isVisible('#start-gems');
  const open = async start => {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.install({ time: 0 });
    await page.clock.resume();   // the pages of a context share one clock, which the page before has stopped
    await page.goto(new URL('../start/', base).href);
    await page.click(`a[href$="?start=${start}"]`);
    await page.waitForFunction(() => document.body.dataset.ready === '1', null, { polling: 50 });
    await page.clock.pauseAt(60000);
    return page;
  };
  let page = await open('gems');

  // It fills the window and moves, and no knob is seen.
  const first = await look(page);
  assert.deepEqual([first.w, first.h], [1000, 600]);
  assert.equal(await visible(page), false);
  await page.clock.runFor(1000);
  assert.ok(mad(first, await look(page)) > 1, 'it moves');

  // A click brings the knobs, and one on the edge sends them away.
  await bring(page);
  assert.equal(await visible(page), true);
  await page.click('#edge');
  assert.equal(await visible(page), false);

  // Every starting point is another picture.
  await toggle(page);   // paused, so that only the knobs change the picture
  const shots = {};
  for (const { id } of STARTS) {
    await bring(page);
    await page.click(`#start-${id}`);
    await page.clock.runFor(100);
    shots[id] = await look(page);
    assert.deepEqual(await shown(page), atStart(id));
  }
  for (const a of STARTS) for (const b of STARTS) if (a.id < b.id) assert.ok(mad(shots[a.id], shots[b.id]) > 10, `${a.id} and ${b.id}`);

  // Each knob of the look changes the picture and no other knob, and back at its value the picture is the one before.
  const still = async () => { await page.clock.runFor(100); return look(page); };
  for (const k of KNOBS.filter(k => !k.vessel)) {
    const start = ['n', 'sparkle', 'iorX', 'dispX', 'jewelry', 'bloom'].includes(k.id) ? 'gems' : 'retro';   // of the others some do nothing in Gems, and `n` nothing in Retro
    await press(page, `start-${start}`);
    const before = await still(), from = k.start[start], to = from - k.min > k.max - from ? k.min : k.max;
    await setSlider(page, k.id, to);
    const d = mad(before, await still());
    t.diagnostic(`${k.id} ${from} -> ${to}: ${d.toFixed(2)}`);
    assert.ok(d > 0.5, k.id);
    assert.deepEqual(await shown(page), { ...atStart(start), [k.id]: to });
    await press(page, `start-${start}`);
    assert.equal(mad(before, await still()), 0, `${k.id} put back`);
  }
  // Those of the motion change where the stones are after a while.
  await toggle(page);
  const later = async (vessel, changes) => {
    await press(page, 'start-gems');
    await press(page, `vessel-${vessel}`);
    for (const [id, v] of Object.entries(changes)) await setSlider(page, id, v);
    await page.clock.runFor(3000);
    return look(page);
  };
  const usual = { dry: await later('dry', {}), wand: await later('wand', {}) };
  assert.ok(mad(usual.dry, usual.wand) > 10);
  for (const k of KNOBS.filter(k => k.vessel)) {
    const from = k.start.gems, d = mad(usual[k.vessel], await later(k.vessel, { [k.id]: from - k.min > k.max - from ? k.min : k.max }));
    t.diagnostic(`${k.id}: ${d.toFixed(2)}`);
    assert.ok(d > 1, k.id);
  }

  // Closed and opened again it is as it was left; the starting point brings its own values back.
  await press(page, 'start-gemsOil');
  await setSlider(page, 'density', 0.77);
  await setSlider(page, 'mirrors', 3);
  await page.close();
  page = await open('gemsOil');
  assert.deepEqual(await shown(page), { ...atStart('gemsOil'), density: 0.77, mirrors: 3 });
  assert.ok((await pressed(page)).includes('start-gemsOil'));
  await bring(page);
  await page.click('#start-gemsOil');
  assert.deepEqual(await shown(page), atStart('gemsOil'));
});

test('jeweller\'s light and turning gems: from the page list through the four starting points to the knob', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const context = await browser.newContext({ viewport: { width: 500, height: 500 }, locale: 'en-US' }), page = await context.newPage(), errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  page.on('pageerror', e => errors.push(e.message));
  await holdClock(page);
  await page.goto(new URL('../start/', base).href);
  await page.click('a[href$="?start=gems"]');
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { polling: 50 });   // the page's animation frames are held

  // Runs a starting point on the screen and a tube of its own beside it. `off` is how far the two pictures are apart at the end:
  // near 0, the angles (degrees from face on, by stone and frame) are those of the stones on the screen.
  const run = (start, seconds, changes = {}) => page.evaluate(async ([start, frames, perFrame, changes]) => {
    const M = Object.assign({}, ...await Promise.all(['chamber/chamber', 'kaleidoscope/knobs', 'kaleidoscope/scene', 'kaleidoscope/vessel', 'kaleidoscope/view', 'kaleidoscope/pace'].map(m => import(`/packages/${m}.js`))));
    const screen = document.getElementById('view'), { width: w, height: h } = screen;
    const read = canvas => { const gl = M.contextOf(canvas), px = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    document.getElementById(`start-${start}`).click();
    const kept = () => M.valuesOf(JSON.parse(localStorage.getItem('kaleidoscope'))), vessel = M.createVessel(kept());
    for (const [id, to] of Object.entries(changes)) { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = Number(to) === 1; else e.value = String(to); e.dispatchEvent(new Event('input', { bubbles: true })); vessel.set(kept()); }
    const v = kept(), { looks } = vessel;
    const turned = p => { const a = Math.abs(p - 90) % 360; return Math.min(a, 360 - a); }, angles = looks.map(() => []);
    for (let f = 0; f < frames; f++) {
      window.stepClock(1);
      if (f % 20 === 0) read(screen);   // waits for the GPU
      for (let i = 0; i < perFrame; i++) vessel.step(M.DT);
      vessel.poses().forEach((p, i) => angles[i].push(turned(M.stoneParams(p, looks[i]).tilt)));
    }
    const twin = M.createView(new OffscreenCanvas(w, h)), poses = vessel.poses();
    twin.resize(w, h); twin.draw(poses, looks, v, { detail: M.createPace().detail, angle: vessel.angle() });
    const a = read(screen), b = read(twin.canvas); twin.dispose();
    return { angles, off: a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length };
  }, [start, seconds * 1000 / FRAME_MS, Math.round(FRAME_MS / 1000 / DT), changes]);
  const summary = ({ angles, off }) => {
    const most = angles.map(a => Math.max(...a)), all = angles.flat();
    // Turned over and then face on again.
    const back = angles.filter(a => { const i = a.findIndex(x => x > 90); return i >= 0 && a.slice(i).some(x => x < 35); }).length;
    return { stones: angles.length, over: most.filter(x => x > 90).length, back, most: Math.max(...most), front: all.filter(x => x <= 35).length / all.length, off };
  };
  const pause = () => toggle(page), look = async () => { await step(page, 2); return readCanvas(page, 'view'); };
  const light = img => { let s = 0; for (let i = 0; i < img.d.length; i += 4) s += lum(img.d, i); return s / (img.d.length / 4); };

  // Gems turn all the way over, stay longest near face on, and shine the most there.
  assert.deepEqual(await shown(page), atStart('gems'));
  const gems = summary(await run('gems', 60));
  t.diagnostic(`Gems: ${JSON.stringify(gems)}`);
  assert.ok(gems.off < STILL);
  assert.equal(gems.over, gems.stones);
  assert.ok(gems.back > 0.5 * gems.stones);
  assert.ok(gems.front > 0.35, 'an even turning gives 0.19');
  const bright = await measure(M => {
    const S = 100, gl = new OffscreenCanvas(1, 1).getContext('webgl2'), cell = M.createCell(gl, S), fb = gl.createFramebuffer(), px = new Float32Array(S * S * 4);
    const sprites = M.lit(gl, { all: M.environment(M.valuesOf({ start: 'gems', changes: {} })) });
    // The share of the picture in which a gem is bright, for all the gems of the two cuts that have a face.
    const share = angles => {
      let hot = 0, n = 0;
      for (const angle of angles) for (const material of M.GEMS.filter(gem => M.GEM_CUT[gem]?.cut !== 'cabochon')) for (const cut of ['brilliant', 'step']) for (const yaw of [0, 50]) {
        cell.compose([{ x: 0, y: 0, r: 0.8, layer: 0, glass: false, params: M.stoneParams({ yaw, gemTilt: 90 + angle, roll: 0 }, { kind: 'gem', material, cut }) }], sprites, { detail: 1 });
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.FLOAT, px);
        for (let i = 0; i < px.length; i += 4) { n++; if (px[i + 3] > 0.99 && Math.max(...M.tone([px[i], px[i + 1], px[i + 2]])) > 0.6) hot++; }
      }
      return hot / n;
    };
    return { front: share([0, 15, 30]), side: share([75, 90, 105]), back: share([150, 165, 180]) };
  });
  t.diagnostic(`bright share of a gem: ${JSON.stringify(bright)}`);
  assert.ok(bright.front > 2 * bright.side && bright.front > 1.2 * bright.back);

  // So long that every gem has come in again several times.
  const OIL = 80;
  // Gems in oil: the gems turn as they stream, and glitter.
  const oil = summary(await run('gemsOil', OIL));
  t.diagnostic(`Gems in oil: ${JSON.stringify(oil)}`);
  assert.ok(oil.off < STILL);
  assert.ok(oil.over >= 0.8 * oil.stones);
  await pause();
  await setSlider(page, 'bloom', 0);
  const dark = await look();
  let glitter = 0;
  for (const i of directPixels(dark)) if (Math.max(dark.d[i], dark.d[i + 1], dark.d[i + 2]) >= 200) glitter++;
  t.diagnostic(`Gems in oil: ${glitter} px glitter`);
  assert.ok(glitter > 20);
  await pause();

  // Glass stays face on, and the jeweller's light does not reach it.
  const glass = summary(await run('gems', 20, GLASSY));
  t.diagnostic(`glass: ${JSON.stringify(glass)}`);
  assert.ok(glass.off < STILL);
  assert.ok(glass.most <= 35.001);
  await pause();
  const before = await look();
  await setSlider(page, 'jewelry', 1);
  assert.equal(mad(before, await look()), 0);
  for (const k of ['backlight', 'sparkle']) await setSlider(page, k, 0);
  assert.equal(light(await look()), 0);
  await pause();

  // Jewelry light adds to the gems by degrees, and at 0 nothing is left of it.
  await pause();
  await press(page, 'start-gems');
  const steps = [];
  for (const v of [0, 0.25, 0.5, 0.75, 1]) { await setSlider(page, 'jewelry', v); steps.push(light(await look())); }
  t.diagnostic(`Gems at Jewelry light 0 to 1: ${steps.map(x => x.toFixed(4)).join(', ')}`);
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i] > steps[i - 1]);
  assert.ok(steps.at(-1) > 1.3 * steps[0]);
  assert.deepEqual(await shown(page), atStart('gems'), 'no other knob moved');
  for (const k of ['backlight', 'sparkle']) await setSlider(page, k, 0);
  assert.ok(light(await look()) > 0.01);
  await setSlider(page, 'jewelry', 0);
  assert.equal(light(await look()), 0);
});

test('Retro: from npm start through the starting points, with oil and without, to the knob of the small bits', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { url, server } = await start(0);
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { page, twin } = await openTwin(t, { address: url, link: 'a[href$="?start=gems"]' }), look = () => readCanvas(page, 'view'), pause = () => toggle(page);
  const KINDS = ['cellophane', 'coated', 'rods', 'cord', 'small'];

  // The gem ones hold no pieces.
  await bring(page);
  for (const { id, name } of STARTS) assert.equal(await page.textContent(`#start-${id}`), name.en);
  assert.equal(await page.locator('#panel button[id^=start-]:visible').count(), STARTS.length);
  for (const id of ['gems', 'gemsOil']) { await twin('choose', id); assert.equal(await twin('pieces'), 0, id); }

  // With oil: the kinds are all there, and go on streaming.
  await twin('choose', 'retroOil');
  const steps = movement(await twin('run', 8 * SECOND)), oil = await twin('visible', KINDS);
  assert.ok(await twin('off') < STILL);
  t.diagnostic(`Retro in oil: ${KINDS.map((k, i) => `${k} ${oil[i]}`).join(', ')} px; sinking by at least ${Math.min(...steps.map(s => s.down)).toFixed(3)} a second`);
  assert.ok(oil.filter(n => n > 0.005 * 500 * 500).length >= 4);
  assert.ok(steps.every(s => s.down > 0.02));

  // Without oil: the pile collapses and lies still by turns, and for good once the tube is not turned any more.
  await twin('choose', 'retro');
  await twin('run', 8 * SECOND);
  const shares = movement(await twin('run', 8 * SECOND)).map(s => s.moving);
  assert.ok(await twin('off') < STILL);
  const dry = await twin('visible', KINDS);
  t.diagnostic(`Retro: ${KINDS.map((k, i) => `${k} ${dry[i]}`).join(', ')} px; moving ${(100 * Math.min(...shares)).toFixed(0)} to ${(100 * Math.max(...shares)).toFixed(0)}%`);
  assert.ok(dry.filter(n => n > 0.01 * 500 * 500).length >= 4);
  assert.ok(Math.min(...shares) < 0.15 && Math.max(...shares) > 0.4);
  await twin('set', 'swing', 0);
  await twin('run', 12 * SECOND);
  const rest = await look();
  await twin('run', 2 * SECOND);
  t.diagnostic(`Retro, stopped: the picture changes by ${mad(rest, await look()).toFixed(3)} in 2 s`);
  assert.ok(mad(rest, await look()) <= STILL);

  // The knob brings the small bits and takes them away again, at every starting point.
  await pause();
  for (const { id } of STARTS) {
    await twin('choose', id);
    const row = [];
    for (const v of [0, 0.2, 0.6, 0]) {
      await twin('set', 'small', v);
      await step(page, 1);
      assert.ok(await twin('off') < STILL, `${id} ${v}`);
      row.push({ n: await twin('count', 'small'), px: (await twin('visible', ['small']))[0] });
    }
    const [none, some, most, gone] = row;
    t.diagnostic(`${id}, px at 0, 0.2, 0.6, 0: ${row.map(r => r.px).join(' ')}`);
    assert.deepEqual([none, gone], [{ n: 0, px: 0 }, { n: 0, px: 0 }], id);
    assert.ok(some.n > 0 && most.n > some.n && most.px > 0, `${id}: ${JSON.stringify(row)}`);
  }
});

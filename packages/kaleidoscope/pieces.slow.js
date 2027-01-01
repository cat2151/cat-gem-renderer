// Draws pieces in headless Chromium, each alone before the plate, and measures them in linear light. Skipped when Playwright's Chromium is not installed.
// With PIECES_SHEET set to a folder it also saves there how each kind looks, nine pieces to a picture.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHROMIUM_ARGS } from '../gem-cli/chromium-args.mjs';
import { KINDS as STONES, pieceHalf, pieceLook, TINY } from './pieces.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SIZE = 160;                                  // pixels of a measured picture
const FRONT = { yaw: 0, tilt: 90, roll: 0 };
const POSE = { yaw: 20, tilt: 75, roll: 40 };

let browser, srv, page, skip = false, errors = [];
before(async () => {
  const { chromium } = await import('playwright');
  try { browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS }); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) { skip = true; return; } throw e; }
  srv = await new Promise(ok => {
    const s = createServer(async (req, res) => {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>'); return; }
      const p = resolve(root, '.' + path);
      if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
      try { const body = await readFile(p); res.writeHead(200, { 'content-type': extname(p) === '.js' ? 'text/javascript' : 'application/octet-stream' }).end(body); }
      catch { res.writeHead(404).end(); }
    }).listen(0, '127.0.0.1', () => ok(s));
  });
  page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  await page.evaluate(async () => {
    const { createPieces } = await import('/packages/kaleidoscope/pieces.js');
    const { tone } = await import('/packages/kaleidoscope/glow.js');
    const { diffuser } = await import('/packages/light/light.js');
    const gl = document.createElement('canvas').getContext('webgl2');
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear');
    const pieces = createPieces(gl);
    const texture = (size, data = null) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.FLOAT, data);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      return t;
    };
    // The cell with the pieces over one another, as floats from the bottom row up. `back` is the plate's colour, or its Backlight.
    // `sheet`: colour of a sheet of glass that covers the lower half behind the pieces, all of it with `full`.
    window.draw = ({ list, size, back = 1, sheet = null, full = false, ...options }) => {
      const plate = Array.isArray(back) ? Float32Array.from({ length: size * size * 4 }, (_, i) => i % 4 === 3 ? 1 : back[i % 4]) : diffuser({ size, backlight: back }).data;
      const held = plate.slice();
      if (sheet) for (let i = 0; i < size * size * (full ? 4 : 2); i++) if (i % 4 < 3) held[i] *= sheet[i % 4];
      const backTex = texture(size, plate), cell = texture(size, held), behind = texture(size, held), fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell, 0);
      for (const piece of list) {
        gl.viewport(0, 0, size, size);
        gl.bindTexture(gl.TEXTURE_2D, behind); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, size, size);
        pieces.draw(piece, { behind, back: backTex, size, ...options });
      }
      gl.viewport(0, 0, size, size);
      const out = new Float32Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, out);
      gl.deleteFramebuffer(fb); for (const t of [backTex, cell, behind]) gl.deleteTexture(t);
      if (gl.getError()) throw new Error('WebGL error');
      return out;
    };
    const base64 = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(blob); });
    window.floats = options => base64(new Blob([window.draw(options)]));
    window.picture = options => {
      const { size } = options, d = window.draw(options), c = new OffscreenCanvas(size, size), g = c.getContext('2d'), im = g.createImageData(size, size);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = 4 * (y * size + x);
        im.data.set([...tone([d[i], d[i + 1], d[i + 2]]).map(v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)), 255], 4 * ((size - 1 - y) * size + x));
      }
      g.putImageData(im, 0, 0);
      return c.convertToBlob().then(base64);
    };
  });
}, { timeout: 60000 });
after(async () => { await browser?.close(); srv?.close(); });

const draw = async options => { const b = Buffer.from(await page.evaluate(o => window.floats(o), { size: SIZE, ...options }), 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const one = (kind, seed, pose = POSE) => ({ kind, seed, hue: seed % 8, x: 0, y: 0, r: 0.7, ...pose });
/** The mean colour within `radius` of the middle. */
function mean(d, radius = 0.35) {
  const s = [0, 0, 0]; let n = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (Math.hypot((x + 0.5) / SIZE * 2 - 1, (y + 0.5) / SIZE * 2 - 1) > radius) continue;
    for (let c = 0; c < 3; c++) s[c] += d[4 * (y * SIZE + x) + c];
    n++;
  }
  return s.map(v => v / n);
}
const apart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
function hue([r, g, b]) {
  const M = Math.max(r, g, b), d = M - Math.min(r, g, b);
  return 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4);
}
/** Bright front lights: view.js's FRONT at a Sparkle of 0.7. */
const BRIGHT = 3 * 0.7;
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const KINDS = [...STONES, TINY];

test('a piece is the same at every drawing, and another seed gives another piece', async t => {
  if (skip) return t.skip('no Chromium');
  for (const kind of KINDS) {
    const a = await draw({ list: [one(kind, 3)], front: 1, solidity: 0.7 });
    assert.deepEqual(a, await draw({ list: [one(kind, 3)], front: 1, solidity: 0.7 }), kind);
    const other = apart(a, await draw({ list: [one(kind, 4)], front: 1, solidity: 0.7 }));
    assert.ok(other > 0.005, `${kind}: ${other}`);
  }
  assert.deepEqual(errors, []);
});

test('what is in and on a piece turns with it', async t => {
  if (skip) return t.skip('no Chromium');
  // Without front lights before an even plate only the piece itself has a direction: a quarter turn of the piece is a quarter turn of the picture.
  for (const kind of KINDS) for (const seed of SEEDS.slice(0, 4)) {
    const a = await draw({ list: [one(kind, seed)], back: [1, 1, 1] }), b = await draw({ list: [one(kind, seed, { ...POSE, roll: POSE.roll + 90 })], back: [1, 1, 1] });
    const turned = new Float32Array(a.length);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const i = 4 * (x * SIZE + SIZE - 1 - y); turned.set(b.subarray(i, i + 4), 4 * (y * SIZE + x)); }
    const kept = apart(a, turned), moved = apart(a, b);
    // The light on edges and bodies comes from one side of the screen and stays there.
    // It also falls on every fold of cellophane.
    assert.ok(kept < (kind === 'cellophane' ? 0.03 : 0.02) && (moved < 0.004 || kept < (kind === 'cellophane' ? 0.7 : 0.5) * moved), `${kind} ${seed}: ${kept.toFixed(4)} after turning back, ${moved.toFixed(4)} before`);
  }
});

test('the colour that coated glass lets through turns by 20 degrees and more when it leans by 35', async t => {
  if (skip) return t.skip('no Chromium');
  for (const seed of SEEDS) {
    const [a, b] = [mean(await draw({ list: [one('coated', seed, FRONT)], back: [1, 1, 1] })), mean(await draw({ list: [one('coated', seed, { ...FRONT, tilt: 125 })], back: [1, 1, 1] }))].map(hue);
    const turn = Math.abs((a - b + 540) % 360 - 180);
    assert.ok(turn >= 20, `seed ${seed}: hue ${a.toFixed(0)} to ${b.toFixed(0)}`);
  }
});

test('red glass behind a piece multiplies with its colour', async t => {
  if (skip) return t.skip('no Chromium');
  const RED = [0.9, 0.05, 0.05];
  for (const kind of KINDS) for (const seed of SEEDS.slice(0, 6)) {
    const piece = one(kind, seed, FRONT);
    // What the piece adds of its own light is what is left with nothing behind it.
    const own = mean(await draw({ list: [piece], sheet: [0, 0, 0], full: true, back: [1, 1, 1] }));
    const clear = mean(await draw({ list: [piece], back: [1, 1, 1] })), red = mean(await draw({ list: [piece], back: [1, 1, 1], sheet: RED, full: true }));
    for (let c = 0; c < 3; c++) {
      const want = own[c] + RED[c] * (clear[c] - own[c]);
      assert.ok(Math.abs(red[c] - want) < 0.02, `${kind} ${seed} channel ${c}: ${red[c].toFixed(3)}, expected ${want.toFixed(3)}`);
    }
    assert.ok(clear[1] + clear[2] - own[1] - own[2] > 0.02 || clear[0] - own[0] > 0.02, `${kind} ${seed} lets no light through`);
  }
});

test('without any light a piece is black, and the front lights alone show it', async t => {
  if (skip) return t.skip('no Chromium');
  for (const kind of KINDS) for (const seed of SEEDS.slice(0, 6)) {
    const list = [one(kind, seed)], dark = await draw({ list, back: 0, front: 0, solidity: 0.7 });
    assert.equal(dark.reduce((m, v, i) => i % 4 === 3 ? m : Math.max(m, Math.abs(v)), 0), 0, `${kind} ${seed}`);
    // Cellophane and cord are dull: they show by the light that comes through them. Rods are slender and cover little.
    if (!['cellophane', 'cord'].includes(kind)) assert.ok(mean(await draw({ list, back: 0, front: 1 }), 0.7).some(v => v > (kind === 'rods' ? 0.0001 : 0.002)), `${kind} ${seed} in the front lights`);
  }
});

test('no window and no lamp shows on glass: the front lights add no patch of white', async t => {
  if (skip) return t.skip('no Chromium');
  // The most white they may add where the plate is 1. Clear glass is the strictest: whatever is bright on it is a reflection.
  const cases = { rods: [[1, 2, 3], 0.45], coated: [[1, 2], 0.35], tiny: [[1, 2, 3], 0.15] };
  const failed = [];
  for (const [kind, [seeds, most]] of Object.entries(cases)) {
    let largest = 0;
    for (const seed of seeds) for (let yaw = 0; yaw < 360; yaw += 60) for (const tilt of [75, 90, 105]) {
      const list = [one(kind, seed, { yaw, tilt, roll: 40 })], lit = await draw({ list, back: [1, 1, 1], front: BRIGHT }), unlit = await draw({ list, back: [1, 1, 1] });
      let on = Array.from({ length: SIZE * SIZE }, (_, i) => Math.min(...[0, 1, 2].map(c => lit[4 * i + c] - unlit[4 * i + c])) > most);
      // A line along an edge is no patch: it is gone once two pixels are taken off all around.
      for (let k = 0; k < 2; k++) on = on.map((v, i) => v && on[i - 1] && on[i + 1] && on[i - SIZE] && on[i + SIZE]);
      largest = Math.max(largest, on.filter(Boolean).length);
    }
    t.diagnostic(`${kind}: ${largest} pixels`);
    if (largest > 0) failed.push(`${kind}: ${largest}`);
  }
  assert.deepEqual(failed, []);
});

test('a piece stays within the square it is said to change', async t => {
  if (skip) return t.skip('no Chromium');
  for (const kind of KINDS) for (const seed of SEEDS) for (const solidity of [0, 1]) {
    const list = [{ ...one(kind, seed, { ...POSE, tilt: seed % 2 ? 125 : 55 }), r: 0.5 }], half = pieceHalf(0.5, solidity, SIZE);
    const d = await draw({ list, back: [1, 1, 1], solidity });
    // The outermost pixels of the square must be as they were: whatever shows there is cut off.
    const edge = Math.ceil((1 - half) / 2 * SIZE - 0.5);
    for (let k = edge; k < SIZE - edge; k++) for (const i of [edge * SIZE + k, (SIZE - 1 - edge) * SIZE + k, k * SIZE + edge, k * SIZE + SIZE - 1 - edge]) {
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(d[4 * i + c] - 1) < 0.002, `${kind} ${seed} at solidity ${solidity}: ${d[4 * i + c]}`);
    }
    assert.ok(d.every(Number.isFinite), `${kind} ${seed} at solidity ${solidity} has a value that is no number`);
  }
});

test('the pictures of each kind', async t => {
  if (skip) return t.skip('no Chromium');
  const folder = process.env.PIECES_SHEET;
  if (!folder) return t.skip('PIECES_SHEET is not set');
  await mkdir(folder, { recursive: true });
  const radii = { cellophane: 0.24, coated: 0.22, rods: 0.3, cord: 0.26, tiny: 0.17 };
  for (const [kind, r] of Object.entries(radii)) {
    const list = SEEDS.slice(0, 9).map((seed, i) => ({ kind, seed, hue: i % 8, x: (i % 3 - 1) * 0.46, y: (1 - Math.floor(i / 3)) * 0.46, r, yaw: 77 * i, tilt: 90 + 20 * Math.sin(2.4 * i), roll: 131 * i }));
    for (const [suffix, options] of [['', { front: 1, solidity: 0.5 }], ['-red', { front: 0.15, solidity: 0.7, sheet: [0.9, 0.05, 0.05] }]]) {
      await writeFile(join(folder, `${kind}${suffix}.png`), Buffer.from(await page.evaluate(o => window.picture(o), { list, size: 1000, side: 2, ...options }), 'base64'));
    }
  }
});

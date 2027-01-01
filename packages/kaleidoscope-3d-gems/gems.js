// The gems of the walls, drawn on sheets as the kaleidoscope draws them.
import { rng } from '../chamber/chamber.js';
import { GEM_CUT, MATERIALS } from '../gem/gem-renderer.js';
import { createCell } from '../kaleidoscope/cell.js';
import { valuesOf } from '../kaleidoscope/knobs.js';
import { round, sceneOf } from '../kaleidoscope/scene.js';
import { createSprites } from '../kaleidoscope/sprites.js';
import { environment, smoothed } from '../light/light.js';

/** The radius of a gem in cells of the pattern. All gems of a wall are as large, give or take a fifth, wherever they lie. */
export const G = 0.2;
// TILE: pixels of a sheet, CELL: of the cell it is drawn in; the sheet is the square of half side H in its middle.
const TILE = 1536, CELL = 2328, H = TILE/CELL;
// The gems of a wall by its colour, in the order of WHEEL: the main ones, those beside them, and a rare accent. Nothing is dyed: each wall has gems of its own colour.
const COLOURS = [
  { main: ['ruby'], next: ['ruby', 'tourmaline'], accent: 'diamond' },
  { main: ['sphalerite', 'topaz'], next: ['topaz', 'citrine'], accent: 'diamond' },
  { main: ['citrine'], next: ['citrine', 'topaz'], accent: 'diamond' },
  { main: ['peridot', 'demantoid'], next: ['demantoid', 'citrine'], accent: 'diamond' },
  { main: ['emerald'], next: ['emerald', 'demantoid', 'jade'], accent: 'diamond' },
  { main: ['aquamarine', 'zircon'], next: ['zircon', 'phosphophyllite'], accent: 'opal' },
  { main: ['sapphire'], next: ['sapphire', 'zircon', 'blackOpal'], accent: 'diamond' },
  { main: ['amethyst'], next: ['amethyst', 'sapphire'], accent: 'opal' },
  { main: ['tourmaline'], next: ['tourmaline', 'amethyst'], accent: 'diamond' },
];
const CUTS = ['brilliant', 'step', 'brilliant', 'octa'];
const pick = (list, r) => list[Math.floor(r*list.length)];
// `cut`: the one that all gems with facets have, or 'mixed'.
const lookOf = (material, r, cut) => ({ kind: 'gem', material, cut: round(material) ? 'cabochon' : cut === 'mixed' ? pick(CUTS, r) : cut });

// A sheet has four places in a row, and a row for each of four colours. [0 main, 1 beside it, 2 accent; size].
const RINGS = [[0, 1.1], [0, 1], [1, 1.1], [2, 0.9]], RIM = [[0, 1.05], [1, 0.95], [0, 1], [2, 0.9]];
// half: half the side of a place on the wall, in cells, as rings() in shader.js has it.
const sheet = (places, half, seed, first, cut) => COLOURS.slice(first, first + 4).flatMap(({ main, next, accent }, row) => places.map(([which, size], i) => {
  const R = rng(seed + 1000*(first + row) + 100*i + 10*which), at = rng(seed + 1000*(first + row) + 100*i + 7), material = which === 2 ? accent : pick(which ? next : main, R());
  return { x: H*((i + 0.5)/2 - 1), y: H*((row + 0.5)/2 - 1), r: size*G/half*H/4, layer: 0, look: lookOf(material, R(), cut),
    yaw: 360*at(), roll: 360*at(), swing: 2*Math.PI*at(), late: at(), turns: [at() < 0.5 ? -80 : 80, at() < 0.5 ? -50 : 50] };
}));
const sheetsOf = cut => [...[0, 4, 8].map(first => sheet(RINGS, 0.6, 5077, first, cut)), ...[0, 4, 8].map(first => sheet(RIM, 0.5, 911, first, cut))];

// The gems tumble a little every EVERY seconds, each at its own time, and rest in between. They always show more of their face than of their side.
const EVERY = 3.4;
function posed(p, time) {
  const n = time/EVERY + 10 + p.late, f = Math.min(1, (n - Math.floor(n))/0.6), turn = Math.floor(n) + f*f*(3 - 2*f);
  return { ...p, tilt: 0, yaw: p.yaw + p.turns[0]*turn, roll: p.roll + p.turns[1]*turn, gemTilt: 62 + 26*Math.sin(p.swing + 1.9*turn) };
}

/** The texture array `tiles` of the shader: three sheets with the gems of the rings, three with those of the rim. `knobs`: the values of those in shader.js. */
export function createTiles(gl, knobs) {
  let sheets = sheetsOf(knobs.cut);
  gl.getExtension('EXT_color_buffer_float');
  // Without the small lights: so close, their images on the facets are round white blots.
  const values = /** @type {any} */ (valuesOf({ start: 'gems', changes: { sparkle: 0 } })), sprites = createSprites(gl), cell = createCell(gl, CELL), tiles = gl.createTexture(), from = gl.createFramebuffer();
  sprites.setLight('all', environment(values)); sprites.setLight('smooth', smoothed(values));
  sprites.prepare([...new Set(COLOURS.flatMap(c => [...c.main, ...c.next, c.accent]))].map(m => ({ ...MATERIALS[m], ...GEM_CUT[m] })));
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tiles);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 11, gl.RGBA16F, TILE, TILE, sheets.length);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const stonesOf = gems => sceneOf(gems, gems.map(p => p.look), values);
  function* painting(m, time) {
    const gems = sheets[m].map(p => posed(p, time));
    yield* cell.composing(stonesOf(gems), sprites, { passes: 4, detail: 1, solidity: values.solidity });
    gl.bindFramebuffer(gl.FRAMEBUFFER, from);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cell.texture, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tiles);
    gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, m, (CELL - TILE)/2, (CELL - TILE)/2, TILE, TILE);
  }
  const paint = (m, time) => { for (const _ of painting(m, time)); };
  const finish = () => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, tiles); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); };
  let next = -1;   // the sheet that is painted next; all of them the first time
  return {
    tiles,
    /** Takes other values. After another cut all sheets have to be painted again: by opening(), or at the next update(). */
    set(to) {
      if (to.cut !== knobs.cut) { sheets = sheetsOf(to.cut); next = -1; }
      knobs = to;
    },
    /** The first update(), in parts, for stepper(). */
    *opening(time) {
      const all = sheets.flatMap(sheet => stonesOf(sheet.map(p => posed(p, time))));
      for (;;) {
        const ready = all.filter(s => sprites.ready(s.params)).length;
        if (ready === all.length) break;
        yield { done: 0.5 * ready / all.length, idle: true };
      }
      let drawn = 0;
      for (let m = 0; m < sheets.length; m++) for (const _ of painting(m, time)) yield { done: 0.5 + 0.5 * drawn++ / all.length };
      next = 0;
      finish();
    },
    /** Paints the gems as they lie at `time`. With `whole` unset only one of the sheets, each in its turn: all of them take too long for one frame. */
    update(time, whole) {
      if (whole || next < 0) for (let m = 0; m < sheets.length; m++) paint(m, time);
      else paint(next, time);
      next = (next + 1) % sheets.length;
      finish();
    }
  };
}

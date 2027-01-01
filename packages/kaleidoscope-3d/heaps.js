// The pieces of the retro kaleidoscope, drawn on sheets from which the walls are folded together.
import { rng } from '../chamber/chamber.js';
import { createPieces, pieceHalf } from '../kaleidoscope/pieces.js';

// A heap fills the square of half side H in the middle of the cell, so that its opposite sides fit together.
// TILE: pixels of a sheet, CELL: of the cell it is drawn in.
const TILE = 1536, CELL = 2328, H = TILE/CELL, LAYERS = 12, SHEETS = 6, LEVELS = 11;
const SOLID = 0.35;   // the depth of the shadows in the heaps
// On the page the sheets are painted over several frames: how many pixels of pieces go into one. More makes the pieces tumble more smoothly, but takes time from the walls.
const BUDGET = 5e6;
// What it takes to bring a finished sheet to the walls, in such pixels.
const FINISH = 1e6;
/** After how many balls the pieces in a ball become others, in the walls that `scene` in the shader counts. */
export const LASTS = 7;
// For each heap its main hue, the one beside it, and a rare accent, as numbers of HUES. painted() in shader.js counts on them.
const MOODS = [[0, 1, 2], [5, 4, 6], [7, 6, 5], [3, 2, 4]];
function heap(mood) {
  const R = rng(4021 + 97*mood), from = (a, b) => a + (b - a)*R(), [main, next, accent] = MOODS[mood], out = [];
  const hue = () => { const e = R(); return e < 0.08 ? accent : e < 0.56 ? main : next; };
  // Smooth waves: the pieces gather where they are high, and leave gaps where they are low.
  const waves = Array.from({ length: 7 }, () => [Math.round(from(-2.5, 2.5)), Math.round(from(-2.5, 2.5)), from(0, 2*Math.PI)]).filter(w => w[0] || w[1]);
  const thick = (x, y) => waves.reduce((sum, [a, b, c]) => sum + Math.sin(Math.PI/H*(a*x + b*y) + c), 0)/Math.sqrt(waves.length);
  const put = (count, kind, small, large) => {
    for (let i = 0, tries = 0; i < count && tries < 9999; tries++) {
      const x = from(-H, H), y = from(-H, H);
      if (thick(x, y) < from(0.45, 0.7)) continue;
      const sheet = kind === 'cellophane' || kind === 'coated', color = hue();
      out.push({ kind, seed: Math.floor(R()*1e6), hue: (kind === 'rods' || kind === 'cord') && color < 2 ? 2 : color, x, y, r: from(small, large), layer: Math.floor(R()*LAYERS),
        yaw: from(0, 360), roll: from(0, 360), tilt: sheet ? 90 + from(-65, 65) : from(0, 180) });
      i++;
    }
  };
  put(28, 'cellophane', 0.11, 0.17); put(16, 'coated', 0.09, 0.14); put(12, 'rods', 0.10, 0.15); put(3, 'cord', 0.13, 0.17); put(290, 'tiny', 0.021, 0.034);
  for (const p of out) {
    // Pieces close together tumble at nearly the same time.
    p.late = 0.45*Math.sin(Math.PI/H*(p.x + p.y) + mood) + 0.3*Math.sin(Math.PI/H*(2*p.x - p.y) + 2*mood) + from(0, 0.35);
    p.spin = [from(-130, 130), from(-150, 150), from(-90, 90)];
    p.key = Math.floor(R()*1e6);
  }
  return out.sort((a, b) => a.layer - b.layer);
}
const FULL = [...MOODS.keys()].map(heap);
const near = (pieces, x, y) => pieces.reduce((sum, p) => { const w = d => d - 2*H*Math.round(d/(2*H)); return sum + Math.exp(-(w(p.x - x)**2 + w(p.y - y)**2)/0.026)*(p.kind === 'tiny' ? 1 : 4); }, 0);
// Pieces are taken out only where it is too crowded: no place keeps more than CAP times what the fullest place had.
const CAP = 0.34;
// The same for the beads alone, since many small beads together hide the pattern.
const BEADS = 0.14;
const capped = pieces => {
  const tiny = list => list.filter(p => p.kind === 'tiny');
  const most = CAP*Math.max(...pieces.map(p => near(pieces, p.x, p.y))), mostBeads = BEADS*Math.max(...pieces.map(p => near(tiny(pieces), p.x, p.y))), kept = [];
  for (const p of [...pieces].sort((a, b) => a.key - b.key)) if (near(kept, p.x, p.y) + (p.kind === 'tiny' ? 1 : 4) <= most && (p.kind !== 'tiny' || near(tiny(kept), p.x, p.y) + 1 <= mostBeads)) kept.push(p);
  return pieces.filter(p => kept.includes(p));
};
const HEAPS = FULL.map(capped);
// All flat pieces are of the kind that the knob in shader.js has; as beads they are half as large.
const ofKind = (pieces, kind) => pieces.map(p => kind === 'mixed' || p.kind !== 'cellophane' && p.kind !== 'coated' ? p : kind === 'tiny' ? { ...p, kind, r: 0.5*p.r, tilt: 35 } : { ...p, kind });
/** The three richest places of each heap, far from each other, in cells of the pattern: counted before the pieces were taken out. */
export const CORES = FULL.flatMap(pieces => {
  const wrap = d => d - 2*H*Math.round(d/(2*H)), found = [], spots = [];
  for (let i = 0; i < 48; i++) for (let j = 0; j < 48; j++) {
    const x = H*(2*(i + 0.5)/48 - 1), y = H*(2*(j + 0.5)/48 - 1);
    spots.push({ x, y, rich: pieces.reduce((sum, p) => sum + Math.exp(-(wrap(p.x - x)**2 + wrap(p.y - y)**2)/0.026)*(p.kind === 'tiny' ? 1 : 4), 0) });
  }
  for (const spot of spots.sort((a, b) => b.rich - a.rich)) if (found.length < 3 && found.every(f => Math.hypot(wrap(f.x - spot.x), wrap(f.y - spot.y)) > 0.36)) found.push(spot);
  return found.map(f => [1.5*(f.x/H + 1), 1.5*(f.y/H + 1)]);
});
// Where a piece is at a time and how it lies. It tumbles every EVERY seconds and rests in between.
const EVERY = 3.4, SHIFT = 0.055;
const chance = n => { const v = Math.sin(n*12.9898)*43758.5453; return v - Math.floor(v); };
function posed(p, time) {
  const n = time/EVERY + 10 + p.late, k = Math.floor(n), f = Math.min(1, (n - k)/0.55), e = f*f*(3 - 2*f), turn = k + e;
  const spot = j => { const a = 2*Math.PI*chance(p.key + j), r = SHIFT*Math.sqrt(chance(p.key + j + 0.5)); return [r*Math.cos(a), r*Math.sin(a)]; };
  const [a, b] = [spot(k), spot(k + 1)], move = p.still ? 0.12 : 1;
  const sheet = p.kind === 'cellophane' || p.kind === 'coated', tilt = p.tilt + p.spin[1]*turn;
  return { ...p, x: p.x + move*(a[0] + (b[0] - a[0])*e), y: p.y + move*(a[1] + (b[1] - a[1])*e),
    yaw: p.yaw + p.spin[0]*turn, roll: p.roll + p.spin[2]*turn, tilt: sheet ? 90 + (p.lean ?? 65)*Math.sin(tilt*Math.PI/180) : tilt };
}
// The bundles on the rim of the opening: four kinds in each of the four moods. x points away from the opening.
const BUNDLES = [
  [['cellophane', 0.02, 0, 0.125], ['tiny', -0.075, 0.035, 0.038], ['tiny', -0.055, -0.045, 0.032]],
  [['coated', 0.05, 0.045, 0.080], ['coated', 0.03, -0.04, 0.085], ['tiny', -0.085, 0.0, 0.030]],
  [['coated', 0.0, 0.0, 0.115], ['cellophane', 0.06, 0.03, 0.075], ['tiny', -0.08, -0.03, 0.036]],
  [['cellophane', 0.04, -0.02, 0.10], ['coated', -0.01, 0.04, 0.070], ['tiny', -0.07, 0.05, 0.030], ['tiny', 0.03, 0.07, 0.034]],
];
// The bundles of the rings: a chain of cellophane, a leaf, a ring of beads, a fan of flakes.
const STRUTS = [
  [['cellophane', -0.060, 0.02, 0.100], ['coated', 0.0, 0.05, 0.090], ['cellophane', 0.065, 0.02, 0.095], ['tiny', -0.035, 0.080, 0.022], ['tiny', 0.035, 0.095, 0.022], ['tiny', -0.120, 0.02, 0.020], ['tiny', 0.120, 0.03, 0.020]],
  [['cellophane', -0.02, 0.0, 0.140], ['coated', 0.07, 0.0, 0.085], ['tiny', -0.125, 0.012, 0.024], ['tiny', -0.05, 0.095, 0.022], ['tiny', -0.05, -0.095, 0.022]],
  [['coated', 0.0, 0.0, 0.110], ['cellophane', 0.05, 0.04, 0.095], ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => ['tiny', 0.115*Math.cos((i + 0.5)*Math.PI/4), 0.115*Math.sin((i + 0.5)*Math.PI/4), 0.022])],
  [['coated', 0.035, -0.080, 0.080], ['cellophane', 0.055, 0.0, 0.105], ['coated', 0.035, 0.080, 0.080], ['tiny', -0.065, 0.012, 0.024], ['tiny', -0.105, 0.012, 0.022], ['tiny', -0.140, 0.010, 0.019]],
];
// lean: how far the flat pieces lean away from the front, in degrees
/** @type {(bundles?: any[], from_?: number, lean?: number) => any[]} */
const rim = (bundles = BUNDLES, from_ = 911, lean = 65) => MOODS.flatMap(([main, next, accent], m) => bundles.flatMap((bundle, i) => bundle.map(([kind, x, y, r], j) => {
  const R = rng(from_ + 100*m + 10*i + j), from = (a, b) => a + (b - a)*R(), hue = (bundles === BUNDLES ? [main, next, main, accent] : [main, accent, main, next])[(i + j) % 4];
  return { kind, seed: 8*Math.floor(R()*9999) + 3, hue: kind === 'rods' && hue < 2 ? 2 : hue, x: H*((i + 0.5)/2 - 1) + x, y: H*((m + 0.5)/2 - 1) + y, r, layer: j,
    yaw: from(0, 360), roll: from(0, 360), tilt: kind === 'tiny' ? from(10, 60) : from(0, 360), still: true, lean, late: from(0, 1), key: 77*m + 7*i + j, spin: [from(-60, 60), from(-70, 70), from(-40, 40)] };
}))).sort((a, b) => a.layer - b.layer);
// The longest that a sheet takes to pass into the next painting, in milliseconds.
const LONGEST = 400;
// Draws a level of a texture over the bound framebuffer, by `share`.
function createFade(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1), 0, 1); }`], [gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
uniform highp sampler2D uFrom;
uniform int uLevel;
out vec4 color;
void main() { color = texelFetch(uFrom, ivec2(gl_FragCoord.xy), uLevel); }`]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  const [from, at] = ['uFrom', 'uLevel'].map(name => gl.getUniformLocation(program, name)), corners = gl.createVertexArray();
  return (texture, level, share) => {
    gl.useProgram(program); gl.bindVertexArray(corners);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(from, 0); gl.uniform1i(at, level);
    if (share < 1) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, share); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); } else gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

/**
 * How much each of the four moods counts at a moment of the trip, which is what createTrip().at() tells: the wall that the camera comes to next fills most
 * of the picture, and those behind it lie ever deeper in the haze. moodAt() in shader.js tells which mood a wall has.
 */
export function weightsOf({ inside, uniforms: { uBase: [base], BALL: [ball] } }) {
  const weights = [0, 0, 0, 0], add = (mood, weight) => { weights[mood % 4] += weight; };
  // The numbers of the balls inside the ball go up by three from its way in to its way out.
  const inBall = weight => { for (let i = 0; i < 4; i++) add(Math.floor((base + ball + i)/LASTS), weight/4); };
  if (inside) inBall(8);
  // The two walls before a ball are left out.
  else if (ball > 0 && ball <= 3) inBall(4);
  for (const [i, weight] of [4, 2, 1, 1].entries()) add(base + (inside ? ball : 0) + 1 + i, inside ? weight/8 : weight);
  return weights;
}
/** The texture array `tiles` of the shader: a sheet for each of the four heaps, one with the bundles of the rim, one with those of the rings. `values`: of the knobs in shader.js. */
export function createTiles(gl, values) {
  gl.getExtension('EXT_color_buffer_float');
  const flat = (size = CELL, levels = 1) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, size, size);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return tex;
  };
  const target = (texs, level = 0) => {
    const fb = gl.createFramebuffer(), spots = texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    texs.forEach((tex, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, spots[i], gl.TEXTURE_2D, tex, level));
    gl.drawBuffers(spots);
    return fb;
  };
  // Stripes of light on the plate: against plain white the glass would have nothing to bend, and look flat.
  const lightUp = (fb, period, dark) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.enable(gl.SCISSOR_TEST);
    for (let x = 0; x < CELL; x += 3) {
      const k = 1 - dark*(0.5 - 0.5*Math.cos(2*Math.PI*x/CELL*Math.round(2/period)));
      gl.scissor(x, 0, 3, CELL); gl.clearColor(1.05*k, 1.03*k, 0.99*k, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.SCISSOR_TEST);
  };
  const clear = (fb, ...c) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT); };
  // own: the pieces alone. over: on the striped plate, for glass to show. even: on a plain one, for sheets. behind, evenBehind: those two without the layer being drawn.
  const [own, over, behind, back, even, evenBehind, striped] = Array.from({ length: 7 }, () => flat()), [ownTo, overTo, backTo, evenTo, stripedTo] = [own, over, back, even, striped].map(tex => target([tex]));
  // Sheets look the same in all three pictures, glass in the first two.
  const forSheets = target([own, over, even]), forGlass = target([own, over]);
  // The sheets as last painted, each with its mipmaps: made in the array, those of all sheets would have to be made anew.
  const done = Array.from({ length: SHEETS }, () => flat(TILE, LEVELS));
  const tiles = gl.createTexture(), pieces = createPieces(gl), fade = createFade(gl);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tiles);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, LEVELS, gl.RGBA16F, TILE, TILE, SHEETS);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const tilesTo = done.map((_, sheet) => Array.from({ length: LEVELS }, (_, level) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tiles, level, sheet);
    return fb;
  }));
  gl.viewport(0, 0, CELL, CELL);
  gl.disable(gl.BLEND);
  clear(backTo, 0.95, 0.93, 0.89, 1); lightUp(stripedTo, 0.07, 0.55);
  let heaps, garland, struts;
  const fill = () => {
    const { kind, size } = values;
    heaps = HEAPS.map(pieces => ofKind(pieces, kind).map(p => ({ ...p, r: p.r*size })));
    garland = ofKind(rim(), kind); struts = ofKind(rim(STRUTS, 5077, 32), kind);
  };
  fill();
  const copy = (fb, tex, box) => { const [x, y, right, top] = box; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindTexture(gl.TEXTURE_2D, tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, x, y, right - x, top - y); };
  const ALL = [0, 0, CELL, CELL], pixel = (v, way = 0) => Math.min(CELL, Math.max(0, Math.round((v + 1)*CELL/2) + 2*way));
  // The bundles of a mood are one row of their sheets, and lie well inside it.
  const rowOf = mood => [pixel(-H), pixel(H*(mood/2 - 1)), pixel(H), pixel(H*((mood + 1)/2 - 1))], inRow = (p, mood) => Math.floor((p.y/H + 1)*2) === mood;
  let spent = 0;
  // Paints what a mood has on a sheet, and stops wherever `budget` is spent.
  function* paint(sheet, mood, time, budget) {
    const list = (sheet === 5 ? struts : sheet === 4 ? garland : heaps[mood]).filter(p => sheet < 4 || inRow(p, mood)), area = sheet < 4 ? ALL : rowOf(mood), solidity = sheet < 4 ? SOLID : 0;
    gl.enable(gl.SCISSOR_TEST); gl.scissor(area[0], area[1], area[2] - area[0], area[3] - area[1]);
    clear(ownTo, 0, 0, 0, 0); clear(evenTo, 0.95, 0.93, 0.89, 1); copy(stripedTo, over, area);
    gl.disable(gl.SCISSOR_TEST);
    let layer = -1, changed = [area];   // changed: the squares that the layer before has painted on
    for (const piece of list.map(p => posed(p, time))) {
      if (piece.layer !== layer) {
        layer = piece.layer;
        for (const box of changed) { copy(overTo, behind, box); copy(evenTo, evenBehind, box); }
        changed = [];
      }
      for (const dx of [-2*H, 0, 2*H]) for (const dy of [-2*H, 0, 2*H]) {
        const x = piece.x + dx, y = piece.y + dy;
        if (sheet >= 4 && (dx || dy) || Math.max(Math.abs(x), Math.abs(y)) > H + 1.4*piece.r + 0.05) continue;
        const flatPiece = piece.kind === 'cellophane' || piece.kind === 'coated', half = pieceHalf(piece.r, solidity, CELL);
        const box = [pixel(x - half, -1), pixel(y - half, -1), pixel(x + half, 1), pixel(y + half, 1)];
        const cost = (piece.kind === 'coated' ? 2 : 1)*(half*CELL)**2;   // flakes take about twice as long
        if (spent > 0 && spent + cost > budget) { yield; gl.viewport(0, 0, CELL, CELL); gl.disable(gl.BLEND); }
        spent += cost;
        if (box[2] > box[0] && box[3] > box[1]) changed.push(box);
        for (const fb of flatPiece ? [forSheets] : [forGlass, evenTo]) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
          pieces.draw({ ...piece, x, y }, { behind: flatPiece || fb === evenTo ? evenBehind : behind, back, size: CELL, front: 0.15, solidity, side: flatPiece ? 2 : 1, sides: undefined });
        }
      }
    }
    const [x, y, right, top] = area.map(v => Math.min(TILE, Math.max(0, v - (CELL - TILE)/2)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, ownTo);
    gl.bindTexture(gl.TEXTURE_2D, done[sheet]);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, x + (CELL - TILE)/2, y + (CELL - TILE)/2, right - x, top - y);
    gl.generateMipmap(gl.TEXTURE_2D);
    spent += FINISH;
  }
  // All that the walls of a mood show.
  function* renew(mood, time, budget) { for (const sheet of [mood, 4, 5]) yield* paint(sheet, mood, time, budget); }
  // Brings a sheet of the array by `share` of the way to how it was last painted.
  const show = (sheet, share) => tilesTo[sheet].forEach((fb, level) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, TILE >> level, TILE >> level); fade(done[sheet], level, share); });

  pieces.prepare();
  // painted: the moment that a mood was last painted for. since: when that was finished. until: when a sheet has to look as it was last painted. turn: grows by the weights, and whose is largest is next.
  const painted = MOODS.map(() => NaN), since = MOODS.map(() => 0), until = Array(SHEETS).fill(0), turn = MOODS.map(() => 0);
  let job = null, last = 0;
  return {
    tiles,
    /** Takes other values. When they change the pieces, everything has to be painted again: by opening(), or at the next update(). */
    set(to) {
      const same = ['kind', 'size'].every(id => to[id] === values[id]);
      values = to;
      if (same) return;
      fill(); painted.fill(NaN); job = null;
    },
    /** The first update(), in parts, for stepper(). */
    *opening(time) {
      const all = [...heaps.flat(), ...garland, ...struts];
      for (;;) {
        const ready = all.filter(pieces.ready).length;
        if (ready === all.length) break;
        yield { done: 0.5 * ready / all.length, idle: true };
      }
      for (const mood of MOODS.keys()) {
        spent = 0;
        for (const _ of renew(mood, time, BUDGET)) { spent = 0; yield { done: 0.5 + 0.5 * mood / MOODS.length }; gl.viewport(0, 0, CELL, CELL); gl.disable(gl.BLEND); }
        painted[mood] = time;
      }
      for (let sheet = 0; sheet < SHEETS; sheet++) show(sheet, 1);
      last = performance.now();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.BLEND);
    },
    /**
     * Paints the pieces as they lie at `time`. With `whole` unset only as much as fits in a frame: `at`, the moment of the trip, tells which moods are painted
     * most often, and in between the sheets pass from each painting into the next.
     */
    update(time, whole, at) {
      gl.viewport(0, 0, CELL, CELL);
      gl.disable(gl.BLEND);
      if (whole || painted.some(Number.isNaN)) {
        for (const mood of MOODS.keys()) { renew(mood, time, Infinity).next(); painted[mood] = time; }
        for (let sheet = 0; sheet < SHEETS; sheet++) show(sheet, 1);
        job = null; last = 0;
      } else {
        const now = performance.now(), weights = weightsOf(at);
        spent = 0;
        while (spent < BUDGET) {
          // Once the trip has stopped and everything is painted, there is nothing left to do.
          const due = [...MOODS.keys()].filter(mood => weights[mood] > 0 && painted[mood] !== time);
          if (!job && !due.length) break;
          if (!job) {
            for (const mood of due) turn[mood] += weights[mood];
            const mood = due.reduce((a, b) => (turn[b] > turn[a] ? b : a));
            turn[mood] -= due.reduce((sum, m) => sum + weights[m], 0);
            job = { mood, time, work: renew(mood, time, BUDGET) };
          }
          if (!job.work.next().done) break;
          // The next painting will take about as long as this one did.
          const { mood } = job, wait = Math.min(LONGEST, now - since[mood]);
          painted[mood] = job.time; since[mood] = now; job = null;
          for (const sheet of [mood, 4, 5]) until[sheet] = now + wait;
        }
        const step = now - last;
        until.forEach((end, sheet) => { if (end > last) show(sheet, Math.min(1, step/Math.max(step, end - last))); });
        last = now;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.BLEND);
    }
  };
}

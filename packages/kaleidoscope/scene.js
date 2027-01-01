// What is inside the tube (cell coordinates: tube radius 1, +y up). The vessel moves the stones;
// this module says how many there are and how large, what each stone is and how it is drawn.
// A stone is the same whatever the number of stones, so moving a knob does not reshuffle the picture.
import { GEM_CUT, MATERIALS } from '../gem/gem-renderer.js';
import { rng } from '../chamber/chamber.js';
import { ASKEW_REACH, inView } from '../mirror/mirror.js';
import { bendOf, reachHalf, seesOf } from './cell.js';
import { HUES, KINDS, pieceBody, TINY } from './pieces.js';

export const SEED = 1;
/** Colours of the glass: red, blue, green, amber, violet, cyan, pink, and nearly clear, the only one that shows all the colours of dispersion. */
export const PALETTE = Object.freeze(['#ff2338', '#2f62ff', '#1cf078', '#ffa81c', '#a83cff', '#20c8ec', '#ff4aa8', '#f4f8ff']);
/**
 * The glass in the core's terms, in every colour: refraction, dispersion and the depth of the colour.
 * @type {Readonly<import('../gem/gem-renderer.js').SomeParams & { label?: string }>}
 */
export const GLASS = Object.freeze({ ior: 1.52, disp: 0.013, dens: 2.5 });
/**
 * The gems' materials. The order decides which stones get which, and so the colours that come together: with jade, amber and the opals
 * strewn among the others the picture shows more hues at a time than with them in a row. As the gems sink at their own speeds, it also decides
 * how evenly the oil wand is filled: some orders leave it sparse for seconds.
 */
export const GEMS = Object.freeze(['ruby', 'sapphire', 'jade', 'emerald', 'amethyst', 'citrine', 'blackOpal', 'garnet', 'topaz', 'aquamarine', 'opal', 'tourmaline', 'peridot', 'diamond', 'zircon', 'amber', 'sphalerite', 'demantoid', 'phosphophyllite']);
/** Their densities (g/cm³), which decide how fast they sink in oil. */
const DENSITY = Object.freeze({ ruby: 4, sapphire: 4, emerald: 2.72, amethyst: 2.65, citrine: 2.65, garnet: 3.9, topaz: 3.53, aquamarine: 2.72, tourmaline: 3.06, peridot: 3.34, diamond: 3.52, zircon: 4.65, sphalerite: 4.05, demantoid: 3.84, phosphophyllite: 3.1, jade: 3.34, amber: 1.08, opal: 2.15, blackOpal: 2.15 });
/** The same of plain glass and of the oil. */
const PLAIN = 2.5, OIL = 0.95;
/**
 * How fast a gem sinks in oil, as `sink` of a chamber's body. Opals and amber go as fast as amethyst, the next lightest: amber by its own density
 * would hang in the oil for many minutes, and the wand is not tipped over while a stone is in view.
 */
const gemSink = material => (Math.max(DENSITY[material], DENSITY.amethyst) - OIL) / (PLAIN - OIL);
/** The share of the glass that is faceted beads instead of flat shards: shards alone look like cut paper and hardly part colours. */
const BEADS = 1 / 2;
/** How many shapes the shards have. Each is kept ready to draw (see sprites.js); in other colours, sizes and turns nobody tells them apart. */
export const SHARDS = 12;
/**
 * What the opals have here instead of their usual params: the light is one of many small lamps, and the stones are small. They show their play of
 * colour more strongly than real ones.
 */
const OPALS = Object.freeze({ opal: { opal: 1, flakes: 'fineSmall', exp: 0.75 }, blackOpal: { opal: 1, flakes: 'flameSmall', milk: 2, dens: 3 } });
/** Whether a stone, by its look, is one of them. */
export const isOpal = look => Object.hasOwn(OPALS, look.material ?? '');
/** How often the light is followed inside a stone. The core's 20 take twice as long to draw and differ by less than 1 of 255 on average. */
const BOUNCES = 10;
const CUTS = ['brilliant', 'step', 'brilliant', 'octa'];
/** Whether a gem is only ever cut as a cabochon: one that is not clear shows nothing through facets. */
export const round = material => GEM_CUT[material]?.cut === 'cabochon';
/** Whether a gem is so deep in colour that it is only ever cut as a brilliant: in the larger facets of the other cuts it looks black. */
export const deep = material => material === 'garnet';
/** Stone i's look, a gem's, as a gem of another material. */
export const recut = (look, material, i) => ({ ...look, material, cut: round(material) ? 'cabochon' : deep(material) ? 'brilliant' : look.cut === 'cabochon' ? CUTS[i % CUTS.length] : look.cut });

const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const between = (a, b, k) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * k).toString(16).padStart(2, '0')).join('');
/** The material that is the share `k` of the way from one to another, both of them clear. */
function blend(from, to, k) {
  const [a, b] = [from, to].map(m => ({ fluor: 0, color2: MATERIALS[m].color, ...MATERIALS[m] })), mean = key => a[key] + (b[key] - a[key]) * k;
  return { ior: mean('ior'), disp: mean('disp'), dens: mean('dens'), fluor: mean('fluor'), color: between(a.color, b.color, k), color2: between(a.color2, b.color2, k) };
}

// Stone i's place in a sequence spread evenly over [0, 1) at any length, unlike random numbers, whose means and shares wander.
// Each property has a step of its own, so that none goes with another.
const GOLDEN = 0.6180339887498949, SILVER = 0.41421356237309515, THEODORUS = 0.7320508075688772;
// One for each of the KINDS: the roots of primes, of which none follows from the others.
const STEPS = [7, 11, 13, 17].map(p => Math.sqrt(p) % 1);
const spread = (i, step) => (0.5 + i * step) % 1;

/** The glass of a traditional kaleidoscope in each of the HUES. */
const OLD_GLASS = Object.freeze(['#e02020', '#ff7a18', '#ffd21c', '#1fae4e', '#25c3d8', '#2456e0', '#7a34d8', '#ec3f9c']);
/** The shares of its KINDS; the rest is glass. */
const SHARES = Object.freeze({ cellophane: 0.44, coated: 0.24, rods: 0.16, cord: 0.05 });
/** How much longer its slender pieces are than the others are wide. At the same size they would hardly show. */
const LONG = Object.freeze({ rods: 1.75, cord: 1.7 });
/** A look of such a kaleidoscope in another hue. */
export const dyed = (look, hue) => ({ ...look, hue, ...(look.kind === 'glass' && { color: OLD_GLASS[hue] }) });

/** At variation 1 the radii run from (1 − SWING) to (1 + SWING) times their mean; to 0 would make stones too small to see. */
const SWING = 0.8;
/** The small bits' mean radius and how much they differ: large enough to show the holes. Stone size leaves them alone, since a seed bead is as large beside any glass. */
export const BIT = Object.freeze({ size: 0.05, variation: 0.4 });
// By their size the bits would hang in the oil for minutes; they go about half as fast as glass of a radius of 0.19.
const BIT_SINK = 0.5 * (0.19 / BIT.size) ** 2;
/**
 * The gems behind the others, in oil only behind whole ones. The mirrors cut them and join them into the pattern that fills the dark between those in front. `light` is how
 * bright they are beside those: at nearly the same brightness the front ones are lost among them.
 */
export const BACKDROP = Object.freeze({
  wand: Object.freeze({ size: 0.15, variation: 0.4, density: 0.97, light: 0.35 }),
  dry: Object.freeze({ size: 0.28, variation: 0.4, density: 0.97, light: 0.2 }),
});
// Density 1 would take infinitely many stones.
const FULL = 0.995;

/** The stones' radii: evenly spread around `size`, as many as cover the share `density` of a plane when they are strewn over it. */
export function stoneRadii({ density, size, variation }) {
  const swing = SWING * variation, square = size * size * (1 + swing * swing / 3);
  const count = Math.round(-Math.log(1 - Math.min(density, FULL)) / square);
  return Array.from({ length: count }, (_, i) => size * (1 + swing * (2 * spread(i, GOLDEN) - 1)));
}

/**
 * What each stone of the chamber is, by its index: `{ kind: 'gem', material, cut }` or `{ kind: 'glass', color, cut, shardSeed }`, glass by the share `glass`. A gem of a BACKDROP also has `back`, its `light`.
 * With `retro` they are a traditional mixture, each stone with the number of its `hue`: the KINDS as `{ kind, seed, hue }`, where `seed` is the stone's own, and as much of the rest as `glass` says glass that is also `old`.
 * Raising the share only turns more stones into glass, and a stone keeps its colour and shape whenever it is of a kind.
 */
export function stoneLooks({ seed, stones, glass, retro = 0 }) {
  const R = rng(seed ^ 0x5bd1e995), from = R(), first = R(), kindOf = kinds(seed);
  return Array.from({ length: stones }, (_, i) => {
    // The same draws for every kind, so a stone does not depend on the others'. The stones of a layer follow each other, and so take all the colours.
    const color = (first + spread(i, THEODORUS)) % 1, cut = R(), shard = R();
    const material = GEMS[Math.floor(color * GEMS.length)], kind = retro > 0 && kindOf(i), hue = Math.floor(color * HUES.length);
    if (kind) return { kind, seed: 1 + Math.floor(shard * 1e6), hue };
    return (from + spread(i, SILVER)) % 1 < glass
      ? retro > 0 ? dyed({ kind: 'glass', cut: cut < BEADS ? 'octa' : 'shard', shardSeed: 1 + Math.floor(shard * SHARDS), old: true }, hue) : { kind: 'glass', color: PALETTE[Math.floor(color * PALETTE.length)], cut: cut < BEADS ? 'octa' : 'shard', shardSeed: 1 + Math.floor(shard * SHARDS) }
      : { kind: 'gem', material, cut: round(material) ? 'cabochon' : deep(material) ? 'brilliant' : CUTS[Math.floor(cut * CUTS.length)] };
  });
}

// The kind of piece stone i is, if any. The kinds choose one after another among the stones that are left, each by a sequence of its own. If the
// shares were laid end to end along one sequence instead, a change of the first would shift all the others, and most of the stones would change.
function kinds(seed) {
  const R = rng(seed ^ 0x215f37cc), first = KINDS.map(() => R());
  const share = KINDS.map(k => SHARES[k]), rest = Math.max(0, 1 - share.reduce((a, v) => a + v, 0));
  // Of the stones the kinds before k have left, the part that k takes.
  const part = share.map((v, k) => v / share.slice(k).reduceRight((a, w) => a + w, rest));
  return i => KINDS.find((_, k) => (first[k] + spread(i, STEPS[k])) % 1 < part[k]);
}

/**
 * The body of a stone, by its look, in a vessel full of oil.
 * @param {{ kind: string, material?: string, seed?: number }} look
 */
export const bodyOf = ({ kind, material, seed }) => kind === TINY ? { ...pieceBody(kind, seed), sink: BIT_SINK } : KINDS.includes(kind) ? pieceBody(kind, seed) : kind === 'gem' ? { sink: gemSink(material), whole: true } : {};

/** What fills the vessel at the knobs' `values` (`bits` is the small bits' mean radius where the vessel's unit is not the tube's, `backdrop` one of the BACKDROP, if there is to be one): its `radii` and `bodies`, and the stones' `looks`. */
export function contentsOf(values, seed = SEED) {
  const bits = stoneRadii({ density: values.small ?? 0, size: values.bits ?? BIT.size, variation: BIT.variation }), plain = stoneRadii(values);
  const front = stoneLooks({ ...values, seed, stones: plain.length }), stones = plain.map((r, i) => r * (LONG[front[i].kind] ?? 1));
  // The share of it that the gems have among the stones, since glass needs the light from behind. The last ones go, so the others stay the same stones.
  const all = values.backdrop ? stoneRadii(values.backdrop) : [], share = front.filter(l => l.kind === 'gem').length / Math.max(1, front.length);
  const backs = all.slice(0, Math.round(share * all.length)), behind = stoneLooks({ seed: seed ^ 0x2545f491, stones: backs.length, glass: 0 }).map(l => ({ ...l, back: values.backdrop.light }));
  // They go as fast as the whole gems, or the large ones would be through long before the small.
  const slow = (values.size / (values.backdrop?.size ?? 1)) ** 2, back = l => ({ sink: gemSink(l.material) * slow, back: true });
  // The bits come last, so they leave the stones as they are. A bit's own seed goes by its place among all, so more stones do not change the other bits.
  const own = i => 1 + (Math.imul(seed ^ (i + 1), 0x9e3779b1) >>> 0) % 1e6;
  const radii = [...stones, ...backs, ...bits];
  const looks = [...front, ...behind, ...bits.map((_, i) => ({ kind: TINY, seed: own(stones.length + i), hue: own(stones.length + i) % HUES.length }))];
  return { radii, looks, bodies: looks.map(l => 'back' in l ? back(l) : bodyOf(l)) };
}

/**
 * Core params of a stone at a chamber pose: a cut gem, or a shard or bead of `GLASS` in the
 * stone's colour. A gem that has the material `from` turns into its own, by the share `turned`. Still (the pose sets the orientation), on a transparent background, lit by the environment the page
 * gives the renderer (`light.js`).
 * `boost` exaggerates the material of every stone: the refraction `ior − 1` and the dispersion `disp` are
 * multiplied by `boost.ior` and `boost.disp` (1 keeps the physical values; the index never drops below 1).
 * `boost.depth` is how strongly glass colours the light (the core's `dens`).
 * @returns {import('../gem/gem-renderer.js').SomeParams}
 */
export function stoneParams(p, look, boost = { ior: 1, disp: 1, depth: GLASS.dens }) {
  const glass = look.kind === 'glass', { label, ...m } = glass ? GLASS : look.from ? blend(look.from, look.material, look.turned) : MATERIALS[look.material];
  const params = {
    // The gem's outline comes near the border of the image at pad 0; there is no glare that would need more room.
    ...m, env: 'custom', anim: 'none', bg: 'transparent', pad: 0.04, bounces: BOUNCES, yaw: p.yaw, tilt: glass ? p.tilt : p.gemTilt, roll: p.roll,
    ior: 1 + (m.ior - 1) * boost.ior, disp: m.disp * boost.disp,
    ...(glass ? { cut: look.cut, shardSeed: look.shardSeed, color: look.color, dens: boost.depth } : { cut: look.cut, hs: 0.8, exp: 1.2 }),
    // Such a stone hardly parts the colours and soon scatters the light away. Following each colour by itself, and as often as in a clear stone,
    // takes up to three times as long and changes the picture by 1 to 2 of 255 on average at most.
    ...(!glass && round(look.material) && { ...GEM_CUT[look.material], env: 'custom', exp: 1.2, spec: 1, bounces: BOUNCES / 2, ...OPALS[look.material] }),
  };
  // So dim, the light deep inside does not show, and following it would take the picture past a frame's time.
  return look.back ? { ...params, exp: params.exp * look.back, bounces: BOUNCES / 2 } : params;
}

/** How far (degrees) a thin sheet leans out of the picture's plane at most. */
const FLAT = 55;

/** The stones as the cell draws them, back to front: `{ x, y, r, layer, glass, old, params }` for each pose, and `{ x, y, r, layer, kind, seed, hue, yaw, tilt, roll }` for a piece.
 * A gem that has come to the front (`front` of its pose) lies in a layer before all others; on its way it is in both places, there with the `share` it has come.
 * A stone of which only a part is `shown` has that share in its own place. */
export function sceneOf(poses, looks, { iorX, dispX, depth }) {
  const boost = { ior: iorX, disp: dispX, depth };
  const drawn = (p, look) => {
    const { x, y, r, layer, yaw, tilt, roll } = p, { kind, cut, seed, hue, old } = look;
    // Thin sheets lie flat on each other, and lean far only while they tumble.
    const flat = kind === 'cellophane' || kind === 'coated';
    return cut ? { x, y, r, layer, glass: kind === 'glass', old, params: stoneParams(p, look, boost) }
      : { x, y, r, layer, kind, seed, hue, yaw, tilt: flat ? 90 + FLAT * Math.sin((p.gemTilt - 90) * Math.PI / 180) : tilt, roll };
  };
  const layers = 1 + poses.reduce((m, p) => Math.max(m, p.layer), 0);
  return poses.flatMap((p, i) => {
    const { front = 0, shown = 1 } = p, stone = drawn(p, looks[i]), at = (layer, more) => ({ shape: looks[i].cut ?? looks[i].kind, layer, stone: { ...stone, layer, ...more } });
    return [...(front < 1 && shown > 0 ? [at(p.layer, shown < 1 && { share: shown })] : []), ...(front > 0 ? [at(p.layer + layers, { share: front })] : [])];
  })
    // Stones of a layer do not overlap, so there the order is free: the renderer rebuilds its geometry only when the cut changes.
    .sort((a, b) => a.layer - b.layer || (a.shape < b.shape ? -1 : a.shape > b.shape ? 1 : 0))
    .map(({ stone }) => stone);
}

/**
 * The stones, back to front, that change what the mirrors show of a cell of `size` pixels, each with how far from what they show it matters, `within`.
 * A stone out of view counts too when glass of a layer in front of it bends the view there.
 */
export function seen(stones, { mirrors, n, solidity, retro = 0 }, size) {
  // The mirrors, and a stone that bends the view, read the cell between its pixels: from ones up to a pixel away along both axes.
  const kept = [], margin = 3 / size, reach = margin + (retro > 0 && mirrors === 3 ? ASKEW_REACH : 0);
  for (const s of stones.toReversed()) {
    const half = reachHalf(s, solidity, size);
    let beyond = reach;
    for (const { t, far, sees } of kept) if (t.layer !== s.layer && far > beyond && Math.max(Math.abs(t.x - s.x), Math.abs(t.y - s.y)) < half + sees) beyond = far;
    const bend = bendOf(s, solidity);
    if (inView(s.x, s.y, half + beyond, { mirrors, n })) kept.push({ t: { ...s, within: beyond }, far: beyond + (bend && bend + margin), sees: beyond + seesOf(s, solidity) });
  }
  return kept.map(k => k.t).reverse();
}

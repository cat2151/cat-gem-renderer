// The stones in the vessel the knobs ask for: the dry room or the oil wand, as large as what the mirrors show needs it.
// The page, picture() and the tests all make their stones here, so the same knobs give the same motion everywhere.
import { createDry } from '../chamber/dry.js';
import { createStream, streamArea } from '../chamber/stream.js';
import { createWand, WAND } from '../chamber/wand.js';
import { rng } from '../chamber/chamber.js';
import { fits, inView, shownBox } from '../mirror/mirror.js';
import { BACKDROP, BIT, contentsOf, deep, dyed, recut, round, SEED } from './scene.js';

/** The dry room by the number of mirrors. Three show more than the lower part of the tube, so they look into a wider room, below its middle: else no stone would reach the triangle's upper corners. */
const ROOMS = Object.freeze({ 2: { size: 1, down: 0 }, 3: { size: 1.8, down: 0.42 } });
/** Half the wand's width where the mirrors show more than the usual wand holds: the triangle, and the wedge at n = 2. */
const WIDE = 0.82;
/** How long (s) a gem takes to come to the front or go back. At once, it would pop up among the others while they fall; on its way it is seen through. */
const RISE = 0.15;
/** The part of a gem's radius that must be uncut. With all of it, the gems that rest against the wall would go to and fro at every tremble. */
const UNCUT = 0.98;
/**
 * The hues that come together, by their numbers in HUES of pieces.js: two neighbours, and a few stones of a third. `unseen` is the share of the stones
 * that an endless stream leaves out: red, orange and yellow are all so vivid that as many of them as of the others look crammed.
 */
export const MOODS = Object.freeze([{ main: [0, 1], accent: 2, unseen: 0.3 }, { main: [5, 4], accent: 6 }, { main: [7, 6], accent: 5 }, { main: [3, 2], accent: 4 }]);
/**
 * The same for the gems, in the order of the MOODS, so that small bits among them go along; a name that comes twice is taken twice as often.
 * The `rest` are colourless stones and a few of a contrasting colour: without them the picture looks like a single one. Garnet is among them, as a large one in the middle darkens the whole picture. There is no amber. It is not
 * clear, so it cannot change in view (see dye), and would stay behind as a brown lump among the blue.
 */
const GEM_MOODS = Object.freeze([
  { main: ['ruby', 'topaz', 'sphalerite', 'ruby', 'topaz', 'citrine', 'citrine'], rest: ['diamond', 'opal', 'diamond', 'tourmaline', 'garnet'] },
  { main: ['sapphire', 'aquamarine', 'zircon', 'sapphire', 'blackOpal'], rest: ['diamond', 'opal', 'diamond', 'amethyst'] },
  { main: ['amethyst', 'tourmaline'], rest: ['diamond', 'opal', 'diamond', 'sapphire'] },
  { main: ['emerald', 'peridot', 'demantoid', 'emerald', 'jade', 'phosphophyllite'], rest: ['diamond', 'opal', 'diamond', 'topaz'] },
]);
/** The share of the `rest`, and how long (s) a gem in view takes to turn into another: in front while it tumbles, and at the back, where they hardly do, wherever it lies. */
const REST = 0.17, TURNS = Object.freeze({ front: 0.5, back: 2 });
/** How long (s) a mood lasts, with gems, and in oil the time it needs to flow all through the view and a while more, the share of its accent, and from which speed (tube radii/s) on a stone in view takes the next one's hue: one that lies still never does. */
const MOOD = Object.freeze({ time: 6, gems: 8, oil: 20, flow: 13, accent: 0.05, tumble: 0.6 });
/** The slender pieces, which draw the pattern's lines. They are never red or orange: such lines stand out from all else. */
const LINES = Object.freeze(['rods', 'cord']);
const YELLOW = 2;
/** The stone size at which BIT is as large as it is. */
const RETRO_SIZE = 0.17;

/**
 * @param {Record<string, any>} values  all the knobs' and the `vessel`, as valuesOf() gives them
 * @param {number} first  which of the MOODS comes first
 * @returns  `poses()` and `angle()` as the vessel's own, and `looks` for the poses. Each pose also has `front`, 0..1: how far
 *   the stone has come before all the others. Gems that no mirror cuts do, but for those of the backdrop; the cut ones, which the mirrors join into other shapes, are left to fill the gaps. `set(values)` follows the knobs: the stones stay, unless
 *   another vessel or another size of it is needed; then they start afresh. With `mood` the stones of Retro, and the gems, have the hues of one of the MOODS and pass on to the next, those out of the mirrors' sight first.
 */
export function createVessel(values, seed = SEED, first = 0) {
  let vessel, shape, filled, looks, view, front = [], clock = 0, moods = [], hues = [], gems = [], places = [];
  const R = rng(seed ^ 0x2f6b51c3);
  const whole = ({ x, y, r, shown = 1 }, i) => looks[i].kind === 'gem' && !looks[i].back && shown === 1 && fits(x, y, UNCUT * r, values) ? 1 : 0;
  const scale = () => values.vessel === 'dry' ? ROOMS[values.mirrors].size : 1;
  // Gives the stones the hues of the present mood where nobody sees them change: out of the mirrors' sight, or, in the dry room, while they tumble.
  // Gems are so large that one would be seen to become another even then, so in view a clear one keeps its shape and its colour passes over. In oil they all stream out of view soon enough.
  const dye = dt => {
    if (!values.mood) return;
    // The first mood is a little shorter, as the motion begins in the middle of a swing.
    const now = (first + Math.floor((clock + 1) / (streaming() ? MOOD.flow : values.retro ? MOOD.time : values.vessel === 'dry' ? MOOD.gems : MOOD.oil))) % MOODS.length, { main, accent } = MOODS[now];
    const poses = vessel.poses();
    poses.forEach(({ x, y, r }, i) => {
      const last = places[i], look = looks[i], gem = look.kind === 'gem', had = gem ? gems[i] : hues[i];
      places[i] = [x, y];
      if (look.from) {
        const { from, turned, ...to } = look, share = turned + dt / (look.back ? TURNS.back : TURNS.front);
        looks[i] = share < 1 ? { ...look, turned: share } : to;
        return;
      }
      if (!gem && look.hue === undefined) return;
      if (had !== undefined && moods[i] === now) return;
      const quick = values.vessel === 'dry' && last && dt && Math.hypot(x - last[0], y - last[1]) / dt > MOOD.tumble * scale();
      const seen = had !== undefined && inView(x, y, 1.3 * r + 0.04, values);
      if (gem) {
        if (seen && (values.vessel !== 'dry' || round(look.material) || !quick && !look.back)) return;
        // A stone in view keeps its cut, so only a brilliant can become a deep one there.
        const fitting = m => !(seen || look.back) || !round(m) && !(deep(m) && look.cut !== 'brilliant');
        const { main, rest } = GEM_MOODS[now], among = (!look.back && R() < REST ? rest : main).filter(fitting), material = among[Math.floor(R() * among.length)];
        moods[i] = now; gems[i] = material;
        looks[i] = { ...recut(look, material, i), ...(seen && material !== look.material && { from: look.material, turned: 0 }) };
        return;
      }
      if (seen && !quick) return;
      const line = LINES.includes(look.kind), hue = line || R() >= MOOD.accent ? main[Math.floor(R() * main.length)] : accent;
      moods[i] = now; hues[i] = hue;
      looks[i] = dyed(look, line && hue < YELLOW ? YELLOW : hue);
    });
  };
  // By its place in the list, so that it takes no random number and the stream goes on as it would. The step is none of those in scene.js, or only stones of some sizes or kinds would go.
  const leftOut = i => looks[i].kind !== 'gem' && i * Math.sqrt(59) % 1 < (MOODS[moods[i]]?.unseen ?? 0);
  const set = to => {
    values = to;
    const dry = values.vessel === 'dry', endless = values.stream > 0, room = ROOMS[values.mirrors], wide = values.mirrors === 3 || values.n === 2 ? WIDE : WAND.wide;
    // A wider wand gets more stones, or the same density would cover less of the view. A wider room gets no more small bits: a thousand of them would fall slower than time goes.
    const spread = (share, times) => 1 - (1 - share) ** times, wider = wide / WAND.wide;
    // The stream holds as many stones as cover the view as densely, some more for those that wait, and its small bits are as much smaller than Retro's as its stones.
    const zone = streaming() ? shownBox(values) : null, share = zone && 1.2 * streamArea(zone, values.size), bits = BIT.size * values.size / RETRO_SIZE;
    const contents = contentsOf({ ...values, ...(zone ? { density: spread(values.density, share), small: spread(values.small, share), bits } : dry ? { size: values.size / room.size, bits: BIT.size / room.size, small: spread(values.small, 1 / room.size ** 2), backdrop: { ...BACKDROP.dry, size: BACKDROP.dry.size / room.size } } : { density: spread(values.density, wider), small: spread(values.small, wider), backdrop: motion().lane > 0 && BACKDROP.wand }) }, seed);
    // A refill pushes the stones a little, so a dry room does not get to know of what matters in oil only.
    const { radii } = contents, bodies = dry ? contents.bodies.map(({ slim, back }) => ({ slim, back })) : contents.bodies;
    const more = { bodies, ...(dry && { fill: values.fill }) }, was = [shape, filled];
    ({ looks } = contents);
    shape = JSON.stringify(zone ?? (dry ? room : { wide, endless })); filled = JSON.stringify([radii, more]);
    if (shape !== was[0]) { clock = 0; moods = []; hues = []; gems = []; places = []; }
    if (shape !== was[0]) vessel = zone ? createStream({ seed, radii, motion: motion(), zone, ...more }) : dry ? createDry({ seed, radii, motion: motion(), room, ...more }) : createWand({ seed, radii, motion: motion(), wide, endless, ...more });
    else if (filled !== was[1]) vessel.refill(radii, more);
    if (values.mood) looks = looks.map((l, i) => l.kind === 'gem' ? gems[i] ? recut(l, gems[i], i) : l : l.hue !== undefined && hues[i] !== undefined ? dyed(l, LINES.includes(l.kind) && hues[i] < YELLOW ? YELLOW : hues[i]) : l);
    dye(0);
    const now = JSON.stringify([shape, values.mirrors, values.n]), kept = now === view ? front : [];
    view = now;
    front = vessel.poses().map((p, i) => kept[i] ?? whole(p, i));
  };
  const motion = () => /** @type {any} */ ({ ...values, lane: values.whole && values.vessel === 'wand' && values.mirrors === 2 ? Math.PI / values.n / 2 : 0 });
  // Whole gems need the wand with its lane, which can be endless too.
  const streaming = () => values.vessel === 'wand' && values.stream > 0 && !motion().lane;
  set(values);
  return {
    set,
    step(dt) {
      vessel.step(dt, motion());
      clock += dt;
      dye(dt);
      vessel.poses().forEach((p, i) => { front[i] = Math.min(1, Math.max(0, front[i] + (whole(p, i) ? dt : -dt) / RISE)); });
    },
    poses: () => vessel.poses().map((p, i) => ({ ...p, front: front[i], ...(streaming() && leftOut(i) && { shown: 0 }) })),
    angle: () => vessel.angle(),
    get looks() { return looks; },
  };
}

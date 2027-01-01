// The places a gem can be shown in: what is around it, what lights it, how it stands there, and its shadow.
/** @import { Params, SomeParams } from './params.js' */
import { D2R } from './geometry.js';
import { DEFAULT_PARAMS } from './params.js';
import { parseHDR } from './environment.js';
import { Rx, Ry, Rz, frameMatrices, frameState, mm } from './optics.js';

/**
 * The values of `bg` that are places. In `room` the gem floats before the camera and keeps its own lighting; everywhere
 * else it lies on a table, the place lights it, and `yaw` turns either the table (`turns`) or the camera around it;
 * `facing` turns the gem where it lies. `look` is the tilt that shows the place well.
 * @typedef {{ kind: number, look?: number, turns?: boolean, photo?: boolean, top?: string, far?: number[], dusk?: boolean }} Place
 *   far: the brightest the photograph shows behind the table, and a factor for it; dusk: the table darkens towards its edge
 * @type {Readonly<Record<string, Place>>}
 */
export const PLACES = Object.freeze({
  room: { kind: 0 },
  checkTable: { kind: 1, look: 25, turns: true }, check: { kind: 1, look: 25 },
  salon: { kind: 2, look: 16, photo: true, top: 'wood', far: [0.9, 0.6], dusk: true },
  cabinet: { kind: 2, look: 16, photo: true, top: 'velvet', far: [0.9, 0.7], dusk: true },
  garden: { kind: 2, look: 11, photo: true, top: 'plaster', far: [12, 1] }
});
/** Whether the gem lies on a table there. */
export const onTable = bg => PLACES[bg]?.kind > 0;

/**
 * The params that show a gem well in a place: standing upright, or seen across the table and turning once in 8 seconds.
 * @param {string} bg
 * @returns {SomeParams}
 */
export const viewIn = bg => onTable(bg) ? { tilt: PLACES[bg].look, yaw: 0, roll: 0, anim: 'spin', amount: 360, frames: 480 }
  : { tilt: DEFAULT_PARAMS.tilt, yaw: DEFAULT_PARAMS.yaw, roll: DEFAULT_PARAMS.roll, anim: DEFAULT_PARAMS.anim, amount: DEFAULT_PARAMS.amount, frames: DEFAULT_PARAMS.frames };
/**
 * How large each thing is (`mm`). A bar of the London market is 250 mm long. The stones are not of the
 * sizes that are sold: each is as large as the largest of its kind kept in a collection, or larger than any found.
 * The numbers were chosen here and are taken from no table.
 */
const SIZES = {
  diamond: 59, ruby: 40, sapphire: 50, emerald: 50, amethyst: 60, topaz: 80, citrine: 70, aquamarine: 70, peridot: 45, tourmaline: 50,
  garnet: 40, phosphophyllite: 30, sphalerite: 35, demantoid: 20, zircon: 35, jade: 60, amber: 80, opal: 60, blackOpal: 60, goldBar: 262
};
/** @param {Record<string, SomeParams>} places */
const sized = places => Object.fromEntries(Object.entries(places).map(([k, own]) => [k, { ...own, mm: SIZES[k] }]));
/** @param {string} bg  @param {SomeParams} [own] */
const shownIn = (bg, own) => ({ bg, ...viewIn(bg), ...own });
/**
 * A cut stone in a place. A facet throws a sparkle for a frame or two, which is over sooner than the eye takes it in:
 * what was bright goes out over a few frames, and the rays of the star flutter as the glare around a light does in the
 * eye (docs/adr/0034). A round stone and a thing of metal have no such sparkles, and none of this.
 * @param {string} bg  @param {SomeParams} [own]
 */
const cutIn = (bg, own) => shownIn(bg, { linger: 5, shimmer: 0.6, ...own });
/**
 * Where each gem is shown at first: every place gets some of them. The opals keep to `room`, as their colours
 * need the lights made for them, and only cloudy stones are lit through the base. Some cut stones need more light than their place gives.
 * The things of metal have theirs here too.
 *
 * The table of a cut stone leans, as the stone lies on a lower face, and mirrors a window or a lamp whole when it comes to
 * face it: a white patch that no exposure takes the white from. `facing`, and on the turning table `tilt`, are those at
 * which the largest such patch in any frame of the turn is small (docs/adr/0038).
 * @type {Readonly<Record<string, SomeParams>>}
 */
export const GEM_PLACE = Object.freeze(sized({
  diamond: cutIn('cabinet', { facing: -100 }), ruby: cutIn('salon', { facing: 115 }), sapphire: cutIn('checkTable', { envI: 1.8, tilt: 37 }), emerald: cutIn('salon', { facing: 130 }), amethyst: cutIn('garden'),
  topaz: cutIn('check', { envI: 1.8, facing: 90 }), citrine: cutIn('check', { envI: 1.8, facing: 150 }), aquamarine: cutIn('garden'), peridot: cutIn('cabinet', { envI: 1.6, facing: 115 }), tourmaline: cutIn('salon', { facing: 135 }),
  garnet: cutIn('garden'), phosphophyllite: cutIn('checkTable', { envI: 1.8, tilt: 37 }), sphalerite: cutIn('cabinet', { facing: 135 }), demantoid: cutIn('garden'), zircon: cutIn('check', { envI: 1.8, facing: 150 }),
  jade: shownIn('cabinet', { under: 2.4, starI: 0, bloomI: 0.1 }), amber: shownIn('cabinet', { under: 0.7 }),
  opal: shownIn('room', { walls: 0.1 }), blackOpal: shownIn('room', { walls: 0.125 }),
  // The bar lies low with its marks on top, so it is looked at from higher than a gem, or they could not be read. It has
  // no star: what is bright on it is thin and long, the light along an edge, and where that lies nearly along the rows
  // of pixels the star takes it for a row of points, whose rays cross into a lattice. With no rays to leave room for,
  // it comes nearer than a gem: long and thin, from a gem's distance it covers two fifths of what a diamond covers.
  // No nearer than this: seen from the side it is as wide as a gem already, and what shows the middle of the picture
  // alone, as the editor does (five sixths of it), would cut its ends off.
  goldBar: shownIn('cabinet', { tilt: 24, starI: 0, pad: 0.18 })
}));

// Lengths in a place are measured with a gem of this bounding radius, and grow with the gem.
export const UNIT = 1.377;
// The tables of the photographs were drawn round the bar of gold: beside a thing of this many `mm` they are as
// large as they ever were.
const BUILT_FOR = 262;
/**
 * How many times nearer than a thing of BUILT_FOR mm this one is looked at, to fill the picture as that does: 1
 * where the place grows with the thing.
 * @param {Params} p
 */
export const nearness = p => p.mm > 0 && PLACES[p.bg]?.photo ? BUILT_FOR / p.mm : 1;
/**
 * The length of one length of the place, in the lengths of the thing's shape.
 * @param {Params} p
 * @param {{ radius: number }} geo
 */
export const unitOf = (p, geo) => geo.radius / UNIT * nearness(p);
// What the top of a table shows from near, that its picture is too coarse for: the size of the finest in mm, how many
// times longer than wide it is, and how strong. The pile of velvet, the pores of wood, the grains of plaster.
const GRAINS = { velvet: [0.04, 1, 0.7], wood: [0.05, 8, 0.5], plaster: [0.08, 1, 0.45] };
/** `uGrain` of the place shader: nothing where the size of the thing is not told. @param {Params} p */
export const grainOf = p => p.mm > 0 && PLACES[p.bg]?.photo ? GRAINS[PLACES[p.bg].top] : [1, 1, 0];
const HALF = 5, HEIGHT = 5, CELL = 1.25;
const TABLE = 4.6;            // radius of the table in a photograph
const ROOM = { floor: -2.03, ceiling: 4.55, tilt: 14 };
/** How far up in the picture the gem of `room` stands, as a share of half its side, so that its shadow has a place under it. */
const RAISED = 46 / 240;
/** Shadow rays per pass. */
export const RAYS = 32;

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ------------------------------------------------------------ how the gem stands */

/**
 * The turn that lays a gem on the lower face nearest its centre, leaning its table to +z, and how high its centre then is.
 * On that face it cannot tip over; one on its point would.
 * @param {{ planes: Float32Array, count: number }} geo
 */
function lying({ planes, count }) {
  let n = [0, -1, 0], high = Infinity;
  for (let i = 0; i < count; i++) if (planes[i * 4 + 1] < 1e-3 && planes[i * 4 + 3] < high - 1e-6) { n = [...planes.subarray(i * 4, i * 4 + 3)]; high = planes[i * 4 + 3]; }
  return { rest: mm(Rx(Math.atan2(Math.hypot(n[0], n[2]), -n[1])), Ry(Math.atan2(-n[0], n[2]))), high };
}

/**
 * frameMatrices() of a gem in its place, V, which takes the space of the place to the view's, and the height of the floor in UNITs.
 * @param {Params} p
 * @param {{ planes: Float32Array, count: number, radius: number }} geo
 * @param {number} t
 */
export function stage(p, geo, t) {
  if (!onTable(p.bg)) return { ...frameMatrices(p, t), V: Rx(ROOM.tilt * D2R), floor: ROOM.floor, raised: p.bg === 'room' ? RAISED : 0 };
  const { yaw, tilt, roll } = frameState(p, t), { rest, high } = lying(geo), turn = Ry(yaw * D2R);
  // from lower the table would hide the gem
  const look = mm(Rz(roll * D2R), Rx(Math.max(2, tilt) * D2R)), V = PLACES[p.bg].turns ? look : mm(look, turn);
  return { M: mm(mm(look, turn), mm(Ry(p.facing * D2R), rest)), E: V, V, floor: -high / unitOf(p, geo), raised: 0 };
}

/**
 * The light that comes in through the base of a gem (`under`), in view space: its direction and strength.
 * Seen from right above, the edge of a smooth stone would mirror it as a white ring.
 * @param {Params} p
 */
export function underLight(p, { M, V }) {
  const m = onTable(p.bg) ? V : M;
  return [-m[1], -m[4], -m[7], p.under * (1 - 0.8 * sstep(0.7, 1, m[7]))];
}

/* ------------------------------------------------------------ what lights the gem */

/** Whether the point p of the face across `axis` of a box lies on a light square. */
const light = (p, axis, floor) => { let n = 0; for (let k = 0; k < 3; k++) if (k !== axis) n += Math.floor((p[k] - (k === 1 ? floor : 0)) / CELL + 1e-6); return (n & 1) === 1; };
/** Where the ray from the centre along d meets the box: the axis its face lies across, and the point. */
function wall(d, floor, ceiling, p) {
  const tx = HALF / Math.abs(d[0]), ty = (d[1] > 0 ? ceiling : -floor) / Math.abs(d[1]), tz = HALF / Math.abs(d[2]), t = Math.min(tx, ty, tz);
  for (let k = 0; k < 3; k++) p[k] = d[k] * t;
  return t === tx ? 0 : t === ty ? 1 : 2;
}
/** Calls `use` with the index and the direction of every pixel of an equirect image. */
function everyDirection(W, H, use) {
  const d = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H * Math.PI, s = Math.sin(v); d[1] = Math.cos(v);
    for (let x = 0; x < W; x++) { const f = ((x + 0.5) / W - 0.5) * 2 * Math.PI; d[0] = s * Math.cos(f); d[2] = s * Math.sin(f); use((y * W + x) * 4, d); }
  }
}

/** Adds the light squares of `room` to the gem's own lighting. The room stands still before the camera. @param {Params} p */
export function addRoom(img, p) {
  const { E } = frameMatrices({ ...p, anim: 'none' }, 0), V = Rx(ROOM.tilt * D2R), B = [0, 1, 2].flatMap(i => [0, 1, 2].map(j => V[i] * E[j] + V[3 + i] * E[3 + j] + V[6 + i] * E[6 + j])), w = [0, 0, 0], at = [0, 0, 0];
  everyDirection(img.width, img.height, (i, d) => {
    for (let k = 0; k < 3; k++) w[k] = B[k * 3] * d[0] + B[k * 3 + 1] * d[1] + B[k * 3 + 2] * d[2];
    if (light(at, wall(w, ROOM.floor, ROOM.ceiling, at), ROOM.floor)) for (let c = 0; c < 3; c++) img.data[i + c] += p.walls * (w[1] > 0 ? 1 : 0.5);
  });
  return img;
}

// the light on the ceiling of the drawn room: x from, x to, z from, z to
const LAMP = [-3.75, -1.25, -1.25, 1.25], LAMP_FLOOR = -0.45;
/** The checkered room as an environment. The floor is taken where it lies under a cabochon. */
function checkeredRoom() {
  const W = 1024, H = 512, data = new Float32Array(W * H * 4), at = [0, 0, 0], floor = LAMP_FLOOR, ceiling = floor + HEIGHT;
  const edge = 0.12, [x0, x1, z0, z1] = LAMP;
  everyDirection(W, H, (i, d) => {
    const axis = wall(d, floor, ceiling, at), up = d[1];
    const v = (light(at, axis, floor) ? 0.2 : 0.05) * (up > 0 ? 0.55 + 0.45 * sstep(-0.2, 0.8, up) : 0.3);
    const lit = axis === 1 && up > 0 ? sstep(x0 - edge, x0 + edge, at[0]) * (1 - sstep(x1 - edge, x1 + edge, at[0])) * sstep(z0 - edge, z0 + edge, at[2]) * (1 - sstep(z1 - edge, z1 + edge, at[2])) : 0;
    const lamp = 9 * lit * (0.45 + 0.55 * Math.exp(-((at[0] + 2) ** 2 + (at[2] - 0.3) ** 2) / 2.2)), rest = v * (1 - lit);
    data[i] = rest + 0.95 * lamp; data[i + 1] = rest * 1.005 + 1.02 * lamp; data[i + 2] = rest * 1.02 + 0.95 * lamp; data[i + 3] = 1;
  });
  return { width: W, height: H, data };
}

/** Light from the photograph on its table: the directions most of it comes from, and its sum on a white table. */
function lightOf({ width: W, height: H, data }) {
  const sum = new Float64Array(W * H / 2), table = [0, 0, 0], picks = new Float32Array(1024 * 3);
  let all = 0;
  for (let j = 0; j < sum.length; j++) {      // the upper half of the image
    const v = (Math.floor(j / W) + 0.5) / H * Math.PI, share = Math.sin(v) * Math.cos(v) * 2 * Math.PI / W / H;
    for (let c = 0; c < 3; c++) { table[c] += data[j * 4 + c] * share; all += data[j * 4 + c] * share; }
    sum[j] = all;
  }
  for (let k = 0, j = 0; k < 1024; k++) {
    while (sum[j] < (k + 0.5) / 1024 * all) j++;
    const v = (Math.floor(j / W) + 0.5) / H * Math.PI, f = ((j % W + 0.5) / W - 0.5) * 2 * Math.PI;
    picks.set([Math.sin(v) * Math.cos(f), Math.cos(v), Math.sin(v) * Math.sin(f)], k * 3);
  }
  return { table, picks };
}

/** The photograph with the table in it, as the gem sees it. */
function withTable({ width, height, data }, colour) {
  const out = new Float32Array(data);
  everyDirection(width, height, (i, d) => { if (d[1] < 0 && LAMP_FLOOR / d[1] * Math.hypot(d[0], d[2]) < TABLE) for (let c = 0; c < 3; c++) out[i + c] = colour[c]; });
  return { width, height, data: out };
}

/** Mean colour of a picture, in linear RGB. */
function meanColour(bitmap) {
  const c = new OffscreenCanvas(64, 64), x = c.getContext('2d'); x.drawImage(bitmap, 0, 0, 64, 64);
  const px = x.getImageData(0, 0, 64, 64).data, sum = [0, 0, 0];
  for (let i = 0; i < px.length; i++) if (i % 4 < 3) { const v = px[i] / 255; sum[i % 4] += (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) / 4096; }
  return sum;
}

/**
 * What is kept of a place for as long as the page lives: `env` lights the gem; a photograph has more.
 * @typedef {{ env: { width: number, height: number, data: Float32Array }, photo?: { width: number, height: number, data: Float32Array }, top?: ImageBitmap, table?: number[], picks?: Float32Array }} Scenery
 */
/** @type {Map<string, Scenery>} */
const known = new Map();
/** @type {Map<string, Promise<void>>} */
const loading = new Map();

/** Whether a picture with this `bg` can be drawn now. If not, loadPlace() has to be waited for. */
export const placeReady = bg => !PLACES[bg]?.photo || known.has(bg);

/** Fetches the photographs of the place that `bg` names; without any it is done at once. */
export function loadPlace(bg) {
  if (placeReady(bg)) return Promise.resolve();
  const get = async name => { const r = await fetch(new URL(`./places/${name}`, import.meta.url)); if (!r.ok) throw Error(`could not load ${name}: ${r.status}`); return r; };
  const load = async () => {
    const [photo, top] = await Promise.all([get(bg + '.hdr').then(r => r.arrayBuffer()).then(parseHDR), get(PLACES[bg].top + '.jpg').then(r => r.blob()).then(b => createImageBitmap(b))]);
    const { table, picks } = lightOf(photo), colour = meanColour(top);
    known.set(bg, { photo, top, table, picks, env: withTable(photo, colour.map((v, c) => v * table[c])) });
  };
  if (!loading.has(bg)) loading.set(bg, load().finally(() => loading.delete(bg)));
  return loading.get(bg);
}

/** @returns {Scenery} */
export function sceneryOf(bg) {
  const place = PLACES[bg];
  if (!placeReady(bg)) throw Error(`the place "${bg}" is not loaded: await loadPlace() first`);
  const key = place.photo ? bg : 'check';
  if (!known.has(key)) known.set(key, { env: checkeredRoom() });
  return known.get(key);
}

/* ------------------------------------------------------------ the shadow */

/** Where the light of `room` hangs, by `env`: x and z on the ceiling, above the brightest light of that environment. */
const LAMP_OF = { window: [0.3, 2.06], haze: [-2.74, 2.36], glint: [-1.5, 1.42], arcs: [-1.5, 1.42] };
/**
 * RAYS places the floor is lit from, others for each pass: x, y, z and 1 for a point, 0 for a direction.
 * @param {Params} p
 * @param {number} pass
 * @param {number} floor
 */
export function lampsOf(p, pass, floor) {
  const out = new Float32Array(RAYS * 4), { picks } = PLACES[p.bg].photo ? sceneryOf(p.bg) : { picks: null }, stride = 1024 / RAYS;
  for (let i = 0; i < RAYS; i++) {
    if (picks) { const k = i * stride + (pass * 13 + 5) % stride; out.set([picks[k * 3], picks[k * 3 + 1], picks[k * 3 + 2], 0], i * 4); continue; }
    const n = pass * RAYS + i + 0.5, u = (n * 0.7548776662) % 1, v = (n * 0.5698402910) % 1;
    if (p.bg === 'room') { const [x, z] = LAMP_OF[p.env] ?? [0, 1.6]; out.set([x + 2.88 * (u - 0.5), ROOM.ceiling, z + 2.88 * (v - 0.5), 1], i * 4); }
    else out.set([LAMP[0] + 2.5 * u, floor + HEIGHT, LAMP[2] + 2.5 * v, 1], i * 4);
  }
  return out;
}

/** GLSL constants of the places. */
export const PLACE_GLSL = `const float HALF=${HALF.toFixed(3)},CELL=${CELL},TABLE=${TABLE},MM=${(BUILT_FOR / 2 / UNIT).toFixed(3)};const int RAYS=${RAYS};`;   // MM: mm in a length of a photographed place
/** Height of the ceiling over a floor. */
export const ceilingOver = (bg, floor) => bg === 'room' ? ROOM.ceiling : floor + HEIGHT;

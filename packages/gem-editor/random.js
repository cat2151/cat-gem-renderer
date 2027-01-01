// What the buttons for a random choice choose. `random` gives numbers in [0, 1).
import { SUBJECTS, onTable } from '../gem/gem-renderer.js';
import { showsOf } from './shows.js';
import { draw } from '../bag/bag.js';
/** @import { Params } from '../gem/params.js' */

const pick = (list, random) => list[Math.floor(random() * list.length)];

/**
 * Another gem than the one given, and one of the ways to show it. No gem comes again before all the others have, and
 * no way of a gem before its other ways. The gem is chosen first: out of all pairs, the gems with many ways would come
 * more often.
 * @param {Record<string, string[]>} bags  what is left to come; changed in place, `{}` at first
 */
export function randomShow(now, bags, random = Math.random) {
  const gem = draw(bags, 'gems', Object.keys(SUBJECTS), now.gem, random);
  return { gem, show: draw(bags, `ways of ${gem}`, Object.keys(showsOf(gem)), undefined, random) };
}

/** What a link asks for: `?gem=ruby&show=glow`, `?gem=ruby` as it usually comes, or `?random`. Null when it names no gem there is. */
export function askedShow(search, now, bags, random = Math.random) {
  const query = new URLSearchParams(search), gem = query.get('gem') ?? '', show = query.get('show') ?? '';
  if (query.has('random')) return randomShow(now, bags, random);
  if (!Object.hasOwn(SUBJECTS, gem)) return null;
  const shows = showsOf(gem);
  return { gem, show: Object.hasOwn(shows, show) ? show : Object.keys(shows)[0] };
}

const GROUPS = ['mat', 'shape', 'light', 'anim', 'cam', 'fx'];
/** The ways to show each gem, by gem. @type {Record<string, any>[][]} */
const GEMS = Object.keys(SUBJECTS).map(gem => Object.values(showsOf(gem)));
/** How often something comes that no gem has in any of its ways: as often as one gem does. */
const RARE = 1 / GEMS.length;
const hex = channels => '#' + channels.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
/**
 * The params with every control for the look moved by chance, whether that makes a good picture or not. What stands out
 * comes about as often as by `randomShow`: a gem drawn as `randomShow` draws gives the choices and what there is at all of
 * the material, another those of the shape, and a way to show a third the rest. How much there is of each is free,
 * also where that breaks the picture: `spoiltBy` finds those, and the limit depends on all the controls together.
 * Quality and export stay, and so do the controls that have no effect beside the others.
 * @param {Params} params
 * @param {readonly Record<string, any>[]} controls  the table of the editor
 * @returns {Params}
 */
export function randomParams(params, controls, random = Math.random) {
  const out = /** @type {Record<string, any>} */ ({ ...params }), those = controls.filter(c => GROUPS.includes(c.g) && !c.e && c.t !== 'f');
  const like = gems => ({ gems, model: pick(pick(gems, random), random) }), drawn = like(GEMS).model;
  // a metal has other controls for its material and shape than a stone, and no cut to choose
  const alike = GEMS.filter(ways => !ways[0].metal === !drawn.metal), material = { gems: alike, model: drawn }, shape = like(alike), showing = like(GEMS);
  out.metal = drawn.metal;
  if (drawn.metal) out.cut = shape.model.cut;
  const among = c => {
    const { gems, model } = c.g === 'mat' ? material : c.g === 'shape' ? shape : showing;
    const applies = p => !c.w || c.w(p), has = ok => gems.some(ways => ways.some(p => applies(p) && ok(p[c.k])));
    const known = applies(model), v = model[c.k];
    if (c.t === 's' || c.t === 'b') {
      // 'custom' needs a file; `off` are the values that would not do what they say beside the choices made so far
      const can = (c.t === 'b' ? [true, false] : c.o).filter(v => v !== 'custom' && !c.off?.(out).includes(v));
      const others = can.filter(v => !has(u => u === v));
      if (!known || !can.includes(v)) return pick(can, random);
      return random() < others.length * RARE ? pick(others, random) : v;
    }
    // No finger on the picture can take a roll back, and upside down a picture only confuses.
    if (c.k === 'roll') return v;
    // A thing the model does not have at all. Were it added to some of them, the ones that have it would no longer be as many as by `randomShow`.
    const absent = v => v === '' || v === 0 && c.min === 0;
    if (known && absent(v) && (has(v => !absent(v)) || random() >= RARE)) return v;
    if (c.t === 'c') return hex([0, 0, 0].map(() => random() * 255));
    // A short loop would flash fast enough to hurt the eyes. From below a gem looks upside down, and a table hides it. Nearer than Padding 0 the
    // picture cuts the gem off, which is for a closer look at one already chosen; further than a gem usually is, there is little of it to see.
    const min = c.k === 'frames' ? 240 : c.k === 'tilt' ? 2 : c.k === 'pad' ? Math.max(0, c.min) : c.min;
    const max = c.k === 'pad' ? material.model.pad : c.max;
    return Number(Math.min(max, min + Math.round(random() * (max - min) / c.st) * c.st).toFixed(3));
  };
  // The choices first, and of them the ones that always have an effect: whether the others have one depends on them.
  const rank = c => c.t !== 's' ? 2 : c.w ? 1 : 0;
  for (const c of those.toSorted((a, b) => rank(a) - rank(b))) if (!c.w || c.w(out)) out[c.k] = among(c);
  // A bar has marks to read, so it is turned at most 60° from where they stand upright.
  if (out.metal) out.yaw = (Math.round(out.yaw / 3) - (onTable(out.bg) ? out.facing : 0) + 540) % 360 - 180;
  return /** @type {Params} */ (out);
}

// Nothing lies between two choices, and the lamps of two seeds next to each other have nothing in common.
const apart = c => c.t === 's' || c.t === 'b' || c.k === 'seed';
const HEX = /^#[0-9a-f]{6}$/i;
/**
 * Where on the way from one set of params to another each control for the look that has nothing in between changes
 * over: a number in [0, 1) for each.
 * @param {readonly Record<string, any>[]} controls  the table of the editor
 * @returns {Record<string, number>}
 */
export function randomAt(controls, random = Math.random) {
  return Object.fromEntries(controls.filter(c => GROUPS.includes(c.g) && !c.e && apart(c)).map(c => [c.k, random()]));
}

/**
 * The params part of the way from `before` to `target`: `before` itself at 0 and `target` itself at 1. Numbers and
 * colours go there evenly, on the steps of their controls. A control that has nothing in between changes over once
 * `amount` is past its place in `at`. What `randomParams` never chooses is not chosen here either: a choice that would
 * not do what it says beside the others gives way to the one of the other end, and a table hides no gem from below.
 * @param {Params} before
 * @param {Params} target
 * @param {Record<string, number>} at  from `randomAt`
 * @param {number} amount  0 to 1
 * @param {readonly Record<string, any>[]} controls  the table of the editor
 * @returns {Params}
 */
export function mixParams(before, target, at, amount, controls) {
  if (amount <= 0) return { ...before };
  if (amount >= 1) return { ...target };
  const from = /** @type {Record<string, any>} */ (before), to = /** @type {Record<string, any>} */ (target), out = { ...from };
  const between = (a, b) => a + (b - a) * amount;
  for (const c of controls) {
    const a = from[c.k], b = to[c.k];
    if (a === b || c.t === 'f') continue;
    if (apart(c)) out[c.k] = amount > at[c.k] ? b : a;
    else if (c.t === 'c') {
      // an empty colour shows the one it falls back to
      const [x, y] = [a || from[c.fb], b || to[c.fb]];
      if (!HEX.test(x) || !HEX.test(y)) continue;
      out[c.k] = '#' + [1, 3, 5].map(i => Math.round(between(parseInt(x.slice(i, i + 2), 16), parseInt(y.slice(i, i + 2), 16))).toString(16).padStart(2, '0')).join('');
    } else {
      const stepped = Number((c.min + Math.round((between(a, b) - c.min) / c.st) * c.st).toFixed(3));
      // an end that is off the steps is not passed
      out[c.k] = Math.min(Math.max(a, b), Math.max(Math.min(a, b), stepped));
    }
  }
  // a thing of metal comes in a shape of its own
  out.metal = (amount > at.cut ? to : from).metal;
  for (const c of controls) {
    if (!c.off?.(out).includes(out[c.k])) continue;
    const other = out[c.k] === to[c.k] ? from[c.k] : to[c.k];
    if (!c.off(out).includes(other)) out[c.k] = other;
  }
  if (onTable(out.bg) && typeof out.tilt === 'number') out.tilt = Math.max(2, out.tilt);
  return /** @type {Params} */ (out);
}

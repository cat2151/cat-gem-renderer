// Choices by chance that do not repeat soon, as the pieces of a falling-block game come.

/**
 * @template T
 * @param {readonly T[]} list
 * @param {() => number} random  numbers in [0, 1)
 */
const shuffled = (list, random) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};

/**
 * The next of `list` out of the bag `bags[key]`: all of them in an order by chance, then all of them again in another.
 * `shown` is on the screen: it counts as taken, and it is anywhere in a new bag but first, or the end of one bag and the
 * start of the next would bring it twice in a row.
 * @param {Record<string, string[]>} bags  what is left of each bag; changed in place, `{}` at first
 * @param {string} key
 * @param {readonly string[]} list
 * @param {string | undefined} shown
 * @param {() => number} random  numbers in [0, 1)
 */
export function draw(bags, key, list, shown, random) {
  let left = (bags[key] ?? []).filter(v => list.includes(v) && v !== shown);
  if (!left.length) {
    left = shuffled(list.filter(v => v !== shown), random);
    if (shown !== undefined && list.includes(shown)) left.splice(1 + Math.floor(random() * left.length), 0, shown);
  }
  bags[key] = left.slice(1);
  return left[0];
}

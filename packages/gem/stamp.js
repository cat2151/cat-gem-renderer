// The marks stamped into the top of a bar: what they say, and how deep each point of them lies.

/** Width and height of the picture of the marks, and the share of the width of the bar's top that they take. */
export const STAMP_SIZE = [1024, 384], STAMP_SHARE = 0.62;
/** How many points to either side the mean is taken over that makes an edge of the marks a slope. */
const SLOPE = 3;

/**
 * Every point as the mean of itself and `reach` points to either side of it in its line. The picture `from` has `lines`
 * lines of `count` points: a line's points are `step` apart, and the lines `across`.
 * @param {Float32Array} from  @param {number} lines  @param {number} count  @param {number} step  @param {number} across  @param {number} reach
 */
function smoothed(from, lines, count, step, across, reach) {
  const to = new Float32Array(from.length);
  for (let l = 0; l < lines; l++) {
    let sum = 0;
    for (let i = -reach; i < count; i++) {
      if (i + reach < count) sum += from[l * across + (i + reach) * step];
      if (i - reach - 1 >= 0) sum -= from[l * across + (i - reach - 1) * step];
      if (i >= 0) to[l * across + i * step] = sum / (2 * reach + 1);
    }
  }
  return to;
}

/**
 * The marks as a picture, one byte a point: 255 where the stamp has pressed the metal in, 0 where the face is as it
 * was, and a slope between them. The words are those every bar of fine gold has, and no refiner's: what it is, how
 * fine, and a number of its own.
 */
export function stampImage() {
  const [W, H] = STAMP_SIZE, canvas = new OffscreenCanvas(W, H), x = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'));
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  /** @param {string} text  @param {number} size  @param {number} y  @param {number} spacing */
  const line = (text, size, y, spacing) => {
    x.font = `700 ${size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
    // spaced by hand: `letterSpacing` is not in every browser
    const widths = [...text].map(c => x.measureText(c).width + spacing), all = widths.reduce((a, b) => a + b, 0) - spacing;
    let at = (W - all) / 2;
    [...text].forEach((c, i) => { x.fillText(c, at + (widths[i] - spacing) / 2, y); at += widths[i]; });
  };
  line('FINE GOLD', 100, 78, 18);
  line('999.9', 146, 204, 14);
  line('No. 073125', 60, 328, 10);
  const drawn = x.getImageData(0, 0, W, H).data, deep = Float32Array.from({ length: W * H }, (_, i) => drawn[i * 4]);
  // twice along each axis: a slope without a kink
  let soft = deep;
  for (let n = 0; n < 2; n++) soft = smoothed(smoothed(soft, H, W, 1, W, SLOPE), W, H, W, 1, SLOPE);
  return { width: W, height: H, data: Uint8Array.from(soft) };
}

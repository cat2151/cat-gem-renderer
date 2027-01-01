#!/usr/bin/env node
// Numbers for checking rendered frames without looking at them.
// Usage: node tools/frame-stats.mjs <png...> [--rect x,y,w,h] [--ref <dir>]
// Per file: alpha-weighted mean R,G,B and luminance Y inside the rect (whole image without --rect),
// the alpha of the four corner pixels, the mean absolute difference from the previous file
// (premultiplied RGB, 0-255, inside the rect), `sat` = alpha-weighted share of pixels whose HSV
// saturation is at least 0.5, and `grad` = sharpness: mean squared forward difference of the
// premultiplied luminance along x and y (0-255 units squared), and `hue` = HSV hue of the mean R,G,B in
// degrees ('-' for a grey), and `var` = contrast: alpha-weighted variance of the luminance of the
// (unpremultiplied) pixels (0-255 units squared), and `rough` = how much the strongly coloured pixels
// (HSV S >= 0.5 and V >= 0.3, alpha-weighted) pile up on a few separate hues: their shares of 36 ten-degree
// hue bins (summing to 1, the circle wrapping round), summed as |bin - mean of its two neighbours|
// (0 for an even spread or no such pixels; lower = the colours run into each other more smoothly).
// With --ref, the file of the same name
// in <dir> is compared over the whole image: `refmax` = largest absolute byte difference over RGBA
// (0 means pixel-identical) and `refmean` = mean absolute premultiplied RGB difference.
// A summary line follows when several files are given.
// Reads 8-bit RGB/RGBA non-interlaced PNG (what Chromium writes) with node:zlib only.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { basename, join } from 'node:path';

export function readPNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw Error('not a PNG');
  let o = 8, w = 0, h = 0, ct = 0;
  const idat = [];
  while (o < buf.length) {
    const n = buf.readUInt32BE(o), id = buf.toString('ascii', o + 4, o + 8), body = buf.subarray(o + 8, o + 8 + n);
    if (id === 'IHDR') {
      w = body.readUInt32BE(0); h = body.readUInt32BE(4); ct = body[9];
      if (body[8] !== 8 || (ct !== 6 && ct !== 2) || body[12] !== 0) throw Error('only 8-bit RGB/RGBA non-interlaced PNG');
    } else if (id === 'IDAT') idat.push(body);
    else if (id === 'IEND') break;
    o += 12 + n;
  }
  const bpp = ct === 6 ? 4 : 3, stride = w * bpp, raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = px.subarray(y * stride, (y + 1) * stride), up = y ? px.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = up ? up[i] : 0, c = up && i >= bpp ? up[i - bpp] : 0;
      let v;
      if (f === 0) v = 0; else if (f === 1) v = a; else if (f === 2) v = b; else if (f === 3) v = (a + b) >> 1;
      else { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = (src[i] + v) & 255;
    }
  }
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { data.set(px.subarray(i * bpp, i * bpp + 3), i * 4); data[i * 4 + 3] = bpp === 4 ? px[i * bpp + 3] : 255; }
  return { width: w, height: h, data };
}

export function stats(img, r, prev) {
  const { width: W, data: d } = img;
  let sa = 0, sr = 0, sg = 0, sb = 0, diff = 0, n = 0, ssat = 0, grad = 0, gn = 0, sy = 0, syy = 0, sv = 0;
  const bins = new Float64Array(36);
  const lum = i => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) * d[i + 3] / 255;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const i = (y * W + x) * 4, a = d[i + 3];
    sa += a; sr += d[i] * a; sg += d[i + 1] * a; sb += d[i + 2] * a; n++;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mx && (mx - mn) / mx >= 0.5) {
      ssat += a;
      if (a && mx >= 0.3 * 255) { bins[Math.min(35, Math.floor(hue(d[i], d[i + 1], d[i + 2]) / 10))] += a; sv += a; }
    }
    const yu = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    sy += yu * a; syy += yu * yu * a;
    const l = lum(i);
    if (x + 1 < r.x + r.w) { grad += (lum(i + 4) - l) ** 2; gn++; }
    if (y + 1 < r.y + r.h) { grad += (lum(i + W * 4) - l) ** 2; gn++; }
    if (prev) for (let k = 0; k < 3; k++) diff += Math.abs(d[i + k] * a - prev.data[i + k] * prev.data[i + 3]) / 255;
  }
  const R = sa ? sr / sa : 0, G = sa ? sg / sa : 0, B = sa ? sb / sa : 0;
  const c = (x, y) => d[(y * W + x) * 4 + 3], H = img.height;
  return {
    R, G, B, Y: 0.2126 * R + 0.7152 * G + 0.0722 * B, alpha: sa / n, corners: [c(0, 0), c(W - 1, 0), c(0, H - 1), c(W - 1, H - 1)],
    diff: prev ? diff / (n * 3) : null, sat: sa ? ssat / sa : 0, grad: gn ? grad / gn : 0, hue: hue(R, G, B),
    var: sa ? Math.max(0, syy / sa - (sy / sa) ** 2) : 0,
    rough: sv ? bins.reduce((s, v, k) => s + Math.abs(v - (bins[(k + 35) % 36] + bins[(k + 1) % 36]) / 2), 0) / sv : 0
  };
}

/** HSV hue in degrees (0 = red, 120 = green, 240 = blue); null for a grey. */
export function hue(r, g, b) {
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (!d) return null;
  const h = mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return (h * 60 + 360) % 360;
}

/** Smallest angle between two hues, in degrees. */
export const hueDiff = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };

/** Whole-image comparison of two decoded PNGs of the same size. */
export function compare(a, b) {
  if (a.width !== b.width || a.height !== b.height) throw Error('size differs');
  let max = 0, sum = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let k = 0; k < 4; k++) max = Math.max(max, Math.abs(a.data[i + k] - b.data[i + k]));
    for (let k = 0; k < 3; k++) sum += Math.abs(a.data[i + k] * a.data[i + 3] - b.data[i + k] * b.data[i + 3]) / 255;
  }
  return { max, mean: sum / (a.width * a.height * 3) };
}

function main() {
  const argv = process.argv.slice(2), files = [];
  let rect = null, ref = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--rect') { const [x, y, w, h] = argv[++i].split(',').map(Number); rect = { x, y, w, h }; }
    else if (argv[i] === '--ref') ref = argv[++i];
    else if (argv[i] === '-h' || argv[i] === '--help') { console.log('Usage: node tools/frame-stats.mjs <png...> [--rect x,y,w,h] [--ref <dir>]'); return; }
    else files.push(argv[i]);
  }
  if (!files.length) { console.error('no PNG given'); process.exit(1); }
  const f2 = v => v.toFixed(2).padStart(7);
  console.log('file'.padEnd(28) + '      R      G      B      Y  alpha  corners(TL,TR,BL,BR)  diff    sat    grad' + (ref ? '  refmax refmean' : '') + '    hue     var rough');
  let prev = null, refmax = 0;
  const rows = [], refmeans = [];
  for (const f of files) {
    const img = readPNG(readFileSync(f)), r = rect ?? { x: 0, y: 0, w: img.width, h: img.height };
    if (r.x < 0 || r.y < 0 || r.x + r.w > img.width || r.y + r.h > img.height) throw Error('rect outside ' + f);
    if (prev && (prev.width !== img.width || prev.height !== img.height)) throw Error('size differs: ' + f);
    const s = stats(img, r, prev); rows.push(s); prev = img;
    let tail = '';
    if (ref) { const c = compare(img, readPNG(readFileSync(join(ref, basename(f))))); refmax = Math.max(refmax, c.max); refmeans.push(c.mean); tail = String(c.max).padStart(8) + f2(c.mean); }
    console.log(basename(f).padEnd(28) + [s.R, s.G, s.B, s.Y, s.alpha].map(f2).join('') + '  ' + s.corners.join(',').padEnd(20) + (s.diff === null ? '      -' : f2(s.diff)) + s.sat.toFixed(3).padStart(7) + s.grad.toFixed(1).padStart(8) + tail + (s.hue === null ? '-' : s.hue.toFixed(1)).padStart(7) + s.var.toFixed(1).padStart(8) + s.rough.toFixed(3).padStart(6));
  }
  if (rows.length > 1) {
    const ys = rows.map(s => s.Y), ds = rows.slice(1).map(s => s.diff), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    const mn = Math.min(...ys), mx = Math.max(...ys);
    console.log(`summary: Y min ${mn.toFixed(2)} max ${mx.toFixed(2)} max/min ${(mn ? mx / mn : Infinity).toFixed(3)}; diff mean ${mean(ds).toFixed(2)} max ${Math.max(...ds).toFixed(2)}; rough mean ${mean(rows.map(s => s.rough)).toFixed(3)}` + (ref ? `; refmax ${refmax} refmean mean ${mean(refmeans).toFixed(3)}` : ''));
  }
}
if (process.argv[1] && basename(process.argv[1]) === 'frame-stats.mjs') main();

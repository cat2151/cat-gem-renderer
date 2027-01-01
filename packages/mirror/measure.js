// Pixel measurements on a folded view, shared by the page tests of the mirror demo and the
// kaleidoscope. Images are { w, h, d: RGBA bytes, row 0 at the top }. Not a test file itself
// (neither the `*.test.js` nor the `*.slow.js` glob picks it up).
import { cellToScreen, foldPoint, screenToCell, SCREEN_HALF, TRIANGLE_R } from './mirror.js';

export const TOL = 2;                              // mean absolute difference per channel, in 0..255
export const BAND = 2;                             // pixels next to a mirror line left out of the symmetry checks

/** Reads a canvas of a Playwright page through a 2D canvas (so WebGL canvases come out top row first). */
export async function readCanvas(page, id) {
  const r = await page.evaluate(id => {
    const c = /** @type {HTMLCanvasElement} */ (document.getElementById(id)), k = document.createElement('canvas');
    k.width = c.width; k.height = c.height;
    const x = k.getContext('2d'); x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let s = ''; for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return { w: c.width, h: c.height, b64: btoa(s) };
  }, id);
  return { w: r.w, h: r.h, d: new Uint8Array(Buffer.from(r.b64, 'base64')) };
}

/** Bilinear sample of channel c at continuous pixel coordinates (col, row); null outside the image. */
export function sample(img, col, row, c) {
  if (col < 0 || row < 0 || col > img.w - 1 || row > img.h - 1) return null;
  const x0 = Math.min(img.w - 2, Math.floor(col)), y0 = Math.min(img.h - 2, Math.floor(row)), fx = col - x0, fy = row - y0;
  const at = (x, y) => img.d[(y * img.w + x) * 4 + c];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}
export const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const srgb = v => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Cell coordinates of view pixel (col, row) of a picture turned by `angle`, and the continuous pixel position of a cell point. */
export const toCell = (img, col, row, mirrors, angle = 0) => screenToCell(col + 0.5, img.h - row - 0.5, img.w, img.h, mirrors, angle);
export const toPixel = (img, p, mirrors, angle = 0) => {
  const at = cellToScreen(p.x, p.y, img.w, img.h, mirrors, angle);
  return { col: at.x - 0.5, row: img.h - at.y - 0.5 };
};

/** Distance in pixels from a cell point to the nearest mirror line (measured on its folded image, which is inside the region). */
export function mirrorDistance(img, p, cfg) {
  const s = SCREEN_HALF[cfg.mirrors] / (Math.min(img.w, img.h) / 2), q = foldPoint(p.x, p.y, cfg);
  if (cfg.mirrors === 2) {
    const a = Math.PI / cfg.n, phi = Math.atan2(q.x, -q.y);
    return Math.hypot(q.x, q.y) * Math.sin(a / 2 - Math.abs(phi)) / s;
  }
  const h = TRIANGLE_R / 2;
  return Math.min(h - q.y, h - (q.x * Math.sqrt(3) / 2 - q.y / 2), h - (-q.x * Math.sqrt(3) / 2 - q.y / 2)) / s;
}

/** Mean absolute difference between each pixel and the view sampled at map(pixel), over pixels away from the mirrors and both `border` pixels inside the image. */
export function symmetry(img, cfg, map, border = 0) {
  let sum = 0, cnt = 0;
  for (let row = 0; row < img.h; row++) for (let col = 0; col < img.w; col++) {
    const p = toCell(img, col, row, cfg.mirrors, cfg.angle);
    if (mirrorDistance(img, p, cfg) < BAND) continue;
    const t = toPixel(img, map(p), cfg.mirrors, cfg.angle);
    if (border && Math.min(col, row, img.w - 1 - col, img.h - 1 - row, t.col, t.row, img.w - 1 - t.col, img.h - 1 - t.row) < border) continue;
    for (let c = 0; c < 3; c++) {
      const v = sample(img, t.col, t.row, c);
      if (v === null) break;
      sum += Math.abs(img.d[(row * img.w + col) * 4 + c] - v); cnt++;
    }
  }
  return { mad: sum / cnt, n: cnt / 3 };
}
export const rotate = t => p => ({ x: p.x * Math.cos(t) - p.y * Math.sin(t), y: p.x * Math.sin(t) + p.y * Math.cos(t) });
/** Mean absolute difference between `turned` and `img` turned by `angle` counter-clockwise about its middle, inside the inscribed circle and `border` pixels off it. */
export function againstTurned(turned, img, angle, border = 0) {
  let sum = 0, cnt = 0;
  const mx = (img.w - 1) / 2, my = (img.h - 1) / 2, back = rotate(-angle);
  for (let row = 0; row < img.h; row++) for (let col = 0; col < img.w; col++) {
    const x = col - mx, y = my - row;
    if (Math.hypot(x, y) > Math.min(mx, my) - border) continue;
    const p = back({ x, y });
    for (let c = 0; c < 3; c++) { sum += Math.abs(turned.d[(row * img.w + col) * 4 + c] - sample(img, p.x + mx, my - p.y, c)); cnt++; }
  }
  return sum / cnt;
}
export const reflect = d => p => { const s = 2 * (p.x * d.x + p.y * d.y); return { x: s * d.x - p.x, y: s * d.y - p.y }; };
export const translate = (dx, dy) => p => ({ x: p.x + dx, y: p.y + dy });

/** Mean absolute difference between the view and the cell folded in JS (foldPoint, bilinear, × R^k in linear light). */
export function againstFold(view, cell, cfg, R) {
  let sum = 0, cnt = 0;
  for (let row = 0; row < view.h; row++) for (let col = 0; col < view.w; col++) {
    const p = toCell(view, col, row, cfg.mirrors, cfg.angle);
    if (mirrorDistance(view, p, cfg) < BAND) continue;
    const q = foldPoint(p.x, p.y, cfg), g = R ** q.k, inside = q.x * q.x + q.y * q.y <= 1;
    const cc = (q.x + 1) / 2 * cell.w - 0.5, cr = (1 - q.y) / 2 * cell.h - 0.5;
    for (let c = 0; c < 3; c++) {
      const want = inside ? srgb(lin(sample(cell, cc, cr, c)) * g) : 0;
      sum += Math.abs(view.d[(row * view.w + col) * 4 + c] - want); cnt++;
    }
  }
  return sum / cnt;
}

/** Mean linear luminance of the images with k = 0 and k = 1, inside the screen's inscribed circle (where every such image is whole). */
export function luminanceByK(img, cfg) {
  const acc = [[0, 0], [0, 0]], r = Math.min(img.w, img.h) / 2;
  for (let row = 0; row < img.h; row++) for (let col = 0; col < img.w; col++) {
    if (Math.hypot(col + 0.5 - img.w / 2, row + 0.5 - img.h / 2) > r) continue;
    const p = toCell(img, col, row, cfg.mirrors), { k } = foldPoint(p.x, p.y, cfg);
    if (k > 1) continue;
    const i = (row * img.w + col) * 4;
    acc[k][0] += 0.2126 * lin(img.d[i]) + 0.7152 * lin(img.d[i + 1]) + 0.0722 * lin(img.d[i + 2]); acc[k][1]++;
  }
  return acc.map(([s, n]) => s / n);
}

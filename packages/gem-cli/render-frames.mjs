// Renders gem frames with the core module inside a headless Chromium (WebGL2).
import { readFile } from 'node:fs/promises';
import { withPage } from './with-page.mjs';
/** @import { Params, SomeParams } from '../gem/gem-renderer.js' */

/** Animated WebP from single-frame WebP files (lossy, optionally with ALPH), per the WebP container spec. `ms` is one frame's duration. */
export function animatedWebP(frames, w, h, ms) {
  const u24 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
  const chunk = (id, body) => { const b = Buffer.alloc(8 + body.length + (body.length & 1)); b.write(id, 0, 'ascii'); b.writeUInt32LE(body.length, 4); body.copy(b, 8); return b; };
  let alpha = false;
  const anmf = frames.map(f => {
    const parts = [];
    for (let o = 12; o + 8 <= f.length;) {                     // keep ALPH/VP8/VP8L, drop VP8X and metadata
      const id = f.toString('ascii', o, o + 4), n = f.readUInt32LE(o + 4);
      if (id === 'ALPH') alpha = true;
      if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') parts.push(f.subarray(o, o + 8 + n + (n & 1)));
      o += 8 + n + (n & 1);
    }
    // offset 0,0; full canvas; no blending so transparent frames replace the previous one
    return chunk('ANMF', Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 0, ...u24(w - 1), ...u24(h - 1), ...u24(ms), 0b10]), ...parts]));
  });
  const vp8x = chunk('VP8X', Buffer.from([(alpha ? 0x10 : 0) | 0x02, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]));
  const anim = chunk('ANIM', Buffer.from([0, 0, 0, 0, 0, 0]));   // transparent background, loop forever
  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), vp8x, anim, ...anmf]);
  const head = Buffer.alloc(8); head.write('RIFF', 0, 'ascii'); head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

/**
 * Renders every frame of the loop, or only `frame`, and awaits `onFrame` after each one. `webp` is a lossy copy for
 * animatedWebP(), null when `frame` is given. `onStart` is called once the browser is ready.
 * `turn` gives params that replace the gem's own in the frame at loop time t (0-1), for a motion that `anim` does not have.
 * `every` renders only every n-th frame of the loop, for a movie of fewer frames a second than the loop is counted in:
 * what lingers of a sparkle, and how the rays flutter, stay as they are in the whole loop.
 * @param {SomeParams} params
 * @param {{size:number, supersample?:number, passes?:number, frame?:number, every?:number, env?:string, chrome?:string, onStart?:() => void, turn?:(t:number) => SomeParams}} opts  env: path of an environment image
 * @param {(f:{index:number, done:number, total:number, width:number, height:number, png:Buffer, webp:Buffer|null}) => unknown} onFrame
 * @returns {Promise<{params:Params, frames:number}>} the normalized params and the loop length
 */
export async function renderFrames(params, { size, supersample, passes, frame, every = 1, env, chrome, onStart, turn }, onFrame) {
  return withPage('packages/gem-cli/harness.html', { chrome }, async page => {
    await page.waitForFunction('window.gsrReady === true');
    const info = await page.evaluate(() => window.gsr.init());
    if (!info.floatTargets) console.warn('note: no float render targets, using 8-bit fallback');
    if (env) await page.evaluate(([b, n]) => window.gsr.env(b, n), [(await readFile(env)).toString('base64'), env]);
    const p = await page.evaluate(x => window.gsr.normalize(x), params);
    const frames = Math.max(1, p.frames | 0), list = frame !== undefined ? [frame] : [...Array(frames).keys()].filter(index => index % every === 0);
    onStart?.();
    for (const [k, index] of list.entries()) {
      const r = await page.evaluate(([q, o, t]) => window.gsr.frame(q, o, t), [{ ...p, ...turn?.(index / frames) }, { size, supersample, passes, frame: index, frames }, frame === undefined]);
      await onFrame({ index, done: k + 1, total: list.length, width: r.w, height: r.h, png: Buffer.from(r.png, 'base64'), webp: r.preview && Buffer.from(r.preview, 'base64') });
    }
    return { params: p, frames };
  });
}

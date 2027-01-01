#!/usr/bin/env node
// Writes a test equirect environment with a horizon: sky blue above, brown below.
// Usage: node tools/horizon-env.mjs <out.png> [width] [height]   (default 512 x 256)
// Pass it to the CLI with --env to see whether the sky stays level when the lights turn.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const [out, w = 512, h = 256] = [process.argv[2], +(process.argv[3] || 512), +(process.argv[4] || 256)];
if (!out) { console.error('Usage: node tools/horizon-env.mjs <out.png> [width] [height]'); process.exit(1); }
const SKY = [110, 170, 235], GROUND = [120, 75, 40];
const raw = Buffer.alloc((w * 3 + 1) * h);
for (let y = 0; y < h; y++) {
  const c = y < h / 2 ? SKY : GROUND;
  for (let x = 0; x < w; x++) raw.set(c, y * (w * 3 + 1) + 1 + x * 3);
}
const chunk = (id, body) => {
  const b = Buffer.alloc(12 + body.length);
  b.writeUInt32BE(body.length, 0); b.write(id, 4, 'ascii'); body.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, 8 + body.length)), 8 + body.length);
  return b;
};
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${out} ${w}x${h}`);

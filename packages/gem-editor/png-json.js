// One JSON object inside a PNG, in an iTXt chunk (UTF-8 text). The pixels stay as they are.

// keyword and its end, not compressed (2 bytes), empty language, empty translated keyword
const HEAD = 'iTXtcat-gem-renderer\0\0\0\0\0';
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR_END = 8 + 12 + 13;   // the header chunk comes first and always has this length

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
/** The CRC-32 that both PNG and ZIP use. */
export function crc32(bytes) { let c = 0xFFFFFFFF; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

const ascii = bytes => String.fromCharCode(...bytes);
export const isPNG = bytes => SIGNATURE.every((b, i) => bytes[i] === b);

/** A copy of the PNG that also holds `object`. */
export function withJSON(png, object) {
  const body = new TextEncoder().encode(HEAD + JSON.stringify(object));
  const out = new Uint8Array(png.length + body.length + 8), view = new DataView(out.buffer);
  out.set(png.subarray(0, IHDR_END));
  view.setUint32(IHDR_END, body.length - 4); out.set(body, IHDR_END + 4); view.setUint32(IHDR_END + 4 + body.length, crc32(body));
  out.set(png.subarray(IHDR_END), IHDR_END + 8 + body.length);
  return out;
}

/** The object withJSON() put in, or null when the PNG has none. */
export function jsonIn(png) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  for (let o = 8; o + 12 <= png.length;) {
    const end = o + 8 + view.getUint32(o), text = o + 4 + HEAD.length;
    if (ascii(png.subarray(o + 4, text)) === HEAD) return JSON.parse(new TextDecoder().decode(png.subarray(text, end)));
    o = end + 4;
  }
  return null;
}

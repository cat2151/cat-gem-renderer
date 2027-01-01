import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc32 as zlibCRC } from 'node:zlib';
import { crc32, isPNG, jsonIn, withJSON } from './png-json.js';
import { readPNG } from '../../tools/frame-stats.mjs';

const plain = readFileSync(new URL('../../docs/realism/accuracy.png', import.meta.url));
const object = { gem: 'ruby', name: '青いルビー💎', nested: { times: '2×', list: [1, 2.5] } };

test('a PNG gives back the JSON put into it, also with Japanese text, and keeps its pixels', () => {
  const png = Buffer.from(withJSON(plain, object));
  assert.deepEqual(jsonIn(png), object);
  assert.deepEqual(readPNG(png), readPNG(plain));
});

test('every chunk of the result has a correct length and checksum', () => {
  const png = Buffer.from(withJSON(plain, object)), names = [];
  let o = 8;
  while (o < png.length) {
    const n = png.readUInt32BE(o), body = png.subarray(o + 4, o + 8 + n);
    names.push(body.toString('latin1', 0, 4));
    assert.equal(png.readUInt32BE(o + 8 + n), zlibCRC(body), names.at(-1));
    assert.equal(crc32(body), zlibCRC(body));
    o += 12 + n;
  }
  assert.equal(o, png.length);
  assert.deepEqual([names[0], names[1], names.at(-1)], ['IHDR', 'iTXt', 'IEND']);
});

test('a PNG without the JSON gives null, and other files are not taken for a PNG', () => {
  assert.equal(jsonIn(plain), null);
  assert.equal(isPNG(plain), true);
  for (const other of ['', '{"ior":2}', 'RIFF']) assert.equal(isPNG(Buffer.from(other)), false);
});

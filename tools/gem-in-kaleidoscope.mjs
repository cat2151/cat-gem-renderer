#!/usr/bin/env node
// One picture of a gem in the light of the kaleidoscope: a row for each cut it gets there, turning from its face to its back.
// Usage: node tools/gem-in-kaleidoscope.mjs <gem id> <out.png>
import { writeFile } from 'node:fs/promises';
import { withPage } from '../packages/gem-cli/with-page.mjs';
import { GEMS } from '../packages/kaleidoscope/scene.js';

const [gem, out] = process.argv.slice(2);
if (!GEMS.includes(gem) || !out) {
  console.error(`Usage: node tools/gem-in-kaleidoscope.mjs <gem id> <out.png>\nGems in the kaleidoscope: ${GEMS.join(', ')}`);
  process.exit(1);
}
const png = await withPage('packages/gem-cli/harness.html', {}, page => page.evaluate(async gem => {
  const load = name => import(`/packages/kaleidoscope/${name}.js`);
  const [{ createView, sampling }, { valuesOf }, { stoneLooks }] = await Promise.all(['view', 'knobs', 'scene'].map(load));
  const looks = stoneLooks({ seed: 1, stones: 2000, glass: 0 }).filter(l => l.material === gem);
  const cuts = [...new Set(looks.map(l => l.cut))], S = 260, TURNS = 8;
  const sheet = new OffscreenCanvas(S * TURNS, S * cuts.length), to = sheet.getContext('2d');
  const view = createView(new OffscreenCanvas(2 * S, 2 * S)), values = { ...valuesOf({ start: 'gemsOil', changes: {} }), mirrors: 2, n: 1 };
  view.resize(2 * S, 2 * S);
  // With n = 1 the upper half mirrors the lower one, so the stone lies whole in the lower half, and only that is kept.
  cuts.forEach((cut, j) => {
    for (let k = 0; k < TURNS; k++) {
      const pose = { x: 0, y: -0.5, r: 0.42, layer: 0, yaw: 40 * k, tilt: 0, gemTilt: 90 - 180 * k / (TURNS - 1), roll: 50 * k };
      view.draw([pose], [{ kind: 'gem', material: gem, cut }], values, { all: true, ...sampling(16) });
      to.drawImage(view.canvas, S / 2, S, S, S, k * S, j * S, S, S);
    }
  });
  const bytes = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/png' })).arrayBuffer());
  return btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
}, gem));
await writeFile(out, Buffer.from(png, 'base64'));

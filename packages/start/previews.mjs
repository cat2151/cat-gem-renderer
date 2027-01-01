#!/usr/bin/env node
// `npm run previews [name...]`: draws the pictures of the page list anew, after a page's look has changed.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withPage } from '../gem-cli/with-page.mjs';
import { showsOf } from '../gem-editor/shows.js';

// The list cuts the square to the shape of its tiles.
const SIZE = 640, QUALITY = 0.86;
const out = resolve(dirname(fileURLToPath(import.meta.url)), 'previews');

const tube = (start, time) => ({ path: `kaleidoscope/index.html?start=${start}`, api: 'kaleidoscope', options: { size: SIZE, passes: 16, time } });
const trip = (name, time) => ({ path: `${name}/index.html`, api: 'arcTrip', options: { width: SIZE, height: SIZE, time } });
/** The page of each picture and the moment (s) it shows, chosen so that no two look alike side by side. */
const PAGES = {
  'kaleidoscope-retro': tube('retro', 30), 'kaleidoscope-retro-oil': tube('retroOil', 14),
  'kaleidoscope-gems': tube('gems', 14), 'kaleidoscope-gems-oil': tube('gemsOil', 30),
  'arc-trip': trip('arc-trip', 4), 'kaleidoscope-3d': trip('kaleidoscope-3d', 25), 'kaleidoscope-3d-gems': trip('kaleidoscope-3d-gems', 4)
};

const webp = async (canvas, quality) => {
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality })).arrayBuffer()).toBase64();
};
const drawPage = ({ path, api, options }) => withPage(`packages/${path}`, {}, async page => {
  await page.waitForFunction(`window.${api}?.picture && document.getElementById('wait')?.hidden !== false`, null, { timeout: 90_000 });
  return page.evaluate(`(${webp})(window.${api}.picture(${JSON.stringify(options)}), ${QUALITY})`);
});
const drawGem = () => withPage('packages/gem-cli/harness.html', {}, async page => {
  await page.waitForFunction('window.gsrReady === true');
  const png = await page.evaluate(async ([p, size]) => {
    await window.gsr.init();
    return (await window.gsr.frame(window.gsr.normalize(p), { size, supersample: 2, passes: 16, frame: 36, frames: 360 }, false)).png;
  }, [showsOf('diamond').fire, SIZE]);
  return page.evaluate(`(async () => {
    const image = await createImageBitmap(await (await fetch('data:image/png;base64,${png}')).blob()), canvas = new OffscreenCanvas(${SIZE}, ${SIZE});
    canvas.getContext('2d').drawImage(image, 0, 0);
    return (${webp})(canvas, ${QUALITY});
  })()`);
});

const draw = { 'gem-editor': drawGem, ...Object.fromEntries(Object.entries(PAGES).map(([name, page]) => [name, () => drawPage(page)])) };
const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(draw);
const unknown = names.filter(name => !Object.hasOwn(draw, name));
if (unknown.length) throw Error(`no such picture: ${unknown.join(', ')} (there are ${Object.keys(draw).join(', ')})`);
await mkdir(out, { recursive: true });
for (const name of names) {
  const bytes = Buffer.from(await draw[name](), 'base64');
  await writeFile(resolve(out, `${name}.webp`), bytes);
  console.log(`${name}.webp ${Math.round(bytes.length / 1024)} KB`);
}

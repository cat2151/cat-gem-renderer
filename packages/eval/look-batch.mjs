// Draws many settings in one browser, about 0.1 s each, to compare looks by eye. gem-render.mjs starts a browser for each.
//
// Usage: node packages/eval/look-batch.mjs <list.json> <out dir> [<other checkout or copy of this repo to draw with>]
// list.json: [[name, params, options], ...]. A `gem` in params stands for the usual settings of that gem; options are
// those of render(), such as { "size": 800 }. Writes <out dir>/<name>.png.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { CHROMIUM_ARGS } from '../gem-cli/chromium-args.mjs';

const [list, out, site = join(import.meta.dirname, '../..')] = process.argv.slice(2);
if (!list || !out) { console.error('usage: node packages/eval/look-batch.mjs <list.json> <out dir> [<repo copy>]'); process.exit(2); }
mkdirSync(out, { recursive: true });
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url ?? '/');
  if (path === '/blank') { res.writeHead(200, { 'content-type': 'text/html' }).end(''); return; }
  let body;
  try { body = readFileSync(join(resolve(site), path)); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': 'text/javascript' }).end(body);
});
await new Promise(ok => server.listen(0, '127.0.0.1', () => ok(null)));
const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
const browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/blank`);
  for (const [name, params, options] of JSON.parse(readFileSync(list, 'utf8'))) {
    const url = await page.evaluate(async ([p, o]) => {
      const path = '/packages/gem/gem-renderer.js', m = await import(path), g = /** @type {any} */ (globalThis), r = g.look ??= m.createRenderer();
      const { gem, ...own } = p, { label, ...material } = m.MATERIALS[gem] ?? {};
      const i = r.render({ ...material, ...m.GEM_CUT[gem], bg: 'color', bgCol: '#19191b', ...own }, { size: 512, passes: 24, ...o });
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
      /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).putImageData(new ImageData(i.data, i.width, i.height), 0, 0);
      return c.toDataURL();
    }, [params, options ?? {}]);
    writeFileSync(join(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
} finally { await browser.close(); server.close(); }

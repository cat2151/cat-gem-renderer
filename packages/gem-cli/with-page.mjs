// Opens a page of this repository in a headless Chromium (WebGL2).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHROMIUM_ARGS } from './chromium-args.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json' };
function serve() {
  return new Promise(ok => {
    const srv = createServer(async (req, res) => {
      const p = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!p.startsWith(root + sep)) { res.writeHead(403).end(); return; }
      try { const body = await readFile(p); res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(body); }
      catch { res.writeHead(404).end(); }
    }).listen(0, '127.0.0.1', () => ok(srv));
  });
}

/**
 * Runs `use` with the page at `path` (from the repository root), then closes the browser and the server. `chrome`: see renderFrames().
 * @template T
 * @param {string} path
 * @param {{ chrome?: string }} options
 * @param {(page: import('playwright').Page) => Promise<T>} use
 */
export async function withPage(path, { chrome } = {}, use) {
  let chromium;
  try { ({ chromium } = await import('playwright')); }
  catch { throw Error('Playwright is missing: run "npm install" (and "npx playwright install chromium" unless you pass --chrome)'); }
  const srv = await serve();
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: chrome, args: CHROMIUM_ARGS });
    const page = await browser.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/${path}`);
    return await use(page);
  } finally { await browser?.close(); srv.close(); }
}

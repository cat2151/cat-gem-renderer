#!/usr/bin/env node
// `npm start`: serves the repository root and opens the page list in the default browser.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { extname, resolve, dirname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const PAGE = '/packages/start/';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };

async function handle(req, res) {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const p = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
    if (!p.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    const body = await readFile(p);
    res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end(); }
}

// 'free', 'ours' (this page list is already served there) or 'other'.
async function probe(port) {
  try {
    const res = await fetch(`http://localhost:${port}${PAGE}`, { signal: AbortSignal.timeout(3000) });
    return await res.text() === await readFile(resolve(here, 'index.html'), 'utf8') ? 'ours' : 'other';
  } catch (e) { return e.cause?.code === 'ECONNREFUSED' ? 'free' : 'other'; }
}

const portOf = server => /** @type {import('node:net').AddressInfo} */ (server.address()).port;

/**
 * Returns the page list's URL, and the server unless `port` already serves this repository. The port stays the same
 * whenever possible because browsers keep a page's saved data per port.
 */
export async function start(port) {
  const state = await probe(port);
  if (state === 'ours') return { url: `http://localhost:${port}${PAGE}` };
  const server = createServer(handle);
  await new Promise((ok, ng) => server.once('error', ng).listen(state === 'free' ? port : 0, '127.0.0.1', () => ok(null)));
  return { url: `http://localhost:${portOf(server)}${PAGE}`, server };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url, server } = await start(3000);
  console.log(server ? `${url} を開きます（止めるときは Ctrl+C）` : `${url} は配信中なので、そのまま開きます`);
  if (server && portOf(server) !== 3000) console.log('3000 番は別のサーバーが使っています。止めてからやり直すと、エディタの前回の調整が残っています');
  spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
}

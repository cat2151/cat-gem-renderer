import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { start } from './start.mjs';

const close = s => new Promise(ok => { s.closeAllConnections(); s.close(ok); });
async function freePort() {
  const s = createServer();
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  const { port } = s.address();
  await close(s);
  return port;
}

test('serves the page list, and every page it links to', async t => {
  const port = await freePort();
  const { url, server } = await start(port);
  t.after(() => close(server));
  assert.equal(new URL(url).port, String(port));
  const html = await (await fetch(url)).text();
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(m => new URL(m[1], url));
  assert.equal(links.length, 8);
  for (const l of links) {
    const res = await fetch(l);
    assert.equal(res.status, 200, l.href);
    assert.equal(res.headers.get('content-type'), 'text/html');
    await res.arrayBuffer();
  }
  const pictures = [...html.matchAll(/<img src="([^"]+)"/g)].map(m => new URL(m[1], url));
  assert.equal(new Set(pictures.map(String)).size, 8);
  for (const p of pictures) {
    const res = await fetch(p);
    assert.equal(res.status, 200, p.href);
    assert.equal(res.headers.get('content-type'), 'image/webp');
    await res.arrayBuffer();
  }
  const js = await fetch(new URL('../gem/gem-renderer.js', url));
  assert.equal(js.headers.get('content-type'), 'text/javascript');
  await js.arrayBuffer();
  assert.equal((await fetch(new URL('/packages/none.html', url))).status, 404);
});

test('a second start reuses the running server', async t => {
  const port = await freePort();
  const first = await start(port);
  t.after(() => close(first.server));
  const second = await start(port);
  assert.equal(second.server, undefined);
  assert.equal(second.url, first.url);
});

test('a port taken by another app is left alone', async t => {
  const other = createServer((req, res) => res.end('other app'));
  await new Promise(ok => other.listen(0, '127.0.0.1', ok));
  t.after(() => close(other));
  const { url, server } = await start(other.address().port);
  t.after(() => close(server));
  assert.notEqual(new URL(url).port, String(other.address().port));
  assert.equal((await fetch(url)).status, 200);
});

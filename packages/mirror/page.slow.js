// Opens packages/mirror/demo.html in headless Chromium and measures the folded image:
// pixels that the reflection group maps onto each other must match, the image must be the
// cell folded by `foldPoint` (so the shader and the JS fold agree), and R^k must darken
// the k = 1 images in linear light. Skipped when Playwright's Chromium is not installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TRIANGLE_R } from './mirror.js';
import { TOL, readCanvas, symmetry, rotate, reflect, translate, againstFold, againstTurned, luminanceByK } from './measure.js';
import { CHROMIUM_ARGS } from '../gem-cli/chromium-args.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };

let browser, srv, base, skip = false;
before(async () => {
  const { chromium } = await import('playwright');
  try { browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS }); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) { skip = true; return; } throw e; }
  srv = await new Promise(ok => {
    const s = createServer(async (req, res) => {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const p = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
      if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
      try { const body = await readFile(p); res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }).end(body); }
      catch { res.writeHead(404).end(); }
    }).listen(0, '127.0.0.1', () => ok(s));
  });
  base = `http://127.0.0.1:${srv.address().port}/packages/mirror/demo.html`;
});
after(async () => { await browser?.close(); srv?.close(); });

// Loads the demo and returns the folded view and the cell.
async function shot(t, query) {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.goto(base + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  return { view: await readCanvas(page, 'view'), cell: await readCanvas(page, 'cell') };
}

test('file:// shows how to open the page', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.goto(pathToFileURL(join(here, 'demo.html')).href);
  assert.match(await page.textContent('#err'), /npx serve \./);
  assert.ok(await page.isVisible('#err'));
});

for (const n of [6, 4]) {
  test(`two mirrors, n=${n}: rotation by ${360 / n}° and reflection in a mirror leave the image unchanged`, async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const cfg = { mirrors: 2, n }, a = Math.PI / n;
    const { view, cell } = await shot(t, `?mirrors=2&n=${n}&R=1`);
    const r1 = symmetry(view, cfg, rotate(2 * a)), r2 = symmetry(view, cfg, rotate(-2 * a));
    const m = symmetry(view, cfg, reflect({ x: Math.sin(a / 2), y: -Math.cos(a / 2) }));
    const ident = symmetry(view, cfg, rotate(a));            // a half step is not a symmetry: shows the check can fail
    const fold = againstFold(view, cell, cfg, 1);
    t.diagnostic(`rotation +: ${r1.mad.toFixed(3)} (${r1.n} px), rotation -: ${r2.mad.toFixed(3)}, reflection: ${m.mad.toFixed(3)} (${m.n} px), half-step rotation: ${ident.mad.toFixed(3)}, vs JS fold: ${fold.toFixed(3)}`);
    for (const r of [r1, r2, m]) { assert.ok(r.n > 10000); assert.ok(r.mad <= TOL, JSON.stringify(r)); }
    assert.ok(ident.mad > 4 * TOL, 'a non-symmetry must show a difference');
    assert.ok(fold <= TOL, `view vs JS fold: ${fold}`);
  });
}

test('three mirrors: lattice translations and reflection in an edge leave the image unchanged', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const cfg = { mirrors: 3 }, T = 3 * TRIANGLE_R, h = TRIANGLE_R / 2;
  const { view, cell } = await shot(t, '?mirrors=3&R=1');
  const res = {
    up: symmetry(view, cfg, translate(0, T)),
    right: symmetry(view, cfg, translate(T * Math.sqrt(3) / 2, -T / 2)),
    left: symmetry(view, cfg, translate(-T * Math.sqrt(3) / 2, -T / 2)),
    edge: symmetry(view, cfg, p => ({ x: p.x, y: 2 * h - p.y })),
    // About the triangle's lower vertex, where two mirrors meet at 60°.
    vertex120: symmetry(view, cfg, p => { const q = rotate(2 * Math.PI / 3)({ x: p.x, y: p.y + TRIANGLE_R }); return { x: q.x, y: q.y - TRIANGLE_R }; }),
  };
  const not = symmetry(view, cfg, translate(T / 2, 0));        // not in the group
  const fold = againstFold(view, cell, cfg, 1);
  t.diagnostic(Object.entries(res).map(([k, r]) => `${k}: ${r.mad.toFixed(3)} (${r.n} px)`).join(', ') + `, non-symmetry: ${not.mad.toFixed(3)}, vs JS fold: ${fold.toFixed(3)}`);
  for (const r of Object.values(res)) { assert.ok(r.n > 10000); assert.ok(r.mad <= TOL, JSON.stringify(r)); }
  assert.ok(not.mad > 4 * TOL, 'a non-symmetry must show a difference');
  assert.ok(fold <= TOL, `view vs JS fold: ${fold}`);
});

for (const cfg of [{ mirrors: 2, n: 6 }, { mirrors: 3 }]) {
  test(`${cfg.mirrors} mirrors: an angle turns the picture counter-clockwise by as much`, async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const query = `?mirrors=${cfg.mirrors}&n=${cfg.n ?? 6}&R=0.8`, deg = 20, angle = deg * Math.PI / 180;
    const { view: rest } = await shot(t, query), { view, cell } = await shot(t, `${query}&turn=${deg}`);
    const turned = againstTurned(view, rest, angle), other = againstTurned(view, rest, -angle), fold = againstFold(view, cell, { ...cfg, angle }, 0.8);
    t.diagnostic(`turned: ${turned.toFixed(3)}, the other way: ${other.toFixed(3)}, vs JS fold: ${fold.toFixed(3)}`);
    assert.ok(turned <= TOL, `turned: ${turned}`);
    assert.ok(other > 4 * TOL, 'the other way must show a difference');
    assert.ok(fold <= TOL, `view vs JS fold: ${fold}`);
  });
  test(`R=0.8, ${cfg.mirrors} mirrors: k=1 images are 0.8 × as bright as k=0 in linear light`, async t => {
    if (skip) return t.skip('Playwright Chromium is not installed');
    const { view, cell } = await shot(t, `?mirrors=${cfg.mirrors}&n=${cfg.n ?? 6}&R=0.8`);
    const [y0, y1] = luminanceByK(view, cfg), fold = againstFold(view, cell, cfg, 0.8);
    t.diagnostic(`k=0: ${y0.toFixed(4)}, k=1: ${y1.toFixed(4)}, ratio ${(y1 / y0).toFixed(4)}, vs JS fold with R^k: ${fold.toFixed(3)}`);
    assert.ok(Math.abs(y1 / y0 / 0.8 - 1) <= 0.03, `ratio ${y1 / y0}`);
    assert.ok(fold <= TOL, `view vs JS fold: ${fold}`);
  });
}

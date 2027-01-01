// The page list in headless Chromium. Skipped when Playwright's Chromium is not installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './start.mjs';

let browser, served, skip = false;
before(async () => {
  const { chromium } = await import('playwright');
  try { browser = await chromium.launch({ headless: true }); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) { skip = true; return; } throw e; }
  served = await start(0);
});
after(async () => { await browser?.close(); served?.server.closeAllConnections(); served?.server.close(); });

const look = page => page.evaluate(() => ({
  tiles: [...document.querySelectorAll('a')].map(a => { const { left, top, right, bottom } = a.getBoundingClientRect(); return { left, top, right, bottom }; }),
  shown: document.querySelectorAll('img.here').length, over: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
  button: (b => { const { left, top, right, bottom } = b.getBoundingClientRect(); return { left, top, right, bottom }; })(document.querySelector('button')),
  names: [...document.querySelectorAll('span')].map(s => { const r = document.createRange(); r.selectNodeContents(s); const { left, top, right, bottom } = r.getBoundingClientRect(); return { left, top, right, bottom }; }),
  cut: [...document.querySelectorAll('span')].filter(s => s.scrollWidth > s.clientWidth || s.getBoundingClientRect().top < s.parentElement.getBoundingClientRect().top).map(s => s.textContent)
}));

for (const [width, height, columns] of [[810, 910, 2], [1080, 700, 4], [1920, 960, 4], [800, 900, 2]]) for (const locale of ['ja-JP', 'en-US']) test(`at ${width}×${height} in ${locale} all pages are in ${columns} columns without scrolling, and the pictures come later without moving them`, async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ viewport: { width, height }, locale });
  t.after(() => page.close());
  /** @type {() => void} */ let send;
  const held = new Promise(ok => { send = () => ok(null); });
  await page.route('**/*.webp', async route => { await held; await route.continue(); });
  await page.goto(served.url, { waitUntil: 'domcontentloaded' });
  const early = await look(page);
  assert.equal(early.shown, 0);
  assert.equal(early.tiles.length, 8);
  assert.equal(new Set(early.tiles.map(b => b.left)).size, columns);
  assert.ok(early.over.every(o => o <= 0), String(early.over));
  assert.deepEqual(early.cut, []);
  const { left, top, right, bottom } = early.button;
  assert.equal(early.tiles.filter(b => left < b.right && b.left < right && top < b.bottom && b.top < bottom).length, 4, 'the button lies where four tiles meet');
  assert.ok(early.names.every(b => left >= b.right || b.left >= right || top >= b.bottom || b.top >= bottom), 'over no name');
  send();
  await page.waitForFunction(() => document.querySelectorAll('img.here').length === 8);
  assert.deepEqual((await look(page)).tiles, early.tiles);
});

for (const way of ['the button', '?random']) test(`${way} opens every page once before any again, never one twice in a row, and each at random`, async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'ja-JP' }), opened = [];
  t.after(() => page.close());
  await page.route(u => !u.pathname.endsWith('/start/') && !/\/(bag|language)\.js$/.test(u.pathname), route => route.request().isNavigationRequest() ? route.fulfill({ contentType: 'text/html', body: 'opened' }) : route.abort());
  let links;
  for (let i = 0; i < 24; i++) {
    await page.goto(served.url);
    links = await page.evaluate(() => [...document.links].map(a => a.href));
    const away = page.waitForURL(u => !u.pathname.endsWith('/start/'));
    if (way === '?random') await page.evaluate(() => { location.href = '?random'; });
    else await page.getByRole('button', { name: 'ランダム' }).click();
    await away;
    assert.notEqual(page.url(), opened.at(-1));
    opened.push(page.url());
    await page.goBack();
    assert.equal(page.url(), served.url, 'Back stays on the list');
  }
  const all = links.map(l => `${l}${l.includes('?') ? '&' : '?'}random`).sort();
  for (let i = 0; i < 24; i += 8) assert.deepEqual(opened.slice(i, i + 8).sort(), all, `round ${i / 8}`);
  assert.ok(new Set([0, 8, 16].map(i => opened.slice(i, i + 8).join())).size > 1, 'by chance');
});

test('a page opens without its picture', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const page = await browser.newPage({ locale: 'ja-JP' });
  t.after(() => page.close());
  await page.route('**/*.webp', route => route.abort());
  await page.goto(served.url);
  assert.equal((await look(page)).shown, 0);
  await Promise.all([page.waitForURL('**/gem-editor/'), page.getByText('宝石エディタ').click()]);
});

test('every text is in the language chosen on another page, or else in the browser\'s, and follows a change when Back brings the page as it was left', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/;
  for (const [locale, kept, want] of [['ja-JP', null, 'ja'], ['en-US', null, 'en'], ['fr-FR', null, 'en'], ['ja-JP', 'en', 'en'], ['en-US', 'ja', 'ja']]) {
    const page = await browser.newPage({ locale }), when = `${locale}, chosen: ${kept}`;
    const check = async (language, when) => {
      const { lang, texts } = await page.evaluate(() => ({ lang: document.documentElement.lang,
        texts: [document.title, ...[...document.querySelectorAll('span, button')].map(e => e.textContent), ...[...document.querySelectorAll('a, button')].map(e => /** @type {HTMLElement} */ (e).title)] }));
      assert.equal(lang, language, when);
      assert.equal(texts.length, 19);
      for (const text of texts) if (text !== 'Arc trip') assert.ok(text && JAPANESE.test(text) === (language === 'ja'), `${when}: ${text}`);
    };
    await page.goto(served.url);
    if (kept) { await page.evaluate(k => localStorage.setItem('language', k), kept); await page.reload(); }
    await check(want, when);
    const other = want === 'en' ? 'ja' : 'en';
    await page.evaluate(k => { localStorage.setItem('language', k); dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); }, other);
    await check(other, `${when}, then Back`);
    await page.close();
  }
});

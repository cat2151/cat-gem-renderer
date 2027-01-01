// Walks from the page list to the kaleidoscope and the gem editor in headless Chromium, on the server of `npm start`:
// the language chosen on one is the other's too. Skipped when Playwright's Chromium is not installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { CHROMIUM_ARGS } from '../gem-cli/chromium-args.mjs';
import { CONTROLS, TEXTS } from '../gem-editor/labels.js';
import { KNOBS } from '../kaleidoscope/knobs.js';
import { start } from '../start/start.mjs';
import { LANGUAGES, TO_PAGES, otherLanguage } from './language.js';

let browser, skip = false;
before(async () => {
  const { chromium } = await import('playwright');
  try { browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS }); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) { skip = true; return; } throw e; }
});
after(() => browser?.close());

test('a whole visit: the language chosen in the kaleidoscope is the editor\'s too, and the one chosen there is the kaleidoscope\'s when it is opened again', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { url, server } = await start(0), errors = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  t.after(async () => { await context.close(); server.closeAllConnections(); server.close(); assert.deepEqual(errors, []); });

  const visit = async (folder, ready) => {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.click(`a[href^="../${folder}/"]`);
    await page.waitForFunction(ready);
    return page;
  };
  const kaleidoscope = () => visit('kaleidoscope', () => document.body.dataset.ready === '1');
  const editor = () => visit('gem-editor', () => document.getElementById('language')?.textContent);
  const check = async (page, language, selector, text, when) => assert.deepEqual(
    await page.evaluate(s => [document.documentElement.lang, document.getElementById('language').textContent, document.querySelector(s).textContent], selector),
    [language, LANGUAGES[otherLanguage(language)], text[language]], when);
  const knob = KNOBS[0], turning = [`label:has(#${knob.id}) span`, knob.name], cut = ['#row-cut span', CONTROLS.cut], still = ['#still', TEXTS.still];

  let page = await kaleidoscope();
  await check(page, 'en', ...turning, 'the kaleidoscope opens in the browser\'s language');
  await page.mouse.click(300, 300);   // brings the panel
  await page.click('#language');
  await check(page, 'ja', ...turning, 'the kaleidoscope after a click');
  await page.close();

  page = await editor();
  for (const text of [cut, still]) await check(page, 'ja', ...text, 'the editor opens in the kaleidoscope\'s language');
  await page.click('#language');
  for (const text of [cut, still]) await check(page, 'en', ...text, 'the editor after a click');
  await page.close();

  page = await kaleidoscope();
  await check(page, 'en', ...turning, 'the kaleidoscope opened again');
  await page.close();
});

test('on every page with the button, it is at the right end of the bottom, below all other buttons and knobs, and the links to the page list and to the repository, in this order, at the left end of the same row', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { url, server } = await start(0);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ja-JP' });
  t.after(async () => { await context.close(); server.closeAllConnections(); server.close(); });
  for (const folder of ['gem-editor', 'kaleidoscope', 'arc-trip', 'kaleidoscope-3d', 'kaleidoscope-3d-gems']) {
    const page = await context.newPage();
    await page.goto(new URL(`../${folder}/`, url).href);
    await page.waitForFunction(() => document.getElementById('language')?.textContent, null, { timeout: 60000 });
    const { above, left, right, link, pages } = await page.evaluate(() => {
      const button = document.getElementById('language'), box = button.getBoundingClientRect(), row = button.parentElement.getBoundingClientRect();
      const a = document.querySelector('a[href="https://github.com/cat2151/cat-gem-renderer"]'), at = a?.getBoundingClientRect();
      const b = document.querySelector('a[href="../start/"]'), first = b?.getBoundingClientRect();
      const others = [...document.querySelectorAll('button, input, select, summary')].filter(e => e !== button && e.checkVisibility())   // without what is in a folded group
        .map(e => e.getBoundingClientRect());
      return { above: others.every(r => r.bottom <= box.top), left: box.left - row.left, right: row.right - box.right,
        link: at && { there: a.parentElement === button.parentElement, lines: a.getClientRects().length, gap: box.left - at.right, off: Math.abs(at.top + at.bottom - box.top - box.bottom)/2 },
        pages: first && { there: b.parentElement === button.parentElement, text: b.textContent, left: first.left - row.left, gap: at.left - first.right, off: Math.abs(first.top + first.bottom - box.top - box.bottom)/2 } };
    });
    assert.ok(above, `${folder}: below all others`);
    assert.ok(right <= 16.5 && left > right, `${folder}: at the right end`);
    assert.ok(link?.there && link.lines === 1 && link.gap > 0 && link.off < 2, `${folder}: the link to the repository before the button, ${JSON.stringify(link)}`);
    assert.ok(pages?.there && pages.text === TO_PAGES.name.ja && pages.left <= 16.5 && pages.gap > 0 && pages.off < 2, `${folder}: the link to the page list at the left end, ${JSON.stringify(pages)}`);
    await page.evaluate(() => /** @type {HTMLAnchorElement} */ (document.querySelector('a[href="../start/"]')).click());
    await page.waitForURL(url);
    await page.close();
  }
});

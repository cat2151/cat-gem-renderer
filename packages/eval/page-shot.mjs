#!/usr/bin/env node
// Writes a PNG of a whole local HTML page, in headless Chromium. Usage: node packages/eval/page-shot.mjs <html> <png> <width>
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [html, png, width] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: +width, height: 600 } });
  await page.goto(pathToFileURL(resolve(html)).href, { waitUntil: 'load' });
  const broken = await page.evaluate(() => [...document.images].filter(i => !(i.naturalWidth > 0)).map(i => i.getAttribute('src')));
  if (broken.length) throw Error('images did not load: ' + broken.join(', '));
  await page.screenshot({ path: resolve(png), fullPage: true });
} finally { await browser.close(); }

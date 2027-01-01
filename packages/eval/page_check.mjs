#!/usr/bin/env node
// Checks latest-calibration/index.html in headless Chromium: every <img> has loaded (naturalWidth > 0) and every
// example shows a FLIP mean. Usage: node packages/eval/page_check.mjs [expected example count]
// Prints the counts and exits 1 if an image is broken or the counts differ from the expected one.
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const want = process.argv[2] === undefined ? undefined : +process.argv[2];
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve(root, 'latest-calibration', 'index.html')).href, { waitUntil: 'load' });
  const r = await page.evaluate(() => ({
    sections: document.querySelectorAll('section').length,
    images: [...document.images].map(i => ({ src: i.getAttribute('src'), w: i.naturalWidth })),
    flips: [...document.querySelectorAll('.flip')].map(e => e.textContent).filter(t => /^\d+\.\d+$/.test(t)),
  }));
  const broken = r.images.filter(i => !(i.w > 0)).map(i => i.src);
  console.log(`examples ${r.sections}, images ${r.images.length} (broken ${broken.length}), FLIP values ${r.flips.join(' ')}`);
  for (const b of broken) console.log('broken:', b);
  const n = want ?? r.sections;
  const ok = n > 0 && broken.length === 0 && r.sections === n && r.images.length === 3 * n && r.flips.length === n;
  console.log(ok ? 'OK' : 'FAIL');
  process.exitCode = ok ? 0 : 1;
} finally { await browser.close(); }

#!/usr/bin/env node
// Copies what the web pages need, and nothing else, to _site/. Usage: node tools/build-site.mjs
// Jekyll then turns the READMEs into HTML in .github/workflows/deploy-pages.yml.
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), site = resolve(root, '_site');
// These run on the desk only.
const DESK = ['reference', 'eval', 'gem-cli'].map(name => resolve(root, 'packages', name));

await rm(site, { recursive: true, force: true });
const ROOT_FILES = ['index.html', 'LICENSE', 'README.ja.md', '_config.yml', 'googled947dc864c270e07.html'];
for (const name of ROOT_FILES) await cp(resolve(root, name), resolve(site, name));
// GitHub Pages' Jekyll skips a file named README.md unless it has front matter.
await writeFile(resolve(site, 'README.md'), '---\n---\n' + await readFile(resolve(root, 'README.md'), 'utf8'));
await cp(resolve(root, 'packages'), resolve(site, 'packages'), {
  recursive: true,
  filter: path => !DESK.includes(path) && !/\.(test|slow)\.js$|\.mjs$|\.d\.ts$|^__pycache__$/.test(basename(path))
});

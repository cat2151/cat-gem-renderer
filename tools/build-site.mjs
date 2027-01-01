#!/usr/bin/env node
// Copies what the web pages need, and nothing else, to _site/. Usage: node tools/build-site.mjs
import { cp, rm } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), site = resolve(root, '_site');
// These run on the desk only.
const DESK = ['reference', 'eval', 'gem-cli'].map(name => resolve(root, 'packages', name));

await rm(site, { recursive: true, force: true });
for (const name of ['index.html', 'LICENSE']) await cp(resolve(root, name), resolve(site, name));
await cp(resolve(root, 'packages'), resolve(site, 'packages'), {
  recursive: true,
  filter: path => !DESK.includes(path) && !/\.(test|slow)\.js$|\.mjs$|\.d\.ts$|^__pycache__$/.test(basename(path))
});

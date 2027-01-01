#!/usr/bin/env node
// Cat Gem Renderer — command line.
// Renders a params JSON into a numbered PNG sequence using the core module
// inside a headless Chromium (WebGL2).
import { readFile, writeFile, mkdir, readdir, rm, rename } from 'node:fs/promises';
import { extname, join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { animatedWebP, renderFrames } from './render-frames.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LATEST = join(root, 'latest-render-preview');

const HELP = `Usage: gem-render <params.json> [options]

<params.json> is a params object or the JSON the editor exports.
Writes <out>/<name>_000.png ... <name>_NNN.png and <name>.json (normalized params and render options).
Needs "npm install" and "npx playwright install chromium" (or --chrome).

Options:
  --out <dir>        output folder (default: ./frames)
  --name <prefix>    file name prefix (default: params file name)
  --size <px>        frame size in pixels (default: 512)
  --ss <1-4>         supersampling (default: 2)
  --passes <n>       anti-aliasing passes averaged per frame (default: 16; fewer is faster)
  --frames <n>       override the loop length in the params
  --frame <i>        render only frame i
  --set key=value    override one param (repeatable), e.g. --set color=#ff3355
  --env <file>       .hdr / .png / .jpg environment (sets env=custom)
  --chrome <path>    use this Chrome/Chromium instead of Playwright's
  -h, --help         show this help

Each run also replaces the contents of ${LATEST} with a copy for viewers:
<name>.webp (lossy looping animation at the export's fps, default 60) when several frames are rendered, <name>.png for one.`;

function parseArgs(argv) {
  const a = { set: [] };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => argv[++i];
    if (k === '-h' || k === '--help') a.help = true;
    else if (k === '--out') a.out = v(); else if (k === '--name') a.name = v();
    else if (k === '--size') a.size = +v(); else if (k === '--ss') a.ss = +v();
    else if (k === '--passes') a.passes = +v();
    else if (k === '--frames') a.frames = +v(); else if (k === '--frame') a.frame = +v();
    else if (k === '--set') a.set.push(v()); else if (k === '--env') a.env = v();
    else if (k === '--chrome') a.chrome = v();
    else if (!k.startsWith('-') && !a.params) a.params = k;
    else throw Error('unknown option ' + k);
  }
  return a;
}

// Empties the latest-run folder, then writes the file under a temporary name so a viewer never reads half of it.
async function writeLatest(file, data) {
  await mkdir(LATEST, { recursive: true });
  for (const e of await readdir(LATEST)) if (/\.(webp|png|jpg)(\.part)?$/i.test(e)) await rm(join(LATEST, e), { force: true });
  const dst = join(LATEST, file);
  await writeFile(dst + '.part', data); await rename(dst + '.part', dst);
  return dst;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.help || !a.params) { console.log(HELP); process.exit(a.help ? 0 : 1); }
  const raw = JSON.parse(await readFile(a.params, 'utf8'));
  const params = { ...(raw.params ?? raw) };              // accepts plain params or the editor's export metadata
  for (const s of a.set) { const i = s.indexOf('='); if (i < 1) throw Error('bad --set ' + s); params[s.slice(0, i)] = s.slice(i + 1); }
  if (a.frames) params.frames = a.frames;
  if (a.env) params.env = 'custom';
  const size = a.size || raw.size || 512, ss = a.ss || raw.supersample || 2;
  const out = resolve(a.out || 'frames'), name = a.name || basename(a.params, extname(a.params));

  await mkdir(out, { recursive: true });
  const lossy = [];
  let last, t0;
  const r = await renderFrames(params, { size, supersample: ss, passes: a.passes, frame: a.frame, env: a.env, chrome: a.chrome, onStart: () => { t0 = Date.now(); } }, async f => {
    const file = join(out, `${name}_${String(f.index).padStart(3, '0')}.png`);
    await writeFile(file, f.png);
    lossy.push(f.webp); last = f;
    process.stdout.write(`\r${f.done}/${f.total} ${file}`);
  });
  const anim = lossy.length > 1, fps = raw.fps || 60;
  const latest = await writeLatest(name + (anim ? '.webp' : '.png'), anim ? animatedWebP(lossy, last.width, last.height, Math.round(1000 / fps)) : last.png);
  await writeFile(join(out, `${name}.json`), JSON.stringify({ renderer: 'cat-gem-renderer', size, supersample: ss, frames: r.frames, params: r.params }, null, 1));
  console.log(`\nlatest: ${latest}`);
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
main().catch(e => { console.error('error:', e.message); process.exit(1); });

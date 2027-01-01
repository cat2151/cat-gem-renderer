#!/usr/bin/env node
// Renders a fixed set of cases through the CLI so a change can be checked against an earlier run.
// Usage: node tools/render-cases.mjs <outdir> [--set key=value ...] [--ref <dir>] [--size <px>] [--frames <n>]
// Cases: every packages/gem/examples/*.json, and every SUBJECTS entry, the gems and the things of metal, on the default
// params (its values set with --set, as the editor's chip does). Each case goes to <outdir>/<case>/<case>_NNN.png,
// rendered at --size (default 128) for --frames (default 16) frames; the extra --set values apply to all.
// The render time of each case is written to <outdir>/times.json.
// With --ref, each frame is compared with the same file under <dir>; one line per case gives the largest
// absolute byte difference (0 = pixel-identical) and the mean premultiplied RGB difference, and the exit
// code is 1 when any case differs. A case with no folder under <dir> is reported as "no ref" and not compared.
// The CLI replaces latest-render-preview/ on every case.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUBJECTS } from '../packages/gem/gem-renderer.js';
import { readPNG, compare } from './frame-stats.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(root, 'packages', 'gem-cli', 'gem-render.mjs'), EXAMPLES = join(root, 'packages', 'gem', 'examples');

function parseArgs(argv) {
  const a = { set: [], size: 128, frames: 16 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--set') a.set.push(argv[++i]); else if (k === '--ref') a.ref = argv[++i];
    else if (k === '--size') a.size = +argv[++i]; else if (k === '--frames') a.frames = +argv[++i];
    else if (!k.startsWith('-') && !a.out) a.out = resolve(k);
    else throw Error('unknown option ' + k);
  }
  if (!a.out) throw Error('Usage: node tools/render-cases.mjs <outdir> [--set key=value ...] [--ref <dir>] [--size <px>] [--frames <n>]');
  return a;
}

function cases(out) {
  const list = readdirSync(EXAMPLES).filter(f => extname(f) === '.json').sort()
    .map(f => ({ name: basename(f, '.json'), json: join(EXAMPLES, f), set: [] }));
  const empty = join(out, 'default.json');
  writeFileSync(empty, '{}\n');
  for (const [k, m] of Object.entries(SUBJECTS))
    list.push({ name: 'mat-' + k, json: empty, set: Object.entries(m).filter(([q]) => q !== 'label').map(([q, v]) => `${q}=${v}`) });
  return list;
}

function main() {
  const a = parseArgs(process.argv.slice(2));
  mkdirSync(a.out, { recursive: true });
  const times = {};
  let differs = false, missing = 0;
  for (const c of cases(a.out)) {
    const dir = join(a.out, c.name), args = [CLI, c.json, '--out', dir, '--name', c.name, '--size', String(a.size), '--frames', String(a.frames)];
    for (const s of [...c.set, ...a.set]) args.push('--set', s);
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
    if (r.status !== 0) throw Error(`${c.name}: CLI failed\n${r.stdout}\n${r.stderr}`);
    const t = /done in ([\d.]+)s/.exec(r.stdout);
    times[c.name] = t ? +t[1] : null;
    let line = `${c.name.padEnd(16)} ${String(times[c.name]).padStart(6)}s`;
    if (a.ref && !existsSync(join(a.ref, c.name))) { line += '  no ref'; missing++; }
    else if (a.ref) {
      let max = 0, mean = 0, n = 0;
      for (const f of readdirSync(dir).filter(f => extname(f) === '.png').sort()) {
        const d = compare(readPNG(readFileSync(join(dir, f))), readPNG(readFileSync(join(a.ref, c.name, f))));
        max = Math.max(max, d.max); mean += d.mean; n++;
      }
      if (max) differs = true;
      line += `  refmax ${String(max).padStart(3)}  refmean ${(mean / n).toFixed(3)}`;
    }
    console.log(line);
  }
  writeFileSync(join(a.out, 'times.json'), JSON.stringify(times, null, 1) + '\n');
  if (a.ref) {
    console.log((differs ? 'DIFFERS from ' : 'IDENTICAL to ') + a.ref + (missing ? ` (${missing} case(s) not in it)` : ''));
    process.exit(differs ? 1 : 0);
  }
}
main();

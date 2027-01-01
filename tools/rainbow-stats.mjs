#!/usr/bin/env node
// Renders the dispersion cases through the CLI and prints, per case, the numbers that show whether the
// rainbow colours run smoothly: `rough` (see frame-stats.mjs; mean over the frames), `flicker` = mean absolute
// difference between neighbouring frames, `truth` = mean absolute premultiplied RGB difference from the same
// frame under the truth folder, the alpha-weighted mean R,G,B, and the CLI's render time.
// Usage: node tools/rainbow-stats.mjs <outdir> [--truth <dir>] [--make-truth] [--ss <n>] [--size <px>] [--frames <n>] [--no-render]
//   --make-truth  render the truth cases instead (spec 8, supersample 4 unless --ss is given) into <outdir>
//   --truth <dir> compare the strong-dispersion (fan) cases with <dir>/fan-none and <dir>/fan-tw
//   --no-render   measure the PNGs already in <outdir> (the times come from <outdir>/summary.json)
// Cases: a nearly colourless stone with strong dispersion (fan: ior 2.2, disp 0.16) at spec 3, 6 and 1 and the default Diamond, each with anim=none and the
// default twinkle; 128 px and 16 frames unless given. Writes <outdir>/<case>/f_NNN.png and <outdir>/summary.json.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPNG, stats, compare } from './frame-stats.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(root, 'packages', 'gem-cli', 'gem-render.mjs');
const FAN = ['ior=2.2', 'disp=0.16', 'color=#e8f4ff', 'dens=0.15'];
/** @type {[string, string[]][]} */
const CASES = [
  ['fan3-none', [...FAN, 'spec=3', 'anim=none']], ['fan3-tw', [...FAN, 'spec=3']],
  ['fan6-none', [...FAN, 'spec=6', 'anim=none']], ['fan6-tw', [...FAN, 'spec=6']],
  ['fan1-none', [...FAN, 'spec=1', 'anim=none']], ['fan1-tw', [...FAN, 'spec=1']],
  ['dia-none', ['anim=none']], ['dia-tw', []]
];
/** @type {[string, string[]][]} */
const TRUTH_CASES = [['fan-none', [...FAN, 'spec=8', 'anim=none']], ['fan-tw', [...FAN, 'spec=8']]];

function parseArgs(argv) {
  const a = { size: 128, frames: 16 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--truth') a.truth = resolve(argv[++i]); else if (k === '--make-truth') a.makeTruth = true;
    else if (k === '--ss') a.ss = +argv[++i]; else if (k === '--size') a.size = +argv[++i];
    else if (k === '--frames') a.frames = +argv[++i]; else if (k === '--no-render') a.noRender = true;
    else if (!k.startsWith('-') && !a.out) a.out = resolve(k);
    else throw Error('unknown option ' + k);
  }
  if (!a.out) throw Error('Usage: node tools/rainbow-stats.mjs <outdir> [--truth <dir>] [--make-truth] [--ss <n>] [--size <px>] [--frames <n>] [--no-render]');
  a.ss ??= a.makeTruth ? 4 : 2;
  return a;
}

function main() {
  const a = parseArgs(process.argv.slice(2));
  mkdirSync(a.out, { recursive: true });
  const empty = join(a.out, 'default.json'), old = a.noRender ? JSON.parse(readFileSync(join(a.out, 'summary.json'), 'utf8')) : {};
  writeFileSync(empty, '{}\n');
  const rows = {};
  for (const [name, set] of a.makeTruth ? TRUTH_CASES : CASES) {
    const dir = join(a.out, name);
    let time = old[name]?.time ?? null;
    if (!a.noRender) {
      const args = [CLI, empty, '--out', dir, '--name', 'f', '--size', String(a.size), '--frames', String(a.frames), '--ss', String(a.ss)];
      for (const s of set) args.push('--set', s);
      const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
      if (r.status !== 0) throw Error(`${name}: CLI failed\n${r.stdout}\n${r.stderr}`);
      time = +/done in ([\d.]+)s/.exec(r.stdout)[1];
    }
    const files = readdirSync(dir).filter(f => f.endsWith('.png')).sort(), tdir = a.truth && name.startsWith('fan') ? join(a.truth, name.replace(/^fan\d/, 'fan')) : null;
    let prev = null, rough = 0, flicker = 0, truth = 0, nt = 0, R = 0, G = 0, B = 0;
    for (const f of files) {
      const img = readPNG(readFileSync(join(dir, f))), s = stats(img, { x: 0, y: 0, w: img.width, h: img.height }, prev);
      rough += s.rough; R += s.R; G += s.G; B += s.B; if (prev) flicker += s.diff;
      if (tdir && existsSync(join(tdir, f))) { truth += compare(img, readPNG(readFileSync(join(tdir, f)))).mean; nt++; }
      prev = img;
    }
    const n = files.length;
    rows[name] = { time, rough: rough / n, flicker: n > 1 ? flicker / (n - 1) : 0, truth: nt ? truth / nt : null, R: R / n, G: G / n, B: B / n };
    const r = rows[name];
    console.log(`${name.padEnd(10)} time ${String(time).padStart(5)}s  rough ${r.rough.toFixed(3)}  flicker ${r.flicker.toFixed(3)}  truth ${r.truth === null ? '    -' : r.truth.toFixed(3)}  RGB ${[r.R, r.G, r.B].map(v => v.toFixed(2)).join(',')}`);
  }
  writeFileSync(join(a.out, 'summary.json'), JSON.stringify(rows, null, 1) + '\n');
}
main();

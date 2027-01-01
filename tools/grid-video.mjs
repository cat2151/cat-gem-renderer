#!/usr/bin/env node
// `node tools/grid-video.mjs <out.mp4>`: a minute that shows all eight pages, to post on Bluesky: first all of them at
// once, in four columns and two rows, then one after another. Needs ffmpeg on the PATH.
// The clips it is put together from stay in `<out.mp4>.clips/` and are not drawn again, so another order or length of the
// shots takes only the encoding. Remove a clip there to have it drawn anew, after a change of its page or of its `draw`.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, rename, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { withPage } from '../packages/gem-cli/with-page.mjs';
import { showsOf } from '../packages/gem-editor/shows.js';

// Bluesky takes up to 300 MB (of 1000 × 1000 bytes) and 10 minutes. It shows the movie anew encoded at about 3 Mbit/s,
// with 720 pixels on the short side and at most 30 frames a second. So little holds the patterns of one page, but not
// those of eight. The picture is square because the pages' are, and because a phone shows it larger than a wide one.
const LIMIT = 300e6, AIM = 285e6;
// Twice the pixels shown, for smooth lines.
const SIZE = 1440, FPS = 30, COLUMNS = 4;
// Seconds of every clip, of which a shot may show fewer; and of the darkness between two shots, on each side.
const CLIP = 5, FADE = 0.2;

const [out] = process.argv.slice(2);
if (!out) throw Error('usage: node tools/grid-video.mjs <out.mp4>');

/** Runs ffmpeg. `feed` writes its input. */
async function ffmpeg(args, feed) {
  const child = spawn('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args], { stdio: [feed ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  const ended = once(child, 'close').then(([code]) => { if (code) throw Error(`ffmpeg ended with ${code}`); });
  const fed = feed && (async () => {
    child.stdin.on('error', () => {});   // ffmpeg's own message tells more
    try { await feed(async png => { if (!child.stdin.write(png)) await Promise.race([once(child.stdin, 'drain'), ended]); }); }
    finally { child.stdin.end(); }
  })();
  await Promise.all([ended, fed]);
}

/** A page with a picture(), from the moment `from` (s) on: the trips begin in the dark. */
const page = (path, api, options, from) => write => withPage(`packages/${path}`, {}, async page => {
  await page.waitForFunction(`window.${api}?.picture && document.getElementById('wait')?.hidden !== false`, null, { timeout: 90_000 });
  for (let i = 0; i < CLIP * FPS; i++) {
    const png = await page.evaluate(`(async () => {
      const blob = await window.${api}.picture(${JSON.stringify({ ...options, time: from + i / FPS })}).convertToBlob({ type: 'image/png' });
      return new Uint8Array(await blob.arrayBuffer()).toBase64();
    })()`);
    await write(Buffer.from(png, 'base64'));
  }
});
const tube = (start, from) => page(`kaleidoscope/index.html?start=${start}`, 'kaleidoscope', { size: SIZE, passes: 4 }, from);
const trip = (name, from) => page(`${name}/index.html`, 'arcTrip', { width: SIZE, height: SIZE }, from);
/** What the gem editor can show. Its loops are counted in 60 frames a second. */
const gem = (name, show, more) => write => withPage('packages/gem-cli/harness.html', {}, async page => {
  await page.waitForFunction('window.gsrReady === true');
  await page.evaluate(() => window.gsr.init());
  const params = await page.evaluate(p => window.gsr.normalize(p), { ...showsOf(name)[show], ...more });
  for (let i = 0; i < CLIP * FPS; i++) {
    const options = { size: SIZE, supersample: 1, passes: 4, frame: i * 60 / FPS % params.frames, frames: params.frames };
    await write(Buffer.from(await page.evaluate(async ([p, o]) => (await window.gsr.frame(p, o, false)).png, [params, options]), 'base64'));
  }
});

// One gem of the editor, then each page before those that grew out of it, then more of the editor's gems, and the gold bar
// at the end. The bar is as near as the editor lets one come, where its ends leave the picture.
const SHOTS = [
  { name: 'diamond', seconds: 3, draw: gem('diamond', 'fire') },
  { name: 'kaleidoscope-retro', seconds: 5, draw: tube('retro', 30) },
  { name: 'kaleidoscope-retro-oil', seconds: 5, draw: tube('retroOil', 14) },
  { name: 'kaleidoscope-gems', seconds: 5, draw: tube('gems', 14) },
  { name: 'kaleidoscope-gems-oil', seconds: 5, draw: tube('gemsOil', 30) },
  { name: 'arc-trip', seconds: 5, draw: trip('arc-trip', 4) },
  { name: 'kaleidoscope-3d', seconds: 5, draw: trip('kaleidoscope-3d', 25) },
  { name: 'kaleidoscope-3d-gems', seconds: 5, draw: trip('kaleidoscope-3d-gems', 4) },
  { name: 'ruby', seconds: 3, draw: gem('ruby', 'glow') },
  { name: 'zircon', seconds: 3, draw: gem('zircon', 'glitterBlue') },
  { name: 'jade', seconds: 3, draw: gem('jade', 'mellowGreen') },
  { name: 'black-opal', seconds: 3, draw: gem('blackOpal', 'room') },
  { name: 'gold-bar', seconds: 5, draw: gem('goldBar', 'flowing', { pad: -0.25 }) }
];
/** As the page list has them. */
const GRID = ['diamond', 'kaleidoscope-gems', 'kaleidoscope-gems-oil', 'kaleidoscope-3d-gems', 'arc-trip', 'kaleidoscope-retro', 'kaleidoscope-retro-oil', 'kaleidoscope-3d'];
const SECONDS = CLIP + SHOTS.reduce((sum, shot) => sum + shot.seconds, 0);

const dir = `${out}.clips`;
await mkdir(dir, { recursive: true });
const fileOf = name => join(dir, `${name}.mkv`);
// One at a time: several browsers at this size take more memory than 16 GB leave beside other programs.
for (const { name, draw } of SHOTS) {
  if (existsSync(fileOf(name))) continue;
  const since = performance.now(), part = join(dir, 'part.mkv');
  await ffmpeg(['-f', 'image2pipe', '-framerate', `${FPS}`, '-c:v', 'png', '-i', '-', '-c:v', 'libx264rgb', '-preset', 'veryfast', '-crf', '4', part], draw);
  await rename(part, fileOf(name));
  console.log(`${name} ${Math.round((performance.now() - since) / 1000)} s`);
}

const tile = SIZE / COLUMNS, rows = GRID.length / COLUMNS;
const layout = GRID.map((_, i) => `${i % COLUMNS * tile}_${Math.floor(i / COLUMNS) * tile}`).join('|');
const starts = SHOTS.map((_, i) => CLIP + SHOTS.slice(0, i).reduce((sum, shot) => sum + shot.seconds, 0));
const filter = [
  ...GRID.map((_, i) => `[${i}]scale=${tile}:${tile}:flags=lanczos[t${i}]`),
  `${GRID.map((_, i) => `[t${i}]`).join('')}xstack=inputs=${GRID.length}:layout=${layout},pad=${SIZE}:${SIZE}:0:${(SIZE - rows * tile) / 2},setsar=1[all]`,
  ...SHOTS.map(({ seconds }, i) => `[${GRID.length + i}]trim=duration=${seconds},setpts=PTS-STARTPTS,setsar=1[s${i}]`),
  `[all]${SHOTS.map((_, i) => `[s${i}]`).join('')}concat=n=${SHOTS.length + 1},`
    // from one to the next through black
    + starts.map(at => `fade=t=out:st=${at - FADE}:d=${FADE}:enable='between(t,${at - FADE},${at - 0.001})',fade=t=in:st=${at}:d=${FADE}:enable='between(t,${at},${at + FADE})'`).join(',')
    + ',scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p'
].join(';');
// With as many threads for each as there are cores, so many inputs take gigabytes.
const inputs = [...GRID, ...SHOTS.map(shot => shot.name)].flatMap(name => ['-threads', '1', '-i', fileOf(name)]);
const encode = (rate, pass, ...to) => ffmpeg([...inputs, '-filter_complex', filter, '-c:v', 'libx264', '-preset', 'medium',
  '-b:v', `${Math.floor(rate)}`, '-pass', `${pass}`, '-passlogfile', join(dir, 'pass'),
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', ...to]);
// ffmpeg does not meet the rate exactly. If the movie is too large, a lower one makes up for it.
for (let rate = AIM * 8 / SECONDS, size = Infinity; size > LIMIT; rate *= AIM / size) {
  await encode(rate, 1, '-f', 'null', '-');
  await encode(rate, 2, '-movflags', '+faststart', out);
  ({ size } = await stat(out));
  console.log(`${out} ${(size / 1e6).toFixed(1)} MB`);
}

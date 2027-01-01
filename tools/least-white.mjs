#!/usr/bin/env node
// Finds how a gem had best lie on its table, so that the largest white patch on it in ANY frame of its motion is as small
// as can be (docs/adr/0038). Run it for every new show on a table, and for a gem whose cut or place has changed.
// Usage: node tools/least-white.mjs <gem.show> ...      such as tourmaline.salon; about a minute each
// Prints the largest patch now, then the best values found, each as a share of the gem's area and with its frame.
// White is every channel over 200 of 255: a sheet of pale grey looks as white as one of 255 beside a dark gem.
// Tries `facing` in steps of 15 degrees, or `tilt` in steps of 2 on the table that turns with the gem, at 60 moments each,
// then the best three and those 5 degrees beside them (`tilt`: 1) at every frame. A try ends as soon as it has lost.
import { withPage } from '../packages/gem-cli/with-page.mjs';
import { PLACES, SUBJECTS } from '../packages/gem/gem-renderer.js';
import { showsOf } from '../packages/gem-editor/shows.js';

const only = process.argv.slice(2);
if (!only.length || only.some(id => { const [gem, show] = id.split('.'); return !SUBJECTS[gem] || !PLACES[showsOf(gem)[show]?.bg]?.kind; })) { console.error('usage: node tools/least-white.mjs <gem.show> ...'); process.exit(2); }
await withPage('packages/gem-cli/harness.html', {}, async page => {
  await page.waitForFunction('window.gsrReady === true');
  await page.evaluate(async () => {
    const G = await import(new URL('../gem/gem-renderer.js', location.href).href), r = G.createRenderer(), S = 192;
    /** @type {any} */ (window).measure = async (p, frame) => {
      p = G.normalizeParams(p); await G.loadPlace(p.bg);
      const draw = (q, passes) => r.render(q, { size: S, supersample: 1, passes, frame }).data;
      const bare = { ...p, bloomI: 0, starI: 0, linger: 0, tone: 'clamp' };
      const dark = Uint8ClampedArray.from(draw({ ...bare, exp: 0 }, 3)), light = Uint8ClampedArray.from(draw({ ...bare, exp: 1e5 }, 3)), a = draw(p, 8);
      const W = new Uint8Array(S * S); let n = 0, blot = 0;
      for (let k = 0; k < S * S; k++) {
        const i = 4 * k; if (Math.max(light[i] - dark[i], light[i + 1] - dark[i + 1], light[i + 2] - dark[i + 2], light[i + 3] - dark[i + 3]) < 60) continue;
        n++; if (Math.min(a[i], a[i + 1], a[i + 2]) > 200) W[k] = 1;
      }
      for (let k = 0; k < S * S; k++) if (W[k]) {
        const todo = [k]; W[k] = 0; let size = 0;
        while (todo.length) { const j = todo.pop(), x = j % S; size++; for (const m of [x > 0 ? j - 1 : -1, x < S - 1 ? j + 1 : -1, j - S, j + S]) if (m >= 0 && W[m]) { W[m] = 0; todo.push(m); } }
        blot = Math.max(blot, size);
      }
      return blot / n;
    };
  });
  for (const id of only) {
    const [gem, show] = id.split('.'), p = showsOf(gem)[show], N = p.frames, turns = PLACES[p.bg].turns;
    const key = turns ? 'tilt' : 'facing', wide = turns ? [25, 27, 29, 31, 33, 35, 37, 39] : Array.from({ length: 24 }, (_, i) => (i * 75) % 360 - 180);
    const worstOf = async (value, frames, limit) => {
      let worst = 0, where = 0;
      for (const f of frames) {
        const blot = await page.evaluate(([p, f]) => /** @type {any} */ (window).measure(p, f), [{ ...p, [key]: value }, f]);
        if (blot > worst) { worst = blot; where = f; }
        if (worst >= limit) break;
      }
      return { value, worst, where };
    };
    const coarse = [], third = () => coarse.length < 3 ? 1 : coarse[2].worst;
    for (const value of wide) { coarse.push(await worstOf(value, Array.from({ length: 60 }, (_, k) => (k * 23) % 60 * N / 60 | 0), third())); coarse.sort((a, b) => a.worst - b.worst); }
    const every = Array.from({ length: N }, (_, k) => (k * 37) % N), beside = turns ? 1 : 5, found = [], seen = new Set();
    for (const { value, where } of coarse.slice(0, 3)) for (const v of [value, value - beside, value + beside]) {
      if (seen.has(v)) continue; seen.add(v);
      const r = await worstOf(v, new Set([where, ...every]), found[0]?.worst ?? 1);
      if (r.worst < (found[0]?.worst ?? 1)) found.unshift(r);
    }
    const now = await worstOf(p[key], every, 2);
    console.log(id, `now ${key} ${p[key]} ${(100 * now.worst).toFixed(1)}% at ${now.where} | best`, found.slice(0, 3).map(r => `${key} ${r.value} ${(100 * r.worst).toFixed(1)}% at ${r.where}`).join(' | '));
  }
});

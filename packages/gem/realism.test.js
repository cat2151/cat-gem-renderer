import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, METALWORK, GEM_CUT, DEFAULT_PARAMS, normalizeParams } from './gem-renderer.js';
import { ACCURACY } from './accuracy.js';
import { REAL_STONES, PARAM_GROUPS, colorFits, realismOf, marksOf } from './realism.js';

test('every stone has real values', () => {
  assert.deepEqual(Object.keys(REAL_STONES).sort(), Object.keys(MATERIALS).sort());
});

test('index and dispersion each rest on two or more sources, and the typical value is in the range', () => {
  for (const [gem, real] of Object.entries(REAL_STONES)) for (const q of ['ior', 'disp']) {
    if (q === 'disp' && !real.disp) continue;
    const [lo, hi] = real[q], hosts = new Set(real.sources[q].map(u => new URL(u).host));
    assert.ok(new Set(real.sources[q]).size >= 2, `${gem} ${q} sources`);
    assert.ok(hosts.size >= 2, `${gem} ${q} publishers`);
    assert.ok(lo <= real.typical[q] && real.typical[q] <= hi, `${gem} ${q} typical`);
  }
  for (const [gem, real] of Object.entries(REAL_STONES)) if (real.color) assert.ok(real.sources.color.length >= 2, `${gem} color sources`);
});

test('no example colour is ruled out', () => {
  for (const gem of Object.keys(REAL_STONES)) {
    assert.ok(colorFits(gem, MATERIALS[gem].color), gem);
    if (MATERIALS[gem].color2) assert.ok(colorFits(gem, MATERIALS[gem].color2), `${gem} color2`);
  }
});

test('colours the sources give a stone, and doubtful ones, are not ruled out', () => {
  const possible = {
    ruby: ['#ff70a0', '#ff5020', '#c01070', '#7a3018'],          // pinkish, orangey, purplish, brownish
    sapphire: ['#ff9ec8', '#ffb090', '#ffffff', '#30c060', '#ffd040', '#8040e0', '#707070'],
    emerald: ['#00b0a0', '#80e040'],
    amethyst: ['#e8d8ff', '#a02080', '#6a30ff'],
    citrine: ['#fff4c0', '#ff8020', '#e0e060'],
    aquamarine: ['#f4fcff', '#60e0b0', '#4080ff'],
    peridot: ['#fbfff4', '#f0f080', '#806020', '#40c040'],
    tourmaline: ['#ffd0e0', '#e01030', '#d060ff'],
    garnet: ['#e04010', '#800060', '#1a0204'],
    phosphophyllite: ['#f4fffc', '#60d0c0'],
    demantoid: ['#b0e040', '#209040'],
    zircon: ['#3080ff'],
    diamond: ['#3a6cff', '#ff0000'], topaz: ['#3a6cff', '#ff0000'], sphalerite: ['#3a6cff', '#ff0000', '#ffffff']
  };
  for (const [gem, colors] of Object.entries(possible)) for (const c of colors) assert.ok(colorFits(gem, c), `${gem} ${c}`);
});

test('a colour the name cannot carry is ruled out', () => {
  const impossible = {
    ruby: ['#3a6cff', '#22d07a', '#ffffff'], sapphire: ['#ff1020'], emerald: ['#ff3355', '#3a6cff', '#ffffff'],
    amethyst: ['#22d07a', '#ffd84a'], citrine: ['#3a6cff', '#c86cff'], aquamarine: ['#ff3355', '#ffd84a'],
    peridot: ['#3a6cff', '#ff3355'], tourmaline: ['#22d07a', '#3a6cff'], garnet: ['#22d07a', '#3a6cff'],
    phosphophyllite: ['#ff3355'], demantoid: ['#3a6cff'], zircon: ['#ff3355', '#ffffff']
  };
  for (const [gem, colors] of Object.entries(impossible)) for (const c of colors) assert.ok(!colorFits(gem, c), `${gem} ${c}`);
});

/* judging a params object */

const DEFAULT_OF = gem => normalizeParams({ ...MATERIALS[gem], ...GEM_CUT[gem] });
const judged = (gem, change = {}) => realismOf({ ...DEFAULT_OF(gem), ...change }, gem);
const marked = (gem, change = {}) => marksOf({ ...DEFAULT_OF(gem), ...change }, gem);

test('the default diamond', () => {
  const r = realismOf({}, 'diamond');
  assert.equal(r.stone, 'Real values (diamond)');
  assert.deepEqual(r.cameraEffects, ['Star', 'Bloom', 'Rainbow rays']);
  assert.deepEqual(r.altered, ['Saturation 1.1×']);
  assert.deepEqual(marksOf({}, 'diamond'), { sat: 'Altered', starI: 'Camera effect', bloomI: 'Camera effect', rain: 'Camera effect' });
});

test('every other real stone starts out with real values and its example colour', () => {
  const names = { tourmaline: 'pink tourmaline', zircon: 'blue zircon', blackOpal: 'black opal' };
  for (const [gem, { disp }] of Object.entries(REAL_STONES))
    assert.equal(judged(gem).stone, disp ? `Real values (${names[gem] ?? gem})` : `Real IOR (${names[gem] ?? gem}) · Real dispersion not known`);
});

test('camera effects show while they are in the picture', () => {
  const effects = change => judged('diamond', { starI: 0, bloomI: 0, ...change }).cameraEffects;
  assert.deepEqual(effects({}), [], 'rainbow rays need a star');
  assert.deepEqual(effects({ starI: 0.1, rain: 0 }), ['Star']);
  assert.deepEqual(effects({ bloomI: 0.1 }), ['Bloom']);
  assert.deepEqual(effects({ dof: 0.2 }), ['Depth of field']);
  assert.deepEqual(effects({ dof: 0.2, persp: false }), []);
  assert.deepEqual(effects({ mblur: 0.5 }), ['Motion blur']);
  assert.deepEqual(effects({ mblur: 0.5, anim: 'none' }), []);
  assert.deepEqual(marked('diamond', { starI: 0, bloomI: 0, sat: 1, dof: 0.2, mblur: 0.5 }), { dof: 'Camera effect', mblur: 'Camera effect' });
});

test('an afterglow shows while the picture moves, and shimmering rays while there is a star', () => {
  const effects = change => judged('diamond', { starI: 0, bloomI: 0, ...change }).cameraEffects;
  assert.deepEqual(effects({ linger: 5 }), ['Afterglow'], 'what is left of a flash shows without bloom and star too');
  for (const still of [{ anim: 'none' }, { amount: 0 }, { frames: 1 }]) assert.deepEqual(effects({ linger: 5, ...still }), [], JSON.stringify(still));
  assert.deepEqual(effects({ shimmer: 0.6 }), [], 'shimmering rays need a star');
  assert.deepEqual(effects({ starI: 0.1, rain: 0, shimmer: 0.6 }), ['Star', 'Shimmering rays']);
  assert.deepEqual(effects({ starI: 0.1, rain: 0, shimmer: 0.6, anim: 'none' }), ['Star', 'Shimmering rays'], 'the rays flutter around a still stone too');
  assert.deepEqual(marked('diamond', { starI: 0.1, rain: 0, bloomI: 0, sat: 1, shimmer: 0.6, linger: 5 }), { starI: 'Camera effect', shimmer: 'Camera effect', linger: 'Camera effect' });
});

test('saturation is altered in both directions, and not at 1', () => {
  assert.deepEqual(judged('diamond', { sat: 1 }).altered, []);
  assert.equal(marked('diamond', { sat: 1 }).sat, undefined);
  assert.deepEqual(judged('diamond', { sat: 0.5 }).altered, ['Saturation 0.5×']);
});

test('index and dispersion off the real value', () => {
  const twice = judged('diamond', { sat: 1, disp: 0.088 });
  assert.equal(twice.stone, 'Not real: Dispersion 2× (diamond 0.044 → 0.088)');
  assert.deepEqual(twice.altered, ['Dispersion 2×']);
  assert.equal(marked('diamond', { disp: 0.088 }).disp, '⚠ 2× real');
  assert.deepEqual(judged('diamond', { sat: 1, disp: 0.022 }).altered, ['Dispersion 0.5×']);
  const both = judged('ruby', { sat: 1, ior: 2.655, disp: 0.009 });
  assert.equal(both.stone, 'Not real: IOR 1.5× (ruby 1.77 → 2.655), Dispersion 0.5× (ruby 0.018 → 0.009)');
  assert.deepEqual(both.altered, ['IOR 1.5×', 'Dispersion 0.5×']);
  assert.equal(judged('topaz', { ior: 2.43 }).stone, 'Not real: IOR 1.5× (topaz 1.62 → 2.43)');
  // anywhere in the range of the sources is real
  assert.equal(judged('ruby', { ior: 1.757 }).stone, 'Real values (ruby)');
  assert.equal(judged('garnet', { disp: 0.022 }).stone, 'Real values (garnet)');
});

test('a dispersion no source gives is not compared, and the index still is', () => {
  const unknown = 'Real dispersion not known', stone = change => judged('phosphophyllite', { sat: 1, ...change });
  for (const disp of [0, 0.013, 0.2]) {
    assert.equal(stone({ disp }).stone, `Real IOR (phosphophyllite) · ${unknown}`);
    assert.deepEqual(stone({ disp }).altered, []);
    assert.equal(marked('phosphophyllite', { disp }).disp, undefined);
  }
  const off = stone({ ior: 3.22, disp: 0.2 });
  assert.equal(off.stone, `Not real: IOR 2× (phosphophyllite 1.61 → 3.22) · ${unknown}`);
  assert.deepEqual(off.altered, ['IOR 2×']);
  assert.equal(stone({ color: '#ff3355' }).stone, `Real IOR (phosphophyllite) · ${unknown} · ⚠ Not a phosphophyllite color`);
});

test('one step of a slider off the real value does not read as 1×', () => {
  assert.equal(marked('diamond', { disp: 0.045 }).disp, '⚠ 1.02× real');
  assert.equal(marked('diamond', { ior: 2.416 }).ior, '⚠ 0.9996× real');
  assert.equal(marked('diamond', { disp: 0 }).disp, '⚠ 0× real');
});

test('one wavelength is no dispersion, whatever the dispersion value', () => {
  const r = judged('diamond', { sat: 1, spec: 1, disp: 0.088 });
  assert.deepEqual(r.altered, ['No dispersion']);
  assert.equal(r.stone, 'Not real: Dispersion 2× (diamond 0.044 → 0.088)');
  assert.equal(marked('diamond', { spec: 1 }).spec, 'No dispersion');
  assert.deepEqual(judged('diamond', { sat: 1, spec: 8 }).altered, []);
});

test('the three states of a colour', () => {
  const changed = 'Color changed from the example', no = '⚠ Not a ruby color';
  assert.equal(marked('ruby').color, undefined);
  assert.equal(judged('ruby', { color: '#ff5577' }).stone, `Real values (ruby) · ${changed}`);
  assert.equal(marked('ruby', { color: '#ff5577' }).color, changed);
  assert.equal(judged('ruby', { color: '#3a6cff' }).stone, `Real values (ruby) · ${no}`);
  assert.equal(marked('ruby', { color: '#3a6cff' }).color, no);
  assert.equal(marked('ruby', { color2: '#3a6cff' }).color2, no);
  assert.equal(marked('ruby', { color2: '' }).color2, changed);
  assert.equal(marked('ruby', { dens: 2 }).dens, changed);
  assert.equal(marked('ruby', { fluor: 0.6 }).fluor, changed);
  assert.equal(marked('emerald', { color: '#ff3355' }).color, '⚠ Not an emerald color');
  assert.equal(marked('sapphire', { color: '#ff1020' }).color, '⚠ Not a sapphire color');
  assert.equal(marked('sapphire', { color: '#30c060' }).color, changed);
  assert.equal(marked('garnet', { color: '#22d07a' }).color, '⚠ Not a garnet color');
  assert.equal(marked('zircon', { color: '#ff3355' }).color, '⚠ Not a blue zircon color');
  for (const color of ['#ff0000', '#00ff00', '#0000ff']) assert.equal(marked('topaz', { color }).color, changed, color);
  assert.equal(marked('diamond', { color: '#3a6cff', dens: 1 }).color, changed);
});

test('without density the colour is not in the picture', () => {
  const change = { color: '#3a6cff', color2: '#22d07a', fluor: 0.5 };
  assert.deepEqual(judged('diamond', change), judged('diamond'));
  assert.deepEqual(marked('diamond', change), marked('diamond'));
  // a ruby without density is clear: that shows, and its colour params add nothing to it
  assert.deepEqual(judged('ruby', { dens: 0, ...change }), judged('ruby', { dens: 0 }));
  assert.deepEqual(marked('ruby', { dens: 0, ...change }), marked('ruby', { dens: 0 }));
  assert.equal(marked('ruby', { dens: 0 }).dens, '⚠ Not a ruby color');
});

test('stones with nothing real to compare with', () => {
  for (const gem of [null, undefined, 'moonstone', 'toString']) {
    const r = realismOf({ ior: 2.4, disp: 0.044, spec: 1 }, gem);
    assert.equal(r.stone, 'Unknown stone (nothing to compare with)');
    assert.equal(r.accuracy, 'Not checked yet');
    assert.deepEqual(r.altered, ['Saturation 1.1×', 'No dispersion']);
  }
  assert.equal(realismOf(MATERIALS.ruby, null).stone, 'Real values (ruby)', 'a nameless setting with the exact values of a stone');
});

test('accuracy: what the reference lacks', () => {
  assert.equal(judged('ruby').accuracy, 'Not confirmed: two-tone color');
  assert.equal(judged('ruby', { silk: 0.2 }).accuracy, 'Not confirmed: two-tone color and silk');
  assert.equal(judged('emerald', { silk: 0.2 }).accuracy, 'Not confirmed: silk');
  for (const gem of ['jade', 'amber']) assert.equal(judged(gem).accuracy, 'Not confirmed: uneven color', gem);
  for (const uneven of [{ mottle: 0.5 }, { patch: 0.5 }]) {
    assert.equal(judged('emerald', uneven).accuracy, 'Not confirmed: uneven color', JSON.stringify(uneven));
    assert.equal(judged('emerald', { ...uneven, dens: 0 }).accuracy, 'Checked for the default settings only', 'without absorption there is no colour to be uneven');
  }
  assert.equal(judged('emerald', { milk: 1, fluor: 0.2 }).accuracy, 'Not confirmed: fluorescence in a cloudy stone');
  assert.equal(judged('emerald', { milk: 1, fluor: 0.2, dens: 0 }).accuracy, 'Checked for the default settings only', 'nothing glows without absorption');
  for (const gem of ['opal', 'blackOpal']) assert.equal(judged(gem).accuracy, 'Not confirmed: play of color');
  assert.equal(judged('emerald', { opal: 0.5, silk: 0.2 }).accuracy, 'Not confirmed: silk and play of color');
  assert.equal(judged('opal', { opal: 0 }).accuracy, 'Not checked yet', 'the record of the opal has the play of color');
  assert.equal(judged('ruby', { color2: '' }).accuracy, 'Not checked yet', 'the record of the ruby is two-tone');
  assert.equal(judged('emerald', { fluor: 0.2 }).accuracy, 'Checked for the default settings only', 'the reference has the glow, the record does not');
});

test('accuracy: the color difference and its line', () => {
  const seen = new Set(), whole = Object.keys(MATERIALS).filter(gem => { const p = DEFAULT_OF(gem); return !p.color2 && !p.silk && !p.mottle && !p.patch && !p.opal; });   // the reference draws all there is to them
  assert.deepEqual(Object.keys(MATERIALS).filter(gem => !whole.includes(gem)), ['ruby', 'jade', 'amber', 'opal', 'blackOpal']);
  for (const gem of whole) {
    const { deltaE } = ACCURACY[gem], word = deltaE <= 2 ? 'Close to' : 'Differs from';
    assert.equal(judged(gem).accuracy, `${word} the reference (ΔE ${deltaE.toFixed(1)})`, gem);
    seen.add(word);
  }
  assert.equal(seen.size, 2);
});

test('accuracy: only what the picture is computed from leaves the checked settings', () => {
  const checked = judged('emerald').accuracy, only = 'Checked for the default settings only';
  for (const change of [{ ior: 1.58 }, { disp: 0.02 }, { color: '#30d070' }, { dens: 1 }, { spec: 8 }, { bounces: 8 }, { sTable: 0.6 }, { cut: 'brilliant' }])
    assert.equal(judged('emerald', change).accuracy, only, JSON.stringify(change));
  for (const change of [{ yaw: 90, tilt: 20 }, { fov: 50 }, { env: 'soft', envI: 2 }, { exp: 2, tone: 'clamp' }, { sat: 1.5 }, { starI: 0, dof: 0.3 }, { anim: 'spin' }, { bg: 'color' }, { crown: 40 }])
    assert.equal(judged('emerald', change).accuracy, checked, JSON.stringify(change));
});

test('accuracy: the cloudiness, the outline and the bubbles count', () => {
  const only = 'Checked for the default settings only';
  assert.match(judged('sapphire').accuracy, /the reference/);
  for (const change of [{ aspect: 1.5 }, { cut: 'cabochon' }, { milk: 1 }, { bubbles: 1 }, { bubbles: 12 }]) assert.equal(judged('sapphire', change).accuracy, only, JSON.stringify(change));
});
test('every param belongs to one group, and the group `none` shows nothing', () => {
  assert.deepEqual(Object.values(PARAM_GROUPS).flat().sort(), Object.keys(DEFAULT_PARAMS).sort());
  const other = { cut: 'step', env: 'soft', tone: 'clamp', bg: 'color', bgCol: '#ff0000', anim: 'spin' };
  for (const gem of ['diamond', 'ruby']) for (const k of PARAM_GROUPS.none) {
    const v = DEFAULT_PARAMS[k], p = { [k]: other[k] ?? (typeof v === 'boolean' ? !v : v + 1) };
    const { accuracy: a, ...before } = judged(gem), { accuracy: b, ...after } = judged(gem, p);
    assert.deepEqual(after, before, `${gem} ${k}`);
    assert.deepEqual(marked(gem, p), marked(gem), `${gem} ${k}`);
  }
});

/* a thing of metal */

const BAR = (({ label, ...bar }) => bar)(METALWORK.goldBar);

test('the gold bar is of the metal as measured, and has no reference to be close to', () => {
  const r = realismOf(BAR, 'goldBar');
  assert.equal(r.stone, 'Real values (gold)');
  assert.equal(r.accuracy, 'Not checked yet');
  assert.deepEqual(r.altered, ['Made-up marks on the narrower face', 'Saturation 1.1×']);
  assert.deepEqual(marksOf(BAR, 'goldBar'), { sat: 'Altered', stamp: 'Altered', bLean: 'Altered', starI: 'Camera effect', bloomI: 'Camera effect', rain: 'Camera effect' });
});

test('a metal is judged by nothing that a stone is judged by, whatever it is called', () => {
  for (const gem of ['goldBar', 'diamond', null, 'toString']) assert.deepEqual(realismOf(BAR, gem), realismOf(BAR, 'goldBar'), String(gem));
  for (const change of [{ ior: 1.2 }, { disp: 0.2 }, { color: '#3a6cff', dens: 2 }, { spec: 1 }, { under: 1 }, { opal: 1 }, { fluor: 1 }, { milk: 2 }, { bounces: 1 }]) {
    assert.deepEqual(realismOf({ ...BAR, ...change }, 'goldBar'), realismOf(BAR, 'goldBar'), JSON.stringify(change));
    assert.deepEqual(marksOf({ ...BAR, ...change }, 'goldBar'), marksOf(BAR, 'goldBar'), JSON.stringify(change));
  }
  // a metal there is not is drawn as the stone that the other params are of, and judged as that
  assert.equal(realismOf({ ...BAR, metal: 'unobtainium' }, null).stone, 'Real values (diamond)');
  assert.equal(realismOf({ ...BAR, metal: 'unobtainium', ior: 1.2 }, null).stone, 'Unknown stone (nothing to compare with)');
});

test('the marks of a bar are told as made up, and their face while it is the narrower one', () => {
  const told = change => realismOf({ ...BAR, sat: 1, ...change }, 'goldBar').altered, marks = change => marksOf({ ...BAR, sat: 1, starI: 0, bloomI: 0, ...change }, 'goldBar');
  assert.deepEqual(told({}), ['Made-up marks on the narrower face']);
  assert.deepEqual(marks({}), { stamp: 'Altered', bLean: 'Altered' });
  for (const bLean of [0, -14]) {
    assert.deepEqual(told({ bLean }), ['Made-up marks'], `as cast, or with upright sides: ${bLean}`);
    assert.deepEqual(marks({ bLean }), { stamp: 'Altered' });
  }
  for (const bLean of [14, 0, -14]) {
    assert.deepEqual(told({ stamp: 0, bLean }), [], `no marks, ${bLean}`);
    assert.deepEqual(marks({ stamp: 0, bLean }), {});
  }
  assert.deepEqual(told({ cut: 'octa' }), [], 'only a bar is marked');
});

test('how matt, how uneven and how weathered a metal is are settings that show nowhere', () => {
  for (const change of [{ rough: 0.5 }, { ripple: 1 }, { wear: 1 }, { bEdge: 0.2 }, { bLen: 2 }, { bHigh: 1 }]) {
    assert.deepEqual(realismOf({ ...BAR, ...change }, 'goldBar'), realismOf(BAR, 'goldBar'), JSON.stringify(change));
    assert.deepEqual(marksOf({ ...BAR, ...change }, 'goldBar'), marksOf(BAR, 'goldBar'), JSON.stringify(change));
  }
});

test('flakes brighter than a mirror are told, at the play of color too, and only while there are any', () => {
  assert.ok(judged('opal').altered.includes('Play of color 2×'));
  assert.ok(judged('blackOpal').altered.includes('Play of color 1.6×'));
  assert.equal(marked('opal').opal, 'Altered');
  assert.ok(!judged('opal', { opal: 0 }).altered.some(v => v.startsWith('Play')));
  assert.equal(marked('opal', { opal: 0 }).opal, undefined);
});

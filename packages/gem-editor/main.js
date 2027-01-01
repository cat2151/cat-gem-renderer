import { VERSION, createRenderer, normalizeParams, DEFAULT_PARAMS, SUBJECTS, mirrorHex, ANIM_AMOUNT, ANIM_FRAMES, PLACES, loadPlace, onTable, placeReady, viewIn, parseHDR, shrinkImage, environmentFromSRGB } from '../gem/gem-renderer.js';
import { gemOf, realismOf, marksOf } from '../gem/realism.js';
import { GEM_NAMES } from '../gem/gem-names.js';
import { breakdownTips, markTip } from './tips.js';
import { CONTROLS, LINES, METAL_LINE, SHOW_NAMES, TEXTS, exportingText, resetFor, showsFor, zipText } from './labels.js';
import { showsOf, usual } from './shows.js';
import { askedShow, mixParams, randomAt, randomParams, randomShow } from './random.js';
import { spoiltBy } from './spoilt.js';
import { scaleLine } from './scale.js';
import { languageButton } from '../language/language.js';
import { createWait } from '../wait/wait.js';
import { crc32, isPNG, jsonIn, withJSON } from './png-json.js';
{
const $ = id => /** @type {any} */ (document.getElementById(id));   // any kind of element
const all = selector => /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(selector));
// gem: the material picked last (null: loaded params that match none); show: the way to show it picked last (null: none); touched: the user has chosen the view
const EDITOR_DEF = { name: 'gem', size: 512, ss: 2, fps: 60, zipFps: 0, pscale: 1, gem: 'diamond', show: 'cabinet', tour: true, touched: false };
let P = usual(EDITOR_DEF.gem), E = { ...EDITOR_DEF };
/** What Random has yet to bring. Kept with the rest: `?random` loads the page anew each time. */
const BAGS = {};
try { const s = JSON.parse(localStorage.getItem('cat-gem-renderer') || 'null'); if (s) { P = normalizeParams(s.params); Object.assign(E, s.editor); Object.assign(BAGS, s.bags); } } catch (e) {}

const isB = p => p.cut === 'brilliant', isS = p => p.cut === 'step', isC = p => p.cut === 'crystal', isO = p => p.cut === 'octa', isCab = p => p.cut === 'cabochon', isBar = p => p.cut === 'bar';
// a metal has nothing of what is inside a stone, and its shape is the one it comes in
const stone = p => !p.metal, tinted = p => stone(p) && p.dens > 0;
// on a table the place lights the gem
const own = p => !onTable(p.bg);
// g group, k key, t type (r range, s select, c color, b bool, x text, f file), e editor-only, n numeric select,
// o the values of a select, off those of them that would not do now what they say,
// f how it shows those that CONTROLS has no words for; the texts are all in labels.js
// fb key whose value an empty color shows (the param stays empty until the color is picked)
const CTL = /** @satisfies {({ k: keyof typeof DEFAULT_PARAMS | keyof typeof EDITOR_DEF | 'file' } & Record<string, any>)[]} */ ([
 {g:'mat',k:'ior',t:'r',min:1.3,max:2.8,st:.001,w:stone},
 {g:'mat',k:'disp',t:'r',min:0,max:.3,st:.001,w:stone},
 {g:'mat',k:'color',t:'c',w:stone},
 {g:'mat',k:'color2',t:'c',fb:'color',w:stone},
 {g:'mat',k:'dens',t:'r',min:0,max:3,st:.01,w:stone},
 {g:'mat',k:'fluor',t:'r',min:0,max:1,st:.01,w:tinted},
 {g:'mat',k:'silk',t:'r',min:0,max:2,st:.01,w:stone},
 {g:'mat',k:'milk',t:'r',min:0,max:6,st:.01,w:stone},
 {g:'mat',k:'mottle',t:'r',min:0,max:1,st:.01,w:tinted},
 {g:'mat',k:'patch',t:'r',min:0,max:1,st:.01,w:tinted},
 {g:'mat',k:'bubbles',t:'r',min:0,max:12,st:1,w:stone},
 {g:'mat',k:'opal',t:'r',min:0,max:1,st:.01,w:stone},
 {g:'mat',k:'rough',t:'r',min:0,max:.7,st:.01,w:p=>!stone(p)},
 {g:'mat',k:'ripple',t:'r',min:0,max:1,st:.01,w:p=>!stone(p)},
 {g:'mat',k:'wear',t:'r',min:0,max:1,st:.01,w:p=>!stone(p)},
 {g:'mat',k:'stamp',t:'r',min:0,max:1,st:.01,w:p=>!stone(p)&&isBar(p)},

 {g:'shape',k:'cut',t:'s',o:['brilliant','step','cabochon','crystal','octa'],w:stone},
 {g:'shape',k:'table',t:'r',min:.3,max:.8,st:.01,w:isB},
 {g:'shape',k:'crown',t:'r',min:15,max:50,st:.5,w:isB,u:'°'},
 {g:'shape',k:'pav',t:'r',min:34,max:50,st:.1,w:isB,u:'°'},
 {g:'shape',k:'gird',t:'r',min:0,max:.15,st:.005,w:isB},
 {g:'shape',k:'starD',t:'r',min:3,max:25,st:.5,w:isB,u:'°'},
 {g:'shape',k:'upD',t:'r',min:0,max:12,st:.1,w:isB,u:'°'},
 {g:'shape',k:'loD',t:'r',min:0,max:6,st:.1,w:isB,u:'°'},
 {g:'shape',k:'aspect',t:'r',min:1,max:2.2,st:.01,w:p=>isB(p)||isCab(p)},
 {g:'shape',k:'square',t:'r',min:0,max:1,st:.01,w:isB},
 {g:'shape',k:'segs',t:'s',o:[16,24,32,48],w:isB,n:1},
 {g:'shape',k:'sTable',t:'r',min:.25,max:.8,st:.01,w:isS},
 {g:'shape',k:'sCrown',t:'r',min:20,max:60,st:.5,w:isS,u:'°'},
 {g:'shape',k:'sPav',t:'r',min:30,max:65,st:.5,w:isS,u:'°'},
 {g:'shape',k:'stepDA',t:'r',min:0,max:15,st:.5,w:isS,u:'°'},
 {g:'shape',k:'stepsC',t:'r',min:1,max:4,st:1,w:isS},
 {g:'shape',k:'stepsP',t:'r',min:1,max:5,st:1,w:isS},
 {g:'shape',k:'sAspect',t:'r',min:1,max:2.2,st:.01,w:isS},
 {g:'shape',k:'corner',t:'r',min:0,max:.45,st:.01,w:isS},
 {g:'shape',k:'sGird',t:'r',min:0,max:.15,st:.005,w:isS},
 {g:'shape',k:'sides',t:'r',min:3,max:12,st:1,w:isC},
 {g:'shape',k:'len',t:'r',min:.4,max:3,st:.05,w:isC},
 {g:'shape',k:'cRad',t:'r',min:.2,max:1,st:.01,w:isC},
 {g:'shape',k:'term',t:'r',min:20,max:75,st:.5,w:isC,u:'°'},
 {g:'shape',k:'dbl',t:'b',w:isC},
 {g:'shape',k:'trunc',t:'r',min:0,max:.45,st:.01,w:isO},
 {g:'shape',k:'bLen',t:'r',min:1,max:5,st:.05,w:isBar},
 {g:'shape',k:'bHigh',t:'r',min:.1,max:1,st:.01,w:isBar},
 {g:'shape',k:'bLean',t:'r',min:-25,max:25,st:.5,w:isBar,u:'°'},
 {g:'shape',k:'bEdge',t:'r',min:0,max:.15,st:.005,w:isBar},

 {g:'light',k:'env',t:'s',o:['studio','window','haze','glint','arcs','sparkle','rings','soft','custom'],w:own},
 {g:'light',k:'file',t:'f',w:p=>own(p)&&p.env==='custom'},
 {g:'light',k:'ldrBoost',t:'r',min:1,max:20,st:.5,w:p=>own(p)&&p.env==='custom'},
 {g:'light',k:'envI',t:'r',min:0,max:4,st:.01},
 {g:'light',k:'envYaw',t:'r',min:-180,max:180,st:1,u:'°',w:own},
 {g:'light',k:'envPitch',t:'r',min:-90,max:90,st:1,u:'°',w:own},
 {g:'light',k:'hs',t:'r',min:0,max:1,st:.01},
 {g:'light',k:'fill',t:'r',min:0,max:2,st:.01,w:p=>own(p)&&p.env!=='custom'},
 {g:'light',k:'backI',t:'r',min:0,max:3,st:.01,w:p=>own(p)&&['window','haze','glint','arcs'].includes(p.env)},
 {g:'light',k:'rings',t:'r',min:2,max:16,st:1,w:p=>p.env==='rings'},
 {g:'light',k:'duty',t:'r',min:.05,max:.9,st:.01,w:p=>p.env==='rings'},
 {g:'light',k:'spN',t:'r',min:5,max:400,st:1,w:p=>p.env==='sparkle'},
 {g:'light',k:'spSize',t:'r',min:.3,max:4,st:.05,w:p=>p.env==='sparkle',u:'°'},
 {g:'light',k:'spPow',t:'r',min:.1,max:4,st:.05,w:p=>p.env==='sparkle'},
 {g:'light',k:'seed',t:'r',min:1,max:99,st:1,w:p=>p.env==='sparkle'},
 {g:'light',k:'under',t:'r',min:0,max:4,st:.01,w:stone},
 {g:'light',k:'walls',t:'r',min:0,max:1,st:.01,w:p=>p.bg==='room'},
 {g:'light',k:'tilt',t:'r',min:-90,max:90,st:.5,u:'°'},
 {g:'light',k:'yaw',t:'r',min:-180,max:180,st:.5,u:'°'},
 {g:'light',k:'roll',t:'r',min:-180,max:180,st:.5,u:'°'},
 {g:'light',k:'bg',t:'s',o:['transparent','color','env',...Object.keys(PLACES)]},
 {g:'light',k:'bgCol',t:'c',w:p=>p.bg==='color'},
 {g:'light',k:'facing',t:'r',min:-180,max:180,st:1,u:'°',w:p=>onTable(p.bg)},
 {g:'light',k:'mm',t:'r',min:0,max:300,st:.5,u:' mm'},

 {g:'bar',k:'tour',t:'b',e:1,w:own},

 // on a table the lights are those of the place, which stay where they are (docs/adr/0025)
 {g:'anim',k:'anim',t:'s',o:['lights','spin','both','twinkle','sway','none'],off:p=>onTable(p.bg)?['lights','both','twinkle']:[]},
 {g:'anim',k:'amount',t:'r',min:1,max:360,st:.5,u:'°',w:p=>p.anim!=='none'},
 {g:'anim',k:'frames',t:'r',min:1,max:480,st:1},
 {g:'anim',k:'fps',t:'r',min:1,max:60,st:1,u:'fps',e:1},

 // below 0 the gem is nearer than where all of it is in the picture; at -0.25 the camera is still outside it at the widest Field of view
 {g:'cam',k:'pad',t:'r',min:-.25,max:1.5,st:.01},
 {g:'cam',k:'persp',t:'b'},
 {g:'cam',k:'fov',t:'r',min:5,max:70,st:1,w:p=>p.persp,u:'°'},
 {g:'cam',k:'dof',t:'r',min:0,max:1,st:.01,w:p=>p.persp},
 {g:'cam',k:'focus',t:'r',min:-1.5,max:1.5,st:.01,w:p=>p.persp&&p.dof>0},
 {g:'cam',k:'exp',t:'r',min:.1,max:4,st:.01},
 {g:'cam',k:'mblur',t:'r',min:0,max:1,st:.01,w:p=>p.anim!=='none'},

 {g:'fx',k:'bloomI',t:'r',min:0,max:3,st:.01},
 {g:'fx',k:'bloomR',t:'r',min:.3,max:3,st:.01},
 {g:'fx',k:'bloomF',t:'r',min:0,max:.9,st:.01},
 {g:'fx',k:'thr',t:'r',min:.1,max:4,st:.01},
 {g:'fx',k:'starI',t:'r',min:0,max:8,st:.01},
 {g:'fx',k:'starN',t:'s',o:[2,4,6,8],n:1},
 {g:'fx',k:'starL',t:'r',min:.8,max:.985,st:.001},
 {g:'fx',k:'starA',t:'r',min:0,max:90,st:.5,u:'°'},
 {g:'fx',k:'rain',t:'r',min:0,max:1,st:.01},
 {g:'fx',k:'shimmer',t:'r',min:0,max:1,st:.01},
 {g:'fx',k:'linger',t:'r',min:0,max:8,st:.5,w:p=>p.anim!=='none'},
 {g:'fx',k:'tone',t:'s',o:['aces','reinhard','clamp']},
 {g:'fx',k:'sat',t:'r',min:0,max:2,st:.01},

 {g:'out',k:'bounces',t:'r',min:1,max:32,st:1,w:stone},
 {g:'out',k:'spec',t:'s',o:[1,3,4,6,8],n:1,w:stone},
 {g:'out',k:'pscale',t:'s',o:[.5,.75,1],f:v=>v*100+'%',n:1,e:1},
 {g:'out',k:'name',t:'x',e:1},
 {g:'out',k:'size',t:'s',o:[32,48,64,96,128,192,256,384,512,1024],f:v=>v+'px',n:1,e:1},
 {g:'out',k:'ss',t:'s',o:[1,2,3,4],f:v=>v+'×',n:1,e:1},
 {g:'out',k:'zipFps',t:'s',o:[0,30,20,15,10,5,2,1],n:1,e:1}
]);

const val = c => (c.e ? E : P)[c.k];
function ctlHTML(c) {
  const id = 'c-' + c.k;
  if (c.t === 'r') return `<label class="row" id="row-${c.k}"><span></span><input type="range" id="${id}" min="${c.min}" max="${c.max}" step="${c.st}"><output id="o-${c.k}"></output></label>`;
  if (c.t === 's') return `<label class="row" id="row-${c.k}"><span></span><select id="${id}">${c.o.map(v => `<option value="${v}">${(c.f ?? String)(v)}</option>`).join('')}</select></label>`;
  if (c.t === 'c') return `<label class="row" id="row-${c.k}"><span></span><input type="color" id="${id}"></label>`;
  if (c.t === 'x') return `<label class="row" id="row-${c.k}"><span></span><input type="text" id="${id}" maxlength="40" autocomplete="off"></label>`;
  if (c.t === 'f') return `<label class="row" id="row-${c.k}"><span></span><input type="file" id="${id}" accept=".hdr,image/png,image/jpeg,image/webp"></label>`;
  return `<label class="row chk" id="row-${c.k}"><input type="checkbox" id="${id}"><span></span></label>`;
}
for (const g of ['mat', 'shape', 'light', 'anim', 'cam', 'fx', 'out']) {
  const body = document.querySelector('#g-' + g + ' .body'), html = CTL.filter(c => c.g === g).map(ctlHTML).join('');
  body.insertAdjacentHTML(g === 'out' ? 'afterbegin' : 'beforeend', html);
}
$('mats').innerHTML = Object.entries(SUBJECTS).map(([k, m]) => `<button data-m="${k}"><i style="background:${m.metal ? mirrorHex(m.metal) : m.color}"></i><span></span></button>`).join('');

/* the ways to show the gem */
// What a way sets: all but the gem itself and the quality.
const SHOWN = CTL.filter(c => ['light', 'anim', 'cam', 'fx'].includes(c.g) && !c.e && c.k !== 'file').map(c => c.k);
const shownBy = params => Object.fromEntries(SHOWN.map(k => [k, params[k]]));
/** Whether a control has changed what the way set. The angle and the distance do not count: the gem is there to be turned and brought nearer. */
const tuned = params => SHOWN.some(k => !['tilt', 'yaw', 'roll', 'pad'].includes(k) && P[k] !== params[k]);
/** After params came from elsewhere: the way they show the gem, if it is one of the list. */
function findShow() { E.show = Object.entries(SUBJECTS[E.gem] ? showsOf(E.gem) : {}).find(([, params]) => !tuned(params))?.[0] ?? null; }
function sayShows() {
  const shows = SUBJECTS[E.gem] ? showsOf(E.gem) : {}, names = Object.keys(shows), box = $('shows');
  $('showsTitle').textContent = names.length ? showsFor(GEM_NAMES[E.gem])[language] : '';
  // the buttons of the same gem stay, or the one just pressed would lose the focus
  if (box.dataset.gem !== String(E.gem)) { box.dataset.gem = E.gem; box.innerHTML = names.map(k => `<button data-w="${k}"><span></span><small></small></button>`).join(''); }
  for (const b of box.children) {
    const on = b.dataset.w === E.show;
    b.firstChild.textContent = SHOW_NAMES[b.dataset.w][language];
    b.lastChild.textContent = on && tuned(shows[E.show]) ? TEXTS.tuned[language] : ''; b.ariaPressed = on;
  }
  for (const b of $('mats').children) b.ariaPressed = b.dataset.m === E.gem;
}

const fmt = (c, v) => { const d = String(c.st).includes('.') ? String(c.st).split('.')[1].length : 0; return Number(v).toFixed(Math.min(d, 3)) + (c.u || ''); };
function vis() {
  for (const c of CTL) {
    const r = $('row-' + c.k) ?? (c.g === 'bar' && $('c-' + c.k)?.closest('label')); if (r) r.style.display = (!c.w || c.w(P)) ? '' : 'none';
    // neither listed nor to be chosen: some browsers list an option that is only hidden
    if (c.off) { const off = c.off(P); for (const o of $('c-' + c.k).options) o.hidden = o.disabled = off.includes(o.value); }
  }
}
function syncUI() {
  for (const c of CTL) {
    const e = $('c-' + c.k); if (!e || c.t === 'f') continue;
    if (c.t === 'b') e.checked = !!val(c); else e.value = val(c) || (c.fb ? P[c.fb] : val(c));
    if (c.t === 'r') $('o-' + c.k).textContent = fmt(c, val(c));
  }
  $('gemReset').disabled = !SUBJECTS[E.gem];
  sayState(); vis(); $('json').value = JSON.stringify(P, null, 1);
}
// what in the picture is not real: four lines under it, and a mark on each control that causes one
$('real').innerHTML = Object.keys(LINES).map(k => `<div id="real-${k}"><dt></dt><dd></dd></div>`).join('');
const put = (e, k, v) => { if (e[k] !== v) e[k] = v; };
const gemNow = () => SUBJECTS[E.gem] ? E.gem : gemOf(P);
function showRealism() {
  showScale();
  const gem = gemNow(), real = realismOf(P, gem), marks = marksOf(P, gem), tips = breakdownTips(gem, language, P.metal);
  for (const k in LINES) {
    const line = $('real-' + k);
    put(line.firstChild, 'textContent', (k === 'stone' && !stone(P) ? METAL_LINE : LINES[k])[language]);
    put(line.lastChild, 'textContent', [real[k]].flat().join(', ') || 'None'); put(line, 'title', tips[k]);
  }
  for (const c of CTL) {
    const row = $('row-' + c.k); if (!row || c.e) continue;
    const text = marks[c.k] ?? '', mark = row.querySelector('small') ?? (text && row.appendChild(document.createElement('small')));
    if (!mark) continue;
    put(mark, 'textContent', text); put(row, 'title', text && markTip(c.k, gem, language)); row.classList.toggle('marked', !!text);
  }
}

/* the language */
// Every element that shows a text of the tables, except the two whose text depends on the state. A change of the language
// writes them again instead of building new elements, which would lose the focus and the values.
const texts = [];
const say = (e, item, prop = 'textContent') => texts.push({ e, item, prop });
for (const [name, prop] of [['text', 'textContent'], ['title', 'title'], ['aria', 'ariaLabel']]) {
  for (const e of all(`[data-${name}]`)) say(e, TEXTS[e.dataset[name]], prop);
}
for (const c of CTL) {
  const row = $('row-' + c.k); if (!row) continue;
  say(row.querySelector('span'), CONTROLS[c.k]);
  for (const o of row.querySelectorAll('option')) { const item = CONTROLS[c.k].options?.[o.value]; if (item) say(o, item); }
}
for (const e of all('[data-m]')) say(e.querySelector('span'), GEM_NAMES[e.dataset.m]);
let language, playing = true, exporting = false;
/** The frames of the loop that go into a ZIP: every n-th. The loop keeps its length, so each is the same picture as in a ZIP of them all. */
function zipped() {
  const loop = Math.max(1, P.frames | 0), every = E.zipFps ? Math.max(1, Math.round(E.fps / E.zipFps)) : 1;
  return { loop, every, count: Math.ceil(loop / every) };
}
function sayZip() { const { loop, every, count } = zipped(); $('zipAmount').textContent = zipText(count, loop / E.fps, E.fps / every)[language]; }
function sayState() {
  $('play').textContent = TEXTS[playing ? 'pause' : 'play'][language];
  $('gemReset').textContent = resetFor(GEM_NAMES[E.gem])[language];
  sayShows(); sayZip();
}
languageButton($('language'), now => {
  language = now;
  for (const { e, item, prop } of texts) e[prop] = item[language];
  sayState(); showRealism();
});

let dirty = true;
function changed() { dirty = true; showRealism(); sayShows(); sayZip(); $('json').value = JSON.stringify(P, null, 1); try { localStorage.setItem('cat-gem-renderer', JSON.stringify({ params: P, editor: E, bags: BAGS })); } catch (e) {} }
const VIEW = ['tilt', 'yaw', 'roll'];
for (const c of CTL) {
  const e = $('c-' + c.k); if (!e || c.t === 'f') continue;
  e.addEventListener('input', () => {
    const wasOnTable = onTable(P.bg), v = c.t === 'b' ? e.checked : (c.t === 'r' || c.n) ? parseFloat(e.value) : e.value;
    if (!c.e || c.k === 'tour') forget();   // the export and the preview leave the picture as it is
    (c.e ? E : P)[c.k] = v;
    if (c.t === 'r') $('o-' + c.k).textContent = fmt(c, v);
    if (c.k === 'anim') { P.amount = ANIM_AMOUNT[v] ?? P.amount; P.frames = ANIM_FRAMES[v] ?? P.frames; syncUI(); }
    if (c.k === 'bg' && onTable(v) !== wasOnTable) { Object.assign(P, viewIn(v)); E.touched = false; syncUI(); }
    if (c.k === 'pscale') resize();
    if (VIEW.includes(c.k)) E.touched = true;
    if (c.k === 'tour') E.touched = false;
    for (const d of CTL) if (d.fb === c.k && !val(d)) $('c-' + d.k).value = v;
    vis(); changed();
  });
}
/** The gem as it usually comes. Nothing set before stays, or a stone would come with what the gem before it had. */
function resetTo(gem) { forget(); P = usual(gem); E.gem = gem; E.show = Object.keys(showsOf(gem))[0]; E.touched = false; syncUI(); changed(); }
/** Shows the gem another way. What was changed of the gem itself stays. */
function show(name) {
  const params = showsOf(E.gem)[name];
  forget();
  Object.assign(P, shownBy(params)); E.show = name;
  E.touched = params.tilt !== usual(E.gem).tilt;   // a way with an angle of its own keeps it
  syncUI(); changed();
}
document.addEventListener('click', ev => {
  const under = selector => /** @type {HTMLElement} */ (/** @type {Element} */ (ev.target).closest(selector));
  const m = under('[data-m]'), w = under('[data-w]');
  if (m) resetTo(m.dataset.m);
  if (w) show(w.dataset.w);
});
$('gemReset').addEventListener('click', () => resetTo(E.gem));
const showPair = pair => { resetTo(pair.gem); show(pair.show); };
$('random').addEventListener('click', () => showPair(randomShow(E, BAGS)));
/** What each press of Random details replaced: nothing else could bring a picture made by chance back. */
const before = [];
function replace(params, editor) { P = params; Object.assign(E, editor); $('back').disabled = !before.length; syncUI(); changed(); }
/**
 * The last press of Random details, for as long as nothing else has changed the picture since: the params it started
 * `from`, the ones it chose (`target`), and where on the way each choice changes over (`at`). Null otherwise.
 * @type {{ from: typeof P, target: typeof P, at: Record<string, number> } | null}
 */
let chance = null;
/** How far the picture goes from before a press to what the press chose, 0 to 1. Kept from one press to the next. */
let amount = 1;
const fader = $('randomAmount');
function sayAmount() {
  const percent = Math.round(amount * 100);
  fader.value = percent; $('randomAmountOut').textContent = percent + '%';
  $('randomAmountRow').hidden = !chance;
}
/** After anything but the fader changed the picture: the fader would take that change back. */
function forget() { chance = null; sayAmount(); }
// About one in three is good, so all the tries fail about once in 3000 presses, and then the last one is shown.
const TRIES = 20;
let choosing = false;
$('randomDetails').addEventListener('click', async () => {
  if (choosing) return;
  const now = P, far = amount || 1;   // at 0 a press would change nothing
  let next, drawn;
  choosing = fader.disabled = true;
  try {
    for (let i = 0; i < TRIES && P === now; i++) {
      drawn = { from: now, target: randomParams(now, CTL), at: randomAt(CTL) };
      next = mixParams(now, drawn.target, drawn.at, far, CTL);
      await loadPlace(next.bg);
      do await new Promise(ok => setTimeout(ok, 10)); while (!view.ready(next));
      if (!spoiltBy(next, view.render)) break;
    }
    // Every picture the fader can show is made ready here, so that none of them waits for a shader or a photograph.
    const way = Array.from({ length: 101 }, (_, i) => mixParams(now, drawn.target, drawn.at, i / 100, CTL));
    await Promise.all([now.bg, drawn.target.bg].map(loadPlace));
    for (let left = way; P === now &&(left = left.filter(p => !view.ready(p))).length;) await new Promise(ok => setTimeout(ok, 10));
  } catch (e) { msg('Could not choose: ' + e.message); return; }
  finally { choosing = fader.disabled = false; dirty = true; add = 1; }   // as many passes as the picture before had could take a second in this one
  if (P !== now) return;   // another gem was chosen meanwhile
  before.push([P, { gem: E.gem, show: E.show, touched: E.touched }]);
  chance = drawn; amount = far; sayAmount();
  replace(next, { touched: true });
});
fader.addEventListener('input', () => {
  if (!chance || choosing) { sayAmount(); return; }
  amount = fader.value / 100; sayAmount();
  P = mixParams(chance.from, chance.target, chance.at, amount, CTL);
  syncUI(); changed();
});
$('back').addEventListener('click', () => { const [params, editor] = before.pop(); forget(); replace(params, editor); });

/* renderers: one for the preview canvas, one offscreen for exports */
const cv = $('cv');
function fail(t) { const e = $('err'); e.style.display = 'block'; e.textContent = t; }
const wait = createWait(cv.parentElement);
wait.tell();
let view, worker;
try { view = createRenderer(cv); worker = createRenderer(); }
catch (e) { fail('Could not start the renderer:\n' + e.message); throw e; }

$('c-file').addEventListener('change', async (/** @type {Event & { target: HTMLInputElement }} */ e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    let img;
    if (/\.hdr$/i.test(f.name)) img = shrinkImage(parseHDR(await f.arrayBuffer()), 2048);
    else {
      const bmp = await createImageBitmap(f), w = Math.min(2048, bmp.width), h = Math.round(bmp.height * w / bmp.width);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, w, h);
      img = environmentFromSRGB(w, h, x.getImageData(0, 0, w, h).data);
    }
    view.setEnvironment(img); worker.setEnvironment(img);
    forget(); P.env = 'custom'; syncUI(); changed(); msg('Environment loaded (not stored in the params JSON)');
  } catch (err) { msg('Could not load: ' + err.message); }
});

/* preview loop */
// Twinkle moves only the light, about 0.1° a frame, so while it plays the frames share their latest passes (`trail`).
// Each tick draws as many passes (`add`) as fit in BUDGET milliseconds (a little under one 60 Hz refresh). While the picture stands still (paused, or
// Motion is Still) they are added to the ones before, up to MAX_PASSES; `passes` is how many the canvas shows and
// `more` whether the renderer took the last ones.
const MAX_PASSES = 64, MAX_ADD = 16, BUDGET = 15;
const glv = cv.getContext('webgl2'), px1 = new Uint8Array(4);
let fIdx = 0, ms = 0, passes = 0, more = false, add = 1, t0 = null;
function resize() { const r = cv.getBoundingClientRect(), s = Math.round(Math.min(2048, r.width * Math.min(2, devicePixelRatio || 1) * E.pscale)); if (s > 8 && cv.width !== s) { cv.width = cv.height = s; dirty = true; } }
new ResizeObserver(resize).observe(cv);
function showView() {
  for (const k of ['yaw', 'tilt']) { $('c-' + k).value = P[k]; $('o-' + k).textContent = P[k].toFixed(1) + '°'; }
  $('c-pad').value = P.pad; $('o-pad').textContent = P.pad.toFixed(2);
  showScale();
}
// The line lies over the picture and is no part of it: what is saved bears no marks (docs/adr/0010).
function showScale() {
  const line = scaleLine(P), e = $('scale');
  e.hidden = !line; if (!line) return;
  e.style.setProperty('--share', String(line.share)); put(e.firstChild, 'textContent', `${line.mm} mm`);
}
// Auto-rotate writes the view into P, so exports and the params JSON always hold the angle on screen.
// Yaw goes round in 24 s while tilt swings between 20° and 80°; the unequal periods keep the angles from repeating.
let swing = null, last = 0;
// A preview in motion takes most of the GPU, and an export would last several times as long: the preview stands still until it is done.
const moving = () => playing && !exporting;
const touring = () => moving() && E.tour && !E.touched && own(P);
function tour(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!touring()) { swing = null; return; }
  swing ??= Math.asin(Math.max(-1, Math.min(1, (P.tilt - 50) / 30)));
  swing += dt * 0.37;
  P.yaw = ((P.yaw + dt * 15 + 540) % 360) - 180;
  // eased, so a start from a tilt outside the swing does not jump
  P.tilt += (50 + 30 * Math.sin(swing) - P.tilt) * (1 - Math.exp(-dt * 2));
  showView(); if ($('jsonBox').open) $('json').value = JSON.stringify(P, null, 1);
  dirty = true;
}
function setPlaying(on) { playing = on; dirty = true; sayState(); changed(); }
/** Loads the photographs of a place; the picture before stays until then. */
let fetched = null;
function fetchPlace(bg) {
  if (fetched === bg) return;
  fetched = bg;
  loadPlace(bg).then(() => { fetched = null; dirty = true; }, e => msg('Could not load the background: ' + e.message));
}
function tick(now) {
  // The picture before stays while the tries are drawn, which takes the renderer.
  if (choosing) { wait.tell(); requestAnimationFrame(tick); return; }
  tour(now);
  const N = Math.max(1, P.frames | 0);
  if (moving() && P.anim !== 'none') {
    // half a frame ahead, so at the display's own rate the clock's jitter does not skip or repeat frames
    t0 ??= now - fIdx / E.fps * 1000;
    const f = Math.floor((now - t0) / 1000 * E.fps + 0.5) % N; if (f !== fIdx) { fIdx = f; dirty = true; }
  } else t0 = null;
  if (fIdx >= N) { fIdx = 0; dirty = true; }
  const turning = touring(), still = !moving() || (P.anim === 'none' && !turning);
  // The picture before stays under the sign.
  const loaded = placeReady(P.bg), compiled = view.ready(P);
  if (!loaded) fetchPlace(P.bg);
  if (!loaded || !compiled) { wait.tell(); passes = 0; $('pass').textContent = passes + '/' + MAX_PASSES; }
  else if ((dirty || (still && more)) && cv.width > 8) {
    const pass = dirty ? 0 : passes, start = performance.now(), n = Math.min(add, MAX_PASSES - pass);
    dirty = false;
    try { passes = view.drawToCanvas(P, { frame: fIdx, pass, add: n, even: true, trail: !still && !turning && P.anim === 'twinkle' }); glv.readPixels(0, 0, 1, 1, glv.RGBA, glv.UNSIGNED_BYTE, px1); } // the read waits for the GPU, so the time is the real one
    catch (e) { passes = 0; wait.end(); fail(String(e.stack || e)); }
    wait.end();
    more = passes === pass + n && passes < MAX_PASSES;
    const took = performance.now() - start;
    if (took > BUDGET) add = Math.max(1, add - 1); else if (took * (n + 1) / n < BUDGET) add = Math.min(MAX_ADD, n + 1);
    ms = ms * 0.7 + took * 0.3; $('ms').textContent = ms.toFixed(0) + 'ms'; $('fno').textContent = (fIdx + 1) + '/' + N;
    $('passw').hidden = !still; $('pass').textContent = passes + '/' + MAX_PASSES;
  }
  requestAnimationFrame(tick);
}
$('play').addEventListener('click', () => setPlaying(!playing));
$('reset').addEventListener('click', () => { resetTo('diamond'); setPlaying(true); });
// One finger, or the mouse, turns the gem. Two fingers bring it nearer as they part and take it back as they close, as far as
// Padding goes; a third does nothing. Each finger is followed by itself, or the gem would jump when another comes or goes.
/** @type {Map<number, number[]>} */
const fingers = new Map();
const PAD = CTL.find(c => c.k === 'pad');
const apart = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
cv.addEventListener('pointerdown', e => { fingers.set(e.pointerId, [e.clientX, e.clientY]); E.touched = true; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  const was = fingers.get(e.pointerId); if (!was) return;
  const before = fingers.size === 2 ? apart() : 0;
  fingers.set(e.pointerId, [e.clientX, e.clientY]); forget();
  if (fingers.size === 1) { P.yaw = ((P.yaw + (e.clientX - was[0]) * 0.5 + 540) % 360) - 180; P.tilt = Math.max(own(P) ? -90 : 2, Math.min(90, P.tilt + (e.clientY - was[1]) * 0.4)); }
  // the gem is as large as the picture is to 1 + pad
  else if (before > 0 && apart() > 0) P.pad = Math.max(PAD.min, Math.min(PAD.max, (1 + P.pad) * before / apart() - 1));
  showView(); dirty = true;
});
const endDrag = e => {
  if (!fingers.has(e.pointerId)) return;
  if (fingers.size === 2) P.pad = Number(P.pad.toFixed(2));   // a step of the slider
  fingers.delete(e.pointerId); showView();
  if (!fingers.size) changed();
};
// The wheel anywhere beside the panel, as the picture does not fill a wide window. With Ctrl it stays the browser's own zoom.
cv.parentElement.addEventListener('wheel', e => {
  if (e.ctrlKey || !e.deltaY) return;
  e.preventDefault(); forget();
  const px = e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : 33);   // three lines are a notch, which is 100 px
  // rounded finer than a step of the slider, or the small steps of a trackpad would be lost
  P.pad = Number(Math.max(PAD.min, Math.min(PAD.max, (1 + P.pad) * Math.exp(px / 1000) - 1)).toFixed(3));
  showView(); changed();
}, { passive: false });
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);

/* files */
let DL = null;
(async () => { try { DL = window.claude?.use ? await window.claude.use('downloads') : null; } catch (e) { DL = null; } })();
function msg(t) { $('msg').textContent = t; }
async function saveFile(name, data) {
  if (DL) {
    try { await DL.save({ filename: name, data }); msg('Saved ' + name); }
    catch (e) { msg(e?.code === 'declined' ? 'Save cancelled' : 'Could not save (' + (e?.code || e) + ')'); }
    return;
  }
  // Some browsers ask before they save, and read the file only after the answer.
  if (!window.claude) { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); const a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return; }
  msg('Saving files is not available here. Copy the params JSON instead.');
}
function zip(files) { // stored (no compression); [{name, data: Uint8Array}]
  const UTF8 = 0x800; // the flag for file names; without it, unzip tools read them in a local code page
  const enc = new TextEncoder(), parts = [], cd = []; let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), c = crc32(f.data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, UTF8, true); h.setUint16(12, 33, true);
    h.setUint32(14, c, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true);
    parts.push(h.buffer, nm, f.data);
    const d = new DataView(new ArrayBuffer(46));
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, UTF8, true); d.setUint16(14, 33, true);
    d.setUint32(16, c, true); d.setUint32(20, f.data.length, true); d.setUint32(24, f.data.length, true); d.setUint16(28, nm.length, true); d.setUint32(42, off, true);
    cd.push(d.buffer, nm); off += 30 + nm.length + f.data.length;
  }
  const cdSize = cd.reduce((s, x) => s + (x.byteLength ?? x.length), 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cd, e.buffer], { type: 'application/zip' });
}
const safe = s => (String(s).trim().replace(/[^\p{L}\p{N}_\-]+/gu, '_') || 'gem');
async function toPNG(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
/**
 * What every exported JSON holds. `output` is the size and frame the params do not have.
 * @param {import('../gem/gem-renderer.js').Params} p
 */
function recordOf(p, gem, output = {}) {
  const image = p.env === 'custom' && worker.hasEnvironment ? { environment: 'custom image, not included' } : {};
  return { renderer: 'cat-gem-renderer', version: VERSION, gem, ...output, ...image, params: p, realism: realismOf(p, gem) };
}
$('exportZip').addEventListener('click', async () => {
  const b = $('exportZip'); if (b.disabled) return; b.disabled = exporting = true; $('prog').value = 0; $('prog').hidden = false;
  const p = { ...P }, gem = gemNow(), { size, ss, fps } = E; // the gem may turn or be edited while the frames render
  const { loop, every, count } = zipped(), base = safe(E.name), files = [], enc = new TextEncoder();
  try {
    msg(exportingText(0, count)[language]); $('msg').scrollIntoView({ block: 'nearest' });
    await loadPlace(p.bg);
    await new Promise(r => setTimeout(r, 30));   // the progress is painted before the first frame, which also compiles the shaders
    let first = 0;
    for (let i = 0; i < count; i++) {
      const img = worker.render(p, { size, supersample: ss, frame: i * every, frames: loop });
      files.push({ name: `${base}/${base}_${String(i).padStart(3, '0')}.png`, data: new Uint8Array(await (await toPNG(img)).arrayBuffer()) });
      // The first frame says nothing of how long the others take.
      if (!i) first = performance.now();
      $('prog').value = (i + 1) / count; msg(exportingText(i + 1, count, i ? (performance.now() - first) / i * (count - 1 - i) / 1000 : undefined)[language]);
      await new Promise(r => setTimeout(r, 0));
    }
    const record = recordOf(p, gem, { size, supersample: ss, frames: loop, fps, ...(every > 1 ? { every } : {}) });
    files.push({ name: `${base}/${base}.json`, data: enc.encode(JSON.stringify(record, null, 1)) });
    await saveFile(base + '.zip', zip(files));
  } catch (e) { msg('Export failed: ' + e.message); }
  b.disabled = exporting = false; $('prog').hidden = true;
});
$('still').addEventListener('click', async () => {
  const frame = fIdx, name = safe(E.name) + '_' + String(frame).padStart(3, '0') + '.png';
  const record = recordOf({ ...P }, gemNow(), { size: E.size, supersample: E.ss, frame, frames: Math.max(1, P.frames | 0) });
  await loadPlace(record.params.bg);
  const png = await toPNG(worker.render(record.params, record));
  saveFile(name, new Blob([withJSON(new Uint8Array(await png.arrayBuffer()), record)], { type: 'image/png' }));
});
$('saveParams').addEventListener('click', () => saveFile(safe(E.name) + '.json', JSON.stringify(recordOf(P, gemNow()), null, 1)));
async function copy(text) {
  // Browsers offer the clipboard only to pages from https or localhost.
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const area = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  document.body.append(area); area.select();
  const done = document.execCommand('copy');
  area.remove();
  if (!done) throw Error('not copied');
}
$('copyParams').addEventListener('click', async () => { try { await copy(JSON.stringify(P, null, 1)); msg('Params copied'); } catch (e) { msg('Could not copy'); } });
$('loadBtn').addEventListener('click', () => $('loadParams').click());
$('loadParams').addEventListener('change', async (/** @type {Event & { target: HTMLInputElement }} */ e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const bytes = new Uint8Array(await f.arrayBuffer()), png = isPNG(bytes), s = png ? jsonIn(bytes) : JSON.parse(new TextDecoder().decode(bytes));
    if (png && !s) { msg('This PNG holds no params. Only a PNG from "Save this frame" does'); return; }
    forget(); P = normalizeParams(s.params ?? s); E.gem = Object.hasOwn(SUBJECTS, s.gem ?? '') ? s.gem : gemOf(P); findShow(); E.touched = true; syncUI(); changed();
    msg(s.environment ? `Params loaded, without the environment image: load it again under ${TEXTS.lighting.en}` : 'Params loaded');
  } catch (err) { msg('Could not read the params file'); }
  finally { e.target.value = ''; } // so that the same file can be opened again
});

/* boot */
function start(d) {
  if (d?.P) P = normalizeParams(d.P); if (d?.E) Object.assign(E, d.E);
  if (P.env === 'custom') P.env = 'studio';
  if (!SUBJECTS[E.gem] || !showsOf(E.gem)[E.show]) findShow();
  const asked = askedShow(location.search, E, BAGS);
  // It counts only once: a later reload keeps what was changed since.
  if (asked) { history.replaceState(null, '', location.pathname); showPair(asked); }
  syncUI(); showRealism(); dirty = true;
  requestAnimationFrame(() => requestAnimationFrame(tick));   // the sign is painted in between, before the first picture may hold up the page
}
window.claude?.hot?.snapshot?.(() => ({ P, E }));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}

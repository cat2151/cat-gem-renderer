#!/usr/bin/env node
// Writes the scene of one params JSON for the Mitsuba reference renderer (render.py), so that the shape, the
// environment, the rotations and the camera come from the core (packages/gem/gem-renderer.js) and are not rebuilt
// in Python.
//
// Output, all in the view space of the core (camera on +z looking down −z, +x right, +y up = image top):
//   gem.ply     the solid of buildGeometry as outward-wound triangles, in the gem's own coordinates; with a rounded
//               top or bubbles (scene.json: smooth), fine triangles and the true normal at each vertex. The surface of
//               a bubble looks into the bubble, out of the glass
//   env.hdr     generateEnvironment as Radiance RGBE, top row first (row 0 is v = 0)
//   scene.json  gemToView: row-major 3×3, a gem point x is at gemToView·x
//               environment.viewToMap: row-major 3×3, a view direction d sees the map at e = viewToMap·d,
//                 u = atan2(e.z, e.x)/(2π) + 0.5, v = acos(e.y)/π, radiance × intensity
//                 × (1 − headShadow·smoothstep(0.90, 0.985, d.z))
//               camera: see camera() in the core; material: ior, disp and absorption() of the core
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeParams, buildGeometry, generateEnvironment, frameMatrices, camera, absorption } from '../gem/gem-renderer.js';

const HELP = `Usage: node packages/reference/export-scene.mjs <params.json> [--time t] --out <dir>

<params.json> is a params object or the JSON the editor exports.
Writes <dir>/gem.ply, <dir>/env.hdr and <dir>/scene.json (see the top of this file).

Options:
  --time <t>   loop time in [0, 1) whose rotations are written (default 0 = frame 0)
  --out <dir>  output folder (required)
  -h, --help   show this help

Not supported: env "custom" (a loaded HDRI) exits with an error.`;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * The convex polyhedron of the half-spaces n·x <= d (`planes` as [nx, ny, nz, d] × count) as vertices and faces.
 * A vertex is where three planes meet inside all the others; points closer than `merge` are one vertex and lie
 * on every plane that made any of them. Planes that touch fewer than 3 vertices have no face. Each face lists
 * its vertex indices counter-clockwise seen from outside.
 */
export function meshFromPlanes(planes, count, merge = 1e-5) {
  const P = [];
  for (let i = 0; i < count; i++) P.push([planes[i * 4], planes[i * 4 + 1], planes[i * 4 + 2], planes[i * 4 + 3]]);
  const verts = [], on = [];
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
    const cjk0 = cross(P[i], P[j]);
    for (let k = j + 1; k < count; k++) {
      const det = dot(cjk0, P[k]);
      if (Math.abs(det) < 1e-9) continue;
      const a = cross(P[j], P[k]), b = cross(P[k], P[i]);
      const x = [0, 1, 2].map(c => (P[i][3] * a[c] + P[j][3] * b[c] + P[k][3] * cjk0[c]) / det);
      if (P.some(q => dot(q, x) > q[3] + merge)) continue;
      let v = verts.findIndex(w => Math.hypot(...sub(w, x)) < merge);
      if (v < 0) { v = verts.length; verts.push(x); on.push(new Set()); }
      on[v].add(i).add(j).add(k);
    }
  }
  const faces = [];
  for (let i = 0; i < count; i++) {
    const idx = verts.map((_, v) => v).filter(v => on[v].has(i));
    if (idx.length < 3) continue;
    const n = P[i], c = [0, 1, 2].map(a => idx.reduce((s, v) => s + verts[v][a], 0) / idx.length);
    const u0 = sub(verts[idx[0]], c), ul = Math.hypot(...u0), u = u0.map(x => x / ul), w = cross(n, u);
    const ang = v => { const r = sub(verts[v], c); return Math.atan2(dot(r, w), dot(r, u)); };
    faces.push({ plane: i, verts: idx.sort((a, b) => ang(a) - ang(b)) });
  }
  return { verts, faces };
}

const AROUND = 256, UP = 64;     // steps around the dome and from its rim to its top: the flat faces lie at most 2e-4 inside it

/**
 * A cabochon of buildGeometry as a mesh like meshFromPlanes(), with the outward unit normal of each vertex. The rim is
 * there twice, once with the normals of the dome and once with the base's, so the edge between them stays sharp.
 */
export function meshFromDome({ center: c, axes }) {
  const verts = [], normals = [], faces = [], rim = [];
  const add = (at, n) => { const l = Math.hypot(...n); verts.push(at); normals.push(n.map(v => v / l)); return verts.length - 1; };
  let below = null;
  for (let j = 0; j < UP; j++) {
    const up = j / UP * Math.PI / 2, ring = [];
    for (let i = 0; i < AROUND; i++) {
      const f = i / AROUND * 2 * Math.PI, u = [Math.cos(up) * Math.cos(f), Math.sin(up), Math.cos(up) * Math.sin(f)];
      ring.push(add(u.map((v, k) => c[k] + axes[k] * v), u.map((v, k) => v / axes[k])));
    }
    if (below) ring.forEach((v, i) => faces.push({ verts: [below[i], v, ring[(i + 1) % AROUND], below[(i + 1) % AROUND]] }));
    else rim.push(...ring.map(v => add(verts[v], [0, -1, 0])));
    below = ring;
  }
  const top = add([c[0], c[1] + axes[1], c[2]], [0, 1, 0]), ring = below;
  ring.forEach((v, i) => faces.push({ verts: [v, top, ring[(i + 1) % AROUND]] }));
  faces.push({ verts: rim });
  return { verts, faces, normals };
}

const RINGS = 48;     // steps from one end of a bubble's axis to the other, and half of those around it

/**
 * The mesh of the solid with the surfaces of the bubbles of buildGeometry added, and the normal of each vertex, which
 * looks out of the glass. A mesh without normals gets those of its flat faces, with its corners once for each face.
 */
export function withBubbles(mesh, bubbles, planes) {
  const verts = [...mesh.verts], normals = [...mesh.normals ?? []], faces = [...mesh.faces];
  if (!mesh.normals) {
    verts.length = 0;
    mesh.faces.forEach((f, i) => {
      faces[i] = { verts: f.verts.map(v => verts.push(mesh.verts[v]) - 1) };
      for (const _ of f.verts) normals.push([...planes.slice(f.plane * 4, f.plane * 4 + 3)]);
    });
  }
  for (const { center, radius, axis, flat } of bubbles) {
    const side = Math.abs(axis[0]) < 0.6 ? [1, 0, 0] : [0, 0, 1], u = cross(axis, side), l = Math.hypot(...u), a = u.map(v => v / l), b = cross(a, axis);
    const add = (up, f) => {
      const [x, y, z] = [Math.cos(up) * Math.cos(f), Math.sin(up), Math.cos(up) * Math.sin(f)], n = [0, 1, 2].map(i => -(a[i] * x + axis[i] * y / flat + b[i] * z)), s = Math.hypot(...n);
      normals.push(n.map(v => v / s));
      return verts.push([0, 1, 2].map(i => center[i] + radius * (a[i] * x + axis[i] * y * flat + b[i] * z))) - 1;
    };
    const ring = j => Array.from({ length: 2 * RINGS }, (_, i) => add((j / RINGS - 0.5) * Math.PI, i / RINGS * Math.PI));
    const low = add(-Math.PI / 2, 0);
    let below = null;
    for (let j = 1; j < RINGS; j++) {
      const now = ring(j);
      now.forEach((v, i) => { const next = (i + 1) % now.length; faces.push({ verts: below ? [below[i], below[next], now[next], v] : [low, now[next], v] }); });
      below = now;
    }
    const high = add(Math.PI / 2, 0);
    below.forEach((v, i) => faces.push({ verts: [v, below[(i + 1) % below.length], high] }));
  }
  return { verts, faces, normals };
}

/** ASCII PLY of the mesh, each face split into a fan of triangles. */
export function toPLY({ verts, faces, normals = null }) {
  const tris = faces.flatMap(f => f.verts.slice(1, -1).map((v, k) => [f.verts[0], v, f.verts[k + 2]]));
  return ['ply', 'format ascii 1.0', `element vertex ${verts.length}`, 'property float x', 'property float y', 'property float z',
    ...(normals ? ['property float nx', 'property float ny', 'property float nz'] : []),
    `element face ${tris.length}`, 'property list uchar int vertex_indices', 'end_header',
    ...verts.map((v, i) => [...v, ...(normals?.[i] ?? [])].map(x => x.toPrecision(9)).join(' ')), ...tris.map(t => '3 ' + t.join(' '))].join('\n') + '\n';
}

/** Radiance .hdr (uncompressed RGBE scanlines, top row first) of an RGBA float image. */
export function toHDR({ width, height, data }) {
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`, 'ascii');
  const px = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], m = Math.max(r, g, b);
    if (!(m > 1e-32)) continue;
    let e = Math.floor(Math.log2(m)) + 1;
    if (m / 2 ** e >= 1) e++; else if (m / 2 ** e < 0.5) e--;   // keep the mantissa of the largest channel in [0.5, 1)
    const s = 256 / 2 ** e;
    px[i * 4] = Math.min(255, Math.max(0, r * s) | 0); px[i * 4 + 1] = Math.min(255, Math.max(0, g * s) | 0);
    px[i * 4 + 2] = Math.min(255, Math.max(0, b * s) | 0); px[i * 4 + 3] = e + 128;
  }
  return Buffer.concat([head, px]);
}

const rows = m => [m.slice(0, 3), m.slice(3, 6), m.slice(6, 9)];
const transpose = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/**
 * Everything export-scene writes, for normalized params `p` at loop time `t`.
 * @param {import('../gem/gem-renderer.js').Params} p
 */
export function exportScene(p, t = 0) {
  if (p.env === 'custom') throw Error('env "custom" (a loaded HDRI) is not supported by the reference export');
  const geo = buildGeometry(p), hull = geo.dome ? meshFromDome(geo.dome) : meshFromPlanes(geo.planes, geo.count);
  const mesh = geo.bubbles.length ? withBubbles(hull, geo.bubbles, geo.planes) : hull, { M, E } = frameMatrices(p, t), env = generateEnvironment(p);
  const scene = {
    time: t,
    mesh: 'gem.ply',
    smooth: !!geo.dome || geo.bubbles.length > 0,
    radius: geo.radius,
    gemToView: rows(M),
    environment: { file: 'env.hdr', width: env.width, height: env.height, intensity: p.envI, viewToMap: rows(transpose(E)), headShadow: p.hs },
    camera: camera(p, geo.radius),
    material: { ior: p.ior, disp: p.disp, ...absorption(p), fluor: p.fluor, silk: p.silk, milk: p.milk },
    bounces: p.bounces,
    tone: { exp: p.exp, tone: p.tone, sat: p.sat },
    params: p
  };
  return { mesh, env, scene };
}

function parseArgs(argv) {
  const a = { time: 0 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '-h' || k === '--help') a.help = true;
    else if (k === '--time') a.time = +argv[++i];
    else if (k === '--out') a.out = argv[++i];
    else if (!k.startsWith('-') && !a.params) a.params = k;
    else throw Error('unknown option ' + k);
  }
  return a;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.help || !a.params || !a.out) { console.log(HELP); process.exit(a.help ? 0 : 1); }
  if (!(a.time >= 0 && a.time < 1)) throw Error('--time must be in [0, 1)');
  const raw = JSON.parse(await readFile(a.params, 'utf8'));
  const { mesh, env, scene } = exportScene(normalizeParams(raw.params ?? raw), a.time);
  const out = resolve(a.out);
  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'gem.ply'), toPLY(mesh));
  await writeFile(join(out, 'env.hdr'), toHDR(env));
  await writeFile(join(out, 'scene.json'), JSON.stringify({ source: basename(a.params), ...scene }, null, 1));
  console.log(`${out}: ${mesh.verts.length} vertices, ${mesh.faces.length} faces`);
}

if (import.meta.main ?? (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)))
  main().catch(e => { console.error('error:', e.message); process.exit(1); });

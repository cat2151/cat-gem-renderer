// The rendered picture itself, through the CLI's page in headless Chromium. Skipped when Playwright's Chromium is not installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHROMIUM_ARGS } from '../gem-cli/chromium-args.mjs';
import { readPNG } from '../../tools/frame-stats.mjs';
import { GEM_CUT, MATERIALS, buildGeometry, frameMatrices, normalizeParams } from './gem-renderer.js';
import { FLAKES } from './flakes.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
let browser, srv, page, skip = false;
before(async () => {
  const { chromium } = await import('playwright');
  try { browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS }); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) { skip = true; return; } throw e; }
  srv = await new Promise(ok => {
    const s = createServer(async (req, res) => {
      const p = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
      try { const body = await readFile(p); res.writeHead(200, { 'content-type': extname(p) === '.html' ? 'text/html' : 'text/javascript' }).end(body); }
      catch { res.writeHead(404).end(); }
    }).listen(0, '127.0.0.1', () => ok(s));
  });
  page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${srv.address().port}/packages/gem-cli/harness.html`);
  await page.waitForFunction('window.gsrReady === true');
  await page.evaluate(() => window.gsr.init());
});
after(async () => { await browser?.close(); srv?.close(); });

const render = async (params, opts) => readPNG(Buffer.from((await page.evaluate(([p, o]) => window.gsr.frame(window.gsr.normalize(p), o, false), [params, opts])).png, 'base64'));

test('the outline is anti-aliased by the passes alone', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const plain = { starI: 0, bloomI: 0 };                       // no glow, whose alpha is partial too
  const levels = async passes => new Set((await render(plain, { size: 128, supersample: 1, frame: 0, passes })).data.filter((_, i) => i % 4 === 3)).size;
  const one = await levels(1), many = await levels(16);
  t.diagnostic(`alpha levels: 1 pass ${one}, 16 passes ${many}`);
  assert.equal(one, 2);
  assert.ok(many > 10);
});

test('render() throws instead of returning an empty picture when the context is lost', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const message = await page.evaluate(async () => {
    const { createRenderer } = await import('/packages/gem/gem-renderer.js');
    const r = createRenderer(); r.render({}, { size: 32, passes: 1 });
    r.canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
    try { r.render({}, { size: 32, passes: 1 }); return 'returned'; } catch (e) { return e.message; }
  });
  assert.match(message, /context was lost/);
});

test('renderers of a shared core draw what a renderer of its own does, whatever the others draw and when one is gone', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const r = await page.evaluate(async () => {
    const { createRenderer, createSharedCore } = await import('/packages/gem/gem-renderer.js');
    const image = (r, g, b) => ({ width: 4, height: 2, data: new Float32Array(Array.from({ length: 8 }, (_, i) => [r * i, g * (7 - i), b * (i % 3), 1]).flat()) });
    const red = image(0.6, 0.1, 0.2), blue = image(0.1, 0.2, 0.9), ldr = { ...image(0.14, 0.1, 0.3), ldr: true };
    const glow = { cut: 'brilliant', bloomI: 0.8, starI: 0.6 }, plain = { cut: 'octa', bloomI: 0, starI: 0, tone: 'reinhard' };
    // [renderer, size, environment, params]; the first is drawn last again, and every kind of environment comes before another one.
    const steps = [[0, 96, red, { ...glow, env: 'custom' }], [1, 150, red, { ...plain, env: 'custom' }], [0, 96, red, { ...plain, env: 'studio' }], [1, 150, blue, { ...glow, env: 'custom' }],
      [0, 96, ldr, { ...glow, env: 'custom' }], [1, 64, blue, { ...plain, env: 'rings' }], [0, 96, red, { ...glow, env: 'custom' }]];
    const read = (gl, fb, S) => { const px = new Uint8Array(S * S * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const alone = steps.map(([, S, env, params]) => {
      const canvas = new OffscreenCanvas(S, S), r = createRenderer(canvas);
      r.setEnvironment(env); r.drawToCanvas(params, { add: 3 });
      const px = read(canvas.getContext('webgl2'), null, S);
      r.dispose();
      return px;
    });
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2'), core = createSharedCore(gl);
    const made = [0, 1].map(() => {
      const texture = gl.createTexture(), target = { framebuffer: gl.createFramebuffer(), size: 0 };
      return { target, r: core.createRenderer(target), resize(S) {
        target.size = S;
        gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      } };
    });
    const draw = ([who, S, env, params]) => {
      const { target, r, resize } = made[who];
      if (target.size !== S) resize(S);
      r.setEnvironment(env); r.drawToCanvas(params, { add: 3 });
      return read(gl, target.framebuffer, S);
    };
    const differing = (a, b) => a.length === b.length ? a.reduce((n, v, i) => n + (v !== b[i]), 0) : -1;
    const together = steps.map((s, i) => differing(draw(s), alone[i]));
    // Without another setEnvironment(): what the core has dropped comes back by itself.
    const again = () => { made[0].r.drawToCanvas(steps[6][3], { add: 3 }); return differing(read(gl, made[0].target.framebuffer, 96), alone[6]); };
    core.forgetEnvironment(red.data);
    const forgotten = again();
    made[1].r.dispose();
    const disposed = again();
    return { together, forgotten, disposed, lit: alone.map(px => px.filter((v, i) => i % 4 < 3 && v > 40).length), kinds: new Set(alone.map(px => px.join())).size, error: gl.getError(), lost: gl.isContextLost() };
  });
  t.diagnostic(JSON.stringify(r));
  assert.deepEqual(r.together, r.together.map(() => 0));
  assert.equal(r.forgotten, 0);
  assert.equal(r.disposed, 0);
  assert.equal(r.error, 0);
  assert.equal(r.lost, false);
  for (const n of r.lit) assert.ok(n > 200);
  assert.equal(r.kinds, 6);                                    // the first and the last step are the same
});

// The rays are followed here in doubles, and each crossing is found without the shader's formula: along a line, how far
// a point is outside a convex solid has one lowest place, and the solid's surface lies on either side of it.
test('a ray meets a cabochon and leaves it where the ellipsoid and the base are, with their normals', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], along = (p, d, s) => p.map((v, i) => v + d[i] * s);
  const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const minus = (d, n, k) => d.map((v, i) => v - k * n[i]);
  const cases = [];
  for (const aspect of [1, 1.3, 2.2]) {
    const params = normalizeParams({ cut: 'cabochon', aspect }), geo = buildGeometry(params), { center, axes } = geo.dome, base = geo.planes[3];
    const bulge = x => Math.hypot(...x.map((v, i) => (v - center[i]) / axes[i])) - 1, outside = x => Math.max(bulge(x), -x[1] - base);
    const normal = x => -x[1] - base > bulge(x) ? [0, -1, 0] : unit(x.map((v, i) => (v - center[i]) / axes[i] ** 2));
    // [in, out] of the line, or null
    const crossings = (p, d, from, to) => {
      const f = s => outside(along(p, d, s));
      let a = from, b = to;
      for (let i = 0; i < 200; i++) { const u = a + (b - a) / 3, v = b - (b - a) / 3; if (f(u) < f(v)) b = v; else a = u; }
      const low = (a + b) / 2;
      if (f(low) >= 0) return null;
      const edge = far => { let i = low, o = far; for (let k = 0; k < 100; k++) { const m = (i + o) / 2; if (f(m) < 0) i = m; else o = m; } return i; };
      return [edge(from), edge(to)];
    };
    const rays = [], outer = [];
    const shoot = (name, eye, at) => outer.push({ name, p: eye, d: unit(at.map((v, i) => v - eye[i])) });
    for (let i = 0; i < 24; i++) {
      const f = i * 2.4, r = Math.sqrt((i + 0.5) / 24) * 0.95, at = [r * Math.cos(f) * aspect, 0, r * Math.sin(f)];
      shoot('above', [1, 6, 2], at); shoot('below', [-1, -6, 1], [at[0], -base, at[2]]); shoot('side', [6 * Math.cos(f), 0.5, 6 * Math.sin(f)], at);
      // from straight above, just inside and just outside the outline, which is the rim; and level with the dome, over its top
      for (const by of [-1e-2, -1e-3, 1e-3]) {
        outer.push({ name: 'graze rim', p: [aspect * (1 + by) * Math.cos(f), 6, (1 + by) * Math.sin(f)], d: [0, -1, 0] });
        outer.push({ name: 'graze top', p: [-6 * Math.cos(f), center[1] + axes[1] * (1 + by), -6 * Math.sin(f)], d: [Math.cos(f), 0, Math.sin(f)] });
      }
    }
    for (const { name, p, d } of outer) {
      const hit = crossings(p, d, 0, 20);
      rays.push({ name, p, d, inside: 0, t: hit ? hit[0] : -1, n: hit ? normal(along(p, d, hit[0] - 1e-9)) : [0, 0, 0] });
      if (!hit) continue;
      let x = along(p, d, hit[0]), n = rays.at(-1).n;
      const c = -dot(d, n), e = 1 / 1.77;
      let dir = unit(minus(d.map(v => v * e), n, -(e * c - Math.sqrt(1 - e * e * (1 - c * c)))));
      for (let k = 0; k < 6; k++) {
        const out = crossings(x, dir, 0, 20);
        if (!out || out[1] < 1e-3) break;                      // rounding alone decides the end of a stretch this short
        const y = along(x, dir, out[1]);
        n = normal(along(x, dir, out[1] + 1e-9));
        rays.push({ name: name + ', inside', p: x, d: dir, inside: 1, t: out[1], n });
        dir = unit(minus(dir, n, 2 * dot(dir, n))); x = y;
      }
    }
    cases.push({ aspect, params, rays });
  }
  const got = await page.evaluate(async cases => {
    const { VS, solid } = await import('/packages/gem/shaders.js'), { buildGeometry } = await import('/packages/gem/gem-renderer.js');
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    gl.getExtension('EXT_color_buffer_float');
    const fs = `#version 300 es
      precision highp float;precision highp int;precision highp sampler2D;uniform sampler2D uP,uD;out vec4 o;
${solid(true)}
      void main(){
       ivec2 q=ivec2(gl_FragCoord.xy);vec4 p=texelFetch(uP,q,0),d=texelFetch(uD,q,0);float t;ivec2 f;bool hit=true;
       if(p.w>.5){f=leave(p.xyz,d.xyz,t);hit=f.x>=0;}else hit=enter(p.xyz,d.xyz,t,f);
       o=hit?vec4(normal(f,p.xyz+d.xyz*t),t):vec4(0,0,0,-1);
      }`;
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s); }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const at = name => gl.getUniformLocation(program, name);
    const texture = (N, data) => {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, 1, 0, gl.RGBA, gl.FLOAT, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return tex;
    };
    return { rows: cases.map(({ params, rays }) => {
      const N = rays.length, g = buildGeometry(params), out = new Float32Array(4 * N), target = texture(N, null);
      const inputs = [rays.flatMap(r => [...r.p, r.inside]), rays.flatMap(r => [...r.d, 0])].map(rows => texture(N, new Float32Array(rows)));
      inputs.forEach((tex, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(at(['uP', 'uD'][i]), i); });
      ['uPX', 'uPY', 'uPZ', 'uPD'].forEach((name, i) => gl.uniform4fv(at(name), g.quads[i]));
      gl.uniform1i(at('uNQ'), Math.ceil(g.count / 4));
      gl.uniform3fv(at('uDomeC'), g.dome.center); gl.uniform3fv(at('uDomeI'), g.dome.axes.map(a => 1 / a));
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      gl.viewport(0, 0, N, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, N, 1, gl.RGBA, gl.FLOAT, out);
      return rays.map((_, i) => [...out.subarray(4 * i, 4 * i + 4)]);
    }), glError: gl.getError() };
  }, cases);
  assert.equal(got.glError, 0);
  const seen = {};
  cases.forEach(({ aspect, rays }, c) => rays.forEach((r, i) => {
    const [x, y, z, s] = got.rows[c][i], w = seen[r.name] ??= { rays: 0, missed: 0, distance: 0, normal: 0 };
    w.rays++;
    if (r.t < 0) { w.missed++; assert.equal(s, -1, `${r.name}, aspect ${aspect}: hit at ${s}`); return; }
    w.distance = Math.max(w.distance, Math.abs(s - r.t)); w.normal = Math.max(w.normal, Math.hypot(x - r.n[0], y - r.n[1], z - r.n[2]));
  }));
  t.diagnostic(JSON.stringify(seen));
  for (const [name, w] of Object.entries(seen)) {
    assert.ok(w.rays >= 24, `${name}: ${w.rays} rays`);
    assert.ok(w.distance < 2e-5 && w.normal < 2e-5, `${name}: ${JSON.stringify(w)}`);
  }
  for (const name of ['graze rim', 'graze top']) assert.ok(seen[name].missed >= 24 && seen[name].missed < seen[name].rays, name);
});

// The bar is every point no further than its rounding from the bar whose faces lie that much further in. The nearest
// point of that inner bar is found here without the shader's rods and balls, and its edges without those of
// rounding(): on a face, or on a line between two of the corners where three faces meet.
test('a ray meets a bar where its faces and the rounding of its edges and corners are, with their normals', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], along = (p, d, s) => p.map((v, i) => v + d[i] * s);
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const cases = [];
  for (const over of [{}, { bLean: -14 }, { bLean: 0, bEdge: 0.2 }, { bLen: 1, bHigh: 1.5, bEdge: 0.1, bLean: 5 }]) {
    const params = normalizeParams({ cut: 'bar', ...over }), geo = buildGeometry(params), { radius } = geo.round;
    const inner = Array.from({ length: geo.count }, (_, i) => { const [x, y, z, d] = geo.planes.subarray(i * 4, i * 4 + 4); return [x, y, z, d - radius]; });
    const corners = [], edges = [];
    for (let i = 0; i < inner.length; i++) for (let j = i + 1; j < inner.length; j++) for (let k = j + 1; k < inner.length; k++) {
      const [a, b, c] = [inner[i], inner[j], inner[k]], bc = cross(b, c), ca = cross(c, a), ab = cross(a, b), det = dot(a, bc);
      if (Math.abs(det) < 1e-9) continue;
      const at = [0, 1, 2].map(q => (a[3] * bc[q] + b[3] * ca[q] + c[3] * ab[q]) / det);
      if (inner.every(q => dot(q, at) <= q[3] + 1e-9)) corners.push({ at, of: [i, j, k] });
    }
    for (const [i, a] of corners.entries()) for (const b of corners.slice(i + 1)) if (a.of.filter(q => b.of.includes(q)).length === 2) edges.push([a.at, b.at]);
    assert.deepEqual([corners.length, edges.length], [8, 12], JSON.stringify(over));
    // [the nearest point of the inner bar, on what it lies]
    const nearest = x => {
      const depth = inner.map(q => q[3] - dot(q, x));
      if (depth.every(v => v >= 0)) return [x, 'inside'];
      let best = null, least = Infinity;
      const take = (y, on) => { const far = Math.hypot(...y.map((v, i) => v - x[i])); if (far < least) { least = far; best = [y, on]; } };
      inner.forEach((q, i) => { if (depth[i] >= 0) return; const y = along(x, q, depth[i]); if (inner.every((g, j) => j === i || g[3] - dot(g, y) >= -1e-12)) take(y, 'face'); });
      for (const [a, b] of edges) {
        const ab = b.map((v, i) => v - a[i]), s = dot(x.map((v, i) => v - a[i]), ab) / dot(ab, ab);
        take(along(a, ab, Math.min(1, Math.max(0, s))), s > 0 && s < 1 ? 'edge' : 'corner');
      }
      return best;
    };
    const outside = x => Math.hypot(...nearest(x)[0].map((v, i) => v - x[i])) - radius;
    const rays = [], size = [params.bLen / 2 + 0.1, params.bHigh / 2 + 0.1, 0.6];
    for (let i = 0; i < 700; i++) {
      const f = random() * 2 * Math.PI, up = (random() - 0.5) * 3, eye = unit([Math.cos(f), up, Math.sin(f)]).map(v => v * 6);
      const p = eye, d = unit(size.map((v, k) => (random() * 2 - 1) * v - eye[k])), g = s => outside(along(p, d, s));
      let a = 0, b = 20;
      for (let k = 0; k < 200; k++) { const u = a + (b - a) / 3, v = b - (b - a) / 3; if (g(u) < g(v)) b = v; else a = u; }
      const low = (a + b) / 2, deep = -g(low);
      if (deep <= 0) { rays.push({ on: deep > -2e-4 ? 'grazing' : 'missed', p, d, t: -1, n: [0, 0, 0] }); continue; }
      let o = 0, k = low;
      for (let q = 0; q < 100; q++) { const m = (o + k) / 2; if (g(m) < 0) k = m; else o = m; }
      const x = along(p, d, k), [y, on] = nearest(x);
      rays.push({ on: deep < 2e-4 ? 'grazing' : on, p, d, t: k, n: unit(x.map((v, q) => v - y[q])) });
    }
    cases.push({ over, params, radius, rays });
  }
  const got = await page.evaluate(async cases => {
    const { VS, solid, ROUNDED } = await import('/packages/gem/shaders.js'), { buildGeometry } = await import('/packages/gem/gem-renderer.js');
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    gl.getExtension('EXT_color_buffer_float');
    const fs = `#version 300 es
      precision highp float;precision highp int;precision highp sampler2D;uniform sampler2D uP,uD;out vec4 o;
${solid(false)}${ROUNDED}
      void main(){
       ivec2 q=ivec2(gl_FragCoord.xy);vec3 p=texelFetch(uP,q,0).xyz,d=texelFetch(uD,q,0).xyz,n;float t;
       o=meet(p,d,t,n)?vec4(n,t):vec4(0,0,0,-1);
      }`;
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s); }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const at = name => gl.getUniformLocation(program, name);
    const texture = (N, data) => {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, 1, 0, gl.RGBA, gl.FLOAT, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return tex;
    };
    return { rows: cases.map(({ params, rays }) => {
      const N = rays.length, g = buildGeometry(params), out = new Float32Array(4 * N), target = texture(N, null);
      const inputs = [rays.flatMap(r => [...r.p, 0]), rays.flatMap(r => [...r.d, 0])].map(rows => texture(N, new Float32Array(rows)));
      inputs.forEach((tex, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(at(['uP', 'uD'][i]), i); });
      ['uPX', 'uPY', 'uPZ', 'uPD'].forEach((name, i) => gl.uniform4fv(at(name), g.quads[i]));
      gl.uniform1i(at('uNQ'), Math.ceil(g.count / 4));
      gl.uniform1f(at('uRound'), g.round.radius);
      gl.uniform3fv(at('uEdgeA'), g.round.edges.flatMap(e => e[0])); gl.uniform3fv(at('uEdgeB'), g.round.edges.flatMap(e => e[1]));
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      gl.viewport(0, 0, N, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, N, 1, gl.RGBA, gl.FLOAT, out);
      return rays.map((_, i) => [...out.subarray(4 * i, 4 * i + 4)]);
    }), glError: gl.getError() };
  }, cases);
  assert.equal(got.glError, 0);
  // `along`: how far along the rounding the place lies that has the normal the shader gives
  const seen = {};
  cases.forEach(({ over, radius, rays }, c) => rays.forEach((r, i) => {
    const [x, y, z, s] = got.rows[c][i], w = seen[r.on] ??= { rays: 0, distance: 0, along: 0 };
    w.rays++;
    if (r.on === 'grazing') return;                            // rounding alone decides whether these meet the bar
    if (r.on === 'missed') return assert.equal(s, -1, `${JSON.stringify(over)}: a ray that misses meets the bar at ${s}`);
    assert.ok(s > 0, `${JSON.stringify(over)}: a ray that meets the ${r.on} at ${r.t} misses`);
    w.distance = Math.max(w.distance, Math.abs(s - r.t)); w.along = Math.max(w.along, radius * Math.hypot(x - r.n[0], y - r.n[1], z - r.n[2]));
  }));
  t.diagnostic(JSON.stringify(seen));
  for (const on of ['face', 'edge', 'corner', 'missed']) assert.ok(seen[on]?.rays >= 20, `${on}: ${seen[on]?.rays} rays`);
  for (const on of ['face', 'edge', 'corner']) assert.ok(seen[on].distance < 2e-5 && seen[on].along < 2e-5, `${on}: ${JSON.stringify(seen[on])}`);
  assert.ok(seen.face.along < 1e-7, 'on a face the normal is that of the face');
});

// Mean linear light of a ring of the outline of an upright stone seen from above, from `from` to `to` of its size.
const ringLight = ({ width: S, data }, aspect, from, to) => {
  const lit = [];
  let half = 0;
  for (let x = 0; x < S; x++) if (data[(S / 2 * S + x) * 4 + 3] > 127) half += 0.5;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.hypot((x + 0.5 - S / 2) / half, (y + 0.5 - S / 2) / half * aspect), i = (y * S + x) * 4;
    if (r >= from && r < to) lit.push([0, 1, 2].reduce((s, k) => s + [0.2126, 0.7152, 0.0722][k] * (data[i + k] / 255) ** 2.2, 0));
  }
  assert.ok(lit.length > 100);
  return lit.reduce((a, b) => a + b) / lit.length;
};

for (const [part, gem] of /** @type {const} */ ([['mottle', 'jade'], ['patch', 'amber']])) test(`${part}: the colour is uneven inside the stone and turns with it, and a stone without absorption stays as it is`, async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { label, ...material } = MATERIALS[gem], S = 128;
  const stone = { ...material, ...GEM_CUT[gem], env: 'custom', exp: 1, hs: 0, tilt: 90, persp: false, anim: 'none', bloomI: 0, starI: 0, tone: 'clamp', sat: 1 };
  // In even light from everywhere a stone looks the same after half a turn, unless its colour is uneven.
  const [even, one, back, full, clear, clearFull] = await page.evaluate(async ([list, S]) => {
    const { createRenderer } = await import('/packages/gem/gem-renderer.js');
    const r = createRenderer(); r.setEnvironment({ width: 8, height: 4, data: new Float32Array(8 * 4 * 4).fill(1) });
    const out = list.map(p => [...r.render(p, { size: S, passes: 8 }).data]); r.dispose();
    return out;
  }, [[{ [part]: 0 }, {}, { yaw: 180 }, { [part]: 1 }, { dens: 0, [part]: 0 }, { dens: 0, [part]: 1 }].map(change => ({ ...stone, ...change })), S]);
  // mean difference of the green in the middle of the stone, in levels; `turned`: b is turned back by half a turn first
  const off = (a, b, turned = false) => {
    let sum = 0, n = 0;
    for (let y = S * 0.35 | 0; y < S * 0.65; y++) for (let x = S * 0.35 | 0; x < S * 0.65; x++, n++) sum += Math.abs(a[(y * S + x) * 4 + 1] - b[(turned ? (S - 1 - y) * S + S - 1 - x : y * S + x) * 4 + 1]);
    return sum / n;
  };
  const seen = { even: off(even, even, true), usual: off(one, one, true), full: off(full, full, true), turned: off(one, back, true) };
  const least = { mottle: 4, patch: 1.5 };
  t.diagnostic(JSON.stringify(seen));
  assert.ok(seen.even < 1 && seen.usual > least[part] && seen.full > seen.usual, JSON.stringify(seen));
  assert.ok(seen.turned < 1, `what is inside turns with the stone: ${seen.turned}`);
  assert.deepEqual(clearFull, clear);
});

test('light from behind seeps through a cloudy stone: the thin edge glows brighter than the middle, and without milk it does not', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { label, ...jade } = MATERIALS.jade, stone = { ...jade, ...GEM_CUT.jade, env: 'custom', hs: 0, tilt: 90, anim: 'none', persp: false, bloomI: 0, starI: 0, tone: 'clamp', sat: 1 };
  const glow = async change => {
    const img = await page.evaluate(async ([p, S]) => {
      const { createRenderer } = await import('/packages/gem/gem-renderer.js');
      const W = 64, H = 32, light = new Float32Array(W * H * 4).fill(1);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x + 0.5) / W - 0.5) * 2 * Math.PI > 0) light.fill(0, (y * W + x) * 4, (y * W + x) * 4 + 3);
      const r = createRenderer(); r.setEnvironment({ width: W, height: H, data: light });
      const { data } = r.render(p, { size: S, passes: 16 }); r.dispose();
      return { width: S, data: [...data] };
    }, [{ ...stone, ...change }, 192]);
    return ringLight(img, stone.aspect, 0.9, 0.97) / ringLight(img, stone.aspect, 0, 0.3);
  };
  // The colour alone makes a thin place lighter, so the scattering is told from it in a colourless stone.
  const seen = { jade: await glow({}), clearJade: await glow({ milk: 0 }), white: await glow({ dens: 0 }), clear: await glow({ dens: 0, milk: 0 }) };
  t.diagnostic(`edge / middle: ${JSON.stringify(seen)}`);
  assert.ok(seen.jade > 1.6 && seen.jade > 1.4 * seen.clearJade, JSON.stringify(seen));
  assert.ok(seen.white > 1.25, JSON.stringify(seen));
  assert.ok(Math.abs(seen.clear - 1) < 0.05, JSON.stringify(seen));
});

test('scattering loses no light: a colourless cloudy stone in even light is as bright as the light, in every cut', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const worst = await page.evaluate(async () => {
    const { createRenderer } = await import('/packages/gem/gem-renderer.js');
    const r = createRenderer(), data = new Float32Array(8 * 4 * 4).fill(0.5), out = {};
    r.setEnvironment({ width: 8, height: 4, data });
    for (const cut of ['cabochon', 'brilliant', 'step']) for (const milk of [0.3, 2, 6]) {
      const img = r.render({ cut, milk, ior: 1.66, disp: 0.013, dens: 0, env: 'custom', hs: 0, bounces: 32, bloomI: 0, starI: 0, tone: 'clamp', sat: 1 }, { size: 96, passes: 4 });
      out[`${cut} ${milk}`] = img.data.reduce((w, v, i) => i % 4 < 3 && img.data[i | 3] === 255 ? Math.max(w, Math.abs(v - 188)) : w, 0);   // 0.5 is 188 in sRGB
    }
    r.dispose();
    return out;
  });
  t.diagnostic(`levels of 255 off: ${JSON.stringify(worst)}`);
  for (const [k, v] of Object.entries(worst)) assert.ok(v <= 4, `${k}: ${v}`);
});

test('bubbles lose no light: a colourless stone with them in even light is as bright as the light, in every cut', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // Far more bounces than a picture takes: some rays are caught between the bubbles for long.
  const worst = await page.evaluate(async () => {
    const { createRenderer } = await import('/packages/gem/gem-renderer.js');
    const r = createRenderer(), data = new Float32Array(8 * 4 * 4).fill(0.5), out = {};
    r.setEnvironment({ width: 8, height: 4, data });
    for (const cut of ['cabochon', 'brilliant', 'step']) for (const milk of [0, 2]) {
      const img = r.render({ cut, milk, bubbles: 12, ior: 1.54, disp: 0.013, dens: 0, env: 'custom', hs: 0, bounces: 1000, bloomI: 0, starI: 0, tone: 'clamp', sat: 1 }, { size: 96, passes: 4 });
      out[`${cut} ${milk}`] = img.data.reduce((w, v, i) => i % 4 < 3 && img.data[i | 3] === 255 ? Math.max(w, Math.abs(v - 188)) : w, 0);   // 0.5 is 188 in sRGB
    }
    r.dispose();
    return out;
  });
  t.diagnostic(`levels of 255 off: ${JSON.stringify(worst)}`);
  for (const [k, v] of Object.entries(worst)) assert.ok(v <= 4, `${k}: ${v}`);
});

test('the bubbles are at different depths: when a stone seen from above is tilted, the high ones move one way and the deep ones the other', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const stone = { cut: 'cabochon', aspect: 1.3, ior: 1.54, disp: 0, persp: false, env: 'soft', exp: 0.42, bloomI: 0, starI: 0, anim: 'none' }, S = 384;
  // Row of the picture where bubble n is: what changes when it is added, without its faint reflections.
  const rowOf = async (n, tilt) => {
    const [a, b] = [await render({ ...stone, tilt, bubbles: n }, { size: S, passes: 8 }), await render({ ...stone, tilt, bubbles: n + 1 }, { size: S, passes: 8 })];
    const by = Array.from({ length: S * S }, (_, i) => Math.abs(a.data[i * 4 + 1] - b.data[i * 4 + 1])), top = by.reduce((m, v) => Math.max(m, v), 0);
    const rows = by.flatMap((v, i) => v > top * 0.3 ? [Math.floor(i / S)] : []);
    assert.ok(top > 30 && rows.length > 20, `bubble ${n} is in the picture`);
    return rows.reduce((s, v) => s + v) / rows.length;
  };
  const moved = { high: [], deep: [] };
  for (const [n, { center: [, y] }] of buildGeometry(normalizeParams({ ...stone, bubbles: 12 })).bubbles.entries()) {
    if (Math.abs(y) > 0.15) moved[y > 0 ? 'high' : 'deep'].push(await rowOf(n, 80) - await rowOf(n, 90));
  }
  t.diagnostic(`pixels down the picture: ${JSON.stringify(moved, (_, v) => typeof v === 'number' ? +v.toFixed(1) : v)}`);
  assert.ok(moved.high.length >= 3 && moved.high.every(v => v < -3), JSON.stringify(moved));
  assert.ok(moved.deep.length >= 3 && moved.deep.every(v => v > 0.5), JSON.stringify(moved));
});

test('play of color loses no light, and adds no more than its flakes are said to: a colourless stone with it in even light, in every cut', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const seen = await page.evaluate(async flakes => {
    const { createRenderer } = await import('/packages/gem/gem-renderer.js');
    const r = createRenderer(), data = new Float32Array(8 * 4 * 4).fill(0.2), out = {};
    r.setEnvironment({ width: 8, height: 4, data });
    for (const f of flakes) for (const cut of ['cabochon', 'brilliant', 'step']) for (const milk of [0, 1.5, 6]) for (const bubbles of [0, 12]) {
      const img = r.render({ cut, milk, bubbles, opal: 1, flakes: f, ior: 1.45, disp: 0.01, dens: 0, env: 'custom', hs: 0, bounces: 1000, bloomI: 0, starI: 0, tone: 'clamp', sat: 1 }, { size: 96, passes: 4 });
      const on = [...img.data].filter((v, i) => i % 4 < 3 && img.data[i | 3] === 255);
      out[`${f} ${cut} ${milk} ${bubbles}`] = [f, on.reduce((a, v) => Math.min(a, v), 255), on.reduce((a, v) => Math.max(a, v), 0)];
    }
    r.dispose();
    return out;
  }, Object.keys(FLAKES));
  t.diagnostic(`darkest and brightest of 255: ${JSON.stringify(seen)}`);
  const shown = v => 255 * (1.055 * Math.min(v, 1) ** (1 / 2.4) - 0.055);
  // the tone curve mixes a little of the channels
  for (const [k, [f, least, most]] of Object.entries(seen)) assert.ok(least >= shown(0.2) - 4 && most <= shown(0.2 * FLAKES[f].gain) + 4, `${k}: ${least} ${most}`);
});

const hueOf = ([r, g, b]) => { const v = Math.max(r, g, b), c = v - Math.min(r, g, b); return c ? 60 * (v === r ? ((g - b) / c + 6) % 6 : v === g ? (b - r) / c + 2 : (r - g) / c + 4) : NaN; };
const linear = v => (v / 255) ** 2.2;

// A stone with a wide flat table seen from far away: every ray goes the same way inside. The only light is a lamp where level
// layers, by the law of the mirror, take it from, so the flakes that shine are those whose layers are nearly level.
test('the flakes of an opal show the colours that Bragg\'s law allows, bluer the more slanted they are seen', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const S = 256, ior = 1.45, flakes = 'fine', { from, to } = FLAKES[flakes], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const stone = { cut: 'step', sTable: 0.8, sCrown: 30, ior, disp: 0, spec: 1, dens: 0, opal: 1, flakes, persp: false, env: 'custom', hs: 0, anim: 'none', bloomI: 0, starI: 0, tone: 'clamp', sat: 1 };
  const geo = buildGeometry(normalizeParams(stone)), table = [...Array(geo.count).keys()].find(k => geo.planes[k * 4 + 1] > 0.9999), top = geo.planes[table * 4 + 3];
  const half = geo.radius * (1 + normalizeParams({}).pad), seen = [];
  for (const tilt of [85, 65, 45, 25]) {
    const p = { ...stone, tilt }, { M } = frameMatrices(normalizeParams(p), 0), toGem = v => [0, 1, 2].map(i => M[i] * v[0] + M[3 + i] * v[1] + M[6 + i] * v[2]);
    const view = toGem([0, 0, -1]), out = [view[0], -view[1], view[2]], lamp = [0, 1, 2].map(i => dot(M.slice(3 * i, 3 * i + 3), out));
    const light = await page.evaluate(async ([p, S, lamp]) => {
      const { createRenderer } = await import('/packages/gem/gem-renderer.js');
      const W = 256, H = 128, data = new Float32Array(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const v = (y + 0.5) / H * Math.PI, f = ((x + 0.5) / W - 0.5) * 2 * Math.PI, e = [Math.sin(v) * Math.cos(f), Math.cos(v), Math.sin(v) * Math.sin(f)];
        if (e[0] * lamp[0] + e[1] * lamp[1] + e[2] * lamp[2] > Math.cos(0.3)) data.fill(1, (y * W + x) * 4, (y * W + x) * 4 + 3);
      }
      const r = createRenderer(); r.setEnvironment({ width: W, height: H, data });
      const on = [...r.render(p, { size: S, supersample: 1, passes: 1 }).data], off = [...r.render({ ...p, opal: 0 }, { size: S, supersample: 1, passes: 1 }).data]; r.dispose();
      return { on, off };
    }, /** @type {[any, number, number[]]} */ ([p, S, lamp]));
    const sum = [0, 0, 0];
    let lit = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const o = toGem([((x + 0.5) / S * 2 - 1) * half, (1 - (y + 0.5) / S * 2) * half, 0]), k = (top - o[1]) / view[1], at = o.map((v, i) => v + view[i] * k), i = (y * S + x) * 4;
      if (Math.abs(at[0]) > 0.9 || Math.abs(at[2]) > 0.6) continue;
      // what the surface mirrors of the lamp is there without the flakes too
      const c = [0, 1, 2].map(n => Math.max(0, linear(light.on[i + n]) - linear(light.off[i + n])));
      if (Math.max(...c) > 0.05) { lit++; c.forEach((v, n) => { sum[n] += v; }); }
    }
    // the angle to level layers inside; the lamp and the drift of the spacing within a flake reach a little further
    const slant = Math.sqrt(1 - (1 - view[1] ** 2) / ior ** 2);
    seen.push({ tilt, from: Math.round(from * slant), to: Math.round(to * slant), lit, red: +(sum[0] / (sum[0] + sum[1] + sum[2])).toFixed(3), blue: +(sum[2] / (sum[0] + sum[1] + sum[2])).toFixed(3) });
  }
  t.diagnostic(JSON.stringify(seen));
  for (const s of seen) assert.ok(s.lit > 100, `the flakes shine: ${JSON.stringify(s)}`);
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k].red < seen[k - 1].red, `less red the more slanted: ${JSON.stringify(seen)}`);
  assert.ok(seen.at(-1).blue > 1.15 * seen[0].blue && seen.at(-1).red < 0.75 * seen[0].red, JSON.stringify(seen));
});

test('the opals show flakes of several colours at once from every side, which do not flicker as they turn', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const S = 192, plain = { bloomI: 0, starI: 0, anim: 'none' }, of = gem => { const { label, ...m } = MATERIALS[gem]; return { ...m, ...GEM_CUT[gem], ...plain }; };
  const shot = (p, yaw) => render({ ...p, yaw }, { size: S, passes: 8 });
  // share of the stone that is clearly red, green or blue
  const shares = ({ data }) => {
    const n = { red: 0, green: 0, blue: 0 };
    let all = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 255) continue;
      const c = [data[i], data[i + 1], data[i + 2]], hue = hueOf(c);
      all++;
      if (Math.max(...c) - Math.min(...c) < 25) continue;
      if (hue < 45 || hue > 330) n.red++; else if (hue > 75 && hue < 165) n.green++; else if (hue > 190 && hue < 265) n.blue++;
    }
    return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, +(v / all).toFixed(3)]));
  };
  const views = {};
  for (const gem of ['opal', 'blackOpal']) for (const yaw of [0, 30, 60, 90]) views[`${gem} ${yaw}`] = shares(await shot(of(gem), yaw));
  // Mean change from frame to frame, and its part that is taken back in the next one, which is flicker and not movement.
  const motion = async p => {
    const f = [];
    for (let i = 0; i < 12; i++) f.push((await shot(p, i * 1.5)).data);
    let step = 0, back = 0, n = 0;
    for (let i = 1; i < f.length - 1; i++) for (let j = 1; j < f[0].length; j += 4) {
      if (f[i][j + 2] < 255) continue;
      const a = f[i][j] - f[i - 1][j], b = f[i + 1][j] - f[i][j];
      step += Math.abs(a); back += a * b < 0 ? Math.min(Math.abs(a), Math.abs(b)) : 0; n++;
    }
    return { step: +(step / n).toFixed(2), back: +(back / n).toFixed(2) };
  };
  const turning = {};
  for (const gem of ['opal', 'blackOpal', 'diamond']) turning[gem] = await motion(of(gem));
  t.diagnostic(JSON.stringify({ views, turning }));
  for (const [view, s] of Object.entries(views)) assert.ok(Object.values(s).filter(v => v > 0.01).length >= 2, `${view}: ${JSON.stringify(s)}`);
  for (const gem of ['opal', 'blackOpal']) assert.ok(turning[gem].back < turning.diamond.back / 2, JSON.stringify(turning));
});

test('a cloudy stone has no grain: one pass shows what 64 do', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const { label, ...jade } = MATERIALS.jade, S = 256;
  // Mean step between neighbours, both well inside the outline, of the difference between one pass and 64; the difference
  // of a slow change (another place in the pixel) is even, while grain jumps.
  const grain = async p => {
    const [one, many] = [await render(p, { size: S, supersample: 1, passes: 1, frame: 0 }), await render(p, { size: S, supersample: 1, passes: 64, frame: 0 })];
    const d = i => one.data[i * 4 + 1] - many.data[i * 4 + 1];
    let sum = 0, n = 0;
    for (let y = S * 0.42 | 0; y < S * 0.58; y++) for (let x = S * 0.35 | 0; x < S * 0.65; x++) { sum += Math.abs(d(y * S + x) - d(y * S + x + 1)); n++; }
    return sum / n;
  };
  const plain = { bloomI: 0, starI: 0, env: 'soft', exp: 0.42 };                       // no small lights, whose reflections have hard edges
  const cloudy = await grain({ ...jade, ...GEM_CUT.jade, ...plain }), clear = await grain({ ...jade, ...GEM_CUT.jade, ...plain, milk: 0 });
  t.diagnostic(`levels of 255: cloudy ${cloudy.toFixed(3)}, clear ${clear.toFixed(3)}`);
  assert.ok(cloudy < 0.5, `${cloudy}`);
});

test('UNCURVE gives back the radiance that the core has toned', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const r = await page.evaluate(async () => {
    const { FS, VS, UNCURVE } = await import('/packages/gem/shaders.js');
    const { srgbToLinear } = await import('/packages/gem/gem-renderer.js');
    const levels = [0, 0.02, 0.3, 1, 4, 20], all = levels.flatMap(r => levels.flatMap(g => levels.map(b => [r, g, b]))), N = all.length;
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    gl.getExtension('EXT_color_buffer_float');
    const program = fs => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      return p;
    };
    const texture = (format, type, data) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, format, N, 1, 0, gl.RGBA, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return tex;
    };
    const floats = rows => texture(gl.RGBA32F, gl.FLOAT, new Float32Array(rows.flatMap(c => [...c, 1])));
    const none = floats(all.map(() => [0, 0, 0]));
    // Draws one row of N pixels with the inputs in this order, and returns what it drew and its texture.
    const draw = (fs, inputs, set, coded = false) => {
      const p = program(fs), at = name => gl.getUniformLocation(p, name), type = coded ? gl.UNSIGNED_BYTE : gl.FLOAT;
      const tex = texture(coded ? gl.RGBA8 : gl.RGBA32F, type, null), out = coded ? new Uint8Array(4 * N) : new Float32Array(4 * N);
      gl.useProgram(p);
      Object.entries(inputs).forEach(([name, input], unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, input); gl.uniform1i(at(name), unit); });
      gl.activeTexture(gl.TEXTURE0);
      set(at);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, N, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, N, 1, gl.RGBA, type, out);
      return { tex, rows: all.map((_, i) => [...out.subarray(4 * i, 4 * i + 3)]) };
    };
    const undo = tex => draw(`#version 300 es
      precision highp float;uniform sampler2D uTex;out vec4 o;${UNCURVE}
      void main(){o=vec4(unbleed(unreinhard(texelFetch(uTex,ivec2(gl_FragCoord.xy),0).rgb,24.)),1);}`, { uTex: tex }, () => {}).rows;
    // The core's own shaders; `comp` reads colours folded as c / (1 + max c).
    const toned = draw(FS.comp, { uHdr: floats(all.map(c => c.map(v => v / (1 + Math.max(...c))))), uBloom: none, uStar: none, uLinger: none },
      at => { gl.uniform1f(at('uExp'), 1); gl.uniform1f(at('uSat'), 1); gl.uniform1i(at('uTone'), 1); });
    const coded = draw(FS.fin, { uComp: toned.tex }, at => gl.uniform1i(at('uSS'), 1), true);
    return { all, exact: undo(toned.tex), rounded: undo(floats(coded.rows.map(c => c.map(v => srgbToLinear(v / 255))))), error: gl.getError() };
  });
  assert.equal(r.error, 0);
  // Half a step of the 8 bits is at most 0.0045 of linear light, which the inverse of the curve stretches by (1 + max x)².
  const worst = { exact: 0, rounded: 0 };
  r.all.forEach((x, i) => x.forEach((v, c) => {
    const m = Math.max(...x);
    worst.exact = Math.max(worst.exact, Math.abs(r.exact[i][c] - v) / (1 + m));
    if (m <= 4) worst.rounded = Math.max(worst.rounded, Math.abs(r.rounded[i][c] - v) / (1 + m) ** 2);
  }));
  t.diagnostic(JSON.stringify(worst));
  assert.ok(worst.exact < 1e-4, `${worst.exact}`);
  assert.ok(worst.rounded < 0.0055, `${worst.rounded}`);
});

test('without bloom and star the glow is neither drawn nor given textures', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const count = await page.evaluate(async () => {
    const { createRenderer } = await import('/packages/gem/gem-renderer.js');
    return [[0, 0], [0.5, 0], [0, 0.5]].map(([bloomI, starI]) => {
      const canvas = new OffscreenCanvas(64, 64), r = createRenderer(canvas), gl = canvas.getContext('webgl2'), n = { draws: 0, textures: 0 };
      const { drawArrays, createTexture } = gl;
      gl.drawArrays = (...a) => { n.draws++; drawArrays.apply(gl, a); };
      gl.createTexture = () => { n.textures++; return createTexture.call(gl); };
      r.drawToCanvas({ bloomI, starI });
      r.dispose();
      return n;
    });
  });
  t.diagnostic(JSON.stringify(count));
  assert.deepEqual(count[0], { draws: 3, textures: 3 });       // the gem, the tone curve, the output; two targets and the environment
  for (const n of count.slice(1)) assert.ok(n.draws > 3 && n.textures > 3);
});

test('a glow that falls off keeps its light at what is bright and loses it far from there', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // on black and with the colours as they come, so that a pixel's numbers are the light it shows
  const S = 256, plain = { tone: 'clamp', sat: 1, starI: 0, bg: 'color', bgCol: '#000000', anim: 'none' }, opts = { size: S, supersample: 1, passes: 8 };
  const lightOf = (data, i) => linear(data[i * 4]) + linear(data[i * 4 + 1]) + linear(data[i * 4 + 2]);
  // the glow of each pixel without the fall-off and with it, in a picture exposed by `exp`
  const glows = async exp => {
    const [none, even, falling] = await Promise.all([{ bloomI: 0 }, { bloomI: 2, bloomF: 0 }, { bloomI: 2, bloomF: 0.6 }].map(async more => (await render({ ...plain, exp, ...more }, opts)).data));
    let brighter = 0;
    for (let i = 0; i < even.length; i++) if (falling[i] > even[i] + 1) brighter++;
    return { stone: Array.from({ length: S * S }, (_, i) => lightOf(none, i) > 0), even: Array.from({ length: S * S }, (_, i) => lightOf(even, i) - lightOf(none, i)), falling: Array.from({ length: S * S }, (_, i) => lightOf(falling, i) - lightOf(none, i)), brighter };
  };
  const kept = (g, pixels) => pixels.reduce((sum, i) => sum + g.falling[i], 0) / pixels.reduce((sum, i) => sum + g.even[i], 0);
  // Where the glow is strongest: dim enough that no light is cut off at white.
  const dim = await glows(0.05), peaks = dim.even.map((_, i) => i).sort((a, b) => dim.even[b] - dim.even[a]).slice(0, S * S / 200);
  // Beside the stone and far from it: bright enough that the glow shows on the black around the stone.
  const lit = await glows(1), of = lit.stone.flatMap((s, i) => s ? [[i % S, Math.floor(i / S)]] : []), centre = [0, 1].map(c => of.reduce((sum, p) => sum + p[c], 0) / of.length);
  const from = i => Math.hypot(i % S - centre[0], Math.floor(i / S) - centre[1]), rim = Math.max(...of.map(([x, y]) => Math.hypot(x - centre[0], y - centre[1])));
  const band = (lo, hi) => lit.even.map((_, i) => i).filter(i => from(i) > rim + lo && from(i) <= rim + hi), beside = band(1, 6), far = band(12, 28);
  const mean = pixels => pixels.reduce((sum, i) => sum + lit.even[i], 0) / pixels.length;
  t.diagnostic(JSON.stringify({ rim, peaks: kept(dim, peaks), beside: [beside.length, mean(beside), kept(lit, beside)], far: [far.length, mean(far), kept(lit, far)], brighter: [dim.brighter, lit.brighter] }));
  assert.ok(far.length > 1000 && mean(far) > 0.001, `without the fall-off the glow reaches far from the stone: ${mean(far)} over ${far.length} pixels`);
  assert.ok(kept(dim, peaks) > 0.5, `where the glow is strongest ${kept(dim, peaks)} of it is left`);
  assert.ok(kept(lit, far) < 0.15 && kept(lit, far) < 0.5 * kept(lit, beside), `far from the stone ${kept(lit, far)} of the glow is left, beside it ${kept(lit, beside)}`);
  assert.equal(dim.brighter + lit.brighter, 0, 'nowhere does the fall-off add light');
});

test('the table does not flash during the default twinkle', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const S = 128, y = [];
  for (let i = 0; i < 24; i++) {
    const { data } = await render({}, { size: S, supersample: 1, passes: 6, time: i / 24 });
    let sum = 0, n = 0;
    for (let r = 44; r < 75; r++) for (let c = 44; c < 84; c++) { const j = (r * S + c) * 4; sum += 0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]; n++; }
    y.push(sum / n);
  }
  const ratio = Math.max(...y) / Math.min(...y);
  t.diagnostic(`table luminance over the loop: max/min ${ratio.toFixed(3)}`);
  assert.ok(ratio < 1.15, `max/min ${ratio}`);
});

test('a metal mirrors no more light than there is: in even light a smooth bar has the colours it mirrors with, and a matt one is no brighter', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const seen = await page.evaluate(async () => {
    const { createRenderer, mirrorColours } = await import('/packages/gem/gem-renderer.js');
    const r = createRenderer(), data = new Float32Array(8 * 4 * 4).fill(0.5), out = {};
    r.setEnvironment({ width: 8, height: 4, data });
    const toScreen = v => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), mirror = mirrorColours('gold');
    // what the screen shows of the light where the metal mirrors least and most of each colour
    out.range = [0, 1, 2].map(c => { const of = mirror.filter((_, i) => i % 3 === c); return [Math.min(...of), Math.max(...of)].map(v => toScreen(0.5 * v)); });
    for (const rough of [0, 0.14, 0.6]) for (const [name, more] of [['even', { ripple: 0, stamp: 0 }], ['marked', { ripple: 0, stamp: 0.6 }], ['uneven', { ripple: 1, wear: 1, stamp: 0.6 }]]) {
      const img = r.render({ metal: 'gold', cut: 'bar', rough, ...more, tilt: 50, yaw: 28, env: 'custom', hs: 0, bloomI: 0, starI: 0, tone: 'clamp', sat: 1 }, { size: 96, passes: 8 });
      const least = [255, 255, 255], most = [0, 0, 0], sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] === 255) { n++; for (let c = 0; c < 3; c++) { const v = img.data[i + c]; least[c] = Math.min(least[c], v); most[c] = Math.max(most[c], v); sum[c] += v; } }
      out[`${rough} ${name}`] = { n, least, most, mean: sum.map(v => v / n) };
    }
    r.dispose();
    return out;
  });
  t.diagnostic(JSON.stringify(seen));
  const { range, ...bars } = seen;
  for (const [name, { n, least, most, mean }] of Object.entries(bars)) {
    assert.ok(n > 500, `${name}: ${n} pixels of the bar`);
    for (let c = 0; c < 3; c++) {
      assert.ok(most[c] <= range[c][1] + 2, `${name}: colour ${c} is ${most[c]}, and the light mirrored whole is ${range[c][1]}`);
      if (name.startsWith('0 ')) assert.ok(least[c] >= range[c][0] - 2, `${name}: colour ${c} is ${least[c]}, and the least the metal mirrors gives ${range[c][0]}`);
      // a matt face hides some of its own mirrors from the light, and no more than that is lost
      assert.ok(mean[c] > 0.8 * bars['0 even'].mean[c], `${name}: colour ${c} is ${mean[c]} on average, of ${bars['0 even'].mean[c]} when smooth`);
    }
    assert.ok(mean[0] > mean[1] + 10 && mean[1] > mean[2] + 30, `${name} is gold: ${mean}`);
  }
});

const shown = (a, b) => { let most = 0, brighter = 0, darker = 0; for (let i = 0; i < a.data.length; i++) { const d = b.data[i] - a.data[i]; most = Math.max(most, Math.abs(d)); if (d > 8) brighter++; if (d < -1) darker++; } return { most, brighter, darker }; };

test('an afterglow adds what was bright in the frames before, and nothing where the picture stays as it was', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  // on a background and with the colours as they come, so that each of a pixel's three numbers is the light it shows
  const S = 256, plain = { bloomI: 0, starI: 0, tone: 'clamp', sat: 1, bg: 'color', anim: 'spin', amount: 360 }, opts = { size: S, supersample: 1, passes: 4, frame: 30, frames: 120 };
  const now = await render(plain, opts), glowing = await render({ ...plain, linger: 5 }, opts), moving = shown(now, glowing);
  t.diagnostic(`moving: ${JSON.stringify(moving)}`);
  assert.ok(moving.brighter > 20 && moving.darker === 0, JSON.stringify(moving));
  // Whatever it adds was, in one of the five frames before, brighter than the screen can show. Those frames are looked
  // at as the afterglow looks at them: at half the size and by the first two of their passes. They have no background,
  // so that a pixel which the stone covers in one of the two tells how bright the stone is, and not half of it.
  const H = S / 2, before = [];
  for (let j = 1; j <= 5; j++) before.push(await render({ ...plain, bg: 'transparent' }, { ...opts, size: H, passes: 2, frame: 30 - j }));
  let added = 0, unfounded = 0;
  for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
    const i = (y * S + x) * 4;
    if (![0, 1, 2].some(c => glowing.data[i + c] - now.data[i + c] > 16)) continue;
    added++;
    // a pixel there is spread over its neighbours when it is brought to the size of the picture
    const bright = before.some(({ data }) => {
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        const X = (x >> 1) + u, Y = (y >> 1) + v, k = (Y * H + X) * 4;
        if (X >= 0 && Y >= 0 && X < H && Y < H && Math.max(data[k], data[k + 1], data[k + 2]) === 255) return true;
      }
      return false;
    });
    if (!bright) unfounded++;
  }
  t.diagnostic(`pixels with an afterglow: ${added}, of which nothing was bright near ${unfounded}`);
  assert.ok(added > 10 && unfounded === 0, `${added} ${unfounded}`);
  // a stone that turns once round with every frame looks the same in each
  const round = { ...plain, anim: 'spin', amount: 360 * 120 };
  const same = shown(await render(round, opts), await render({ ...round, linger: 5 }, opts));
  t.diagnostic(`unchanged: ${JSON.stringify(same)}`);
  assert.ok(same.most <= 1, JSON.stringify(same));
  for (const still of [{ anim: 'none' }, { amount: 0 }]) assert.equal(shown(await render({ ...plain, ...still }, opts), await render({ ...plain, ...still, linger: 5 }, opts)).most, 0, JSON.stringify(still));
  assert.equal(shown(await render(plain, { ...opts, frames: 1, frame: 0 }), await render({ ...plain, linger: 5 }, { ...opts, frames: 1, frame: 0 })).most, 0, 'a single frame has none before it');
});

test('the rays of the star are lines without dots in a large picture too', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const P = { bg: 'color', bgCol: '#000000', bloomI: 0, starI: 0, linger: 0, shimmer: 0, rain: 0, anim: 'spin', frames: 480 }, size = 1296, opts = { size, supersample: 1, passes: 1, frame: 133 };
  const [gem, lit] = [(await render(P, opts)).data, (await render({ ...P, starI: 2 }, opts)).data];
  // beside the gem there is nothing but rays; they go at 45°, and a dot is as far from the next as the samples were: 2.5 pixels of half the size
  let dots = 0, light = 0;
  for (let y = 4; y < size - 4; y++) for (let x = 4; x < size - 4; x++) {
    const at = (dx, dy) => ((y + dy) * size + x + dx) * 4, near = [[0, 0], [2, 2], [-2, -2], [2, -2], [-2, 2]].map(d => at(...d));
    if (near.some(i => gem[i] || gem[i + 1] || gem[i + 2])) continue;
    const [c, a, b, d, e] = near.map(i => lit[i] + lit[i + 1] + lit[i + 2]);
    dots += Math.min(Math.abs(c - (a + b) / 2), Math.abs(c - (d + e) / 2)); light += c;
  }
  t.diagnostic(`dots ${(dots / light).toFixed(4)} of the light`);
  assert.ok(light > 0);
  assert.ok(dots / light < 0.025);
});

test('with `even` a pass shows no stripes or dots from pixel to pixel, comes nearer to the finished picture, and four passes are left alone', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const out = await page.evaluate(async () => {
    const G = await import('/packages/gem/gem-renderer.js'), c = document.createElement('canvas'), size = c.width = c.height = 512, r = G.createRenderer(c), gl = c.getContext('webgl2');
    const P = G.normalizeParams({ bg: 'color', anim: 'spin', frames: 480, linger: 0 });
    const shot = opts => { r.drawToCanvas(P, { frame: 133, ...opts }); const px = new Uint8Array(size * size * 4); gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const done = shot({ add: 64 }), off = a => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - done[i]) ** 2; return Math.sqrt(s / a.length); };
    // how far a row lies from the mean of the two beside it
    const stripes = a => { let s = 0; for (let i = size * 4; i < a.length - size * 4; i++) s += Math.abs(a[i] - (a[i - size * 4] + a[i + size * 4]) / 2); return s / a.length; };
    const [raw, even] = [false, true].map(even => shot({ even })), [four, fourEven] = [false, true].map(even => shot({ add: 4, even }));
    r.dispose();
    return { stripes: [raw, even, done].map(stripes), off: [raw, even].map(off), same: four.every((v, i) => v === fourEven[i]) };
  });
  t.diagnostic(JSON.stringify(out));
  assert.ok(out.stripes[0] > 1.5 * out.stripes[2], 'the dither is there without it');
  assert.ok(out.stripes[1] < out.stripes[2], 'no more stripes than the finished picture has');
  assert.ok(out.off[1] < 0.85 * out.off[0]);
  assert.ok(out.same);
});

test('a frame that drawToCanvas draws after others has the afterglow of the frame drawn alone, and traces fewer of the frames before', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const r = await page.evaluate(async () => {
    const { createRenderer } = await import('/packages/gem/gem-renderer.js');
    const S = 128, spinning = { linger: 5, anim: 'spin', amount: 360, bloomI: 0.3, starI: 0.3 }, opts = frame => ({ frame, frames: 120 });
    const make = () => {
      const canvas = new OffscreenCanvas(S, S), r = createRenderer(canvas), gl = canvas.getContext('webgl2'), n = { draws: 0 }, { drawArrays } = gl;
      gl.drawArrays = (...a) => { n.draws++; drawArrays.apply(gl, a); };
      const shown = () => { const px = new Uint8Array(S * S * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
      return { r, n, shown };
    };
    /** The picture of these params at this frame from a renderer that has drawn nothing else, and what it took. */
    const alone = (params, frame) => { const { r, n, shown } = make(); r.drawToCanvas(params, opts(frame)); const px = shown(); r.dispose(); return { px, draws: n.draws }; };
    const apart = (a, b) => { let most = 0; for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i])); return most; };
    // more frames than are kept, so the oldest make room
    const played = make(), draws = [];
    for (let frame = 20; frame <= 60; frame++) { const before = played.n.draws; played.r.drawToCanvas(spinning, opts(frame)); draws.push(played.n.draws - before); }
    const last = alone(spinning, 60), out = { first: draws[0], later: draws.slice(1), alone: last.draws, played: apart(played.shown(), last.px) };
    // a frame out of turn, and other params at a frame whose neighbours are kept for the params before
    played.r.drawToCanvas(spinning, opts(100));
    out.jumped = apart(played.shown(), alone(spinning, 100).px);
    const tilted = { ...spinning, tilt: 30 };
    played.r.drawToCanvas(tilted, opts(99));
    out.changed = apart(played.shown(), alone(tilted, 99).px);
    played.r.dispose();
    // a motion that is played as a trail
    const trailed = make();
    out.trail = [];
    for (let frame = 20; frame <= 30; frame++) { const before = trailed.n.draws; trailed.r.drawToCanvas(spinning, { ...opts(frame), trail: true }); out.trail.push(trailed.n.draws - before); }
    trailed.r.dispose();
    return out;
  });
  t.diagnostic(JSON.stringify({ ...r, later: [...new Set(r.later)], trail: [...new Set(r.trail)] }));
  assert.equal(r.first, r.alone);
  // each of the five frames before takes two traces, their mean and a look for what is bright in it
  for (const n of r.later) assert.equal(n, r.first - 20);
  for (const n of r.trail.slice(1)) assert.equal(n, r.trail[0] - 20);
  assert.ok(r.played <= 1 && r.jumped <= 1 && r.changed <= 1, JSON.stringify([r.played, r.jumped, r.changed]));
});

test('a place without a photograph is behind the gem from the first draw on, also right after a place that has one', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const r = await page.evaluate(async () => {
    const G = await import('/packages/gem/gem-renderer.js'), corners = [], errors = [];
    await G.loadPlace('garden');
    for (const bg of ['check', 'checkTable', 'room']) for (const linger of [0, 5]) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const r = G.createRenderer(cv), gl = cv.getContext('webgl2'), px = new Uint8Array(4);
      cv.width = cv.height = 64; r.drawToCanvas(G.normalizeParams({ bg: 'garden' }), { add: 2 }); cv.width = cv.height = 128;   // another size, so that the targets are made anew
      for (const add of [1, 1, 2, 3]) {
        r.drawToCanvas(G.normalizeParams({ bg, linger, anim: 'spin' }), { frame: 30, add });
        gl.readPixels(2, 125, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); corners.push([bg, linger, add, px[0]]); errors.push(gl.getError());
      }
      r.dispose();
    }
    return { corners, errors };
  });
  assert.deepEqual(r.errors.filter(e => e), [], JSON.stringify(r));
  for (let i = 0; i < r.corners.length; i += 4) for (const c of r.corners.slice(i, i + 4)) assert.ok(Math.abs(c[3] - r.corners[i % 8 < 4 ? i : i - 4][3]) <= 3, JSON.stringify(r.corners));
});

test('the afterglow and the shimmer of the rays close the loop: its end is its beginning', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const opts = { size: 128, supersample: 1, passes: 4, frames: 120 }, p = { linger: 5, shimmer: 0.6 };
  const ends = shown(await render(p, { ...opts, time: 0 }), await render(p, { ...opts, time: 1 }));
  t.diagnostic(JSON.stringify(ends));
  assert.ok(ends.most <= 1, JSON.stringify(ends));
});

test('with shimmer the rays of a still stone change from frame to frame, and without it they do not', async t => {
  if (skip) return t.skip('Playwright Chromium is not installed');
  const opts = { size: 128, supersample: 1, passes: 4, frames: 120 }, still = { anim: 'none', starI: 0.8, bloomI: 0 };
  const pair = async more => shown(await render({ ...still, ...more }, { ...opts, frame: 0 }), await render({ ...still, ...more }, { ...opts, frame: 9 }));
  const steady = await pair({}), fluttering = await pair({ shimmer: 0.6 });
  t.diagnostic(`without ${JSON.stringify(steady)}, with ${JSON.stringify(fluttering)}`);
  assert.equal(steady.most, 0);
  assert.ok(fluttering.most > 8, JSON.stringify(fluttering));
  // the stone itself is the same: without a star the shimmer is nowhere
  assert.equal((await pair({ starI: 0, shimmer: 0.6 })).most, 0);
});

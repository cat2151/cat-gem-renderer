import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellToScreen, foldPoint, screenToCell, SCREEN_HALF, TRIANGLE_R, inView, starRays, fits } from './mirror.js';

const close = (a, b, msg) => { assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9, `${msg}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };
const rot = (p, t) => ({ x: p.x * Math.cos(t) - p.y * Math.sin(t), y: p.x * Math.sin(t) + p.y * Math.cos(t) });
const reflect = (p, d) => { const s = 2 * (p.x * d.x + p.y * d.y); return { x: s * d.x - p.x, y: s * d.y - p.y }; };

test('screenToCell: the screen centre is the tube centre, or the lower corner of three mirrors; the half of the smaller side is SCREEN_HALF', () => {
  close(screenToCell(400, 300, 800, 600, 2), { x: 0, y: 0 }, 'centre');
  close(screenToCell(400, 600, 800, 600, 2), { x: 0, y: SCREEN_HALF[2] }, 'top edge');
  close(screenToCell(400, 0, 800, 600, 3), { x: 0, y: -TRIANGLE_R - SCREEN_HALF[3] }, 'bottom edge');
  for (const angle of [0, 0.7, -2]) close(screenToCell(400, 300, 800, 600, 3, angle), { x: 0, y: -TRIANGLE_R }, 'corner');
});

test('three mirrors: six images meet in the middle of the screen, and all of them show the triangle\'s lower corner', () => {
  const near = Array.from({ length: 12 }, (_, i) => { const a = (i + 0.5) * Math.PI / 6, p = screenToCell(400 + 5 * Math.cos(a), 300 + 5 * Math.sin(a), 800, 600, 3); return foldPoint(p.x, p.y, { mirrors: 3 }); });
  for (const q of near) assert.ok(Math.hypot(q.x, q.y + TRIANGLE_R) < 0.06, JSON.stringify(q));
  // Two points in each image; from the triangle itself the reflections add up either way round to the image opposite.
  assert.deepEqual(near.map(q => q.k).sort(), [0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3]);
});

test('an angle turns the picture counter-clockwise about the middle of the screen', () => {
  for (const mirrors of [2, 3]) for (const angle of [0.1, Math.PI / 2, 4]) for (const p of [{ x: 100, y: 0 }, { x: -30, y: 210 }]) {
    const q = rot(p, angle), was = screenToCell(400 + p.x, 300 + p.y, 800, 600, mirrors);
    close(screenToCell(400 + q.x, 300 + q.y, 800, 600, mirrors, angle), was, `${mirrors} mirrors, ${angle}`);
    close(cellToScreen(was.x, was.y, 800, 600, mirrors, angle), { x: 400 + q.x, y: 300 + q.y }, `back, ${mirrors} mirrors, ${angle}`);
  }
});

test('two mirrors: the wedge opens downward; rotations by 360°/n and reflections fold to the same point', () => {
  for (const n of [2, 3, 6, 12]) {
    const a = Math.PI / n;
    const p = rot({ x: 0, y: -0.6 }, 0.3 * a);               // inside wedge 0
    const f = foldPoint(p.x, p.y, { mirrors: 2, n });
    close(f, p, `n=${n} inside`); assert.equal(f.k, 0);
    for (let j = 1; j < n; j++) {
      const q = foldPoint(...Object.values(rot(p, 2 * a * j)), { mirrors: 2, n });
      close(q, p, `n=${n} rotation ${j}`); assert.equal(q.k, Math.min(2 * j, 2 * n - 2 * j));
    }
    const m = reflect(p, { x: Math.sin(a / 2), y: -Math.cos(a / 2) });
    const g = foldPoint(m.x, m.y, { mirrors: 2, n });
    close(g, p, `n=${n} reflection`); assert.equal(g.k, 1);
  }
});

test('three mirrors: edge reflections and lattice translations fold to the same point', () => {
  const p = { x: 0.1, y: -0.2 }, h = TRIANGLE_R / 2;
  const f = foldPoint(p.x, p.y, { mirrors: 3 });
  close(f, p, 'inside'); assert.equal(f.k, 0);
  const top = foldPoint(p.x, 2 * h - p.y, { mirrors: 3 });
  close(top, p, 'top edge'); assert.equal(top.k, 1);
  for (const [nx, ny] of [[0, 1], [Math.sqrt(3) / 2, -0.5], [-Math.sqrt(3) / 2, -0.5]]) {
    const t = 3 * TRIANGLE_R;
    const q = foldPoint(p.x + t * nx, p.y + t * ny, { mirrors: 3 });
    // The straight path crosses two lines of the translation's family and one of each other family.
    close(q, p, `translation ${nx},${ny}`); assert.equal(q.k, 4);
  }
});

test('the star has rays apart in at least three directions that every mirror turns into each other', () => {
  const deg = Math.PI / 180;
  for (const cfg of [2, 3, 4, 5, 6, 7, 12].map(n => ({ mirrors: 2, n })).concat({ mirrors: 3 })) {
    const { count, angle } = starRays(cfg), rays = Array.from({ length: count }, (_, i) => angle + i * 2 * Math.PI / count);
    // Directions of the mirrors that bound the region.
    const lines = cfg.mirrors === 3 ? [0, 60 * deg, 120 * deg] : [-1, 1].map(s => -Math.PI / 2 + s * Math.PI / cfg.n / 2);
    assert.ok(count >= 4);
    const turned = starRays({ ...cfg, angle: 0.3 });
    assert.equal(turned.count, count); assert.ok(Math.abs(turned.angle - angle - 0.3) < 1e-12);
    for (const l of lines) for (const r of rays) assert.ok(rays.some(q => Math.cos(q - (2 * l - r)) > 1 - 1e-9), `${JSON.stringify(cfg)}: ${r}`);
  }
});

test('inView is true for exactly the squares that reach into what the mirrors show', () => {
  for (const cfg of [{ mirrors: 2, n: 2 }, { mirrors: 2, n: 6 }, { mirrors: 2, n: 12 }, { mirrors: 3 }]) {
    const shown = [], G = 160;
    for (let i = 0; i <= G; i++) for (let j = 0; j <= G; j++) {
      const x = i / G * 2 - 1, y = j / G * 2 - 1;
      if (x * x + y * y <= 1 && foldPoint(x, y, cfg).k === 0) shown.push([x, y]);
    }
    let both = 0;
    for (let i = 0; i < 400; i++) {
      const x = (i * 0.618 % 1) * 2 - 1, y = (i * 0.414 % 1) * 2 - 1, half = 0.03 + 0.2 * (i * 0.732 % 1);
      const reaches = m => shown.some(([a, b]) => Math.abs(a - x) <= half + m && Math.abs(b - y) <= half + m);
      if (reaches(0)) { both |= 1; assert.ok(inView(x, y, half, cfg), `${x} ${y} ${half} ${JSON.stringify(cfg)}`); }
      // The wedge is taken with straight corners a little outside the round wall.
      else if (!reaches(0.05) && Math.hypot(x, y) < 0.8) { both |= 2; assert.ok(!inView(x, y, half, cfg), `${x} ${y} ${half} ${JSON.stringify(cfg)}`); }
    }
    assert.equal(both, 3);
  }
});

test('fits is true for exactly the discs whose whole rim is folded nowhere and lies inside the wall', () => {
  for (const view of [{ mirrors: 2, n: 2 }, { mirrors: 2, n: 4 }, { mirrors: 2, n: 7 }, { mirrors: 3 }]) {
    let yes = 0;
    for (let i = 0; i < 4000; i++) {
      const x = (i * 0.6180339887) % 1 * 2 - 1, y = (i * 0.4142135624) % 1 * 2 - 1, r = 0.02 + (i * 0.7320508076) % 1 * 0.25;
      const free = by => Array.from({ length: 180 }, (_, k) => k * Math.PI / 90).every(a => {
        const px = x + (r + by) * Math.cos(a), py = y + (r + by) * Math.sin(a);
        return Math.hypot(px, py) <= 1 && foldPoint(px, py, view).k === 0;
      });
      if (fits(x, y, r, view)) { yes++; assert.ok(free(-1e-3), JSON.stringify({ view, x, y, r })); }
      else assert.ok(!free(1e-3), JSON.stringify({ view, x, y, r }));
    }
    assert.ok(yes > 20, JSON.stringify(view));
  }
});

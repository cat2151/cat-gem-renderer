"""Check fluorescence.py against a photon tracer in numpy that shares only the IOR with it.

Usage: python packages/reference/fluorescence_check.py [--rays N]

The gem is an irregular tetrahedron, in which no light stays trapped by total reflection. Exits 1 unless
1. under an environment of 1 everywhere, with little absorption and none in red, the image is
   fluor * (sg + sb) * (length of the view path inside the gem), within 2 % over the image and each quarter of it;
2. with no absorption in red and an uneven environment, the red leaving the gem in all directions is fluor times the
   green and blue absorbed, within 3 %;
3. with absorption in red as well, the red leaving is what is left of photons absorbed, emitted again and followed
   out of the gem, within 3 %;
4. a lopsided environment looks the same to it as in Mitsuba's envmap, within 1 % in 99 % of the directions (the sums over all
   directions above hardly change when the environment is turned around).
"""
import argparse
import sys
import tempfile
from pathlib import Path

import drjit as dr
import mitsuba as mi
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dispersion  # noqa: E402  (selects the variant)
import fluorescence  # noqa: E402
import prism_check  # noqa: E402

IOR, DISP, FLUOR = 1.77, 0.018, 0.15
VERTS = np.array([(-0.9, -0.6, -0.5), (1.0, -0.5, -0.3), (0.1, 0.9, -0.6), (-0.1, 0.05, 0.8)])
TRIS = [(0, 1, 2), (0, 1, 3), (1, 2, 3), (2, 0, 3)]
RADIUS = 1.5        # of a sphere around the origin that holds the gem
MAX_DEPTH = 2000    # light paths end by leaving or by absorption, not by this
RES, HALF = 64, 1.1
ENV_W, ENV_H = 512, 256


def planes():
    """Outward unit normals and distances of the faces."""
    n = np.array([np.cross(VERTS[b] - VERTS[a], VERTS[c] - VERTS[a]) for a, b, c in TRIS])
    n /= np.linalg.norm(n, axis=1)[:, None]
    d = (n * VERTS[[t[0] for t in TRIS]]).sum(1)
    flip = np.sign(d - n @ VERTS.mean(0))
    return n * flip[:, None], d * flip


N, D = planes()


def ior(nm):
    a, b = dispersion.cauchy(IOR, DISP)
    return a + b / (nm * 1e-3) ** 2


def fresnel(cos_i, eta):
    """Unpolarized reflectance and cosine of the refracted ray; eta = n behind / n in front."""
    k = 1 - (1 - cos_i ** 2) / eta ** 2
    cos_t = np.sqrt(np.maximum(k, 0))
    rs, rp = (cos_i - eta * cos_t) / (cos_i + eta * cos_t), (eta * cos_i - cos_t) / (eta * cos_i + cos_t)
    return np.where(k <= 0, 1.0, (rs ** 2 + rp ** 2) / 2), cos_t


def enter(o, d, n, rng):
    """(index, point, direction inside) of the rays that hit the solid and refract into it."""
    dn, dist = d @ N.T, D - o @ N.T
    t = dist / dn
    near = np.where(dn < 0, t, -np.inf)
    face, tn = near.argmax(1), near.max(1)
    hit = np.flatnonzero(tn < np.where(dn > 0, t, np.inf).min(1))
    face, d = face[hit], d[hit]
    c = -(d * N[face]).sum(1)
    r, ct = fresnel(c, n)
    into = rng.random(len(hit)) >= r
    inside = d / n + (c / n - ct)[:, None] * N[face]
    return hit[into], (o[hit] + tn[hit][:, None] * d)[into], inside[into]


def follow(x, d, n, sigma, rng):
    """Photons inside the solid until they leave or are absorbed: (length travelled, absorbed, last point)."""
    x, d = x.copy(), d.copy()
    length, absorbed, live = np.zeros(len(x)), np.zeros(len(x), bool), np.arange(len(x))
    for _ in range(MAX_DEPTH):
        if not len(live):
            break
        dn = d[live] @ N.T
        t = np.where(dn > 1e-12, (D - x[live] @ N.T) / np.where(dn > 1e-12, dn, 1), np.inf)
        face, t = t.argmin(1), np.maximum(t.min(1), 0)
        free = rng.exponential(1, len(live)) / sigma if sigma > 0 else np.full(len(live), np.inf)
        step = np.minimum(t, free)
        length[live] += step
        x[live] += step[:, None] * d[live]
        absorbed[live] = free < t
        c = dn[np.arange(len(live)), face]
        r, _ = fresnel(np.minimum(c, 1), 1 / n)
        back = (free >= t) & (rng.random(len(live)) < r)
        d[live[back]] -= 2 * c[back][:, None] * N[face[back]]
        live = live[back]
    return length, absorbed, x


def lines(count, rng):
    """Random straight lines through the sphere around the gem, evenly over all directions and positions."""
    d = sphere(count, rng)
    a = np.cross(d, np.where(np.abs(d[:, :1]) < 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]]))
    a /= np.linalg.norm(a, axis=1)[:, None]
    r, p = RADIUS * np.sqrt(rng.random(count)), 2 * np.pi * rng.random(count)
    return (r * np.cos(p))[:, None] * a + (r * np.sin(p))[:, None] * np.cross(d, a) - 2 * RADIUS * d, d


def sphere(count, rng):
    d = rng.normal(size=(count, 3))
    return d / np.linalg.norm(d, axis=1)[:, None]


def uneven(d):
    """Environment radiance (green, blue) in direction d."""
    return 1 + 0.9 * d[..., 2], 1 + 0.6 * d[..., 0] - 0.3 * d[..., 1]


def env_map(f):
    t = (np.arange(ENV_H) / (ENV_H - 1) * np.pi)[:, None]
    p = ((np.arange(ENV_W) + 0.5) / ENV_W * 2 * np.pi)[None, :]
    d = np.stack(np.broadcast_arrays(np.sin(t) * np.sin(p), np.cos(t), -np.sin(t) * np.cos(p)), -1)
    g, b = f(d)
    return np.stack(np.broadcast_arrays(np.zeros(d.shape[:2]), g, b), -1).astype(np.float32)


def report(what, got, want, limit):
    off = got / want - 1
    print(f'{what}: {got:.5f}, expected {want:.5f} ({off * 100:+.2f} %, limit {limit * 100:.0f} %)', flush=True)
    return abs(off) <= limit


def check_length(gem, rays, rng):
    sigma, T = (0.0, 6e-4, 4e-4), mi.ScalarTransform4f
    scene = {'type': 'scene', 'gem': gem, 'sensor': {
        'type': 'orthographic', 'to_world': T().look_at(origin=[0, 0, 5], target=[0, 0, 0], up=[0, 1, 0]) @ T().scale([HALF, HALF, 1]),
        'film': {'type': 'hdrfilm', 'width': RES, 'height': RES, 'rfilter': {'type': 'box'}, 'pixel_format': 'rgba'}}}
    img = fluorescence.render(scene, sigma, FLUOR, env_map(lambda d: (1.0, 1.0)), rays // RES ** 2, 0, MAX_DEPTH)
    xy = rng.uniform(-HALF, HALF, (rays, 2))
    d = np.tile([0.0, 0, -1], (rays, 1))
    i, x, inside = enter(np.column_stack([xy, np.full(rays, 5.0)]), d, ior(fluorescence.RED), rng)
    length = np.zeros(rays)
    length[i] = follow(x, inside, ior(fluorescence.RED), 0, rng)[0]
    # the light inside the gem is n^2 times the light outside, for the n of its own colour
    n2 = [(ior(w) / ior(fluorescence.RED)) ** 2 for w in (fluorescence.GREEN, fluorescence.BLUE)]
    want = FLUOR * (sigma[1] * n2[0] + sigma[2] * n2[1]) * length * 1e4
    ok, h = report('1. path length, image (x 1e4)', img.mean() * 1e4, want.mean(), 0.02), RES // 2
    for name, part, on in (('left top', img[:h, :h], (xy[:, 0] < 0) & (xy[:, 1] > 0)), ('right top', img[:h, h:], (xy[:, 0] > 0) & (xy[:, 1] > 0)),
                           ('left bottom', img[h:, :h], (xy[:, 0] < 0) & (xy[:, 1] < 0)), ('right bottom', img[h:, h:], (xy[:, 0] > 0) & (xy[:, 1] < 0))):
        ok &= report(f'   {name}', part.mean() * 1e4, want[on].mean(), 0.02)
    return ok


def check_energy(gem, rays, rng, red, label):
    sigma = (red, 0.9, 0.5)
    integrator = fluorescence.Fluorescence(sigma, FLUOR, env_map(uneven), MAX_DEPTH)
    o, d = lines(rays, rng)
    sampler = mi.load_dict({'type': 'independent'})
    sampler.seed(1, rays)
    got = float(np.array(integrator.emitted(mi.load_dict({'type': 'scene', 'gem': gem}), sampler, mi.Ray3f(mi.Point3f(o.T), mi.Vector3f(d.T)))).mean(dtype=np.float64))
    want = 0.0
    for c, nm in ((0, fluorescence.GREEN), (1, fluorescence.BLUE)):
        o, d = lines(rays, rng)
        light = uneven(-d)[c]      # light travelling along d comes from the environment behind it
        i, x, inside = enter(o, d, ior(nm), rng)
        _, absorbed, x = follow(x, inside, ior(nm), sigma[c + 1], rng)
        x, light = x[absorbed], light[i][absorbed]
        lost = follow(x, sphere(len(x), rng), ior(fluorescence.RED), red, rng)[1] if red else np.zeros(len(x), bool)
        want += FLUOR * light[~lost].sum() / rays
    return report(label, got, want, 0.03)


def check_directions(rng, count=4096):
    grey = env_map(lambda d: [np.exp(1.5 * d @ [0.6, 0.64, 0.48])] * 2)
    grey[..., 0] = grey[..., 1]
    d = mi.Vector3f(sphere(count, rng).T)
    si = dr.zeros(mi.SurfaceInteraction3f, count)
    si.wi, si.wavelengths = -d, mi.Spectrum(fluorescence.GREEN)
    want = np.array(mi.load_dict({'type': 'envmap', 'bitmap': mi.Bitmap(grey)}).eval(si))[0]   # of a grey: a constant times it
    got = np.array(fluorescence.Fluorescence((0, 1, 1), FLUOR, grey, 1).environment(d))[1]
    # not the maximum: Mitsuba's own spectrum of a grey is up to 2 % off its neighbours in 1 of 1000 directions
    off = np.quantile(np.abs(got / got.mean() / (want / want.mean()) - 1), 0.99)
    print(f'4. environment by direction: 99 % of them at most {off * 100:.2f} % off (limit 1 %)')
    return off <= 0.01


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--rays', type=int, default=2 ** 22, help='rays per check (default 2^22)')
    a = ap.parse_args()
    rng = np.random.default_rng(0)
    with tempfile.TemporaryDirectory() as tmp:
        ply = Path(tmp) / 'gem.ply'
        prism_check.write_convex(ply, VERTS, TRIS)
        gem = {'type': 'ply', 'filename': str(ply), 'face_normals': True, 'bsdf': dispersion.dielectric(IOR, DISP)}
        ok = check_length(gem, a.rays, rng)
        ok &= check_energy(gem, a.rays, rng, 0.0, '2. red out = fluor x absorbed')
        ok &= check_energy(gem, a.rays, rng, 0.7, '3. red out, red absorbed too')
    ok &= check_directions(rng)
    print('OK' if ok else 'FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())

"""Mitsuba 3 reference image of a scene written by export-scene.mjs.

Usage: python packages/reference/render.py <scene dir> --out <png> [--size S] [--ss K] [--spp N] [--seed s]

Writes <png> and <png stem>.exr at S x S. The EXR is linear HDR RGBA (colour already weighted by coverage,
alpha = coverage). The PNG has the realtime version's tone (exp, tone, sat, sRGB, straight alpha), applied per
pixel of the S*K grid and then averaged K x K, the way the realtime version tones each supersample.

The scene is built in the core's view space (camera on +z looking down -z, +y up): the gem mesh is placed with
gemToView, and the environment is resampled into Mitsuba's own map layout with the view-to-map rotation, the
intensity and the head shadow baked in, because the head shadow depends on the view direction and Mitsuba's
envmap has no such term. Dispersion comes from dispersion.py; absorption is a homogeneous interior
medium whose extinction is -log(T(lambda)) * dens, with T Mitsuba's smooth spectrum of `color`, so a unit length of path at dens 1 transmits `color`.
`milk` makes the medium scatter as well, evenly in all directions, milk times per unit length. The surfaces of `bubbles`
are in the mesh, turned so that the air in them is outside the medium.
Fluorescence comes from fluorescence.py, as light added to the linear sRGB red.

Not modelled (a warning is printed when they are on): pleochroism (`color2`; `color` is used for every
direction), silk, uneven color (`mottle`, `patch`), play of color (`opal`), fluorescence in a stone with `milk` (its light passes as through a clear one). The realtime
version's `bounces` cut-off is not copied: paths go up to MAX_DEPTH bounces, MILK_DEPTH with `milk`.
"""
import argparse
import json
import math
import sys
import time
from pathlib import Path

import mitsuba as mi
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dispersion  # noqa: E402  (selects the variant)
import fluorescence  # noqa: E402

MAX_DEPTH = 64
MILK_DEPTH = 1000   # each scattering counts as a bounce
ENV_W, ENV_H = 2048, 1024    # twice the core's map, so Mitsuba's second bilinear lookup blurs it little
ALPHA_SPP = 64
LAMBDAS = np.linspace(360.0, 830.0, 95)    # Mitsuba's visible range, for the tabulated absorption


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def core_env_lookup(img, view_to_map, d):
    """The core's env(d) without intensity and head shadow: GL bilinear, u repeats, v clamps to the edge."""
    h, w, _ = img.shape
    e = d @ np.asarray(view_to_map).T
    u = np.arctan2(e[..., 2], e[..., 0]) / (2 * math.pi) + 0.5
    v = np.arccos(np.clip(e[..., 1], -1, 1)) / math.pi
    x = u * w - 0.5
    y = np.clip(v * h - 0.5, 0, h - 1)
    x0 = np.floor(x).astype(int); fx = (x - x0)[..., None]
    y0 = np.minimum(np.floor(y).astype(int), h - 2); fy = (y - y0)[..., None]
    xa, xb = x0 % w, (x0 + 1) % w
    top = img[y0, xa] * (1 - fx) + img[y0, xb] * fx
    bot = img[y0 + 1, xa] * (1 - fx) + img[y0 + 1, xb] * fx
    return top * (1 - fy) + bot * fy


def env_radiance(scene_dir, env):
    """The environment, linear RGB (ENV_H, ENV_W, 3), in the layout of a Mitsuba envmap with identity to_world: texel
    column i is at u = (i + 0.5) / W, row j at v = j / (H - 1), and direction (sin t sin p, cos t, -sin t cos p) for
    t = v*pi, p = 2*pi*u (measured against envmap.eval)."""
    img = np.array(mi.Bitmap(str(scene_dir / env['file'])), dtype=np.float64)[..., :3]
    th = (np.arange(ENV_H) / (ENV_H - 1) * math.pi)[:, None]
    ph = ((np.arange(ENV_W) + 0.5) / ENV_W * 2 * math.pi)[None, :]
    d = np.stack(np.broadcast_arrays(np.sin(th) * np.sin(ph), np.cos(th), -np.sin(th) * np.cos(ph)), -1)
    rad = core_env_lookup(img, env['viewToMap'], d) * env['intensity']
    rad *= (1 - env['headShadow'] * smoothstep(0.90, 0.985, d[..., 2]))[..., None]
    return rad.astype(np.float32)


def transform(m3):
    m = np.eye(4)
    m[:3, :3] = np.asarray(m3)
    return mi.ScalarTransform4f(m.tolist())


def sensor(cam, res, spp):
    T = mi.ScalarTransform4f
    look = T().look_at(origin=[0, 0, cam['camD']], target=[0, 0, 0], up=[0, 1, 0])
    if not cam['persp']:
        s = {'type': 'orthographic', 'to_world': look @ T().scale([cam['half'], cam['half'], 1])}
    else:
        s = {'type': 'thinlens' if cam['dof'] else 'perspective', 'to_world': look,
             'fov': math.degrees(2 * math.atan(cam['view'])), 'fov_axis': 'x'}
        if cam['dof']:
            s.update(aperture_radius=cam['lensRadius'], focus_distance=cam['focD'])   # thin lens, planar focus like the core
    s['film'] = {'type': 'hdrfilm', 'width': res, 'height': res, 'rfilter': {'type': 'box'}, 'pixel_format': 'rgba'}
    s['sampler'] = {'type': 'independent', 'sample_count': spp}
    return s


def transmittance(color_hex):
    """Mitsuba's smooth spectrum of the linear sRGB of `color`, at LAMBDAS."""
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    rgb = [lin(int(color_hex[i:i + 2], 16) / 255) for i in (1, 3, 5)]
    return np.array(mi.srgb_model_eval(mi.srgb_model_fetch(rgb), mi.Spectrum(mi.Float(LAMBDAS))))[0]


class Scene:
    def __init__(self, scene_dir):
        self.dir = Path(scene_dir)
        self.s = json.loads((self.dir / 'scene.json').read_text(encoding='utf-8'))
        self.env_rgb = env_radiance(self.dir, self.s['environment'])
        self.env = mi.load_dict({'type': 'envmap', 'bitmap': mi.Bitmap(self.env_rgb)})
        p = self.s['params']
        for key, what in (('color2', 'pleochroism (color2)'), ('silk', 'silk'), ('mottle', 'uneven color (mottle)'), ('patch', 'uneven color (patch)'), ('opal', 'play of color')):
            if p.get(key):
                print(f'warning: {what} is not modelled by the reference', file=sys.stderr)
        if p['fluor'] and p['milk']:
            print('warning: fluorescence with milk is not modelled by the reference', file=sys.stderr)

    def scene(self, res, spp=1):
        """Scene dict for dispersion.render."""
        mat, p = self.s['material'], self.s['params']
        gem = {'type': 'ply', 'filename': str(self.dir / self.s['mesh']), 'face_normals': not self.s['smooth'],
               'to_world': transform(self.s['gemToView']),
               'bsdf': dispersion.dielectric(mat['ior'], mat['disp'])}
        sigma = p['dens'] * -np.log(np.maximum(transmittance(p['color']), 0.002))
        def volume(values):
            return {'type': 'constvolume', 'value': {'type': 'regular', 'wavelength_min': LAMBDAS[0], 'wavelength_max': LAMBDAS[-1],
                                                     'values': ','.join(map(str, values))}}
        milk = p['milk']
        if milk or sigma.any():    # Mitsuba rejects a spectrum that is 0 everywhere (dens 0, or white)
            gem['interior'] = {'type': 'homogeneous', 'sigma_t': volume(sigma + milk), 'albedo': volume(milk / (sigma + milk)) if milk else 0.0}
        return {'type': 'scene', 'integrator': {'type': 'volpath', 'max_depth': MILK_DEPTH if milk else MAX_DEPTH, 'hide_emitters': True},
                'sensor': sensor(self.s['camera'], res, spp), 'gem': gem, 'env': self.env}

    def coverage(self, res, seed=0):
        """Share of each pixel that the gem covers (the film's alpha of the first hit)."""
        d = self.scene(res, ALPHA_SPP)
        d['integrator'] = {'type': 'path', 'max_depth': 2, 'hide_emitters': True}   # at max_depth 1 the alpha is all 0
        return np.array(mi.render(mi.load_dict(d), seed=seed))[..., 3]

    def radiance(self, res, spp, seed=0):
        scene, mat = self.scene(res), self.s['material']
        rad = dispersion.render(scene, spp, seed)
        if mat['fluor'] > 0 and mat['along'][1] + mat['along'][2] > 0:
            rad[..., 0] += fluorescence.render(scene, mat['along'], mat['fluor'], self.env_rgb, spp, seed, MAX_DEPTH)
        return rad


BLEED = 0.05   # share of the other channels each one takes before the tone curve (the core's comp shader)


def tone(x, t, sat):
    x = x + (x.mean(-1, keepdims=True) - x) * BLEED
    if t == 'reinhard':
        f = x / (1 + x.max(-1, keepdims=True))
    elif t == 'clamp':
        f = np.clip(x, 0, 1)
    else:
        f = np.clip(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)
    lum = (f @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    return np.clip(lum + (f - lum) * sat, 0, 1)


def blocks(a, k):
    h, w = a.shape[:2]
    return a.reshape(h // k, k, w // k, k, *a.shape[2:]).mean((1, 3))


def to_png(rad, cov, tone_p, ss):
    """8-bit straight-alpha sRGB, the realtime version's comp and fin passes. The realtime version tones the gem's
    own radiance at each covered sample; here a grid pixel can be partly covered, so its radiance is divided by
    the coverage before the tone and the toned colour is weighted by it again."""
    gem = rad / np.maximum(cov, 1 / ALPHA_SPP)[..., None]
    f = tone(gem * tone_p['exp'], tone_p['tone'], tone_p['sat']) * cov[..., None]
    c, a = blocks(f, ss), blocks(cov, ss)
    s = np.clip(c / np.maximum(a, 1e-5)[..., None], 0, 1)
    s = np.where(s <= 0.0031308, s * 12.92, 1.055 * s ** (1 / 2.4) - 0.055) * (a > 1e-5)[..., None]
    return np.round(np.dstack([s, a]) * 255).astype(np.uint8)


SPP = 4096   # two seeds differ by FLIP <= 0.020 on the examples at 256 px


def render(scene_dir, out, size=256, ss=2, spp=SPP, seed=0):
    """Writes out (PNG) and out.with_suffix('.exr'); returns seconds taken."""
    t0 = time.time()
    sc, res = Scene(scene_dir), size * ss
    cov = sc.coverage(res, seed)
    rad = sc.radiance(res, max(1, spp // (ss * ss)), seed)
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    mi.Bitmap(np.ascontiguousarray(to_png(rad, cov, sc.s['tone'], ss)), mi.Bitmap.PixelFormat.RGBA).write(str(out))
    hdr = np.dstack([blocks(rad, ss), blocks(cov, ss)]).astype(np.float32)
    mi.Bitmap(hdr, mi.Bitmap.PixelFormat.RGBA).write(str(out.with_suffix('.exr')))
    return time.time() - t0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('scene', help='folder written by export-scene.mjs')
    ap.add_argument('--out', required=True, help='PNG to write (the EXR goes next to it)')
    ap.add_argument('--size', type=int, default=256, help='output size in pixels (default 256, as the CLI)')
    ap.add_argument('--ss', type=int, default=2, help='supersampling for the tone, as the CLI --ss (default 2)')
    ap.add_argument('--spp', type=int, default=SPP, help=f'samples per output pixel (default {SPP})')
    ap.add_argument('--seed', type=int, default=0, help='sampler seed (default 0)')
    a = ap.parse_args()
    secs = render(a.scene, a.out, a.size, a.ss, a.spp, a.seed)
    print(f'{a.out}: {a.size}px, {a.spp} spp, {secs:.1f} s')


if __name__ == '__main__':
    main()

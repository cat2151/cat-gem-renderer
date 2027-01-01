"""Check that dispersion.py splits colours: a right-angle prism in front of a thin white stripe.

Usage: python packages/reference/prism_check.py [--spp N]

Renders the prism twice (disp 0.08 and disp 0) and prints the x centroid of the red and of the blue
channel. Exits 1 unless red and blue are at least 2 px apart with dispersion and within 0.5 px without.
"""
import argparse
import sys
import tempfile
from pathlib import Path

import mitsuba as mi
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dispersion  # noqa: E402  (selects the variant)

IOR, DISP = 1.5, 0.08
RES = 128
STRIPE_Z = -3.0
STRIPE_X = -0.7    # where the n=1.5 image of the stripe lands at the image centre for this prism


def write_prism(path):
    """Prism along y; cross-section in (x, z): flat bottom at z=-0.5, slanted top, vertical left side."""
    xz = [(-1.0, -0.5), (1.0, -0.5), (-1.0, 0.5)]
    v = np.array([(x, y, z) for y in (-1.5, 1.5) for x, z in xz])
    write_convex(path, v, [(0, 2, 1), (3, 4, 5), (0, 1, 4), (0, 4, 3), (1, 2, 5), (1, 5, 4), (2, 0, 3), (2, 3, 5)])


def write_convex(path, v, tris):
    """ASCII PLY of a convex solid: vertices `v` (n, 3) and triangles in any winding."""
    c = v.mean(0)
    out = [t if np.cross(v[t[1]] - v[t[0]], v[t[2]] - v[t[0]]).dot(v[t[0]] - c) > 0 else (t[0], t[2], t[1])
           for t in tris]   # outward winding: the dielectric tells inside from outside by the normal
    lines = ['ply', 'format ascii 1.0', f'element vertex {len(v)}', 'property float x', 'property float y',
             'property float z', f'element face {len(out)}', 'property list uchar int vertex_indices', 'end_header']
    lines += [f'{x} {y} {z}' for x, y, z in v] + [f'3 {a} {b} {d}' for a, b, d in out]
    path.write_text('\n'.join(lines) + '\n')


def scene(ply, disp):
    T = mi.ScalarTransform4f
    return {
        'type': 'scene',
        'integrator': {'type': 'path', 'max_depth': 12},
        'sensor': {'type': 'orthographic',
                   'to_world': T().look_at(origin=[0, 0, 5], target=[0, 0, 0], up=[0, 1, 0]) @ T().scale([0.95, 0.95, 1]),
                   'film': {'type': 'hdrfilm', 'width': RES, 'height': RES, 'rfilter': {'type': 'box'}}},
        # face_normals: without it Mitsuba smooths the normals of a PLY that has none, and flat faces bend light
        'prism': {'type': 'ply', 'filename': str(ply), 'face_normals': True,
                  'bsdf': dispersion.dielectric(IOR, disp)},
        'stripe': {'type': 'rectangle',
                   'to_world': T().translate([STRIPE_X, 0, STRIPE_Z]) @ T().scale([0.03, 4, 1]),
                   'emitter': {'type': 'area', 'radiance': {'type': 'uniform', 'value': 1.0}}},
    }


def centroid_x(img, ch):
    w = np.clip(img[..., ch], 0, None)
    return float((w * np.arange(img.shape[1])[None, :]).sum() / max(w.sum(), 1e-12))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--spp', type=int, default=128, help='samples per pixel (default 128)')
    a = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        ply = Path(tmp) / 'prism.ply'
        write_prism(ply)
        shifts = {}
        for disp in (DISP, 0.0):
            img = dispersion.render(scene(ply, disp), a.spp)
            r, b = centroid_x(img, 0), centroid_x(img, 2)
            shifts[disp] = r - b
            print(f'disp={disp}: red x={r:.2f} blue x={b:.2f} red-blue={r - b:.2f} px')
    ok = abs(shifts[DISP]) >= 2.0 and abs(shifts[0.0]) <= 0.5
    print('OK' if ok else 'FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())

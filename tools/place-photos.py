#!/usr/bin/env python
"""Makes packages/gem/places/ from the original files of Poly Haven (CC0): the rooms around a gem and the tables under it.
Usage: python tools/place-photos.py <folder with the originals>
Originals: ballroom.hdr, museum_of_ethnography.hdr, garden_nook.hdr (2k), dark_wood.jpg, white_plaster_02.jpg (diffuse, 2k).
Needs numpy and opencv-python.
"""
import sys
from pathlib import Path
import cv2
import numpy as np

OUT = Path(__file__).resolve().parent.parent / 'packages' / 'gem' / 'places'
# side: how far to the right of the camera's back the brightest side stands, in degrees; key: how bright a white table is;
# wb: how much of the photograph's tint is taken away
ROOMS = {'salon': dict(hdr='ballroom', side=-40, key=.5, wb=.75, dim=True), 'cabinet': dict(hdr='museum_of_ethnography', side=-40, key=.42, wb=.8, dim=True, spots=True),
         'garden': dict(hdr='garden_nook', side=-55, key=.55, wb=0, dim=False)}
LUMA = np.array([.2, .7, .1], np.float32)


def directions(w):
    h = w // 2
    v, f = (np.arange(h) + .5) / h * np.pi, ((np.arange(w) + .5) / w - .5) * 2 * np.pi
    d = np.stack([np.sin(v)[:, None] * np.cos(f), np.repeat(np.cos(v)[:, None], w, 1), np.sin(v)[:, None] * np.sin(f)], -1)
    return d.astype(np.float32), (np.sin(v)[:, None] * 2 * np.pi ** 2 / w / h).astype(np.float32)


def room(src, hdr, side, key, wb, dim, spots=False):
    im = cv2.cvtColor(cv2.imread(str(src / f'{hdr}.hdr'), cv2.IMREAD_UNCHANGED), cv2.COLOR_BGR2RGB)
    w = im.shape[1]
    d, solid = directions(w)
    im = (im / (im.mean((0, 1)) / im.mean()) ** wb).astype(np.float32)
    lum = im @ LUMA
    mid = np.median(lum)
    if spots:      # small round spotlights in place of the tubes on the ceiling, which a smooth stone shows as long stripes
        high = d[..., 1] > .35
        cap = 1.6 * np.median(lum[high])
        im = np.where(high[..., None], im * np.minimum(1, cap / np.maximum(lum, 1e-6))[..., None] * .5, im)
        for x, z, size, power in ((-1.9, 1.5, 6.5, 150), (1.6, .2, 3.2, 230), (.2, -2.3, 2.6, 230)):
            c = np.array([x, 3, z]) / np.linalg.norm([x, 3, z])
            off = np.degrees(np.arccos(np.clip(d @ c, -1, 1)))
            im = im + ((1 - np.clip((off - size * .8) / (size * .4), 0, 1)) + .05 * np.exp(-(off / (size * 2.2)) ** 2))[..., None] * mid * power * np.array([1.08, 1, .86])
        lum = im @ LUMA
    if dim:        # the walls go dim, the lamps and windows stay
        im = im * (.38 + .62 * np.clip((np.log(np.maximum(lum, 1e-6) / mid) - np.log(3)) / np.log(4), 0, 1))[..., None]
    weight = np.minimum(im @ LUMA, 60) * solid * (d[..., 1] > 0)
    now = np.degrees(np.arctan2((weight * d[..., 2]).sum(), (weight * d[..., 0]).sum()))
    im = np.minimum(np.roll(im, round((90 - side - now) / 360 * w), 1), 400)
    table = (im * np.maximum(d[..., 1:2], 0) * solid[..., None]).sum((0, 1)) / np.pi
    im = cv2.resize((im * key / table.mean()).astype(np.float32), (1024, 512), interpolation=cv2.INTER_AREA)
    return cv2.cvtColor(im, cv2.COLOR_RGB2BGR)


def linear(path):
    t = cv2.cvtColor(cv2.imread(str(path)), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
    return cv2.resize(np.where(t <= .04045, t / 12.92, ((t + .055) / 1.055) ** 2.4).astype(np.float32), (1024, 1024), interpolation=cv2.INTER_AREA)


def velvet():
    n = np.random.default_rng(1).random((1024, 1024)).astype(np.float32)
    def blur(sigma): return cv2.GaussianBlur(np.tile(n, (3, 3)), (0, 0), sigma)[1024:2048, 1024:2048]
    fine, wide = blur(1.2), blur(40)
    return (1 + 1.6 * (fine - fine.mean()) + 9 * (wide - wide.mean()))[..., None] * np.array([.05, .06, .15])


def save_table(name, t):
    t = np.clip(t, 0, 1)
    s = np.where(t <= .0031308, t * 12.92, 1.055 * np.maximum(t, 1e-9) ** (1 / 2.4) - .055)
    cv2.imwrite(str(OUT / f'{name}.jpg'), cv2.cvtColor((s * 255 + .5).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    OUT.mkdir(exist_ok=True)
    for name, how in ROOMS.items():
        cv2.imwrite(str(OUT / f'{name}.hdr'), room(src, **how))
    wood = linear(src / 'dark_wood.jpg')
    save_table('wood', wood * .4 + wood.mean(-1, keepdims=True) * np.array([1.25, .95, .75]) * .6)
    save_table('plaster', linear(src / 'white_plaster_02.jpg'))
    save_table('velvet', velvet())

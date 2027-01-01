"""Calibration: scores the realtime version against the Mitsuba 3 reference with NVIDIA FLIP.

Usage: python packages/eval/calibrate.py [--only NAME] [--spp N] [--size S]
       python packages/eval/calibrate.py --gems

For each example of packages/gem/examples (frame 0): exports the scene (packages/reference/export-scene.mjs),
renders the reference (packages/reference/render.py), renders the realtime version with the CLI with only the
physical part (bloom and star off, transparent background), and computes the LDR FLIP of the two composited over
black. Replaces latest-calibration/ with <name>-reference.png, <name>-realtime.png, <name>-flip.png (error map,
magma) per example and index.html showing them side by side, and appends one line per example (date, name, FLIP
mean, spp) to docs/calibration-scores.md. latest-render-preview/ is put back as it was.

With --gems it compares every gem of MATERIALS at its default settings the same way, but writes
packages/gem/accuracy.js (color difference, FLIP mean and params per gem) and docs/realism/accuracy.png (the images side by side)
instead of latest-calibration/ and docs/calibration-scores.md.

Runs itself with packages/reference/.venv when the current Python has no Mitsuba. Setting up that venv once:
  python -m venv packages/reference/.venv
  <venv python> -m pip install -r packages/reference/requirements.txt
(<venv python> is packages/reference/.venv/Scripts/python.exe.) Needs an NVIDIA GPU. An example takes
seconds at the default spp.
"""
import argparse
import datetime
import html
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VENV = ROOT / 'packages' / 'reference' / '.venv'
OUT = ROOT / 'latest-calibration'
SCORES = ROOT / 'docs' / 'calibration-scores.md'
ACCURACY = ROOT / 'packages' / 'gem' / 'accuracy.js'
SHEET = ROOT / 'docs' / 'realism' / 'accuracy.png'
SIZE = 256
SCORES_HEAD = '# 較正のスコアの記録\n\n`packages/eval/calibrate.py` が、走らせるたびに書き足す。FLIP は正解の画とのずれで、小さいほど近い。\n\n'


def over_black(png):
    import mitsuba as mi
    import numpy as np
    a = np.array(mi.Bitmap(str(png)), dtype=np.float32) / 255
    return np.ascontiguousarray(a[..., :3] * a[..., 3:4])


def flip(ref_png, test_png, out_png):
    """LDR FLIP of the two straight-alpha PNGs composited over black; writes the error map, returns the mean."""
    import flip_evaluator
    import mitsuba as mi
    import numpy as np
    err, mean, _ = flip_evaluator.evaluate(over_black(ref_png), over_black(test_png), 'LDR')
    mi.Bitmap(np.ascontiguousarray(np.round(np.clip(err, 0, 1) * 255).astype(np.uint8)), mi.Bitmap.PixelFormat.RGB).write(str(out_png))
    return float(mean)


def average_lab(png):
    """CIELAB (D65) of the average light of the stone in a straight-alpha sRGB PNG; the background does not count."""
    import mitsuba as mi
    import numpy as np
    a = np.array(mi.Bitmap(str(png)), dtype=np.float64) / 255
    c, alpha = a[..., :3], a[..., 3:4]
    linear = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    rgb = (linear * alpha).sum((0, 1)) / alpha.sum()
    xyz = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]]) @ rgb
    t = xyz / (0.95047, 1, 1.08883)
    f = np.where(t > 216 / 24389, np.cbrt(t), (24389 / 27 * t + 16) / 116)
    return 116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])


def delta_e(lab1, lab2):
    """CIEDE2000 color difference."""
    from math import atan2, cos, degrees, exp, hypot, radians, sin, sqrt
    (l1, a1, b1), (l2, a2, b2) = lab1, lab2
    c7 = ((hypot(a1, b1) + hypot(a2, b2)) / 2) ** 7
    g = 1.5 - 0.5 * sqrt(c7 / (c7 + 25 ** 7))
    c1, c2 = hypot(a1 * g, b1), hypot(a2 * g, b2)
    h1, h2 = degrees(atan2(b1, a1 * g)) % 360, degrees(atan2(b2, a2 * g)) % 360
    grey = c1 * c2 == 0
    dh = 0 if grey else (h2 - h1 + 180) % 360 - 180
    light, c = (l1 + l2) / 2, (c1 + c2) / 2
    h = h1 + h2 if grey else (h1 + dh / 2) % 360
    t = (1 - 0.17 * cos(radians(h - 30)) + 0.24 * cos(radians(2 * h)) + 0.32 * cos(radians(3 * h + 6)) - 0.20 * cos(radians(4 * h - 63)))
    dl = (l2 - l1) / (1 + 0.015 * (light - 50) ** 2 / sqrt(20 + (light - 50) ** 2))
    dc = (c2 - c1) / (1 + 0.045 * c)
    dh = 2 * sqrt(c1 * c2) * sin(radians(dh / 2)) / (1 + 0.015 * c * t)
    turn = -2 * sqrt(c ** 7 / (c ** 7 + 25 ** 7)) * sin(radians(60 * exp(-((h - 275) / 25) ** 2)))
    return sqrt(dl * dl + dc * dc + dh * dh + turn * dc * dh)


def page(rows, spp, size):
    cells = []
    for r in rows:
        n = html.escape(r['name'])
        imgs = ''.join(f'<figure><img src="{n}-{k}.png" width="{size}" height="{size}" alt="{n} {k}"><figcaption>{c}</figcaption></figure>'
                       for k, c in (('reference', 'Mitsuba 3（正解）'), ('realtime', 'リアルタイム版'), ('flip', 'FLIP 誤差')))
        cells.append(f'<section><h2>{n}</h2><p>FLIP 平均 <b class="flip">{r["flip"]:.4f}</b> ・ spp {spp} ・ '
                     f'正解 {r["ref_s"]:.0f} 秒 ・ リアルタイム {r["rt_s"]:.1f} 秒</p><div class="row">{imgs}</div></section>')
    return f'''<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><title>較正</title>
<style>body{{background:#222;color:#ddd;font-family:sans-serif;margin:1em}} .row{{display:flex;gap:8px}}
figure{{margin:0}} img{{background:#000;display:block}} figcaption{{font-size:13px;margin-top:4px}}</style></head>
<body><h1>較正: 正解とリアルタイム版（frame 0、bloom・star なし、黒の上に合成して FLIP）</h1>
{''.join(cells)}
</body></html>
'''


def compare(names, out, tmp, size, spp):
    """Writes <name>-reference.png, -realtime.png and -flip.png of each params file of align_check.EXAMPLES to out."""
    import align_check
    import render
    rows = []
    for n in names:
        align_check.export(n, tmp / n)
        ref_s = render.render(tmp / n, out / f'{n}-reference.png', size, align_check.SS, spp, 0)
        t0 = time.time()
        shutil.move(str(align_check.realtime(n, size, tmp)), str(out / f'{n}-realtime.png'))
        rt_s = time.time() - t0
        mean = flip(out / f'{n}-reference.png', out / f'{n}-realtime.png', out / f'{n}-flip.png')
        de = delta_e(average_lab(out / f'{n}-reference.png'), average_lab(out / f'{n}-realtime.png'))
        rows.append({'name': n, 'flip': mean, 'de': de, 'ref_s': ref_s, 'rt_s': rt_s})
        print(f'{n}: FLIP {mean:.4f}, delta E {de:.2f} (reference {ref_s:.0f} s, realtime {rt_s:.1f} s)', flush=True)
    return rows


def node(script, *args):
    return subprocess.run([shutil.which('node'), str(ROOT / 'packages' / 'eval' / script), *map(str, args)],
                          check=True, stdout=subprocess.PIPE, encoding='utf-8').stdout


def sheet(rows):
    cells = ''.join(f'<section><h2>{r["name"]} <small>ΔE {r["de"]:.2f}, FLIP {r["flip"]:.4f}</small></h2>'
                    + ''.join(f'<img src="{r["name"]}-{k}.png">' for k in ('reference', 'realtime', 'flip')) + '</section>' for r in rows)
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<style>body{{background:#222;color:#ddd;font-family:sans-serif;margin:16px;display:grid;grid-template-columns:1fr 1fr;gap:12px 24px}}
header{{grid-column:1/-1}} h2{{font-size:20px;margin:0 0 4px}} section{{white-space:nowrap}} img{{background:#000;margin-right:4px}}</style></head>
<body><header>Each gem, left to right: reference (Mitsuba 3), realtime version, FLIP error (brighter = larger). No bloom, no star.</header>{cells}</body></html>
'''


def compare_gems(spp):
    import align_check
    gems = json.loads(node('gem-defaults.mjs'))
    with tempfile.TemporaryDirectory() as t, align_check.kept_preview():
        tmp = Path(t)
        params, out = tmp / 'params', tmp / 'out'
        params.mkdir()
        out.mkdir()
        for n, p in gems.items():
            (params / f'{n}.json').write_text(json.dumps(p), encoding='utf-8')
        align_check.EXAMPLES = params
        rows = compare(gems, out, tmp, SIZE, spp)
        (out / 'sheet.html').write_text(sheet(rows), encoding='utf-8')
        SHEET.parent.mkdir(parents=True, exist_ok=True)
        node('page-shot.mjs', out / 'sheet.html', SHEET, 1640)
    lines = ''.join(f"  {r['name']}: {{ deltaE: {r['de']:.2f}, flip: {r['flip']:.4f}, params: {json.dumps(gems[r['name']])} }},\n" for r in rows)
    ACCURACY.write_text(
        '// Written by `python packages/eval/calibrate.py --gems`; do not edit.\n'
        '// Each gem against the path-traced reference, for one view and one lighting (frame 0), with bloom and star off.\n'
        '// deltaE: CIEDE2000 between the average colors of the stone. flip: mean NVIDIA FLIP error of the whole image, which\n'
        '// also counts facets out of place. params: the settings it was measured at, so a later change of the defaults shows.\n'
        f'export const ACCURACY = Object.freeze({{\n{lines}}});\n', encoding='utf-8', newline='\n')
    print(ACCURACY, SHEET, sep='\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--only', metavar='NAME', help='only this example (file name without .json)')
    ap.add_argument('--gems', action='store_true', help='compare every gem at its default settings; takes no other option')
    ap.add_argument('--spp', type=int, help='reference samples per pixel (default: render.py default)')
    ap.add_argument('--size', type=int, default=SIZE, help='image size in pixels (default 256)')
    a = ap.parse_args()
    if a.gems and (a.only or a.spp or a.size != SIZE):
        ap.error('--gems takes no other option')   # accuracy.js does not say at which quality it was measured
    try:
        import mitsuba  # noqa: F401
    except ImportError:
        py = VENV / 'Scripts' / 'python.exe'
        if not py.exists() or Path(sys.prefix).resolve() == VENV.resolve():
            sys.exit(f'Mitsuba is missing: set up {VENV} (see --help)')
        sys.exit(subprocess.run([str(py), str(Path(__file__).resolve()), *sys.argv[1:]]).returncode)

    sys.path.insert(0, str(ROOT / 'packages' / 'reference'))
    import align_check
    import render
    spp = a.spp or render.SPP
    if a.gems:
        compare_gems(spp)
        return
    names = [a.only] if a.only else sorted(f.stem for f in align_check.EXAMPLES.glob('*.json'))
    for n in names:
        if not (align_check.EXAMPLES / f'{n}.json').exists():
            sys.exit(f'no example {n}')
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    with tempfile.TemporaryDirectory() as t, align_check.kept_preview():
        rows = compare(names, OUT, Path(t), a.size, spp)
    (OUT / 'index.html').write_text(page(rows, spp, a.size), encoding='utf-8')
    stamp = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    if not SCORES.exists():
        SCORES.write_text(SCORES_HEAD, encoding='utf-8', newline='\n')
    with SCORES.open('a', encoding='utf-8', newline='\n') as f:
        for r in rows:
            f.write(f'- {stamp} 較正 {r["name"]}: FLIP {r["flip"]:.4f}（spp {spp}）\n')
    print(OUT / 'index.html')


if __name__ == '__main__':
    main()

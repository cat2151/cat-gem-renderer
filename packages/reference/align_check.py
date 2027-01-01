"""Check that the reference and the realtime version put the gem on the same pixels.

Usage: python packages/reference/align_check.py [example ...] [--size S]

For each example of packages/gem/examples (default: all), exports the scene, renders frame 0 with the realtime
CLI (bloom and star off, transparent background) and compares the alpha (> 0.5) with the coverage of render.py's scene: prints the IoU and exits 1 unless
every IoU is at least 0.98. The CLI replaces latest-render-preview/; its previous contents are put back.
"""
import argparse
import contextlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import mitsuba as mi
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
EXAMPLES = ROOT / 'packages' / 'gem' / 'examples'
PREVIEW = ROOT / 'latest-render-preview'
MIN_IOU = 0.98
SS = 2


def export(example, scene_dir):
    subprocess.run([shutil.which('node'), str(ROOT / 'packages/reference/export-scene.mjs'), str(EXAMPLES / f'{example}.json'),
                    '--out', str(scene_dir)], check=True, stdout=subprocess.DEVNULL)


def realtime(example, size, out_dir):
    """Frame 0 of the example by the realtime CLI with only the physical part (bloom and star off, transparent
    background, CLI --ss SS); returns the PNG path. Replaces latest-render-preview/, see kept_preview."""
    subprocess.run([shutil.which('node'), str(ROOT / 'packages/gem-cli/gem-render.mjs'), str(EXAMPLES / f'{example}.json'),
                    '--frame', '0', '--size', str(size), '--ss', str(SS), '--out', str(out_dir), '--name', example,
                    '--set', 'bloomI=0', '--set', 'starI=0', '--set', 'bg=transparent'],   # glow outside the gem has alpha too
                   check=True, stdout=subprocess.DEVNULL)
    return Path(out_dir) / f'{example}_000.png'


@contextlib.contextmanager
def kept_preview():
    """Puts the files of latest-render-preview/ back after the block."""
    with tempfile.TemporaryDirectory() as t:
        saved = Path(t) / 'preview'
        if PREVIEW.exists():
            shutil.copytree(PREVIEW, saved)
        try:
            yield
        finally:
            if saved.exists():
                for f in PREVIEW.iterdir():
                    if f.is_file():
                        f.unlink()
                for f in saved.iterdir():
                    shutil.copy2(f, PREVIEW / f.name)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('examples', nargs='*', help='example names without .json (default: all)')
    ap.add_argument('--size', type=int, default=256, help='image size in pixels (default 256)')
    a = ap.parse_args()
    names = a.examples or sorted(f.stem for f in EXAMPLES.glob('*.json'))
    ok = True
    with tempfile.TemporaryDirectory() as t, kept_preview():
        tmp = Path(t)
        for n in names:
            scene = tmp / n
            export(n, scene)
            ref = render.blocks(render.Scene(scene).coverage(a.size * SS), SS) > 0.5
            rt = np.array(mi.Bitmap(str(realtime(n, a.size, tmp))))[..., 3] / 255 > 0.5
            iou = (ref & rt).sum() / max((ref | rt).sum(), 1)
            ok &= iou >= MIN_IOU
            print(f'{n}: IoU {iou:.4f} (reference {ref.sum()} px, realtime {rt.sum()} px)')
    print('OK' if ok else 'FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())

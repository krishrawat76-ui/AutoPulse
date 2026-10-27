"""Spec 5D add-on 4 section 2 route A, step 1: the lamp outlines from lamp kit v2's masks.

Each mask (public/intro/lamp/lamp-{left,right}-mask.png, 665 x 420) also covers the lamp's mounting tabs (a bracket at
the inner end, a stub on top). The outline is the housing alone: the mask thresholded, opened with a disk (the tabs
go), the largest piece kept, holes filled, smoothed, then traced from its centroid at N angles (the housing is
star-shaped from there) into a closed curve of N points.

Writes public/intro/lamp/lamp-outline.json:
  { "<side>": { "image": [w, h], "box": [x0, y0, x1, y1] (image px, the outline's box),
                "points": [[u, v], ...] (0..1 across the box, v down, clockwise on screen) }, ... }
and, with --preview <png>, the raw mask, the cleaned mask and the traced outline side by side.

Run with the repo's venv (numpy, scipy, Pillow): .venv/Scripts/python.exe -I frontend/scripts/model/lamp_outline.py
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

LAMP = Path(__file__).resolve().parents[2] / 'public' / 'intro' / 'lamp'
N = 100          # points on each outline (the spec: 80-120)
OPEN_R = 26      # the opening's disk radius (px): wider than the tabs, narrower than the housing's corners
SMOOTH = 3.0     # the smoothing blur (px)


def disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def clean(mask):
    m = mask > 127
    m = ndimage.binary_opening(m, structure=disk(OPEN_R))
    lab, n = ndimage.label(m)
    if n > 1:
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        m = lab == (1 + int(np.argmax(sizes)))
    m = ndimage.binary_fill_holes(m)
    return ndimage.gaussian_filter(m.astype(float), SMOOTH) > 0.5


def trace(m, n=N):
    ys, xs = np.nonzero(m)
    cy, cx = ys.mean(), xs.mean()
    H, W = m.shape
    pts = []
    for k in range(n):
        a = 2 * math.pi * k / n                      # clockwise on screen (y down), from the right
        dx, dy = math.cos(a), math.sin(a)
        r, last = 0.0, 0.0
        while True:
            x, y = cx + dx * r, cy + dy * r
            if x < 0 or y < 0 or x >= W or y >= H: break
            if m[int(y), int(x)]: last = r
            r += 0.5
        pts.append((cx + dx * last, cy + dy * last))
    return pts


def main():
    out, previews = {}, []
    for side in ('left', 'right'):
        raw = np.array(Image.open(LAMP / f'lamp-{side}-mask.png').convert('L'))
        m = clean(raw)
        pts = trace(m)
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
        out[side] = {
            'image': [raw.shape[1], raw.shape[0]],
            'box': [round(x0, 2), round(y0, 2), round(x1, 2), round(y1, 2)],
            'points': [[round((x - x0) / (x1 - x0), 4), round((y - y0) / (y1 - y0), 4)] for x, y in pts],
        }
        print(f'{side}: box {x1 - x0:.0f} x {y1 - y0:.0f} px, aspect {(x1 - x0) / (y1 - y0):.2f} : 1, {len(pts)} points')
        p = Image.new('RGB', (raw.shape[1] * 3, raw.shape[0]))
        p.paste(Image.fromarray(raw).convert('RGB'), (0, 0))
        p.paste(Image.fromarray((m * 255).astype(np.uint8)).convert('RGB'), (raw.shape[1], 0))
        on = Image.open(LAMP / f'lamp-{side}-on.png').convert('RGB')
        d = ImageDraw.Draw(on)
        d.line(pts + [pts[0]], fill=(0, 255, 0), width=2)
        p.paste(on, (raw.shape[1] * 2, 0))
        previews.append(p)
    (LAMP / 'lamp-outline.json').write_text(json.dumps(out, indent=1))
    if '--preview' in sys.argv:
        f = sys.argv[sys.argv.index('--preview') + 1]
        W = previews[0].width
        sheet = Image.new('RGB', (W, sum(p.height for p in previews)))
        y = 0
        for p in previews: sheet.paste(p, (0, y)); y += p.height
        sheet.save(f)


if __name__ == '__main__':
    main()

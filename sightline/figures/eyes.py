"""Sightline figures: each giant's eye, lifted from the Hall's own paint.

    python3 sightline/figures/eyes.py

Reads hall-<name>.webp (the Hall front's paint) and hall-<name>-blink.webp (its shut eye patch),
copied from cast-build/hall-3d art/textures.js. Writes, beside this file:
  eye-<name>.png, eye-<name>-shut.png  the eye's light paint (and what it encloses, the pupil),
                                       everything else clear, toned to Lilo off white and black
  eyes.js                              where each sits, in Hall pixels from the top: x, y, w, h
The paint is taken over the Hall's blink patch and any light shape that touches it (Ply's pale
face). Run it before bake.cjs.
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import ConvexHull

HERE = os.path.dirname(os.path.abspath(__file__))

# HALL_ART.giants[name].blink.box: the shut eye patch, as fractions of the paint (x, y from top, w, h)
BLINK = {
    'kern': [0.39820359281437123, 0.00382262996941896, 0.20958083832335328, 0.07110091743119266],
    'quoin': [0.36934950385887544, 0.03919597989949749, 0.1609702315325248, 0.10954773869346733],
    'heft': [0.5534246575342465, 0.016538037486218304, 0.13881278538812786, 0.10253583241455347],
    'ply': [0.5700325732899023, 0.06621004566210045, 0.23941368078175895, 0.08904109589041095],
}
LIGHT = 145            # a pixel is light paint when its darkest channel is above this
PAD = 4                # pixels round the eye
OFF_WHITE = np.array([241, 241, 238]) / 255.0      # Lilo off white
BLACK = np.array([22, 20, 15]) / 255.0             # Lilo black


# the pupil: the dark inside the outline round the eye's white (it often meets the lid line, so
# the white alone does not close round it). Ply's eye is a slit in his pale face, closed already.
HULL = {'kern': True, 'quoin': True, 'heft': True, 'ply': False}


def hull(mask):
    """The convex outline round the largest shape in the mask, filled."""
    labels, count = ndimage.label(mask)
    if not count:
        return mask
    biggest = 1 + np.argmax(ndimage.sum(mask, labels, range(1, count + 1)))
    ys, xs = np.nonzero(labels == biggest)
    points = np.stack([xs, ys], 1)
    corners = points[ConvexHull(points).vertices]
    canvas = Image.new('L', (mask.shape[1], mask.shape[0]), 0)
    ImageDraw.Draw(canvas).polygon([tuple(map(float, q)) for q in corners], fill=1)
    return np.array(canvas).astype(bool)


def lift(rgba, pupil):
    """The light paint, and the dark it encloses, toned; the rest clear."""
    rgb = rgba[..., :3].astype(float) / 255.0
    low = rgba[..., :3].min(axis=2).astype(int)
    light = (low > LIGHT) & (rgba[..., 3] > 128)
    enclosed = (hull(light) if pupil else ndimage.binary_fill_holes(light)) & ~light
    shade = rgb @ np.array([0.3, 0.59, 0.11])
    soft = np.clip((low - (LIGHT - 30)) / 50.0, 0, 1)
    out = np.zeros(rgba.shape, dtype=float)
    tone = np.clip(shade / max(shade[light].max() if light.any() else 1, 1e-3), 0, 1)[..., None]
    out[..., :3] = np.where(enclosed[..., None], BLACK + tone * 0.15, OFF_WHITE * (0.82 + 0.18 * tone))
    alpha = np.where(enclosed, 1.0, soft * (rgba[..., 3] > 128))
    out[..., 3] = alpha
    return Image.fromarray((out * 255).round().astype(np.uint8), 'RGBA')


def main():
    boxes = {}
    for name, frac in BLINK.items():
        paint = Image.open(os.path.join(HERE, 'hall-%s.webp' % name)).convert('RGBA')
        W, H = paint.size
        bx, by, bw, bh = round(frac[0] * W), round(frac[1] * H), round(frac[2] * W), round(frac[3] * H)
        arr = np.array(paint)
        light = (arr[..., :3].min(axis=2) > LIGHT) & (arr[..., 3] > 128)
        labels, _ = ndimage.label(light)
        touching = set(np.unique(labels[by:by + bh, bx:bx + bw])) - {0}
        ys, xs = np.nonzero(np.isin(labels, list(touching)))
        x0, y0 = min(bx, xs.min()) - PAD, min(by, ys.min()) - PAD
        x1, y1 = max(bx + bw, xs.max() + 1) + PAD, max(by + bh, ys.max() + 1) + PAD
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
        shut = paint.copy()
        patch = Image.open(os.path.join(HERE, 'hall-%s-blink.webp' % name)).convert('RGBA')
        shut.paste(patch, (bx, by), patch)
        lift(np.array(paint.crop((x0, y0, x1, y1))), HULL[name]).save(os.path.join(HERE, 'eye-%s.png' % name), optimize=True)
        lift(np.array(shut.crop((x0, y0, x1, y1))), HULL[name]).save(os.path.join(HERE, 'eye-%s-shut.png' % name), optimize=True)
        boxes[name] = {'box': [int(x0), int(y0), int(x1 - x0), int(y1 - y0)]}
    with open(os.path.join(HERE, 'eyes.js'), 'w') as f:
        f.write('// Written by eyes.py: where each giant\'s eye paint sits, Hall pixels from the top (x, y, w, h).\n')
        f.write('window.SightlineEyes = %s;\n' % json.dumps(boxes))
    print(json.dumps(boxes))


if __name__ == '__main__':
    main()

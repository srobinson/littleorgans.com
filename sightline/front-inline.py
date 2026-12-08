# Written by tm/frontend (claude-opus-5-5).
# The loader's flat Kern: the live home's walking Kern (assets/room/source/rigs.py, kern) drawn
# as a cut-out walk, one step in FRAMES poses (the legs swing about the hip, the stance foot
# stays planted), plus a standing pose for the handover. Writes the inline SVG into index.html
# between the loader-kern markers, so he is up at first paint.
#
# Run from the repository root: python3 sightline/loader-kern.py (needs shapely, as build.py).
import base64
import io
import math
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True   # leave no cache beside the live site's source
sys.path.insert(0, str(ROOT / "assets" / "room" / "source"))
import rigs  # noqa: E402

STRIDE = 14          # degrees, as the live picture's walk
FRAMES = 8           # poses per step, stride +STRIDE down to -STRIDE (the next step repeats them)
SCALE = 10           # path units per cell
DOOR = "Your agent, my agent. Let's connect."   # index.html's h1, letter for letter
DOOR_FONT = ROOT / "assets" / "fonts" / "BarlowSemiCondensed-SemiBold.woff2"


def kern(stride):
    """rigs.kern with its stride set; 0 stands him with his legs parallel."""
    base = rigs.figure

    def figure(*a, **k):
        k["stride"], k["toe_up"] = stride, abs(stride)
        return base(*a, **k)

    rigs.figure = figure
    try:
        return rigs.kern()
    finally:
        rigs.figure = base


def heel(fig):
    """The far foot's heel: the stance foot through a step, planted while the hip passes it."""
    return min(p[0] for p in fig.parts["foot_far"]["pts"])


def door_font():
    """The door line's letters of the site's SemiBold, kerning kept, as a woff2 data URL."""
    from fontTools import subset
    from fontTools.ttLib import TTFont

    font = TTFont(DOOR_FONT)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga"]
    opts.name_IDs = []
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(text=DOOR)
    sub.subset(font)
    buf = io.BytesIO()
    font.flavor = "woff2"
    font.save(buf)
    return "data:font/woff2;base64," + base64.b64encode(buf.getvalue()).decode()


def splice(text, marker, inner):
    new, n = re.subn(rf"(<!-- {marker} -->).*?(<!-- /{marker} -->)", lambda m: m.group(1) + inner + m.group(2), text, flags=re.S)
    if n != 1:
        sys.exit(f"index.html: no {marker} markers")
    return new


def main():
    strides = [STRIDE * math.cos(math.pi * k / FRAMES) for k in range(FRAMES)]
    figs = [kern(s or 0.001) for s in strides] + [kern(0)]
    shapes = [rigs.geometry(f) for f in figs]
    x0 = min(s.bounds[0] for s in shapes)
    x1 = max(s.bounds[2] for s in shapes)
    top = max(s.bounds[3] for s in shapes)

    def d(shape):
        parts = []
        for poly in getattr(shape, "geoms", [shape]):
            for ring in [poly.exterior, *poly.interiors]:
                pts = list(ring.coords)[:-1]
                parts.append("M" + "L".join(f"{round((x - x0) * SCALE, 1):g} {round((top - z) * SCALE, 1):g}" for x, z in pts) + "Z")
        return "".join(parts)

    start = heel(figs[0])
    advance = [round((start - heel(f)) * SCALE, 1) for f in figs[:FRAMES]]
    step = round((start - heel(kern(-STRIDE))) * SCALE, 1)
    hip = round((6.65 - x0) * SCALE, 1)
    w, h = math.ceil((x1 - x0) * SCALE), math.ceil(top * SCALE)
    paths = "".join(f'<path d="{d(s)}"{"" if i == 0 else " hidden"}/>' for i, s in enumerate(shapes))
    svg = (f'<svg id="kern" class="kern" viewBox="0 0 {w} {h}" data-hip="{hip}" data-step="{step}" '
           f'data-advance="{",".join(f"{a:g}" for a in advance)}" aria-hidden="true">{paths}</svg>')
    font = door_font()
    face = ('<style>@font-face{font-family:"Lilo Door";font-weight:600;font-display:block;'
            f'src:url({font}) format("woff2")}}</style>')
    page = ROOT / "sightline" / "index.html"
    page.write_text(splice(splice(page.read_text(), "loader-kern", svg), "door-font", face))
    print(f"kern: {len(shapes)} poses, {len(svg)} bytes, step {step}, hip {hip}, box {w} x {h}; door font: {len(face)} bytes")


if __name__ == "__main__":
    main()

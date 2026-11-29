# Written by tm/frontend (claude-opus-5-5).
# Draws the home's picture as two compositions of one room: ../wide.svg for wide screens and
# ../tall.svg for phones, where it sits under the words. Adapted from the lilo-cast variant a kit
# (build_scene.py, build_heroes.py::path_d); rigs.py is copied from that kit unchanged.
#
# One world: every figure stands on a floor shown only by its shadow, a flat hard edged slab lying
# back to the left from the feet. Depth is scale, height on the page and overlap: a nearer tier cuts
# what it passes in front of by a gap. Figures are Lilo black on a transparent ground, so every eye,
# page line and gap is the page's own off-white.
# Run from the repo root: python3 -I assets/room/source/build.py   (needs shapely 2)
import sys
from pathlib import Path

from shapely import affinity
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from rigs import RIGS, geometry  # noqa: E402

INK = "#16140F"
SHADOW = (0.53, 0.09)   # a slab runs back 0.53 of its tier's height to the left and lies 0.09 of it deep
CREW = ["product-owner", "lead", "discovery", "researcher", "mapper"]   # the small crew on the ledge

# Each composition, back to front. Units are px per cell, bases the floor line in px from the top,
# x the left edge of the tier's ink. A shadow may run off the frame; the frame clips it.
LAYOUTS = {
    "wide": dict(size=(1440, 900), gap=5, tiers=[
        dict(kind="row", unit=8.6, base=712, x=168, space=1.2),
        dict(kind="handoff", unit=30, base=828, x=738),
        dict(kind="walk", unit=36, base=872, x=528),
    ]),
    "tall": dict(size=(390, 630), gap=4, tiers=[
        dict(kind="row", unit=4.4, base=220, x=24, space=1.2),
        dict(kind="handoff", unit=10.8, base=478, x=16),
        dict(kind="walk", unit=24.6, base=612, x=220),
    ]),
}


def to_page(g, unit, base, x, mirror=False):
    """Cells to page px: feet on base, ink left edge at x, facing right unless mirrored."""
    g = affinity.scale(g, unit, -unit, origin=(0, 0))
    if mirror:
        g = affinity.scale(g, -1, 1, origin=(0, 0))
    x0, _, _, y1 = g.bounds
    return affinity.translate(g, x - x0, base - y1)


def shadow(g, base):
    """One slab lying back to the left from a tier's feet, as long as its tallest figure."""
    k, s = SHADOW
    x0, y0, x1, _ = g.bounds
    feet = g.intersection(box(x0, base - 3, x1, base))
    fx0, _, fx1, _ = feet.bounds if not feet.is_empty else (x0, 0, x1, 0)
    h = base - y0
    return Polygon([(fx0, base), (fx1, base), (fx1 - k * h, base - s * h), (fx0 - k * h, base - s * h)])


def walk(t):
    """Kern, walking."""
    return [to_page(geometry(RIGS["reviewer"]("walk")), t["unit"], t["base"], t["x"])]


def handoff(t):
    """Heft holds the block out; Ply faces him, palm level with the block's bottom and under its
    front half, so the two share ink."""
    u, base = t["unit"], t["base"]
    giver = RIGS["builder"]("give")
    block = giver.parts["block"]["pts"]
    gx0 = min(p[0] for vs in giver.parts.values() for p in vs["pts"])
    g = to_page(geometry(giver), u, base, t["x"])
    bx0, bx1 = (t["x"] + (f(p[0] for p in block) - gx0) * u for f in (min, max))
    taker = RIGS["lander"]("take", palm_z=min(p[1] for p in block))
    return [g, to_page(geometry(taker), u, base, bx0 + (bx1 - bx0) * 0.45, mirror=True)]


def row(t):
    """The crew in a row on their ledge, space cells apart."""
    x, out = t["x"], []
    for name in CREW:
        g = geometry(RIGS[name]())
        out.append(to_page(g, t["unit"], t["base"], x))
        x += (g.bounds[2] - g.bounds[0] + t["space"]) * t["unit"]
    return out


TIERS = {"row": row, "handoff": handoff, "walk": walk}


def compose(layout):
    """The picture as one shape: each tier with its slab, cut free of what lies behind it."""
    w, h = layout["size"]
    out = None
    for t in layout["tiers"]:
        figs = TIERS[t["kind"]](t)
        layer = unary_union([shadow(unary_union(figs), t["base"])] + figs)
        out = layer if out is None else out.difference(layer.buffer(layout["gap"], join_style="mitre")).union(layer)
    return out.intersection(box(0, 0, w, h))


def num(v):
    s = f"{v:.1f}"
    return s[:-2] if s.endswith(".0") else s


def path_d(geom):
    """SVG path data, every ring its own subpath (fill-rule evenodd), y already down."""
    parts = []
    for poly in getattr(geom, "geoms", [geom]):
        for ring in [poly.exterior, *poly.interiors]:
            parts.append("M" + "L".join(f"{num(x)} {num(y)}" for x, y in list(ring.coords)[:-1]) + "Z")
    return "".join(parts)


def main():
    for name, layout in LAYOUTS.items():
        w, h = layout["size"]
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">'
               f'<path fill="{INK}" fill-rule="evenodd" d="{path_d(compose(layout))}"/></svg>\n')
        out = HERE.parent / f"{name}.svg"
        out.write_text(svg)
        print(out.name, w, "x", h, len(svg), "bytes")


if __name__ == "__main__":
    main()

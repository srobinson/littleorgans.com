# Written by tm/frontend (claude-opus-5-5).
# Draws the home's picture as compositions of one room: ../wide.svg for wide screens, and for
# portrait screens, where it sits under the words, ../tall.svg, ../short.svg and ../square.svg, one
# per screen height (LAYOUTS). Below it, one small picture per idea on the second screen (IDEAS).
# Adapted from the lilo-cast variant a kit (build_scene.py, build_heroes.py::path_d); rigs.py is
# copied from that kit.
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
    # Lower screens get the same room drawn lower, so it still spans the width (index.html picks
    # the cut by the screen's shape): short for phones less than twice as tall as wide, square for
    # tablets and phones with their toolbars out.
    "short": dict(size=(390, 490), gap=4, tiers=[
        dict(kind="row", unit=3.7, base=170, x=24, space=1.2),
        dict(kind="handoff", unit=9.0, base=372, x=16),
        dict(kind="walk", unit=18.6, base=474, x=258),
    ]),
    "square": dict(size=(390, 430), gap=4, tiers=[
        dict(kind="row", unit=3.4, base=150, x=24, space=1.2),
        dict(kind="handoff", unit=8.2, base=326, x=16),
        dict(kind="walk", unit=16.3, base=414, x=272),
    ]),
}

# The ideas: figures from the picture doing each idea's job, at the crew's unit on the ledge
# (px per cell at 1440) on one floor. Every file is cropped to its ink and shadow and shares one
# height, feet on the bottom edge, so set side by side their floors meet in one line. That height
# is at least `height`, the one the page sizes them by (site.css: 162 px at 1440).
IDEAS = dict(unit=8.6, height=162, pictures={
    "one-job": dict(kind="row", space=1.2),       # the crew, each at its own small task
    "briefing": dict(kind="handoff"),             # the block passed between two, as in the room
})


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


def ideas():
    """Each idea's picture with its slab, floor at y 0, its left tip at x 0; then one height for all."""
    shapes = {}
    for name, t in IDEAS["pictures"].items():
        figs = TIERS[t["kind"]](dict(t, unit=IDEAS["unit"], base=0, x=0))
        g = unary_union([shadow(unary_union(figs), 0)] + figs)
        shapes[name] = affinity.translate(g, -g.bounds[0], 0)
    h = max(-g.bounds[1] for g in shapes.values())
    h = max(int(h) + 1, IDEAS["height"])
    return {name: (affinity.translate(g, 0, h), (int(g.bounds[2]) + 1, h)) for name, g in shapes.items()}


def write(name, geom, size):
    w, h = size
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">'
           f'<path fill="{INK}" fill-rule="evenodd" d="{path_d(geom)}"/></svg>\n')
    out = HERE.parent / f"{name}.svg"
    out.write_text(svg)
    print(out.name, w, "x", h, len(svg), "bytes")


def main():
    for name, layout in LAYOUTS.items():
        write(name, compose(layout), layout["size"])
    for name, (geom, size) in ideas().items():
        write(name, geom, size)


if __name__ == "__main__":
    main()

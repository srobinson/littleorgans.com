# Written by tm/frontend (claude-opus-5-5).
# Writes everything first paint needs into index.html, between its markers, so nothing waits on the
# network before Kern is up:
#   loader-kern   the loader's flat Kern: the live home's walking Kern (assets/room/source/rigs.py,
#                 kern) as a cut-out walk, one step in FRAMES poses (the legs swing about the hip, the
#                 stance foot stays planted), standing side on, and the turn to face us at TURN
#                 degrees: the standing rig given its width (WIDE) and turned, each block's outline
#                 seen from that angle.
#   faces         the door line's letters of the site's SemiBold and the loader's words' of its Medium,
#                 added as FontFaces from bytes by an inline script before the body is parsed, so
#                 they are ready at first paint (a data URL @font-face still loads a frame late)
#   favicon       /favicon.ico as a data URL
#   style         assets/site.css without its @font-face rules (the loader brings the faces), then sightline.css
#   script        sightline.js
# Rerun after changing any of them, and after lib/build.mjs (the labels in the words come from
# lib/manifest.json).
#
# Run from the repository root: python3 sightline/front-inline.py (needs shapely and fontTools).
import base64
import io
import json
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
STATUS_FONT = ROOT / "assets" / "fonts" / "Barlow-Medium.woff2"
# every word sightline.js's words() can write, besides the manifest's labels
STATUS = "Loading Loaded the page · 0123456789 ., KB MB % about s under a second Could not load the hall. Reload to try again."
SITE = pathlib.Path(__file__).resolve().parent

# The turn to face us. The standing rig is drawn side on (x forward, z up); each block is given a
# width across him (y, his left positive), and seen from YAW degrees round each block's outline is
# its corners at x cos + y sin about the hip. Kern's hands are clasped behind his back, so the arms
# hang from the shoulders, out a little at the elbow (one narrow wedge of ground), and the forearms
# go in behind him.
TURN = (30, 60, 90)
HIP = 6.65                 # the rig's hip, cells (figure: the body's middle)
BODY, ARM, FLARE = 1.5, 0.32, 0.4
WIDE = {"head": (0, 1.25), "neck": (0, 0.3), "body": (0, BODY), "jaw": (0, 0.9), "hands": (0, 0.5),
        "leg_far": (-0.575, 0.4), "foot_far": (-0.575, 0.5), "leg_near": (0.575, 0.4), "foot_near": (0.575, 0.5)}
EYE_Z = (20.89, 21.29)     # his lowered lid, as the rig cuts it
SIDE_EYE = (7.77, 8.57)    # the rig's eye window, side on
FACE_X = 9.28              # his face, where the two eyes sit seen from the front
FACE_EYES = ((-0.95, -0.25), (0.25, 0.95))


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


def turned_pose(fig, yaw):
    """The standing rig seen YAW degrees round towards us: every block's outline from that angle."""
    from shapely.geometry import MultiPoint, box
    from shapely.ops import unary_union

    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))

    def wide(centre, half):
        return lambda x, z: (centre - half, centre + half)

    def arms(side):
        top, elbow = fig.parts["upper_arm"]["pts"][2][1], fig.parts["forearm"]["pts"][3][1]
        x0, x1 = fig.parts["forearm"]["pts"][0][0], fig.parts["forearm"]["pts"][2][0]

        def upper(x, z):
            t = min(1, max(0, (top - z) / (top - elbow)))
            return wide(side * (BODY + ARM + FLARE * t), ARM)(x, z)

        def fore(x, z):
            t = min(1, max(0, (x - x0) / (x1 - x0)))
            return wide(side * ((BODY + ARM + FLARE) * (1 - t) + 0.4 * t), ARM)(x, z)
        return [(fig.parts["upper_arm"]["pts"], upper), (fig.parts["forearm"]["pts"], fore)]

    blocks = [(p["pts"], wide(*WIDE[n])) for n, p in fig.parts.items() if n in WIDE] + arms(-1) + arms(1)
    seen = lambda x, y: (x - HIP) * c + y * s + HIP
    shape = unary_union([MultiPoint([(seen(x, y), z) for x, z in pts for y in across(x, z)]).convex_hull for pts, across in blocks])
    if yaw < 45:     # one eye, on the side of his head
        eyes = [(seen(SIDE_EYE[0], -WIDE["head"][1]), seen(SIDE_EYE[1], -WIDE["head"][1]))]
    else:            # both, on his face
        eyes = [(seen(FACE_X, y0), seen(FACE_X, y1)) for y0, y1 in FACE_EYES]
    for e0, e1 in eyes:
        shape = shape.difference(box(e0, EYE_Z[0], e1, EYE_Z[1]))
    return shape


def subset_font(path, text):
    """The letters of text from a font, kerning kept, as base64 woff2."""
    from fontTools import subset
    from fontTools.ttLib import TTFont

    font = TTFont(path)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga"]
    opts.name_IDs = []
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(font)
    buf = io.BytesIO()
    font.flavor = "woff2"
    font.save(buf)
    return base64.b64encode(buf.getvalue()).decode()


def splice(text, marker, inner):
    new, n = re.subn(rf"(<!-- {marker} -->).*?(<!-- /{marker} -->)", lambda m: m.group(1) + inner + m.group(2), text, flags=re.S)
    if n != 1:
        sys.exit(f"index.html: no {marker} markers")
    return new


def faces(*fonts):
    """An inline script adding each (family, weight, path, text) as a FontFace from its bytes."""
    data = ",".join(f'["{family}",{weight},"{subset_font(path, text)}"]' for family, weight, path, text in fonts)
    return ("<script>[" + data + "].forEach(function(f){var b=atob(f[2]),a=new Uint8Array(b.length);"
            "for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);"
            "document.fonts.add(new FontFace(f[0],a.buffer,{weight:String(f[1])}))});</script>")


def main():
    strides = [STRIDE * math.cos(math.pi * k / FRAMES) for k in range(FRAMES)]
    figs = [kern(s or 0.001) for s in strides] + [kern(0)]
    shapes = [rigs.geometry(f) for f in figs] + [turned_pose(figs[-1], yaw) for yaw in TURN]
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
    stand, turn = FRAMES, list(range(FRAMES + 1, FRAMES + 1 + len(TURN)))
    first = turn[-1]     # at first paint he faces us
    paths = "".join(f'<path d="{d(s)}"{"" if i == first else " hidden"}/>' for i, s in enumerate(shapes))
    svg = (f'<svg id="kern" class="kern" viewBox="0 0 {w} {h}" data-hip="{hip}" data-step="{step}" '
           f'data-advance="{",".join(f"{a:g}" for a in advance)}" data-stand="{stand}" '
           f'data-turn="{",".join(map(str, turn))}" data-first="{first}" style="--hip:{hip:g};--tall:{h}" aria-hidden="true">{paths}</svg>')
    labels = " ".join(a["label"] for a in json.loads((SITE / "lib" / "manifest.json").read_text())["assets"])
    site_css = re.sub(r"@font-face\s*\{[^}]*\}\s*", "", (ROOT / "assets" / "site.css").read_text())
    css = site_css + "\n" + (SITE / "sightline.css").read_text()
    script = (SITE / "sightline.js").read_text()
    if "</script" in script or "</style" in css:
        sys.exit("front-inline.py: a closing tag inside what is inlined")
    icon = '<link rel="icon" href="data:image/x-icon;base64,' + base64.b64encode((ROOT / "favicon.ico").read_bytes()).decode() + '">'
    parts = {
        "loader-kern": svg,
        "faces": faces(("Lilo Door", 600, DOOR_FONT, DOOR), ("Lilo Status", 500, STATUS_FONT, STATUS + " " + labels)),
        "favicon": icon,
        "style": "<style>\n" + css + "</style>",
        "script": "<script>\n" + script + "</script>",
    }
    page = SITE / "index.html"
    text = page.read_text()
    for marker, inner in parts.items():
        text = splice(text, marker, inner)
    page.write_text(text)
    print(f"kern: {len(shapes)} poses, {len(svg)} bytes, step {step}, hip {hip}, box {w} x {h}; "
          + ", ".join(f"{m} {len(v)} bytes" for m, v in parts.items() if m != "loader-kern") + f"; index.html {len(text.encode())} bytes")


if __name__ == "__main__":
    main()

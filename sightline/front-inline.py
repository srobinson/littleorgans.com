# Written by tm/frontend (claude-opus-5-5).
# Writes everything first paint needs into index.html, between its markers, so nothing waits on the
# network before Kern is up:
#   loader-kern   the loader's flat Kern: the live home's Kern (assets/room/source/rigs.py, kern),
#                 his upper body as the rig draws it, leaning into a walk cycle of FRAMES drawings a
#                 step (walk_poses: thigh and shin, planted feet, a bob and a nod), standing side on,
#                 and the turn to face us at TURN degrees: the standing rig given its width (WIDE)
#                 and turned, each block's outline seen from that angle; and the strike, the
#                 opening shot's pose in the same blocks (STRIKE_PX), which grows into the 3D Kern.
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

FRAMES = 12          # drawings a step (on twos: sightline.js holds each WALK.step / FRAMES ms)
SCALE = 10           # path units per cell
# The walk, in cells (the rig's grid; he is 23 tall). One cycle u = 0..1 runs contact (the front
# heel strikes, the hip midway between the feet), down (weight taken, the hip lowest), passing (the
# free foot swings by), up (on the stance toe, the hip highest) and back to contact, the hip moving
# STEP at an even speed while the stance foot stays where it landed. The twelve drawings are every
# twelfth of the cycle from u = 2/3 (up), so the keys are among them: up, contact (0), down (1/6)
# and passing (1/2), each with an in-between either side. A step of sightline.js starts and ends
# at up, where the planted foot is BACK behind the hip; standing, his back foot is there too and
# his front foot comes down beside it (STAND_FRONT), so he stops and sets off without a foot sliding.
STEP = 5.0           # cells the hip travels a step, the distance between his feet at contact
HIP = 6.65           # the rig's hip, cells (figure: the body's middle)
HIP_Z = 8.4          # its height standing
SOLE = 0.45          # the foot's thickness: the ankle stands this high
LEG = HIP_Z - SOLE   # hip to ankle, the leg straight
FOOT = (-0.4, 1.7)   # heel and toe from the ankle, the rig's foot (leg 0.8 wide, toe 1.3 on)
LEG_W = 0.8
LEAN = 3             # degrees he leans into the walk, past the rig's own 3
NECK = 9             # degrees his neck reaches forward
HEAD = 1             # degrees his head tips forward of level as he walks
NOD = (2.5, -1.0)    # degrees the head dips at down, lifts at up
STRIKE = 14          # degrees the toe is up as the heel strikes
LIFT = 1.1           # cells the free foot clears the line as it passes
BOB = ((0, 0.0), (1 / 6, -0.22), (0.5, 0.36), (0.68, 0.44), (1, 0.0))   # the hip over its height at contact
START = 2 / 3        # the cycle's place where a step of sightline.js starts: up
BACK = (START - 0.5) * STEP   # the planted ankle behind the hip there
STAND_FRONT = 0.3    # standing, the front ankle ahead of the hip
DOOR = "Your agent, my agent. Let's connect."   # index.html's h1, letter for letter
SKIP = "Skip intro"                              # index.html's skip link, set in the same face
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
TURN = (45, 90)            # a quick turn: two drawings from side on to facing us
BODY, ARM, FLARE = 1.5, 0.32, 0.4
WIDE = {"head": (0, 1.25), "neck": (0, 0.3), "body": (0, BODY), "jaw": (0, 0.9), "hands": (0, 0.5),
        "leg_far": (-0.575, 0.4), "foot_far": (-0.575, 0.5), "leg_near": (0.575, 0.4), "foot_near": (0.575, 0.5)}
FACE_EYES = ((-0.95, -0.25), (0.25, 0.95))   # across his face, seen from the front; their height is the rig's eye window's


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


def rot(p, deg, about=(0.0, 0.0)):
    a = math.radians(deg)
    dx, dz = p[0] - about[0], p[1] - about[1]
    return (about[0] + dx * math.cos(a) - dz * math.sin(a), about[1] + dx * math.sin(a) + dz * math.cos(a))


def foot_pts(ankle, angle):
    """The rig's foot about its ankle, its toe turned up by angle degrees."""
    (h, t) = FOOT
    return [rot((ankle[0] + x, ankle[1] + z), angle, ankle) for x, z in ((h, -SOLE), (t, -SOLE), (t, 0), (h, 0))]


def planted(at, hip):
    """A foot flat with its ankle over `at` on the line; if the hip is out of the leg's reach the
    heel lifts and the foot turns on its toe. Returns (ankle, toe up angle)."""
    ankle = (at, SOLE)
    if math.dist(hip, ankle) <= LEG:
        return ankle, 0.0
    toe = (at + FOOT[1], 0.0)
    lo, hi = -60.0, 0.0
    for _ in range(40):               # the heel up just far enough for the leg to reach
        mid = (lo + hi) / 2
        a = rot((at, SOLE), mid, toe)
        if math.dist(hip, a) > LEG:
            hi = mid
        else:
            lo = mid
    return rot((at, SOLE), lo, toe), lo


def striking(at):
    """The front foot at contact: the heel on the line, the toe up."""
    heel = (at + FOOT[0], 0.0)
    return rot((at, SOLE), STRIKE, heel), STRIKE


def bob(u):
    for (u0, h0), (u1, h1) in zip(BOB, BOB[1:]):
        if u <= u1:
            t = (u - u0) / (u1 - u0)
            return h0 + (h1 - h0) * (1 - math.cos(math.pi * t)) / 2
    return BOB[-1][1]


def leg_parts(hip, ankle, prefix):
    """Thigh and shin from the hip to the ankle, the knee bent forward; each a block LEG_W wide."""
    from shapely.geometry import MultiPoint

    d = min(math.dist(hip, ankle), LEG * 0.9999)
    th = sh = LEG / 2
    base = math.atan2(ankle[1] - hip[1], ankle[0] - hip[0])
    bend = math.acos(max(-1, min(1, (th * th + d * d - sh * sh) / (2 * th * d))))
    knee = (hip[0] + th * math.cos(base + bend), hip[1] + th * math.sin(base + bend))   # forward of the line hip to ankle
    end = (hip[0] + d * math.cos(base), hip[1] + d * math.sin(base))
    parts = {}
    for name, a, b, over in ((prefix + "thigh", hip, knee, (0.6, 0)), (prefix + "shin", knee, end, (0, 0.1))):
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        ux, uz = math.cos(ang), math.sin(ang)
        nx, nz = -uz * LEG_W / 2, ux * LEG_W / 2
        a2 = (a[0] - ux * over[0], a[1] - uz * over[0])
        b2 = (b[0] + ux * over[1], b[1] + uz * over[1])
        parts[name] = [(a2[0] + nx, a2[1] + nz), (b2[0] + nx, b2[1] + nz), (b2[0] - nx, b2[1] - nz), (a2[0] - nx, a2[1] - nz)]
    # the knee: the wedge between the thigh's end and the shin's start, so the joint stays square
    th_end, sh_start = parts[prefix + "thigh"][1:3], [parts[prefix + "shin"][0], parts[prefix + "shin"][3]]
    parts[prefix + "knee"] = list(MultiPoint(th_end + sh_start).convex_hull.exterior.coords)[:-1]
    return parts, end


def upper_body(nod=0.0, drop=0.0, x=HIP, legs=False):
    """The rig's Kern from the hips up (with his standing legs if asked), leaning into the walk,
    his neck reaching forward and his head near level (nodding by `nod`), set with his hip at
    (x, HIP_Z + drop)."""
    f = kern(0)
    if not legs:
        for n in [n for n in f.parts if n.startswith(("leg_", "foot_"))]:
            del f.parts[n]
    upper = f.upper()
    f.turn(upper, LEAN, (HIP, HIP_Z))
    neck = f.parts["neck"]["pts"]                 # corners: bottom back, bottom front, top front, top back
    f.turn(["neck", "head", "jaw"], NECK, ((neck[0][0] + neck[1][0]) / 2, (neck[0][1] + neck[1][1]) / 2))
    top = ((neck[2][0] + neck[3][0]) / 2, (neck[2][1] + neck[3][1]) / 2)
    f.turn(["head", "jaw"], HEAD + nod - NECK - LEAN - 3, top)    # the rig pitches him 3: the head comes back near level
    for part in f.parts.values():
        part["pts"] = [(px + x - HIP, pz + drop) for px, pz in part["pts"]]
    f.holes = {n: [[(px + x - HIP, pz + drop) for px, pz in h] for h in hs] for n, hs in f.holes.items()}
    return f


def bump(u, a, b):
    """0 outside a..b, rising to 1 and back inside it."""
    return math.sin(math.pi * (u - a) / (b - a)) if a <= u <= b else 0.0


def walk_figure(u):
    """The walk at u in its cycle, drawn with the hip at HIP. World places on the line are from the
    hip at contact (u = 0); the hip is at u * STEP."""
    seen = lambda p: (HIP + p[0] - u * STEP, p[1])
    strike, _ = striking(STEP / 2)
    contact_z = strike[1] + math.sqrt(LEG * LEG * 0.999 - strike[0] ** 2)
    hip = (HIP, contact_z + bob(u))
    f = upper_body(nod=NOD[0] * bump(u, 0, 1 / 3) + NOD[1] * bump(u, 0.5, 0.9), drop=hip[1] - HIP_Z)
    # the stance foot, landed at STEP / 2: the heel strikes, the foot comes flat, then turns on its toe
    if u < 0.12:
        k = STRIKE * (1 - u / 0.12)
        stance = (seen(rot((STEP / 2, SOLE), k, (STEP / 2 + FOOT[0], 0.0))), k)
    else:
        stance = planted(seen((STEP / 2, 0))[0], hip)
    # the free foot, from its toe behind (where the last step left it) through the air to the next strike
    (bx, bz), b_ang = planted(-STEP / 2, (0.0, contact_z))
    (ex, ez), e_ang = striking(1.5 * STEP)
    e = u * u * (3 - 2 * u) * 0.7 + u * 0.3          # it leaves briskly, swings through, reaches out
    free = (seen((bx + (ex - bx) * e, bz + (ez - bz) * u + LIFT * bump(u, 0.05, 0.95) ** 2)), b_ang + (e_ang - b_ang) * u)
    for prefix, (ankle, ang), layer in (("near_", stance, rigs.LEG), ("far_", free, rigs.FAR)):
        legs, end = leg_parts(hip, ankle, prefix)
        for n, pts in legs.items():
            f.parts[n] = dict(pts=pts, layer=layer)
        f.parts[prefix + "foot"] = dict(pts=foot_pts(end, ang), layer=layer)
    return f


def walk_poses():
    """FRAMES drawings of one step, from up (the planted foot BACK behind the hip), and the hip's
    advance at each, in cells."""
    us = [(START + k / FRAMES) % 1 for k in range(FRAMES)]
    return [walk_figure(u) for u in us], [k / FRAMES * STEP for k in range(FRAMES)]


# The strike: the opening shot's Kern (the 3D Kern seen flat through turntable.js FIRST: the
# reaching arm and its claw, the other hand at his hip, the coat's tail) laid in the loader's blocks.
# Corners are pixels of that first frame at 1440 x 900 (lib/stage-test.html?hold, kernRect
# 497, 35, 389 x 790), so grown onto kernRect() the drawing sits on the 3D Kern's own silhouette.
STRIKE_PX = {
    "head": [(628, 38), (733, 43), (733, 105), (692, 105), (684, 126), (660, 116), (621, 95), (620, 66)],
    "neck": [(598, 266), (634, 100), (660, 112), (640, 210), (642, 240)],
    "coat": [(598, 262), (642, 240), (637, 580), (618, 584), (562, 588), (498, 622), (540, 505), (570, 364)],
    "reach": [(638, 205), (745, 184), (826, 156), (836, 176), (748, 211), (656, 246)],
    "palm": [(816, 140), (840, 136), (846, 166), (824, 172)],
    "finger_top": [(826, 140), (840, 112), (868, 107), (869, 117), (847, 121), (838, 142)],
    "finger_low": [(838, 152), (862, 134), (884, 135), (884, 145), (867, 145), (849, 165)],
    "upper_arm": [(592, 272), (604, 284), (546, 378), (534, 374)],
    "forearm": [(532, 374), (549, 370), (561, 440), (545, 444)],
    "hand": [(522, 432), (552, 426), (556, 466), (530, 470)],
    "leg_back": [(562, 586), (588, 586), (592, 802), (571, 802)],
    "leg_front": [(593, 586), (616, 586), (616, 802), (596, 802)],
    "foot_back": [(528, 820), (571, 800), (592, 800), (592, 824), (528, 824)],
    "foot_front": [(596, 800), (617, 800), (690, 820), (690, 824), (596, 824)],
}
STRIKE_EYE = [(700, 60), (720, 60), (720, 69), (700, 69)]      # his lowered lid, as the walking drawings have it
STRIKE_HIP = 595            # the pixel column between his legs: the walk's hip
STRIKE_FOOT = 824           # the line


def strike_shape_px():
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    return unary_union([Polygon(p) for p in STRIKE_PX.values()]).difference(Polygon(STRIKE_EYE))


def strike_figure(tall):
    """The strike in cells: as tall as `tall` (his standing drawing), the hip on HIP, the feet on the line."""
    from shapely.affinity import affine_transform
    shape = strike_shape_px()
    k = tall / (STRIKE_FOOT - shape.bounds[1])
    # x: (px - STRIKE_HIP) * k + HIP; z: (STRIKE_FOOT - py) * k
    return affine_transform(shape, [k, 0, 0, -k, HIP - STRIKE_HIP * k, STRIKE_FOOT * k])


def stand_figure():
    """Standing side on, as the walk leaves him: the back foot where the last step planted it, the
    front one down beside it, the legs straight."""
    f = upper_body()
    for prefix, at, layer in (("near_", STAND_FRONT, rigs.LEG), ("far_", -BACK, rigs.FAR)):
        x = HIP + at          # each leg straight down from under the body, as the rig stands him
        f.parts[prefix + "leg"] = dict(pts=rigs.rect((x - LEG_W / 2, x + LEG_W / 2), (SOLE - 0.1, HIP_Z + 0.6)), layer=layer)
        f.parts[prefix + "foot"] = dict(pts=foot_pts((x, SOLE), 0), layer=layer)
    return f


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
    window = fig.holes["head"][0]                 # the eye as the rig cuts it, side on, where the walk leaves his head
    side_eye = (min(p[0] for p in window), max(p[0] for p in window))
    eye_z = (min(p[1] for p in window), max(p[1] for p in window))
    face_x = max(p[0] for p in fig.parts["head"]["pts"])
    seen = lambda x, y: (x - HIP) * c + y * s + HIP
    shape = unary_union([MultiPoint([(seen(x, y), z) for x, z in pts for y in across(x, z)]).convex_hull for pts, across in blocks])
    if yaw < 45:     # one eye, on the side of his head
        eyes = [(seen(side_eye[0], -WIDE["head"][1]), seen(side_eye[1], -WIDE["head"][1]))]
    else:            # both, on his face
        eyes = [(seen(face_x, y0), seen(face_x, y1)) for y0, y1 in FACE_EYES]
    for e0, e1 in eyes:
        shape = shape.difference(box(e0, eye_z[0], e1, eye_z[1]))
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
    walk, travel = walk_poses()
    rig = upper_body(legs=True)     # the turn takes his width from the standing rig's blocks
    standing = rigs.geometry(stand_figure())
    shapes = [rigs.geometry(f) for f in walk] + [standing] + [turned_pose(rig, yaw) for yaw in TURN] + [strike_figure(standing.bounds[3])]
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

    advance = [round(a * SCALE, 1) for a in travel]
    step = round(STEP * SCALE, 1)
    hip = round((HIP - x0) * SCALE, 1)
    w, h = math.ceil((x1 - x0) * SCALE), math.ceil(top * SCALE)
    stand, turn = FRAMES, list(range(FRAMES + 1, FRAMES + 1 + len(TURN)))
    strike = turn[-1] + 1
    first = turn[-1]     # at first paint he faces us
    paths = "".join(f'<path d="{d(s)}"{"" if i == first else " hidden"}/>' for i, s in enumerate(shapes))
    svg = (f'<svg id="kern" class="kern" viewBox="0 0 {w} {h}" data-hip="{hip}" data-step="{step}" '
           f'data-advance="{",".join(f"{a:g}" for a in advance)}" data-stand="{stand}" data-strike="{strike}" '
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
        "faces": faces(("Lilo Door", 600, DOOR_FONT, DOOR + " " + SKIP), ("Lilo Status", 500, STATUS_FONT, STATUS + " " + labels)),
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

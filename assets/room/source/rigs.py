# Written by tm/frontend (claude-opus-5-5).
# Hero rigs: each character as rigid blocks, in cells (1 cell = one cell of the icon grid).
# Axes: x forward (the way the figure faces), z up; feet end on z = 0. A block is a rectangle
# that may turn about a joint; it never bends or curves.
#
# Layers, back to front. A cut (GAP) appears only where a part really passes in front of
# another: a working arm or a held thing across the body. The body never cuts the legs it stands
# on and walking legs join at the hip, so hips and shoulders stay whole.
import math

from shapely.geometry import Polygon
from shapely.ops import unary_union

FAR, LEG, BODY, NEAR, FRONT = 0, 1, 2, 3, 4
CUTS = {NEAR, FRONT}        # layers that cut free of what lies behind them; legs and BODY join
GAP = 0.25                  # the mark's cut at hero scale (cut / bar = 14 / 196, three cell body)
SLIT = 0.35                 # the gap between two standing legs
SLIVER = 0.3                # pieces smaller than this (cells squared) left by a cut are dropped


class Fig:
    def __init__(self, name):
        self.name, self.parts, self.holes = name, {}, {}

    def box(self, name, x, z, layer=BODY):
        self.parts[name] = dict(pts=rect(x, z), layer=layer)
        return self

    def poly(self, name, pts, layer=BODY):
        """A block that is not a rectangle: a wedge or a cut corner, given by its corners."""
        self.parts[name] = dict(pts=list(pts), layer=layer)
        return self

    def hole(self, part, x, z):
        self.holes.setdefault(part, []).append(rect(x, z))
        return self

    def turn(self, names, deg, pivot):
        """Turn blocks about pivot (x, z); positive leans the top forward (the foot swings back)."""
        for n in names:
            self.parts[n]["pts"] = [turned(p, deg, pivot) for p in self.parts[n]["pts"]]
            if n in self.holes:
                self.holes[n] = [[turned(p, deg, pivot) for p in h] for h in self.holes[n]]
        return self

    def upper(self):
        """Every block above the hips: what a pitch of the whole upper body turns."""
        return [n for n in self.parts if not n.startswith(("leg_", "foot_"))]

    def bounds(self):
        pts = [p for part in self.parts.values() for p in part["pts"]]
        return (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))

    def grounded(self):
        low = self.bounds()[1]
        for part in self.parts.values():
            part["pts"] = [(x, z - low) for x, z in part["pts"]]
        self.holes = {n: [[(x, z - low) for x, z in h] for h in hs] for n, hs in self.holes.items()}
        return self


def rect(x, z):
    return [(x[0], z[0]), (x[1], z[0]), (x[1], z[1]), (x[0], z[1])]


def turned(p, deg, pivot):
    a = math.radians(deg)
    dx, dz = p[0] - pivot[0], p[1] - pivot[1]
    return (pivot[0] + dx * math.cos(a) + dz * math.sin(a), pivot[1] - dx * math.sin(a) + dz * math.cos(a))


def geometry(fig, gap=GAP):
    """The figure as one shapely shape: layers back to front, each cutting layer freed by gap."""
    layers = {}
    for name, part in fig.parts.items():
        shape = Polygon(part["pts"])
        for h in fig.holes.get(name, []):
            shape = shape.difference(Polygon(h))
        layers.setdefault(part["layer"], []).append(shape)
    out = None
    for layer in sorted(layers):
        shape = unary_union(layers[layer])
        if out is None:
            out = shape
        elif layer in CUTS:
            out = out.difference(shape.buffer(gap, join_style="mitre")).union(shape)
        else:
            out = out.union(shape)
    return unary_union([g for g in getattr(out, "geoms", [out]) if g.area >= SLIVER])


# ---- The shared body plan, read off the icon: a head block with one window for the eye and a
# small nose, a thin neck (the icon's cut, grown), a body block, two straight legs, level feet.

def figure(name, head, body, eye=None, neck=0.7, leg=(6.0, 0.85), stride=0.0, foot=1.1, lid=1.0,
           nose=0.45, neck_x=None, toe_up=0.0, slit=SLIT):
    """head and body are (x0, x1, z0, z1). eye is (x, z, side), one square window; lid < 1 lowers
    the upper lid. stride swings the legs apart about one hip (walking); 0 stands them parallel.
    toe_up lifts the leading foot's toe by that many degrees (a step about to land). slit widens a
    standing stance."""
    f = Fig(name)
    hx0, hx1, hz0, hz1 = head
    bx0, bx1, bz0, bz1 = body
    f.box("head", (hx0, hx1), (hz0, hz1))
    if eye:
        f.hole("head", (eye[0], eye[0] + eye[2]), (eye[1], eye[1] + eye[2] * lid))
    if nose:
        nz = (eye[1] if eye else hz0 + 1.0) - 0.15
        f.box("nose", (hx1 - 0.1, hx1 + nose), (nz - 0.6, nz))
    mid = (bx0 + bx1) / 2 - 0.2
    nx = mid if neck_x is None else neck_x
    if hz0 > bz1:
        f.box("neck", (nx - neck / 2, nx + neck / 2), (bz1 - 0.1, hz0 + 0.1))
    f.box("body", (bx0, bx1), (bz0, bz1))
    length, width = leg
    hip = (mid + 0.2, bz0)
    feet = {}
    for side, sign, layer in (("far", -1, FAR), ("near", 1, LEG)):
        if stride:
            x = (hip[0] - width / 2, hip[0] + width / 2)
        else:
            x = (hip[0] - width - slit / 2, hip[0] - slit / 2) if sign < 0 else (hip[0] + slit / 2, hip[0] + width + slit / 2)
        f.box("leg_" + side, x, (hip[1] - length, hip[1] + 0.6), layer)
        f.turn(["leg_" + side], sign * stride, hip)
        if foot:
            low = sorted(f.parts["leg_" + side]["pts"], key=lambda p: p[1])[:2]
            cx, bz = (low[0][0] + low[1][0]) / 2, min(p[1] for p in low)
            toe = foot if (stride or sign > 0) else 0      # standing, the far toe hides behind the near leg
            f.box("foot_" + side, (cx - width / 2, cx + width / 2 + toe), (bz, bz + 0.45), layer)
            feet[side] = (cx - width / 2, bz)
    if stride and toe_up and foot:
        lead = "far" if stride > 0 else "near"          # the leg swung forward
        f.turn(["foot_" + lead], -toe_up, feet[lead])
    return f


# ---- The cast. Each head differs by one feature (crown, brow, lid, chin); each body by stature.

def kern(pose="walk"):
    """Reviewer. The tallest by a clear head; upright, still, slim. Walks with his hands clasped
    behind his back (#123): shoulder, rear arm and clasp are one body, with one narrow wedge of
    ground at the elbow. The head is #160's: a flat crown, the back of the skull cut away below, a
    set jaw flush with the face, the eye a lowered lid. The leading toe lifts."""
    f = figure("reviewer", head=(5.55, 8.6, 20.4, 23.0), body=(5.3, 8.0, 8.4, 18.2),
               eye=(7.1, 20.95, 0.8), lid=0.5, nose=0, neck=0.6, leg=(8.4, 0.8), stride=14, foot=1.3, toe_up=14)
    f.parts["head"]["pts"] = [(6.25, 20.4), (8.6, 20.4), (8.6, 23.0), (5.55, 23.0), (5.55, 21.1)]   # flat crown, back cut
    f.poly("jaw", [(7.5, 20.5), (8.6, 20.5), (8.6, 20.1), (7.9, 20.1)])   # a set jaw, flush with the flat face
    f.box("upper_arm", (4.7, 5.35), (12.2, 18.0))                # hinged on the coat's back seam
    f.turn(["upper_arm"], 8, (5.35, 18.0))                       # elbow just out behind: one narrow wedge
    ex, ez = turned((4.7, 12.2), 8, (5.35, 18.0))
    f.box("forearm", (ex, 5.5), (ez - 0.65, ez))                 # back in to the waist
    f.box("hands", (5.0, 5.75), (ez - 0.95, ez + 0.05))          # the clasp, joined to the coat
    f.turn(f.upper(), 3, (6.65, 8.4))                            # the straight back pitches from the hip
    return f.grounded()


def ply(pose="serve", palm_z=8.6):
    """Lander. Lean and quick: a back swept flick, a sly high eye, a long nose; the long level palm
    carries the finished block. pose "take" bends the elbow forward and holds the palm out at
    palm_z, the height of the block he is taking. pose "set_off" carries the block away on a
    stride, leaning into it."""
    going = pose == "set_off"
    f = figure("lander", head=(5.1, 8.5, 15.4, 18.0), body=(5.3, 7.8, 6.6, 13.8),
               eye=(7.2, 16.75, 0.75), nose=0.75, neck=0.6, leg=(6.6, 0.8),
               stride=15 if going else 0, foot=1.15, toe_up=10 if going else 0)
    f.box("hair", (4.0, 5.4), (17.2, 18.0))                      # the crown runs back past the skull
    f.box("flick", (3.1, 4.7), (18.0, 18.7))                     # and flicks up behind
    if pose == "take":                                           # arm and palm join his body: nothing crosses it
        f.box("arm", (6.5, 7.2), (palm_z - 0.3, 13.2))
        f.turn(["arm"], -18, (6.85, 13.2))                       # the elbow comes forward
        ex, ez = turned((6.85, palm_z - 0.3), -18, (6.85, 13.2))
        f.box("palm", (ex - 0.35, 12.2), (palm_z - 0.65, palm_z))   # forearm and palm, level
        return f.grounded()
    f.box("arm", (6.5, 7.2), (10.3, 13.2), NEAR)
    f.box("palm", (6.5, 12.8), (10.3, 10.95), NEAR)
    f.box("block", (9.9, 12.3), (10.95, 12.6), NEAR)             # the work rests on the palm
    if going:
        f.turn(f.upper(), 4, (6.75, 6.6))                        # leaning into the first step
    return f.grounded()


def heft(pose="carry"):
    """Builder. Broad and low, head forward under a heavy brow. Carries the block close, one hand
    cupped round its corner. pose "give" holds it out at arm's length, handing it over; "let_go"
    is the moment after: the arm still out, the hand open and empty."""
    f = figure("builder", head=(4.8, 8.4, 11.2, 13.6), body=(2.4, 8.2, 4.8, 10.4),
               eye=(6.8, 11.85, 0.7), neck=1.2, leg=(4.6, 1.4), stride=0, foot=1.2, neck_x=6.0)
    f.box("brow", (6.2, 8.9), (12.55, 13.1))                     # a heavy brow over a small eye
    if pose == "let_go":
        f.box("forearm", (6.6, 9.9), (9.8, 10.6))                # the arm as it gave,
        f.box("cuff", (9.1, 9.9), (9.8, 11.6))                   # the hand up and open
    elif pose == "give":
        f.box("block", (9.4, 13.2), (8.8, 12.6))                 # held out at the shoulder: arm, cuff
        f.box("forearm", (6.6, 9.9), (9.8, 10.6))                # and block are one body with him,
        f.box("cuff", (9.1, 9.9), (8.8, 11.6))                   # nothing passes in front of anything
    else:
        f.box("block", (6.6, 10.4), (6.3, 10.1), NEAR)
        f.box("forearm", (5.4, 10.0), (5.7, 6.5), FRONT)
        f.box("hand", (9.7, 10.75), (5.7, 7.6), FRONT)           # fingers up the block's front corner
    return f.grounded()


def quoin(pose="stand"):
    """Lead. Square on his feet, a set jaw; one arm out from the shoulder and straight up, an L
    with clear ground between it and his face: this way, now."""
    f = figure("lead", head=(5.0, 8.4, 13.8, 16.4), body=(4.9, 8.1, 6.2, 12.6),
               eye=(6.85, 14.65, 0.8), neck=0.8, leg=(5.9, 0.95), stride=0, foot=1.0, slit=1.1)
    f.box("jaw", (7.2, 8.75), (13.3, 14.0))                      # the chin sets forward
    f.box("elbow", (7.3, 10.9), (11.2, 12.0), NEAR)
    f.box("arm", (10.1, 10.9), (11.2, 17.6), NEAR)
    f.box("fist", (9.95, 11.05), (17.4, 18.3), NEAR)
    return f.grounded()


def folio(pose="stand"):
    """Product owner. A raised part in the crown, a calm half lid. Holds the spec up beside him,
    gripped at its edge: the next piece of work, chosen. Never builds."""
    f = figure("product-owner", head=(5.0, 8.4, 13.6, 16.2), body=(5.1, 7.9, 6.4, 12.4),
               eye=(6.85, 14.45, 0.8), lid=0.6, neck=0.7, leg=(6.2, 0.85), stride=0, foot=1.05)
    f.box("crown", (5.0, 6.7), (16.0, 16.65))                    # the part, raised at the back
    f.box("arm", (6.9, 7.6), (9.9, 12.0), NEAR)
    f.box("forearm", (6.9, 9.8), (9.9, 10.6), NEAR)
    f.box("card", (9.4, 11.9), (9.4, 13.4), NEAR)                # the spec, gripped at its edge
    for z0, x1 in ((12.5, 11.5), (11.75, 11.5), (11.0, 11.0)):
        f.hole("card", (9.95, x1), (z0, z0 + 0.25))              # its lines are cuts
    return f.grounded()


def loupe(pose="stand"):
    """Researcher. A low brow, his eye to the lens; the lens is joined to his face in one profile,
    so its window is his eye."""
    f = figure("researcher", head=(5.0, 8.4, 13.6, 16.2), body=(5.1, 7.9, 6.4, 12.4),
               nose=0, neck=0.7, leg=(6.2, 0.85), stride=0, foot=1.05)
    f.box("brow", (7.0, 8.9), (15.7, 16.2))
    f.box("arm", (6.9, 7.6), (9.8, 12.0), NEAR)
    f.box("forearm", (6.9, 10.4), (9.8, 10.5), NEAR)
    f.box("handle", (9.8, 10.4), (9.8, 13.2), NEAR)
    f.box("lens", (7.8, 10.6), (13.2, 16.0))                     # joined to the face: one profile
    f.hole("lens", (8.4, 10.0), (13.8, 15.4))
    return f.grounded()


def pica(pose="walk"):
    """Discovery. A forelock peaked over the eye, the head leaning ahead; out ahead on a long
    stride, a walking stick planted in front: finds what is already there."""
    f = figure("discovery", head=(5.0, 8.4, 14.2, 16.8), body=(5.1, 7.9, 6.8, 13.0),
               eye=(6.85, 15.05, 0.8), neck=0.7, leg=(6.6, 0.85), stride=17, foot=1.1, toe_up=10)
    f.box("forelock", (6.9, 9.2), (16.3, 16.9))                  # peaked forward over the eye
    f.box("arm", (6.6, 7.3), (10.6, 12.4), NEAR)
    f.box("forearm", (6.6, 10.6), (10.6, 11.3), NEAR)
    f.turn(f.upper(), 3, (6.5, 6.8))                             # leaning into the walk: going ahead
    hx, hz = turned((10.55, 11.5), 3, (6.5, 6.8))                # the hand, after the lean
    floor, lean = f.bounds()[1], 13
    length = (hz - floor) / math.cos(math.radians(lean))
    f.box("stick", (hx - 0.25, hx + 0.25), (hz - length, hz), NEAR)
    f.turn(["stick"], -lean, (hx, hz))                           # hinged at the hand, planted ahead
    return f.grounded()


def joist(pose="stand"):
    """Mapper. a. Mapper: drop -er and undo the doubled consonant, the verb is map; the job comes
    from the registered role, tm/codebase-mapper: "Maps a repo so an agent can find its way."
    b. map and survey own the overhead span: a long bar held level over the head. d. Plain.
    e. A knot at the back of the head, at eye height. f. Joist, the beam on site. One rear L
    supports the bar (out back from the shoulder, then up, clear of the knot) and joins it on
    BODY; the far arm stays hidden behind it, since a second support would close a ring of
    ground. The bar runs over the head with clear ground under it, open toward the face."""
    f = figure("mapper", head=(5.0, 8.4, 13.6, 16.2), body=(5.1, 7.9, 6.4, 12.4),
               eye=(6.85, 14.45, 0.8), neck=0.7, leg=(6.2, 0.85), stride=0, foot=1.05)
    f.box("knot", (4.3, 5.1), (14.25, 15.25))                    # the knot, behind at eye height
    f.box("shoulder", (2.5, 5.3), (11.7, 12.4))                  # the arm out back from the shoulder
    f.box("arm", (2.5, 3.2), (11.7, 17.35))                      # and straight up, clear of the knot
    f.box("bar", (1.4, 10.6), (17.3, 18.0))                      # held level over the head
    return f.grounded()


RIGS = {"reviewer": kern, "lander": ply, "builder": heft, "lead": quoin, "product-owner": folio,
        "researcher": loupe, "discovery": pica, "mapper": joist}

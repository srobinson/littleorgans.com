# Written by tm/generalist (claude-opus-5-5).
# The site's asset step, run before a commit that changes a shipped asset; the release build (build.sh)
# only copies files, so everything it ships is already in its best form in the repo.
#
#   python3 tools/assets.py --deps <dir>   minify the stylesheets, then version every reference
#   python3 tools/assets.py --check        exit 1 if any reference's version is stale (no deps needed)
#   python3 tools/assets.py fonts          subset the faces (needs fontTools); then run the first form
#
# sightline/front-inline.py runs the versioning itself after it writes the home.
#
# <dir> holds node_modules with esbuild (the same scratch install sightline/lib/build.mjs takes).
#
# Versions: every URL of a file of a kind in VERSIONED_KINDS, wherever the site names it (the
# stylesheets, the manifest, the pages, _headers), carries ?v=<the first 8 hex of the file's sha256>,
# so browsers and the edge may keep those files a year (immutable): a changed file is a new URL.
# Files are stamped in dependency order (stylesheets name fonts, the manifest names the stage, giants,
# fonts and pictures, the pages name all of them), so each stamp hashes files whose own references
# are already current. The same list writes _headers' immutable rules (between its "immutable"
# markers), so nothing unversioned is kept a year. build.sh runs --check first: a stale version
# stops the release build.
#
# Faces: assets/fonts/source/ holds the full Barlow files (SIL OFL 1.1, assets/fonts/OFL.txt); the
# shipped assets/fonts/*.woff2 are those cut to Latin-1 and the typographic punctuation, every
# OpenType feature the text uses kept. Add to UNICODES before writing outside it.
import argparse
import hashlib
import io
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
STYLES = ["assets/site.css", "assets/writing.css"]              # sources; each ships as <name>.min.css
# (folder under /assets/, extension): the files that are versioned and kept a year; "" is /assets/ itself
VERSIONED_KINDS = [("fonts", "woff2"), ("logo", "svg"), ("room", "svg"), ("sightline", "js"), ("sightline", "json"),
                   ("sightline", "bin"), ("", "min.css")]
VERSIONED = re.compile(r"(/assets/(?:" + "|".join(f"{folder + '/' if folder else ''}[\\w.-]+\\.{re.escape(ext)}" for folder, ext in VERSIONED_KINDS)
                       + r"))(?![\w.])(\?v=[0-9a-f]{8})?")
IMMUTABLE = re.compile(r"(# immutable\n).*?(# /immutable\n)", re.S)   # the generated block in _headers
FACES = ["Barlow-Medium", "Barlow-Regular", "BarlowSemiCondensed-SemiBold"]
UNICODES = (list(range(0x20, 0x7F)) + list(range(0xA0, 0x100))
            + [0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2022,
               0x2026, 0x2032, 0x2033, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2212])
FEATURES = ["kern", "liga", "calt", "case", "lnum", "pnum", "tnum"]


def stamped_files():
    """Every file that names a versioned URL, in the order their stamps depend on each other."""
    pages = ["index.html", "404.html"] + sorted(str(p.relative_to(ROOT)) for p in (ROOT / "writing").rglob("*.html"))
    return [f"{s[:-4]}.min.css" for s in STYLES] + ["assets/sightline/manifest.json"] + pages + ["_headers"]


def version(url):
    return hashlib.sha256((ROOT / url.lstrip("/")).read_bytes()).hexdigest()[:8]


def stamp(text):
    return VERSIONED.sub(lambda m: f"{m.group(1)}?v={version(m.group(1))}", text)


def immutable_rules():
    """_headers' year long rules: one per versioned kind, a placeholder for one path segment, as
    VERSIONED matches it (a file in that folder, never below it)."""
    rule = "\n  Cache-Control: public, max-age=31536000, immutable\n"
    return "".join(f"/assets/{folder + '/' if folder else ''}:name.{ext}{rule}" for folder, ext in VERSIONED_KINDS)


def stamp_all(check=False):
    stale = []
    for name in stamped_files():
        path = ROOT / name
        text = path.read_text()
        new = stamp(text)
        if name == "_headers":
            new, n = IMMUTABLE.subn(lambda m: m.group(1) + immutable_rules() + m.group(2), new)
            if n != 1:
                sys.exit("assets.py: _headers has no '# immutable' ... '# /immutable' block")
        if new != text:
            stale.append(name)
            if not check:
                path.write_text(new)
    return stale


def minify(text, loader, deps):
    """text through esbuild --minify (loader css or js)."""
    esbuild = pathlib.Path(deps).resolve() / "node_modules" / ".bin" / "esbuild"
    if not esbuild.exists():
        sys.exit(f"assets.py: no esbuild under {deps}/node_modules")
    out = subprocess.run([str(esbuild), "--minify", f"--loader={loader}", "--log-level=warning"], input=text,
                         capture_output=True, text=True, check=True)
    return out.stdout


def build(deps):
    """The stylesheets minified, then every version stamped; returns the files whose stamps changed."""
    for source in STYLES:
        (ROOT / f"{source[:-4]}.min.css").write_text(minify((ROOT / source).read_text(), "css", deps))
    return stamp_all()


def fonts():
    from fontTools import subset
    from fontTools.ttLib import TTFont

    for face in FACES:
        # the source's own timestamp kept, so the same sources give the same bytes (and versions) every run
        font = TTFont(ROOT / "assets" / "fonts" / "source" / f"{face}.woff2", recalcTimestamp=False)
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.layout_features = FEATURES
        opts.name_IDs = [0, 1, 2, 3, 4, 5, 6]
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=UNICODES)
        sub.subset(font)
        buf = io.BytesIO()
        font.save(buf)
        (ROOT / "assets" / "fonts" / f"{face}.woff2").write_bytes(buf.getvalue())
        print(f"{face}: {len(buf.getvalue())} bytes, {len(font.getGlyphOrder())} glyphs")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("step", nargs="?", choices=["fonts"])
    ap.add_argument("--deps")
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    if args.step == "fonts":
        return fonts()
    if args.check:
        stale = stamp_all(check=True)
        if stale:
            sys.exit("assets.py: stale versions (or _headers' immutable rules) in " + ", ".join(stale)
                     + "; run python3 tools/assets.py --deps <dir>")
        print("assets.py: every version is current")
        return
    if not args.deps:
        sys.exit("assets.py: pass --deps <dir with node_modules/esbuild>, or --check")
    print("assets.py: stamped " + (", ".join(build(args.deps)) or "nothing (all current)"))


if __name__ == "__main__":
    main()

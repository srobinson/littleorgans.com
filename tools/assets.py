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
# Versions: every URL of a file under /assets/{fonts,logo,room,sightline}/ and of /assets/*.min.css,
# wherever the site names it (the stylesheets, the manifest, the pages, _headers), carries
# ?v=<the first 8 hex of the file's sha256>, so _headers can let browsers and the edge keep those
# files for a year (immutable): a changed file is a new URL. Files are stamped in dependency order
# (stylesheets name fonts, the manifest names the stage, giants, fonts and pictures, the pages name
# all of them), so each stamp hashes files whose own references are already current.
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
VERSIONED = re.compile(r"(/assets/(?:(?:fonts|logo|room|sightline)/[\w.-]+\.(?:woff2|svg|json|js|bin)|[\w-]+\.min\.css))(?![\w.])(\?v=[0-9a-f]{8})?")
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


def stamp_all(check=False):
    stale = []
    for name in stamped_files():
        path = ROOT / name
        text = path.read_text()
        new = stamp(text)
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
            sys.exit("assets.py: stale versions in " + ", ".join(stale) + "; run python3 tools/assets.py --deps <dir>")
        print("assets.py: every version is current")
        return
    if not args.deps:
        sys.exit("assets.py: pass --deps <dir with node_modules/esbuild>, or --check")
    print("assets.py: stamped " + (", ".join(build(args.deps)) or "nothing (all current)"))


if __name__ == "__main__":
    main()

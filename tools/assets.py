# Written by tm/generalist (claude-opus-5-5).
# The site's asset step, run before a commit that changes a shipped asset; the release build (build.sh)
# only copies files, so everything it ships is already in its best form in the repo.
#
#   python3 tools/assets.py --deps <dir>   minify the stylesheets, then version every reference
#   python3 tools/assets.py --check        exit 1 on anything in the built dist/ that must not ship (below)
#   python3 tools/assets.py fonts          subset the faces (needs fontTools); then run the first form
#
# sightline/front-inline.py runs the versioning itself after it writes the home.
#
# <dir> holds node_modules with esbuild (the same scratch install sightline/lib/build.mjs takes), at
# ESBUILD's version: --check minifies the stylesheets again with that version, through npm exec.
#
# Versions: every URL of a file of a kind in VERSIONED_KINDS, wherever the site names it (the
# stylesheets, the manifest, the pages, _headers), carries ?v=<the first 8 hex of the file's sha256>,
# so browsers and the edge may keep those files a year (immutable): a changed file is a new URL.
# Files are stamped in dependency order (stylesheets name fonts, the manifest names the stage, giants,
# fonts and pictures, the pages name all of them), so each stamp hashes files whose own references
# are already current. The same list writes _headers' immutable rules (between its "immutable"
# markers), so nothing unversioned is kept a year.
#
# The gate: build.sh runs --check on what it built, and the release stops on any of:
# - a reference, in any text file of dist/ or functions/, that resolves (absolute, relative, with dot
#   segments, on any host) to a shipped file in a versioned folder (fonts, logo, room, sightline or
#   /assets/ itself) and does not carry ?v=<that file's version>, or whose file is not of a versioned
#   kind. Files nothing names pass, and LICENCES may be named without a version;
# - a line in _headers outside the generated block that says immutable, sets Expires, or gives a
#   max-age or s-maxage over a day (quoted or bare, in any header), or a generated block out of date;
# - a stylesheet whose .min.css is not its minified form.
#
# Faces: assets/fonts/source/ holds the full Barlow files (SIL OFL 1.1, assets/fonts/OFL.txt); the
# shipped assets/fonts/*.woff2 are those cut to Latin-1 and the typographic punctuation, every
# OpenType feature the text uses kept. Add to UNICODES before writing outside it.
import argparse
import hashlib
import io
import pathlib
import posixpath
import re
import string
import subprocess
import sys
from urllib.parse import unquote, urljoin, urlsplit

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"                                             # what build.sh ships
FUNCTIONS = ROOT / "functions"                                   # what the Pages release runs beside it
ESBUILD = "esbuild@0.28.2"                                       # the minifier --check reruns
STYLES = ["assets/site.css", "assets/writing.css"]              # sources; each ships as <name>.min.css
# (folder under /assets/, extension): the files that are versioned and kept a year; "" is /assets/ itself
VERSIONED_KINDS = [("fonts", "woff2"), ("logo", "svg"), ("room", "svg"), ("sightline", "js"), ("sightline", "json"),
                   ("sightline", "bin"), ("", "min.css")]


def under(folder):
    """The URL prefix of a VERSIONED_KINDS folder."""
    return f"/assets/{folder + '/' if folder else ''}"


VERSIONED = re.compile(r"((?:" + "|".join(f"{under(folder)}[\\w.-]+\\.{re.escape(ext)}" for folder, ext in VERSIONED_KINDS)
                       + r"))(?![\w.])(\?v=[0-9a-f]{8})?")
# any file directly in a versioned folder, whatever its kind
IN_VERSIONED_FOLDER = re.compile("(?:" + "|".join(sorted({re.escape(under(folder)) for folder, _ in VERSIONED_KINDS}))
                                 + r")[\w.-]+(?![\w./-])")
# licence texts their notices name at a fixed address (stage.min.js names three's); Pages' default caching
LICENCES = ["/assets/fonts/OFL.txt", "/assets/sightline/three-r170.LICENSE"]
PATH_CHARS = frozenset(string.ascii_letters + string.digits + "_.~%/:@+-")   # what a reference is made of
NAME_GOES_ON = re.compile(r"[\w.-]")
QUERY = re.compile(r"\?[^\s\"'`<>()\\,;#]*")
IMMUTABLE = re.compile(r"(# immutable\n).*?(# /immutable\n)", re.S)   # the generated block in _headers
LONG_CACHE_LIMIT = 86400                                              # seconds a hand rule may cache: a day
LONG_AGE = re.compile(r"\b(?:max-age|s-maxage)\s*=\s*[\"']?\s*(\d+)", re.I)
EXPIRES = re.compile(r"\s*expires\s*:", re.I)
FACES = ["Barlow-Medium", "Barlow-Regular", "BarlowSemiCondensed-SemiBold"]
UNICODES = (list(range(0x20, 0x7F)) + list(range(0xA0, 0x100))
            + [0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2022,
               0x2026, 0x2032, 0x2033, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2212])
FEATURES = ["kern", "liga", "calt", "case", "lnum", "pnum", "tnum"]


def minified(source):
    """The shipped form of a STYLES source."""
    return f"{source[:-4]}.min.css"


def stamped_files():
    """Every file that names a versioned URL, in the order their stamps depend on each other."""
    pages = ["index.html", "404.html"] + sorted(str(p.relative_to(ROOT)) for p in (ROOT / "writing").rglob("*.html"))
    return [minified(s) for s in STYLES] + ["assets/sightline/manifest.json"] + pages + ["_headers"]


def digest(path):
    """A file's version: the first 8 hex of its sha256."""
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def version(url):
    return digest(ROOT / url.lstrip("/"))


def stamp(text):
    return VERSIONED.sub(lambda m: f"{m.group(1)}?v={version(m.group(1))}", text)


def immutable_rules():
    """_headers' year long rules: one per versioned kind, a placeholder for one path segment, as
    VERSIONED matches it (a file in that folder, never below it)."""
    rule = "\n  Cache-Control: public, max-age=31536000, immutable\n"
    return "".join(f"{under(folder)}:name.{ext}{rule}" for folder, ext in VERSIONED_KINDS)


def stamp_all():
    """Stamps every absolute reference in stamped_files() and rewrites _headers' generated block;
    returns the files it changed."""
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
            path.write_text(new)
    return stale


def minify(text, loader, deps=None):
    """text through esbuild --minify (loader css or js): the one under <deps>/node_modules, else ESBUILD
    through npm exec."""
    if deps:
        esbuild = pathlib.Path(deps).resolve() / "node_modules" / ".bin" / "esbuild"
        if not esbuild.exists():
            sys.exit(f"assets.py: no esbuild under {deps}/node_modules")
        command = [str(esbuild)]
    else:
        command = ["npm", "exec", "--yes", f"--package={ESBUILD}", "--", "esbuild"]
    try:
        out = subprocess.run([*command, "--minify", f"--loader={loader}", "--log-level=warning"], input=text,
                             capture_output=True, text=True, check=False)
    except OSError as error:
        sys.exit(f"assets.py: cannot run {command[0]} ({error.strerror}); the stylesheet check needs npm")
    if out.returncode:
        sys.exit(f"assets.py: {' '.join(command)} exited {out.returncode}: {out.stderr.strip()[:500]}")
    return out.stdout


def headers_problems():
    """N1: each line of the shipped _headers, outside the generated block and comments, that says
    immutable, sets Expires or caches longer than LONG_CACHE_LIMIT; and a generated block out of date."""
    text = (DIST / "_headers").read_text()
    block = IMMUTABLE.search(text)
    if not block:
        return ["_headers: no '# immutable' ... '# /immutable' block"]
    found = [] if block.group(0) == f"# immutable\n{immutable_rules()}# /immutable\n" else [
        "_headers: the '# immutable' block is not what VERSIONED_KINDS writes; run python3 tools/assets.py --deps <dir>"]
    first, last = text.count("\n", 0, block.start()) + 1, text.count("\n", 0, block.end())
    return found + [
        f"_headers line {n}: {line.strip()!r} says immutable, sets Expires or caches longer than a day outside "
        "the generated '# immutable' block (only tools/assets.py writes long rules, for versioned files)"
        for n, line in enumerate(text.splitlines(), 1)
        if not first <= n <= last and not line.startswith("#")
        and ("immutable" in line.lower() or EXPIRES.match(line)
             or any(int(age) > LONG_CACHE_LIMIT for age in LONG_AGE.findall(line)))]


def shipped_texts():
    """(base URL, name, text) for each UTF-8 text file the release serves (dist/) or runs (functions/).
    A served file's references resolve against its own URL, a Function's against its folder."""
    for root, served in ((DIST, True), (FUNCTIONS, False)):
        for path in sorted(p for p in root.rglob("*") if p.is_file()):
            data = path.read_bytes()
            try:
                text = data.decode()
            except UnicodeDecodeError:
                continue
            if "\0" in text:
                continue
            rel = path.relative_to(root).as_posix()
            base = f"/{rel}" if served else f"/{posixpath.dirname(rel)}/".replace("//", "/")
            yield base, rel if served else f"functions/{rel}", text.replace("\\/", "/")


def resolve(base, ref):
    """The site path a reference names from base: joined, percent decoded, dot segments removed."""
    path = unquote(urlsplit(urljoin("https://site" + base, ref)).path)
    return "/" + posixpath.normpath(path).lstrip("/")


def versioned_folder_files():
    """URL -> file for each file directly in a versioned folder, shipped (dist/) or left out (assets/),
    LICENCES excepted."""
    files = {}
    for root in (ROOT, DIST):                                    # the shipped copy wins
        for folder in sorted({folder for folder, _ in VERSIONED_KINDS}):
            for path in sorted((root / "assets" / folder).glob("*")):
                url = under(folder) + path.name
                if path.is_file() and IN_VERSIONED_FOLDER.fullmatch(url) and url not in LICENCES:
                    files[url] = path
    return files


def reference_problems():
    """Each reference, in anything that ships, to a file in a versioned folder that lacks that file's
    current ?v=, or whose file is not of a versioned kind (D2)."""
    files = versioned_folder_files()
    names = re.compile("|".join(sorted({re.escape(url.rsplit("/", 1)[1]) for url in files}, key=len, reverse=True)))
    found = []
    for base, name, text in shipped_texts():
        for m in names.finditer(text):
            if NAME_GOES_ON.match(text, m.end()):
                continue
            start = m.start()
            while start and text[start - 1] in PATH_CHARS:
                start -= 1
            ref, url = text[start:m.end()], resolve(base, text[start:m.end()])
            if url not in files:
                continue
            query = QUERY.match(text, m.end())
            named = ref + (query.group(0) if query else "")
            if not VERSIONED.fullmatch(url):
                found.append(f"{name} links {named}: {url.rsplit('/', 1)[0]}/ holds only versioned kinds "
                             "(VERSIONED_KINDS); add its kind there or move the file out")
            elif named != f"{ref}?v={digest(files[url])}":
                found.append(f"{name} names {named} for {url}, whose version is ?v={digest(files[url])} "
                             "(python3 tools/assets.py --deps <dir> stamps absolute references in its stamped_files)")
    return list(dict.fromkeys(found))


def unminified_styles():
    """Each stylesheet whose shipped .min.css is not its source minified with ESBUILD and stamped."""
    return [f"{source}: {minified(source)} is not its minified form; run python3 tools/assets.py --deps <dir>"
            for source in STYLES
            if stamp(minify((ROOT / source).read_text(), "css")) != (ROOT / minified(source)).read_text()]


def problems():
    """Everything --check refuses in the built dist/, one line each, naming the file or line at fault."""
    if not (DIST / "index.html").is_file():
        sys.exit("assets.py: --check reads the built dist/; run sh build.sh")
    return headers_problems() + reference_problems() + unminified_styles()


def build(deps):
    """The stylesheets minified, then every version stamped; returns the files whose stamps changed."""
    for source in STYLES:
        (ROOT / minified(source)).write_text(minify((ROOT / source).read_text(), "css", deps))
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
        found = problems()
        if found:
            sys.exit("assets.py: the release must not ship this:\n  " + "\n  ".join(found))
        print("assets.py: every reference current, every long cache rule generated, every stylesheet minified")
        return
    if not args.deps:
        sys.exit("assets.py: pass --deps <dir with node_modules/esbuild>, or --check")
    print("assets.py: stamped " + (", ".join(build(args.deps)) or "nothing (all current)"))


if __name__ == "__main__":
    main()

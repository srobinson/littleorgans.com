# Written by tm/frontend (claude-opus-5-5).
# Draws the share card, ../../share/lilo-1200x630.png: the room's tall walking figure alone and
# large with his slab, walking out from the logo, as the page has them (logo top left, figure
# striding right). index.html points og:image at it. Figure and slab come from build.py's compose,
# the logo is ../../logo/lilo-logo.svg as it is, sized by height (BRAND.md); Chrome rasterises.
# X lays the page title over the image's bottom left corner, so that corner stays empty.
# Run from the repo root: python3 -I assets/room/source/share.py   (needs shapely 2, Google Chrome)
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from build import INK, compose, path_d  # noqa: E402
from rigs import RIGS, geometry  # noqa: E402

ASSETS = HERE.parent.parent
PAPER = "#F1F1EE"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SIZE = (1200, 630)
MARGIN = 72   # one margin: the logo's top left corner, the figure's crown and his feet
TALL = geometry(RIGS["reviewer"]("walk")).bounds[3]   # the walking figure's height in cells
WALK = dict(kind="walk", unit=(SIZE[1] - 2 * MARGIN) / TALL, base=SIZE[1] - MARGIN)
LOGO = dict(x=MARGIN, y=MARGIN, height=150)   # clear space 0.42 of the height, 63 px, fits the margin


def logo():
    """The logo file as it is, placed and sized by height (only its root's size changes), and its width."""
    svg = (ASSETS / "logo" / "lilo-logo.svg").read_text()
    _, _, vw, vh = map(float, re.search(r'viewBox="([^"]*)"', svg).group(1).split())
    svg = re.sub(r'\s(width|height)="[^"]*"', "", svg, count=2)
    h = LOGO["height"]
    w = h * vw / vh
    return svg.replace("<svg ", f'<svg x="{LOGO["x"]}" y="{LOGO["y"]}" width="{w:.1f}" height="{h}" ', 1), w


def figure(tip):
    """The walking figure and his slab, placed so the slab's far tip lies at x tip."""
    def at(x):
        return compose(dict(size=SIZE, gap=4, tiers=[dict(WALK, x=x)]))
    x = SIZE[0] / 2
    return at(x + tip - at(x).bounds[0])


def card():
    w, h = SIZE
    mark, width = logo()
    walk = figure(LOGO["x"] + width)   # the slab runs back to end under the logo's right edge
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            f'<rect width="{w}" height="{h}" fill="{PAPER}"/>'
            f'<path fill="{INK}" fill-rule="evenodd" d="{path_d(walk)}"/>{mark}</svg>\n')


def main():
    out = ASSETS / "share" / "lilo-1200x630.png"
    out.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "card.svg"
        src.write_text(card())
        subprocess.run([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars", "--force-color-profile=srgb",
                        "--force-device-scale-factor=1", f"--window-size={SIZE[0]},{SIZE[1]}",
                        f"--user-data-dir={tmp}/chrome", f"--screenshot={out}", src.as_uri()],
                       check=True, capture_output=True)
    print(out.name, out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()

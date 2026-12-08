Written by tm/frontend (claude-opus-5-5): the page layer and round 3's stage changes; the stage (`hall.js`, `figures/`, `lib/`) by the stage builder.

# Sightline

A throwaway prototype of the littleorgans.com home, for desktop Chrome (round 3). The page lands on the live home's logo and door line in their own places and a small flat Kern facing us on one thin line, all drawn from the page itself before anything is fetched. A beat later the load starts and he turns and walks left; he paces the line end to end, and at each end he stops, pauses, turns to face us, then walks back. The line fills as the bytes arrive, with one line of words saying what is loading, how much of how much, the percent and the time left. Once everything is here, the next time he walks through the centre he stops, turns to us a moment, then turns and grows into the flat Kern of the opening shot; the picture turns into the lit hall and the four giants come round on a turntable by themselves (Kern, Quoin, Heft, Ply, then Kern again). The pointer is the normal one throughout. The first scroll or a click sends the hall back and away until only paper is left; only then do the page's words (the live home's) come in.

Open it from the repository root: `python3 -m http.server 8771 --bind 127.0.0.1`, then `http://127.0.0.1:8771/sightline/`. `?capture` hands both layers' clocks to `window.sightline.tick(ms)` for stepped captures.

## The page layer

- `index.html` is the whole first paint: its styles (`/assets/site.css` without its faces, then `sightline.css`), `sightline.js`, the logo, the loader's Kern, the faces of the door line and of the loader's words (added from their bytes before the body is parsed) and the favicon are inline, and `<link rel="expect" blocking="render">` holds the first paint until the header and Kern are parsed. It fetches nothing itself: the page's pictures wait in `data-src`.
- `sightline.js` runs it on one clock: the walk (a queue of moves: face, stand, the turns, steps), the loader (a beat after first paint it streams `lib/manifest.json` and every asset in it, counting each chunk; runs the stage's script, hands each giant to the stage, adds the page's faces and pictures), the handover, the titles and the two step exit. The loader's total is the page itself (Resource Timing), the manifest and every manifest asset, so at 100 percent it is every byte this load brought.
- `front-inline.py` writes the inline parts of `index.html` between its markers: Kern's cut-out walk from the live home's own rig (`assets/room/source/rigs.py`) and his turn to face us (the standing rig given its width and seen at 30, 60 and 90 degrees), the subset faces, the styles, the script and the favicon. Rerun it after changing any of them or after `lib/build.mjs`.
- `front-serve.py` is a static server that logs the bytes it sends per request; `front-capture.mjs` drives a fresh headless Chrome for Testing over the DevTools protocol for the evidence (a cold load under Fast 4G, none or a set rate, and stepped captures with real pointer, wheel and click input).

## The stage

`window.SightlineStage` (`lib/turntable.js`, built into `lib/stage.min.js` with `hall.js` and three.js by `lib/build.mjs`, which also writes `lib/manifest.json`) draws the hall on the page's canvas. Its `exit()` draws the lens back while the paper closes in round the hall from the edges, and resolves once only paper is left. The contract between the two layers is the thread's `contract-r2.md`, less `pick`, which round 3 removed with the gyroscope.

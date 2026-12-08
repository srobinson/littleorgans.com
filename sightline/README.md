Written by tm/frontend (claude-opus-5-5): the page layer; the stage (`hall.js`, `figures/`, `lib/`) by the stage builder.

# Sightline

A throwaway prototype of the littleorgans.com home, for desktop Chrome (round 2). The page lands on a loader: the live home's logo and door line in their own places, a small flat Kern pacing one thin line that fills as the bytes arrive, and one line of words saying what is loading, how much of how much, the percent and the time left. At 100 percent Kern grows into the flat Kern of the opening shot, the picture turns into the lit hall, and the four giants come round on a turntable by themselves (Kern, Quoin, Heft, Ply, then Kern again). Over the 3D the pointer is a wire gyroscope with the Lilo mark inside; over a giant its rings open in his colour. The first scroll or a click lets the hall fall away while the page (the live home's words) comes in.

Open it from the repository root: `python3 -m http.server 8771 --bind 127.0.0.1`, then `http://127.0.0.1:8771/sightline/`. `?capture` hands both layers' clocks to `window.sightline.tick(ms)` for stepped captures.

## The page layer

- `index.html` loads only the page layer: `/assets/site.css`, `sightline.css`, `sightline.js`, with the logo, the loader's Kern and the door line's font drawn inline so they are up at first paint.
- `sightline.js` runs it on one clock: the loader (streams `lib/manifest.json` and every asset in it, counting each chunk; runs the scripts in order and hands each figure to the stage), the walk and the handover, the titles, the gyroscope pointer and the exit. The loader's total is the shell (Resource Timing, each file once it has arrived), the manifest and every manifest asset, so at 100 percent it is every byte this load brought.
- `front-inline.py` writes the inline parts of `index.html`: Kern's cut-out walk from the live home's own rig (`assets/room/source/rigs.py`) and the door line's letters of the site's SemiBold. Rerun it after changing either.
- `front-serve.py` is a static server that logs the bytes it sends per request; `front-capture.mjs` drives a fresh headless Chrome for Testing over the DevTools protocol for the evidence (a cold load under Fast 4G, stepped captures with real pointer, wheel and click input).

## The stage

`window.SightlineStage` (`lib/turntable.js`, built into `lib/stage.min.js` with `hall.js` and three.js by `lib/build.mjs`) draws the hall on the page's canvas. The contract between the two layers is the thread's `contract-r2.md`.

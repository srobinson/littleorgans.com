Written by tm/frontend (claude-opus-5-5); the giants by the figures builder.

# Sightline

A throwaway prototype of the littleorgans.com home, for desktop Chrome: idea B2 of the home-alive thread. The page lands as the live home, Kern flat on the paper; on load the picture turns out to be a deep hall in colour; the scroll walks sideways past four bays (Kern, Quoin, Heft, Ply), each giant doing his one move at his stop; the lens pulls back to the four as one unit on one floor, and the thesis rises over it.

Open it from the repository root: `python3 -m http.server 8771 --bind 127.0.0.1`, then `http://127.0.0.1:8771/sightline/`. Add `?hold` to stay on the first view; `?capture` hands the clock to `window.sightline.tick` for stepped captures.

- `hall.js` draws the room: the bays, their coloured light (`BAYS`, `LIGHT`), the floor's reflection, dust, shafts, bloom and the flat first picture. It places each giant from `figures/` (`window.SightlineFigures`) once, while the first view holds; a bay keeps a placeholder for a giant not built.
- `sightline.js` runs the sequence on one clock: the lens path by scroll (`PATH`, `STOPS`), the turn, each giant's move, the names and the first view's words.
- `figures/` is the figures builder's: the four giants as full volume solids.
- `lib/three.min.js` is three.js r170 (MIT, `lib/three.LICENSE`), copied from House lights. `lilo-logo-white.svg` is the brand master's white logo, unchanged.

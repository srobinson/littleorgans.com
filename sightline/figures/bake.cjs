// Sightline figures: cut each giant once and keep him as one small file.
//
//   node sightline/figures/bake.cjs --deps <dir> [name ...]     (all four when none is named)
//
// <dir> holds node_modules with three@0.170.0 (a scratch install, never in the fork). Needs
// cwebp on PATH for the eye paint. Runs art.js, eyes.js, delaunay.js, figures.js and sculpt.js as a page
// would and writes <name>.bin to assets/sightline/ (where the page fetches it), in the layout
// figures.js reads (see unpack there).
// Then run sightline/lib/build.mjs, which writes the manifest with the new sizes and versions.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const here = __dirname;
const out = path.join(here, '..', '..', 'assets', 'sightline');   // the page's runtime files (build.mjs OUT)
const args = process.argv.slice(2);
const at = args.indexOf('--deps');
if (at < 0 || !args[at + 1]) throw new Error('bake.cjs: pass --deps <dir with node_modules/three>');
const deps = path.resolve(args[at + 1]);
const wanted = args.filter((a, i) => i !== at && i !== at + 1);

const context = { console: console };
context.window = context;
vm.createContext(context);
context.THREE = require(path.join(deps, 'node_modules/three/build/three.cjs'));
['art.js', 'eyes.js', 'delaunay.js', 'figures.js', 'sculpt.js'].forEach((file) => {
  const full = path.join(here, file);
  vm.runInContext(fs.readFileSync(full, 'utf8'), context, { filename: full });
});
const F = context.SightlineFigures;

// ── Writing ────────────────────────────────────────────────────────────────
class Writer {
  constructor() { this.bytes = []; }
  uint(v) {
    if (v < 0 || !Number.isInteger(v)) throw new Error('bake.cjs: not a whole count: ' + v);
    while (v >= 128) { this.bytes.push((v % 128) | 128); v = Math.floor(v / 128); }
    this.bytes.push(v);
  }
  int(v) { this.uint(v < 0 ? -2 * v - 1 : 2 * v); }
  deltas(values, scale) {
    let last = 0;
    for (const value of values) { const q = Math.round(value * scale); this.int(q - last); last = q; }
  }
}

// a point's place along a Hilbert curve over a 2^order grid, so neighbours in the file are
// neighbours on the figure and every delta stays small
function hilbert(x, y, order) {
  let d = 0;
  for (let s = 1 << (order - 1); s > 0; s >>= 1) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) { x = s - 1 - x; y = s - 1 - y; }
      const t = x; x = y; y = t;
    }
  }
  return d;
}

const MM = 1000;
// a piece in whole millimetres, its points in Hilbert order, each triangle turned to start at
// its lowest point (the winding kept), the triangles in order of that point
function ordered(piece) {
  const n = piece.xs.length;
  const mm = (a) => Array.from(a, (v) => Math.round(v * MM));
  const xs = mm(piece.xs), ys = mm(piece.ys);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const order = Array.from({ length: n }, (_, i) => i);
  const key = order.map((i) => hilbert((xs[i] - x0) >> 3, (ys[i] - y0) >> 3, 12));
  order.sort((a, b) => key[a] - key[b] || a - b);
  const to = new Int32Array(n);
  order.forEach((old, k) => { to[old] = k; });
  const tris = [];
  for (let i = 0; i < piece.tris.length; i += 3) {
    let t = [to[piece.tris[i]], to[piece.tris[i + 1]], to[piece.tris[i + 2]]];
    while (t[0] > t[1] || t[0] > t[2]) t = [t[1], t[2], t[0]];
    tris.push(t);
  }
  tris.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const pick = (a) => order.map((old) => a[old]);
  return {
    name: piece.name, n: n, t: tris.length,
    xs: pick(xs), ys: pick(ys), top: pick(mm(piece.top)), mid: pick(mm(piece.mid)), tris: tris
  };
}

// A piece's triangles as the page will find them: of the Delaunay triangles of his points (in
// whole millimetres, delaunay.js, the page runs the same), which he keeps, as runs of left out
// and kept in turn; and the few the triangulation does not give, or gives the other way round
// (a sliver whose turn the millimetres flipped), each written out.
function kept(p) {
  const coords = new Float64Array(p.n * 2);
  for (let i = 0; i < p.n; i++) { coords[2 * i] = p.xs[i]; coords[2 * i + 1] = p.ys[i]; }
  const found = context.SightlineDelaunay(coords);
  const key = (t) => t.join(',');
  const mine = new Set(p.tris.map(key)), used = new Set();
  const runs = [];
  let keepRun = false, run = 0;
  for (let i = 0; i < found.length; i += 3) {
    const t = turned(p, found[i], found[i + 1], found[i + 2]);
    const keep = mine.has(key(t));
    if (keep) used.add(key(t));
    if (keep !== keepRun) { runs.push(run); run = 0; keepRun = keep; }
    run++;
  }
  runs.push(run);
  return [runs, p.tris.filter((t) => !used.has(key(t)))];
}
// a triangle counter-clockwise seen from +z, lowest point first (figures.js turns them the same)
function turned(p, a, b, c) {
  const area = (p.xs[b] - p.xs[a]) * (p.ys[c] - p.ys[a]) - (p.xs[c] - p.xs[a]) * (p.ys[b] - p.ys[a]);
  let t = area > 0 ? [a, b, c] : [a, c, b];
  while (t[0] > t[1] || t[0] > t[2]) t = [t[1], t[2], t[0]];
  return t;
}

function webp(name, state) {
  const png = path.join(here, 'eye-' + name + (state === 'shut' ? '-shut' : '') + '.png');
  const out = path.join(os.tmpdir(), 'sightline-eye-' + process.pid + '.webp');
  execFileSync('cwebp', ['-quiet', '-q', '90', '-exact', '-alpha_q', '100', '-m', '6', png, '-o', out]);
  const bytes = fs.readFileSync(out);
  fs.unlinkSync(out);
  return bytes;
}

const names = wanted.length ? wanted : F.names;
names.forEach((name) => {
  const started = Date.now();
  const cut = F.sculpt(name);
  const art = F.hallArt(name), sculpt = F.sculptOf(name), m = art.height_m / art.height;
  const footPx = (art.soles[0][0] + art.soles[art.soles.length - 1][1]) / 2 * art.width;
  const pieces = [];
  const parts = art.parts.map((part) => ({
    name: part.name, parent: part.parent,
    pivot: part.parent ? [(part.pivot[0] - footPx) * m, part.pivot[1] * m] : [0, 0],   // full precision: he hangs exactly as cut
    z: sculpt.parts[part.name].z || 0,
    pieces: cut.parts[part.name].map((piece) => {
      const p = ordered(piece);
      pieces.push(p);
      return { name: p.name, n: p.n, t: p.t };
    })
  }));
  const paint = cut.eye ? [webp(name, 'open'), webp(name, 'shut')] : [];
  const head = {
    parts: parts,
    eye: cut.eye && { rect: cut.eye.rect, cols: cut.eye.cols, rows: cut.eye.rows },
    paint: paint.map((b) => b.length)
  };

  const w = new Writer();
  w.uint(2);
  const json = Buffer.from(JSON.stringify(head));
  w.uint(json.length);
  json.forEach((b) => w.bytes.push(b));
  pieces.forEach((p) => { for (let i = 0; i < p.n; i++) { w.int(p.xs[i] - (i ? p.xs[i - 1] : 0)); w.int(p.ys[i] - (i ? p.ys[i - 1] : 0)); } });
  pieces.forEach((p) => w.deltas(p.top, 1));
  pieces.forEach((p) => w.deltas(p.mid, 1));
  pieces.forEach((p) => {
    const [runs, extra] = kept(p);
    w.uint(runs.length);
    runs.forEach((r) => w.uint(r));
    w.uint(extra.length);
    let last = 0;
    extra.forEach((t) => { w.uint(t[0] - last); w.int(t[1] - t[0]); w.int(t[2] - t[0]); last = t[0]; });
  });
  if (cut.eye) cut.eye.z.forEach((z) => w.deltas(z, 10 * MM));
  const raw = Buffer.concat([Buffer.from(w.bytes)].concat(paint));
  const packed = zlib.deflateRawSync(raw, { level: 9, memLevel: 9, windowBits: 15 });
  fs.writeFileSync(path.join(out, name + '.bin'), packed);
  const points = pieces.reduce((s, p) => s + p.n, 0), triangles = pieces.reduce((s, p) => s + p.t, 0);
  console.log(name + ': ' + points + ' points, ' + triangles + ' front triangles, ' + packed.length + ' bytes, ' + (Date.now() - started) + ' ms');
});

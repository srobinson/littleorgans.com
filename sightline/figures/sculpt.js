// Sightline figures: the cutting. Turns a giant's Hall outline into solid pieces.
//
// Run once by bake.cjs (node) to write baked-<name>.js, and live by preview.html?live=1 while a
// giant is being tuned. The page itself never runs it: figures.js builds from the baked data.
//
// Each part keeps its Hall outline, so from the front he is the Hall figure. Every point inside
// stands off the middle plane by how far it is from the edge, up to `depth`: one plane to each
// edge of the outline, meeting in a ridge down the middle of every limb (a hip roof). Front and
// back close into one solid with a short wall round the edge. Points are laid on every ridge so
// the flat shaded faces stay clean planes with straight cuts between them.
(function () {
  'use strict';

  var T = window.THREE, F = window.SightlineFigures;

  // ── 2D helpers. A ring is [[x, y, open], ...], closed; `open` marks the edge from that point to
  // the next as a cut (a chord across a limb), not an edge of the Hall outline ──────────────────
  function inside(rings, x, y) {
    var odd = false;
    for (var r = 0; r < rings.length; r++) {
      var ring = rings[r];
      for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        var a = ring[i], b = ring[j];
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) odd = !odd;
      }
    }
    return odd;
  }
  // segments [ax, ay, bx, by, ...] of the rings, those `keep(a, b)` allows
  function segments(rings, keep) {
    var out = [];
    rings.forEach(function (ring) {
      for (var i = 0; i < ring.length; i++) {
        var a = ring[i], b = ring[(i + 1) % ring.length];
        if (!keep || keep(a, b)) out.push(a[0], a[1], b[0], b[1]);
      }
    });
    return new Float64Array(out);
  }
  function distance(segs, x, y) {
    var best = Infinity;
    for (var i = 0; i < segs.length; i += 4) {
      var ax = segs[i], ay = segs[i + 1], dx = segs[i + 2] - ax, dy = segs[i + 3] - ay;
      var l = dx * dx + dy * dy, u = l > 0 ? ((x - ax) * dx + (y - ay) * dy) / l : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      var ex = ax + u * dx - x, ey = ay + u * dy - y, d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
  // a ring with its near duplicates dropped and its long edges cut to `step`
  function resample(ring, step) {
    var clean = [];
    ring.forEach(function (p) {
      var q = clean[clean.length - 1];
      if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.008) clean.push(p);
      else if (p[2]) q[2] = true;
    });
    var first = clean[0], last = clean[clean.length - 1];
    if (clean.length > 2 && Math.hypot(first[0] - last[0], first[1] - last[1]) <= 0.008) clean.pop();
    var out = [];
    for (var i = 0; i < clean.length; i++) {
      var a = clean[i], b = clean[(i + 1) % clean.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
      for (var k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, a[2]]);
    }
    return out;
  }
  function smooth(u) { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); }
  // seeded, so a giant is cut the same way every time
  function random(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  // ── A cut: the runs of a ring below the line y = `at` become pieces of their own, each closed by
  // a chord along the line; the ring above keeps the chords in their place ──────────────────
  function cut(ring, at) {
    var pts = [];
    for (var i = 0; i < ring.length; i++) {
      var a = ring[i], b = ring[(i + 1) % ring.length];
      pts.push({ p: a, below: a[1] < at });
      if ((a[1] < at) !== (b[1] < at)) {
        var t = (at - a[1]) / (b[1] - a[1]);
        pts.push({ p: [a[0] + t * (b[0] - a[0]), at, a[2]], cross: true, down: a[1] >= at });
      }
    }
    var start = -1;
    for (i = 0; i < pts.length; i++) if (pts[i].cross && pts[i].down) { start = i; break; }
    if (start < 0) return { above: pts[0].below ? null : ring, runs: pts[0].below ? [ring] : [] };
    pts = pts.slice(start).concat(pts.slice(0, start));
    var runs = [], above = [], run = null;
    pts.forEach(function (q) {
      var p = q.p;
      if (q.cross && q.down) {
        // into a run; the edge above that led here is now a chord
        if (above.length) above.push([p[0], p[1], true]);
        else above.closing = [p[0], p[1], true];
        run = [[p[0], p[1], p[2]]];
      } else if (q.cross) {
        run.push([p[0], p[1], true]);          // the chord home
        runs.push(run);
        run = null;
        above.push([p[0], p[1], p[2]]);
      } else if (run) run.push(p.slice());
      else above.push(p.slice());
    });
    if (above.closing) above.push(above.closing);
    return { above: above.length > 2 ? above : null, runs: runs };
  }

  // A part's pieces: its outline, cut where `splits` asks. Each piece names itself: a run takes the
  // name of the split piece whose `x` range holds the middle of its chord; the rest keeps the part's.
  function piecesOf(name, rings, splits, toPx, fromPxY) {
    var outer = rings[0], holes = rings.slice(1), pieces = [{ name: name, rings: [outer] }];
    (splits || []).forEach(function (split) {
      var at = fromPxY(split.below), next = [];
      pieces.forEach(function (piece) {
        if (piece.name !== name) { next.push(piece); return; }
        var made = cut(piece.rings[0], at);
        if (made.above) next.push({ name: name, rings: [made.above] });
        made.runs.forEach(function (run) {
          var a = run[0], b = run[run.length - 1], mid = toPx((a[0] + b[0]) / 2, at);
          var into = split.pieces.filter(function (s) { return mid[0] >= s.x[0] && mid[0] < s.x[1]; })[0];
          next.push({ name: into ? into.name : name + '-' + next.length, rings: [run] });
        });
      });
      pieces = next;
    });
    holes.forEach(function (hole) {
      var home = pieces.filter(function (p) { return inside(p.rings, hole[0][0], hole[0][1]); })[0] || pieces[0];
      home.rings.push(hole);
    });
    return pieces;
  }

  // ── Delaunay (Bowyer-Watson) ───────────────────────────────────────────────
  function delaunay(xs, ys) {
    var n = xs.length, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var i = 0; i < n; i++) {
      minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
      minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i]);
    }
    var span = Math.max(maxX - minX, maxY - minY) * 20, mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
    var X = xs.concat([mx - span, mx, mx + span]), Y = ys.concat([my - span, my + span, my - span]);
    var tris = [];
    function add(a, b, c) {
      var ax = X[a], ay = Y[a], bx = X[b], by = Y[b], cx = X[c], cy = Y[c];
      var d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
      if (Math.abs(d) < 1e-14) d = 1e-14;
      var a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
      var ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
      tris.push({ a: a, b: b, c: c, x: ux, y: uy, r: (ax - ux) * (ax - ux) + (ay - uy) * (ay - uy) });
    }
    add(n, n + 1, n + 2);
    for (var p = 0; p < n; p++) {
      var px = X[p], py = Y[p], edges = {}, keep = [];
      for (var t = 0; t < tris.length; t++) {
        var tr = tris[t], dx = px - tr.x, dy = py - tr.y;
        if (dx * dx + dy * dy < tr.r) {
          [[tr.a, tr.b], [tr.b, tr.c], [tr.c, tr.a]].forEach(function (e) {
            var key = e[0] < e[1] ? e[0] + ',' + e[1] : e[1] + ',' + e[0];
            if (edges[key]) edges[key].n++;
            else edges[key] = { n: 1, a: e[0], b: e[1] };
          });
        } else keep.push(tr);
      }
      tris = keep;
      for (var key in edges) if (edges[key].n === 1) add(edges[key].a, edges[key].b, p);
    }
    var out = [];
    tris.forEach(function (tr) {
      if (tr.a >= n || tr.b >= n || tr.c >= n) return;
      var area = (X[tr.b] - X[tr.a]) * (Y[tr.c] - Y[tr.a]) - (X[tr.c] - X[tr.a]) * (Y[tr.b] - Y[tr.a]);
      if (Math.abs(area) < 1e-9) return;
      out.push(area > 0 ? [tr.a, tr.b, tr.c] : [tr.a, tr.c, tr.b]);     // counter-clockwise, seen from +z
    });
    return out;
  }

  // ── One piece, inflated ────────────────────────────────────────────────────
  // `field(x, y)`: { d, scale, lift } at a point: its distance from the edge that counts, how much
  // of its rise it keeps, and how far it stands off the middle plane.
  function inflate(rings, opts, field, seed) {
    var rand = random(seed), h = opts.h;
    var edged = rings.map(function (r) { return resample(r, opts.edge); });
    var all = segments(edged);
    var xs = [], ys = [], boundary = [];
    edged.forEach(function (ring) {
      ring.forEach(function (p) {
        xs.push(p[0] + (rand() - 0.5) * 2e-4); ys.push(p[1] + (rand() - 0.5) * 2e-4); boundary.push(true);
      });
    });
    var rise = function (x, y) { var f = field(x, y); return Math.min(opts.slope * f.d, opts.depth) * f.scale; };
    // the ridges: from each point of the Hall's edge, straight in until the surface stops rising
    // at the rate it left the edge; there the roof turns, and a point goes on the turn
    var ridge = [], far = opts.depth / opts.slope, step = h / 5;
    var clear = function (list, x, y, r) {
      for (var k = 0; k < list.length; k++) if (Math.abs(list[k][0] - x) < r && Math.abs(list[k][1] - y) < r && Math.hypot(list[k][0] - x, list[k][1] - y) < r) return false;
      return true;
    };
    edged.forEach(function (ring) {
      for (var i = 0; i < ring.length; i++) {
        var a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length], p = ring[i];
        if (p[2] || a[2]) continue;                      // on a cut: no roof rises from it
        var tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
        if (!inside(edged, p[0] + nx * 0.004, p[1] + ny * 0.004)) { nx = -nx; ny = -ny; }
        var d0 = field(p[0], p[1]).d;
        for (var s = step; s < far + step; s += step) {
          var reach = Math.min(s, far);
          var x = p[0] + nx * reach, y = p[1] + ny * reach;
          if (!inside(edged, x, y)) break;
          if (s >= far) {
            if (field(x, y).d > d0 + far - step * 0.05 && clear(ridge, x, y, h * 0.45)) ridge.push([x, y]);
            break;
          }
          if (field(x, y).d > d0 + s - step * 0.3) continue;
          var lo = s - step, hi = s;
          for (var k = 0; k < 6; k++) {
            var m = (lo + hi) / 2;
            if (field(p[0] + nx * m, p[1] + ny * m).d > d0 + m - step * 0.05) lo = m; else hi = m;
          }
          var rx = p[0] + nx * lo, ry = p[1] + ny * lo;
          if (lo > opts.edge * 0.5 && inside(edged, rx, ry) && clear(ridge, rx, ry, h * 0.45)) ridge.push([rx, ry]);
          break;
        }
      }
    });
    ridge.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); boundary.push(false); });
    // the rest of the inside: a jittered grid, kept clear of the edge and the ridges
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    edged[0].forEach(function (p) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    });
    for (var gy = minY + h / 2; gy < maxY; gy += h * 0.87) {
      var row = Math.round((gy - minY) / (h * 0.87)) % 2 ? h / 2 : 0;
      for (var gx = minX + row; gx < maxX; gx += h) {
        var x = gx + (rand() - 0.5) * h * 0.3, y = gy + (rand() - 0.5) * h * 0.3;
        if (inside(edged, x, y) && distance(all, x, y) > h * 0.42 && clear(ridge, x, y, h * 0.5)) { xs.push(x); ys.push(y); boundary.push(false); }
      }
    }
    var tris;
    // where a triangle spans a narrow part edge to edge, its middle joins as a point
    for (var pass = 0; pass < 3; pass++) {
      var found = delaunay(xs, ys), extra = [];
      tris = [];
      found.forEach(function (t) {
        var cx = (xs[t[0]] + xs[t[1]] + xs[t[2]]) / 3, cy = (ys[t[0]] + ys[t[1]] + ys[t[2]]) / 3;
        if (!inside(edged, cx, cy)) return;
        for (var e = 0; e < 3; e++) {
          var a = t[e], b = t[(e + 1) % 3], mx = (xs[a] + xs[b]) / 2, my = (ys[a] + ys[b]) / 2;
          if (!inside(edged, mx, my) && distance(all, mx, my) > 0.004) return;
        }
        if (boundary[t[0]] && boundary[t[1]] && boundary[t[2]]) {
          // three points of the edge: a sliver along it is dropped (the wall closes it), one across a
          // narrow part gets its middle as a point
          var dc = distance(all, cx, cy);
          if (dc < opts.edge * 0.2) return;
          if (pass < 2 && dc > opts.edge * 0.45) extra.push([cx, cy]);
        }
        tris.push(t);
      });
      if (!extra.length) break;
      extra.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); boundary.push(false); });
    }

    var n = xs.length, top = new Float32Array(n), mid = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      top[i] = opts.wall + rise(xs[i], ys[i]);
      mid[i] = field(xs[i], ys[i]).lift;
    }
    // the wall: every edge only one triangle owns
    var use = {}, walls = [];
    tris.forEach(function (t) {
      for (var e = 0; e < 3; e++) {
        var a = t[e], b = t[(e + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a;
        use[key] = use[key] ? null : [a, b];
      }
    });
    for (var key in use) if (use[key]) walls.push(use[key][0], use[key][1]);
    var flat = [];
    tris.forEach(function (t) { flat.push(t[0], t[1], t[2]); });
    return { xs: new Float32Array(xs), ys: new Float32Array(ys), top: top, mid: mid, tris: flat, walls: walls };
  }

  // signed distance (px) from a polygon's edge, + inside
  function zoneWeight(zone, px, py) {
    var ring = zone.poly.map(function (q) { return [q[0], q[1]]; });
    var d = distance(segments([ring]), px, py) * (inside([ring], px, py) ? 1 : -1);
    var w = smooth(d / zone.feather + 0.5);
    if (zone.ramp) w *= Math.max(0, Math.min(1, (zone.ramp[0] - py) / (zone.ramp[0] - zone.ramp[1])));
    return w;
  }

  // ── A giant: every part cut into its pieces ─────────────────────────────────
  function sculpt(name) {
    var g = F.hallArt(name), S = F.sculptOf(name), m = g.height_m / g.height;
    var footPx = (g.soles[0][0] + g.soles[g.soles.length - 1][1]) / 2 * g.width;
    var parts = {};
    g.parts.forEach(function (part, index) {
      var opts = S.parts[part.name];
      var pivot = part.parent ? [(part.pivot[0] - footPx) * m, part.pivot[1] * m] : [0, 0];
      var toPx = function (x, y) { return [(x + pivot[0]) / m + footPx, (y + pivot[1]) / m]; };
      var rings = [];
      part.shapes.forEach(function (s) {
        [s.outer].concat(s.holes).forEach(function (flat) {
          var ring = [];
          for (var i = 0; i < flat.length; i += 2) ring.push([(flat[i] - footPx) * m - pivot[0], flat[i + 1] * m - pivot[1], false]);
          rings.push(ring);
        });
      });
      // the edges heights are read from: the Hall outline, less those `flat` asks to ignore
      var ignore = (opts.flat || []).map(function (poly) { return poly.map(function (q) { return [q[0], q[1]]; }); });
      var heightSegs = segments(rings, function (a, b) {
        var pa = toPx(a[0], a[1]), pb = toPx(b[0], b[1]);
        return !ignore.some(function (poly) { return inside([poly], pa[0], pa[1]) && inside([poly], pb[0], pb[1]); });
      });
      var zones = (S.zones || []).filter(function (z) { return z.part === part.name; });
      var fromPxY = function (py) { return py * m - pivot[1]; };
      parts[part.name] = piecesOf(part.name, rings, S.splits && S.splits[part.name], toPx, fromPxY).map(function (piece, k) {
        var own = segments(piece.rings, function (a) { return !a[2]; });
        var mine = zones.filter(function (z) { return !z.piece || z.piece === piece.name; });
        var field = function (x, y) {
          var px = toPx(x, y), lift = 0, scale = 1, wOwn = 0;
          mine.forEach(function (z) {
            var w = zoneWeight(z, px[0], px[1]);
            if (!w) return;
            lift += (z.z || 0) * w;
            if (z.thick) scale *= 1 + (z.thick - 1) * w;
            if (z.own) wOwn = Math.max(wOwn, w);
          });
          var d = wOwn < 1 ? distance(heightSegs, x, y) : 0;
          if (wOwn > 0) d = d * (1 - wOwn) + distance(own, x, y) * wOwn;
          return { d: d, scale: scale, lift: lift };
        };
        var made = inflate(piece.rings, opts, field, 7 + index * 131 + k * 17);
        made.name = piece.name;
        return made;
      });
    });
    return { parts: parts, eye: eyeSheets(name, parts, g, m, footPx) };
  }

  // ── The eye: a fine sheet over the Hall's eye (eyes.py: eye-<name>.png), laid onto both sides of
  // the head, so the paint follows the head where it turns over its edge ──────────────────────
  var EYE = { cols: 64, rows: 24, lift: 0.008 };
  function eyeSheets(name, parts, g, m, footPx) {
    var spec = (window.SightlineEyes || {})[name];
    if (!spec) return null;
    var head = g.parts.filter(function (p) { return p.name === 'head'; })[0];
    var pivot = [(head.pivot[0] - footPx) * m, head.pivot[1] * m];
    var surface = new T.Group();
    parts.head.forEach(function (piece) { surface.add(new T.Mesh(F.geometryOf(piece))); });
    surface.updateMatrixWorld(true);
    var b = spec.box;            // Hall pixels from the top: x, y, w, h
    var x0 = (b[0] - footPx) * m - pivot[0], x1 = (b[0] + b[2] - footPx) * m - pivot[0];
    var y1 = (g.height - b[1]) * m - pivot[1], y0 = (g.height - b[1] - b[3]) * m - pivot[1];
    var caster = new T.Raycaster(), z = [];
    [1, -1].forEach(function (side) {
      var zs = new Float32Array((EYE.cols + 1) * (EYE.rows + 1));
      for (var r = 0; r <= EYE.rows; r++) {
        for (var c = 0; c <= EYE.cols; c++) {
          var x = x0 + (x1 - x0) * c / EYE.cols, y = y1 - (y1 - y0) * r / EYE.rows;
          caster.set(new T.Vector3(x, y, side * 50), new T.Vector3(0, 0, -side));
          var hit = caster.intersectObject(surface, true)[0];
          zs[r * (EYE.cols + 1) + c] = hit ? hit.point.z + side * EYE.lift : 0;
        }
      }
      z.push(zs);
    });
    return { rect: [x0, y0, x1, y1], cols: EYE.cols, rows: EYE.rows, z: z };
  }

  F.sculpt = sculpt;
})();

// Sightline figures: the Hall's giants as full volume solids. Written by tm/frontend (claude-opus-5-5).
//
// window.SightlineFigures:
//   names, load(name, arrayBuffer) -> Promise, ready(name), create(name) -> { object, height,
//   width, depth, update(t, move) }.
//
// A giant's solid is cut once from his Hall outline (art.js, cut by sculpt.js, run by bake.cjs)
// and kept in <name>.bin, the one file the page fetches for him; this file only unpacks it and
// puts the pieces together. His eye is the Hall's own paint (eye-<name>.png, from eyes.py), kept
// in the .bin as WebP. The joints and the moves are the Hall's rig (cast.js).
(function () {
  'use strict';

  var T = window.THREE;
  var TAU = Math.PI * 2;
  var DEG = Math.PI / 180;

  // ── How each giant is cut, and how he moves ────────────────────────────────
  // parts: per Hall part, `h` the facet size (m), `edge` the outline's sampling (m), `wall` half the
  //   edge's thickness (m), `slope` how fast the surface rises off the edge, `depth` the most it
  //   rises, `z` how far the part stands toward the visitor (m), `flat` regions (Hall px) whose
  //   edges the rise ignores, so a coat stays deep where legs leave it.
  // splits: per part, cut it along y = `below` (Hall px); each run below becomes the piece whose
  //   `x` range holds it.
  // zones: regions of a part (`poly`, Hall px, y up; faded over `feather` px; `ramp` [y gone,
  //   y whole]) that stand off the middle plane by `z`, rise `thick` times as far, or (`own`)
  //   take their rise from their own piece's edges.
  // rig: cast.js giants[].rig, as the Hall plays it: breath, weight shift, the idle stir of each
  //   joint, and the one move on `move`.
  var HAND = { h: 0.035, edge: 0.03, wall: 0.06, slope: 1.8, depth: 0.24 };
  var SCULPT = {
    kern: {
      parts: {
        body: {
          h: 0.085, edge: 0.06, wall: 0.05, slope: 1.15, depth: 0.95,
          flat: [[[103, -10], [206.5, -10], [206.5, 406], [103, 406]]]
        },
        head: { h: 0.07, edge: 0.05, wall: 0.05, slope: 2.5, depth: 0.52 },
        arm: { h: 0.07, edge: 0.06, wall: 0.04, slope: 1.0, depth: 0.4, z: 0.34 },
        forearm: { h: 0.06, edge: 0.05, wall: 0.04, slope: 1.0, depth: 0.36 },
        hand: HAND,
        thumb: HAND
      },
      splits: { body: [{ below: 398, pieces: [{ name: 'legFar', x: [-1e3, 157] }, { name: 'legNear', x: [157, 1e3] }] }] },
      zones: [
        // his legs: straight, apart, each as deep as his own width; the coat tail stays with the coat
        { part: 'body', piece: 'legFar', poly: [[100, 500], [157, 500], [157, -50], [30, -50], [30, 60], [100, 60]], feather: 6, z: -0.3, own: true },
        { part: 'body', piece: 'legNear', poly: [[150, -50], [400, -50], [400, 500], [150, 500]], feather: 6, z: 0.3, own: true },
        // the hand folded at his back, toward the far side and fuller, so it reads from behind
        { part: 'body', piece: 'body', poly: [[180, 950], [120, 700], [100, 610], [85, 540], [0, 540], [0, 960]], feather: 10, z: -0.3, thick: 1.5 }
      ],
      rig: {
        breath: [0.01, 5.2], yaw: 1.2, shift: [1.1, 5.8, 0.8],
        idle: { arm: [1.0, 5.8, 0.4], forearm: [2.4, 5.8, 0.9], hand: [3.2, 2.9, 0], thumb: [3.6, 2.9, 1.2] },
        gesture: {
          // he closes his pinch to check a detail
          blink: 0.615,
          root: {
            lean: [[0, 0], [0.14, 2.4], [0.2, 2.4], [0.42, -3.2], [0.575, -3.6], [0.6, -4.5], [0.67, -3.4], [1, -3.0]],
            sink: [[0, 0], [0.14, 0.018], [0.2, 0.018], [0.44, -0.028], [0.575, -0.03], [0.6, -0.016], [0.69, -0.024], [1, -0.02]]
          },
          parts: {
            arm: [[0, 0], [0.14, -9], [0.2, -9], [0.46, 13], [0.575, 10], [0.6, 7], [0.67, 9], [1, 9]],
            forearm: [[0, 0], [0.16, -13], [0.22, -13], [0.5, 44], [0.575, 40], [0.6, 33], [0.67, 38], [1, 37]],
            hand: [[0, 0], [0.24, 9], [0.34, 12], [0.54, -17], [0.575, -14], [0.6, -28], [0.635, -28], [1, -25]],
            thumb: [[0, 0], [0.34, -14], [0.575, -16], [0.6, 14], [0.635, 14], [0.72, 10], [1, 10]],
            head: [[0, 0], [0.18, -4], [0.4, 5], [0.575, 9], [0.6, 2.5], [0.67, 5.5], [1, 5]]
          }
        }
      }
    },
    quoin: {
      parts: {
        body: { h: 0.09, edge: 0.06, wall: 0.05, slope: 1.3, depth: 1.4 },        // a chest seen square on: deep
        head: { h: 0.07, edge: 0.05, wall: 0.05, slope: 2.5, depth: 0.6 },
        forearm: { h: 0.06, edge: 0.05, wall: 0.05, slope: 1.1, depth: 0.45, z: 0.35 },
        finger: { h: 0.045, edge: 0.04, wall: 0.06, slope: 1.6, depth: 0.3 }
      },
      zones: [
        // the upper arm of the pointing hand, stood toward the visitor with its forearm
        { part: 'body', poly: [[555, 530], [760, 530], [760, 700], [555, 700]], feather: 18, z: 0.35 }
      ],
      rig: {
        breath: [0.012, 4.8], yaw: 1.3, shift: [1.2, 5.2, 0.7],
        idle: { forearm: [2.4, 5.2, 1.2], finger: [3.0, 2.6, 0] },
        gesture: {
          // he points out the next job
          blink: 0.56,
          root: {
            lean: [[0, 0], [0.18, 2.6], [0.27, 2.6], [0.44, -3.8], [0.56, -2.6], [0.66, -2.2], [0.76, -3.4], [1, -2.8]],
            sink: [[0, 0], [0.18, 0.036], [0.27, 0.036], [0.44, -0.022], [0.6, -0.006], [0.76, -0.016], [1, -0.01]]
          },
          parts: {
            forearm: [[0, 0], [0.2, 35], [0.3, 37], [0.5, 3], [0.58, 12], [0.68, 13], [0.8, 6], [1, 10]],
            finger: [[0, 0], [0.22, -12], [0.32, -12], [0.54, 10], [0.64, 4], [0.7, 3], [0.83, 9], [1, 6]],
            head: [[0, 0], [0.18, -6], [0.28, -6], [0.5, 8], [0.6, 9], [1, 7]]
          }
        }
      }
    },
    heft: {
      parts: {
        body: { h: 0.1, edge: 0.07, wall: 0.05, slope: 1.1, depth: 1.8 },
        head: { h: 0.08, edge: 0.06, wall: 0.05, slope: 2.5, depth: 0.7 },
        arm: { h: 0.07, edge: 0.06, wall: 0.05, slope: 1.0, depth: 0.5, z: 1.0 },
        hand: { h: 0.05, edge: 0.04, wall: 0.06, slope: 1.6, depth: 0.3 }
      },
      zones: [
        // his legs part from the arch to the feet, each leaner than his trunk
        { part: 'body', poly: [[-50, -50], [480, -50], [480, 400], [-50, 400]], feather: 8, z: -1.0, thick: 0.55, ramp: [300, 40] },
        { part: 'body', poly: [[480, -50], [1200, -50], [1200, 400], [480, 400]], feather: 8, z: 1.0, thick: 0.55, ramp: [300, 40] }
      ],
      rig: {
        breath: [0.014, 5.6], yaw: 1.0, shift: [1.2, 6.2, 0.9],
        idle: { arm: [2.2, 6.2, 0.9], hand: [2.6, 3.1, 0.3] },
        gesture: {
          // he lifts the load
          blink: 0.78,
          root: {
            lean: [[0, 0], [0.22, -3.8], [0.32, -3.8], [0.52, 5.4], [0.66, 6.4], [0.79, 4.6], [1, 5.2]],
            sink: [[0, 0], [0.22, 0.055], [0.32, 0.055], [0.52, -0.03], [0.66, -0.024], [0.79, 0.012], [0.92, -0.004], [1, -0.002]]
          },
          move: { arm: [[0, 0, 0], [0.34, 0, 0], [0.6, 0.02, 1.2], [0.66, 0.03, 1.24], [0.79, 0.04, 1.02], [0.92, 0.04, 1.12], [1, 0.04, 1.1]] },
          parts: {
            arm: [[0, 0], [0.22, -5], [0.36, -5], [0.64, 60], [0.79, 53], [1, 56]],
            hand: [[0, 0], [0.22, 6], [0.4, 6], [0.58, -40], [0.71, -74], [0.81, -56], [0.92, -66], [1, -64]],
            head: [[0, 0], [0.22, -7], [0.34, -7], [0.6, 10], [0.7, 15], [0.8, 11], [1, 13]]
          }
        }
      }
    },
    ply: {
      parts: {
        body: { h: 0.07, edge: 0.05, wall: 0.05, slope: 1.15, depth: 0.6 },
        torso: { h: 0.08, edge: 0.06, wall: 0.05, slope: 1.15, depth: 0.8 },
        head: { h: 0.06, edge: 0.05, wall: 0.05, slope: 2.5, depth: 0.5 },
        forearm: { h: 0.05, edge: 0.04, wall: 0.04, slope: 1.0, depth: 0.3, z: 0.3 },
        hand: HAND
      },
      zones: [
        // his legs part from the hips to the feet
        { part: 'body', poly: [[-50, -50], [124, -50], [124, 640], [-50, 640]], feather: 6, z: -0.28, ramp: [580, 150] },
        { part: 'body', poly: [[124, -50], [600, -50], [600, 640], [124, 640]], feather: 6, z: 0.28, ramp: [580, 150] },
        // the upper arm of the offering hand, stood toward the visitor with its forearm
        { part: 'torso', poly: [[262, 780], [400, 780], [400, 1040], [262, 1040]], feather: 15, z: 0.3 },
        // the hand at his back, toward the far side and fuller, so it reads from behind
        { part: 'torso', poly: [[-50, 770], [75, 770], [95, 940], [125, 1005], [-50, 1012]], feather: 10, z: -0.25, thick: 1.4 }
      ],
      rig: {
        breath: [0.009, 5.0], yaw: 1.3, shift: [0.9, 6.0, 0.8],
        idle: { torso: [0.8, 6.0, 0.6], forearm: [2.2, 6.0, 2], hand: [3.0, 3.0, 0] },
        gesture: {
          // he makes a place for a result to land
          blink: 0.86,
          root: {
            lean: [[0, 0], [0.16, -1.6], [0.24, -1.6], [0.5, 3.8], [1, 3.4]],
            sink: [[0, 0], [0.16, -0.02], [0.24, -0.02], [0.5, 0.012], [1, 0.008]]
          },
          parts: {
            torso: [[0, 0], [0.16, 11], [0.24, 11], [0.54, -15], [0.63, -13], [1, -13.5]],
            head: [[0, 0], [0.16, -5], [0.26, -3], [0.6, -10], [0.76, -10], [0.9, -2], [1, -3]],
            forearm: [[0, 0], [0.18, -8], [0.3, -8], [0.62, 16], [0.72, 11], [1, 12]],
            hand: [[0, 0], [0.4, -4], [0.56, -5], [0.7, 12], [0.78, 6], [0.9, 10], [1, 8]]
          }
        }
      }
    }
  };

  // ── Materials: near Lilo black lacquer, rough enough to take a coloured rim ──
  var lacquer = null;
  function body() {
    return lacquer || (lacquer = new T.MeshPhysicalMaterial({
      color: 0x1d1a15, roughness: 0.52, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4, flatShading: true
    }));
  }

  // ── A giant's file ─────────────────────────────────────────────────────────
  // <name>.bin, written by bake.cjs, is deflate-raw over:
  //   u8 version (2); varint head length; head JSON: { parts: [{ name, parent, pivot: [x, y] m,
  //   z m, pieces: [{ name, n points, t triangles }] }], eye: { rect, cols, rows } | null,
  //   paint: [bytes open, bytes shut] };
  //   then varints, piece after piece within each run: every point's x and y (zigzag deltas, mm,
  //   in Hilbert order), every point's rise `top`, every point's plane offset `mid` (zigzag deltas,
  //   mm); every piece's triangles: which of the Delaunay triangles of his points he keeps (a count
  //   of runs, then runs of left out and kept in turn), then the few the triangulation does not
  //   give (a count, then each lowest corner first: its delta from the last one's, the other two
  //   from it, zigzag); the eye sheets' depths (zigzag deltas, 0.1 mm);
  //   then the eye paint, open and shut, as WebP.
  // Lengths are whole millimetres, as the bake has always kept them: the solid is the one cut.
  // The wall is not stored: it runs along every edge only one triangle owns.
  function Reader(bytes) { this.b = bytes; this.i = 0; }
  Reader.prototype.uint = function () {
    var v = 0, shift = 0, c;
    do { c = this.b[this.i++]; v += (c & 127) * Math.pow(2, shift); shift += 7; } while (c & 128);
    return v;
  };
  Reader.prototype.int = function () { var u = this.uint(); return u % 2 ? -(u + 1) / 2 : u / 2; };
  Reader.prototype.deltas = function (count, scale) {
    var out = new Float32Array(count), v = 0;
    for (var i = 0; i < count; i++) { v += this.int(); out[i] = v / scale; }
    return out;
  };

  var MM = 1000;
  // a triangle counter-clockwise seen from +z (bake.cjs keeps them so), into `tris` at `at`
  function turned(tris, at, c, a, b, d) {
    var area = (c[2 * b] - c[2 * a]) * (c[2 * d + 1] - c[2 * a + 1]) - (c[2 * d] - c[2 * a]) * (c[2 * b + 1] - c[2 * a + 1]);
    tris[at] = a; tris[at + 1] = area > 0 ? b : d; tris[at + 2] = area > 0 ? d : b;
    return at + 3;
  }
  function wallsOf(tris, n) {
    var use = new Map(), walls = [];
    for (var i = 0; i < tris.length; i += 3) {
      for (var e = 0; e < 3; e++) {
        var a = tris[i + e], b = tris[i + (e + 1) % 3], key = a < b ? a * n + b : b * n + a;
        use.set(key, use.get(key) ? null : [a, b]);
      }
    }
    use.forEach(function (w) { if (w) walls.push(w[0], w[1]); });
    return walls;
  }

  function unpack(bytes) {
    var r = new Reader(bytes);
    if (r.uint() !== 2) throw new Error('SightlineFigures: unknown file version');
    var headLen = r.uint();
    var head = JSON.parse(new TextDecoder().decode(bytes.subarray(r.i, r.i + headLen)));
    r.i += headLen;
    var pieces = [];
    head.parts.forEach(function (part) { part.pieces.forEach(function (p) { pieces.push(p); }); });
    pieces.forEach(function (p) {
      var xs = new Float32Array(p.n), ys = new Float32Array(p.n), mm = new Float64Array(p.n * 2), x = 0, y = 0;
      for (var i = 0; i < p.n; i++) { x += r.int(); y += r.int(); xs[i] = x / MM; ys[i] = y / MM; mm[2 * i] = x; mm[2 * i + 1] = y; }
      p.xs = xs; p.ys = ys; p.mm = mm;
    });
    pieces.forEach(function (p) { p.top = r.deltas(p.n, MM); });
    pieces.forEach(function (p) { p.mid = r.deltas(p.n, MM); });
    pieces.forEach(function (p) {
      var tris = p.n * 2 > 65535 ? new Uint32Array(p.t * 3) : new Uint16Array(p.t * 3), at = 0, i;
      var coords = p.mm;
      var found = window.SightlineDelaunay(coords), runs = r.uint(), next = 0, keep = false;
      for (var k = 0; k < runs; k++, keep = !keep) {
        var len = r.uint();
        for (i = next; keep && i < next + len; i++) at = turned(tris, at, coords, found[3 * i], found[3 * i + 1], found[3 * i + 2]);
        next += len;
      }
      var extra = r.uint(), a = 0;
      for (i = 0; i < extra; i++) {
        a += r.uint();
        tris[at++] = a; tris[at++] = a + r.int(); tris[at++] = a + r.int();
      }
      if (at !== tris.length) throw new Error('SightlineFigures: ' + p.name + ' has ' + at / 3 + ' triangles of ' + p.t);
      p.tris = tris;
      p.walls = wallsOf(tris, p.n);
      delete p.mm;
    });
    var eye = head.eye && { rect: head.eye.rect, cols: head.eye.cols, rows: head.eye.rows, z: [] };
    if (eye) {
      var count = (eye.cols + 1) * (eye.rows + 1);
      eye.z = [r.deltas(count, 10 * MM), r.deltas(count, 10 * MM)];
    }
    var paint = [];
    (head.paint || []).forEach(function (len) { paint.push(bytes.subarray(r.i, r.i + len)); r.i += len; });
    return { parts: head.parts, eye: eye, paint: paint };
  }

  // the solid: front at mid + top, back at mid - top, the wall between
  function geometryOf(piece) {
    var n = piece.xs.length, pos = new Float32Array(n * 6);
    for (var i = 0; i < n; i++) {
      pos.set([piece.xs[i], piece.ys[i], piece.mid[i] + piece.top[i]], i * 3);
      pos.set([piece.xs[i], piece.ys[i], piece.mid[i] - piece.top[i]], (n + i) * 3);
    }
    var t = piece.tris, w = piece.walls, index = [];
    for (i = 0; i < t.length; i += 3) index.push(t[i], t[i + 1], t[i + 2], n + t[i], n + t[i + 2], n + t[i + 1]);
    for (i = 0; i < w.length; i += 2) index.push(w[i], n + w[i], w[i + 1], w[i + 1], n + w[i], n + w[i + 1]);
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  // Hand over a giant's file; resolves once he can be created. The inflate runs off the main
  // thread; the rest is a few milliseconds.
  var made = {};
  function load(name, buffer) {
    var stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (raw) {
      var data = unpack(new Uint8Array(raw));
      var paint = data.paint.map(function (bytes) {
        return createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
      });
      return Promise.all(paint).then(function (bitmaps) {
        made[name] = madeOf(data, bitmaps);
      });
    });
  }

  function madeOf(data, bitmaps) {
    var parts = data.parts.map(function (part) {
      return { name: part.name, parent: part.parent, pivot: part.pivot, z: part.z, geometries: part.pieces.map(geometryOf) };
    });
    var paint = bitmaps.length === 2 && { open: texture(bitmaps[0]), shut: texture(bitmaps[1]) };
    return { parts: parts, eye: data.eye && paint && eyeSheets(data.eye), paint: paint };
  }
  function texture(bitmap) {
    var tex = new T.Texture(bitmap);
    tex.flipY = false;                  // flipped as it was decoded
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  // ── The eye: the Hall's paint on a fine sheet laid over both sides of the head ──
  function eyeSheets(eye) {
    var r = eye.rect;
    return eye.z.map(function (zs, k) {
      var sheet = new T.PlaneGeometry(r[2] - r[0], r[3] - r[1], eye.cols, eye.rows);
      sheet.translate((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 0);
      var p = sheet.attributes.position;
      for (var i = 0; i < p.count; i++) p.setZ(i, zs[i]);
      if (k === 1) sheet.setIndex(Array.from(sheet.index.array).reverse());      // the far side faces out
      sheet.computeVertexNormals();
      return sheet;
    });
  }
  function eyeOn(m) {
    var material = new T.MeshStandardMaterial({
      map: m.paint.open, alphaTest: 0.5, roughness: 0.42, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    var group = new T.Group();
    m.eye.forEach(function (sheet) {
      var mesh = new T.Mesh(sheet, material);
      mesh.castShadow = false; mesh.receiveShadow = false;      // just proud of the head: its own shadow would cover it
      group.add(mesh);
    });
    return {
      group: group,
      shut: function (closed) {
        var want = closed ? m.paint.shut : m.paint.open;
        if (material.map !== want) material.map = want;
      }
    };
  }

  // ── The rig (cast.js): keyed tracks and the idle stir ──────────────────────
  function keyed(keys, p, column) {
    var c = column || 1;
    if (!keys) return 0;
    if (p <= keys[0][0]) return keys[0][c];
    for (var i = 1; i < keys.length; i++) {
      if (p <= keys[i][0]) {
        var a = keys[i - 1], b = keys[i], s = (p - a[0]) / (b[0] - a[0]);
        s = s * s * (3 - 2 * s);
        return a[c] + (b[c] - a[c]) * s;
      }
    }
    return keys[keys.length - 1][c];
  }
  function poseOf(rig, p, t) {
    var gesture = rig.gesture || {}, idle = rig.idle || {}, tracks = gesture.parts || {}, root = gesture.root || {};
    var still = 1 - 0.6 * Math.min(1, p * 3);       // held in his move, he still stirs, but less
    var pose = { parts: {}, moves: {}, lean: keyed(root.lean, p), sink: keyed(root.sink, p) }, name;
    for (name in tracks) pose.parts[name] = keyed(tracks[name], p);
    for (name in gesture.move || {}) pose.moves[name] = [keyed(gesture.move[name], p, 1), keyed(gesture.move[name], p, 2)];
    for (name in idle) {
      var s = Math.sin(TAU * t / idle[name][1] + (idle[name][2] || 0));
      s = Math.sign(s) * Math.pow(Math.abs(s), 0.6);       // a held beat at each end of the swing
      pose.parts[name] = (pose.parts[name] || 0) + still * idle[name][0] * s;
    }
    var shift = rig.shift || [1.2, 5.6, 0.7], w = Math.sin(TAU * t / shift[1]);
    w = Math.sign(w) * Math.pow(Math.abs(w), 0.7) * still;
    pose.lean += shift[0] * w;
    pose.parts.head = (pose.parts.head || 0) - shift[0] * shift[2] * w;
    return pose;
  }

  // ── A giant ────────────────────────────────────────────────────────────────
  function create(name) {
    var m = made[name], rig = SCULPT[name].rig;
    var object = new T.Group();           // feet on y = 0, facing +z
    object.name = 'giant-' + name;
    var root = new T.Group();             // leans, sinks, breathes and turns about the feet
    root.matrixAutoUpdate = false;
    object.add(root);
    var nodes = {};
    m.parts.forEach(function (part) {
      var up = part.parent ? m.parts.filter(function (q) { return q.name === part.parent; })[0] : null;
      var node = new T.Group();
      node.position.set(part.pivot[0] - (up ? up.pivot[0] : 0), part.pivot[1] - (up ? up.pivot[1] : 0), part.z);
      node.userData.home = node.position.clone();
      part.geometries.forEach(function (geometry) {
        var mesh = new T.Mesh(geometry, body());
        mesh.castShadow = true; mesh.receiveShadow = true;
        node.add(mesh);
      });
      (up ? nodes[up.name] : root).add(node);
      nodes[part.name] = node;
    });
    var eye = m.eye ? eyeOn(m) : null;
    if (eye) nodes.head.add(eye.group);

    object.updateMatrixWorld(true);
    var box = new T.Box3().setFromObject(object);
    var last = 0, blinkUntil = -1;

    function update(t, move) {
      var p = Math.max(0, Math.min(1, move || 0));
      var pose = poseOf(rig, p, t);
      for (var n in nodes) {
        if (n === 'body') continue;
        nodes[n].rotation.z = (pose.parts[n] || 0) * DEG;
        var shift = pose.moves[n], home = nodes[n].userData.home;
        nodes[n].position.set(home.x + (shift ? shift[0] : 0), home.y + (shift ? shift[1] : 0), home.z);
      }
      // the one eye: shut for about 120 ms now and then, and once on his move's own beat
      var cue = rig.gesture && rig.gesture.blink;
      if (cue && last < cue && p >= cue) blinkUntil = t + 0.13;
      last = p;
      var beat = (t % 4.7) * 1000;
      var shut = (beat > 1900 && beat < 2030) || (Math.floor(t / 4.7) % 3 === 1 && beat > 2260 && beat < 2370) || t < blinkUntil;
      if (eye) eye.shut(shut);
      // the lean is a shear, both soles flat; the sink squashes him down and a little out;
      // the breath swells him; and he turns a degree or so on his feet
      var lean = -Math.tan(pose.lean * DEG), sx = 1 + pose.sink * 0.45, sy = 1 - pose.sink;
      var breath = rig.breath[0] * (0.5 - 0.5 * Math.cos(TAU * t / rig.breath[1]));
      sx *= 1 + breath; sy *= 1 + breath * 0.3;
      var yaw = (1 - p) * rig.yaw * DEG * Math.sin(TAU * t / 11.3 + 0.6), c = Math.cos(yaw), s = Math.sin(yaw);
      root.matrix.set(
        c * sx, lean * sy, s * (1 + breath), 0,
        0, sy, 0, 0,
        -s * sx, 0, c * (1 + breath), 0,
        0, 0, 0, 1);
      root.matrixWorldNeedsUpdate = true;
    }
    update(0, 0);

    return {
      object: object,
      height: box.max.y - box.min.y,
      width: box.max.x - box.min.x,
      depth: box.max.z - box.min.z,
      update: update
    };
  }

  window.SightlineFigures = {
    names: ['kern', 'quoin', 'heft', 'ply'],
    load: load,
    ready: function (name) { return !!made[name]; },
    create: function (name) {
      if (!made[name]) throw new Error('SightlineFigures: ' + name + ' is not loaded yet');
      return create(name);
    },
    // for sculpt.js and bake.cjs: the Hall outline a giant is cut from (art.js), how he is cut,
    // and a piece's solid
    hallArt: function (name) { return window.SightlineArt[name]; },
    sculptOf: function (name) { return SCULPT[name]; },
    geometryOf: geometryOf
  };
})();

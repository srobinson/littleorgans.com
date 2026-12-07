// Sightline figures: the Hall's giants as full volume solids.
//
// Each part of a giant keeps its Hall outline (cast-build/hall-3d, art/art.js HALL_ART.giants),
// so from the front he is the Hall figure. The outline is inflated: every point inside stands off
// the middle plane by how far it is from the edge, so a limb gets a faceted diamond section and
// the coat a deep keel, and front and back close into one solid with a short wall round the edge.
// The faces are a coarse jittered triangulation, flat shaded: the angular cut of the Hall fronts.
// The joints and the moves are the Hall's own rig (cast.js), driven by `update(t, move)`.
(function () {
  'use strict';

  var T = window.THREE;
  var TAU = Math.PI * 2;
  var DEG = Math.PI / 180;

  // ── The Hall outlines, in Hall pixels, y up from the soles ──────────────────
  // Copied from HALL_ART.giants (derived there from hall-proto/plates); keep in step by copying again.
  var ART = {
    kern: {"width":668,"height":1308,"height_m":14,"soles":[[0.061377245508982034,0.47754491017964074]],"parts":[{"name":"body","parent":null,"pivot":[0,0],"shapes":[{"outer":[1.57,335.83,43.49,364.18,71.54,381.4,84.51,388.13,98.67,394.19,103.91,395.77,105.43,394.52,116.53,129.03,119.03,42.84,117.61,40.64,113.33,38.78,46.39,12.25,44.7,11.25,43.65,9.62,41.85,2.75,97.51,2,98.38,1.47,98.5,0,142.88,0,143.4,1.88,149.57,2.96,151.01,4.29,151.89,363.02,152.54,402.06,153.35,403.81,155.01,404.3,157.27,404.21,158.83,403.17,159.36,398.02,160.54,262.01,161.09,4.39,162.32,3.31,171.22,1.91,171.8,0,183.92,0,184.38,1.84,186.96,2.09,317.4,3.55,317.56,4.74,316.45,6.22,313.66,7.29,198.73,42.89,196.3,43.82,195.36,46,195.29,131,196.82,210.02,200.65,310.05,206.44,402.07,207.03,403.72,208.86,404.49,235.86,405.61,237.27,407.07,232.71,501.96,227.81,640.02,228.65,721.04,236.83,839.07,241.75,896.07,247.61,949.4,249.59,951.25,265.77,956.93,268.5,959.17,273.19,964.88,276.67,971.39,278.81,978.46,279.53,985.81,278.81,993.16,276.67,1000.22,273.19,1006.73,268.5,1012.44,263.13,1016.85,253.6,1014.97,251.38,1017.09,246.32,1018.4,245.52,1019.87,245.91,1023.07,243.86,1023.28,246.16,1024.29,255.66,1072.21,266.73,1123.22,282.98,1190.25,284.17,1192.63,285.09,1193.04,295.41,1188.51,294.87,1191.02,296.71,1196.66,297.23,1201.9,296.71,1207.15,295.18,1212.19,292.7,1216.84,289.35,1220.92,285.28,1224.26,280.63,1226.75,275.58,1228.28,270.34,1228.79,265.09,1228.28,260.05,1226.75,255.4,1224.26,251.32,1220.92,247.64,1216.22,246.59,1216.48,247.47,1215.25,247.38,1212.84,239.41,1178.8,179.48,935.59,159.9,907.43,146.36,889.47,68.84,769.14,62.99,758.78,94.32,675.91,93.63,674.65,92.04,674.2,82.11,674.59,78.99,673.18,67.05,673.8,64.91,673.34,63.3,674.23,62.5,673.37,58.92,668.86,59.18,666.36,57.46,664.8,55.75,664.61,55.68,662.67,54.45,660.41,44.05,648.87,52.42,634.17,47.96,621.22,52.57,615.68,68.53,599.7,70.77,599.58,88.88,605.1,90.03,604.68,90.79,602.85,71.25,542.69,16.46,382.69],"holes":[[119.62,705.7,110.72,751.84,110.8,755.36,141.31,786.87,142.58,788,143.86,787.93,144.49,787.16,144.49,784.84,140.2,768.78,124.3,710.7,122.9,706.13,121.29,704.05,120.3,704.3],[77.14,658.43,77.4,662.29,78.71,663.78,92.07,663.53,94.48,662.92,98.57,649.26,98.04,647.51,84.22,643.69,79.08,642.69,77.58,643.13,73.3,649.98,73.37,651.42],[66.55,648.44,73.57,635.55,76.96,635.06,95.12,636.38,96.74,635.42,96.57,633.58,94.51,631.46,89.29,629.73,77.22,626.78,71.56,626.47,63.01,633.35,57.64,641.52,54.46,648.01,55.26,650.25,67.58,662.71,69.64,664.17,71.26,664.14,72.1,663.47,72.46,661.67,66.41,650.62],[57.39,625.97,70.29,617.31,90.94,620.37,93.41,620.01,94.07,618.88,92.96,617.23,90.35,615.87,70.8,608.83,68.36,610.21,55.91,621.36,55.39,623.07,56.14,625.61]]}]},{"name":"arm","parent":"body","pivot":[241.87,985.81],"shapes":[{"outer":[247.05,946.21,248.24,950.32,249.69,951.29,414.34,1008.74,420.2,1014.68,423.63,1022.96,423.63,1031.92,422.32,1036.22,417.34,1043.67,413.86,1046.53,409.89,1048.65,402.28,1050.28,335.27,1033.71,255.15,1014.94,253.52,1015.01,250.7,1017.36,246.57,1018.23,245.64,1019.51,247.14,1029.09,233.78,1023.21,233.88,1022.56,227.46,1020.61,220.94,1017.13,215.24,1012.44,210.55,1006.73,207.07,1000.22,204.93,993.16,204.2,985.81,204.93,978.46,207.07,971.39,210.55,964.88,215.24,959.17,220.94,954.49,227.46,951.01,234.52,948.87,241.87,948.14,245.89,948.54,246.15,946.9],"holes":[]}]},{"name":"forearm","parent":"arm","pivot":[401.11,1027.44],"shapes":[{"outer":[401.11,1004.48,569.04,1062.28,571.31,1064.91,573.63,1070.5,573.63,1076.56,572.75,1079.47,571.31,1082.15,567.03,1086.44,561.44,1088.75,558.4,1089.05,557.39,1093.76,557.09,1088.48,553.24,1086.79,389.49,1047.13,384.87,1043.67,379.9,1036.22,378.15,1027.44,379.9,1018.65,384.87,1011.2,392.32,1006.23],"holes":[]}]},{"name":"hand","parent":"forearm","pivot":[558.41,1073.53],"shapes":[{"outer":[557.39,1058.11,569.78,1062.51,600.01,1067.51,603.84,1071.4,606.11,1076.88,606.4,1079.84,605.54,1084.67,595.79,1086.09,593.52,1087.45,592.51,1092.89,591.77,1106.15,594.23,1109.67,612.41,1128.99,616.84,1130.25,640.9,1134.12,659.87,1133.83,661.97,1134.66,662.35,1136.97,661.67,1138.29,651.79,1141.32,640.04,1143.18,610.15,1140.54,609.93,1138.32,600.62,1129.85,595.37,1126.76,593.33,1126.83,590.2,1124.27,588.8,1122.84,589.1,1121.8,588.29,1120.45,585.61,1117.86,582.51,1117.41,579.32,1114.68,576.52,1114.76,574.47,1117.68,574.59,1121.47,587.24,1136.29,597.27,1147.46,599.64,1149.26,626.95,1153.72,643.83,1153.18,645.36,1154.26,645.3,1156.67,631,1160.21,626.09,1159.34,595.3,1157.26,592.71,1155.33,563.64,1125.34,562.22,1124.51,559.46,1124.49,557.2,1088.73,555.36,1087.46,548.88,1085.69,547.43,1084.51,544.07,1079.47,542.89,1073.53,544.07,1067.59,547.43,1062.56,552.47,1059.19,555.38,1058.31],"holes":[]}]},{"name":"thumb","parent":"hand","pivot":[591.21,1079.84],"shapes":[{"outer":[587.5,1065.17,618.53,1071.12,642.22,1106.74,665.56,1112.74,666.16,1113.33,666.16,1116.42,658.93,1117.52,654.05,1117.38,639.21,1116.46,636.63,1115.16,612.25,1084.47,603.87,1084.79,594.55,1086.44,593.06,1088.8,592.41,1095.96,590.12,1096.3,590.05,1094.91,585.4,1093.87,582.78,1092.46,580.48,1090.57,577.18,1085.65,576.03,1079.84,576.32,1076.88,577.18,1074.03,580.48,1069.1,585.4,1065.81],"holes":[]}]},{"name":"head","parent":"body","pivot":[270.34,1201.9],"shapes":[{"outer":[286.3,1192.81,326.39,1174.77,333.34,1171.95,335.28,1172.17,352.07,1209.66,351.77,1213.44,352.6,1214.28,355.27,1214.89,361.69,1229.55,364.04,1231.03,371.09,1228.62,372.38,1229.37,380.8,1260.2,389.2,1306.85,311.01,1304.27,284.96,1304.6,235.96,1307.23,231.7,1306.82,232.76,1292.13,235.81,1273.21,236.87,1268.56,239.66,1266.84,240.06,1265.8,238.44,1264.5,229.54,1261.33,222.55,1254.83,220.45,1255.11,219.84,1254.38,218.38,1250.75,217.57,1244.99,217.91,1239.22,219.51,1234.43,224.53,1226.65,229.86,1221.82,236.3,1218.69,245.33,1217.38,247.35,1215.52,247.38,1212.84,243.96,1196.66,245.49,1191.61,247.98,1186.96,251.32,1182.89,255.4,1179.54,260.05,1177.06,265.09,1175.53,270.34,1175.01,275.58,1175.53,279.7,1176.78,282.98,1190.25,284.24,1192.71],"holes":[]}]}]}
  };

  // ── How each giant is sculpted ────────────────────────────────────────────
  // Per part: `h` the facet size (m), `edge` the outline's sampling (m), `wall` half the edge's
  // thickness (m), `slope` how fast the surface rises off the edge, `depth` the most it rises,
  // `z` how far the part stands off the middle plane (toward the visitor is +).
  // `zones`: regions of the body outline (Hall pixels) that stand off the middle plane: whole
  // between `x0` and `x1` (fading over `feather`) and at `from`, gone at `to`. The legs part
  // from under the coat to the feet, so from the side he stands on two.
  // `eye`: the Hall's one eye, almond and pupil, in Hall pixels from the top of the image.
  var SCULPT = {
    kern: {
      parts: {
        body: { h: 0.085, edge: 0.06, wall: 0.05, slope: 1.15, depth: 0.95 },
        head: { h: 0.07, edge: 0.05, wall: 0.05, slope: 2.5, depth: 0.52 },
        arm: { h: 0.07, edge: 0.06, wall: 0.04, slope: 1.0, depth: 0.4, z: 0.34 },
        forearm: { h: 0.06, edge: 0.05, wall: 0.04, slope: 1.0, depth: 0.36 },
        hand: { h: 0.035, edge: 0.03, wall: 0.03, slope: 0.9, depth: 0.12 },
        thumb: { h: 0.035, edge: 0.03, wall: 0.03, slope: 0.9, depth: 0.12 }
      },
      zones: [
        { x0: -1e3, x1: 157, feather: 3, from: 0, to: 420, z: -0.46 },   // his far leg, the coat tail with it
        { x0: 157, x1: 1e3, feather: 3, from: 0, to: 420, z: 0.46 }      // his near leg
      ],
      eye: {
        part: 'head',
        lid: [[302, 45], [318, 36], [345, 34], [372, 41], [375, 46], [373, 52], [356, 60], [334, 61], [314, 54]],
        pupil: [354, 48, 6.6]
      },
      rig: {
        // cast.js, giants[kern].rig: breath, weight shift, the idle stir of each joint, and the pinch
        breath: [0.01, 5.2], yaw: 1.2, shift: [1.1, 5.8, 0.8],
        idle: { arm: [1.0, 5.8, 0.4], forearm: [2.4, 5.8, 0.9], hand: [3.2, 2.9, 0], thumb: [3.6, 2.9, 1.2] },
        gesture: {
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
    }
  };

  // ── Materials: near Lilo black lacquer, rough enough to take a coloured rim ──
  var materials = null;
  function sharedMaterials() {
    if (materials) return materials;
    materials = {
      body: new T.MeshPhysicalMaterial({
        color: 0x1d1a15, roughness: 0.52, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4, flatShading: true
      })
    };
    return materials;
  }

  // ── 2D helpers on rings: [[x, y], ...] closed, in metres ───────────────────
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
  function edgeDistance(rings, x, y) {
    var best = Infinity;
    for (var r = 0; r < rings.length; r++) {
      var ring = rings[r];
      for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        var ax = ring[j][0], ay = ring[j][1], dx = ring[i][0] - ax, dy = ring[i][1] - ay;
        var l = dx * dx + dy * dy, u = l > 0 ? ((x - ax) * dx + (y - ay) * dy) / l : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        var ex = ax + u * dx - x, ey = ay + u * dy - y, d = ex * ex + ey * ey;
        if (d < best) best = d;
      }
    }
    return Math.sqrt(best);
  }
  // a ring with its near duplicates dropped and its long edges cut to `step`
  function resample(ring, step) {
    var clean = [];
    ring.forEach(function (p) {
      var q = clean[clean.length - 1];
      if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.008) clean.push(p);
    });
    if (clean.length > 2 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) <= 0.008) clean.pop();
    var out = [];
    for (var i = 0; i < clean.length; i++) {
      var a = clean[i], b = clean[(i + 1) % clean.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
      for (var k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    return out;
  }

  function smooth(u) { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); }

  // seeded, so a giant is cut the same way on every load
  function random(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  // ── Delaunay (Bowyer-Watson) on a flat list of points [x, y, x, y, ...] ────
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
      // counter-clockwise, seen from +z
      var area = (X[tr.b] - X[tr.a]) * (Y[tr.c] - Y[tr.a]) - (X[tr.c] - X[tr.a]) * (Y[tr.b] - Y[tr.a]);
      if (Math.abs(area) < 1e-9) return;
      out.push(area > 0 ? [tr.a, tr.b, tr.c] : [tr.a, tr.c, tr.b]);
    });
    return out;
  }

  // ── One part: its outline inflated into a closed faceted solid ─────────────
  // `rings`: outer then holes, metres in the part's own frame. `lift(x, y)`: offset off the middle plane.
  function inflate(rings, opts, lift, seed) {
    var rand = random(seed);
    var edged = rings.map(function (r) { return resample(r, opts.edge); });
    var xs = [], ys = [], boundary = [];
    edged.forEach(function (ring) {
      ring.forEach(function (p) {
        xs.push(p[0] + (rand() - 0.5) * 2e-4); ys.push(p[1] + (rand() - 0.5) * 2e-4); boundary.push(true);
      });
    });
    var h = opts.h;
    // the ridges: from each point of the edge, straight in until another edge is as near; there
    // the roof turns, so a row of points lies on every ridge and it reads as one straight cut
    var ridge = [], far = opts.depth / opts.slope, step = h / 5;
    var clear = function (list, x, y, r) {
      for (var k = 0; k < list.length; k++) if (Math.abs(list[k][0] - x) < r && Math.abs(list[k][1] - y) < r && Math.hypot(list[k][0] - x, list[k][1] - y) < r) return false;
      return true;
    };
    edged.forEach(function (ring) {
      for (var i = 0; i < ring.length; i++) {
        var a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length], p = ring[i];
        var tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
        if (!inside(edged, p[0] + nx * 0.004, p[1] + ny * 0.004)) { nx = -nx; ny = -ny; }
        for (var s = step; s < far + step; s += step) {
          if (s >= far) {
            // no ridge before the roof levels off: a point on the line where it does
            var fx = p[0] + nx * far, fy = p[1] + ny * far;
            if (edgeDistance(edged, fx, fy) > far - step * 0.05 && clear(ridge, fx, fy, h * 0.45)) ridge.push([fx, fy]);
            break;
          }
          if (edgeDistance(edged, p[0] + nx * s, p[1] + ny * s) > s - step * 0.3) continue;
          var lo = s - step, hi = s;
          for (var k = 0; k < 6; k++) {
            var m = (lo + hi) / 2;
            if (edgeDistance(edged, p[0] + nx * m, p[1] + ny * m) > m - step * 0.05) lo = m; else hi = m;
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
        if (inside(edged, x, y) && edgeDistance(edged, x, y) > h * 0.42 && clear(ridge, x, y, h * 0.5)) { xs.push(x); ys.push(y); boundary.push(false); }
      }
    }
    var tris;
    // two passes: where a triangle spans a narrow part edge to edge, its middle joins as a point,
    // so a finger or a leg still gets a ridge
    for (var pass = 0; pass < 3; pass++) {
      var all = delaunay(xs, ys);
      tris = [];
      var extra = [];
      all.forEach(function (t) {
        var cx = (xs[t[0]] + xs[t[1]] + xs[t[2]]) / 3, cy = (ys[t[0]] + ys[t[1]] + ys[t[2]]) / 3;
        if (!inside(edged, cx, cy)) return;
        for (var e = 0; e < 3; e++) {
          var a = t[e], b = t[(e + 1) % 3], mx = (xs[a] + xs[b]) / 2, my = (ys[a] + ys[b]) / 2;
          if (!inside(edged, mx, my) && edgeDistance(edged, mx, my) > 0.004) return;
        }
        if (boundary[t[0]] && boundary[t[1]] && boundary[t[2]]) {
          // three points of the edge: a sliver along it is dropped (the wall closes it), one across a
          // narrow part gets its middle as a point
          var dc = edgeDistance(edged, cx, cy);
          if (dc < opts.edge * 0.2) return;
          if (pass < 2 && dc > opts.edge * 0.45) extra.push([cx, cy]);
        }
        tris.push(t);
      });
      if (!extra.length) break;
      extra.forEach(function (p) { xs.push(p[0]); ys.push(p[1]); boundary.push(false); });
    }

    // heights: off the edge by its distance, up to `depth`: a hip roof, one plane to each edge of
    // the outline, meeting in a ridge down the middle of every limb
    var rise = function (x, y) {
      var d = edgeDistance(edged, x, y);
      return opts.wall + Math.min(opts.slope * (inside(edged, x, y) ? d : -d), opts.depth);
    };
    var n = xs.length, top = new Float32Array(n), mid = new Float32Array(n), slope = new Float32Array(n * 4);
    // the normals come from the roof itself, read over a step of `bevel`: flat on each plane, and
    // turning across a ridge in a band that wide, so a ridge reads as a cut edge, never a sawtooth
    var bevel = opts.h * 0.9;
    for (var i = 0; i < n; i++) {
      var x = xs[i], y = ys[i];
      top[i] = boundary[i] ? opts.wall : rise(x, y);
      mid[i] = lift(x, y);
      var tx = (rise(x + bevel, y) - rise(x - bevel, y)) / (2 * bevel), ty = (rise(x, y + bevel) - rise(x, y - bevel)) / (2 * bevel);
      var mx = (lift(x + bevel, y) - lift(x - bevel, y)) / (2 * bevel), my = (lift(x, y + bevel) - lift(x, y - bevel)) / (2 * bevel);
      slope.set([mx + tx, my + ty, mx - tx, my - ty], i * 4);
    }
    var pos = [], nor = [];
    var push = function (k, side) {
      pos.push(xs[k], ys[k], mid[k] + side * top[k]);
      var gx = slope[k * 4 + (side > 0 ? 0 : 2)], gy = slope[k * 4 + (side > 0 ? 1 : 3)], l = Math.sqrt(gx * gx + gy * gy + 1);
      nor.push(-side * gx / l, -side * gy / l, side / l);
    };
    var use = {};
    tris.forEach(function (t) {
      push(t[0], 1); push(t[1], 1); push(t[2], 1);
      push(t[0], -1); push(t[2], -1); push(t[1], -1);
      for (var e = 0; e < 3; e++) {
        var a = t[e], b = t[(e + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a;
        use[key] = use[key] ? null : [a, b];
      }
    });
    // the wall: every edge only one triangle owns, front to back, facing out, flat
    var corner = function (k, side, ox, oy) { pos.push(xs[k], ys[k], mid[k] + side * top[k]); nor.push(ox, oy, 0); };
    for (var key in use) {
      var e = use[key];
      if (!e) continue;
      var a = e[0], b = e[1], dx = xs[b] - xs[a], dy = ys[b] - ys[a], l = Math.sqrt(dx * dx + dy * dy) || 1;
      var ox = dy / l, oy = -dx / l;
      corner(a, 1, ox, oy); corner(a, -1, ox, oy); corner(b, 1, ox, oy);
      corner(b, 1, ox, oy); corner(a, -1, ox, oy); corner(b, -1, ox, oy);
    }
    var geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }

  // ── The eye: the Hall's almond and pupil, painted on a fine sheet laid onto both sides of the head ──
  // The sheet follows the head where it turns over its edge, so the eye wraps as the Hall's does.
  function eyePaint(eye, shut) {
    var xs = eye.lid.map(function (q) { return q[0]; }), ys = eye.lid.map(function (q) { return q[1]; });
    var pad = 4, x0 = Math.min.apply(null, xs) - pad, y0 = Math.min.apply(null, ys) - pad;
    var w = Math.max.apply(null, xs) + pad - x0, h = Math.max.apply(null, ys) + pad - y0, k = 512 / w;
    var canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = Math.ceil(h * k);
    var c = canvas.getContext('2d');
    var at = function (q) { return [(q[0] - x0) * k, (q[1] - y0) * k]; };
    var lid = eye.lid.map(at);
    c.beginPath();
    // a smooth closed curve through the lid's points: midpoints joined by quadratics
    for (var i = 0; i <= lid.length; i++) {
      var p = lid[i % lid.length], n = lid[(i + 1) % lid.length], mx = (p[0] + n[0]) / 2, my = (p[1] + n[1]) / 2;
      if (i === 0) c.moveTo(mx, my); else c.quadraticCurveTo(p[0], p[1], mx, my);
    }
    c.closePath();
    if (shut) {
      // shut: the lid's lower line, a thread of light
      c.save(); c.clip();
      c.fillStyle = '#ece7dc';
      var low = lid.slice(5).concat([lid[0]]);
      c.beginPath();
      low.forEach(function (q, j) { if (j) c.lineTo(q[0], q[1] - 3 * k); else c.moveTo(q[0], q[1] - 3 * k); });
      low.slice().reverse().forEach(function (q) { c.lineTo(q[0], q[1]); });
      c.fill();
      c.restore();
    } else {
      c.fillStyle = '#ece7dc'; c.fill();
      c.save(); c.clip();
      var pc = at(eye.pupil);
      c.fillStyle = '#16140f'; c.beginPath(); c.arc(pc[0], pc[1], eye.pupil[2] * k, 0, TAU); c.fill();
      c.restore();
    }
    var texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    return { texture: texture, box: [x0, y0, w, h] };
  }

  // the sheets and paint for one giant's eye, made once: laying a sheet casts a ray per point
  function eyeSheets(headGeometry, eye, toFigure, frame) {
    var open = eyePaint(eye, false), shut = eyePaint(eye, true), box = open.box;
    var caster = new T.Raycaster();
    var surface = new T.Mesh(headGeometry);         // the head in its own frame
    surface.updateMatrixWorld(true);
    var a = toFigure(box[0], box[1] + box[3]), b = toFigure(box[0] + box[2], box[1]);
    var sheets = [1, -1].map(function (side) {
      var sheet = new T.PlaneGeometry(b.x - a.x, b.y - a.y, 64, 24);
      sheet.translate((a.x + b.x) / 2 - frame.x, (a.y + b.y) / 2 - frame.y, 0);
      var p = sheet.attributes.position;
      for (var i = 0; i < p.count; i++) {
        caster.set(new T.Vector3(p.getX(i), p.getY(i), side * 50), new T.Vector3(0, 0, -side));
        var hit = caster.intersectObject(surface, false)[0];
        p.setZ(i, hit ? hit.point.z + side * 0.008 : 0);
      }
      if (side < 0) sheet.setIndex(Array.from(sheet.index.array).reverse());      // faces out on the far side
      sheet.computeVertexNormals();
      return sheet;
    });
    return { sheets: sheets, open: open.texture, shut: shut.texture };
  }

  // one giant's eye: its own material, so each giant blinks on his own
  function eyeOn(made) {
    var material = new T.MeshStandardMaterial({
      map: made.eye.open, alphaTest: 0.5, roughness: 0.42, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    var group = new T.Group();
    made.eye.sheets.forEach(function (sheet) {
      var mesh = new T.Mesh(sheet, material);
      mesh.castShadow = false; mesh.receiveShadow = false;      // just proud of the head: its own shadow would cover it
      group.add(mesh);
    });
    return { group: group, shut: function (closed) { material.map = closed ? made.eye.shut : made.eye.open; } };
  }

  // ── The rig (cast.js): keyed tracks and the idle stir ──────────────────────
  function keyed(keys, p) {
    if (!keys) return 0;
    if (p <= keys[0][0]) return keys[0][1];
    for (var i = 1; i < keys.length; i++) {
      if (p <= keys[i][0]) {
        var a = keys[i - 1], b = keys[i], s = (p - a[0]) / (b[0] - a[0]);
        s = s * s * (3 - 2 * s);
        return a[1] + (b[1] - a[1]) * s;
      }
    }
    return keys[keys.length - 1][1];
  }
  function poseOf(rig, p, t) {
    var gesture = rig.gesture || {}, idle = rig.idle || {}, tracks = gesture.parts || {}, root = gesture.root || {};
    var still = 1 - 0.6 * Math.min(1, p * 3);       // held in his move, he still stirs, but less
    var pose = { parts: {}, lean: keyed(root.lean, p), sink: keyed(root.sink, p) }, name;
    for (name in tracks) pose.parts[name] = keyed(tracks[name], p);
    for (name in idle) {
      var s = Math.sin(TAU * t / idle[name][1] + (idle[name][2] || 0));
      s = Math.sign(s) * Math.pow(Math.abs(s), 0.6);       // a held beat at each end of the swing
      pose.parts[name] = (pose.parts[name] || 0) + still * idle[name][0] * s;
    }
    var shift = rig.shift || [1.2, 5.6, 0.7], w = Math.sin(TAU * t / shift[1]);
    w = Math.sign(w) * Math.pow(Math.abs(w), 0.7) * still;
    pose.lean += shift[0] * w;
    pose.parts.head = (pose.parts.head || 0) - shift[0] * shift[2] * w;
    pose.still = still;
    return pose;
  }

  // ── A giant ────────────────────────────────────────────────────────────────
  var built = {};
  function geometryOf(name) {
    if (built[name]) return built[name];
    var g = ART[name], sculpt = SCULPT[name], m = g.height_m / g.height;
    var footPx = (g.soles[0][0] + g.soles[g.soles.length - 1][1]) / 2 * g.width;
    var toFigure = function (px, pyTop) { return new T.Vector2((px - footPx) * m, (g.height - pyTop) * m); };
    var zoneLift = function (px, py) {
      var z = 0;
      (sculpt.zones || []).forEach(function (zone) {
        var across = smooth((px - zone.x0) / zone.feather + 0.5) * smooth((zone.x1 - px) / zone.feather + 0.5);
        z += zone.z * across * Math.max(0, Math.min(1, (zone.to - py) / (zone.to - zone.from)));     // straight: a leg slants, never bends
      });
      return z;
    };
    var parts = g.parts.map(function (part, index) {
      var opts = sculpt.parts[part.name];
      var pivot = part.parent ? [(part.pivot[0] - footPx) * m, part.pivot[1] * m] : [0, 0];
      var rings = [];
      part.shapes.forEach(function (s) {
        [s.outer].concat(s.holes).forEach(function (flat) {
          var ring = [];
          for (var i = 0; i < flat.length; i += 2) ring.push([(flat[i] - footPx) * m - pivot[0], flat[i + 1] * m - pivot[1]]);
          rings.push(ring);
        });
      });
      var lift = part.name === 'body'
        ? function (x, y) { return zoneLift((x + pivot[0]) / m + footPx, (y + pivot[1]) / m); }
        : function () { return 0; };
      return { name: part.name, parent: part.parent, pivot: pivot, z: opts.z || 0, geometry: inflate(rings, opts, lift, 7 + index * 131) };
    });
    built[name] = { parts: parts, toFigure: toFigure, m: m, sculpt: sculpt };
    return built[name];
  }

  function create(name) {
    var made = geometryOf(name), sculpt = made.sculpt, mats = sharedMaterials();
    var object = new T.Group();           // feet on y = 0, facing +z
    object.name = 'giant-' + name;
    var root = new T.Group();             // leans, sinks, breathes and turns about the feet
    root.matrixAutoUpdate = false;
    object.add(root);
    var nodes = {};
    made.parts.forEach(function (part) {
      var node = new T.Group(), up = part.parent ? made.parts.filter(function (q) { return q.name === part.parent; })[0] : null;
      node.position.set(part.pivot[0] - (up ? up.pivot[0] : 0), part.pivot[1] - (up ? up.pivot[1] : 0), part.z);
      var mesh = new T.Mesh(part.geometry, mats.body);
      mesh.castShadow = true; mesh.receiveShadow = true;
      node.add(mesh);
      (up ? nodes[up.name] : root).add(node);
      nodes[part.name] = node;
    });

    var eye = null;
    if (sculpt.eye) {
      var host = made.parts.filter(function (q) { return q.name === sculpt.eye.part; })[0];
      made.eye = made.eye || eyeSheets(host.geometry, sculpt.eye, made.toFigure, { x: host.pivot[0], y: host.pivot[1], m: made.m });
      eye = eyeOn(made);
      nodes[host.name].add(eye.group);
    }

    object.updateMatrixWorld(true);
    var box = new T.Box3().setFromObject(object);
    var rig = sculpt.rig, last = 0, blinkUntil = -1;

    function update(t, move) {
      var p = Math.max(0, Math.min(1, move || 0));
      var pose = poseOf(rig, p, t);
      for (var n in nodes) if (n !== 'body') nodes[n].rotation.z = (pose.parts[n] || 0) * DEG;
      // the one eye: shut for about 120 ms now and then, and once on the pinch's own beat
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
    ready: function (name) { return !!SCULPT[name] && !!ART[name]; },
    create: function (name) {
      if (!this.ready(name)) throw new Error('SightlineFigures: ' + name + ' is not built yet');
      return create(name);
    },
    // the Hall outline a giant is cut from, with its soles: preview.html sets the Hall front beside him
    hallArt: function (name) { return ART[name]; }
  };
})();

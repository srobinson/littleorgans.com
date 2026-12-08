// Sightline figures: the Delaunay triangulation of a giant's points, so his file need not carry
// his triangles (bake.cjs keeps only which of these he uses). The same code runs in the bake and
// in the page, on whole millimetres, where every orientation test is exact: both get the same
// triangles. Ported by tm/frontend (claude-opus-5-5) from Delaunator 5.1.0:
//
//   ISC License. Copyright (c) 2026, Mapbox. Permission to use, copy, modify, and/or distribute
//   this software for any purpose with or without fee is hereby granted, provided that the above
//   copyright notice and this permission notice appear in all copies. THE SOFTWARE IS PROVIDED
//   "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL
//   IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
//   ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING
//   FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
//   TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
//
// Changes: triangles only (no hull or half edges kept for the caller), and orient2d as the plain
// determinant, which is exact for whole millimetres (robust-predicates gives the same value there).
(function () {
  'use strict';

  var EPSILON = Math.pow(2, -52);
  var EDGE_STACK = new Uint32Array(512);

  function orient2d(ax, ay, bx, by, cx, cy) { return (ay - cy) * (bx - cx) - (ax - cx) * (by - cy); }
  function pseudoAngle(dx, dy) { var p = dx / (Math.abs(dx) + Math.abs(dy)); return (dy > 0 ? 3 - p : 1 + p) / 4; }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function inCircle(ax, ay, bx, by, cx, cy, px, py) {
    var dx = ax - px, dy = ay - py, ex = bx - px, ey = by - py, fx = cx - px, fy = cy - py;
    var ap = dx * dx + dy * dy, bp = ex * ex + ey * ey, cp = fx * fx + fy * fy;
    return dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) < 0;
  }
  function circumradius(ax, ay, bx, by, cx, cy) {
    var dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
    var bl = dx * dx + dy * dy, cl = ex * ex + ey * ey, d = 0.5 / (dx * ey - dy * ex);
    var x = (ey * bl - dy * cl) * d, y = (dx * cl - ex * bl) * d;
    return x * x + y * y;
  }
  function circumcenter(ax, ay, bx, by, cx, cy) {
    var dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
    var bl = dx * dx + dy * dy, cl = ex * ex + ey * ey, d = 0.5 / (dx * ey - dy * ex);
    return { x: ax + (ey * bl - dy * cl) * d, y: ay + (dx * cl - ex * bl) * d };
  }
  function swap(arr, i, j) { var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
  function quicksort(ids, dists, left, right) {
    var i, j, temp, tempDist;
    if (right - left <= 20) {
      for (i = left + 1; i <= right; i++) {
        temp = ids[i]; tempDist = dists[temp]; j = i - 1;
        while (j >= left && dists[ids[j]] > tempDist) ids[j + 1] = ids[j--];
        ids[j + 1] = temp;
      }
    } else {
      var median = (left + right) >> 1;
      i = left + 1; j = right;
      swap(ids, median, i);
      if (dists[ids[left]] > dists[ids[right]]) swap(ids, left, right);
      if (dists[ids[i]] > dists[ids[right]]) swap(ids, i, right);
      if (dists[ids[left]] > dists[ids[i]]) swap(ids, left, i);
      temp = ids[i]; tempDist = dists[temp];
      for (;;) {
        do i++; while (dists[ids[i]] < tempDist);
        do j--; while (dists[ids[j]] > tempDist);
        if (j < i) break;
        swap(ids, i, j);
      }
      ids[left + 1] = ids[j];
      ids[j] = temp;
      if (right - i + 1 >= j - left) { quicksort(ids, dists, i, right); quicksort(ids, dists, left, j - 1); }
      else { quicksort(ids, dists, left, j - 1); quicksort(ids, dists, i, right); }
    }
  }

  // coords: [x0, y0, x1, y1, ...]; returns the triangles as point indices, counter-clockwise
  function triangulate(coords) {
    var n = coords.length >> 1;
    var maxTriangles = Math.max(2 * n - 5, 0);
    var triangles = new Uint32Array(maxTriangles * 3), halfedges = new Int32Array(maxTriangles * 3);
    var hashSize = Math.ceil(Math.sqrt(n));
    var hullPrev = new Uint32Array(n), hullNext = new Uint32Array(n), hullTri = new Uint32Array(n), hullHash = new Int32Array(hashSize);
    var ids = new Uint32Array(n), dists = new Float64Array(n);
    var trianglesLen = 0, cx0 = 0, cy0 = 0, hullStart = 0;

    function hashKey(x, y) { return Math.floor(pseudoAngle(x - cx0, y - cy0) * hashSize) % hashSize; }
    function link(a, b) { halfedges[a] = b; if (b !== -1) halfedges[b] = a; }
    function addTriangle(i0, i1, i2, a, b, c) {
      var t = trianglesLen;
      triangles[t] = i0; triangles[t + 1] = i1; triangles[t + 2] = i2;
      link(t, a); link(t + 1, b); link(t + 2, c);
      trianglesLen += 3;
      return t;
    }
    function legalize(a) {
      var i = 0, ar = 0;
      for (;;) {
        var b = halfedges[a];
        var a0 = a - a % 3;
        ar = a0 + (a + 2) % 3;
        if (b === -1) {
          if (i === 0) break;
          a = EDGE_STACK[--i];
          continue;
        }
        var b0 = b - b % 3, al = a0 + (a + 1) % 3, bl = b0 + (b + 2) % 3;
        var p0 = triangles[ar], pr = triangles[a], pl = triangles[al], p1 = triangles[bl];
        var illegal = inCircle(coords[2 * p0], coords[2 * p0 + 1], coords[2 * pr], coords[2 * pr + 1],
          coords[2 * pl], coords[2 * pl + 1], coords[2 * p1], coords[2 * p1 + 1]);
        if (illegal) {
          triangles[a] = p1;
          triangles[b] = p0;
          var hbl = halfedges[bl];
          if (hbl === -1) {
            var e = hullStart;
            do {
              if (hullTri[e] === bl) { hullTri[e] = a; break; }
              e = hullPrev[e];
            } while (e !== hullStart);
          }
          link(a, hbl);
          link(b, halfedges[ar]);
          link(ar, bl);
          var br = b0 + (b + 1) % 3;
          if (i < EDGE_STACK.length) EDGE_STACK[i++] = br;
        } else {
          if (i === 0) break;
          a = EDGE_STACK[--i];
        }
      }
      return ar;
    }

    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, i, d, minDist;
    for (i = 0; i < n; i++) {
      var px = coords[2 * i], py = coords[2 * i + 1];
      if (px < minX) minX = px; if (py < minY) minY = py;
      if (px > maxX) maxX = px; if (py > maxY) maxY = py;
      ids[i] = i;
    }
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, i0 = 0, i1 = 0, i2 = 0;
    for (i = 0, minDist = Infinity; i < n; i++) {
      d = dist(cx, cy, coords[2 * i], coords[2 * i + 1]);
      if (d < minDist) { i0 = i; minDist = d; }
    }
    var i0x = coords[2 * i0], i0y = coords[2 * i0 + 1];
    for (i = 0, minDist = Infinity; i < n; i++) {
      if (i === i0) continue;
      d = dist(i0x, i0y, coords[2 * i], coords[2 * i + 1]);
      if (d < minDist && d > 0) { i1 = i; minDist = d; }
    }
    var i1x = coords[2 * i1], i1y = coords[2 * i1 + 1], minRadius = Infinity;
    for (i = 0; i < n; i++) {
      if (i === i0 || i === i1) continue;
      var r = circumradius(i0x, i0y, i1x, i1y, coords[2 * i], coords[2 * i + 1]);
      if (r < minRadius) { i2 = i; minRadius = r; }
    }
    var i2x = coords[2 * i2], i2y = coords[2 * i2 + 1];
    if (minRadius === Infinity) return new Uint32Array(0);   // all in a line: no triangles
    if (orient2d(i0x, i0y, i1x, i1y, i2x, i2y) < 0) {
      var ti = i1, tx = i1x, ty = i1y;
      i1 = i2; i1x = i2x; i1y = i2y;
      i2 = ti; i2x = tx; i2y = ty;
    }
    var center = circumcenter(i0x, i0y, i1x, i1y, i2x, i2y);
    cx0 = center.x; cy0 = center.y;
    for (i = 0; i < n; i++) dists[i] = dist(coords[2 * i], coords[2 * i + 1], center.x, center.y);
    quicksort(ids, dists, 0, n - 1);

    hullStart = i0;
    hullNext[i0] = hullPrev[i2] = i1;
    hullNext[i1] = hullPrev[i0] = i2;
    hullNext[i2] = hullPrev[i1] = i0;
    hullTri[i0] = 0; hullTri[i1] = 1; hullTri[i2] = 2;
    hullHash.fill(-1);
    hullHash[hashKey(i0x, i0y)] = i0;
    hullHash[hashKey(i1x, i1y)] = i1;
    hullHash[hashKey(i2x, i2y)] = i2;
    addTriangle(i0, i1, i2, -1, -1, -1);

    for (var k = 0, xp = 0, yp = 0; k < ids.length; k++) {
      i = ids[k];
      var x = coords[2 * i], y = coords[2 * i + 1];
      if (k > 0 && Math.abs(x - xp) <= EPSILON && Math.abs(y - yp) <= EPSILON) continue;
      xp = x; yp = y;
      if (i === i0 || i === i1 || i === i2) continue;
      var start = 0, j, key, q;
      for (j = 0, key = hashKey(x, y); j < hashSize; j++) {
        start = hullHash[(key + j) % hashSize];
        if (start !== -1 && start !== hullNext[start]) break;
      }
      start = hullPrev[start];
      var e = start;
      while (q = hullNext[e], orient2d(x, y, coords[2 * e], coords[2 * e + 1], coords[2 * q], coords[2 * q + 1]) >= 0) {
        e = q;
        if (e === start) { e = -1; break; }
      }
      if (e === -1) continue;
      var t = addTriangle(e, i, hullNext[e], -1, -1, hullTri[e]);
      hullTri[i] = legalize(t + 2);
      hullTri[e] = t;
      var nn = hullNext[e];
      while (q = hullNext[nn], orient2d(x, y, coords[2 * nn], coords[2 * nn + 1], coords[2 * q], coords[2 * q + 1]) < 0) {
        t = addTriangle(nn, i, q, hullTri[i], -1, hullTri[nn]);
        hullTri[i] = legalize(t + 2);
        hullNext[nn] = nn;
        nn = q;
      }
      if (e === start) {
        while (q = hullPrev[e], orient2d(x, y, coords[2 * q], coords[2 * q + 1], coords[2 * e], coords[2 * e + 1]) < 0) {
          t = addTriangle(q, i, e, -1, hullTri[e], hullTri[q]);
          legalize(t + 2);
          hullTri[q] = t;
          hullNext[e] = e;
          e = q;
        }
      }
      hullStart = hullPrev[i] = e;
      hullNext[e] = hullPrev[nn] = i;
      hullNext[i] = nn;
      hullHash[hashKey(x, y)] = i;
      hullHash[hashKey(coords[2 * e], coords[2 * e + 1])] = e;
    }
    return triangles.subarray(0, trianglesLen);
  }

  window.SightlineDelaunay = triangulate;
})();

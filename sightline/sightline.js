// Sightline: the littleorgans.com home as a prototype (home-alive ideas-b, section 2).
// Written by tm/frontend (claude-opus-5-5).
//
// The page lands as the live home: its logo and door line, Kern as one flat
// shape on the paper. On load the picture turns out to be a deep hall: the
// lens moves a fraction across, the room arrives in colour round him. The
// scroll then walks the lens sideways past the four bays, each giant doing
// his one move at his stop, pulls back to the four as one unit on one floor,
// and lets go to the thesis. One clock drives everything, so
// `window.sightline.tick` can step a capture exactly as it plays.

(function () {
  'use strict';

  var H = window.SightlineHall;
  var P = H.DIM.pitch;
  var BAYS = H.BAYS;
  var N = BAYS.length;

  // ── Lenses ──────────────────────────────────────────────────────────────
  // x, y (eye), z in metres; fov vertical degrees; horizon: the eye line's place down the frame.
  var FIRST = { x: 2.0, y: 1.6, z: 20.4, fov: 42, horizon: 0.885 };       // the flat picture: Kern full height, as the home's figure stands
  var stop = function (k, side) { return { x: k * P + side, y: 1.5, z: 25.5, fov: 42, horizon: 0.74 }; };
  var UNIT = { x: 1.5 * P, y: 2.2, z: 74, fov: 40, horizon: 0.58 };
  var UNIT_END = { x: 1.5 * P + 0.6, y: 2.4, z: 70, fov: 40, horizon: 0.58 };

  // The path, by scroll in screens: a slow drift through each stop, an eased truck between them.
  var PATH = [
    { s: 0, lens: stop(0, 1.4) },
    { s: 0.9, lens: stop(0, 4.2), ease: 'drift' },
    { s: 1.6, lens: stop(1, -2.4), ease: 'truck' },
    { s: 2.5, lens: stop(1, 1.2), ease: 'drift' },
    { s: 3.2, lens: stop(2, -1.4), ease: 'truck' },
    { s: 4.1, lens: stop(2, 2.2), ease: 'drift' },
    { s: 4.8, lens: stop(3, -2.6), ease: 'truck' },
    { s: 5.7, lens: stop(3, 1.0), ease: 'drift' },
    { s: 6.9, lens: UNIT, ease: 'pull' },
    { s: 7.6, lens: UNIT_END, ease: 'drift' }
  ];
  var END = PATH[PATH.length - 1].s;
  var STOPS = [[0, 0.9], [1.6, 2.5], [3.2, 4.1], [4.8, 5.7]];   // scroll ranges where a giant has the lens
  var UNIT_FROM = 6.2;                                          // the four begin to share the frame

  var BEAT = {
    turnWait: 600,      // ms after the first frame before the turn: the home reads first
    turn: 1900,         // ms: flat picture to deep hall
    move: 1500,         // ms: a giant's move, rest to held
    release: 1100,      // ms: back to rest once the lens has gone
    stagger: 380,       // ms between the four in the unit
    scroll: 0.16        // s: the lens follows the scroll this softly
  };
  var DRIFT = { x: 0.9, y: 0.45, idleX: 0.35, idleY: 0.14, follow: 0.05 };   // metres the lens drifts with the hand, and by itself

  // Labels: where each name sits in its bay at the stop (metres from the bay centre), and under the bay in the unit.
  var TAG_AT = [
    { x: -8.6, y: 7.2, z: 2 },
    { x: -8.8, y: 6.6, z: 2 },
    { x: -8.8, y: 6.6, z: 2 },
    { x: -8.6, y: 7.2, z: 2 }
  ];
  var TAG_UNIT = { z: 2.5, below: 30 };   // x from the plinth front, height from a floor point nearer the lens

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var EASE = {
    drift: function (t) { return t; },
    truck: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    pull: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  };

  function mix(a, b, t) {
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), fov: lerp(a.fov, b.fov, t), horizon: lerp(a.horizon, b.horizon, t) };
  }

  function lensAt(s) {
    if (s <= PATH[0].s) return PATH[0].lens;
    for (var i = 1; i < PATH.length; i++) {
      var a = PATH[i - 1], b = PATH[i];
      if (s <= b.s) return mix(a.lens, b.lens, EASE[b.ease]((s - a.s) / (b.s - a.s)));
    }
    // past the end the lens keeps drifting back a little as the thesis rises
    var last = PATH[PATH.length - 1].lens, over = s - END;
    return { x: last.x, y: last.y + over * 0.8, z: last.z + over * 4, fov: last.fov, horizon: last.horizon };
  }

  // ── Page ────────────────────────────────────────────────────────────────
  var root = document.documentElement;
  var el = {
    stage: document.getElementById('stage'), show: document.getElementById('show'),
    top: document.getElementById('top'), tags: document.getElementById('tags')
  };
  // the stage holds the unit while the thesis rises over its floor (sightline.css .words), then both go up together
  var RISE = 0.6;
  el.show.style.height = ((END + 1 + RISE) * 100).toFixed(0) + 'vh';
  document.querySelector('main').style.marginTop = (-RISE * 100) + 'vh';

  function tag(b, unit) {
    var d = document.createElement('div');
    d.className = 'tag' + (unit ? ' is-unit' : '');
    d.style.setProperty('--hue', b.hue);
    d.innerHTML = '<p class="tag-name"></p><p class="tag-role"></p>';
    d.firstChild.textContent = b.name;
    d.lastChild.textContent = b.role + ' ';
    var p = document.createElement('span');
    p.textContent = 'proposed';
    d.lastChild.appendChild(p);
    d.style.opacity = 0;
    el.tags.appendChild(d);
    return d;
  }
  var tags = BAYS.map(function (b) { return { stop: tag(b, false), unit: tag(b, true) }; });

  var geo = { W: 1, H: 1 };
  function measure() {
    geo.W = window.innerWidth;
    geo.H = window.innerHeight;
    H.resize(geo.W, geo.H, Math.min(1.5, window.devicePixelRatio || 1));
  }

  // ── Clock ───────────────────────────────────────────────────────────────
  var clock = { t: 0, last: 0, manual: /[?&]capture\b/.test(window.location.search) };   // ?capture: the clock waits for window.sightline.tick
  var state = { started: -1, s: 0, turn: 0, unitAt: -1, moves: BAYS.map(function () { return { v: 0, at: 0, target: 0 }; }) };
  var pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  var hold = /[?&]hold\b/.test(window.location.search);

  function scrollScreens() { return window.scrollY / geo.H; }

  function tick(dt) {
    clock.t += dt;
    var now = clock.t, sec = now / 1000;
    // the giants are built while the first view holds, one a frame, Kern before the first; the turn waits for them
    if (state.started < 0) {
      if (H.adoptNext()) return H.render(firstView(now));
      state.started = now;
    }

    // the scroll, followed softly
    var target = scrollScreens();
    state.s += (target - state.s) * (1 - Math.exp(-(dt / 1000) / BEAT.scroll));
    var s = state.s;

    // the turn: flat picture to deep hall, once, on load
    var since = now - state.started - BEAT.turnWait;
    state.turn = hold ? 0 : clamp(since / BEAT.turn, 0, 1);
    var turn = EASE.truck(state.turn);

    // the lens
    var lens = mix(FIRST, lensAt(s), turn);
    var ease = 1 - Math.pow(1 - DRIFT.follow, dt / 16.667);
    pointer.x = lerp(pointer.x, pointer.tx, ease);
    pointer.y = lerp(pointer.y, pointer.ty, ease);
    var live = turn;   // the first picture holds still; once deep, the room answers the hand and breathes
    lens.x += live * (pointer.x * DRIFT.x * 2 + DRIFT.idleX * Math.sin(sec * 0.21) + 0.12 * Math.sin(sec * 0.53));
    lens.y = Math.max(0.4, lens.y + live * (-pointer.y * DRIFT.y * 2 + DRIFT.idleY * Math.sin(sec * 0.17 + 1)));

    // the moves: each giant at his stop; all four, left to right, in the unit
    var unit = s >= UNIT_FROM - 0.25;
    if (unit && state.unitAt < 0) state.unitAt = now;
    if (!unit) state.unitAt = -1;
    var moves = state.moves.map(function (m, k) {
      var at = STOPS[k];
      var want = state.turn >= 1 && (unit ? now - state.unitAt >= k * BEAT.stagger : s >= at[0] - 0.12 && s <= at[1] + 0.3) ? 1 : 0;
      m.v = clamp(m.v + (want ? dt / BEAT.move : -dt / BEAT.release), 0, 1);
      return smooth(m.v);
    });

    H.render({ x: lens.x, y: lens.y, z: lens.z, fov: lens.fov, horizon: lens.horizon, reveal: hold ? 0 : smooth(state.turn * 1.15), t: sec, moves: moves });

    // the first view's words: ink on the paper, paper on the room, then away as the walk begins
    var onRoom = state.turn >= 0.36 ? 1 : 0;   // the brand's two colours only: ink on paper, then paper once the room is behind them
    el.top.style.setProperty('--on-room', onRoom.toFixed(3));
    el.top.style.opacity = (1 - smooth((s - 0.08) / 0.4)).toFixed(3);
    el.top.style.visibility = s > 0.5 ? 'hidden' : 'visible';

    placeTags(s, lens);
  }

  function firstView(now) {
    return { x: FIRST.x, y: FIRST.y, z: FIRST.z, fov: FIRST.fov, horizon: FIRST.horizon, reveal: 0, t: now / 1000, moves: [0, 0, 0, 0] };
  }

  function placeTags(s, lens) {
    var u = smooth((s - UNIT_FROM) / 0.6);
    var after = smooth((state.turn - 0.7) / 0.3);
    var walk = 1 - smooth((s - STOPS[N - 1][1] - 0.05) / 0.3);   // the stop names go as the lens pulls back
    BAYS.forEach(function (b, k) {
      var x = k * P;
      // at his stop: the name in the open space beside him, shown while the lens is near
      var near = 1 - smooth((Math.abs(lens.x - x - 1.2) - 5) / 4);
      var a = TAG_AT[k], p = H.project(x + a.x, a.y, a.z);
      var o = near * after * walk * smooth((p.x - 24) / 90) * smooth((geo.W - 260 - p.x) / 90);   // gone before an edge cuts it
      place(tags[k].stop, p, o, false);
      // in the unit: under his bay
      var q = H.project(x, 0, TAG_UNIT.z);
      q.y = H.project(x, 0, TAG_UNIT.below).y;
      place(tags[k].unit, q, u, true);
    });
  }

  function place(node, p, o, centre) {
    node.style.opacity = o.toFixed(3);
    node.style.visibility = o < 0.01 || p.behind ? 'hidden' : 'visible';
    if (o < 0.01) return;
    node.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)' + (centre ? ' translateX(-50%)' : ' translateY(-100%)');
  }

  var raf = 0;
  function frame(ts) {
    raf = window.requestAnimationFrame(frame);
    if (clock.manual) { clock.last = ts; return; }
    var dt = clamp(ts - clock.last, 0, 100);
    clock.last = ts;
    tick(dt);
  }

  window.addEventListener('pointermove', function (e) {
    pointer.tx = e.clientX / geo.W - 0.5;
    pointer.ty = e.clientY / geo.H - 0.5;
  }, { passive: true });
  root.addEventListener('pointerleave', function () { pointer.tx = pointer.ty = 0; });
  window.addEventListener('resize', measure);

  // ── Start ───────────────────────────────────────────────────────────────
  function start() {
    H.init(el.stage);
    measure();
    H.adoptNext();   // Kern, for the first picture
    state.s = scrollScreens();
    clock.last = performance.now();
    raf = window.requestAnimationFrame(frame);
  }

  // For captures: own the clock and step it, read the state.
  window.sightline = {
    capture: function (on) { clock.manual = on !== false; },
    tick: function (dt, times) { for (var i = 0; i < (times || 1); i++) tick(dt); return clock.t; },
    settle: function () { state.s = scrollScreens(); },
    pointer: function (x, y, now) { pointer.tx = x; pointer.ty = y; if (now) { pointer.x = x; pointer.y = y; } },
    state: function () {
      return { time: clock.t, s: state.s, turn: state.turn, moves: state.moves.map(function (m) { return m.v; }), giants: H.giants(), end: END };
    },
    PATH: PATH, STOPS: STOPS
  };

  document.fonts.ready.then(start);
})();

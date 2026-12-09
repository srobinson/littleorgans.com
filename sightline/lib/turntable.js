// Sightline: the stage's sequence and window.SightlineStage (contract-r2.md).
// Written by tm/frontend (claude-opus-5-5).
//
// The opening shot is round 1's first view: Kern as one flat shape on the paper. On play() the
// picture turns into the lit hall round him (the reveal: the flat figure turns solid as the lens
// swings round him, his rim light cracks on, his bay and the hall come up round him, out of the
// paper, and a burst of dust flies off him; with
// play({ lead }) it holds its first frame that long first, the whole pipeline already drawing; with
// play({ ms }) it plays in that long, its dust paced with it);
// then the turntable plays by itself: each giant holds
// the front and does his one move, then the wall turns, his back goes and the next comes round in
// his colour. Kern, Quoin, Heft, Ply; then a spin once round through all four, back to Kern, and
// round again; a giant not yet loaded is passed over. turn(dir)
// turns it by hand instead, one giant on or back, from then on (the page's arrow keys). exit()
// sends the hall back and away into the paper until it is gone, and resolves then, so the page
// comes in only after; exit(ms) takes that long (the skip runs it faster; 0 stops the stage at once). One clock drives it all, so tick(ms) steps a capture exactly as it plays.

(function () {
  'use strict';

  var H = window.SightlineHall;
  var F = window.SightlineFigures;
  var ORDER = ['kern', 'quoin', 'heft', 'ply'];

  // ── Lenses ──────────────────────────────────────────────────────────────
  // x, y (eye), z in metres; fov vertical degrees; horizon: the eye line's place down the frame.
  // box: the giant through the lens, his move, the reveal's swing and the lens's idle drift in it,
  // as [left, top, right, bottom] in screen heights from the frame's centre line (x) and the eye
  // line (y); measured in round 10 (any screen: the field of view is vertical). fit() reads it.
  var FIRST = { x: 2.0, y: 1.6, z: 20.4, fov: 42, horizon: 0.885, box: [-0.25, -0.875, 0.225, 0.033] };   // round 1's flat picture: Kern full height, as the home's figure stands
  var LENS = {
    kern: { x: 1.4, y: 1.5, z: 25.5, fov: 42, horizon: 0.74, box: [-0.195, -0.738, 0.235, 0.03] },
    quoin: { x: 0.9, y: 1.5, z: 23.5, fov: 42, horizon: 0.74, box: [-0.26, -0.53, 0.3, 0.03] },
    heft: { x: 0.6, y: 1.5, z: 22.5, fov: 42, horizon: 0.74, box: [-0.305, -0.475, 0.31, 0.03] },
    ply: { x: 1.0, y: 1.5, z: 24.5, fov: 42, horizon: 0.74, box: [-0.17, -0.62, 0.185, 0.025] }
  };
  var KERN_PLANE = { x0: -1.92, x1: 5.19, h: 13.99 };   // Kern's outline from his feet, metres, until his file is here

  var BEAT = {
    hold: 2400,     // ms a giant holds the front
    turn: 800,      // ms the wall takes to whip the next round (hall.js MB.whip blurs it)
    moveAt: 150,    // ms into his hold his move begins
    move: 1500,     // ms: his move, rest to held
    release: 1100   // ms: back to rest as he turns away
  };
  // Between rounds, by itself: once the last giant has held the front, the wall spins once round
  // through all four without stopping (hall.js MB.spin streaks it) and lands on the first. ramp:
  // the fraction of it at either end it takes to get up to speed and to settle.
  var SPIN = { ms: 700, ramp: 0.3 };
  // The reveal, as fractions of its time from play() (after its lead, play({ lead }) ms of its first frame)
  var REVEAL = {
    ms: 650,
    swing: 18,               // degrees the lens swings round him and back, quickly out, settling home
    dolly: 0.12,             // from here the lens draws back to the turntable's first framing
    flat: [0.2, 0.55],       // he goes from flat ink to lit
    rim: [0.14, 0.19, 1],    // his rim light cracks on, then dies back to the room's own by the end
    open: [0.1, 0.95],       // the hall comes up out of the paper round him, evenly: his bay first, the walls last
    flash: [0.15, 0.32, 0.85], // the room's light overshoots as it comes up, then settles
    burst: 0.5               // the dust bursts off him as the room's light reaches it, and flies on into the turntable's first beat
  };
  var DRIFT = { x: 0.9, y: 0.45, idleX: 0.35, wobble: 0.12, idleY: 0.14, follow: 0.05 };   // metres the lens drifts with the hand, and by itself (idleX and a faster wobble across)
  var FALL = { back: 46, up: 7, horizon: 0.16 };                               // the exit: metres the lens draws back and up as the paper closes in

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var inOut = function (t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  var span = function (t, a, b) { return clamp((t - a) / (b - a), 0, 1); };
  // up to speed over `ramp` of the time (its speed a smoothstep), on at that speed, and down to rest
  // over the last `ramp`: most of it at full speed, landing with no speed left
  var cruise = function (t, ramp) {
    t = clamp(t, 0, 1);
    var top = 1 / (1 - ramp), rise = function (x) { return x * x * x - x * x * x * x / 2; };
    if (t < ramp) return top * ramp * rise(t / ramp);
    if (t > 1 - ramp) return 1 - top * ramp * rise((1 - t) / ramp);
    return top * (ramp / 2 + t - ramp);
  };
  function mix(a, b, t) {
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), fov: lerp(a.fov, b.fov, t), horizon: lerp(a.horizon, b.horizon, t), shift: lerp(a.shift || 0, b.shift || 0, t) };
  }

  // ── Fitting the lenses to the page's clear area ─────────────────────────
  // The page says what part of the window the giant must stay inside (clear(), CSS px: under a
  // header that spans the window, above the skip link's words). A lens whose box overruns it
  // widens (its field of view opened by 1 / s) and shifts (a shift lens, as `horizon` is: the
  // picture panned, the perspective never changed) until the box is inside, as near the lens's own
  // framing as fits. A lens inside it already is used untouched, so a wide screen draws as before.
  // The turntable's lenses drift across by themselves (DRIFT.idleX and wobble, never the opening
  // shot's), so their boxes are widened by as far as that carries the giant.
  var area = null;                        // the clear area, or null: every lens as it is
  var fitted = { first: FIRST, lens: LENS };

  function nearestZero(lo, hi) { return lo > 0 ? lo : hi < 0 ? hi : 0; }

  // the lens's box, widened by its drift where it drifts
  function boxOf(lens, drifts) {
    var b = lens.box;
    if (!drifts) return b;
    var reach = (DRIFT.idleX + DRIFT.wobble) / ((lens.z - H.DIM.standZ) * 2 * Math.tan(lens.fov * Math.PI / 360));
    return [b[0] - reach, b[1], b[2] + reach, b[3]];
  }

  // the zoom (s) that fits box b inside the area
  function scaleOf(b) {
    var h = geo.H;
    return Math.min(1, (area.right - area.left) / ((b[2] - b[0]) * h), (area.bottom - area.top) / ((b[3] - b[1]) * h));
  }

  // the range of vertical shifts (px) that keep box b inside the area at zoom s
  function rise(lens, b, s) {
    var h = geo.H;
    return [area.top - lens.horizon * h - s * b[1] * h, area.bottom - lens.horizon * h - s * b[3] * h];
  }

  // shared: { s, py } every turntable lens takes, so the floor stands at one place for all four
  function fit(lens, drifts, shared) {
    if (!area) return lens;
    var w = geo.W, h = geo.H, b = boxOf(lens, drifts);
    var s = shared ? shared.s : scaleOf(b);
    var px = nearestZero(area.left - w / 2 - s * b[0] * h, area.right - w / 2 - s * b[2] * h);
    var py = shared ? shared.py : nearestZero.apply(null, rise(lens, b, s));
    if (s === 1 && px === 0 && py === 0) return lens;
    return {
      x: lens.x, y: lens.y, z: lens.z, box: lens.box,
      fov: Math.atan(Math.tan(lens.fov * Math.PI / 360) / s) * 360 / Math.PI,
      horizon: lens.horizon + py / h, shift: px / w
    };
  }

  // One floor for the four giants (as on a wide screen, where no lens is touched): the zoom the
  // most cramped giant needs, and the one vertical shift that keeps every giant inside at it.
  // Each giant still pans sideways on his own; that never moves the floor.
  function sharedFit() {
    if (!area) return null;
    var names = Object.keys(LENS), boxes = {};
    names.forEach(function (n) { boxes[n] = boxOf(LENS[n], true); });
    var s = Math.min.apply(null, names.map(function (n) { return scaleOf(boxes[n]); }));
    var lo = -Infinity, hi = Infinity;
    names.forEach(function (n) { var r = rise(LENS[n], boxes[n], s); lo = Math.max(lo, r[0]); hi = Math.min(hi, r[1]); });
    return { s: s, py: lo > hi ? lo : nearestZero(lo, hi) };
  }

  function refit() {
    fitted.first = fit(FIRST);
    fitted.lens = {};
    var shared = sharedFit();
    Object.keys(LENS).forEach(function (name) { fitted.lens[name] = fit(LENS[name], true, shared); });
  }

  // ── State ───────────────────────────────────────────────────────────────
  var clock = { t: 0, last: 0, manual: /[?&]capture\b/.test(window.location.search) };   // ?capture: the clock waits for tick(ms)
  var state = {
    up: false, phase: 'opening',          // opening → reveal → turntable; fall once exit() is called
    playAt: -1, lead: 0,                  // the reveal: when play() was called, ms of its first frame first,
    ms: REVEAL.ms,                        // and its length
    cycle: 0, cycleAt: 0,                 // the turntable: which turn, and when its hold began;
    turnAt: -1, dir: 1,                   // when the wall began to turn (-1 at rest), and which way;
    halves: 1, turnMs: 0,                 // how far (half turns: 2 is the spin), how long;
    leaving: '', landing: '', swapped: false,   // who it turns from and to; the spin's faces changed at its half way
    manual: false, queued: 0,             // by hand only, after the first turn(); a turn asked for while one is on
    names: ['kern', ''],                  // the giant facing out from each face of the wall
    moves: [{ v: 0 }, { v: 0 }],
    fallAt: -1, fallMs: 0, fallDone: null, ready: false, said: ''
  };
  var loaded = {};
  var pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  var geo = { W: 1, H: 1 };

  function emit(type, detail) { window.dispatchEvent(new CustomEvent(type, { detail: detail })); }

  // the next loaded giant on from name (dir 1) or back from it (-1); himself when he is the only one
  function after(name, dir) {
    var i = ORDER.indexOf(name), n = ORDER.length;
    for (var k = 1; k <= n; k++) {
      var next = ORDER[((i + k * dir) % n + n) % n];
      if (loaded[next]) return next;
    }
    return name;
  }

  // the wall's face out front in cycle c, which turning back takes below 0
  function face(c) { return (c % 2 + 2) % 2; }

  // the wall sets off from at: dir 1 on or -1 back, halves half turns (1 the whip, 2 the spin), to landing
  function begin(at, dir, halves, landing) {
    state.turnAt = at;
    state.dir = dir;
    state.halves = halves;
    state.turnMs = halves === 2 ? SPIN.ms : BEAT.turn;
    state.leaving = state.names[face(state.cycle)];
    state.landing = landing;
    state.swapped = false;
  }

  // the giants the spin from `leaving` carries: the first, who it lands on, then the two it passes
  function spinCast(leaving) {
    var first = after(leaving, 1), second = after(first, 1);
    return [first, second, after(second, 1)];
  }

  // a turn by hand from at: the giant on (dir 1) or back (-1) seated behind, then the same whip
  function byHand(at, dir) {
    var front = face(state.cycle), name = after(state.names[front], dir);
    if (name === state.names[front] || !H.seat(1 - front, name)) return;
    state.names[1 - front] = name;
    begin(at, dir, 1, name);
  }

  // By itself: after each hold the whip to the next, or, once the last of a round has held the
  // front, the spin. The spin's face out front shows him going, then, turned away at the half way,
  // takes the first, who it lands on; the face behind shows the second, then, as it passes the lens
  // at full speed, the third. So all four go by in one turn of a two faced wall.
  function onItsOwn(at, front) {
    var leaving = state.names[front], cast = spinCast(leaving);
    if (cast[0] !== ORDER[0] || leaving === ORDER[0]) return begin(at, 1, 1, state.names[1 - front]);
    if (H.seat(1 - front, cast[1])) state.names[1 - front] = cast[1];
    begin(at, 1, 2, cast[0]);
  }

  // the spin at its half way: both faces change giants (the cast warmed in the hold before)
  function spinSwap(front) {
    var cast = spinCast(state.leaving);
    if (H.seat(front, cast[0])) state.names[front] = cast[0];
    if (H.seat(1 - front, cast[2])) state.names[1 - front] = cast[2];
    state.moves[front].v = 0;   // the first arrives at rest, not in the last one's move
    state.swapped = true;
  }

  function measure() {
    geo.W = window.innerWidth;
    geo.H = window.innerHeight;
    H.resize(geo.W, geo.H, Math.min(1.5, window.devicePixelRatio || 1));
    refit();
  }

  // ── One frame ───────────────────────────────────────────────────────────
  function step(dt) {
    if (fallen()) return;                 // the last frame, paper, stays; nothing plays on
    clock.t += dt;
    var now = clock.t, sec = now / 1000;
    if (state.phase === 'opening' && state.fallAt < 0) return opening(sec);

    // the turn into the hall
    var revealMs = state.playAt < 0 ? 0 : now - state.playAt - state.lead;   // ms into the reveal (below 0 in its lead)
    var reveal = clamp(revealMs / state.ms, 0, 1);
    if (state.phase === 'reveal' && reveal >= 1) {
      state.phase = 'turntable';
      state.cycle = 0;
      state.cycleAt = now;
    }

    // the turntable: each giant holds the front, then the wall turns (state.dir: on, or back) and the
    // next comes round; cycle c has face c mod 2 out front. By itself it turns on after each hold
    // (onItsOwn); once turned by hand (turn()) it turns only when asked.
    var c = state.cycle, front = face(c), back = 1 - front, u = 0;
    if (state.phase === 'turntable') {
      if (state.turnAt < 0 && !state.manual && now - state.cycleAt >= BEAT.hold) onItsOwn(state.cycleAt + BEAT.hold, front);
      if (state.turnAt >= 0 && now - state.turnAt >= state.turnMs) {
        // landed: he holds the front from here; a turn asked for meanwhile sets off at once
        state.cycle = c = c + state.dir * state.halves;
        state.cycleAt = state.turnAt + state.turnMs;
        state.turnAt = -1;
        front = face(c); back = 1 - front;
        if (state.queued) byHand(state.cycleAt, state.queued);
        state.queued = 0;
      }
      // while the wall hides him, the one behind becomes the next to come round; before the spin,
      // the giants it seats on its way are built, so it never waits on one
      if (state.turnAt < 0 && !state.manual) {
        var next = after(state.names[front], 1);
        if (H.seat(back, next)) state.names[back] = next;
        if (next === ORDER[0] && state.names[front] !== ORDER[0]) {
          var cast = spinCast(state.names[front]);
          H.warm(front, cast[0]);
          H.warm(back, cast[1]);
          H.warm(back, cast[2]);
        }
      }
      if (state.turnAt >= 0) u = clamp((now - state.turnAt) / state.turnMs, 0, 1);
      if (u >= 0.5 && state.halves === 2 && !state.swapped) spinSwap(front);
      if (u >= 0.5 && state.fallAt < 0 && state.said !== c + ':' + state.landing) say(c, state.landing);
    }
    var turn = state.halves === 2 ? cruise(u, SPIN.ramp) : inOut(u);
    var angle = (c + state.dir * state.halves * turn) * Math.PI;
    var turning = u > 0 && u < 1;
    var leaving = turning ? state.leaving : state.names[front], landing = turning ? state.landing : state.names[back];

    // the moves: the front giant's in his hold, released as he turns away
    var holding = state.phase === 'turntable' && u === 0 && now - state.cycleAt >= BEAT.moveAt;
    var moves = state.moves.map(function (m, k) {
      var want = holding && k === front;
      m.v = clamp(m.v + (want ? dt / BEAT.move : -dt / BEAT.release), 0, 1);
      return smooth(m.v);
    });

    // the lens: from the flat picture to the giant out front, and on to the next as he comes round
    var here = fitted.lens[leaving] || fitted.lens.kern, there = fitted.lens[landing] || here;
    var lens = mix(here, there, turn);
    var opened = inOut(span(reveal, REVEAL.dolly, 1));
    lens = mix(fitted.first, lens, opened);
    var ease = 1 - Math.pow(1 - DRIFT.follow, dt / 16.667);
    pointer.x = lerp(pointer.x, pointer.tx, ease);
    pointer.y = lerp(pointer.y, pointer.ty, ease);
    lens.x += opened * (pointer.x * DRIFT.x * 2 + DRIFT.idleX * Math.sin(sec * 0.21) + DRIFT.wobble * Math.sin(sec * 0.53));
    lens.y = Math.max(0.4, lens.y + opened * (-pointer.y * DRIFT.y * 2 + DRIFT.idleY * Math.sin(sec * 0.17 + 1)));

    // the exit: the hall draws back and away while the paper closes in round it, edges first
    var fall = 0;
    if (state.fallAt >= 0) {
      var f = state.fallMs > 0 ? clamp((now - state.fallAt) / state.fallMs, 0, 1) : 1;
      fall = smooth(f);                   // the paper (hall.js uFall)
      var e = 1 - Math.pow(1 - f, 2);     // it sets off at once and settles as it goes
      lens.z += FALL.back * e;
      lens.y += FALL.up * e;
      lens.horizon -= FALL.horizon * e;
      if (f >= 1 && state.fallDone) { state.fallDone(); state.fallDone = null; }
    }

    var view = {
      x: lens.x, y: lens.y, z: lens.z, fov: lens.fov, horizon: lens.horizon, shift: lens.shift,
      t: sec, angle: angle, moves: moves, fall: fall, blur: turning ? (state.halves === 2 ? 'spin' : 'whip') : '',
      hue: [leaving, landing || leaving, smooth((u - 0.2) / 0.6)]
    };
    solidify(view, reveal, revealMs);
    H.render(view);
  }

  // The reveal: what the hall draws at r of it, ms into it. Each part ends where the turntable's
  // first frame begins, so the hand over has no jump. The burst is drawn from the lead on, dark
  // until it starts, so its shaders are ready before it is seen.
  function solidify(view, r, ms) {
    var R = REVEAL;
    view.reveal = r;
    view.yaw = R.swing * Math.PI / 180 * 6.75 * r * (1 - r) * (1 - r);   // peaks a third of the way, lands with no speed left
    view.flat = 1 - smooth(span(r, R.flat[0], R.flat[1]));
    view.rim = span(r, R.rim[0], R.rim[1]) * Math.pow(1 - span(r, R.rim[1], R.rim[2]), 1.6);
    view.open = span(r, R.open[0], R.open[1]);
    view.flash = smooth(span(r, R.flash[0], R.flash[1])) * (1 - smooth(span(r, R.flash[1], R.flash[2])));
    // the dust on the reveal's own clock: a shorter reveal plays it faster, so it is done with it
    view.pace = R.ms / state.ms;
    view.burst = (ms - R.burst * state.ms) / 1000 * view.pace;
  }

  function say(c, name) {
    state.said = c + ':' + name;
    emit('sightline:giant', { name: name });
  }

  // round 1's first view: Kern flat on the paper, breathing; paper alone until he is here
  function opening(sec) {
    if (!state.names[0] || !H.seat(0, 'kern')) return H.paper();
    var first = fitted.first;
    H.render({ x: first.x, y: first.y, z: first.z, fov: first.fov, horizon: first.horizon, shift: first.shift, reveal: 0, t: sec, angle: 0, moves: [0, 0], hue: ['kern', 'kern', 0] });
    if (!state.ready) {
      state.ready = true;
      emit('sightline:stage-ready', {});
    }
  }

  function fallen() { return state.fallAt >= 0 && !state.fallDone && clock.t - state.fallAt >= state.fallMs; }   // gone: paper

  function frame(ts) {
    if (fallen()) return;                 // the loop ends with the fall
    window.requestAnimationFrame(frame);
    if (clock.manual) { clock.last = ts; return; }
    var dt = clamp(ts - clock.last, 0, 100);
    clock.last = ts;
    step(dt);
  }

  window.addEventListener('pointermove', function (e) {
    pointer.tx = e.clientX / geo.W - 0.5;
    pointer.ty = e.clientY / geo.H - 0.5;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', function () { pointer.tx = pointer.ty = 0; });

  // ── The contract ────────────────────────────────────────────────────────
  var SightlineStage = window.SightlineStage = {
    colours: { kern: '#2fc0d0', quoin: '#f5a623', heft: '#f0482e', ply: '#9a6bff' },
    exitMs: 1100,

    init: function (canvas) {
      if (state.up) return;
      state.up = true;
      H.init(canvas);
      measure();
      window.addEventListener('resize', measure);
      Object.keys(loaded).forEach(function (name) { if (name === 'kern') H.seat(0, 'kern'); });
      clock.last = performance.now();
      window.requestAnimationFrame(frame);
      if (clock.manual) step(0);
    },

    provide: function (id, buffer) {
      return F.load(id, buffer).then(function () {
        loaded[id] = true;
        if (id === 'kern' && state.up) {
          H.seat(0, 'kern');
          if (clock.manual) step(0);
        }
      }).catch(function (err) { if (window.console) console.error('Sightline: could not build ' + id, err); });
    },

    // How much of the room the reveal shows at a point (CSS px) of the last frame, 0 to 1, for the
    // header's swap.
    openAt: function (x, y) {
      return state.phase === 'opening' ? 0 : state.phase === 'reveal' ? H.openAt(x, y) : 1;
    },

    // area: { left, top, right, bottom } in CSS px of the window, the part the giant keeps inside
    // (fit); null to draw every lens as it is
    clear: function (a) {
      area = a || null;
      refit();
    },

    kernRect: function () {
      var r = H.rectOf(fitted.first, KERN_PLANE);
      return { x: r.x, y: r.y, left: r.x, top: r.y, width: r.width, height: r.height, right: r.x + r.width, bottom: r.y + r.height, footX: r.foot.x, footY: r.foot.y };
    },

    // the reveal out of the paper: opts.lead: ms its first frame holds before the reveal moves;
    // opts.ms: how long the reveal takes (REVEAL.ms by default)
    play: function (opts) {
      if (state.phase !== 'opening') return;
      state.phase = 'reveal';
      state.playAt = clock.t;
      state.lead = opts && opts.lead || 0;
      state.ms = opts && opts.ms || REVEAL.ms;
      say(-1, 'kern');
    },

    exit: function (ms) {
      if (state.fallAt >= 0) return state.fallPromise;
      state.fallAt = clock.t;
      state.fallMs = ms != null ? ms : SightlineStage.exitMs;
      if (state.phase === 'opening') state.phase = 'reveal';
      state.fallPromise = new Promise(function (resolve) { state.fallDone = resolve; });
      return state.fallPromise;
    },

    // A turn by hand (the page's arrow keys): one giant on (dir 1) or back (-1), the same whip. The
    // first stops the turntable turning by itself for good; one asked for while the wall turns waits
    // for it to land, one at most. Nothing before the turntable or once it is leaving.
    turn: function (dir) {
      if (state.phase !== 'turntable' || state.fallAt >= 0) return;
      state.manual = true;
      if (state.turnAt < 0) byHand(clock.t, dir);
      else if (!state.queued) state.queued = dir;
    },

    tick: function (ms) { if (state.up) step(ms || 0); return clock.t; },

    // for checks and captures
    state: function () {
      return {
        time: clock.t, phase: state.fallAt >= 0 ? 'fall' : state.phase, cycle: state.cycle, faces: state.names.slice(),
        turning: state.turnAt >= 0, dir: state.dir, halves: state.halves, manual: state.manual, queued: state.queued,
        moves: state.moves.map(function (m) { return m.v; }), loaded: Object.keys(loaded), seated: H.seated()
      };
    },
    giantObject: function (k) { return H.giantObject(k); }
  };
})();

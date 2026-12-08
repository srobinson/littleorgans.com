// Sightline: the stage's sequence and window.SightlineStage (contract-r2.md).
// Written by tm/frontend (claude-opus-5-5).
//
// The opening shot is round 1's first view: Kern as one flat shape on the paper. On play() the
// picture turns into the lit hall round him (the reveal: the flat figure turns solid as the lens
// swings round him, his rim light cracks on, his bay and the hall come up round him, out of the
// paper or, with play({ from: 'ink' }), out of the dark, and a burst of dust flies off him; with
// play({ lead }) it holds its first frame that long first, the whole pipeline already drawing);
// then the turntable plays by itself: each giant holds
// the front and does his one move, then the wall turns, his back goes and the next comes round in
// his colour. Kern, Quoin, Heft, Ply, Kern again; a giant not yet loaded is passed over. exit()
// sends the hall back and away into the paper until it is gone, and resolves then, so the page
// comes in only after; exit(ms) takes that long (the skip runs it faster; 0 stops the stage at once). One clock drives it all, so tick(ms) steps a capture exactly as it plays.

(function () {
  'use strict';

  var H = window.SightlineHall;
  var F = window.SightlineFigures;
  var ORDER = ['kern', 'quoin', 'heft', 'ply'];

  // ── Lenses ──────────────────────────────────────────────────────────────
  // x, y (eye), z in metres; fov vertical degrees; horizon: the eye line's place down the frame.
  var FIRST = { x: 2.0, y: 1.6, z: 20.4, fov: 42, horizon: 0.885 };   // round 1's flat picture: Kern full height, as the home's figure stands
  var LENS = {
    kern: { x: 1.4, y: 1.5, z: 25.5, fov: 42, horizon: 0.74 },
    quoin: { x: 0.9, y: 1.5, z: 23.5, fov: 42, horizon: 0.74 },
    heft: { x: 0.6, y: 1.5, z: 22.5, fov: 42, horizon: 0.74 },
    ply: { x: 1.0, y: 1.5, z: 24.5, fov: 42, horizon: 0.74 }
  };
  var KERN_PLANE = { x0: -1.92, x1: 5.19, h: 13.99 };   // Kern's outline from his feet, metres, until his file is here

  var BEAT = {
    hold: 2400,     // ms a giant holds the front
    turn: 1600,     // ms the wall takes to bring the next round
    moveAt: 150,    // ms into his hold his move begins
    move: 1500,     // ms: his move, rest to held
    release: 1100   // ms: back to rest as he turns away
  };
  // The reveal, as fractions of its time from play() (after its lead, play({ lead }) ms of its first frame)
  var REVEAL = {
    ms: 650,
    swing: 18,               // degrees the lens swings round him and back, quickly out, settling home
    dolly: 0.12,             // from here the lens draws back to the turntable's first framing
    flat: [0.2, 0.55],       // he goes from flat ink to lit
    rim: [0.14, 0.19, 1],    // his rim light cracks on, then dies back to the room's own by the end
    open: [0.1, 0.95],       // the hall comes up out of the paper round him, evenly: his bay first, the walls last
    flash: [0.15, 0.32, 0.85], // the room's light overshoots as it comes up, then settles
    burst: 0.5,              // the dust bursts off him as the room's light reaches it, and flies on into the turntable's first beat
    bay: [0.18, 0.36]        // out of the dark his bay comes up first round his flat figure: by here, this much of the opening
  };
  var DRIFT = { x: 0.9, y: 0.45, idleX: 0.35, idleY: 0.14, follow: 0.05 };   // metres the lens drifts with the hand, and by itself
  var FALL = { back: 46, up: 7, horizon: 0.16 };                               // the exit: metres the lens draws back and up as the paper closes in

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var inOut = function (t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  var span = function (t, a, b) { return clamp((t - a) / (b - a), 0, 1); };
  function mix(a, b, t) {
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), fov: lerp(a.fov, b.fov, t), horizon: lerp(a.horizon, b.horizon, t) };
  }

  // ── State ───────────────────────────────────────────────────────────────
  var clock = { t: 0, last: 0, manual: /[?&]capture\b/.test(window.location.search) };   // ?capture: the clock waits for tick(ms)
  var state = {
    up: false, phase: 'opening',          // opening → reveal → turntable; fall once exit() is called
    playAt: -1, from: 'paper', lead: 0,   // the reveal: when play() was called, what it comes out of, ms of dark first
    cycle: 0, cycleAt: 0,                 // the turntable: which turn, and when its hold began
    names: ['kern', ''],                  // the giant facing out from each face of the wall
    moves: [{ v: 0 }, { v: 0 }],
    fallAt: -1, fallMs: 0, fallDone: null, ready: false, said: ''
  };
  var loaded = {};
  var pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  var geo = { W: 1, H: 1 };

  function emit(type, detail) { window.dispatchEvent(new CustomEvent(type, { detail: detail })); }

  // the next loaded giant after `name`, in order; himself when he is the only one
  function after(name) {
    var i = ORDER.indexOf(name);
    for (var k = 1; k <= ORDER.length; k++) {
      var next = ORDER[(i + k) % ORDER.length];
      if (loaded[next]) return next;
    }
    return name;
  }

  function measure() {
    geo.W = window.innerWidth;
    geo.H = window.innerHeight;
    H.resize(geo.W, geo.H, Math.min(1.5, window.devicePixelRatio || 1));
  }

  // ── One frame ───────────────────────────────────────────────────────────
  function step(dt) {
    if (fallen()) return;                 // the last frame, paper, stays; nothing plays on
    clock.t += dt;
    var now = clock.t, sec = now / 1000;
    if (state.phase === 'opening' && state.fallAt < 0) return opening(sec);

    // the turn into the hall
    var revealMs = state.playAt < 0 ? 0 : now - state.playAt - state.lead;   // ms into the reveal (below 0 in its lead)
    var reveal = clamp(revealMs / REVEAL.ms, 0, 1);
    if (state.phase === 'reveal' && reveal >= 1) {
      state.phase = 'turntable';
      state.cycle = 0;
      state.cycleAt = now;
    }

    // the turntable: hold, then turn; cycle c has face c % 2 out front
    var c = state.cycle, front = c % 2, back = 1 - front, u = 0;
    if (state.phase === 'turntable') {
      var into = now - state.cycleAt;
      if (into >= BEAT.hold + BEAT.turn) {
        state.cycle = c = c + 1;
        state.cycleAt = now - (into - BEAT.hold - BEAT.turn);
        into = now - state.cycleAt;
        front = c % 2; back = 1 - front;
      }
      // while the wall hides him, the one behind becomes the next to come round
      if (into < BEAT.hold) {
        var next = after(state.names[front]);
        if (H.seat(back, next)) state.names[back] = next;
      }
      u = clamp((into - BEAT.hold) / BEAT.turn, 0, 1);
      if (u >= 0.5 && state.fallAt < 0 && state.said !== c + ':' + state.names[back]) say(c, state.names[back]);
    }
    var turn = inOut(u);
    var angle = (c + turn) * Math.PI;

    // the moves: the front giant's in his hold, released as he turns away
    var holding = state.phase === 'turntable' && u === 0 && now - state.cycleAt >= BEAT.moveAt;
    var moves = state.moves.map(function (m, k) {
      var want = holding && k === front;
      m.v = clamp(m.v + (want ? dt / BEAT.move : -dt / BEAT.release), 0, 1);
      return smooth(m.v);
    });

    // the lens: from the flat picture to the giant out front, and on to the next as he comes round
    var here = LENS[state.names[front]] || LENS.kern, there = LENS[state.names[back]] || here;
    var lens = mix(here, there, turn);
    var opened = inOut(span(reveal, REVEAL.dolly, 1));
    lens = mix(FIRST, lens, opened);
    var ease = 1 - Math.pow(1 - DRIFT.follow, dt / 16.667);
    pointer.x = lerp(pointer.x, pointer.tx, ease);
    pointer.y = lerp(pointer.y, pointer.ty, ease);
    lens.x += opened * (pointer.x * DRIFT.x * 2 + DRIFT.idleX * Math.sin(sec * 0.21) + 0.12 * Math.sin(sec * 0.53));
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
      x: lens.x, y: lens.y, z: lens.z, fov: lens.fov, horizon: lens.horizon,
      t: sec, angle: angle, moves: moves, fall: fall,
      hue: [state.names[front], state.names[back] || state.names[front], smooth((u - 0.2) / 0.6)]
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
    view.from = state.from;
    view.yaw = R.swing * Math.PI / 180 * 6.75 * r * (1 - r) * (1 - r);   // peaks a third of the way, lands with no speed left
    view.flat = 1 - smooth(span(r, R.flat[0], R.flat[1]));
    view.rim = span(r, R.rim[0], R.rim[1]) * Math.pow(1 - span(r, R.rim[1], R.rim[2]), 1.6);
    view.open = Math.max(span(r, R.open[0], R.open[1]), state.from === 'ink' ? R.bay[1] * smooth(span(r, 0, R.bay[0])) : 0);
    view.flash = smooth(span(r, R.flash[0], R.flash[1])) * (1 - smooth(span(r, R.flash[1], R.flash[2])));
    view.burst = (ms - R.burst * R.ms) / 1000;
  }

  function say(c, name) {
    state.said = c + ':' + name;
    emit('sightline:giant', { name: name });
  }

  // round 1's first view: Kern flat on the paper, breathing; paper alone until he is here
  function opening(sec) {
    if (!state.names[0] || !H.seat(0, 'kern')) return H.paper();
    H.render({ x: FIRST.x, y: FIRST.y, z: FIRST.z, fov: FIRST.fov, horizon: FIRST.horizon, reveal: 0, t: sec, angle: 0, moves: [0, 0], hue: ['kern', 'kern', 0] });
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

    kernRect: function () {
      var r = H.rectOf(FIRST, KERN_PLANE);
      return { x: r.x, y: r.y, left: r.x, top: r.y, width: r.width, height: r.height, right: r.x + r.width, bottom: r.y + r.height, footX: r.foot.x, footY: r.foot.y };
    },

    // opts.from: 'paper' (the opening shot, by default) or 'ink' (the hall comes up out of the dark,
    // his bay first); opts.lead: ms its first frame holds before the reveal moves
    play: function (opts) {
      if (state.phase !== 'opening') return;
      state.phase = 'reveal';
      state.playAt = clock.t;
      state.from = opts && opts.from === 'ink' ? 'ink' : 'paper';
      state.lead = opts && opts.lead || 0;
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

    tick: function (ms) { if (state.up) step(ms || 0); return clock.t; },

    // for checks and captures
    state: function () {
      return {
        time: clock.t, phase: state.fallAt >= 0 ? 'fall' : state.phase, cycle: state.cycle, faces: state.names.slice(),
        moves: state.moves.map(function (m) { return m.v; }), loaded: Object.keys(loaded), seated: H.seated()
      };
    },
    giantObject: function (k) { return H.giantObject(k); }
  };
})();

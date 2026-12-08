// Sightline round 2: the page layer of the littleorgans.com home prototype.
// Written by tm/frontend (claude-opus-5-5).
//
// What people land on: the live home's logo and door line in their own places, and a small flat
// Kern pacing a thin line that fills as the hall's bytes arrive, with one line of words: what is
// loading, how many bytes of how many, the percent and the time left at the measured speed. At
// 100 percent Kern grows into the flat Kern of the opening shot and the stage (hall.js,
// window.SightlineStage, contract-r2.md) plays its turntable. Over the 3D the pointer is a wire
// gyroscope that opens in a giant's colour over him; the first scroll or a click lets the hall fall
// away while the page comes in. One clock drives this layer, so `window.sightline.tick` can step a
// capture exactly as it plays.

(function () {
  'use strict';

  var search = window.location.search;
  var MANIFEST = /[?&]stub\b/.test(search) ? 'front-stub/manifest.json' : 'lib/manifest.json';

  var TITLES = { kern: ['Kern', 'Business manager'], quoin: ['Quoin', 'Marketing'], heft: ['Heft', 'Builder'], ply: ['Ply', 'PR'] };

  var LOADER = {
    hold: 1100,      // ms from navigation at the least, so a fast load never flickers
    lead: 0.2,       // s: the next file is asked for this long before the current one ends, so the line never idles
    window: 1000,    // ms of arrival the speed is measured over
    words: 150,      // ms between updates of the line of words, so they can be read
    fill: 0.16,      // s: the bar follows the bytes this softly
    fillMin: 1.4,    // of the line per second at the least, so it closes promptly at the end
    step: 620,       // ms a step takes
    turn: 420        // ms he stands at each end before turning back
  };
  var HANDOVER = { grow: 1300, fade: 0.3, swap: 0.82 };     // ms he grows; fractions of it: the line goes, he dissolves into the stage's flat Kern
  var ROOM_AT = 800;    // ms after play() the lit room is behind the header (turntable.js BEAT.reveal closes in from the edges)
  var TITLE_FADE = 450; // ms
  var EXIT_WAIT = 0.18;  // of exitMs the hall falls back alone before the page starts up
  var BALL = { r: 36, stiff: 260, damp: 0.78, swimStiff: 70, swimDamp: 0.7, swimMax: 9, open: 7, pickEvery: 50 };

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var inOut = function (t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  var root = document.documentElement;
  var el = {
    stage: document.getElementById('stage'), loader: document.getElementById('loader'), kern: document.getElementById('kern'),
    fill: document.getElementById('fill'), status: document.getElementById('status'), titles: document.getElementById('titles'),
    top: document.getElementById('top'), page: document.getElementById('page'), ball: document.getElementById('ball')
  };

  // ── The clock ───────────────────────────────────────────────────────────
  // ?capture: the clock waits for window.sightline.tick, which steps the stage's clock with it.
  var clock = { t: 0, last: 0, manual: /[?&]capture\b/.test(search) };
  // The loader's time: real time, or under ?capture the stepped clock, so a capture made with the
  // network slowed in step with it shows the speed and time left the load really had.
  var at = function () { return clock.manual ? clock.t : performance.now(); };
  var phase = 'load';   // load → handover → show → exit → page
  var Stage = null;     // window.SightlineStage once its scripts have run

  // ── Bytes ───────────────────────────────────────────────────────────────
  // Everything this load brings, counted as it arrives: the shell (this page, its styles, fonts,
  // pictures and this script: Resource Timing, each counted once it has arrived), the manifest,
  // and every manifest asset, streamed here and counted by the chunk.
  var meter = {
    files: [],          // {url, label, kind, bytes, got, done, data}
    manifest: null,     // its own file, counted as it streams
    mine: {},           // absolute URLs this script fetches, kept out of the shell count
    shell: 0, shellSeen: {},
    samples: [],        // [time, arrived]
    cost: [],           // [what, at, ms]: the main thread the stage's scripts and set up took
    gaps: [],           // [at, ms]: frames the page could not draw on time
    started: false, failed: ''
  };

  function absolute(url) { return new URL(url, document.baseURI).href; }

  function countShell() {
    var entries = performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource'));
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (meter.mine[e.name] || meter.shellSeen[e.name] || !e.responseEnd) continue;
      if (e.entryType === 'navigation' && !e.encodedBodySize) continue;   // read once the document has its size
      meter.shellSeen[e.name] = e.encodedBodySize;
      meter.shell += e.encodedBodySize;
    }
  }

  function totals() {
    countShell();
    var got = meter.shell, of = meter.shell, label = '';
    var all = meter.manifest ? [meter.manifest].concat(meter.files) : [];
    for (var i = 0; i < all.length; i++) {
      var f = all[i];
      got += f.got;
      of += f.bytes;
      if (!label && !f.done) label = f.label;
    }
    var shellDone = document.readyState === 'complete' && document.fonts.status === 'loaded';
    var ready = meter.files.length > 0 && !label && shellDone;
    return { got: got, of: of, label: label, ready: ready, planned: meter.files.length > 0 };
  }

  // One file, read as it streams: each chunk counted the moment it lands.
  function stream(file, onChunk) {
    meter.mine[absolute(file.url)] = true;
    return fetch(file.url).then(function (res) {
      if (!res.ok) throw new Error(file.url + ': ' + res.status);
      var reader = res.body.getReader(), parts = [];
      function read() {
        return reader.read().then(function (r) {
          if (r.done) return;
          parts.push(r.value);
          file.got += r.value.byteLength;
          if (onChunk) onChunk();
          return read();
        });
      }
      return read().then(function () {
        var out = new Uint8Array(file.got), at = 0;
        parts.forEach(function (p) { out.set(p, at); at += p.byteLength; });
        file.done = true;
        return out.buffer;
      });
    });
  }

  // Bytes per ms over the last LOADER.window of arrival; a pause in arrival keeps the last measure.
  function speed(now) {
    var s = meter.samples, b = s[s.length - 1], a = b;
    for (var k = s.length - 2; k >= 0 && now - s[k][0] <= LOADER.window; k--) a = s[k];
    if (b && b[0] - a[0] >= 150) meter.speed = (b[1] - a[1]) / (b[0] - a[0]);
    return meter.speed || 0;
  }

  function load() {
    meter.manifest = { url: MANIFEST, label: 'the hall', bytes: 0, got: 0, done: false };
    stream(meter.manifest).then(function (buf) {
      meter.manifest.bytes = meter.manifest.got;
      var list = JSON.parse(new TextDecoder().decode(buf)).assets;
      meter.files = list.map(function (a) { return { id: a.id, url: a.url, label: a.label, kind: a.kind, bytes: a.bytes, got: 0, done: false }; });
      meter.samples = [];   // the speed is measured on the hall's own bytes, from here
      next(0);
    }).catch(fail);
  }

  // Files are asked for in the manifest's order, each a little before the one ahead ends.
  var asked = 0;
  function next(i) {
    if (i >= meter.files.length || i < asked) return;
    asked = i + 1;
    var f = meter.files[i];
    stream(f, function () {
      var left = f.bytes - f.got;
      if (left <= speed(at()) * LOADER.lead * 1000) next(i + 1);
    }).then(function (buf) {
      f.data = buf;
      next(i + 1);
      adopt();
    }).catch(fail);
  }

  // Scripts run in the manifest's order as they arrive; the stage starts once all of them have;
  // each figure is handed over once the stage is up.
  function adopt() {
    for (var i = 0; i < meter.files.length; i++) {
      var f = meter.files[i];
      if (f.kind !== 'script' || f.ran) continue;
      if (!f.data) return;
      var s = document.createElement('script'), t0 = performance.now();
      s.textContent = new TextDecoder().decode(f.data) + '\n//# sourceURL=' + absolute(f.url);
      document.head.appendChild(s);
      meter.cost.push(['run ' + f.id, t0, performance.now() - t0]);
      f.ran = true;
      f.data = null;
    }
    if (!Stage) {
      if (!window.SightlineStage) return fail(new Error('the stage scripts ran without window.SightlineStage'));
      Stage = window.SightlineStage;
      var t1 = performance.now();
      Stage.init(el.stage);
      meter.cost.push(['init', t1, performance.now() - t1]);
    }
    meter.files.forEach(function (g) {
      if (g.kind === 'script' || !g.data || g.given) return;
      var t2 = performance.now();
      Stage.provide(g.id, g.data);
      meter.cost.push(['provide ' + g.id, t2, performance.now() - t2]);
      g.given = true;
      g.data = null;
    });
  }

  function fail(err) {
    meter.failed = 'Could not load the hall. Reload to try again.';
    if (window.console) console.error(err);
  }

  var stageReady = false;
  window.addEventListener('sightline:stage-ready', function () { stageReady = true; });

  // ── The loader's words and line ─────────────────────────────────────────
  var view = { fill: 0, wordsAt: -1e9, eta: -1 };

  function size(b, of) {
    // kB as the network panel counts them (1000 bytes); MB once the whole is a megabyte or more
    if (of >= 1e6) return (b / 1e6).toFixed(2);
    return Math.round(b / 1e3).toLocaleString('en-US');
  }

  function words(t, now) {
    if (meter.failed) return meter.failed;
    if (!t.planned) return 'Loading the hall';
    var unit = t.of >= 1e6 ? 'MB' : 'KB';
    var pct = t.ready ? 100 : Math.min(99, Math.floor(t.got / t.of * 100));
    var parts = [(t.ready ? 'Loaded' : 'Loading ' + t.label), size(t.got, t.of) + ' of ' + size(t.of, t.of) + ' ' + unit, pct + '%'];
    if (!t.ready) {
      var v = speed(now);
      if (v > 0 && now - meter.samples[0][0] > 300) {
        var eta = (t.of - t.got) / v / 1000;
        view.eta = view.eta < 0 ? eta : lerp(view.eta, eta, 0.35);
        parts.push(view.eta < 0.95 ? 'under a second' : 'about ' + Math.round(view.eta) + ' s');
      }
    }
    return parts.join(' · ');
  }

  // ── Kern, pacing ────────────────────────────────────────────────────────
  // His cut-out poses (index.html, from front-inline.py): one step in eight, then standing.
  var walk = (function () {
    var poses = Array.prototype.slice.call(el.kern.querySelectorAll('path'));
    var box = el.kern.viewBox.baseVal;
    var advance = el.kern.getAttribute('data-advance').split(',').map(Number);
    return {
      poses: poses, frames: advance.length, stand: poses.length - 1, advance: advance,
      hip: +el.kern.getAttribute('data-hip'), step: +el.kern.getAttribute('data-step'), w: box.width, h: box.height,
      steps: parseFloat(getComputedStyle(root).getPropertyValue('--steps')) || 3,
      x: 0, from: 0, facing: 1, taken: 0, t: 0, standing: 0, pose: 0, scale: 1, base: 0, stop: false, stopped: false
    };
  })();

  function place() {
    // the hip's start is where the stylesheet stands him; the walk is measured from it
    el.kern.style.transform = 'none';
    var r = el.kern.getBoundingClientRect(), w = el.kern.parentNode.getBoundingClientRect();
    walk.scale = r.height / walk.h;
    walk.base = walk.x = walk.from = r.left - w.left + walk.hip * walk.scale;
    walk.facing = 1;
    walk.taken = walk.t = walk.standing = 0;
  }

  function show(pose) {
    if (pose === walk.pose) return;
    walk.poses[walk.pose].setAttribute('hidden', '');
    walk.poses[pose].removeAttribute('hidden');
    walk.pose = pose;
  }

  // Steps one way, a moment standing, a turn, steps back. Asked to stop, he finishes his step and
  // stands facing the room, turning on the spot if he was walking away from it.
  function pace(dt) {
    if (walk.stopped) return;
    if (walk.standing > 0 && !walk.stop) {
      walk.standing -= dt;
      if (walk.standing > 0) return;
      walk.facing = -walk.facing;
      walk.taken = 0;
      draw();
    }
    if (walk.t === 0 && walk.stop) {
      walk.stopped = true;
      walk.facing = 1;
      show(walk.stand);
      draw();
      return;
    }
    walk.t += dt;
    var k = Math.min(walk.frames - 1, Math.floor(walk.t / LOADER.step * walk.frames));
    show(k);
    walk.x = walk.from + walk.facing * walk.advance[k] * walk.scale;
    if (walk.t >= LOADER.step) {
      walk.t = 0;
      walk.from += walk.facing * walk.step * walk.scale;
      walk.x = walk.from;
      walk.taken += 1;
      show(0);
      if (walk.taken >= walk.steps) { walk.standing = LOADER.turn; show(walk.stand); }
    }
    draw();
  }

  function draw() {
    var left = walk.x - (walk.facing > 0 ? walk.hip : walk.w - walk.hip) * walk.scale;
    el.kern.style.transform = 'translateX(' + (left - (walk.base - walk.hip * walk.scale)).toFixed(2) + 'px)' + (walk.facing < 0 ? ' scaleX(-1)' : '');
  }

  // ── The handover: he grows into the flat Kern of the opening shot ───────
  var hand = { at: -1, from: null, to: null };

  function begin(now) {
    phase = 'handover';
    hand.at = now;
    var ink = walk.poses[walk.stand].getBoundingClientRect();
    var to = Stage.kernRect(), toLeft = to.left != null ? to.left : to.x, toTop = to.top != null ? to.top : to.y;
    hand.from = { x: ink.left + ink.width / 2, y: ink.bottom, h: ink.height };
    hand.to = { x: toLeft + to.width / 2, y: toTop + to.height, h: to.height };
    // he leaves the walk's box for the window's, at the same place and size
    var box = el.kern.getBoundingClientRect();
    hand.offset = { x: box.left - hand.from.x, y: box.bottom - hand.from.y, w: box.width / ink.height, h: box.height / ink.height };
    el.kern.style.transform = 'none';
    el.kern.style.position = 'fixed';
    el.kern.style.left = el.kern.style.bottom = '0px';
    el.kern.style.transformOrigin = '0 100%';
  }

  function handover(now) {
    var t = (now - hand.at) / HANDOVER.grow, e = inOut(t);
    var x = lerp(hand.from.x, hand.to.x, e), y = lerp(hand.from.y, hand.to.y, e), h = lerp(hand.from.h, hand.to.h, e);
    var k = h / hand.from.h;
    var left = x + hand.offset.x * k, bottom = y + hand.offset.y * k;
    el.kern.style.height = (hand.offset.h * h).toFixed(2) + 'px';
    el.kern.style.transform = 'translate(' + left.toFixed(2) + 'px,' + (bottom - window.innerHeight).toFixed(2) + 'px)';
    var rest = 1 - smooth(t / HANDOVER.fade);
    el.fill.parentNode.style.opacity = rest.toFixed(3);
    el.status.style.opacity = rest.toFixed(3);
    var up = smooth((t - HANDOVER.swap) / (1 - HANDOVER.swap));
    el.stage.style.opacity = up.toFixed(3);
    el.kern.style.opacity = (1 - up).toFixed(3);
    if (t >= 1) {
      el.loader.hidden = true;
      el.stage.style.opacity = '1';
      phase = 'show';
      root.classList.add('is-show');
      hand.played = now;
      Stage.play();
    }
  }

  // ── The titles: the giant facing us ─────────────────────────────────────
  var titles = {}, facing = '';
  Object.keys(TITLES).forEach(function (id) {
    var d = document.createElement('div');
    d.className = 'title';
    d.innerHTML = '<p class="title-name"></p><p class="title-role"></p>';
    d.firstChild.textContent = TITLES[id][0];
    d.lastChild.textContent = TITLES[id][1];
    el.titles.appendChild(d);
    titles[id] = { node: d, v: 0 };
  });
  window.addEventListener('sightline:giant', function (e) {
    facing = String(e.detail && e.detail.name || '').toLowerCase();
    var t = titles[facing];
    if (t && Stage && Stage.colours) t.node.style.setProperty('--hue', Stage.colours[facing]);
  });

  function fadeTitles(dt) {
    Object.keys(titles).forEach(function (id) {
      var t = titles[id], want = phase === 'show' && root.classList.contains('on-room') && id === facing ? 1 : 0;
      t.v = clamp(t.v + (want ? 1 : -1.6) * dt / TITLE_FADE, 0, 1);
      var e = smooth(t.v);
      t.node.style.opacity = e.toFixed(3);
      t.node.style.transform = 'translateY(' + ((1 - e) * 10).toFixed(1) + 'px)';
    });
  }

  // ── The pointer over the 3D: a wire gyroscope with the mark inside ──────
  var NS = 'http://www.w3.org/2000/svg';
  var ball = (function () {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-38 -38 76 76');
    var rings = [0, 1, 2].map(function () {
      var g = document.createElementNS(NS, 'g');
      var under = document.createElementNS(NS, 'ellipse'), wire = document.createElementNS(NS, 'ellipse');
      under.setAttribute('class', 'under');
      wire.setAttribute('class', 'wire');
      g.appendChild(under);
      g.appendChild(wire);
      svg.appendChild(g);
      return { g: g, under: under, wire: wire };
    });
    // the mark tile as the brand file draws it (lilo-mark-tile.svg), its tile 18 px square
    var mark = document.createElementNS(NS, 'g');
    var tile = document.createElementNS(NS, 'path');
    tile.setAttribute('fill', '#fff');
    tile.setAttribute('fill-rule', 'evenodd');
    tile.setAttribute('d', 'M850,850 L850,150 L360,150 L360,346 L654,346 L654,850 Z M150,150 L150,850 L640,850 L640,654 L346,654 L346,150 Z');
    tile.setAttribute('transform', 'scale(0.026) translate(-500 -500)');
    mark.appendChild(tile);
    svg.appendChild(mark);
    el.ball.appendChild(svg);
    return {
      rings: rings, mark: mark,
      x: -100, y: -100, vx: 0, vy: 0, mx: 0, my: 0, mvx: 0, mvy: 0,
      tx: -100, ty: -100, over: false, open: 0, want: 0, hue: '', pickAt: -1e9, on: 0
    };
  })();
  var PAPER = [241, 241, 238];

  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

  // Each ring is a circle in 3D, its axis turning on its own; drawn as the ellipse it projects to.
  var AXES = [
    { tilt: 1.22, wobble: 0.1, spin: 1.1, phase: 0 },       // two near edge on, wheeling opposite ways
    { tilt: 1.22, wobble: 0.1, spin: -0.8, phase: 1.7 },
    { tilt: 0.75, wobble: 0.5, spin: 1.9, phase: 3.9 }      // one rocking through face on
  ];

  function spring(p, v, target, stiff, damp, dt) {
    var c = 2 * Math.sqrt(stiff) * damp;
    v += (stiff * (target - p) - c * v) * dt;
    return [p + v * dt, v];
  }

  function roll(dt, now) {
    var s = dt / 1000;
    var live = phase === 'show' && ball.over;
    ball.on = clamp(ball.on + (live ? 1 : -1) * dt / 160, 0, 1);
    el.ball.style.opacity = ball.on.toFixed(3);
    if (!ball.on && !live) { ball.x = ball.tx; ball.y = ball.ty; ball.vx = ball.vy = 0; return; }

    // the ball follows on a soft spring, a touch behind; the mark swims inside with a little more lag
    var n = Math.max(1, Math.ceil(s / 0.008)), h = s / n;
    for (var i = 0; i < n; i++) {
      var a = spring(ball.x, ball.vx, ball.tx, BALL.stiff, BALL.damp, h); ball.x = a[0]; ball.vx = a[1];
      a = spring(ball.y, ball.vy, ball.ty, BALL.stiff, BALL.damp, h); ball.y = a[0]; ball.vy = a[1];
      a = spring(ball.mx, ball.mvx, -ball.vx * 0.02, BALL.swimStiff, BALL.swimDamp, h); ball.mx = a[0]; ball.mvx = a[1];
      a = spring(ball.my, ball.mvy, -ball.vy * 0.02, BALL.swimStiff, BALL.swimDamp, h); ball.my = a[0]; ball.mvy = a[1];
    }
    var m = Math.hypot(ball.mx, ball.my);
    if (m > BALL.swimMax) { ball.mx *= BALL.swimMax / m; ball.my *= BALL.swimMax / m; }

    // over a giant the rings open and take his colour
    if (Stage && Stage.pick && now - ball.pickAt >= BALL.pickEvery) {
      ball.pickAt = now;
      var who = phase === 'show' ? Stage.pick(ball.tx, ball.ty) : null;
      if (who) ball.hue = Stage.colours[String(who).toLowerCase()] || ball.hue;
      ball.want = who ? 1 : 0;
    }
    ball.open += (ball.want - ball.open) * (1 - Math.exp(-BALL.open * s));
    var o = smooth(ball.open);
    var col = PAPER;
    if (ball.hue) { var c = rgb(ball.hue); col = [0, 1, 2].map(function (k) { return Math.round(lerp(PAPER[k], c[k], o)); }); }
    var stroke = 'rgb(' + col.join(',') + ')';

    var t = now / 1000;
    ball.rings.forEach(function (r, k) {
      var ax = AXES[k];
      // closed: the axis tilts far over and wheels round; open: the rings lie nearly face on, nested
      var tilt = lerp(ax.tilt + ax.wobble * Math.sin(t * 0.8 + ax.phase), 0.16 + 0.06 * Math.sin(t * 1.3 + ax.phase), o);
      var spin = ax.phase + t * ax.spin;
      var nx = Math.sin(tilt) * Math.cos(spin), ny = Math.sin(tilt) * Math.sin(spin), nz = Math.cos(tilt);
      var rad = BALL.r * lerp(1, 1 - 0.2 * k, o);
      var rot = Math.atan2(-nx, ny) * 180 / Math.PI;
      [r.under, r.wire].forEach(function (e) {
        e.setAttribute('rx', rad.toFixed(2));
        e.setAttribute('ry', (rad * Math.abs(nz)).toFixed(2));
      });
      r.g.setAttribute('transform', 'rotate(' + rot.toFixed(2) + ')');
      r.wire.style.stroke = stroke;
    });
    ball.mark.setAttribute('transform', 'translate(' + ball.mx.toFixed(2) + ' ' + ball.my.toFixed(2) + ')');
    el.ball.style.transform = 'translate(' + ball.x.toFixed(2) + 'px,' + ball.y.toFixed(2) + 'px)';
  }

  window.addEventListener('pointermove', function (e) {
    ball.tx = e.clientX;
    ball.ty = e.clientY;
    ball.over = e.target === el.stage;
  }, { passive: true });
  root.addEventListener('pointerleave', function () { ball.over = false; });

  // ── The exit: the hall falls away, the page comes in ────────────────────
  var out = { at: -1, ms: 1400, done: false, twin: null };

  function leave() {
    if (phase !== 'show') return;
    phase = 'exit';
    out.at = clock.t;
    out.ms = Stage.exitMs || out.ms;
    root.classList.remove('is-show');
    ball.over = false;
    // the header turns back to ink exactly where the paper has passed under it: its paper twin
    // shows above the rising edge, the header itself, in ink again, below it
    out.twin = el.top.cloneNode(true);
    out.twin.removeAttribute('id');
    out.twin.classList.add('is-twin');
    out.twin.setAttribute('aria-hidden', 'true');
    out.twin.inert = true;
    el.top.after(out.twin);
    root.classList.remove('on-room');
    Promise.resolve(Stage.exit()).then(function () { out.done = true; });
  }

  // The page waits a beat so the hall is seen drawing back, then rises over it within the same exitMs.
  function rise(now) {
    var t = (now - out.at) / out.ms, e = inOut((t - EXIT_WAIT) / (1 - EXIT_WAIT));
    var edge = (1 - e) * window.innerHeight;
    el.page.style.transform = 'translateY(' + edge.toFixed(2) + 'px)';
    el.top.style.clipPath = 'inset(' + edge.toFixed(2) + 'px 0 0 0)';
    out.twin.style.clipPath = 'inset(0 0 calc(100% - ' + edge.toFixed(2) + 'px) 0)';
    if (t >= 1 && out.done) {
      phase = 'page';
      el.page.style.transform = el.top.style.clipPath = '';
      out.twin.remove();
      el.page.inert = false;
      root.classList.add('is-page');
    }
  }

  window.addEventListener('wheel', function (e) {
    if (phase === 'page') return;
    e.preventDefault();
    leave();
  }, { passive: false });
  el.stage.addEventListener('click', leave);
  window.addEventListener('keydown', function (e) {
    if (phase === 'page' || e.target !== document.body) return;
    if (['ArrowDown', 'PageDown', 'End', ' ', 'Spacebar'].indexOf(e.key) < 0) return;
    e.preventDefault();
    leave();
  });

  // ── One frame ───────────────────────────────────────────────────────────
  function tick(dt) {
    clock.t += dt;
    var now = clock.t;
    if (phase === 'load' || phase === 'handover') loading(dt, now);
    if (phase === 'show' && !root.classList.contains('on-room') && now - hand.played >= ROOM_AT) root.classList.add('on-room');
    if (phase === 'exit') rise(now);
    fadeTitles(dt);
    roll(dt, now);
  }

  function loading(dt, now) {
    if (phase === 'handover') return handover(now);
    var real = at();
    var t = totals();
    var s = meter.samples;
    if (!s.length || s[s.length - 1][1] !== t.got) s.push([real, t.got]);
    while (s.length > 2 && real - s[1][0] > LOADER.window * 2) s.shift();

    var want = t.planned && t.of ? (t.ready ? 1 : t.got / t.of) : 0;
    var gap = want - view.fill, s = dt / 1000;
    view.fill += Math.sign(gap) * Math.min(Math.abs(gap), Math.max(Math.abs(gap) * (1 - Math.exp(-s / LOADER.fill)), s * LOADER.fillMin));
    el.fill.style.transform = 'scaleX(' + view.fill.toFixed(4) + ')';
    el.fill.parentNode.setAttribute('aria-valuenow', String(t.ready ? 100 : Math.floor(want * 100)));
    if (now - view.wordsAt >= LOADER.words || t.ready) {
      var w = words(t, real);
      if (el.status.textContent !== w) el.status.textContent = w;
      view.wordsAt = now;
    }

    // at 100 percent, held at least a moment, with the opening shot drawn: he stops, facing the room
    if (t.ready && view.fill === 1 && stageReady && real >= LOADER.hold) walk.stop = true;
    pace(dt);
    if (walk.stopped) begin(now);
  }

  var raf = 0;
  function frame(ts) {
    raf = window.requestAnimationFrame(frame);
    if (clock.manual) { clock.last = ts; return; }
    if (ts - clock.last > 120 && meter.gaps.length < 40) meter.gaps.push([Math.round(clock.last), Math.round(ts - clock.last)]);
    var dt = clamp(ts - clock.last, 0, 100);
    clock.last = ts;
    tick(dt);
  }

  // For captures: own the clock and step it (the stage's with it), read the state.
  window.sightline = {
    capture: function (on) { clock.manual = on !== false; },
    tick: function (dt, times) {
      for (var i = 0; i < (times || 1); i++) {
        if (Stage && Stage.tick) Stage.tick(dt);
        tick(dt);
      }
      return clock.t;
    },
    pointer: function (x, y, now) {
      ball.tx = x; ball.ty = y;
      var hit = document.elementFromPoint(x, y);
      ball.over = hit === el.stage;
      if (now) { ball.x = x; ball.y = y; ball.vx = ball.vy = 0; }
      return hit && (hit.id || hit.className || hit.tagName);
    },
    exit: leave,
    state: function () {
      var t = totals();
      return {
        time: clock.t, phase: phase, got: t.got, of: t.of, ready: t.ready, label: t.label, words: el.status.textContent,
        shell: meter.shell, manifest: meter.manifest && meter.manifest.got, cost: meter.cost, gaps: meter.gaps,
        files: meter.files.map(function (f) { return { id: f.id, bytes: f.bytes, got: f.got, done: f.done }; }),
        stageReady: stageReady, facing: facing, ball: { on: ball.on, open: ball.open, x: ball.x, y: ball.y },
        header: ['.logo', '.line'].map(function (s) {
          var r = el.top.querySelector(s).getBoundingClientRect();
          return [r.left, r.top, r.width, r.height].map(function (v) { return Math.round(v * 100) / 100; });
        })
      };
    }
  };

  // ── Start ───────────────────────────────────────────────────────────────
  place();
  draw();
  load();
  clock.last = performance.now();
  raf = window.requestAnimationFrame(frame);
  window.addEventListener('resize', function () { if (phase === 'load' && !walk.stop) { place(); draw(); } });
})();

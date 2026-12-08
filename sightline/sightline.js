// Sightline round 3: the page layer of the littleorgans.com home prototype.
// Written by tm/frontend (claude-opus-5-5).
//
// What people land on: the live home's logo and door line in their own places and a small flat
// Kern facing us on a thin line, all drawn from the page itself, before anything is fetched. A beat
// later the fetches start and he turns and walks left; he paces the line end to end, and at each
// end he stops, pauses, turns to face us, then walks back. The line fills as the hall's bytes
// arrive, with one line of words: what is loading, how many bytes of how many, the percent and the
// time left at the measured speed. Once everything is here, the next time he walks through the
// centre he stops there and the hand over plays (OUT): a black curtain closes over him and opens on
// the opening shot's full size Kern, and the stage (hall.js, window.SightlineStage) reveals the hall
// round him and plays its turntable. The first scroll
// or a click sends the hall back and away until it is gone; only then does the page come in.
// "Skip intro" (bottom centre, from first paint) goes to the page at any moment: during the load at
// once, the hall's fetches aborted; during the turntable by the same exit, twice as fast. A calm
// start (html.is-calm, decided in index.html's head: ?calm, or reduced motion once that is turned
// on) has the page from first paint and never fetches the hall. One
// clock drives this layer, so `window.sightline.tick` can step a capture exactly as it plays.
//
// index.html carries this script, its styles and every face and picture first paint needs inline
// (front-inline.py writes them), so nothing waits on the network before Kern is up.

(function () {
  'use strict';

  var search = window.location.search;
  var MANIFEST = 'lib/manifest.json';

  var TITLES = { kern: ['Kern', 'Marketing'], quoin: ['Quoin', 'Operations'], heft: ['Heft', 'Builder'], ply: ['Ply', 'PR'] };

  var LOADER = {
    lead: 0.2,       // s: the next file is asked for this long before the current one ends, so the line never idles
    window: 1000,    // ms of arrival the speed is measured over
    words: 150,      // ms between updates of the line of words, so they can be read
    fill: 0.16,      // s: the bar follows the bytes this softly
    fillMin: 1.4     // of the line per second at the least, so it closes promptly at the end
  };
  // His walk. Every time is in ms; the line is --steps steps either side of the centre. He is drawn
  // on twos: a new drawing every DRAWING ms, 12 a second, five frames of a 60 Hz screen.
  var DRAWING = 1000 / 12;
  var WALK = {
    beat: 700,         // he faces us at first paint this long, then the fetches start and he sets off
    step: 12 * DRAWING, // one step, slow and deliberate: twelve drawings (front-inline.py FRAMES), a second
    turn: 125,         // each of a turn's two drawings (45 and 90 degrees round)
    endPause: 700,     // he stands at an end, still side on, before he turns to us
    endFace: 700,      // he faces us at an end, then turns and walks back
    // at 100 percent he drops what he is doing and goes back to the centre quickly
    fast: 4,           // drawings a fast step moves on at each DRAWING: three drawings, 250 ms a step
    hold: 500          // ?reveal=grow: at the centre he strikes the opening shot Kern's pose (facing right), holds it, then it grows into the opening
  };
  var HANDOVER = { grow: 300, fade: 0.3 };      // ?reveal=grow: ms the struck pose grows to the opening shot's place and size; the fraction of it the line takes to go
  // The hand over at the centre, one thing at a time. white (by default, ?out=white): he holds, a
  // black curtain closes over him from both sides, stays closed, then opens on the paper with the
  // opening shot's Kern full size, held, then the reveal out of the paper. bay (?out=bay): he holds,
  // the curtain closes and stays closed, then the reveal comes straight out of its black, his bay first.
  // grow (?reveal=grow, round 5): he strikes the opening shot's pose at his size, holds it, and it
  // grows into place as the reveal plays.
  var OUT = /[?&]reveal=grow\b/.test(search) ? 'grow' : /[?&]out=bay\b/.test(search) ? 'bay' : 'white';
  // ms: he holds at the centre; the curtain closes (faster and faster, to a hard meet in the
  // middle: progress to the power ease), stays shut while the stage starts up under it, opens (white:
  // fast off the meet, settling at the sides) and the opening shot is held on the paper; reveal:
  // white's reveal out of the paper, snappier than the stage's own (bay keeps that); meet: px (not
  // ms) each panel reaches past the middle once shut, so they overlap there (drawCurtain)
  var CURTAIN = { centre: 400, close: 250, shut: 1200, open: 250, hold: 1500, ease: 2.5, reveal: 300, meet: 2 };
  var TITLE_FADE = 450; // ms
  var EXIT = { page: 650, rise: 28, header: 0.44, skip: 0.3 };   // once the hall has gone: ms the page takes to come in, px it rises as it does;
  // header: the fraction of the exit at which the paper has reached the header (hall.js uFall at its place), where it swaps to ink;
  // skip: the fraction of the exit over which the skip link fades
  var SKIP = { fast: 0.5, wait: 1500 };   // the turntable's exit runs this much of its time; during the load: the most the page
  // waits for its faces before it comes in anyway

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var easeOut = function (t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); };

  var root = document.documentElement;
  var el = {
    stage: document.getElementById('stage'), loader: document.getElementById('loader'), kern: document.getElementById('kern'),
    fill: document.getElementById('fill'), status: document.getElementById('status'), titles: document.getElementById('titles'),
    top: document.getElementById('top'), page: document.getElementById('page'), skip: document.getElementById('skip'),
    curtain: document.getElementById('curtain')
  };

  // ── The clock ───────────────────────────────────────────────────────────
  // ?capture: the clock waits for window.sightline.tick, which steps the stage's clock with it.
  var clock = { t: 0, last: 0, manual: /[?&]capture\b/.test(search) };
  // The loader's time: real time, or under ?capture the stepped clock, so a capture made with the
  // network slowed in step with it shows the speed and time left the load really had.
  var at = function () { return clock.manual ? clock.t : performance.now(); };
  var phase = 'load';   // load → handover → show → exit → page; skip from load or handover → page
  var Stage = null;     // window.SightlineStage once its scripts have run

  // ── Bytes ───────────────────────────────────────────────────────────────
  // Everything this load brings, counted as it arrives: the page itself (Resource Timing, once it
  // has arrived), the manifest, and every manifest asset (the hall, the giants, the page's faces
  // and pictures), streamed here and counted by the chunk.
  var meter = {
    files: [],          // {url, label, kind, bytes, got, done, data}
    manifest: null,     // its own file, counted as it streams
    mine: {},           // absolute URLs this script fetches, kept out of the shell count
    shell: 0, shellSeen: {},
    samples: [],        // [time, arrived]
    cost: [],           // [what, at, ms]: the main thread the stage's scripts and set up took
    gaps: [],           // [at, ms]: frames the page could not draw on time
    startedAt: -1, failed: '',
    abort: new AbortController(),   // the hall's fetches, stopped by the skip
    skipped: false
  };

  function absolute(url) { return new URL(url, document.baseURI).href; }

  function countShell() {
    var entries = performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource'));
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (meter.mine[e.name] || meter.shellSeen[e.name] || !e.responseEnd || /^(blob|data):/.test(e.name)) continue;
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

  // the page's own faces and pictures, which the skip still brings
  function forPage(file) { return file.kind === 'font' || file.kind === 'image'; }

  // One file, read as it streams: each chunk counted the moment it lands.
  function stream(file, onChunk) {
    meter.mine[absolute(file.url)] = true;
    file.started = true;
    return fetch(file.url, forPage(file) ? {} : { signal: meter.abort.signal }).then(function (res) {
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

  // The first fetch of the load, a beat after first paint.
  function load() {
    meter.startedAt = clock.t;
    meter.manifest = { url: MANIFEST, label: 'the hall', bytes: 0, got: 0, done: false };
    stream(meter.manifest).then(function (buf) {
      meter.manifest.bytes = meter.manifest.got;
      var list = JSON.parse(new TextDecoder().decode(buf)).assets;
      meter.files = list.map(function (a) {
        return { id: a.id, url: a.url, label: a.label, kind: a.kind, family: a.family, weight: a.weight, bytes: a.bytes, got: 0, done: false };
      });
      meter.samples = [];   // the speed is measured on the hall's own bytes, from here
      if (meter.skipped) pageAssets();
      else next(0);
    }).catch(fail);
  }

  // Files are asked for in the manifest's order, each a little before the one ahead ends.
  var asked = 0;
  function next(i) {
    if (meter.skipped || i >= meter.files.length || i < asked) return;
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

  // Scripts run in the manifest's order as they arrive; the page's faces and pictures go to the
  // page as they arrive. The stage starts, and takes its giants, only while Kern stands still: its
  // set up and first draw hold the main thread for a frame or more, which a step would show.
  function adopt() {
    if (meter.skipped) return givePage();
    for (var i = 0; i < meter.files.length; i++) {
      var f = meter.files[i];
      if (f.kind !== 'script' || f.ran) continue;
      if (!f.data) return;
      var s = document.createElement('script'), t0 = performance.now();
      s.textContent = new TextDecoder().decode(f.data) + '\n//# sourceURL=' + absolute(f.url);
      document.head.appendChild(s);
      meter.cost.push(['run ' + f.id, t0, performance.now() - t0]);
      f.ran = f.given = true;
      f.data = null;
    }
    // or at once when every byte is here: he is about to go back to the centre for the opening
    var still = view.ready || (kern.move && (kern.move.kind === 'stand' || kern.move.kind === 'face') && kern.move.t < 120);
    if (!Stage && still) {
      if (!window.SightlineStage) return fail(new Error('the stage scripts ran without window.SightlineStage'));
      Stage = window.SightlineStage;
      var t1 = performance.now();
      Stage.init(el.stage);
      meter.cost.push(['init', t1, performance.now() - t1]);
    }
    meter.files.forEach(function (g) {
      if (g.kind === 'script' || !g.data || g.given || (g.kind === 'binary' && !(Stage && still))) return;
      give(g);
    });
  }

  function give(g) {
    var t2 = performance.now();
    if (g.kind === 'font') document.fonts.add(new FontFace(g.family, g.data, { weight: String(g.weight) }));
    else if (g.kind === 'image') picture(g);
    else Stage.provide(g.id, g.data);
    meter.cost.push(['provide ' + g.id, t2, performance.now() - t2]);
    g.given = true;
    g.data = null;
  }

  // Skipped: only the page's faces and pictures, whatever of them is not already on its way.
  function pageAssets() {
    meter.files.forEach(function (f) {
      if (!forPage(f) || f.started) return;
      stream(f).then(function (buf) { f.data = buf; givePage(); }).catch(fail);
    });
  }

  function givePage() {
    meter.files.forEach(function (g) { if (forPage(g) && g.data && !g.given) give(g); });
  }

  function pageReady() { return meter.files.length > 0 && meter.files.every(function (f) { return !forPage(f) || f.given; }); }

  // The page's pictures wait in data-src for their bytes, so first paint fetches none.
  function picture(file) {
    var url = URL.createObjectURL(new Blob([file.data], { type: 'image/svg+xml' }));
    el.page.querySelectorAll('img[data-src]').forEach(function (img) {
      if (absolute(img.getAttribute('data-src')) === absolute(file.url)) img.src = url;
    });
  }

  function fail(err) {
    if (meter.skipped && err && err.name === 'AbortError') return;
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
    if (meter.startedAt < 0) return '';
    if (!t.planned) return 'Loading the hall';
    var unit = t.of >= 1e6 ? 'MB' : 'KB';
    var pct = t.ready ? 100 : Math.min(99, Math.floor(t.got / t.of * 100));
    var parts = [(t.ready ? 'Loaded' : 'Loading ' + (t.label || 'the page')), size(t.got, t.of) + ' of ' + size(t.of, t.of) + ' ' + unit, pct + '%'];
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

  // ── Kern on the line ────────────────────────────────────────────────────
  // His cut-out drawings (index.html, from front-inline.py): a step in six (contact, down, passing,
  // up, the stance foot planted), standing side on, and the turn to us at 45 and 90 degrees. Side on
  // he faces right; walking left he is mirrored about his hip, which the front view is symmetric
  // about, so he only ever turns through it.
  var kern = (function () {
    var poses = Array.prototype.slice.call(el.kern.querySelectorAll('path'));
    var advance = el.kern.getAttribute('data-advance').split(',').map(Number);
    var turn = el.kern.getAttribute('data-turn').split(',').map(Number);
    return {
      poses: poses, advance: advance, frames: advance.length,
      stand: +el.kern.getAttribute('data-stand'), turn: turn, front: turn[turn.length - 1],
      hip: +el.kern.getAttribute('data-hip'), step: +el.kern.getAttribute('data-step'), h: el.kern.viewBox.baseVal.height,
      steps: parseFloat(getComputedStyle(root).getPropertyValue('--steps')) || 3,
      pose: +el.kern.getAttribute('data-first'), facing: 1, where: 0, x: 0, scale: 1,
      queue: [], move: null
    };
  })();

  function measureKern() {
    el.kern.style.transform = 'none';
    kern.scale = el.kern.getBoundingClientRect().height / kern.h;
  }

  function show(pose) {
    if (pose === kern.pose) return;
    kern.poses[kern.pose].setAttribute('hidden', '');
    kern.poses[pose].removeAttribute('hidden');
    kern.pose = pose;
  }

  function drawKern() {
    el.kern.style.transform = 'translateX(' + kern.x.toFixed(2) + 'px)' + (kern.facing < 0 ? ' scaleX(-1)' : '');
  }

  // His moves, each a few ms long: face (front, held), stand (side on, held), toFront (the turn to
  // us), toSide (the turn from us to a side), step (one step on the way he faces), go (the fetches
  // start), reveal (the handover).
  var MOVES = {
    face: function (m) { show(kern.front); return m.ms; },
    stand: function (m) { show(kern.stand); return m.ms; },
    strike: function (m) { if (!hand.struck) strike(); return m.ms; },
    toFront: function (m, t) { show(kern.turn[Math.min(kern.turn.length - 1, Math.floor(t / WALK.turn))]); return WALK.turn * kern.turn.length; },
    toSide: function (m, t) {
      var per = m.quick ? DRAWING : WALK.turn;
      kern.facing = m.dir;
      var back = [kern.stand].concat(kern.turn.slice(0, -1)).reverse();   // 45, side on
      show(back[Math.min(back.length - 1, Math.floor(t / per))]);
      return per * back.length;
    },
    // about turn, side on to side on: 45 degrees round to us his way, then 45 the other way
    reverse: function (m, t) {
      if (t >= DRAWING) kern.facing = m.dir;
      show(kern.turn[0]);
      return 2 * DRAWING;
    },
    // one step from m.from (in steps); fast: from drawing m.k0 on, WALK.fast drawings at a time
    step: function (m, t) {
      if (m.from == null) m.from = kern.where;
      var k, ms;
      if (m.fast) {
        k = m.k0 + WALK.fast * Math.floor((t - m.fastAt) / DRAWING);
        ms = m.fastAt + Math.ceil((kern.frames - m.k0) / WALK.fast) * DRAWING;
      } else {
        k = Math.floor(t / WALK.step * kern.frames);
        ms = WALK.step;
      }
      k = Math.min(kern.frames - 1, k);
      show(k);
      kern.x = (m.from * kern.step + kern.facing * kern.advance[k]) * kern.scale;
      return ms;
    },
    go: function () { load(); return 0; },
    reveal: function () { begin(clock.t); return 0; }
  };

  var FAST = function () { return { kind: 'step', fast: true, k0: 0, fastAt: 0 }; };

  // What he does after each move.
  function plan(done) {
    if (done.kind === 'step') {
      kern.where = done.from + kern.facing;
      kern.x = kern.where * kern.step * kern.scale;
      show(kern.stand);
      if (kern.hurry) return home();
      if (Math.abs(kern.where) >= kern.steps) {
        return [{ kind: 'stand', ms: WALK.endPause }, { kind: 'toFront' }, { kind: 'face', ms: WALK.endFace }, { kind: 'toSide', dir: -kern.facing }, { kind: 'step' }];
      }
      return [{ kind: 'step' }];
    }
    return [];
  }

  // Once every byte is here and counted, with the opening shot drawn.
  function loaded() { return view.ready && view.fill === 1 && stageReady; }

  // Hurrying, at a whole step: on to the centre, or there, the hand over. With ?reveal=grow he first
  // turns (`turn`) to strike the opening shot's pose, facing right, and holds it.
  function arrive(turn) {
    return OUT === 'grow' ? turn.concat([{ kind: 'strike', ms: WALK.hold }, { kind: 'reveal' }]) : [{ kind: 'stand', ms: CURTAIN.centre }, { kind: 'reveal' }];
  }
  function home() {
    if (kern.where === 0) return arrive(kern.facing === 1 ? [] : [{ kind: 'reverse', dir: 1 }]);
    var dir = -Math.sign(kern.where);
    return (kern.facing === dir ? [] : [{ kind: 'reverse', dir: dir }]).concat([FAST()]);
  }

  // At 100 percent he drops what he is doing: mid step toward the centre he breaks into the fast
  // walk; mid step away from it he turns about where he is and walks the part step back fast; at an
  // end or turning, he turns to the centre (side on, quickly) and goes.
  function hurry() {
    kern.hurry = true;
    var m = kern.move, next;
    if (m && m.kind === 'step' && m.from != null) {
      var k = Math.min(kern.pose, kern.frames - 1), at = m.from + kern.facing * kern.advance[k] / kern.step, dir = -Math.sign(at);
      if (dir === 0 && k === 0) {           // not yet off the centre: the profile from here
        kern.where = m.from;
        next = arrive(kern.facing === 1 ? [] : [{ kind: 'reverse', dir: 1 }]);
      } else if (dir === kern.facing) {
        m.fast = true;
        m.k0 = k;
        m.fastAt = m.t;
        return;
      } else {
        // the step back to where this one began, from the drawing that puts him where he stands
        next = [{ kind: 'reverse', dir: dir }, { kind: 'step', from: m.from - dir, fast: true, k0: kern.frames - k, fastAt: 0 }];
      }
    } else if (kern.where === 0) {
      next = arrive([{ kind: 'toSide', dir: 1, quick: true }]);
    } else {
      var to = -Math.sign(kern.where);
      if (kern.pose > kern.stand) next = [{ kind: 'toSide', dir: to, quick: true }, FAST()];          // turned to us, or turning
      else next = (kern.facing === to ? [] : [{ kind: 'reverse', dir: to }]).concat([FAST()]);      // side on at an end
    }
    kern.move = next.shift();
    kern.move.t = 0;
    kern.queue = next;
  }

  // Moves run back to back on the clock: what one overruns by starts the next.
  function walk(dt) {
    // every byte is here and the stage is starting (its set up and first draw hold the main thread):
    // he stops where he is until it is up, so the hold never lands mid step
    if (!kern.hurry && view.ready && !stageReady) return drawKern();
    if (!kern.hurry && meter.startedAt >= 0 && loaded()) hurry();
    var spare = dt;
    while (kern.move && phase === 'load') {
      var m = kern.move;
      m.t += spare;
      var ms = MOVES[m.kind](m, m.t);
      if (m.t < ms) break;
      spare = m.t - ms;
      kern.queue = kern.queue.concat(plan(m));
      kern.move = kern.queue.shift() || null;
      if (kern.move) kern.move.t = 0;
    }
    if (phase === 'load') drawKern();
  }

  // ── The hand over ───────────────────────────────────────────────────────
  // white and bay: he holds at the centre, then a curtain of pure black closes over him, his line
  // and the words from left and right and meets in the middle. Each panel carries its own copy of
  // the header and the skip link in white, clipped to the panel, so each letter turns white exactly
  // where the curtain's edge passes it. It stays shut while the stage starts up under it. Then it
  // opens on the paper with the opening shot's Kern full size (the letters back to ink as the edges
  // pass), held, then the reveal out of the paper (white); or it goes in one frame on the stage's own
  // black and the reveal comes straight out of it, his bay first, the header staying white (bay).
  // grow: at the centre he strikes the opening shot's pose: the stage's own canvas, its flat first
  // frame, shown in the same frame as the walking drawing goes, scaled to his walking height with
  // the floor between the 3D Kern's feet on his line. It holds, then grows to its own size and
  // place as the reveal plays. In all three the header swaps to off white once the room is behind it.
  var hand = { at: -1, struck: false, from: null, to: null, s0: 1, played: -1, shut: false, lit: false };
  var panels = Array.prototype.slice.call(el.curtain.children);

  function strike() {
    kern.facing = 1;
    show(kern.stand);
    drawKern();
    var box = el.kern.getBoundingClientRect(), ink = kern.poses[kern.stand].getBoundingClientRect();
    var to = Stage.kernRect();
    hand.struck = true;
    hand.from = { x: box.left + kern.hip * kern.scale, y: box.bottom };
    hand.to = { x: to.footX, y: to.bottom };
    hand.s0 = ink.height / to.height;
    el.kern.style.visibility = 'hidden';
    el.stage.style.transformOrigin = '0 0';
    grow(0);
    el.stage.style.opacity = '1';
  }

  // the canvas at t of the growth: its point between his feet carried from his line to its own place,
  // off at once from the hold and settling onto it (an ease out, no overshoot)
  function grow(t) {
    var e = easeOut(t), k = lerp(hand.s0, 1, e);
    var x = lerp(hand.from.x, hand.to.x, e), y = lerp(hand.from.y, hand.to.y, e);
    el.stage.style.transform = t >= 1 ? '' : 'translate(' + (x - k * hand.to.x).toFixed(2) + 'px,' + (y - k * hand.to.y).toFixed(2) + 'px) scale(' + k.toFixed(5) + ')';
  }

  function begin(now) {
    phase = 'handover';
    hand.at = now;
    if (OUT === 'grow') return play(now);
    // each panel: the header and the skip link as they stand, white (sightline.css .curtain)
    panels.forEach(function (panel) {
      [el.top, el.skip].forEach(function (node) {
        var copy = node.cloneNode(true);
        copy.removeAttribute('id');
        copy.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
        panel.appendChild(copy);
      });
    });
    drawCurtain(0);
    el.curtain.hidden = false;
  }

  // how far shut, 0 open to 1 met in the middle, t ms into the hand over
  function curtainAt(t) {
    var c = CURTAIN, opens = c.close + c.shut;
    if (t < c.close) return Math.pow(t / c.close, c.ease);
    if (t < opens || OUT === 'bay') return 1;
    return Math.pow(1 - clamp((t - opens) / c.open, 0, 1), c.ease);
  }

  // each panel clipped to its side in its own box's terms (never the window's measure, which a phone
  // may round apart from the box), reaching CURTAIN.meet px past the middle once shut, so the two
  // overlap and no fraction of a device pixel shows between them at any width or pixel ratio
  function drawCurtain(k) {
    var rest = 'calc(' + (100 - 50 * k).toFixed(4) + '% - ' + (CURTAIN.meet * k).toFixed(3) + 'px)';
    panels[0].style.clipPath = 'inset(0 ' + rest + ' 0 0)';
    panels[1].style.clipPath = 'inset(0 0 0 ' + rest + ')';
  }

  function play(now, opts) {
    hand.played = now;
    Stage.play(opts);
  }

  // the room is behind the header (Stage.openAt past half at the logo, the door line and the skip
  // link): the header is off white from here, and the titles may come
  function roomUp() {
    if (hand.played < 0 || hand.lit) return;
    hand.lit = [el.top.querySelector('.logo'), el.top.querySelector('.door'), el.skip].every(function (node) {
      var r = node.getBoundingClientRect();
      return Stage.openAt(r.left + r.width / 2, r.top + r.height / 2) >= 0.5;
    });
    if (hand.lit) root.classList.add('on-room');
  }

  function toShow() {
    phase = 'show';
    root.classList.add('is-show');
  }

  function handover(now) {
    var t = now - hand.at;
    if (OUT === 'grow') {
      var g = clamp(t / HANDOVER.grow, 0, 1);
      grow(g);
      var rest = 1 - smooth(g / HANDOVER.fade);
      el.fill.parentNode.style.opacity = rest.toFixed(3);
      el.status.style.opacity = rest.toFixed(3);
      if (g >= 1) {
        el.loader.hidden = true;
        toShow();
      }
      return;
    }
    var c = CURTAIN, opens = c.close + c.shut;
    if (!hand.shut && t >= c.close) {
      // shut: the loader goes under it, the stage's canvas takes its place and starts up, drawing
      // its first frame until the reveal moves, which starts where the plan has it whatever this frame
      hand.shut = true;
      el.loader.hidden = true;
      el.stage.style.opacity = '1';
      play(now, OUT === 'bay' ? { from: 'ink', lead: opens - t } : { from: 'paper', lead: opens + c.open + c.hold - t, ms: c.reveal });
    }
    if (OUT === 'bay' && t >= opens) {
      // the curtain goes in one frame on the stage's own black, the header white from here
      root.classList.add('on-room');
      return endCurtain();
    }
    drawCurtain(curtainAt(t));
    if (t >= opens + c.open) endCurtain();
  }

  // the hand over is done with the curtain: the stage's own from here
  function endCurtain() {
    el.curtain.hidden = true;
    panels.forEach(function (panel) { panel.textContent = ''; });
    toShow();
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
      var t = titles[id], want = phase === 'show' && hand.lit && root.classList.contains('on-room') && id === facing ? 1 : 0;
      t.v = clamp(t.v + (want ? 1 : -1.6) * dt / TITLE_FADE, 0, 1);
      var e = smooth(t.v);
      t.node.style.opacity = e.toFixed(3);
      t.node.style.transform = 'translateY(' + ((1 - e) * 10).toFixed(1) + 'px)';
    });
  }

  // ── The exit, in two steps: the hall goes back and away; then the page comes in ──
  var out = { at: -1, ms: 1100, page: EXIT.page, gone: -1 };

  // fast: the skip's exit, in SKIP.fast of the time
  function leave(fast) {
    if (phase !== 'show') return;
    var k = fast === true ? SKIP.fast : 1;
    phase = 'exit';
    out.at = clock.t;
    out.ms = (Stage.exitMs || out.ms) * k;
    out.page = EXIT.page * k;
    root.classList.remove('is-show');
    Promise.resolve(Stage.exit(out.ms)).then(function () { out.gone = clock.t; });
  }

  function away(now) {
    // the header swaps back to ink, at once, as the paper closing in round the hall reaches it
    var f = (now - out.at) / out.ms;
    if (f >= EXIT.header) root.classList.remove('on-room');
    el.skip.style.opacity = (1 - clamp(f / EXIT.skip, 0, 1)).toFixed(3);
    if (out.gone >= 0) pageIn(now);
  }

  // The page comes in: it fades up and rises a little, then is the page.
  function pageIn(now) {
    var e = easeOut((now - out.gone) / out.page);
    el.page.style.opacity = e.toFixed(3);
    el.page.style.transform = 'translateY(' + ((1 - e) * EXIT.rise).toFixed(2) + 'px)';
    if (e >= 1) toPage();
  }

  function toPage() {
    phase = 'page';
    el.page.style.opacity = el.page.style.transform = '';
    el.page.inert = false;
    root.classList.add('is-page');
  }

  // ── Skip intro ──────────────────────────────────────────────────────────
  // During the load: the loader goes in one frame (a cut: nothing of Kern passes through grey), the
  // hall's fetches stop, the page comes in once its faces are here (SKIP.wait at the most). During
  // the turntable: the exit, faster.
  function skip() {
    if (phase === 'show') return leave(true);
    if (phase !== 'load' && phase !== 'handover') return;
    meter.skipped = true;
    meter.abort.abort();
    if (Stage) Stage.exit(0);
    phase = 'skip';
    out.at = clock.t;
    out.page = EXIT.page;
    root.classList.remove('is-show', 'on-room');
    el.stage.style.opacity = '0';
    el.curtain.hidden = true;
    el.loader.hidden = true;
    el.skip.style.visibility = 'hidden';
    if (meter.startedAt < 0) load();            // before the beat: the manifest for the page's own files
    else if (meter.files.length) pageAssets();  // else the manifest's own handler sends for them
  }

  function skipping(now) {
    if (out.gone < 0 && (pageReady() || now - out.at >= SKIP.wait)) out.gone = now;
    if (out.gone >= 0) pageIn(now);
  }

  el.skip.addEventListener('click', skip);

  window.addEventListener('wheel', function (e) {
    if (phase === 'page') return;
    e.preventDefault();
    leave();
  }, { passive: false });
  el.stage.addEventListener('click', function () { leave(false); });
  window.addEventListener('keydown', function (e) {
    // unmarked: Left and Right turn the hall one giant back or on, by hand from then on (Stage.turn,
    // which waits for the turntable); never with a modifier, which the browser keeps
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && phase === 'show' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      Stage.turn(e.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    if (phase === 'page' || e.target !== document.body) return;
    if (['ArrowDown', 'PageDown', 'End', ' ', 'Spacebar'].indexOf(e.key) < 0) return;
    e.preventDefault();
    leave();
  });

  // ── One frame ───────────────────────────────────────────────────────────
  function tick(dt) {
    clock.t += dt;
    var now = clock.t;
    if (phase === 'load') loading(dt);
    if (phase === 'handover') handover(now);
    if (phase === 'handover' || phase === 'show') roomUp();
    if (phase === 'exit') away(now);
    if (phase === 'skip') skipping(now);
    fadeTitles(dt);
  }

  function loading(dt) {
    var real = at();
    if (meter.startedAt >= 0) {
      var t = totals();
      var s = meter.samples;
      if (!s.length || s[s.length - 1][1] !== t.got) s.push([real, t.got]);
      while (s.length > 2 && real - s[1][0] > LOADER.window * 2) s.shift();

      var want = t.planned && t.of ? (t.ready ? 1 : t.got / t.of) : 0;
      var gap = want - view.fill, sec = dt / 1000;
      view.fill += Math.sign(gap) * Math.min(Math.abs(gap), Math.max(Math.abs(gap) * (1 - Math.exp(-sec / LOADER.fill)), sec * LOADER.fillMin));
      view.ready = t.ready;
      el.fill.style.transform = 'scaleX(' + view.fill.toFixed(4) + ')';
      el.fill.parentNode.setAttribute('aria-valuenow', String(t.ready ? 100 : Math.floor(want * 100)));
      if (clock.t - view.wordsAt >= LOADER.words || t.ready) {
        var w = words(t, real);
        if (el.status.textContent !== w) el.status.textContent = w;
        view.wordsAt = clock.t;
      }
    }
    if (meter.files.length) adopt();
    walk(dt);
  }

  function frame(ts) {
    window.requestAnimationFrame(frame);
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
    exit: leave,
    state: function () {
      var t = totals();
      return {
        time: clock.t, phase: phase, got: t.got, of: t.of, ready: t.ready, label: t.label, words: el.status.textContent,
        shell: meter.shell, manifest: meter.manifest && meter.manifest.got, startedAt: meter.startedAt, cost: meter.cost, gaps: meter.gaps,
        files: meter.files.map(function (f) { return { id: f.id, bytes: f.bytes, got: f.got, done: f.done }; }),
        stageReady: stageReady, facing: facing, skipped: meter.skipped,
        kern: { move: kern.move && kern.move.kind, where: kern.where, facing: kern.facing, pose: kern.pose, x: kern.x },
        exit: { at: out.at, gone: out.gone, page: +(el.page.style.opacity || (phase === 'page' ? 1 : 0)) },
        header: ['.logo', '.line'].map(function (s) {
          var r = el.top.querySelector(s).getBoundingClientRect();
          return [r.left, r.top, r.width, r.height].map(function (v) { return Math.round(v * 100) / 100; });
        })
      };
    }
  };

  // ── Start: he faces us at first paint; a beat later the fetches start and he sets off left ──
  // A calm start: the page is there from first paint (sightline.css) and only its own faces and
  // pictures are fetched.
  if (root.classList.contains('is-calm')) {
    meter.skipped = true;
    load();
    toPage();
  } else {
    measureKern();
    kern.queue = [{ kind: 'go' }, { kind: 'toSide', dir: -1 }, { kind: 'step' }];
    kern.move = { kind: 'face', ms: WALK.beat, t: 0 };
    show(kern.front);
    drawKern();
  }
  clock.last = performance.now();
  window.requestAnimationFrame(frame);
  window.addEventListener('resize', function () { if (phase === 'load') { measureKern(); kern.x = kern.where * kern.step * kern.scale; drawKern(); } });
})();

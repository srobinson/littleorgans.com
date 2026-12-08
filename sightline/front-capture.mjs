// Written by tm/frontend (claude-opus-5-5).
// Sightline's evidence captures, driven over the Chrome DevTools protocol: a fresh headless Chrome
// for Testing each run (a cold cache), 1440 x 900 at device scale 1 unless told otherwise.
//
//   node sightline/front-capture.mjs loader <url> <out-dir> [fast4g | none | <bytes per second>]
//     A cold load, by default under Chrome's Fast 4G (Network.emulateNetworkConditions with
//     DevTools' preset: 165 ms, 1,012,500 B/s down, 168,750 B/s up); "none" leaves the network
//     alone; a number sets the download rate at Fast 4G's latency. Writes frames/ (the page's own
//     screencast, each frame stamped), net.json (every byte arrival the browser saw) and page.json
//     (the loader's state every 50 ms; the page's paint and resource timing and the frame each
//     phase of the page and the stage, and of the hand over's lights, began, marks, at the end),
//     until the stage has played for a few seconds.
//
//   node sightline/front-capture.mjs steps <url> <out-dir> <plan.json> [width height]
//     The page opened with ?capture so its clock waits; each plan step can wait real time, wait
//     until an expression holds, evaluate script, send real input and take a screenshot, or run
//     frames: per frame, real pointer moves, wheels and clicks (Input.dispatchMouseEvent), one
//     clock step of dt, one screenshot. With "slow": S the network is Fast 4G slowed S times and
//     each frame waits for its own S x dt of real time since navigation, so the page's stepped
//     clock sees bytes arrive at the Fast 4G rate ("down": B/s sets a slower line). A step's "key"
//     presses a key on whatever has focus. A frames step's "recordWhen" (an expression) keeps frames
//     from the first frame it holds; "stopK" ends the run that many frames into the show. With
//     "reduceMotion": true the page is opened with prefers-reduced-motion: reduce. A route may act
//     by frame too: route(k, frame).
//
//   node sightline/front-capture.mjs accuracy <loader-dir> <serve.jsonl> <out.md> <out.mp4> <sha> [title]
//     Reads a loader run and front-serve.py's log of the same load: the loader's 100 percent total
//     beside the server's byte sum, what the network had done at first paint, and its percent and
//     time left over time beside the bytes the browser saw arrive; encodes the screencast at 30 fps
//     with each frame held as long as it was.
//
// Chrome is always closed through the protocol (Browser.close), never killed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = '/Users/alphab/.agent-browser/browsers/chrome-156.0.8078.47/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const PORT = 9373;
const FAST_4G = { offline: false, latency: 60 * 2.75, downloadThroughput: 9e6 / 8 * 0.9, uploadThroughput: 1.5e6 / 8 * 0.9 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the keys a steps plan can press, as Input.dispatchKeyEvent takes them
const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  ' ': { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }
};

async function launch(width, height) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'front-capture-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', `--window-size=${width},${height}`,
    '--disable-features=MacAppCodeSignClone', '--enable-unsafe-swiftshader', 'about:blank'
  ], { stdio: 'ignore' });
  let targets = [];
  for (let i = 0; i < 100 && !targets.length; i++) {
    await sleep(100);
    try { targets = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter((t) => t.type === 'page'); } catch { /* not up yet */ }
  }
  if (!targets.length) throw new Error('chrome did not come up');
  const version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const page = await connect(targets[0].webSocketDebuggerUrl);
  const browser = await connect(version.webSocketDebuggerUrl);
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const close = async () => {
    try { await browser.send('Browser.close'); } catch { /* already gone */ }
    await new Promise((r) => (chrome.exitCode !== null ? r() : chrome.once('exit', r)));
    fs.rmSync(profile, { recursive: true, force: true });
  };
  return { page, close };
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const waiting = new Map(), handlers = {};
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      const [r, j] = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.error ? j(new Error(msg.error.message)) : r(msg.result);
    } else if (msg.method && handlers[msg.method]) handlers[msg.method].forEach((h) => h(msg.params));
  };
  return {
    send: (method, params = {}) => new Promise((r, j) => { const n = ++id; waiting.set(n, [r, j]); ws.send(JSON.stringify({ id: n, method, params })); }),
    on: (method, h) => { (handlers[method] ||= []).push(h); }
  };
}

async function evaluate(page, expression) {
  const r = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

async function loader(url, out, network = 'fast4g') {
  fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
  const { page, close } = await launch(1440, 900);
  try {
    const net = { requests: {}, clock: null }, frames = [], states = [];
    await page.send('Network.enable');
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    if (network !== 'none') await page.send('Network.emulateNetworkConditions', network === 'fast4g' ? FAST_4G : { ...FAST_4G, downloadThroughput: +network });
    // network times are monotonic seconds; requestWillBeSent pairs one with the wall clock
    page.on('Network.requestWillBeSent', (p) => {
      if (!net.clock) net.clock = p.wallTime - p.timestamp;
      net.requests[p.requestId] = { url: p.request.url, sent: p.timestamp, chunks: [] };
    });
    page.on('Network.responseReceived', (p) => { const q = net.requests[p.requestId]; if (q) { q.status = p.response.status; q.head = p.timestamp; } });
    page.on('Network.dataReceived', (p) => { const q = net.requests[p.requestId]; if (q) q.chunks.push([p.timestamp, p.dataLength, p.encodedDataLength]); });
    page.on('Network.loadingFinished', (p) => { const q = net.requests[p.requestId]; if (q) { q.end = p.timestamp; q.encoded = p.encodedDataLength; } });
    page.on('Page.screencastFrame', (p) => {
      const name = `f${String(frames.length).padStart(5, '0')}.jpg`;
      fs.writeFileSync(path.join(out, 'frames', name), Buffer.from(p.data, 'base64'));
      frames.push({ name, t: p.metadata.timestamp });
      page.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
    });
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 });
    // marks: the frame (ms from navigation) each phase of the page and of the stage began
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__marks = [];
      (function watch() {
        var page = window.sightline && window.sightline.state().phase, stage = null;
        try { stage = window.SightlineStage.state().phase; } catch (e) {}
        var l = document.getElementById('lights'), o = l ? +(l.style.opacity || 0) : 0, lights = o === 0 ? 'up' : o === 1 ? 'down' : 'dimming';
        var key = page + ':' + stage + ':' + lights, last = window.__marks[window.__marks.length - 1];
        if (!last || last.key !== key) window.__marks.push({ key: key, page: page, stage: stage, lights: lights, t: performance.now() });
        requestAnimationFrame(watch);
      })();` });
    await sleep(300);
    const start = Date.now() / 1000;
    await page.send('Page.navigate', { url });
    let shownAt = 0;
    while (Date.now() / 1000 - start < 30) {
      await sleep(50);
      let s = null;
      try {
        s = await evaluate(page, 'window.sightline ? Object.assign(window.sightline.state(), {wall: (performance.timeOrigin + performance.now()) / 1000}) : null');
      } catch { /* navigating */ }
      if (!s) continue;
      states.push(s);
      if (s.phase !== 'load' && s.phase !== 'handover' && !shownAt) shownAt = Date.now();
      if (shownAt && Date.now() - shownAt > 3500) break;
    }
    await page.send('Page.stopScreencast');
    await sleep(200);
    // what the page saw, on its own clock (ms from navigation): when it first painted, when each fetch began
    const timing = await evaluate(page, `({ paint: performance.getEntriesByType('paint').map((e) => [e.name, e.startTime]),
      resources: performance.getEntriesByType('resource').map((e) => [e.name, e.startTime, e.responseEnd, e.encodedBodySize]),
      navigation: performance.getEntriesByType('navigation').map((e) => [e.name, e.responseEnd, e.encodedBodySize, e.domContentLoadedEventEnd]),
      timeOrigin: performance.timeOrigin, marks: window.__marks })`);
    fs.writeFileSync(path.join(out, 'net.json'), JSON.stringify({ clock: net.clock, start, requests: Object.values(net.requests) }));
    fs.writeFileSync(path.join(out, 'page.json'), JSON.stringify({ frames, states, timing }));
    console.log(`${frames.length} frames, ${states.length} states, ${Object.keys(net.requests).length} requests`);
  } finally {
    await close();
  }
}

async function steps(url, out, planFile, width = 1440, height = 900) {
  fs.mkdirSync(out, { recursive: true });
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  const { page, close } = await launch(+width, +height);
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    const S = plan.slow || 1;
    if (plan.throttle || plan.slow || plan.down) {
      const net = plan.down ? { ...FAST_4G, downloadThroughput: plan.down } : FAST_4G;   // "down": a slower line than Fast 4G, B/s
      await page.send('Network.enable');
      await page.send('Network.emulateNetworkConditions', { ...net, latency: net.latency * S, downloadThroughput: net.downloadThroughput / S, uploadThroughput: net.uploadThroughput / S });
    }
    if (plan.reduceMotion) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
    // the page's console warnings and errors (a shader that does not compile says so here), in console.jsonl
    page.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'warning' || p.type === 'error') fs.appendFileSync(path.join(out, 'console.jsonl'), JSON.stringify({ type: p.type, text: p.args.map((a) => a.value ?? a.description).join(' ').slice(0, 4000) }) + '\n');
    });
    const startedAt = Date.now();
    await page.send('Page.navigate', { url });
    let frame = 0, paceFrom = 0, showAt = -1, pageAt = -1;
    for (const step of plan.steps) {
      if (step.wait) await sleep(step.wait);
      if (step.until) for (let i = 0; i < 600 && !(await evaluate(page, step.until).catch(() => false)); i++) await sleep(50);
      if (step.move) await mouse('mouseMoved', step.move[0], step.move[1]);
      if (step.key) {    // a real key press on whatever has focus: "Enter", " ", "ArrowLeft" or "ArrowRight"
        const k = KEYS[step.key];
        await page.send('Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...k });
        await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k.key, code: k.code, windowsVirtualKeyCode: k.windowsVirtualKeyCode });
      }
      if (step.eval) step.result = await evaluate(page, step.eval);
      if (step.shot) {
        const r = await page.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(out, step.shot), Buffer.from(r.data, 'base64'));
      }
      if (step.log) console.log(step.shot || '', JSON.stringify(step.result));
      // A run of frames: real pointer input, one clock step, then screenshots. k counts frames since
      // the stage began to play (phase "show"), so pointer routes and stills follow the show however
      // long the load took. route(k, frame) returns [x, y] or [x, y, "wheel" | "click"].
      if (step.frames) {
        const f = step.frames, route = f.mouse ? eval(f.mouse) : null, shots = (f.shots || []).slice();
        let recording = false;   // recordWhen: frames are kept from the first frame its expression holds
        for (let i = 0; i < (f.count || 1e6); i++, frame++) {
          if (!paceFrom) paceFrom = Date.now();
          if (S > 1) { const due = paceFrom + frame * f.dt * S; if (Date.now() < due) await sleep(due - Date.now()); }
          const phase = await evaluate(page, 'window.sightline.state().phase');
          if (phase === 'show' && showAt < 0) showAt = frame;
          if (phase === 'page' && pageAt < 0) pageAt = frame;
          if (f.until && phase === f.until) break;
          if (pageAt >= 0 && f.after != null && frame - pageAt >= f.after) break;
          const k = showAt < 0 ? -1 : frame - showAt;
          const p = route ? route(k, frame) : null;
          if (p) {
            await mouse('mouseMoved', p[0], p[1]);
            if (p[2] === 'wheel') await mouse('mouseWheel', p[0], p[1], { deltaX: 0, deltaY: 120 });
            if (p[2] === 'click') { await mouse('mousePressed', p[0], p[1], { button: 'left', clickCount: 1 }); await mouse('mouseReleased', p[0], p[1], { button: 'left', clickCount: 1 }); }
          }
          await evaluate(page, `window.sightline.tick(${f.dt})`);
          if (f.stopK != null && k >= f.stopK) break;
          if (f.recordWhen && !recording) recording = await evaluate(page, f.recordWhen);
          if (f.record && k >= (f.recordFrom ?? -1) && (!f.recordWhen || recording)) {
            const r = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
            fs.writeFileSync(path.join(out, `${f.record}${String(frame).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
          }
          for (let s = 0; s < shots.length; s++) {
            const shot = shots[s];
            if (shot.k != null ? shot.k !== k : !(await evaluate(page, shot.when))) continue;
            const measured = shot.eval ? await evaluate(page, shot.eval) : null;
            const r = await page.send('Page.captureScreenshot', { format: 'png' });
            fs.writeFileSync(path.join(out, shot.name), Buffer.from(r.data, 'base64'));
            fs.appendFileSync(path.join(out, 'shots.jsonl'), JSON.stringify({ name: shot.name, frame, k, measured, state: await evaluate(page, 'window.sightline.state()') }) + '\n');
            if (shot.then) await evaluate(page, shot.then);
            shots.splice(s--, 1);
          }
          if (f.log) fs.appendFileSync(path.join(out, 'frames.jsonl'), JSON.stringify(Object.assign({ frame, k, real: Date.now() - startedAt }, await evaluate(page, f.log))) + '\n');
          if (f.count == null && !shots.length && f.after == null && !f.until) break;
        }
      }
    }
  } finally {
    await close();
  }
}

async function accuracy(dir, serveLog, outMd, outMp4, sha, title = 'a cold load under Fast 4G') {
  const { execFileSync } = await import('node:child_process');
  const net = JSON.parse(fs.readFileSync(path.join(dir, 'net.json'), 'utf8'));
  const page = JSON.parse(fs.readFileSync(path.join(dir, 'page.json'), 'utf8'));
  const { states, timing } = page;
  const frames = page.frames.filter((f) => f.t >= timing.timeOrigin / 1000);   // from navigation: the blank tab before it is left out
  const served = fs.readFileSync(serveLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const wall = (mono) => mono + net.clock;
  const nav = wall(Math.min(...net.requests.map((r) => r.sent)));
  // every chunk the browser saw arrive, in order: [seconds from navigation, body bytes]
  const fetched = net.requests.filter((r) => !/^(data|blob):/.test(r.url));
  const chunks = fetched.flatMap((r) => r.chunks.map((c) => [wall(c[0]) - nav, c[1], r.url])).sort((a, b) => a[0] - b[0]);
  // the first state the line of words says it (the words are written on the next frame after the last byte)
  const done = states.find((s) => s.ready && s.got === s.of && /^Loaded/.test(s.words)) || states.find((s) => s.ready && s.got === s.of);
  const lastByte = chunks[chunks.length - 1][0];
  const kb = (b) => (b / 1000).toFixed(1);
  const rows = [];
  for (const s of states) {
    const t = s.wall - nav;
    if (s.phase !== 'load' || (rows.length && t - rows[rows.length - 1].t < 0.1)) continue;
    const seen = chunks.filter((c) => c[0] <= t).reduce((a, c) => a + c[1], 0);
    rows.push({ t, seen, s });
  }
  const sum = served.reduce((a, q) => a + q.body, 0);
  // first paint against the fetches, on the page's own clock (ms from navigation)
  const paint = Object.fromEntries(timing.paint);
  const doc = timing.navigation[0];
  const firstFetch = timing.resources.filter((r) => !/^(data|blob):/.test(r[0])).sort((a, b) => a[1] - b[1])[0];
  const netAt = (ms) => fetched.filter((r) => wall(r.sent) - (timing.timeOrigin / 1000) <= ms / 1000).map((r) => new URL(r.url).pathname);
  const total = done ? done.of : NaN;
  const lines = [
    'Written by tm/frontend (claude-opus-5-5).', '',
    `# Loader accuracy: ${title}`, '',
    `Commit \`${sha}\`. One cold load of \`http://127.0.0.1:8773/sightline/\` in a fresh headless Chrome for Testing 156 profile (no cache), served by \`sightline/front-serve.py\`, which logs the body bytes it writes per request. Made with \`node sightline/front-capture.mjs loader\` then \`accuracy\`; \`${path.basename(outMp4)}\` is the page's own screencast of the same load.`, '',
    '## First paint, before any fetch', '',
    `Read from the page's own Performance timeline (ms from navigation): the document had arrived at ${doc[1].toFixed(0)} ms; first paint at ${(paint['first-paint'] || NaN).toFixed(0)} ms and first contentful paint at ${(paint['first-contentful-paint'] || NaN).toFixed(0)} ms; the first fetch after the document, \`${firstFetch ? new URL(firstFetch[0]).pathname : 'none'}\`, began at ${firstFetch ? firstFetch[1].toFixed(0) : 'n/a'} ms, ${firstFetch ? (firstFetch[1] - paint['first-paint']).toFixed(0) : 'n/a'} ms after first paint. Requests DevTools saw sent by first paint: ${netAt(paint['first-paint']).map((p) => '\`' + p + '\`').join(', ')}.`, '',
    '## The total at 100 percent', '',
    `- Loader at 100 percent: **${total.toLocaleString('en-US')} bytes** (\`${done ? done.words : 'never reached'}\`).`,
    `- Server log, every request of the load: **${sum.toLocaleString('en-US')} bytes** of body in ${served.length} requests.`,
    `- ${total === sum ? 'Equal, to the byte.' : `Difference: ${(sum - total).toLocaleString('en-US')} bytes.`}`, '',
    '| Request | Server body bytes | Loader counted it as |', '|---|---:|---|',
    ...served.map((q) => `| \`${q.path}\` | ${q.body.toLocaleString('en-US')} | ${/manifest\.json$/.test(q.path) ? 'the manifest, streamed' : /^\/sightline\/(\?.*)?$/.test(q.path) ? 'the page itself (Resource Timing)' : 'a manifest asset, streamed'} |`), '',
    '## Percent and time left against real arrival', '',
    `Times are seconds from navigation, read every 50 ms or so while the load ran. "Arrived" is every body byte the browser had received by then from the server (DevTools \`Network.dataReceived\`), "loader counted" what the page had counted, "loader shows" its line of words. The last byte arrived at ${lastByte.toFixed(2)} s; "really left" is the time from each row to it.`, '',
    `The words are rewritten every 150 ms so they can be read, and hold still while the stage's script runs and sets up on the main thread (${(done && done.cost || []).map((c) => `${c[0]} ${Math.round(c[2])} ms`).join(', ')}); the line under Kern follows the counted bytes every frame.`, '',
    '| t (s) | Arrived (kB) | Loader counted (kB) | Loader shows | Real percent | Really left (s) |', '|---:|---:|---:|---|---:|---:|',
    ...rows.map(({ t, seen, s }) => `| ${t.toFixed(2)} | ${kb(seen)} | ${kb(s.got)} | ${s.words || '(no words yet)'} | ${total ? Math.floor(seen / total * 100) + '%' : ''} | ${Math.max(0, lastByte - t).toFixed(2)} |`),
    ''
  ];
  fs.writeFileSync(outMd, lines.join('\n'));
  // the screencast, each frame held until the next, as 30 fps
  const list = frames.map((f, i) => `file '${path.join(dir, 'frames', f.name)}'\nduration ${((frames[i + 1] ? frames[i + 1].t : f.t + 1) - f.t).toFixed(4)}`).join('\n') + `\nfile '${path.join(dir, 'frames', frames[frames.length - 1].name)}'\n`;
  fs.writeFileSync(path.join(dir, 'concat.txt'), list);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'concat.txt'), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-movflags', '+faststart', outMp4]);
  console.log(`total ${total} server ${sum} rows ${rows.length}`);
}

const [mode, ...args] = process.argv.slice(2);
const run = { loader, steps, accuracy }[mode];
if (!run) { console.error('usage: front-capture.mjs loader|steps ...'); process.exit(2); }
await run(...args);

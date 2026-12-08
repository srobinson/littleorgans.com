// Written by tm/frontend (claude-opus-5-5).
// Sightline's evidence captures, driven over the Chrome DevTools protocol: a fresh headless Chrome
// for Testing each run (a cold cache), 1440 x 900 at device scale 1 unless told otherwise.
//
//   node sightline/front-capture.mjs loader <url> <out-dir>
//     A cold load under Chrome's Fast 4G (Network.emulateNetworkConditions with DevTools' preset:
//     165 ms, 1,012,500 B/s down, 168,750 B/s up). Writes frames/ (the page's own screencast,
//     each frame stamped), net.json (every byte arrival the browser saw) and page.json (the
//     loader's state every 50 ms), until the stage has played for a few seconds.
//
//   node sightline/front-capture.mjs steps <url> <out-dir> <plan.json> [width height]
//     The page opened with ?capture so its clock waits; each plan step can wait real time, wait
//     until an expression holds, evaluate script, send real input and take a screenshot, or run
//     frames: per frame, real pointer moves, wheels and clicks (Input.dispatchMouseEvent), one
//     clock step of dt, one screenshot. With "slow": S the network is Fast 4G slowed S times and
//     each frame waits for its own S x dt of real time since navigation, so the page's stepped
//     clock sees bytes arrive at the Fast 4G rate.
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

async function loader(url, out) {
  fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
  const { page, close } = await launch(1440, 900);
  try {
    const net = { requests: {}, clock: null }, frames = [], states = [];
    await page.send('Network.enable');
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Network.emulateNetworkConditions', FAST_4G);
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
    fs.writeFileSync(path.join(out, 'net.json'), JSON.stringify({ clock: net.clock, start, requests: Object.values(net.requests) }));
    fs.writeFileSync(path.join(out, 'page.json'), JSON.stringify({ frames, states }));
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
    if (plan.throttle || plan.slow) {
      await page.send('Network.enable');
      await page.send('Network.emulateNetworkConditions', { ...FAST_4G, latency: FAST_4G.latency * S, downloadThroughput: FAST_4G.downloadThroughput / S, uploadThroughput: FAST_4G.uploadThroughput / S });
    }
    const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
    const startedAt = Date.now();
    await page.send('Page.navigate', { url });
    let frame = 0, paceFrom = 0;
    for (const step of plan.steps) {
      if (step.wait) await sleep(step.wait);
      if (step.until) for (let i = 0; i < 600 && !(await evaluate(page, step.until).catch(() => false)); i++) await sleep(50);
      if (step.move) await mouse('mouseMoved', step.move[0], step.move[1]);
      if (step.eval) step.result = await evaluate(page, step.eval);
      if (step.shot) {
        const r = await page.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(out, step.shot), Buffer.from(r.data, 'base64'));
      }
      if (step.log) console.log(step.shot || '', JSON.stringify(step.result));
      // a run of frames: input, one clock step, one screenshot; numbered on from the last run
      if (step.frames) {
        const f = step.frames, path_ = f.mouse ? eval(f.mouse) : null;
        for (let i = 0; i < f.count; i++, frame++) {
          if (!paceFrom) paceFrom = Date.now();
          if (S > 1) { const due = paceFrom + frame * f.dt * S; if (Date.now() < due) await sleep(due - Date.now()); }
          const p = path_ ? path_(i) : null;
          if (p) await mouse('mouseMoved', p[0], p[1]);
          if (f.wheelAt === i) await mouse('mouseWheel', p ? p[0] : 700, p ? p[1] : 450, { deltaX: 0, deltaY: 120 });
          if (f.clickAt === i) { await mouse('mousePressed', p[0], p[1], { button: 'left', clickCount: 1 }); await mouse('mouseReleased', p[0], p[1], { button: 'left', clickCount: 1 }); }
          if (f.each) await evaluate(page, `(${f.each})(${i})`);
          await evaluate(page, `window.sightline.tick(${f.dt})`);
          const r = await page.send('Page.captureScreenshot', { format: f.format || 'jpeg', quality: 92 });
          fs.writeFileSync(path.join(out, `${f.prefix}${String(frame).padStart(5, '0')}.${f.format || 'jpg'}`), Buffer.from(r.data, 'base64'));
          if (f.log) fs.appendFileSync(path.join(out, `${f.prefix}log.jsonl`), JSON.stringify(Object.assign({ frame, real: Date.now() - startedAt }, await evaluate(page, f.log))) + '\n');
        }
      }
    }
  } finally {
    await close();
  }
}

const [mode, ...args] = process.argv.slice(2);
const run = { loader, steps }[mode];
if (!run) { console.error('usage: front-capture.mjs loader|steps ...'); process.exit(2); }
await run(...args);

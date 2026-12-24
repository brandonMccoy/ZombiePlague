// Runs a script inside the game in a hidden Chrome that uses the real graphics card, and saves pictures of it.
//   npm run dev -- --port 5199
//   node tools/shoot.mjs scene.js [out folder] [width] [height]
// The script is the body of an async function (game, snap, tools). `await snap('name')` saves what is on the canvas.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [script, out = 'art/renders/aaa', w = 1600, h = 900] = process.argv.slice(2);
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const url = process.env.GAME ?? 'http://localhost:5199/';
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'zp-')), port = 9300 + Math.floor(Math.random() * 400);
const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${w},${h}`, '--mute-audio',
  '--no-first-run', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let code = 0;
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await wait(200);
    page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve) => { waiting.set(++id, resolve); ws.send(JSON.stringify({ id, method, params })); });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') console.log('THROWN', m.params.exceptionDetails.exception?.description?.slice(0, 1500));
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'log'].includes(m.params.type)) console.log(m.params.type, m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1800));
    if (m.method === 'Runtime.bindingCalled') {
      const { name, data: picture } = JSON.parse(m.params.payload);
      writeFileSync(join(out, name), Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64'));
    }
  };
  await send('Runtime.enable');
  await send('Runtime.addBinding', { name: 'savePicture' });
  await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  const run = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) { code = 1; return `FAILED ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`; }
    return result.result.value;
  };
  for (let i = 0; i < 300; i++) { await wait(200); if (await run('!!window.zombiePlague')) break; }
  const body = readFileSync(script, 'utf8'), kit = readFileSync(new URL('./stage.js', import.meta.url), 'utf8');
  const answer = await run(`(async () => { ${kit}\nconst game = window.zombiePlague; const tools = stage(game); const snap = tools.snap;\n${body}\n})()`);
  if (answer !== undefined) console.log(typeof answer === 'string' ? answer : JSON.stringify(answer, null, 1));
  ws.close();
} finally {
  proc.kill();
  await wait(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold a file. */ }
}
process.exit(code);

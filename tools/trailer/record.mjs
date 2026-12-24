// Films the built game frame by frame, so the footage is smooth however long a frame takes, and saves the game's own sound beside it.
//   node tools/trailer/record.mjs <out folder> <take> [take...] [--every N]
// Takes are in takes.js. --every 20 keeps one frame in 20, for a quick look.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2), at = args.indexOf('--every');
const every = at < 0 ? 1 : +args.splice(at, 2)[1];
const [out, ...takes] = args;
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const url = process.env.GAME ?? pathToFileURL(resolve('dist/index.html')).href;
const profile = mkdtempSync(join(tmpdir(), 'zp-'));
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1920,1080', '--mute-audio', '--hide-scrollbars',
  '--no-first-run', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await wait(200);
    // Chrome picks a free port and writes it down, so several can film at once.
    const port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').then((t) => t.split('\n')[0], () => 0);
    page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map();
  await new Promise((r) => { ws.onopen = r; });
  let id = 0, wav = [];
  const send = (method, params = {}) => new Promise((done) => { waiting.set(++id, done); ws.send(JSON.stringify({ id, method, params })); });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') console.log('THROWN', m.params.exceptionDetails.exception?.description?.slice(0, 900));
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'log'].includes(m.params.type)) console.log(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 900));
    if (m.method === 'Runtime.bindingCalled') wav.push(Buffer.from(m.params.payload, 'base64'));
  };
  const run = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const here = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  await send('Runtime.enable'); await send('Page.enable');
  await send('Runtime.addBinding', { name: 'saveSound' });
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: here('./clock.js') });
  for (const take of takes) {
    const dir = join(out, take);
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url });
    for (let i = 0; i < 300; i++) { await wait(200); if (await run('!!window.zombiePlague && __film.quiet()').catch(() => false)) break; }
    await run(`window.__upgrades = ${here('../../src/data/upgrades.json')}.upgrades; 0`);
    await run(here('./takes.js'));
    const frames = await run(`__film.begin(${JSON.stringify(take)})`), t0 = Date.now();
    for (let f = 0; f < frames; f++) {
      const shoot = f % every === 0;
      await run(`__film.step(${f}, ${shoot})`);
      if (!shoot) continue;
      const { result } = await send('Page.captureScreenshot', { format: 'jpeg', quality: every > 1 ? 85 : 97, optimizeForSpeed: true });
      writeFileSync(join(dir, `${String(f).padStart(4, '0')}.jpg`), Buffer.from(result.data, 'base64'));
    }
    writeFileSync(join(dir, 'log.json'), await run('__film.report()'));
    if (every === 1) { wav = []; await run('__film.sound()'); writeFileSync(join(dir, 'sound.f32'), Buffer.concat(wav)); }
    console.log(take, frames, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + ' s', await run('__film.summary()'));
  }
  ws.close();
} finally {
  proc.kill();
  await wait(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold a file. */ }
}
process.exit(0);

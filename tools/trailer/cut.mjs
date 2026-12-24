// Puts the footage in order, grades it and adds the words. Saves one picture for every frame of the trailer.
//   node tools/trailer/cut.mjs <footage folder> <out folder> [--from N] [--to N] [--every N]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2), option = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : +args.splice(i, 2)[1]; };
const every = option('--every', 1), from = option('--from', 0), to = option('--to', 1800), [footage, out] = args;
const edit = JSON.parse(readFileSync(new URL('./edit.json', import.meta.url), 'utf8'));
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'zp-'));
const page = join(profile, 'cut.html');
writeFileSync(page, readFileSync(new URL('./cut.html', import.meta.url), 'utf8').replace('/*EDIT*/', `const EDIT = ${JSON.stringify(edit)}, FOOTAGE = ${JSON.stringify(pathToFileURL(resolve(footage)).href)};`));
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1920,1080', '--hide-scrollbars', '--allow-file-access-from-files', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let tab;
  for (let i = 0; i < 60 && !tab; i++) { await wait(200); // Chrome picks a free port and writes it down, so several can film at once.
    const port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').then((t) => t.split('\n')[0], () => 0);
    tab = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(); let id = 0;
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  const send = (method, params = {}) => new Promise((done) => { waiting.set(++id, done); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(page).href });
  await wait(700);
  for (let f = from; f < to; f += every) {
    const { result } = await send('Runtime.evaluate', { expression: `show(${f})`, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: every > 1 ? 85 : 97, optimizeForSpeed: true });
    writeFileSync(join(out, `${String(f).padStart(4, '0')}.jpg`), Buffer.from(shot.result.data, 'base64'));
  }
  ws.close();
} finally {
  proc.kill(); await wait(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold a file. */ }
}
process.exit(0);

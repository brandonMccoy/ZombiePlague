// Films the built game frame by frame while anchor.js plays it, so the footage is smooth however long a frame takes, and saves the game's own sound effects beside it.
//   node tools/gameplay/record.mjs scout <from> <to>                      plays fights without a picture and says how they went
//   node tools/gameplay/record.mjs film <out folder> <number> <from-to,from-to> [--every N]    films these seconds of that fight
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2), at = args.indexOf('--every'), every = at < 0 ? 1 : +args.splice(at, 2)[1], [what, ...rest] = args;
const url = process.env.GAME ?? pathToFileURL(resolve('dist/index.html')).href, profile = mkdtempSync(join(tmpdir(), 'zp-'));
const proc = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1920,1080', '--mute-audio', '--hide-scrollbars',
  '--no-first-run', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let code = 0;
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await wait(200);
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
  // The music is laid under the finished cut by mix.py, so it does not jump with the picture.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('zombieplague.settings', '{"music":0,"diagnostics":"off"}'); } catch { /* A blank page has no storage. */ }\n${here('./clock.js')}` });
  await send('Page.navigate', { url });
  const until = async (test, seconds) => { for (let i = 0; i < seconds * 5; i++) { await wait(200); if (await run(test).catch(() => false)) return; } throw new Error(`Never came: ${test}`); };
  await until('!!window.zombiePlague && __film.quiet()', 180);
  await run(`window.__upgrades = ${here('../../src/data/upgrades.json')}.upgrades; 0`);
  await run(here('./anchor.js'));
  await run(`(async () => { dispatchEvent(new KeyboardEvent('keydown', { code: 'F13', key: 'F13' })); const g = zombiePlague; await g.play(g.levels.find((l) => l.id === 'city'), true); })()`);
  await until('__film.quiet()', 180);
  await run('__film.freeze(1)');
  if (what === 'scout') {
    for (let n = +rest[0]; n <= +rest[1]; n++) {
      const r = await run(`__film.scout(${n}, ${process.env.HOW ?? '{}'})`);
      console.log(n, r.won ? 'WON ' : 'lost', r.seconds.toFixed(0) + ' s', 'boss left', Math.round(r.share * 100), 'hurt', r.hurt, 'health', r.left);
      if (process.env.LOG) writeFileSync(join(process.env.LOG, `fight-${n}.txt`), r.log.map((l) => l.join(' ')).join('\n'));
    }
  } else {
    const [out, n, spans] = rest, shots = spans.split(',').map((s) => s.split('-').map(Number)), end = Math.max(...shots.map((s) => s[1])), t0 = Date.now();
    rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
    await run(`(async () => { const g = zombiePlague, f = __film; f.date = ${n}; await g.play(g.levels.find((l) => l.id === 'city'), true); f.equip(g.world);
      const play = f.player(${n}, ${process.env.HOW ?? '{}'}), step = g.world.step.bind(g.world); let next = null;
      g.world.step = (input) => step(input, 1 / 60);
      g.input.device = 'gamepad';
      g.input.poll = () => ({ player: play(g.world), confirm: false, any: false, pause: false, map: false, recenter: false, zoom: 0, zoomStep: 0, grab: false, floorStep: 0, menuStep: 0, menuPick: null, menuRow: 0, menuHeld: 0, settings: false, back: false, typed: [] });
      const v = g.view; v.setQuality = () => {}; v.renderer.setPixelRatio(4 / 3); v.renderer.setSize(1920, 1080, false); v.post.resize(v.renderer.domElement.width, v.renderer.domElement.height);
      const css = document.createElement('style'); css.textContent = '#perf { display: none !important }'; document.head.append(css);
    })()`);
    let skipped = [];
    const skip = async () => { if (skipped.length) await run(`for (const f of ${JSON.stringify(skipped)}) { __film.heard = f / 60 + 0.001; __film.tick(); __film.animate(); }`); skipped = []; };
    for (let f = 0; f < end * 60; f++) {
      const t = f / 60, shoot = f % every === 0 && shots.some(([a, b]) => t >= a - 1e-6 && t < b);
      if (!shoot) { skipped.push(f); if (skipped.length === 60) await skip(); continue; }
      await skip();
      await run(`(async () => { __film.heard = ${t} + 0.001; __film.tick(); __film.animate(); await __film.shown(); })()`);
      const { result } = await send('Page.captureScreenshot', { format: 'jpeg', quality: every > 1 ? 80 : 97, optimizeForSpeed: true });
      writeFileSync(join(out, `${String(f).padStart(5, '0')}.jpg`), Buffer.from(result.data, 'base64'));
    }
    await skip();
    console.log(await run('JSON.stringify({ screen: zombiePlague.screen, boss: zombiePlague.world.anchor?.share, health: zombiePlague.world.player.health })'), ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    if (every === 1) { await run(`__film.sound(${end})`); writeFileSync(join(out, 'sound.f32'), Buffer.concat(wav)); }
  }
  ws.close();
} catch (error) { console.error(error); code = 1; } finally {
  proc.kill(); await wait(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold a file. */ }
}
process.exit(code);

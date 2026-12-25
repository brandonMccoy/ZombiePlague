// Cuts the recordings in art/library/mocap into the game's movements: src/assets/models/moves.json.
//   node tools/moves.mjs
// cmu:   CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu, free to use in products. BVH by Bruce Hahne.
//        Made with funding from NSF EIA-0196217.
// style: 100STYLE by Ian Mason, Sebastian Starke and Taku Komura, zenodo.org/records/8127870, CC BY 4.0. Cut, looped and laid on other bodies here.
import { writeFileSync } from 'node:fs';
import { cutLoop, findLoop, JOINTS, load, place, yawOf } from './mocap.mjs';

const LIB = new URL('../art/library/mocap/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), FPS = 30;
const path = (f) => (/^\d/.test(f) ? `${LIB}cmu/${f}.bvh` : `${LIB}style100/${f}.bvh`);
/** Walks: name, recording, shortest and longest loop in seconds, slowest it may go in metres a second. */
export const WALKS = [
  ...['Zombie', 'DragLeftLeg', 'DragRightLeg', 'Drunk', 'LimpLeft', 'LimpRight', 'BentForward', 'LeanLeft', 'LeanRight', 'Depressed', 'InTheDark', 'Dinosaur', 'Stiff'].map((s, i) => [`walker${i + 1}`, `${s}_FR`, 1.2, 4, 0.95]),
  ['walker14', '91_26', 1.2, 4, 0.8],
  ['runner1', 'Angry_FR', 0.55, 3, 2.2], ['runner2', 'Rushed_FR', 0.55, 3, 2.2], ['runner3', 'WildArms_FR', 0.55, 3, 1.6], ['runner4', '09_01', 0.55, 1, 2.5], ['runner5', '35_17', 0.55, 1.6, 2.5], ['runner6', '104_54', 0.55, 1.6, 2.5], ['runner7', '16_35', 0.55, 1, 2],
  ['hero1', '35_17', 0.55, 1.6, 2.5],
  ...['Heavyset', 'BigSteps', 'SwingShoulders', 'WideLegs'].map((s, i) => [`brute${i + 1}`, `${s}_FR`, 0.9, 4, 0.95]),
  ...['Heavyset', 'LegsApart', 'WideLegs'].map((s, i) => [`bloater${i + 1}`, `${s}_FR`, 0.9, 4, 0.9]),
];
/** Standing about: name, recording, seconds. */
export const STANDS = [['stand1', 'Zombie_ID', 4, 8], ['stand2', 'Drunk_ID', 4, 8], ['stand3', 'Depressed_ID', 4, 8], ['stand4', 'BentForward_ID', 4, 8], ['stand5', 'Stiff_ID', 4, 8]];
/** One-off movements: name, recording, seconds from, to, and when the blow lands. */
export const ACTS = [
  ['swipe1', '76_01', 5.4, 7.4, 6.4], ['swipe2', '76_02', 8.3, 9.5, 9.2], ['swipe3', '113_13', 4.6, 6, 5.3], ['slam1', '14_09', 8.75, 9.7, 9.08], ['slam2', '14_09', 25.35, 26.7, 25.95], ['slam3', '14_09', 19.7, 20.8, 20.05],
];

/** Rolls over the ground: name, recording, seconds from and to. The game itself moves the body along. */
export const ROLLS = [['roll1', '127_24', 0.42, 1.86]];

const list = [], numbers = [], cache = new Map();
const read = (f) => cache.get(f) ?? cache.set(f, load(path(f), FPS, 0.1)).get(f);
const put = (name, frames, more) => {
  list.push({ name, frames: frames.length, ...more });
  let last = null;
  for (const f of frames) {
    numbers.push(...[f.hips.x, f.drop, f.hips.z].map((v) => Math.round(Math.max(-3.9, Math.min(3.9, v)) * 8192)));
    for (const j of JOINTS) numbers.push(...f.turn[j].normalize().toArray().map((v) => Math.round(v * 32767)));
  }
};
for (const [name, file, least, most, go] of [...WALKS, ...STANDS]) {
  const all = read(file), at = findLoop(all, least, most, go ? { go: go / 0.82 } : { go: 0, still: true });
  if (!at) { console.log(name, file, 'has no loop'); continue; }
  const loop = cutLoop(all, at, !go);
  put(name, loop.frames, { seconds: loop.seconds, travel: loop.travel });
  console.log(name.padEnd(10), file.padEnd(18), `${loop.seconds.toFixed(2)} s, ${((loop.travel / loop.seconds) * 0.82).toFixed(2)} m/s, seam ${at.score.toFixed(3)}`);
}
for (const [name, file, from, to, hit] of ACTS) {
  const all = read(file), i = (t) => Math.round((t - 0.1) * FPS), { copy } = await import('./mocap.mjs'), frames = all.frames.slice(i(from), i(to)).map(copy), h = all.frames[i(hit)];
  place(frames, -yawOf(h.turn.hips.clone().multiply(h.turn.spine).multiply(h.turn.chest)), h.hips.x, h.hips.z);
  for (const f of frames) f.drop = Math.min(f.drop, -0.01); // Some leapt for it. The dead stay down.
  put(name, frames, { seconds: frames.length / FPS, travel: 0, hit: hit - from });
}
for (const [name, file, from, to] of ROLLS) {
  const all = read(file), i = (t) => Math.round((t - 0.1) * FPS), { copy } = await import('./mocap.mjs'), frames = all.frames.slice(i(from), i(to)).map(copy), way = frames.at(-1).hips.clone().sub(frames[0].hips);
  place(frames, -Math.atan2(way.x, way.z), frames[0].hips.x, frames[0].hips.z);
  for (const f of frames) f.hips.x = f.hips.z = 0;
  put(name, frames, { seconds: frames.length / FPS, travel: 0 });
}
writeFileSync(new URL('../src/assets/models/moves.json', import.meta.url), JSON.stringify({ list, data: Buffer.from(Int16Array.from(numbers).buffer).toString('base64') }));
console.log(list.length, 'movements,', Math.round(numbers.length * 2 / 1024), 'KB');

// Cuts more recordings for the splash film, from art/library/mocap into art/renders/splash/moves.json. See tools/moves.mjs for whose they are.
//   node tools/splash/moves.mjs
import { writeFileSync } from 'node:fs';
import { copy, cutLoop, findLoop, JOINTS, load, place, yawOf } from '../mocap.mjs';
const LIB = new URL('../../art/library/mocap/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), FPS = 30;
const path = (f) => (/^\d/.test(f) ? `${LIB}cmu/${f}.bvh` : `${LIB}style100/${f}.bvh`);
const LOOPS = [['swatBack', 'Swat_BW', 0.7, 3, 0.5], ['swatSide', 'Swat_SW', 0.6, 3, 0.4], ['swatRun', 'Swat_FR', 0.5, 2, 1.8], ['swatWalk', 'Swat_FW', 0.7, 3, 0.6], ['zombieRun', 'Zombie_FR', 0.55, 3, 1.2], ['dinoRun', 'Dinosaur_FR', 0.55, 3, 1.5], ['lunge', 'Lunge_FR', 0.55, 3, 1.5]];
const STANDS = [['swatStand', 'Swat_ID', 3, 7]];
const out = [];
const put = (name, frames, more) => out.push({ name, ...more, rows: frames.map((f) => [f.hips.x, f.drop, f.hips.z, ...JOINTS.flatMap((j) => f.turn[j].normalize().toArray())].map((v) => +v.toFixed(5))) });
for (const [name, file, least, most, go] of [...LOOPS, ...STANDS]) {
  const all = load(path(file), FPS, 0.1), at = findLoop(all, least, most, go ? { go: go / 0.82 } : { go: 0, still: true });
  if (!at) { console.log(name, 'has no loop'); continue; }
  const l = cutLoop(all, at, !go);
  // Which way the hips face while they travel along +z.
  let a = 0, b = 0; for (const f of l.frames) { const y = yawOf(f.turn.hips); a += Math.sin(y); b += Math.cos(y); }
  put(name, l.frames, { seconds: l.seconds, travel: l.travel });
  console.log(name, l.seconds.toFixed(2), 's', ((l.travel / l.seconds) * 0.82).toFixed(2), 'm/s, facing', ((Math.atan2(a, b) * 180) / Math.PI).toFixed(0), 'seam', at.score.toFixed(3));
}
writeFileSync(new URL('../../art/renders/splash/moves.json', import.meta.url), JSON.stringify(out));

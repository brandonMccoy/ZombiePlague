// Reads BVH motion capture and lays it on the game's joints. Used by moves.mjs.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

export const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'thighL', 'calfL', 'footL', 'thighR', 'calfR', 'footR'];
export const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', clavL: 'chest', armL: 'clavL', foreL: 'armL', handL: 'foreL', clavR: 'chest', armR: 'clavR', foreR: 'armR', handR: 'foreR', thighL: 'hips', calfL: 'thighL', footL: 'calfL', thighR: 'hips', calfR: 'thighR', footR: 'calfR' };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const AXES = { X: V(1, 0, 0), Y: V(0, 1, 0), Z: V(0, 0, 1) }, DOWN = V(0, -1, 0), D = Math.PI / 180;

// Our joint, the bone that turns it, and for limbs the bone at its far end.
const side = (S, L) => ({ cmu: { [`clav${S}`]: [`${L}Shoulder`], [`arm${S}`]: [`${L}Arm`, `${L}ForeArm`], [`fore${S}`]: [`${L}ForeArm`, `${L}Hand`], [`hand${S}`]: [`${L}Hand`, null], [`thigh${S}`]: [`${L}UpLeg`, `${L}Leg`], [`calf${S}`]: [`${L}Leg`, `${L}Foot`], [`foot${S}`]: [`${L}Foot`] },
  style: { [`clav${S}`]: [`${L}Collar`], [`arm${S}`]: [`${L}Shoulder`, `${L}Elbow`], [`fore${S}`]: [`${L}Elbow`, `${L}Wrist`], [`hand${S}`]: [`${L}Wrist`, null], [`thigh${S}`]: [`${L}Hip`, `${L}Knee`], [`calf${S}`]: [`${L}Knee`, `${L}Ankle`], [`foot${S}`]: [`${L}Ankle`] } });
const MAPS = {
  cmu: { hips: ['Hips'], spine: ['Spine'], chest: ['Spine1'], neck: ['Neck1'], head: ['Head'], ...side('L', 'Left').cmu, ...side('R', 'Right').cmu },
  style: { hips: ['Hips'], spine: ['Chest2'], chest: ['Chest4'], neck: ['Neck'], head: ['Head'], ...side('L', 'Left').style, ...side('R', 'Right').style },
};

function parse(text) {
  const [top, motion] = text.split('MOTION'), bones = [], stack = [];
  let channels = 0, end = null;
  for (const line of top.split('\n')) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'ROOT' || w[0] === 'JOINT') { const b = { name: w[1], parent: stack.at(-1) ?? null, order: [], at: 0 }; bones.push(b); stack.push(b); }
    else if (w[0] === 'End') { end = stack.at(-1); stack.push({ tip: true, of: end }); }
    else if (w[0] === 'OFFSET') { const b = stack.at(-1), v = V(+w[1], +w[2], +w[3]); if (b.tip) b.of.tip = v; else b.offset = v; }
    else if (w[0] === 'CHANNELS') { const b = stack.at(-1); b.order = w.slice(2); b.at = channels; channels += b.order.length; }
    else if (w[0] === '}') stack.pop();
  }
  const lines = motion.trim().split('\n'), n = +lines[0].split(':')[1], dt = +lines[1].split(':')[1];
  return { bones, dt, rows: lines.slice(2, 2 + n).map((l) => Float32Array.from(l.trim().split(/\s+/), Number)) };
}

/** Frames of `file` at `fps`: hips in leg lengths, every joint's turn against its parent, and where feet and hands are. */
export function load(file, fps = 30, from = 0, to = Infinity) {
  const { bones, dt, rows } = parse(readFileSync(file, 'utf8')), byName = Object.fromEntries(bones.map((b) => [b.name, b]));
  const map = MAPS[byName.LeftUpLeg ? 'cmu' : 'style'], rest = {};
  for (const j of JOINTS) {
    const [bone, far] = map[j];
    if (!byName[bone]) throw new Error(`${file} has no ${bone}: ${bones.map((b) => b.name)}`);
    let way = null;
    if (far) way = byName[far].offset; else if (far === null) way = byName[map[j.replace('hand', 'fore')][1]].offset;
    rest[j] = way ? Q().setFromUnitVectors(DOWN, way.clone().normalize()) : Q();
  }
  const long = byName[map.calfL[0]].offset.length() + byName[map.footL[0]].offset.length();
  const frames = [], count = Math.min(rows.length * dt, to);
  for (let t = from; t < count; t += 1 / fps) {
    const row = rows[Math.min(rows.length - 1, Math.round(t / dt))], world = new Map();
    for (const b of bones) {
      const q = Q(), p = b.offset.clone();
      if (!b.parent) p.set(0, 0, 0);
      b.order.forEach((c, i) => { const v = row[b.at + i]; if (c.endsWith('position')) p[c[0].toLowerCase()] = v; else q.multiply(Q().setFromAxisAngle(AXES[c[0]], v * D)); });
      const up = b.parent && world.get(b.parent.name);
      if (up) { p.applyQuaternion(up.q).add(up.p); q.premultiply(up.q); }
      world.set(b.name, { p, q });
    }
    const f = { hips: world.get(map.hips[0]).p.clone().divideScalar(long), turn: {}, at: {} }, g = {};
    for (const j of JOINTS) { const w = world.get(map[j][0]); g[j] = w.q.clone().multiply(rest[j]); f.at[j] = w.p.clone().divideScalar(long); }
    for (const j of JOINTS) f.turn[j] = PARENT[j] ? g[PARENT[j]].clone().invert().multiply(g[j]) : g[j];
    frames.push(f);
  }
  // How far the hips have dropped from standing on straight legs.
  const low = frames.map((f) => Math.min(f.at.footL.y, f.at.footR.y)).sort((a, b) => a - b)[Math.floor(frames.length * 0.05)], hip = byName[map.thighL[0]].offset.y / long;
  for (const f of frames) f.drop = f.hips.y + hip - low - 1;
  return { frames, fps, long };
}

export const yawOf = (q) => { const v = V(0, 0, 1).applyQuaternion(q); return Math.atan2(v.x, v.z); };
/** Turns and moves a whole clip. */
export function place(frames, yaw, x, z) {
  const r = Q().setFromAxisAngle(AXES.Y, yaw);
  for (const f of frames) {
    f.turn.hips.premultiply(r);
    f.hips.x -= x; f.hips.z -= z; f.hips.applyQuaternion(r);
    for (const j of JOINTS) { const p = f.at[j]; p.x -= x; p.z -= z; p.applyQuaternion(r); }
  }
}
export const copy = (f) => ({ drop: f.drop, hips: f.hips.clone(), turn: Object.fromEntries(JOINTS.map((j) => [j, f.turn[j].clone()])), at: Object.fromEntries(JOINTS.map((j) => [j, f.at[j].clone()])) });

/** How different two moments look: joints seen from the hips, and how they move. */
function apart(F, i, j) {
  let sum = 0;
  for (const k of ['head', 'handL', 'handR', 'foreL', 'foreR', 'calfL', 'calfR', 'footL', 'footR', 'chest']) {
    const a = F[i], b = F[j], rel = (f) => { const v = f.at[k].clone().sub(f.hips); v.y += f.hips.y; return v.applyAxisAngle(AXES.Y, -f.yaw); };
    const p = rel(a), q = rel(b), p2 = rel(F[i + 2]), q2 = rel(F[j + 2]);
    sum += p.distanceToSquared(q) + p2.sub(p).distanceToSquared(q2.sub(q)) * 6;
  }
  return Math.sqrt(sum / 10);
}

/** The stretch between `least` and `most` seconds that joins up best with itself while going straight. */
export function findLoop({ frames: F, fps }, least, most, { straight = 0.35, go = 0.05, still = false } = {}) {
  F.forEach((f) => { f.yaw = yawOf(f.turn.hips); });
  const mix = Math.round(fps * 0.3);
  let best = null;
  for (let i = mix; i < F.length - 3; i += 2) for (let n = Math.round(least * fps); n <= most * fps && i + n < F.length - 3; n++) {
    const j = i + n, dyaw = Math.abs(Math.atan2(Math.sin(F[j].yaw - F[i].yaw), Math.cos(F[j].yaw - F[i].yaw)));
    if (dyaw > straight) continue;
    const gone = F[i].hips.clone().sub(F[j].hips).setY(0).length();
    if (still ? gone > 0.08 : gone / (n / fps) < go) continue;
    // Nothing between may wander off the line.
    const m = F[(i + j) >> 1], mid = F[i].hips.clone().add(F[j].hips).multiplyScalar(0.5).sub(m.hips).setY(0).length();
    if (!still && mid > gone * 0.14 + 0.05) continue;
    const score = apart(F, i, j) + dyaw * 0.3;
    if (!best || score < best.score) best = { i, j, n, score, speed: gone / (n / fps) };
  }
  return best;
}

/** Cuts a loop: travel becomes +Z and is taken out, leaving only the lurches, and the end is faded into the start. */
export function cutLoop({ frames: F, fps }, { i, j }, still = false) {
  const n = j - i, mix = Math.min(Math.round(fps * 0.3), i), out = [];
  const way = F[j].hips.clone().sub(F[i].hips), gone = still ? 0 : Math.hypot(way.x, way.z);
  let yaw = Math.atan2(way.x, way.z);
  if (still) { let a = 0, b = 0; for (const f of F.slice(i, j)) { const g = yawOf(f.turn.hips); a += Math.sin(g); b += Math.cos(g); } yaw = Math.atan2(a, b); }
  const clip = F.slice(i - mix, j + 1).map(copy);
  place(clip, -yaw, F[i].hips.x, F[i].hips.z);
  for (let k = 0; k < n; k++) {
    const f = clip[mix + k], w = k > n - mix ? ((k - (n - mix)) / mix) : 0;
    f.hips.z -= (gone * k) / n;
    if (w > 0) {
      const g = copy(clip[mix + k - n]), e = w * w * (3 - 2 * w);
      g.hips.z += (gone * (n - k)) / n;
      f.hips.lerp(g.hips, e); f.drop += (g.drop - f.drop) * e;
      for (const b of JOINTS) f.turn[b].slerp(g.turn[b], e);
    }
    out.push(f);
  }
  let x = 0, z = 0;
  for (const f of out) { x += f.hips.x / n; z += f.hips.z / n; }
  for (const f of out) { f.hips.x -= x; f.hips.z -= z; }
  return { frames: out, travel: gone, seconds: n / fps };
}

import * as THREE from 'three';
import { JOINTS as ALL, type Joint, type Person } from './people';

/**
 * Movement recorded from real people, cut and laid on the game's joints by tools/moves.mjs. Like the models it is not in
 * the repository, and without it bodies move by the sums in view/motion.ts.
 */
const files = import.meta.glob<string>('./models/moves.json', { query: '?raw', import: 'default', eager: true });

/** The joints a recording turns, in the order it lists them. Fingers are left out. */
const JOINTS = ALL.filter((j) => !j.startsWith('grip')), COUNT = JOINTS.length, SIZE = 3 + COUNT * 4;
const SLOT = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Partial<Record<Joint, number>>;
interface Clip { frames: number; seconds: number; /** Leg lengths covered by one round, for walks. */ travel: number; /** Seconds in at which a blow lands. */ hit?: number; data: Float32Array }
const clips = new Map<string, Clip>();

if (files['./models/moves.json']) {
  const { list, data } = JSON.parse(files['./models/moves.json']) as { list: (Omit<Clip, 'data'> & { name: string })[]; data: string };
  const text = atob(data), raw = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) raw[i] = text.charCodeAt(i);
  const whole = new Int16Array(raw.buffer);
  let at = 0;
  for (const c of list) {
    const out = new Float32Array(c.frames * SIZE);
    for (let i = 0; i < out.length; i++) out[i] = whole[at++] / (i % SIZE < 3 ? 8192 : 32767);
    clips.set(c.name, { ...c, data: out });
  }
}
export const hasMoves = clips.size > 0;
export const clip = (name: string): Clip => clips.get(name)!;
export const hasMove = (name: string): boolean => clips.has(name);
export const movesOf = (kind: string): string[] => [...clips.keys()].filter((n) => n.replace(/\d+$/, '') === kind).sort();

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v3 = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);

/** One moment of a body: the hips and every joint's turn. */
export class Pose {
  readonly v = new Float32Array(SIZE);

  /** `at` is 0 to 1 through the recording. Walks come round again, others stop at the end. */
  sample(name: string, at: number, loop = true): this {
    const { data, frames } = clip(name), f = loop ? (at - Math.floor(at)) * frames : Math.min(Math.max(at, 0), 1) * (frames - 1);
    const i = Math.floor(f) % frames, j = loop ? (i + 1) % frames : Math.min(i + 1, frames - 1);
    return this.between(data, i * SIZE, data, j * SIZE, f - Math.floor(f));
  }
  /** Moves toward another pose. `parts` limits it to some joints, and then the hips stay. */
  blend(other: Pose, k: number, parts?: ReadonlySet<Joint>): this {
    return k <= 0 ? this : this.between(this.v, 0, other.v, 0, k, parts);
  }
  private between(a: Float32Array, i: number, b: Float32Array, j: number, k: number, parts?: ReadonlySet<Joint>): this {
    const { v } = this;
    if (!parts) for (let n = 0; n < 3; n++) v[n] = a[i + n] + (b[j + n] - a[i + n]) * k;
    for (let m = 0, n = 3; m < COUNT; m++, n += 4) {
      if (parts && !parts.has(JOINTS[m])) continue;
      const ax = a[i + n], ay = a[i + n + 1], az = a[i + n + 2], aw = a[i + n + 3], bx = b[j + n], by = b[j + n + 1], bz = b[j + n + 2], bw = b[j + n + 3];
      const s = ax * bx + ay * by + az * bz + aw * bw < 0 ? -k : k, r = 1 - k;
      const x = ax * r + bx * s, y = ay * r + by * s, z = az * r + bz * s, w = aw * r + bw * s, l = 1 / Math.hypot(x, y, z, w);
      v[n] = x * l; v[n + 1] = y * l; v[n + 2] = z * l; v[n + 3] = w * l;
    }
    return this;
  }
  read(j: Joint, out: THREE.Quaternion): THREE.Quaternion { return out.fromArray(this.v, 3 + (SLOT[j] ?? 0) * 4); }
  set(j: Joint, turn: THREE.Quaternion): void { turn.toArray(this.v, 3 + (SLOT[j] ?? 0) * 4); }
  /** Turns a joint a little further, measured from the one it hangs from. */
  add(j: Joint, turn: THREE.Quaternion): void { const n = 3 + (SLOT[j] ?? 0) * 4; q.fromArray(this.v, n).premultiply(turn).toArray(this.v, n); }

  /** Lengthens the steps `k` times by swinging the legs further, and keeps the lower foot as high as it was. */
  widen(name: string, k: number): void {
    const was = this.lowest();
    for (const S of ['L', 'R'] as const) {
      const more = (k - 1) * (this.swing(S) - middle(name, S));
      this.add(`thigh${S}`, q2.setFromAxisAngle(X, -more));
      this.add(`foot${S}`, q2.setFromAxisAngle(X, more));
    }
    this.v[1] += was - this.lowest();
  }
  /** How far forward a thigh points, radians. */
  swing(S: 'L' | 'R'): number {
    v3.set(0, -1, 0).applyQuaternion(this.read(`thigh${S}`, q)).applyQuaternion(this.read('hips', q));
    return Math.atan2(v3.z, -v3.y);
  }
  /** Height of the lower ankle below the hips, in leg lengths, with a thigh as long as a calf. */
  private lowest(): number {
    let low = 0;
    for (const S of ['L', 'R'] as const) {
      v3.set(0, -0.5, 0).applyQuaternion(this.read(`calf${S}`, q)); v3.y -= 0.5;
      low = Math.min(low, v3.applyQuaternion(this.read(`thigh${S}`, q)).applyQuaternion(this.read('hips', q)).y);
    }
    return low;
  }
  /** How far the face is tipped down, radians. */
  nod(): number {
    v3.set(0, 0, 1);
    for (const j of ['head', 'neck', 'chest', 'spine', 'hips'] as const) v3.applyQuaternion(this.read(j, q));
    return Math.asin(Math.min(1, Math.max(-1, -v3.y)));
  }

  apply(p: Person): void {
    const { at } = p, leg = legOf(p);
    p.bones.hips.position.set(at.hips.x + this.v[0] * leg, at.hips.y + this.v[1] * leg, at.hips.z + this.v[2] * leg);
    for (let m = 0, n = 3; m < COUNT; m++, n += 4) p.turn(JOINTS[m], q.set(this.v[n], this.v[n + 1], this.v[n + 2], this.v[n + 3]));
  }
}
/** Metres from hip to ankle on a straight leg. */
export const legOf = (p: Person): number => p.at.thighL.distanceTo(p.at.calfL) + p.at.calfL.distanceTo(p.at.footL);

const middles = new Map<string, number>();
/** Where a thigh points on average over a whole walk. */
function middle(name: string, S: 'L' | 'R'): number {
  let m = middles.get(name + S);
  if (m === undefined) {
    const pose = new Pose(); m = 0;
    for (let i = 0; i < 24; i++) m += pose.sample(name, i / 24).swing(S) / 24;
    middles.set(name + S, m);
  }
  return m;
}

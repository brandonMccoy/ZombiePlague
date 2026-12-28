import * as THREE from 'three';
import { openText } from './packs';
import { JOINTS, type Person } from './people';

/**
 * The player's fingers. art/people.py folds them into one joint a hand, which is enough for the dead. art/fingers.py finds them again, and
 * here the player's hands get joints for each, so that they can close around a gun. While they are at rest the hands move as before.
 */
const files = import.meta.glob<string>('./models/player/fingers.json', { query: '?url&pack', import: 'default', eager: true });

export type Side = 'L' | 'R';
/** Thumb, index, middle, ring and little finger: how far each is spread toward the thumb's side, then the bend of its three joints. Radians. */
export type FingerPose = readonly (readonly [number, number, number, number])[];
interface Hand { joints: number[][]; skin: number[][] }
let data: Record<Side, Hand> | null = null;

export async function loadFingers(): Promise<void> {
  const [file] = Object.values(files);
  if (file && !data) data = JSON.parse(await openText(file)) as Record<Side, Hand>;
}

const PER_HAND = 15, NEAR = 0.012;
const ready = new WeakSet<THREE.BufferGeometry>();

/** Hands the corners of both hands over from the one joint of each to its fingers. */
function share(g: THREE.BufferGeometry): void {
  if (ready.has(g)) return;
  ready.add(g);
  const p = g.getAttribute('position'), index = g.getAttribute('skinIndex'), weight = g.getAttribute('skinWeight'), n = p.count;
  const joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const mine = new Map<number, number>();
    for (let k = 0; k < 4; k++) { const w = weight.getComponent(i, k); if (w > 0) mine.set(index.getComponent(i, k), (mine.get(index.getComponent(i, k)) ?? 0) + w); }
    for (const [s, side] of (['L', 'R'] as const).entries()) {
      const hand = JOINTS.indexOf(`hand${side}`), grip = JOINTS.indexOf(`grip${side}`), all = (mine.get(hand) ?? 0) + (mine.get(grip) ?? 0);
      if (all < 0.02) continue;
      let near = NEAR ** 2, spot: number[] | null = null;
      for (const q of data![side].skin) { const d = (q[0] - p.getX(i)) ** 2 + (q[1] - p.getY(i)) ** 2 + (q[2] - p.getZ(i)) ** 2; if (d < near) { near = d; spot = q; } }
      if (!spot) continue;
      let left = all;
      mine.delete(grip);
      for (let k = 3; k < spot.length; k += 2) { const w = Math.min(left, all * spot[k + 1]), j = JOINTS.length + s * PER_HAND + spot[k]; mine.set(j, (mine.get(j) ?? 0) + w); left -= w; }
      mine.set(hand, Math.max(0, left));
    }
    const best = [...mine].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((t, [, w]) => t + w, 0) || 1;
    best.forEach(([j, w], k) => { joints[i * 4 + k] = j; weights[i * 4 + k] = w / sum; });
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
}

const q1 = new THREE.Quaternion();

export class Fingers {
  /** For each hand the joints of the thumb, the index finger and so on, three to each. */
  readonly bones: Record<Side, THREE.Bone[]> = { L: [], R: [] };
  /** The line each finger bends about, and the one it spreads about. */
  private readonly lines: Record<Side, { bend: THREE.Vector3; spread: THREE.Vector3 }[]> = { L: [], R: [] };

  /** Null where art/fingers.py has not run. */
  static of(person: Person): Fingers | null { return data ? new Fingers(person) : null; }

  private constructor(person: Person) {
    const { mesh } = person, spots: THREE.Vector3[] = [];
    share(mesh.geometry);
    for (const side of ['L', 'R'] as const) {
      const at = data![side].joints.map((j) => new THREE.Vector3(...j)), across = at[16].clone().sub(at[4]), inward = new THREE.Vector3(side === 'R' ? 1 : -1, -1, 0);
      const along = at[11].clone().sub(at[8]).normalize(), palm = along.clone().cross(across).normalize();
      if (palm.dot(inward) < 0) palm.negate();
      for (let f = 0; f < 5; f++) {
        const way = at[f * 4 + 3].clone().sub(at[f * 4]).normalize(), spread = palm.clone().multiplyScalar(side === 'R' ? 1 : -1);
        this.lines[side].push({ bend: way.clone().cross(palm).normalize(), spread });
        for (let j = 0; j < 3; j++) {
          const bone = new THREE.Bone(), on = j ? this.bones[side].at(-1)! : person.bones[f ? `grip${side}` as const : `hand${side}` as const];
          bone.position.copy(at[f * 4 + j]).sub(j ? at[f * 4 + j - 1] : person.at[f ? `grip${side}` : `hand${side}`]);
          on.add(bone);
          this.bones[side].push(bone); spots.push(at[f * 4 + j]);
        }
      }
    }
    const { skeleton } = mesh, inverses = spots.map((v) => new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z));
    mesh.bind(new THREE.Skeleton([...skeleton.bones, ...this.bones.L, ...this.bones.R], [...skeleton.boneInverses, ...inverses]), new THREE.Matrix4());
    for (const o of Object.values(person.worn)) o.bind(mesh.skeleton, new THREE.Matrix4());
  }

  /** Straightens them to how they were made, which is slightly bent. */
  rest(side: Side): void { for (const b of this.bones[side]) b.quaternion.identity(); }

  /** Bends them by `fingers` of a pose, and the thumb by `thumb` of it. */
  close(side: Side, pose: FingerPose, fingers: number, thumb = fingers): void {
    pose.forEach(([spread, ...bends], f) => {
      const line = this.lines[side][f], share = f ? fingers : thumb;
      bends.forEach((bend, j) => {
        const { quaternion } = this.bones[side][f * 3 + j];
        quaternion.setFromAxisAngle(line.bend, bend * share);
        if (!j) quaternion.premultiply(q1.setFromAxisAngle(line.spread, spread * share));
      });
    });
  }
}

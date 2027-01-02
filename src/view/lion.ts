import * as THREE from 'three';
import { LION_BONES, LION_SIZE as SIZE, LionModel, lionReady, type LionBone } from '../assets/lion';
import { clamp, lerp, smoothstep } from '../sim/math';
import { bendLeg, flat, less, plus, turned, type Flat } from './limb';

/** Metres it covers with one step. A stride has four of them. */
export const LION_STEP = 0.7;
export interface LionPose {
  /** 0 lying in the dark, 1 on its feet. */
  rise: number;
  /** Steps it has walked, any number. */
  walk: number;
  /** How far down it creeps. */
  stalk: number;
  /** Its head to the ground, and to the side in radians. */
  headLow: number; headTurn: number;
  snarl: number; roar: number;
  /** How brightly its eyes throw the light back. */
  eyes: number;
  /** Any number, one breath each. */
  breath: number;
}
const TAU = Math.PI * 2;
/** In the order in which they come down, a step between two of them. */
const LIMBS = [
  { bones: ['thighL', 'shinL', 'hockL', 'toesL'], girdle: null, front: false, m: 1 }, { bones: ['armL', 'foreL', 'wristL', 'fingersL'], girdle: 'scapL', front: true, m: 1 },
  { bones: ['thighR', 'shinR', 'hockR', 'toesR'], girdle: null, front: false, m: -1 }, { bones: ['armR', 'foreR', 'wristR', 'fingersR'], girdle: 'scapR', front: true, m: -1 },
] as const satisfies { bones: readonly [LionBone, LionBone, LionBone, LionBone]; girdle: LionBone | null; front: boolean; m: number }[];

/** The lion of the zoo. Whoever uses it says how it stands; nothing here moves by itself. */
class Lion {
  readonly root = new THREE.Group();
  private readonly it = new LionModel();
  private readonly g = {} as Record<LionBone, number>;
  constructor() { this.root.add(this.it.root); }

  pose(o: LionPose): void {
    const { it, g } = this, { at, bones } = it, up = smoothstep(0, 1, clamp(o.rise, 0, 1)), hind = smoothstep(0, 0.62, clamp(o.rise, 0, 1)), fore = smoothstep(0.38, 1, clamp(o.rise, 0, 1)), low = clamp(o.stalk, 0, 1), roar = clamp(o.roar, 0, 1), snarl = Math.max(clamp(o.snarl, 0, 1), roar * 0.8);
    const stride = o.walk / 4, beat = stride * TAU, breath = Math.sin(o.breath * TAU), walks = up, big = low;
    // Cats get up behind first. Creeping, the belly sinks between the shoulder blades.
    const drop = lerp(0.40, 0.075 * big, hind), front = lerp(0.36, 0.115 * big, fore);
    const pelvis: Flat = [at.hips.y - drop + 0.008 * Math.sin(beat * 2 + 0.4) * walks, at.hips.z - 0.02 * big], level = Math.atan2(front - drop, at.chest.z - at.hips.z + 0.35);
    g.hips = level + 0.025 * Math.sin(beat * 2) * walks; g.spine = g.hips - 0.04 * big; g.chest = g.hips + 0.03 * big + breath * 0.018 - roar * 0.10;
    const spine = plus(pelvis, turned(less(flat(at.spine), flat(at.hips)), g.hips)), chest = plus(spine, turned(less(flat(at.chest), flat(at.spine)), g.spine));
    const down = clamp(o.headLow, 0, 1.2);
    g.neck = lerp(0.32, 0, up) + down * 0.62 + big * 0.16 - roar * 0.34 + 0.035 * Math.sin(beat * 2 - 0.7) * walks + breath * 0.012; g.head = g.neck * 0.25 + down * 0.05 - roar * 0.38 - snarl * 0.05 + lerp(0.12, 0, up);
    const open = clamp(0.05 + snarl * 0.20 + roar * 0.72 + Math.max(0, breath) * 0.035, 0, 1); g.jaw = g.head + open;
    const lift = 0.35 * big + roar * 0.3; g.tail1 = g.hips + 0.10 + lift; g.tail2 = g.tail1 + 0.12 + lift * 0.7; g.tail3 = g.tail2 + 0.15 - lift * 0.2; g.tail4 = g.tail3 + 0.25 + lift * 0.3;
    bones.hips.position.set(0, pelvis[0], pelvis[1]);

    const duty = 0.68, reach = (duty * LION_STEP * 4) / SIZE;
    LIMBS.forEach(({ bones: leg, girdle, front: ahead, m }, i) => {
      const [upper, , , paw] = leg, p = (((stride - (i + 1) / 4) % 1) + 1) % 1, own = ahead ? fore : hind; let along = 0, high = 0, curl = 0;
      if (p < duty) along = 0.5 - p / duty; else { const q = (p - duty) / (1 - duty); along = -0.5 + smoothstep(0, 1, q); high = Math.sin(q * Math.PI) ** 1.2 * (ahead ? 0.085 : 0.060); curl = Math.sin(q * Math.PI) * (q < 0.6 ? 1 : 0.5); }
      // Lying, its forelegs stretch out ahead of it and the hind ones are folded up.
      const lies = 1 - own, rest = flat(at[paw]), foot: Flat = [rest[0] + high * own, rest[1] + along * reach * own + lies * (ahead ? 0.16 : 0.13)];
      let from: Flat, base: number;
      if (girdle) { const top = plus(chest, turned(less(flat(at[girdle]), flat(at.chest)), g.chest)), blade = plus(top, [0.020 * big * (p < duty ? 1 : -0.6) * own, 0]); g[girdle] = g.chest - along * 0.55 * own - lies * 0.5; from = plus(blade, turned(less(flat(at[upper]), flat(at[girdle])), g[girdle])); base = g[girdle]; bones[girdle].position.set(at[girdle].x, at[girdle].y - at.chest.y + (blade[0] - top[0]), at[girdle].z - at.chest.z); }
      else { from = plus(pelvis, turned(less(flat(at[upper]), flat(at.hips)), g.hips)); base = g.hips; }
      const fold = clamp(-along * (ahead ? 0.7 : 1.0), -0.25, 0.5) * own + curl * (ahead ? 0.9 : 0.4) * own + lies * (ahead ? -1.25 : -0.9);
      bendLeg(at, g, leg, from, base, foot, fold, ahead); g[paw] = curl * (ahead ? 1.0 : 0.6) * own;
      bones[upper].rotation.z = m * (lies * 0.16 - 0.02 * big); bones[paw].rotation.y = m * lies * 0.1;
    });
    for (const b of LION_BONES) if (!b.startsWith('lip') && !b.startsWith('ear')) { const parent = it.parent[b]; bones[b].rotation.x = g[b] - (parent ? g[parent] : 0); }

    const rock = Math.sin(beat - 0.5) * walks, sway = Math.sin(beat) * walks;
    bones.hips.rotation.z = rock * 0.045; bones.hips.rotation.y = sway * 0.05; bones.spine.rotation.y = -sway * 0.06; bones.chest.rotation.y = -sway * 0.05; bones.chest.rotation.z = -rock * 0.07;
    bones.neck.rotation.y = o.headTurn * 0.55 + sway * 0.05; bones.head.rotation.y = o.headTurn * 0.45 + sway * 0.03; bones.head.rotation.z = -o.headTurn * 0.12 + 0.05 * Math.sin(o.breath * 1.7) * (1 - roar) + roar * 0.05 * Math.sin(o.breath * 60);
    // The lips draw up from the teeth, the jaw shakes with it.
    for (const [b, m] of [['lipL', 1], ['lipR', -1]] as const) { bones[b].position.copy(at[b]).sub(at.head).add(v.set(m * 0.004 * snarl, 0.0135 * snarl + 0.0015 * snarl * Math.sin(o.breath * 47 + m), -0.007 * snarl)); bones[b].rotation.set(-0.30 * snarl, 0, m * 0.22 * snarl); }
    bones.jaw.rotation.y = 0.04 * snarl * Math.sin(o.breath * 9);
    for (const [b, m] of [['earL', 1], ['earR', -1]] as const) bones[b].rotation.set(-0.75 * snarl, -m * 0.55 * snarl, -m * (0.45 * snarl + 0.05 * Math.max(0, Math.sin(o.breath * 5 + m))));
    const whips = Math.sin(o.breath * 3.1); bones.tail1.rotation.y = 0.14 * whips; bones.tail2.rotation.y = 0.20 * Math.sin(o.breath * 3.1 - 0.6); bones.tail3.rotation.y = 0.26 * Math.sin(o.breath * 3.1 - 1.2); bones.tail4.rotation.y = 0.34 * Math.sin(o.breath * 3.1 - 1.9);
    // Whatever its head does, its eyes stay on you.
    for (const e of it.eyes) e.rotation.set(clamp(-g.head * 0.7, -0.35, 0.35), clamp(-bones.head.rotation.y * 0.5, -0.3, 0.3) - Math.sign(e.position.x) * 0.04, 0);
    it.glow.value = o.eyes; this.root.updateMatrixWorld(true);
  }
  /** Between its eyes, in the space of `root`. */
  face(): THREE.Vector3 { return this.root.worldToLocal(this.it.eyes[0].getWorldPosition(new THREE.Vector3()).add(this.it.eyes[1].getWorldPosition(v)).multiplyScalar(0.5)); }
  dispose(): void { this.it.dispose(); }
}
const v = new THREE.Vector3();

export { lionReady };
export const LionBody = Lion;

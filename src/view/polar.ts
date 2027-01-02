import * as THREE from 'three';
import { POLAR_BONES, POLAR_SIZE as SIZE, PolarModel, polarReady, type PolarBone } from '../assets/polar';
import { iceArmor } from '../assets/polarice';
import { BEAR, BEAR_DEATH, BEAR_SCENE } from '../data/polar';
import { clamp, lerp, smoothstep } from '../sim/math';
import type { Polar } from '../sim/polar';
import { bendLeg, flat, less, plus, turned, type Flat } from './limb';

/** What draws him. `pose` puts him where the fight has him, and the rest says where some parts of him are. */
export interface PolarLook {
  readonly root: THREE.Object3D;
  pose(dt: number, b: Polar, hurt: number, time: number): void;
  /** Plates of ice he still wears, the first ones lost. Says where the one that just went was. */
  plate(i: number): THREE.Vector3;
  crown(): THREE.Vector3;
  mouth(): THREE.Vector3;
  heart(): THREE.Vector3;
  foot(i: number): THREE.Vector3;
  dispose?(): void;
}
const TAU = Math.PI * 2;
/** Metres from the middle of the fight's bear back to the origin of the model. */
const BACK = 0.6;
const LIMBS = [
  { bones: ['thighL', 'shinL', 'hockL', 'toesL'], girdle: null, front: false, m: 1 }, { bones: ['armL', 'foreL', 'wristL', 'fingersL'], girdle: 'scapL', front: true, m: 1 },
  { bones: ['thighR', 'shinR', 'hockR', 'toesR'], girdle: null, front: false, m: -1 }, { bones: ['armR', 'foreR', 'wristR', 'fingersR'], girdle: 'scapR', front: true, m: -1 },
] as const satisfies { bones: readonly [PolarBone, PolarBone, PolarBone, PolarBone]; girdle: PolarBone | null; front: boolean; m: number }[];

/** Everything there is to say about how he stands. Each number is eased toward what he does. */
const STILL = {
  /** The whole of him, in radians: nose down, over to his left. And metres up. */
  pitch: 0, roll: 0, up: 0,
  /** How far his hips are down, in the model's metres, and his shoulders. */
  sink: 0, bow: 0,
  /** 0 on all fours, 1 up on his hind legs. */
  rear: 0,
  /** On his belly with his legs spread. In the air: gathered under him, or stretched out. On his seat, his back against something. */
  belly: 0, tuck: 0, reach: 0, sit: 0,
  /** Neck down, head to the side and tilted, jaw open, lips drawn up. */
  neck: 0, turn: 0, tilt: 0, nod: 0, jaw: 0, snarl: 0.25,
  /** Each forepaw raised: how much, and where it is from the shoulder: up, ahead and out. */
  l: 0, ly: 0, lz: 0, lx: 0, r: 0, ry: 0, rz: 0, rx: 0,
  /** Turned in the waist. */
  twist: 0, tremble: 0, heart: 0,
};
type Stance = typeof STILL;
const KEYS = Object.keys(STILL) as (keyof Stance)[];
const out = (t: number) => 1 - (1 - t) ** 3, inn = (t: number) => t * t, hill = (t: number) => Math.sin(clamp(t, 0, 1) * Math.PI);

/** What he does, as a stance. */
function stance(b: Polar, time: number): Partial<Stance> {
  const { act, actPhase: phase, t } = b, W = phase === 'windup', H = phase === 'hit', R = phase === 'recover', fury = b.anger === 3 ? 1 : 0;
  const aims = (o: { x: number; z: number }) => clamp(Math.atan2(Math.sin(Math.atan2(o.x - b.x, o.z - b.z) - b.heading), Math.cos(Math.atan2(o.x - b.x, o.z - b.z) - b.heading)), -1.1, 1.1);
  const base: Partial<Stance> = { snarl: 0.35 + fury * 0.4, tremble: fury * 0.5, neck: 0.1, turn: aims(b.aim) * 0.7, heart: fury * 0.45 };
  if (b.deadFor >= 0) {
    const s = b.deadFor, { rears, falls, still } = BEAR_DEATH;
    if (s < rears) return { ...base, neck: 0.35, tilt: 0.25 * Math.sin(s * 3), jaw: 0.35, sink: 0.03, roll: 0.09 * Math.sin(s * 4.2), tremble: 1, heart: 1 };
    if (s < falls) { const k = smoothstep(rears, rears + 0.8, s); return { rear: k, jaw: 0.95 * k, neck: -0.35 * k, snarl: 1, tremble: 2, heart: 1 + 0.6 * Math.sin(s * 30), l: k, ly: -0.05, lz: 0.32, lx: 0.5, r: k, ry: 0.02, rz: 0.30, rx: 0.5 }; }
    const k = inn(clamp((s - falls) / 0.75, 0, 1)), rest = smoothstep(falls + 0.8, still, s);
    return { rear: 1, pitch: -0.42 * k - 0.05 * rest, sit: smoothstep(0.4, 1, k), jaw: lerp(0.7, 0.28, rest), neck: lerp(-0.3, 0.75, rest), tilt: 0.35 * rest, turn: 0.2 * rest, snarl: 0.3, l: 1, ly: lerp(0.05, -0.32, rest), lz: 0.2, lx: 0.45, r: 1, ry: lerp(0.05, -0.33, rest), rz: 0.16, rx: 0.5, heart: Math.max(0, 1 - rest) * (0.6 + 0.4 * Math.sin(s * 14)) };
  }
  if (b.scene >= 0) {
    // First only an arm comes up through the ice, then his jaws, and he goes down backward with what he has.
    const s = b.scene, S = BEAR_SCENE;
    if (s < S.bursts) { const up = smoothstep(S.paw - 0.12, S.paw + 0.12, s), slam = inn(smoothstep(S.slams - 0.22, S.slams, s)), head = smoothstep(S.slams, S.bites - 0.1, s); return { rear: 1, pitch: lerp(-0.2, 0.25, head), l: 1, ly: lerp(0.38, 0.02, slam) * up, lz: lerp(0.16, 0.40, slam), lx: 0.1, r: head, ry: 0.02, rz: 0.36, rx: 0.25, neck: lerp(0.9, 0.35, head), jaw: s > S.bites - 0.35 && s < S.bites ? 0.95 : 0.2, snarl: 1, tilt: s > S.bites ? 0.35 * Math.sin(s * 22) : 0 }; }
  }
  switch (act) {
    case 'move': return b.under ? { reach: 0.6, neck: 0.1, belly: 0.4 } : { ...base, neck: b.speed > 5 ? 0.22 : 0.12, jaw: 0.12 + 0.1 * fury + 0.08 * Math.max(0, Math.sin(time * 5)), sink: 0.012 };
    case 'maul': case 'club': {
      if (act === 'club') {
        // The lion hangs from his jaws and goes round with his head.
        const a = W ? 1.15 * smoothstep(0, 0.8, t) : H ? lerp(1.15, -1.2, smoothstep(0.1, 0.42, t)) + 2.3 * smoothstep(0.55, 0.88, t) : 1.1 * (1 - smoothstep(0, 1, t));
        return { ...base, turn: a, twist: a * 0.35, neck: H ? 0.15 : -0.15, jaw: 0.3, snarl: 1, sink: 0.03, tilt: -a * 0.3 };
      }
      const k = H ? (t * 2) % 1 : 0, first = H ? t < 0.5 : true, high = W ? smoothstep(0, 0.75, t) : 0, down = smoothstep(0.12, 0.5, k), swing = { y: lerp(0.10, -0.30, down), z: lerp(0.10, 0.42, hill(k)), x: lerp(0.9, -0.55, down) };
      const l = W ? high : H ? (first ? 1 : 1 - smoothstep(0.5, 0.65, t)) : 0, r = H ? smoothstep(0.32, 0.5, t) : R ? 1 - smoothstep(0, 0.35, t) : 0, right = first ? { y: 0.10, z: 0.10, x: 0.9 } : swing;
      return { ...base, rear: 0.30 * (W ? high : H ? 1 : 1 - smoothstep(0, 0.5, t)), l, ly: W ? 0.10 : first ? swing.y : -0.3, lz: W ? 0.10 : first ? swing.z : 0.2, lx: W ? 0.9 : first ? swing.x : -0.4, r, ry: right.y, rz: right.z, rx: right.x, twist: W ? 0.25 * high : H ? (first ? lerp(0.25, -0.35, down) : lerp(-0.35, 0.3, down)) : 0, jaw: 0.75, snarl: 1, neck: 0.1 };
    }
    case 'hurl': { const a = W ? -1.1 * smoothstep(0, 0.7, t) : H ? lerp(-1.1, 0.7, out(t)) : 0.7 * (1 - smoothstep(0, 0.8, t)); return { ...base, turn: a, twist: a * 0.4, neck: W ? 0.3 : -0.35 * (R ? 1 - t : 1), jaw: W ? 0.28 : 0.9 * (R ? 1 - t : 1), snarl: 1, sink: W ? 0.05 * t : 0 }; }
    case 'fetch': { const k = W ? smoothstep(0, 1, t) : H ? 1 : 1 - smoothstep(0, 0.7, t); return { ...base, neck: 0.95 * k, bow: 0.08 * k, jaw: W ? 0.8 * k : 0.3, snarl: 0.8, tilt: H ? 0.3 : 0 }; }
    case 'breath': {
      if (W) { const k = smoothstep(0, 0.8, t); return { ...base, rear: 0.32 * k, neck: -0.45 * k, jaw: 0.25 + 0.2 * k, tremble: 2 * k, heart: 0.5 + k, snarl: 1, turn: 0 }; }
      const k = H ? smoothstep(0, 0.08, t) : 1 - smoothstep(0, 0.8, t); return { ...base, neck: 0.34 * k, nod: -0.1 * k, bow: 0.04 * k, jaw: 0.95 * k, tremble: 2.5 * k, snarl: 1, turn: 0, heart: 0.5 + k };
    }
    case 'smash': case 'slam': case 'ram': { const k = W ? smoothstep(0, 0.62, t) - inn(smoothstep(0.82, 1, t)) : 0, a = W && t > 0.75 ? 1 : 0; return { ...base, rear: k, l: W ? 1 : 0, ly: lerp(0.12, -0.1, a), lz: 0.34, lx: 0.2, r: W ? 1 : 0, ry: lerp(0.12, -0.1, a), rz: 0.34, rx: 0.2, bow: W ? 0 : 0.09 * (1 - t), sink: W ? 0 : 0.05 * (1 - t), jaw: 0.85 * (W ? 1 : 1 - t), neck: W ? -0.2 : 0.35 * (1 - t), snarl: 1, heart: 0.5 + k, turn: 0 }; }
    case 'slide': return W ? { ...base, sink: 0.10 * smoothstep(0, 0.6, t), bow: 0.10 * smoothstep(0, 0.6, t), neck: 0.2, jaw: 0.3, snarl: 0.9, tilt: 0.05 * Math.sin(time * 40), turn: 0 } : H ? { belly: 1, neck: -0.12, jaw: 0.6, snarl: 1, tremble: 1 } : { belly: 1 - smoothstep(0.1, 0.8, t), jaw: 0.3, neck: 0.1 };
    case 'stunned': { const k = H ? smoothstep(0, 0.10, t) - smoothstep(0.90, 1, t) : 0; return { roll: Math.PI * 0.94 * k, tuck: k, up: 2.35 * k, neck: -0.25 * k, turn: 0.3 * Math.sin(time * 2.2) * k, jaw: 0.4, l: 0.8 * k, ly: -0.18 + 0.04 * Math.sin(time * 7), lz: 0.12, lx: 0.3, r: 0.8 * k, ry: -0.15 + 0.05 * Math.sin(time * 6 + 1), rz: 0.14, rx: 0.3, snarl: 0.3, heart: 0.4 }; }
    case 'tangled': return b.caught ? { belly: 0.8, neck: -0.25 + 0.15 * Math.sin(time * 6), turn: 0.6 * Math.sin(time * 3.7), jaw: 0.6 + 0.3 * Math.sin(time * 5), snarl: 1, tremble: 1.5, roll: 0.10 * Math.sin(time * 4.4) } : { ...base, reach: 0.6, neck: 0.2 };
    case 'dive': return W ? { pitch: 0.75 * smoothstep(0.15, 0.8, t), rear: 0.35 * hill(t * 2), reach: 0.6 * smoothstep(0.3, 0.8, t), neck: 0.35, l: 1 - smoothstep(0.7, 1, t), ly: -0.1, lz: 0.42, lx: 0.05, r: 1 - smoothstep(0.7, 1, t), ry: -0.1, rz: 0.42, rx: 0.05, snarl: 0.5 } : H ? { reach: 0.6 } : { pitch: t < 0.62 ? lerp(-1.15, 0.25, smoothstep(0.05, 0.6, t)) : 0, reach: 1 - smoothstep(0.45, 0.62, t), jaw: 0.95 * (1 - smoothstep(0.6, 1, t)), snarl: 1, neck: -0.2, sink: 0.08 * hill((t - 0.6) / 0.4), bow: 0.08 * hill((t - 0.6) / 0.4) };
    case 'hang': { const k = W ? smoothstep(0.35, 0.9, t) : 1, hit = H ? hill(t) : 0; return { pitch: -0.55, rear: 0.35, neck: 0.55, jaw: 0.5 + 0.4 * hit, snarl: 1, l: k, ly: H ? lerp(0.30, -0.14, smoothstep(0.15, 0.55, t)) : -0.10, lz: 0.40, lx: H ? lerp(0.6, -0.3, smoothstep(0.15, 0.6, t)) : 0.2, r: k, ry: -0.10, rz: 0.36, rx: 0.3, turn: R ? 0.3 * Math.sin(time * 3) : 0, heart: fury * (R ? 1 : 0.5), tilt: R ? 0.15 * Math.sin(time * 2.3) : 0 }; }
    case 'burst': return W ? { rear: 0.8 } : { rear: 1, pitch: 0.1, jaw: H ? 0.95 : 0.5, snarl: 1, neck: H ? -0.3 : 0.35, l: 1, ly: H ? 0.2 : -0.06, lz: 0.36, lx: 0.4, r: 1, ry: H ? 0.2 : -0.06, rz: 0.36, rx: 0.4, heart: fury };
    case 'board': case 'pounce': {
      if (W) return act === 'board' ? { pitch: -0.9 } : { ...base, sink: 0.10 * smoothstep(0, 0.6, t), bow: 0.06 * smoothstep(0, 0.6, t), neck: 0.15, jaw: 0.4, snarl: 1, turn: 0, heart: 0.5 + fury * t };
      return H ? { pitch: lerp(-0.6, 0.4, smoothstep(0.1, 0.9, t)), reach: 1 - smoothstep(0.75, 1, t) * 0.6, jaw: 0.95, snarl: 1, neck: -0.1 } : { ...base, sink: 0.09 * hill(t), bow: 0.09 * hill(t), jaw: 0.5 * (1 - t) };
    }
    case 'roar': { const k = W ? smoothstep(0, 1, t) : H ? 1 : 1 - smoothstep(0, 0.8, t); return { rear: k, neck: -0.45 * k, jaw: W ? 0.3 : 0.98 * k, snarl: 1, tremble: 3 * k, heart: 0.4 + k, l: k, ly: 0.02, lz: 0.26, lx: 0.65, r: k, ry: 0.0, rz: 0.28, rx: 0.65 }; }
  }
}

class Bear implements PolarLook {
  readonly root = new THREE.Group();
  private readonly tip = new THREE.Group(); private readonly it = new PolarModel();
  private readonly g = {} as Record<PolarBone, number>;
  private readonly now: Stance = { ...STILL };
  private readonly plates: THREE.Mesh[]; private wet = 1; private breath = 0; private pulse = 0; private glint = 1;
  constructor() { this.plates = iceArmor(this.it); this.tip.add(this.it.root); this.root.add(this.tip); this.it.root.position.z = -BACK; }

  pose(dt: number, b: Polar, hurt: number, time: number): void {
    const { it, g, now: o } = this, { at, bones } = it, want: Stance = { ...STILL, ...stance(b, time) }, soft = 1 - Math.exp(-(b.act === 'maul' || b.act === 'club' || b.act === 'hurl' ? 26 : 15) * dt);
    for (const k of KEYS) o[k] += (want[k] - o[k]) * soft;
    this.breath += dt * (b.anger === 3 ? 0.8 : 0.45);
    const breath = b.deadFor > BEAR_DEATH.still ? 0 : Math.sin(this.breath * TAU), shake = o.tremble * 0.012 * Math.sin(time * 63), beat = b.gait * TAU, walks = clamp(b.speed / 3, 0, 1) * (1 - o.belly) * (1 - o.reach) * (1 - o.rear), run = clamp((b.speed - 4) / 3, 0, 1);
    this.root.position.set(b.x, b.lift, b.z); this.root.rotation.y = b.heading;
    // Brandon's bear is shorter from his hips to his paws, and that paw has to come up in the middle of the hole.
    it.root.position.z = it.own && b.scene >= 0 && b.scene < BEAR_SCENE.bursts - 1 ? 0.9 - BACK : -BACK;
    // Turned over, he rolls about his own middle.
    this.tip.rotation.set(o.pitch, 0, o.roll, 'XZY'); this.tip.position.y = o.up;

    const air = clamp(o.reach + o.tuck, 0, 1), drop = o.sink + o.belly * 0.27 + o.sit * 0.30, front = o.bow + o.belly * 0.27;
    const pelvis: Flat = [at.hips.y - drop + 0.010 * Math.sin(beat * 2 + 0.4) * walks + o.rear * 0.03, at.hips.z - o.rear * 0.05 * (1 - o.sit)], level = Math.atan2(front - drop * (1 - o.sit), at.chest.z - at.hips.z + 0.30) - o.rear * 1.18;
    g.hips = level + (0.03 + run * 0.07) * Math.sin(beat * 2) * walks; g.spine = g.hips - run * 0.09 * Math.sin(beat * 2 + 0.8) * walks + o.sit * 0.22; g.chest = g.spine + breath * 0.022 + o.sit * 0.15 - o.rear * 0.05 + shake;
    const spine = plus(pelvis, turned(less(flat(at.spine), flat(at.hips)), g.hips)), chest = plus(spine, turned(less(flat(at.chest), flat(at.spine)), g.spine));
    // Upright he still looks ahead of him.
    g.neck = o.neck * 0.75 + o.rear * -0.42 + 0.04 * Math.sin(beat * 2 - 0.7) * walks + breath * 0.012 + o.belly * -0.05; g.head = g.neck * 0.35 + o.neck * 0.3 + o.nod - o.jaw * 0.16 + shake * 2;
    g.jaw = g.head + 0.03 + o.jaw * 0.72 + Math.max(0, breath) * 0.03; g.tail1 = g.hips + 0.1;
    bones.hips.position.set(0, pelvis[0], pelvis[1]);

    const duty = lerp(0.66, 0.48, run), reach = (duty * BEAR.stride) / SIZE;
    LIMBS.forEach(({ bones: leg, girdle, front: ahead, m }, i) => {
      const [upper, , , paw] = leg, free = ahead ? (m > 0 ? o.l : o.r) : 0, p = (((b.gait - i / 4) % 1) + 1) % 1; let along = 0, high = 0, curl = 0;
      if (p < duty) along = 0.5 - p / duty; else { const q = (p - duty) / (1 - duty); along = -0.5 + smoothstep(0, 1, q); high = Math.sin(q * Math.PI) ** 1.2 * (ahead ? 0.095 : 0.07); curl = Math.sin(q * Math.PI) * (q < 0.6 ? 1 : 0.5); }
      along *= walks; high *= walks; curl *= walks;
      const rest = flat(at[paw]); let from: Flat, base: number;
      if (girdle) { const top = plus(chest, turned(less(flat(at[girdle]), flat(at.chest)), g.chest)); g[girdle] = g.chest - along * 0.45 - free * 0.35 - o.belly * 0.4; from = plus(top, turned(less(flat(at[upper]), flat(at[girdle])), g[girdle])); base = g[girdle]; }
      else { from = plus(pelvis, turned(less(flat(at[upper]), flat(at.hips)), g.hips)); base = g.hips; }
      let foot: Flat = [rest[0] + high, rest[1] + along * reach], fold = clamp(-along * (ahead ? 0.6 : 0.9), -0.25, 0.5) + curl * (ahead ? 0.8 : 0.4), paws = curl * (ahead ? 0.9 : 0.5);
      const mix = (to: Flat, bends: number, toes: number, k: number) => { foot = [lerp(foot[0], to[0], k), lerp(foot[1], to[1], k)]; fold = lerp(fold, bends, k); paws = lerp(paws, toes, k); };
      if (ahead) mix(plus(from, [-0.24, 0.14]), 0.1, 0.5, Math.max(o.rear * 0.95, 0));
      mix(ahead ? [rest[0] + 0.015, rest[1] + 0.16] : [rest[0] + 0.03, rest[1] - 0.24], ahead ? -1.2 : 1.35, ahead ? -0.1 : 1.2, o.belly);
      mix(ahead ? plus(from, turned([-0.10, 0.36], g.chest)) : plus(from, turned([-0.12, -0.36], g.hips)), ahead ? -1.0 : 1.2, ahead ? -0.7 : 1.3, o.reach);
      mix(plus(from, ahead ? [-0.20, 0.10] : [-0.22, 0.12]), ahead ? 0.7 : -0.5, 0.7, o.tuck);
      if (!ahead) mix([rest[0] + 0.02, rest[1] + 0.34], -1.1, -1.0, o.sit);
      if (ahead && free > 0.001) { const [y, z] = m > 0 ? [o.ly, o.lz] : [o.ry, o.rz]; mix(plus(from, [y - 0.02, z]), y > 0 ? -1.5 : -0.9, y > 0 ? -1.0 : -0.2, free); }
      bendLeg(at, g, leg, from, base, foot, fold, ahead); g[paw] = paws;
      const side = ahead ? (m > 0 ? o.lx : o.rx) * free : 0;
      bones[upper].rotation.z = m * (side + o.belly * (ahead ? 0.5 : 0.45) + o.tuck * 0.35 + o.sit * (ahead ? 0 : 0.3)); bones[upper].rotation.y = 0;
      void air;
    });
    for (const n of POLAR_BONES) if (!n.startsWith('lip') && !n.startsWith('ear')) { const parent = it.parent[n]; bones[n].rotation.x = g[n] - (parent ? g[parent] : 0); }

    const rock = Math.sin(beat - 0.5) * walks, sway = Math.sin(beat) * walks;
    bones.hips.rotation.z = rock * 0.05; bones.hips.rotation.y = sway * 0.06; bones.spine.rotation.y = -sway * 0.07 + o.twist * 0.5; bones.chest.rotation.y = -sway * 0.05 + o.twist * 0.5; bones.chest.rotation.z = -rock * 0.09;
    bones.neck.rotation.y = o.turn * 0.55 + sway * 0.05; bones.head.rotation.y = o.turn * 0.45; bones.head.rotation.z = -o.turn * 0.12 + o.tilt + shake;
    for (const [n, m] of [['lipL', 1], ['lipR', -1]] as const) { bones[n].position.copy(at[n]).sub(at.head).add(v.set(m * 0.004 * o.snarl, 0.012 * o.snarl, -0.006 * o.snarl)); bones[n].rotation.set(-0.25 * o.snarl, 0, m * 0.2 * o.snarl); }
    for (const [n, m] of [['earL', 1], ['earR', -1]] as const) bones[n].rotation.set(-0.6 * o.snarl, -m * 0.4 * o.snarl, -m * (0.3 * o.snarl + 0.05 * Math.max(0, Math.sin(time * 3 + m))));

    // Out of the water it runs off him for a while.
    this.wet = b.under || b.lift < -1 ? 1 : Math.max(0.12, this.wet - dt * 0.22);
    this.pulse += dt * (1.1 + b.anger * 0.45 + o.heart); const throb = Math.exp(-6 * (this.pulse % 1)) + 0.55 * Math.exp(-7 * ((this.pulse + 0.72) % 1)), dying = b.deadFor > BEAR_DEATH.still ? 0 : 1;
    const { skin } = it, ail = b.zombie.ailing.active; it.beat.value = (0.25 + throb * 0.9) * (0.35 + o.heart) * dying; skin.heart.value = it.beat.value * (b.anger === 3 ? 2 : 0.55);
    skin.burn.value += ((ail.fire ? 1 : 0) - skin.burn.value) * 0.1; skin.shock.value = ail.electric ? 0.5 + 0.5 * Math.random() : 0; skin.hurt.value = hurt; skin.wet.value = this.wet; skin.ice.value = 0.12;
    this.glint += ((dying ? 1 + b.anger * 0.5 + o.jaw : 0) - this.glint) * Math.min(1, dt * 5); it.glow.value = this.glint;
    this.plates.forEach((q, i) => { q.visible = i >= b.bared; });
    this.root.updateMatrixWorld(true); it.heart.getWorldPosition(skin.at.value);
  }
  plate(i: number): THREE.Vector3 { const q = this.plates[Math.min(i, this.plates.length - 1)]; q.geometry.computeBoundingSphere(); return q.localToWorld(q.geometry.boundingSphere!.center.clone()); }
  crown(): THREE.Vector3 { return this.it.bones.head.getWorldPosition(new THREE.Vector3()).add(v.set(0, 0.5, 0)); }
  mouth(): THREE.Vector3 { return this.it.bones.jaw.localToWorld(new THREE.Vector3(0, 0, 0.13)); }
  heart(): THREE.Vector3 { return this.it.heart.getWorldPosition(new THREE.Vector3()); }
  foot(i: number): THREE.Vector3 { return this.it.bones[(['toesL', 'fingersL', 'toesR', 'fingersR'] as const)[i]].getWorldPosition(new THREE.Vector3()); }
  dispose(): void { this.it.dispose(); }
}
const v = new THREE.Vector3();
export { polarReady };
export const PolarBody = Bear;

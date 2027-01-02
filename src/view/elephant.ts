import * as THREE from 'three';
import { Elephant, ELEPHANT_BONES, ELEPHANT_SIZE as SIZE, elephantReady, TRUNK, type BeastSkin, type ElephantBone } from '../assets/elephant';
import { ELEPHANT } from '../data/ringmaster';
import { clamp, lerp, makeRng, smoothstep } from '../sim/math';
import { flat, less, plus, turned, wrap, type Flat } from './limb';
import { Jolt } from './motion';
import type { ElephantLook, ElephantPose } from './ringlook';
import { Grip, shake } from './seizure';

const TAU = Math.PI * 2;
/** In the order in which they come down: a quarter of a stride lies between two of them. */
const LEGS = [
  { bones: ['thighL', 'shinL', 'footL'], front: false, m: 1 }, { bones: ['armL', 'foreL', 'fistL'], front: true, m: 1 },
  { bones: ['thighR', 'shinR', 'footR'], front: false, m: -1 }, { bones: ['armR', 'foreR', 'fistR'], front: true, m: -1 },
] as const satisfies { bones: readonly ElephantBone[]; front: boolean; m: number }[];

/** Everything about a stance that eases into the next one. Metres of the model, and angles: positive tips the nose down. */
interface Stance {
  /** Its body: up, back, nose down, over to its left. */
  body: number[];
  /** Neck, head, how far to its left it looks, tilt, jaw. */
  head: number[];
  /** How far its ears stand out: 0 flat along its neck, 1 spread wide. */
  ears: number[];
  /** Every joint of the trunk, from its root: below zero lifts it ahead. */
  trunk: number[];
  /** Forefeet: ahead, up; then the hind feet. Last the right forefoot by itself. */
  feet: number[];
  tail: number[];
  /** How far it lies on its side. */
  side: number[];
}
const KEYS = ['body', 'head', 'ears', 'trunk', 'feet', 'tail', 'side'] as const;
const STAND: Stance = { body: [0, 0, 0, 0], head: [0.06, 0.02, 0, 0, 0.08], ears: [0.35], trunk: [0.10, 0.10, 0.06, 0, -0.06, -0.12, -0.16, -0.16], feet: [0, 0, 0, 0, 0, 0], tail: [0.1], side: [0] };
const s = (p: Partial<Stance>, from = STAND): Stance => ({ ...from, ...p });
const between = (a: Stance, b: Stance, k: number) => Object.fromEntries(KEYS.map((p) => [p, a[p].map((v, i) => lerp(v, b[p][i], k))])) as unknown as Stance;
function along(t: number, keys: readonly (readonly [number, Stance])[]): Stance {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  return between(a, b, t1 > t0 ? smoothstep(t0, t1, t) : 1);
}
/** Head thrown up, trunk in the air like an S, ears wide. */
const TRUMPET = s({ body: [0.03, -0.02, -0.10, 0], head: [-0.30, -0.22, 0, 0, 0.55], ears: [1], trunk: [-0.95, -0.62, -0.42, -0.22, 0.10, 0.34, 0.42, 0.40], tail: [0.8] });
/** One forefoot rakes the ground, the head sinks, and the trunk rolls up out of the way. */
const PAWS = s({ body: [-0.05, -0.12, 0.05, 0], head: [0.34, 0.10, 0, 0, 0.2], ears: [1.05], trunk: [0.30, 0.42, 0.5, 0.6, 0.7, 0.7, 0.7, 0.6], feet: [0, 0, 0, 0, 0.10, 0.06], tail: [0.9] });
const CHARGES = s({ body: [-0.02, 0.04, 0.06, 0], head: [0.36, 0.12, 0, 0, 0.3], ears: [0.55], trunk: [0.30, 0.45, 0.55, 0.65, 0.7, 0.7, 0.7, 0.6], tail: [1.1] });
const SKIDS = s({ body: [-0.20, -0.16, 0.12, 0], head: [-0.10, -0.12, 0, 0, 0.5], ears: [1.1], trunk: [-0.55, -0.3, -0.1, 0.1, 0.2, 0.2, 0.2, 0.2], feet: [0.30, 0, 0.32, 0, 0, 0], tail: [0.6] });
const REARS = s({ body: [-0.05, -0.05, -0.58, 0], head: [-0.05, -0.10, 0, 0, 0.6], ears: [1.1], trunk: [-0.90, -0.55, -0.35, -0.1, 0.25, 0.4, 0.4, 0.4], feet: [0.20, 0.56, 0.10, 0, -0.10, 0.10], tail: [0.7] });
const STAMPS = s({ body: [-0.13, 0.06, 0.13, 0], head: [0.30, 0.18, 0, 0, 0.3], ears: [0.2], trunk: [0.25, 0.2, 0.1, 0, -0.1, -0.2, -0.2, -0.2], feet: [0.12, 0, 0, 0, 0, 0] });
/** It draws a trunk full out of its own belly... */
const SUCKS = s({ body: [-0.03, -0.06, 0.02, 0], head: [0.22, 0.16, 0, 0, 0.35], ears: [0.8], trunk: [0.35, 0.55, 0.65, 0.65, 0.5, 0.35, 0.2, 0.1] });
/** ...and lets go. */
const SPRAYS = s({ body: [0.0, 0.03, -0.03, 0], head: [-0.12, -0.08, 0, 0, 0.4], ears: [1], trunk: [-0.62, -0.42, -0.22, -0.02, 0.10, 0.16, 0.24, 0.30], tail: [0.5] });
/** On its elbows, its head swinging just above the ground. */
const DAZED_ = s({ body: [-0.34, 0.06, 0.32, 0], head: [0.24, -0.22, 0, 0.12, 0.5], ears: [0.05], trunk: [-0.25, -0.2, -0.1, -0.15, -0.35, -0.35, -0.2, 0], feet: [0.26, 0, 0, 0, 0, 0], tail: [0] });
const REELS = s({ body: [-0.10, -0.04, -0.06, 0.10], head: [-0.25, -0.15, 0.2, 0.2, 0.7], ears: [0.8], trunk: [-0.7, -0.4, -0.1, 0.3, 0.5, 0.5, 0.4, 0.2] });
const KNEELS = s({ body: [-0.46, 0.08, 0.36, -0.10], head: [-0.30, -0.10, -0.1, -0.1, 0.8], ears: [0.6], trunk: [-0.5, -0.4, -0.3, -0.2, 0, 0.2, 0.3, 0.3], feet: [0.24, 0, 0.1, 0, 0, 0] });
/** On its right side. The trunk lies where it fell. */
const DEAD = s({ body: [0, 0, 0.02, 0], head: [0.05, 0.06, -0.12, 0, 0.45], ears: [0.05], trunk: [0.05, 0.1, 0.1, -0.15, -0.25, -0.2, 0.2, 0.4], feet: [0.10, 0.04, -0.08, 0.02, 0.05, 0.06], tail: [0.15], side: [1] });

function doing(b: ElephantPose): [Stance, number] {
  const { t, phase, act } = b, w = phase === 'windup', h = phase === 'hit', rest = b.battered > 1 ? s({ head: [0.16, 0.06, 0, 0.05, 0.18], ears: [0.25] }) : STAND;
  switch (act) {
    case 'enter': return phase === 'recover' ? [along(t, [[0, TRUMPET], [0.7, TRUMPET], [1, rest]]), 14] : [s({ head: [-0.02, 0, 0, 0, 0.15], ears: [0.8] }), 5];
    case 'charge': return w ? [along(t, [[0, rest], [0.10, TRUMPET], [0.34, TRUMPET], [0.52, PAWS], [1, PAWS]]), 20] : [CHARGES, 14];
    case 'halt': return h ? [SKIDS, 22] : [along(t, [[0, SKIDS], [1, rest]]), 14];
    case 'stomp': return w ? [along(t, [[0, rest], [0.62, REARS], [1, REARS]]), 22] : h ? [STAMPS, 40] : [along(t, [[0, STAMPS], [0.35, STAMPS], [1, rest]]), 16];
    case 'spray': return w ? [along(t, [[0, rest], [0.35, SUCKS], [0.72, SUCKS], [1, SPRAYS]]), 22] : h ? [SPRAYS, 24] : [along(t, [[0, SPRAYS], [1, rest]]), 12];
    case 'stunned': return w ? [REELS, 20] : h ? [along(t, [[0, REELS], [0.10, DAZED_], [1, DAZED_]]), 12] : [along(t, [[0, DAZED_], [1, rest]]), 14];
    case 'fall': return w ? [along(t, [[0, REELS], [0.35, REELS], [0.6, KNEELS], [1, KNEELS]]), 16] : [s({ side: [t * t] }, between(KNEELS, DEAD, smoothstep(0, 1, t))), 60];
    case 'down': return [DEAD, 60];
    default: return [rest, 6];
  }
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion();

class RealElephant implements ElephantLook {
  readonly root = new THREE.Group();
  private readonly skin: BeastSkin = { ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, blood: { value: 0 }, rage: { value: 0 } };
  private readonly it = new Elephant(this.skin);
  private readonly now: Stance = between(STAND, STAND, 0);
  private readonly g = {} as Record<ElephantBone, number>;
  private readonly grip = new Grip();
  private readonly jolt = new Jolt();
  private readonly rng = makeRng(77);
  /** Swing of the trunk and the ears to the side and ahead, with speeds. */
  private readonly swing = [0, 0, 0, 0];
  private hurt = 0;
  private pace = 0;
  private heading = 0;
  private turn = 0;
  private look = 0;
  private age = 0;
  private shuffle = 0;

  constructor() { this.root.add(this.it.root); }

  pose(dt: number, b: ElephantPose, time: number): void {
    const { it, skin, now, g, jolt } = this, { at, bones } = it, ease = (r: number) => 1 - Math.exp(-r * dt), dead = b.act === 'down' || (b.act === 'fall' && b.phase !== 'windup');
    skin.ice.value += (Number(b.frozen && !dead) - skin.ice.value) * ease(b.frozen ? 9 : 4); skin.burn.value += (Number(b.burning && !dead) - skin.burn.value) * ease(4);
    if (b.frozen && !dead) return;
    const seized = this.grip.update(dt, b.electric && !dead); skin.shock.value = seized * (0.5 + 0.5 * shake(time * 18, 3));
    skin.blood.value += (clamp(0.10 + b.battered * 0.20 + (1 - Math.max(0, b.health)) * 0.15, 0, 1) - skin.blood.value) * ease(4);
    const raging = b.act === 'charge' || b.act === 'stomp' ? 1 : b.act === 'stunned' ? 0.1 : 0.35; skin.rage.value += ((dead ? 0 : raging) - skin.rage.value) * ease(dead ? 1 : 6);
    if (b.hurt > this.hurt + 0.3) jolt.hit((this.rng() - 0.6) * b.hurt * 0.6, (this.rng() - 0.5) * b.hurt * 0.9, (this.rng() - 0.5) * b.hurt * 0.7);
    this.hurt = b.hurt; jolt.update(dt); this.age = b.act === 'down' ? this.age + dt : 0;

    const [to, rate] = doing(b), k = b.act === 'down' && this.age <= dt * 2 ? 1 : ease(rate);
    for (const p of KEYS) to[p].forEach((v, i) => { now[p][i] += (v - now[p][i]) * k; });

    const spin = dt > 0 ? wrap(b.heading - this.heading) / dt : 0; this.heading = b.heading;
    this.turn += (clamp(spin, -2.5, 2.5) - this.turn) * ease(5); this.pace += (b.speed - this.pace) * ease(10);
    const fast = smoothstep(ELEPHANT.walk * 1.4, ELEPHANT.charge.speed * 0.7, this.pace), going = clamp(this.pace / (ELEPHANT.walk * 0.5), 0, 1), steps = dead ? 0 : Math.max(going, 0);
    // On the spot it treads from foot to foot as it turns.
    this.shuffle += dt * 0.55 * clamp(Math.abs(this.turn), 0, 1) * (1 - going);
    const gait = going > 0.03 ? b.gait : (this.shuffle % 1), beat = gait * TAU, walks = Math.max(going, clamp(Math.abs(this.turn) * 0.8, 0, 1) * 0.5) * (dead ? 0 : 1);
    const j = (n: number) => shake(time * 19, n) * seized, breath = dead ? 0 : Math.sin(time * (b.act === 'stunned' ? 2.6 : 1.4)) * (b.act === 'stunned' ? 0.02 : 0.008), { x: gx, y: gy, z: gz } = jolt.now;

    const { root } = it, side = now.side[0], roll = side * 1.42 + (side > 0.98 ? Math.exp(-this.age * 4) * Math.sin(this.age * 16) * 0.05 : 0);
    root.position.set(b.x, 0, b.z); root.quaternion.setFromAxisAngle(v1.set(0, 1, 0), b.heading);
    // Over it goes: round its right feet at first, then its flank meets the sand.
    const lay = Math.sin(roll), over = v2.set(-1.15 * (1 - Math.cos(roll)) + 0.9 * side, 0.93 * lay, 0).applyQuaternion(root.quaternion); root.position.add(over); root.quaternion.multiply(q1.setFromAxisAngle(v1.set(0, 0, 1), roll));

    const [rise, back, pitch, lean] = now.body, bounce = steps * (fast * 0.050 * Math.sin(beat * 2 + 0.6) + (1 - fast) * 0.010 * Math.cos(beat * 2)), rock = steps * (1 - fast * 0.4) * 0.045 * Math.sin(beat - 0.4);
    const pelvis: Flat = [at.hips.y + rise - pitch * -0.10 + bounce + breath + j(1) * 0.02 - Math.abs(gx) * 0.02, at.hips.z + back];
    g.hips = pitch + steps * fast * 0.05 * Math.sin(beat * 2) + j(2) * 0.04; g.spine = g.hips + breath * 0.5; g.chest = g.hips + breath + steps * fast * 0.04 * Math.sin(beat * 2 + 1.2) + j(3) * 0.05;
    const spine = plus(pelvis, turned(less(flat(at.spine), flat(at.hips)), g.hips)), chest = plus(spine, turned(less(flat(at.chest), flat(at.spine)), g.spine));
    const [neck, nod, yaw, tilt, jaw] = now.head, sway = b.act === 'stunned' && b.phase !== 'recover' ? 1 : 0;
    // Its head keeps to itself while the body heaves: half of that is taken back in the neck.
    g.neck = g.chest * 0.35 + neck + steps * (0.05 + fast * 0.05) * Math.sin(beat * 2 - 0.5) + gx * 0.3 + j(4) * 0.12 + sway * 0.05 * Math.sin(time * 2.1); g.head = g.neck * 0.8 + nod + gx * 0.2 + j(5) * 0.12; g.jaw = g.head + clamp(jaw + j(6) * 0.2, 0, 0.9) * 0.55;
    g.tail = g.hips - now.tail[0] * 0.9 - 0.06 * Math.sin(beat); g.tuft = g.tail - now.tail[0] * 0.3;

    // Trunk and ears are heavy and come late.
    const w = this.swing, step = Math.min(dt, 0.033), want = clamp(-this.turn * 0.25, -0.5, 0.5) + steps * 0.10 * Math.sin(beat) + sway * 0.35 * Math.sin(time * 1.7);
    w[1] += ((want - w[0]) * 22 - w[1] * 4.5) * step; w[0] += w[1] * step; const ahead = steps * (0.05 + fast * 0.08) * Math.sin(beat * 2 + 1) - gx * 0.4; w[3] += ((ahead - w[2]) * 30 - w[3] * 5) * step; w[2] += w[3] * step;
    const aims = b.act === 'spray' && b.phase !== 'recover' ? 1 : 0, off = clamp(wrap(Math.atan2(b.aim.x - b.x, b.aim.z - b.z) - b.heading), -1, 1) * (dead ? 0 : aims ? 1 : 0.35); this.look += (off - this.look) * ease(aims ? 16 : 3);
    let last = g.head;
    TRUNK.forEach((name, i) => {
      const loose = i / 7, bend = now.trunk[i], wave = dead ? 0 : (0.05 + 0.04 * loose) * Math.sin(time * 1.3 - i * 0.7) + aims * 0.03 * Math.sin(time * 31 - i * 1.5) * Number(b.phase === 'hit');
      // It hangs by itself, whatever the head does.
      last = lerp(last, dead ? last : g.chest * 0.4, i === 0 ? 0.55 : 0.1) + bend + w[2] * 0.4 + wave + j(20 + i) * 0.3; g[name] = last + it.curl[i];
    });

    // Legs.
    const duty = lerp(0.70, 0.46, fast), reach = (duty * ELEPHANT.stride) / SIZE; bones.hips.position.set(rock * 0.25, pelvis[0], pelvis[1]);
    LEGS.forEach(({ bones: [upper, lower, foot], front, m }, i) => {
      const p = (((gait - (i + 1) / 4) % 1) + 1) % 1, own = front && m < 0 ? 1 : 0; let along = 0, up = 0, toe = 0;
      if (p < duty) along = 0.5 - p / duty; else { const q = (p - duty) / (1 - duty); along = -0.5 + smoothstep(0, 1, q); up = Math.sin(q * Math.PI) * lerp(0.075, 0.17, fast); toe = Math.sin(q * Math.PI) * lerp(0.35, 0.75, fast) * (q < 0.5 ? 1 : 0.6); }
      const rake = b.act === 'charge' && b.phase === 'windup' && b.t > 0.45 && own ? 1 : 0, r = rake * ((time * 2.6) % 1), scrape = rake ? (r < 0.4 ? [0.16 - 0.3 * (r / 0.4), 0.10 * Math.sin((r / 0.4) * Math.PI)] : [-0.14 + 0.3 * ((r - 0.4) / 0.6), -0.05]) : [0, 0];
      const push = now.feet[front ? 0 : 2] + own * now.feet[4] + scrape[0], raise = now.feet[front ? 1 : 3] + own * now.feet[5] + Math.max(0, scrape[1]), rest = flat(at[foot]);
      const goal: Flat = [rest[0] + up * walks + raise + Math.max(0, j(8 + i)) * 0.05, rest[1] + along * reach * going + push + j(12 + i) * 0.03], base = front ? g.chest : g.hips, from = front ? plus(chest, turned(less(flat(at[upper]), flat(at.chest)), g.chest)) : plus(pelvis, turned(less(flat(at[upper]), flat(at.hips)), g.hips));
      const u = less(flat(at[lower]), flat(at[upper])), l = less(flat(at[foot]), flat(at[lower])), A = Math.hypot(...u), B = Math.hypot(...l), way = less(goal, from), d = clamp(Math.hypot(...way), Math.abs(A - B) + 0.05, (A + B) * 0.998), ang = ([y, z]: Flat) => Math.atan2(z, y);
      const open = Math.acos(clamp((A * A + d * d - B * B) / (2 * A * d), -1, 1)), knee = ang(way) - open, joint: Flat = plus(from, [Math.cos(knee) * A, Math.sin(knee) * A]), end: Flat = plus(from, [Math.cos(ang(way)) * d, Math.sin(ang(way)) * d]);
      g[upper] = base + wrap(knee - ang(u) - base); g[lower] = g[upper] + wrap(ang(less(end, joint)) - ang(l) - g[upper]);
      const hangs = clamp(raise * 1.6 + own * now.feet[5], 0, 0.9); g[foot] = toe * walks + hangs + (rake && r < 0.4 ? 0.4 : 0);
      bones[upper].rotation.z = -m * 0 - rock * 0.5 - lean * 0.6 + (side > 0 ? side * (m > 0 ? -0.34 : 0.05) : 0); bones[lower].rotation.z = side > 0 ? side * (m > 0 ? -0.10 : 0.03) : 0;
    });
    for (const n of ELEPHANT_BONES) if (!n.startsWith('ear') && !n.startsWith('flap')) { const parent = bones[n].parent as THREE.Object3D, up = ELEPHANT_BONES.find((o) => bones[o] === parent); bones[n].rotation.x = g[n] - (up ? g[up] : 0); }

    bones.hips.rotation.z = rock + lean + j(16) * 0.05; bones.hips.rotation.y = steps * 0.04 * Math.cos(beat); bones.spine.rotation.y = this.turn * 0.05; bones.chest.rotation.y = this.turn * 0.06 - steps * 0.05 * Math.cos(beat); bones.chest.rotation.z = -rock * 0.6;
    bones.neck.rotation.y = yaw * 0.5 + this.look * 0.22 + this.turn * 0.06 + gy * 0.3; bones.head.rotation.y = yaw * 0.5 + this.look * 0.22 + gy * 0.3 + sway * 0.22 * Math.sin(time * 1.7) + j(17) * 0.15; bones.head.rotation.z = tilt - rock * 0.5 + gz * 0.3 + sway * 0.12 * Math.cos(time * 1.7) + j(18) * 0.12;
    TRUNK.forEach((n, i) => { bones[n].rotation.z = (w[0] * (0.10 + i * 0.035) + (dead ? 0 : 0.03 * Math.sin(time * 0.9 - i * 0.8)) + j(28 + i) * 0.2) * -1 - side * 0.05; bones[n].rotation.y = aims * this.look * (i < 3 ? 0.18 : 0); });
    const flap = dead ? 0 : 0.10 * Math.max(0, Math.sin(time * 1.9)) ** 2 * (1 - fast), trail = fast * 0.25;
    for (const [S, m] of [['L', 1], ['R', -1]] as const) {
      const out = now.ears[0] + flap - trail + 0.12 * Math.sin(beat * 2 + 1.5) * steps * (0.4 + fast) + j(m > 0 ? 40 : 41) * 0.5 + (b.act === 'stomp' && b.phase === 'hit' ? 0.4 : 0), hang = side > 0 && m > 0 ? side * 0.7 : 0;
      bones[`ear${S}`].rotation.set(0, -m * lerp(-0.28, 0.72, out), m * (hang * -1 - w[3] * 0.03)); bones[`flap${S}`].rotation.set(0, -m * lerp(-0.25, 0.30, out) + m * 0.10 * Math.sin(beat * 2) * steps, -m * hang * 0.5);
    }
    bones.tail.rotation.z = dead ? 0 : 0.18 * Math.sin(time * 1.9) + 0.12 * Math.sin(beat); bones.tuft.rotation.z = dead ? 0 : 0.22 * Math.sin(time * 1.9 - 0.8);
    root.updateMatrixWorld(true);
  }

  /** A place on its body, told by where it is on the model, in the space of the stage. */
  private spot(bone: ElephantBone, p: THREE.Vector3): THREE.Vector3 { const { it } = this; return this.root.worldToLocal(it.bones[bone].localToWorld(p.sub(it.at[bone]))); }
  crown(): THREE.Vector3 { return this.spot('head', new THREE.Vector3(0, 1.45, 0.80)); }
  trunk(): THREE.Vector3 { return this.spot('trunk7', this.it.tip.trunk7.clone()); }
  saddle(): THREE.Vector3 { return this.spot('spine', new THREE.Vector3(0, 1.41, 0.05)); }
  foot(i: number): THREE.Vector3 { const n = LEGS[i & 3].bones[2]; return this.spot(n, this.it.tip[n].clone()); }
  dispose(): void { this.it.dispose(); }
}

export { elephantReady };
export const ElephantBody = RealElephant as new () => ElephantLook;

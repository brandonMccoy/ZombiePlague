import type * as THREE from 'three';
import type { Beast, RatBone } from '../assets/beast';
import type { ZombieDef } from '../data/zombies';
import { clamp, lerp, smoothstep } from '../sim/math';
import type { Zombie } from '../sim/world';
import type { BeastBody } from './hound';
import { bendLeg, flat, less, plus, turned, wrap, type Flat } from './limb';
import { Grip, shake, surge } from './seizure';

/** Drawn larger than life, or the small ones are lost on a dark floor. */
export const RAT_SCALE = 1.2;
/** Height of its body, where bullets meet it. */
export const RAT_HEIGHT = 0.3;

const TAU = Math.PI * 2;
const TAILS = ['tail1', 'tail2', 'tail3', 'tail4', 'tail5'] as const;
interface Limb { bones: readonly [upper: RatBone, lower: RatBone, cannon: RatBone, paw: RatBone]; front: boolean; /** Share of a stride by which it lags, bounding and scuttling. */ bound: number; walk: number }
const LIMBS: Limb[] = [
  { bones: ['thighL', 'shinL', 'footL', 'toesL'], front: false, bound: 0, walk: 0 },
  { bones: ['thighR', 'shinR', 'footR', 'toesR'], front: false, bound: 0.05, walk: 0.5 },
  { bones: ['armR', 'foreR', 'wristR', 'fingersR'], front: true, bound: 0.45, walk: 0.75 },
  { bones: ['armL', 'foreL', 'wristL', 'fingersL'], front: true, bound: 0.53, walk: 0.25 },
];

/** `tail` lifts it off the floor, 0 lies flat. */
const STAND = { rise: 0, back: 0, pitch: 0, neck: 0, head: 0, jaw: 0, tail: 0, reachF: 0, liftF: 0, reachH: 0, liftH: 0, gait: 1 };
type Stance = typeof STAND;
const stance = (s: Partial<Stance>): Stance => ({ ...STAND, ...s });
const IDLE = stance({ rise: -0.02, neck: 0.12, head: 0.1, jaw: -0.1 });
const CHASE = stance({ rise: -0.01, neck: -0.08, head: 0.02, jaw: 0.05, tail: 0.5 });
/** Rump up and jaws wide. */
const CROUCH = stance({ rise: -0.05, back: -0.05, pitch: 0.1, neck: -0.25, head: -0.3, jaw: 0.5, tail: 1, reachF: 0.05, reachH: 0.04, gait: 0 });
const LEAP = stance({ rise: 0.05, pitch: -0.32, neck: -0.05, head: -0.15, jaw: 0.75, tail: 0.8, reachF: 0.16, liftF: 0.17, reachH: -0.15, liftH: 0.04, gait: 0 });
const LAND = stance({ rise: -0.04, pitch: 0.08, neck: -0.1, head: 0, jaw: 0.35, tail: 0.4, reachF: 0.05, gait: 0.6 });
const SEIZED = stance({ rise: 0.02, pitch: -0.08, neck: -0.35, head: -0.35, jaw: 0.5, tail: 1.5, reachF: 0.07, reachH: -0.06, gait: 0 });

/** Bounds along like a rat: hind feet and forefeet by turns, the back folding over them, a long bald tail snaking after it. */
export class RatBody implements BeastBody {
  readonly tall = 0.9;
  private readonly now: Stance = { ...IDLE };
  private readonly side: number;
  private phase: number;
  private pace = 0;
  private lean = 0;
  private facing: number | null = null;
  private jolt = 0;
  private joltSide = 0;
  private readonly grip = new Grip();
  private readonly global = {} as Record<RatBone, number>;
  /** How much thicker it is than the one of art/rat.py, for lying on its side and for wounds. */
  private readonly stout: number;

  constructor(readonly rat: Beast<'rat'>, id: number, private readonly topSpeed: number) {
    this.phase = (id * 0.618034) % 1;
    this.side = id % 2 ? 1 : -1;
    rat.root.scale.setScalar(RAT_SCALE * (0.86 + ((id * 0.37) % 1) * 0.3));
    rat.root.rotation.order = 'YXZ';
    this.stout = rat.at.hips.y / 0.25;
  }

  get chains(): THREE.Object3D[][] {
    const b = this.rat.bones, back = [b.chest, b.spine, b.hips], tail = TAILS.map((t) => b[t]);
    return [[b.jaw, b.head, b.neck, ...back, ...tail], [b.fingersL, b.foreL, b.armL, ...back, b.shinR, b.toesR], [b.fingersR, b.foreR, b.armR, ...back, b.shinL, b.toesL]];
  }

  get carried(): number { return this.pace * 0.6; }

  struck(heading: number, force: number): void {
    this.jolt = Math.min(1.4, this.jolt + force); this.joltSide = Math.sin(heading - this.rat.root.rotation.y);
  }

  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { rat, now } = this, AT = rat.at, k = rat.root.scale.x, t = time + z.id * 1.7;
    this.pace += ((dt > 0 ? moved / dt : 0) - this.pace) * (1 - Math.exp(-12 * dt));
    const run = clamp(this.pace / this.topSpeed, 0, 1), done = (total: number) => 1 - clamp(z.timer / total, 0, 1);
    const seized = this.grip.update(dt, !!z.ailing.active.electric);
    const [want, rate] = z.ailing.active.electric ? [SEIZED, 30] as const : z.state === 'idle' ? [IDLE, 6] as const : z.state === 'windup' ? [CROUCH, 18] as const : z.state === 'leap' ? [LEAP, 30] as const : z.state === 'recover' ? [LAND, 18] as const : [CHASE, 12] as const;
    const ease = 1 - Math.exp(-rate * dt);
    for (const key of Object.keys(now) as (keyof Stance)[]) now[key] += (want[key] - now[key]) * ease;

    const bound = smoothstep(0.3, 0.65, run), stride = lerp(0.34, 1.02, bound) * k, going = smoothstep(0.02, 0.12, run) * now.gait;
    this.phase = (this.phase + moved / stride) % 1;
    const beat = this.phase * TAU, flex = Math.sin(beat - 0.4) * bound * going;
    const spin = this.facing === null || dt <= 0 ? 0 : wrap(rat.root.rotation.y - this.facing) / dt;
    this.facing = rat.root.rotation.y;
    this.lean += (clamp(spin * 0.1, -0.5, 0.5) - this.lean) * (1 - Math.exp(-9 * dt));
    this.jolt *= Math.exp(-8 * dt);

    // Asleep or not, its nose never stops.
    const still = 1 - going, sniff = Math.sin(t * 19) * (0.4 + 0.6 * Math.max(0, Math.sin(t * 1.3))) * still;
    const arc = z.state === 'leap' && def.leaps ? Math.sin(done(def.leaps.seconds) * Math.PI) * 0.42 : 0;
    const tear = z.state === 'recover' ? Math.sin(time * 34 + z.id) * smoothstep(0.2, 0.9, z.timer / def.recover) : 0;
    const fit = seized * (0.4 + 0.6 * surge(time, z.id)), j = (n: number) => shake(time * 26, z.id + n) * fit;
    rat.root.position.y += arc + Math.max(0, j(1)) * 0.06;
    rat.root.rotation.z = -this.lean * 0.6 * run + this.jolt * this.joltSide * -0.3 + Math.sin(beat) * 0.05 * going * (1 - bound) + j(2) * 0.12;

    const g = this.global, breath = Math.sin(t * 6) * 0.014;
    g.hips = now.pitch - flex * 0.42 + fit * 0.3 + j(3) * 0.1; g.spine = now.pitch + flex * 0.02 + j(4) * 0.08; g.chest = now.pitch + flex * 0.34 + breath - fit * 0.25 + j(5) * 0.1;
    g.neck = g.chest * 0.3 + now.neck - flex * 0.1 + j(6) * 0.25;
    g.head = g.neck + now.head + sniff * 0.05 + this.jolt * 0.35 + j(7) * 0.3;
    g.jaw = g.head + now.jaw + Math.max(0, sniff) * 0.05 + j(8) * 0.2;

    const pelvis: Flat = [AT.hips.y + now.rise + (Math.cos(beat + 0.6) * 0.045 * bound + Math.abs(Math.sin(beat * 2)) * 0.006) * going - this.jolt * 0.03, AT.hips.z + now.back];
    // The tail lies on the floor, or is held out over it, and a wave runs down it.
    const above = pelvis[0] - AT.hips.y + arc / k;
    TAILS.forEach((b, i) => { g[b] = now.tail * [0.55, 0.42, 0.14, -0.05, -0.2][i] * (0.6 + 0.4 * run) - Math.max(0, above) * (i ? 0 : 1.2) + Math.sin(beat - 1 - i * 0.8) * 0.13 * bound * going + j(11 + i) * 0.4; });
    const spine = plus(pelvis, turned(less(flat(AT.spine), flat(AT.hips)), g.hips)), chest = plus(spine, turned(less(flat(AT.chest), flat(AT.spine)), g.spine)), { bones } = rat;
    bones.hips.position.set(0, pelvis[0], pelvis[1]);

    const duty = lerp(0.6, 0.3, bound), reach = Math.min((duty * stride) / k, 0.27);
    LIMBS.forEach((limb, i) => {
      const [upper, , , paw] = limb.bones, { front } = limb, p = (this.phase + 1 - lerp(limb.walk, limb.bound, bound)) % 1;
      let along = 0, up = 0;
      if (p < duty) along = 0.5 - p / duty;
      else { const s = (p - duty) / (1 - duty); along = -0.5 + smoothstep(0, 1, s); up = Math.sin(s * Math.PI) ** 1.3 * lerp(0.035, front ? 0.09 : 0.08, bound); }
      along = along * reach * going + j(20 + i) * 0.04; up = up * going + Math.max(0, j(24 + i)) * 0.05;
      const rest = flat(AT[paw]), off = front ? now.reachF : now.reachH, raise = front ? now.liftF : now.liftH, foot: Flat = [rest[0] + up + raise, rest[1] + along + off];
      const from = front ? plus(chest, turned(less(flat(AT[upper]), flat(AT.chest)), g.chest)) : plus(pelvis, turned(less(flat(AT[upper]), flat(AT.hips)), g.hips));
      const fold = clamp(-(along + off) * 2.4, front ? -0.4 : 0, 1) + (up + raise * 0.4) * (front ? 7 : 5);
      bendLeg(AT, g, limb.bones, from, front ? g.chest : g.hips, foot, fold, front);
      g[paw] = up + raise > 0.015 ? fold * 1.1 : 0;
    });
    for (const b of rat.names) { const parent = rat.parent[b]; bones[b].rotation.x = g[b] - (parent ? g[parent] : 0); }
    const look = still * Math.sin(t * 0.8) * 0.35;
    bones.neck.rotation.set(bones.neck.rotation.x, look + this.lean * 0.7 + tear * 0.35, tear * 0.2);
    bones.head.rotation.set(bones.head.rotation.x, look * 0.6 + tear * 0.35 + this.jolt * this.joltSide * 0.5 + j(30) * 0.5, tear * 0.5 + this.side * 0.08 + j(31) * 0.5);
    bones.spine.rotation.y = this.lean * 0.5; bones.chest.rotation.y = this.lean * 0.4;
    TAILS.forEach((b, i) => { bones[b].rotation.y = -this.lean * 0.5 + Math.sin(t * lerp(1.4, 9, run) - i * 0.95) * (0.1 + i * 0.05) * lerp(1, 0.8, run) + this.side * 0.12 * still; });
  }

  tip(share: number): void {
    const { root } = this.rat;
    root.rotation.z += share * this.side * 1.6;
    root.position.y += share * 0.1 * this.stout * root.scale.x;
  }

  /** Tumbles over, kicks at the air on its back, and curls up. */
  fall(age: number, ground: number): void {
    const { rat, side, stout } = this, { bones, root } = rat, k = root.scale.x, down = Math.min(1, age * 4), hit = down * down, slack = 1 - Math.exp(-age * 6);
    if (age > 2.5) { root.position.y = ground + 0.115 * stout * k; return; }
    root.rotation.z = side * (hit * 2.35 - 0.6 * smoothstep(0.9, 1.5, age)); root.rotation.x *= 1 - slack * 0.1;
    root.position.y = ground + (lerp(0, 0.21, hit) - 0.095 * smoothstep(0.9, 1.5, age)) * stout * k + Math.sin(down * Math.PI) * 0.22;
    const kick = (o: number) => Math.sin(age * 38 + o) * Math.exp(-age * 2) * 0.6;
    const set = (b: RatBone, x: number, y = 0, z = 0) => { const r = bones[b].rotation; r.x += (x - r.x) * slack * 0.24; r.y += (y - r.y) * slack * 0.2; r.z += (z - r.z) * slack * 0.2; };
    set('hips', 0.1); set('spine', 0.18, side * 0.1); set('chest', 0.2, side * 0.12); set('neck', -0.15, side * 0.15); set('head', 0.1, side * 0.2); set('jaw', 0.5);
    // On its side now, so that nodding curls the tail along the floor, and turning lets it down onto it.
    TAILS.forEach((b, i) => set(b, 0.26 + kick(i) * 0.4, side * [0.02, -0.02, -0.14, -0.12, -0.06][i], 0));
    for (const S of ['L', 'R'] as const) {
      const o = S === 'L' ? 0 : 2;
      set(`arm${S}`, -0.4 + kick(o)); set(`fore${S}`, -0.5 + kick(o + 1)); set(`wrist${S}`, 0.7); set(`fingers${S}`, 0.4);
      set(`thigh${S}`, -0.2 + kick(o + 3)); set(`shin${S}`, 0.3 - kick(o + 3)); set(`foot${S}`, 0.4); set(`toes${S}`, 0.4);
    }
  }

  pierce(heading: number, rng: () => number): void {
    const from = heading - this.rat.root.rotation.y, x = -Math.sin(from), z = -Math.cos(from), r = () => rng() - 0.5, s = this.stout;
    if (Math.abs(z) > 0.75) this.rat.wound(r() * 0.08, (0.27 + rng() * 0.05) * s, z > 0 ? 0.24 : -0.36, 0.024 * s);
    else this.rat.wound(Math.sign(x) * 0.1 * s, (0.22 + rng() * 0.08) * s, r() * 0.4 - 0.05, 0.026 * s);
  }
}

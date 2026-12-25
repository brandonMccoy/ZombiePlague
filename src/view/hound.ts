import * as THREE from 'three';
import { AT, DOG_BONES, parentOf, type Dog, type DogBone } from '../assets/dog';
import type { ZombieDef } from '../data/zombies';
import { clamp, lerp } from '../sim/math';
import type { Zombie } from '../sim/world';
import { Grip, shake, surge } from './seizure';

/** Drawn a little larger than life, or it is lost among grown people. */
export const DOG_SCALE = 1.16;
/** Height of its body, where bullets meet it. */
export const DOG_HEIGHT = 0.62;

const TAU = Math.PI * 2;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** A point or vector seen from the side: up and forward. Turning by a positive angle tips the nose down. */
type Flat = [y: number, z: number];
const flat = (v: THREE.Vector3): Flat => [v.y, v.z];
const less = (a: Flat, b: Flat): Flat => [a[0] - b[0], a[1] - b[1]];
const plus = (a: Flat, b: Flat): Flat => [a[0] + b[0], a[1] + b[1]];
const turned = ([y, z]: Flat, t: number): Flat => [y * Math.cos(t) - z * Math.sin(t), y * Math.sin(t) + z * Math.cos(t)];
const angle = ([y, z]: Flat) => Math.atan2(z, y);
const wrap = (a: number) => a - TAU * Math.round(a / TAU);

interface Limb {
  bones: [girdle: DogBone | null, upper: DogBone, lower: DogBone, cannon: DogBone, paw: DogBone];
  front: boolean;
  /** Share of a stride by which it lags, galloping and walking. */
  gallop: number; walk: number;
}
const LIMBS: Limb[] = [
  { bones: [null, 'thighL', 'shinL', 'hockL', 'toesL'], front: false, gallop: 0, walk: 0 },
  { bones: [null, 'thighR', 'shinR', 'hockR', 'toesR'], front: false, gallop: 0.1, walk: 0.5 },
  { bones: ['scapR', 'armR', 'foreR', 'wristR', 'fingersR'], front: true, gallop: 0.46, walk: 0.75 },
  { bones: ['scapL', 'armL', 'foreL', 'wristL', 'fingersL'], front: true, gallop: 0.57, walk: 0.25 },
];

/** Everything about a stance that eases into the next one. */
const STAND = { rise: 0, back: 0, pitch: 0, neck: 0, head: 0, jaw: 0, tail: 0, reachF: 0, liftF: 0, reachH: 0, liftH: 0, gait: 1 };
type Stance = typeof STAND;
const stance = (s: Partial<Stance>): Stance => ({ ...STAND, ...s });
const IDLE = stance({ rise: -0.03, neck: 0.75, head: -0.1, jaw: -0.12 });
const CHASE = stance({ rise: -0.045, neck: 0.42, head: -0.3, jaw: 0.02, tail: 0.75 });
/** Haunches up, chest to the ground, every tooth showing. */
const CROUCH = stance({ rise: -0.15, back: -0.09, pitch: 0.17, neck: 0.62, head: -0.72, jaw: 0.1, tail: 0.95, reachF: 0.1, reachH: 0.07, gait: 0 });
const LEAP = stance({ rise: 0.07, pitch: -0.22, neck: 0.3, head: -0.12, jaw: 0.42, tail: 1.15, reachF: 0.36, liftF: 0.3, reachH: -0.36, liftH: 0.13, gait: 0 });
const LAND = stance({ rise: -0.09, pitch: 0.12, neck: 0.4, head: -0.35, jaw: 0.28, tail: 0.6, reachF: 0.1, reachH: 0.08, gait: 0.6 });
/** Electrocuted: up on stiff legs, back arched, head wrenched up, tail like a rod. */
const SEIZED = stance({ rise: 0.02, back: -0.02, pitch: -0.06, neck: 0.05, head: -0.45, jaw: 0.34, tail: 1.35, reachF: 0.13, reachH: -0.11, gait: 0 });

/** Moves a dog's bones: a gallop whose paws stay put while they are down, and the crouch, leap and bite. */
export class DogBody {
  private readonly now: Stance = { ...IDLE };
  private readonly side: number;
  private phase: number;
  private pace = 0;
  private lean = 0;
  private facing: number | null = null;
  private jolt = 0;
  private joltSide = 0;
  private readonly grip = new Grip();
  private readonly global = {} as Record<DogBone, number>;

  constructor(readonly dog: Dog, id: number, private readonly topSpeed: number) {
    this.phase = (id * 0.618034) % 1;
    this.side = id % 2 ? 1 : -1;
    dog.root.scale.setScalar(DOG_SCALE * (0.94 + ((id * 0.37) % 1) * 0.12));
    dog.root.rotation.order = 'YXZ';
  }

  /** Metres per second it still slides at when it dies. */
  get carried(): number { return this.pace * 0.55; }

  /** `heading` is the way the blow went, `force` around 1. */
  struck(heading: number, force: number): void {
    const from = heading - this.dog.root.rotation.y;
    this.jolt = Math.min(1.4, this.jolt + force); this.joltSide = Math.sin(from);
  }

  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { dog, now } = this, k = dog.root.scale.x, t = time + z.id * 1.7;
    this.pace += ((dt > 0 ? moved / dt : 0) - this.pace) * (1 - Math.exp(-10 * dt));
    const run = clamp(this.pace / this.topSpeed, 0, 1), done = (total: number) => 1 - clamp(z.timer / total, 0, 1);
    const seized = this.grip.update(dt, !!z.ailing.active.electric);
    const [want, rate] = z.ailing.active.electric ? [SEIZED, 30] as const : z.state === 'idle' ? [IDLE, 5] as const : z.state === 'windup' ? [CROUCH, 13] as const : z.state === 'leap' ? [LEAP, 24] as const : z.state === 'recover' ? [LAND, 16] as const : [CHASE, 9] as const;
    const ease = 1 - Math.exp(-rate * dt);
    for (const key of Object.keys(now) as (keyof Stance)[]) now[key] += (want[key] - now[key]) * ease;

    // Long bounds at speed, short steps when slow.
    const bound = smooth(0.35, 0.7, run), stride = lerp(0.72, 1.75, bound) * k, going = smooth(0.02, 0.12, run) * now.gait;
    this.phase = (this.phase + moved / stride) % 1;
    const beat = this.phase * TAU, flex = Math.sin(beat - 0.5) * bound * going;
    const spin = this.facing === null || dt <= 0 ? 0 : wrap(dog.root.rotation.y - this.facing) / dt;
    this.facing = dog.root.rotation.y;
    this.lean += (clamp(spin * run * 0.12, -0.3, 0.3) - this.lean) * (1 - Math.exp(-8 * dt));
    this.jolt *= Math.exp(-7 * dt);

    const shiver = z.state === 'windup' ? Math.sin(time * 61 + z.id) * 0.012 * done(def.windup) : 0;
    const twitch = Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 2.3) - 0.55) * Math.sin(t * 27);
    const arc = z.state === 'leap' && def.leaps ? Math.sin(done(def.leaps.seconds) * Math.PI) * 0.34 : 0;
    // Tears at whatever it has hold of.
    const tear = z.state === 'recover' ? Math.sin(time * 26 + z.id) * smooth(0.25, 0.9, z.timer / def.recover) : 0;
    const fit = seized * (0.4 + 0.6 * surge(time, z.id)), j = (n: number) => shake(time * 24, z.id + n) * fit;
    dog.root.position.y += arc + Math.max(0, j(1)) * 0.05;
    dog.root.rotation.z = -this.lean + this.jolt * this.joltSide * -0.22 + Math.sin(beat) * 0.03 * going * (1 - bound) + j(2) * 0.09;

    const g = this.global, breath = Math.sin(t * 3.1) * 0.012;
    // The back folds and stretches with every bound.
    g.hips = now.pitch - flex * 0.3 + fit * 0.24 + j(3) * 0.08; g.spine = now.pitch + flex * 0.04 + j(4) * 0.06; g.chest = now.pitch + flex * 0.26 + breath - fit * 0.24 + j(5) * 0.08;
    g.neck = g.chest * 0.35 - fit * 0.2 + j(6) * 0.25 + now.neck - flex * 0.1 + Math.sin(beat + 1) * 0.05 * going;
    g.head = g.neck + now.head + j(7) * 0.3 - flex * 0.05 + this.jolt * 0.35;
    g.jaw = g.head + now.jaw + j(8) * 0.16 + Math.sin(t * 7.3) * 0.035 + bound * 0.05;
    const wag = Math.sin(beat - 1.2) * 0.25 * bound * going;
    // The tail streams out behind it at a run and hangs when it stands.
    const lift = now.tail * lerp(0.35, 1, Math.max(bound, 1 - now.gait));
    g.tail1 = g.hips + lift * 0.8 + wag; g.tail2 = g.tail1 + lift * 0.3 + wag; g.tail3 = g.tail2 + lift * 0.1 + wag;

    const pelvis: Flat = [AT.hips.y + now.rise + (Math.cos(beat + 0.6) * 0.045 * bound + Math.abs(Math.sin(beat * 2)) * 0.008) * going - this.jolt * 0.05 + shiver, AT.hips.z + now.back];
    const spine = plus(pelvis, turned(less(flat(AT.spine), flat(AT.hips)), g.hips)), chest = plus(spine, turned(less(flat(AT.chest), flat(AT.spine)), g.spine));
    const { bones } = dog;
    bones.hips.position.set(0, pelvis[0], pelvis[1]);

    const duty = lerp(0.62, 0.27, bound), reach = (duty * stride) / k;
    for (const limb of LIMBS) {
      const [girdle, upper, lower, cannon, paw] = limb.bones, { front } = limb;
      const p = (this.phase + 1 - lerp(limb.walk, limb.gallop, bound)) % 1;
      let along = 0, up = 0;
      if (p < duty) along = 0.5 - p / duty;
      else { const s = (p - duty) / (1 - duty); along = -0.5 + smooth(0, 1, s); up = Math.sin(s * Math.PI) ** 1.3 * lerp(0.07, front ? 0.2 : 0.17, bound); }
      const n = 10 + LIMBS.indexOf(limb) * 2;
      along = along * reach * going + j(n) * 0.07; up = up * going + Math.max(0, j(n + 1)) * 0.07;
      const rest = flat(AT[paw]), off = front ? now.reachF : now.reachH, raise = front ? now.liftF : now.liftH;
      const foot: Flat = [rest[0] + up + raise, rest[1] + along + off];
      let from: Flat, base: number;
      if (girdle) {
        const top = plus(chest, turned(less(flat(AT[girdle]), flat(AT.chest)), g.chest));
        g[girdle] = g.chest - (along + off) * 0.75;
        from = plus(top, turned(less(flat(AT[upper]), flat(AT[girdle])), g[girdle])); base = g[girdle];
      } else { from = plus(pelvis, turned(less(flat(AT[upper]), flat(AT.hips)), g.hips)); base = g.hips; }
      // The last long bone tips back as the paw trails, and folds up as it swings through.
      const fold = clamp(-(along + off) * 1.5, -0.35, 0.9) + (up + raise * 0.3) * (front ? 6.5 : 3.5);
      const joint = less(foot, turned(less(rest, flat(AT[cannon])), fold));
      const u = less(flat(AT[lower]), flat(AT[upper])), l = less(flat(AT[cannon]), flat(AT[lower])), a = Math.hypot(...u), b = Math.hypot(...l), to = less(joint, from);
      const d = clamp(Math.hypot(...to), Math.abs(a - b) + 0.02, (a + b) * 0.995), open = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
      const way = angle(to) + (front ? open : -open), elbow = plus(from, [Math.cos(way) * a, Math.sin(way) * a]);
      const end = plus(from, [Math.cos(angle(to)) * d, Math.sin(angle(to)) * d]);
      g[upper] = base + wrap(way - angle(u) - base);
      g[lower] = g[upper] + wrap(angle(less(end, elbow)) - angle(l) - g[upper]);
      g[cannon] = fold;
      g[paw] = fold * (up + raise > 0.02 ? 1.15 : 0);
    }
    this.apply();
    bones.neck.rotation.z = tear * 0.12; bones.neck.rotation.y = tear * 0.3 + Math.sin(t * 0.8) * 0.18 * (z.state === 'idle' ? 1 : 0.2) + this.lean * 0.6;
    bones.head.rotation.z = j(20) * 0.5 + tear * 0.35 + twitch * 0.35 + this.side * 0.09; bones.head.rotation.y = j(21) * 0.4 + tear * 0.25 + twitch * 0.2 + this.jolt * this.joltSide * 0.5;
    bones.spine.rotation.y = this.lean * 0.45; bones.chest.rotation.y = this.lean * 0.35;
    bones.tail1.rotation.y = -this.lean + Math.sin(t * 2.1) * 0.12; bones.tail2.rotation.y = -this.lean * 0.8 + Math.sin(t * 2.1 - 0.7) * 0.14;
  }

  /** Turns angles against the street into angles against each parent. */
  private apply(): void {
    for (const b of DOG_BONES) { const parent = parentOf(b); this.dog.bones[b].rotation.x = this.global[b] - (parent ? this.global[parent] : 0); }
  }

  /** Knocked over: rolls onto its side by a share `flat`, on top of the pose it has. */
  tip(flat: number): void {
    const { root } = this.dog;
    root.rotation.z += flat * this.side * 1.5;
    root.position.y += flat * 0.13 * root.scale.x;
  }

  /** Dead: thrown on its side, legs folding as they go slack. `age` is seconds since, `ground` the height of the street. */
  fall(age: number, ground: number): void {
    const { dog, side } = this, { bones, root } = dog, k = root.scale.x, down = Math.min(1, age * 3.4), hit = down * down, slack = 1 - Math.exp(-age * 6);
    if (age > 2.5) { root.position.y = ground + 0.115 * k; return; }
    root.rotation.z = lerp(0, side * (Math.PI / 2 + 0.06), hit) + (down >= 1 ? Math.sin(Math.min(1, (age - 0.29) * 5) * Math.PI) * -0.13 * side : 0);
    root.rotation.x *= 1 - slack * 0.1;
    root.position.y = ground + lerp(0, 0.115, hit) * k + Math.sin(down * Math.PI) * 0.12;
    const kick = Math.sin(age * 34) * Math.exp(-age * 2.6) * 0.3;
    const set = (b: DogBone, x: number, y = 0, z = 0) => { const r = bones[b].rotation; r.x += (x - r.x) * slack * 0.22; r.y += (y - r.y) * slack * 0.2; r.z += (z - r.z) * slack * 0.2; };
    set('hips', 0.05); set('spine', 0.1, side * 0.08); set('chest', -0.06, side * 0.12);
    set('neck', -0.25, side * 0.1, 0); set('head', 0.1, side * 0.22, side * -0.12); set('jaw', 0.3);
    set('tail1', 0.35, 0.2); set('tail2', 0.1, 0.3); set('tail3', 0, 0.25);
    for (const S of ['L', 'R'] as const) {
      // The upper legs droop across the lower ones.
      const top = (S === 'L') === side < 0, spread = (S === 'L' ? -1 : 1) * (top ? 0.2 : 0.03), odd = top ? 1 : 0.5;
      set(`scap${S}`, 0.1); set(`arm${S}`, -0.35 * odd + kick, 0, spread); set(`fore${S}`, 0.25 + kick); set(`wrist${S}`, 0.55); set(`fingers${S}`, 0.25);
      set(`thigh${S}`, 0.3 * odd - kick, 0, spread); set(`shin${S}`, 0.15 - kick); set(`hock${S}`, 0.2); set(`toes${S}`, 0.35);
    }
  }

  /** Which spot on the standing dog a bullet from `heading` strikes. */
  pierce(heading: number, rng: () => number): void {
    const from = heading - this.dog.root.rotation.y, x = -Math.sin(from), z = -Math.cos(from), ahead = Math.abs(z) > 0.7;
    if (ahead && z > 0) this.dog.wound((rng() - 0.5) * 0.1, 0.56 + rng() * 0.12, 0.28, 0.03);
    else if (ahead) this.dog.wound((rng() - 0.5) * 0.1, 0.58 + rng() * 0.06, -0.4, 0.03);
    else this.dog.wound(Math.sign(x) * 0.1, 0.5 + rng() * 0.12, -0.3 + rng() * 0.5, 0.032);
  }
}


import * as THREE from 'three';
import { joints, parentIn, type Beast, type DeerBone } from '../assets/beast';
import type { ZombieDef } from '../data/zombies';
import { clamp, lerp } from '../sim/math';
import type { Zombie } from '../sim/world';
import type { BeastBody } from './hound';
import { bendLeg, flat, less, plus, smooth, turned, wrap, type Flat } from './limb';
import { Grip, shake, surge } from './seizure';

/** Height of its body, where bullets meet it. */
export const DEER_HEIGHT = 0.95;

const TAU = Math.PI * 2, AT = joints('deer'), BONES = Object.keys(AT) as DeerBone[];

interface Limb { bones: [girdle: DeerBone | null, upper: DeerBone, lower: DeerBone, cannon: DeerBone, hoof: DeerBone]; front: boolean; /** Share of a stride by which it lags, galloping and walking. */ gallop: number; walk: number }
const LIMBS: Limb[] = [
  { bones: [null, 'thighL', 'shinL', 'hockL', 'toesL'], front: false, gallop: 0, walk: 0 },
  { bones: [null, 'thighR', 'shinR', 'hockR', 'toesR'], front: false, gallop: 0.08, walk: 0.5 },
  { bones: ['scapR', 'armR', 'foreR', 'wristR', 'fingersR'], front: true, gallop: 0.44, walk: 0.75 },
  { bones: ['scapL', 'armL', 'foreL', 'wristL', 'fingersL'], front: true, gallop: 0.54, walk: 0.25 },
];

/** Everything about a stance that eases into the next one. Angles of the neck, nape and head add up. */
const STAND = { rise: 0, back: 0, pitch: 0, neck: 0, nape: 0, head: 0, jaw: 0, reachF: 0, liftF: 0, reachH: 0, gait: 1 };
type Stance = typeof STAND;
const stance = (s: Partial<Stance>): Stance => ({ ...STAND, ...s });
/** Head hanging, as if it had forgotten how to graze. */
const IDLE = stance({ rise: -0.03, neck: 0.62, nape: 0.12, head: -0.12, jaw: 0.08 });
/** Low and forward, eyes on the player. */
const STALK = stance({ rise: -0.05, neck: 0.55, nape: 0.05, head: -0.42, jaw: 0.05 });
const LOWER = stance({ rise: -0.11, pitch: 0.1, back: -0.07, neck: 0.72, nape: 0.36, head: 0.12, reachF: 0.08, reachH: 0.1, gait: 0.5 });
const CHARGE = stance({ rise: -0.06, pitch: 0.04, neck: 0.78, nape: 0.36, head: 0.08, jaw: 0.1 });
/** Up on its hind legs. */
const REAR = stance({ rise: 0.02, back: 0.16, pitch: -0.86, neck: 0.5, nape: 0.12, head: 0.2, jaw: 0.35, reachF: 0.3, liftF: 0.86, reachH: 0.12, gait: 0 });
const STRIKE = stance({ rise: -0.1, back: 0.34, pitch: 0.12, neck: 0.42, nape: 0.1, head: -0.1, jaw: 0.28, reachF: 0.5, reachH: 0.1, gait: 0 });
const LAND = stance({ rise: -0.08, pitch: 0.06, neck: 0.5, head: -0.2, jaw: 0.15, gait: 0.7 });
const SEIZED = stance({ rise: 0.02, pitch: -0.05, neck: -0.32, nape: -0.2, head: -0.2, jaw: 0.3, reachF: 0.16, reachH: -0.15, gait: 0 });

/** Moves a deer's bones: it stalks with its head low, charges behind its antlers, and rears up to strike with its hooves. */
export class DeerBody implements BeastBody {
  readonly tall = 2.3;
  private readonly now: Stance = { ...IDLE };
  private readonly side: number;
  private phase: number;
  private pace = 0;
  private lean = 0;
  private facing: number | null = null;
  private jolt = 0;
  private joltSide = 0;
  private readonly grip = new Grip();
  private readonly g = {} as Record<DeerBone, number>;

  constructor(readonly deer: Beast<'deer'>, id: number) {
    this.phase = (id * 0.618034) % 1;
    this.side = id % 2 ? 1 : -1;
    deer.root.scale.setScalar(0.95 + ((id * 0.37) % 1) * 0.12);
    deer.root.rotation.order = 'YXZ';
  }

  get carried(): number { return this.pace * 0.6; }

  get chains(): THREE.Object3D[][] {
    const { bones: b } = this.deer, back = [b.chest, b.spine, b.hips], fore = (S: 'L' | 'R') => [b[`fingers${S}`], b[`fore${S}`], b[`arm${S}`]], hind = (S: 'L' | 'R') => [b[`shin${S}`], b[`hock${S}`], b[`toes${S}`]];
    return [[b.jaw, b.head, b.nape, b.neck, ...back, b.tail], [...fore('L'), ...back, ...hind('R')], [...fore('R'), ...back, ...hind('L')], [b.head, b.nape, b.neck, b.chest, ...fore('L').reverse()]];
  }

  struck(heading: number, force: number): void {
    this.jolt = Math.min(1.2, this.jolt + force * 0.7); this.joltSide = Math.sin(heading - this.deer.root.rotation.y);
  }

  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { deer, now, g } = this, k = deer.root.scale.x, t = time + z.id * 1.7, run = def.charges!;
    this.pace += ((dt > 0 ? moved / dt : 0) - this.pace) * (1 - Math.exp(-10 * dt));
    const speed = clamp(this.pace / run.speed, 0, 1), rears = z.state === 'windup' && !z.charging, lowers = z.state === 'windup' && z.charging;
    // `charging` stays set after a run, so the blow that ends in a recovery can be told from it.
    const struck = z.state === 'recover' && !z.charging, since = struck ? def.recover - z.timer : 0, seized = this.grip.update(dt, !!z.ailing.active.electric);
    const [want, rate] = z.ailing.active.electric ? [SEIZED, 30] as const : z.state === 'idle' ? [IDLE, 4] as const : rears ? [REAR, 8] as const : lowers ? [LOWER, 9] as const
      : z.state === 'charge' ? [CHARGE, 12] as const : struck && since < 0.3 ? [STRIKE, 26] as const : z.state === 'recover' ? [LAND, 8] as const : [STALK, 6] as const;
    const ease = 1 - Math.exp(-rate * dt);
    for (const key of Object.keys(now) as (keyof Stance)[]) now[key] += (want[key] - now[key]) * ease;

    const trot = smooth(0.2, 0.4, speed), bound = smooth(0.45, 0.8, speed), stride = lerp(lerp(1.15, 1.9, trot), 3.1, bound) * k, going = smooth(0.01, 0.06, speed) * now.gait;
    this.phase = (this.phase + moved / stride) % 1;
    const beat = this.phase * TAU, flex = Math.sin(beat - 0.5) * bound * going;
    const spin = this.facing === null || dt <= 0 ? 0 : wrap(deer.root.rotation.y - this.facing) / dt;
    this.facing = deer.root.rotation.y;
    this.lean += (clamp(spin * speed * 0.14, -0.25, 0.25) - this.lean) * (1 - Math.exp(-8 * dt));
    this.jolt *= Math.exp(-7 * dt);

    const twitch = Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 2.3) - 0.55) * Math.sin(t * 27);
    const fit = seized * (0.4 + 0.6 * surge(time, z.id)), j = (n: number) => shake(time * 24, z.id + n) * fit;
    deer.root.position.y += Math.max(0, j(1)) * 0.05;
    deer.root.rotation.z = -this.lean + this.jolt * this.joltSide * -0.14 + Math.sin(beat) * 0.025 * going * (1 - bound) + j(2) * 0.08;

    const breath = Math.sin(t * 2.4) * 0.012, nod = Math.sin(beat * 2 + 0.6) * 0.05 * going * (1 - bound);
    // Tosses its head before it runs, and hooks upward with its antlers at the end.
    const toss = lowers ? Math.sin(time * 9 + z.id) * 0.16 * smooth(0, 0.3, z.timer / run.windup) : 0, hook = z.state === 'recover' && z.charging ? smooth(0.7, 1, z.timer / run.recover) : 0;
    g.hips = now.pitch - flex * 0.26 + fit * 0.15 + j(3) * 0.06; g.spine = now.pitch * (rears ? 1.05 : 1) + flex * 0.03 + j(4) * 0.05; g.chest = now.pitch * (rears ? 1.1 : 1) + flex * 0.22 + breath - fit * 0.15 + j(5) * 0.06;
    g.neck = g.chest * 0.45 + now.neck + nod - flex * 0.16 - hook * 0.5 + toss + j(6) * 0.2;
    g.nape = g.neck + now.nape + toss * 0.6 - hook * 0.25 + j(7) * 0.2;
    g.head = g.nape + now.head - nod * 0.6 - hook * 0.3 + this.jolt * 0.3 + j(8) * 0.25;
    g.jaw = g.head + now.jaw + Math.sin(t * 6.1) * 0.03 + bound * 0.05 + Math.max(0, j(9)) * 0.2;
    g.tail = g.hips - 0.25 * bound - Math.max(0, twitch) * 0.8;

    const pelvis: Flat = [AT.hips.y + now.rise + (Math.cos(beat + 0.6) * 0.07 * bound + Math.abs(Math.sin(beat * 2)) * 0.012) * going - this.jolt * 0.05, AT.hips.z + now.back];
    const spine = plus(pelvis, turned(less(flat(AT.spine), flat(AT.hips)), g.hips)), chest = plus(spine, turned(less(flat(AT.chest), flat(AT.spine)), g.spine));
    const { bones } = deer;
    bones.hips.position.set(0, pelvis[0], pelvis[1]);

    const duty = lerp(lerp(0.62, 0.46, trot), 0.25, bound), reach = (duty * stride) / k;
    LIMBS.forEach((limb, i) => {
      const [girdle, upper, lower, cannon, hoof] = limb.bones, { front } = limb, left = upper.endsWith('L');
      const p = (this.phase + 1 - lerp(limb.walk, limb.gallop, bound)) % 1;
      let along = 0, up = 0;
      if (p < duty) along = 0.5 - p / duty;
      else { const s = (p - duty) / (1 - duty); along = -0.5 + smooth(0, 1, s); up = Math.sin(s * Math.PI) ** 1.2 * lerp(lerp(0.1, 0.2, trot), front ? 0.34 : 0.28, bound); }
      along = along * reach * going + j(10 + i * 2) * 0.09; up = up * going + Math.max(0, j(11 + i * 2)) * 0.09;
      let off = front ? now.reachF : now.reachH, raise = front ? now.liftF : 0;
      if (front && rears) { const paw = Math.sin(time * 11 + z.id + (left ? 0 : 2.4)); off += paw * 0.17 * (raise / 0.86); raise += Math.cos(time * 11 + z.id + (left ? 0 : 2.4)) * 0.15 * (raise / 0.86); }
      // One hoof scrapes the ground before it runs.
      if (front && lowers && left === this.side > 0) { const s = (time * 2.6) % 1; off += lerp(0.16, -0.26, smooth(0, 0.45, s)) * (s < 0.45 ? 1 : 0) + (s < 0.45 ? 0 : lerp(-0.26, 0.16, smooth(0.45, 1, s))); raise += s < 0.45 ? 0 : Math.sin(((s - 0.45) / 0.55) * Math.PI) * 0.17; }
      const rest = flat(AT[hoof]), foot: Flat = [rest[0] + up + raise, rest[1] + along + off];
      let from: Flat, base: number;
      if (girdle) {
        const top = plus(chest, turned(less(flat(AT[girdle]), flat(AT.chest)), g.chest));
        g[girdle] = g.chest - clamp((along + off) * 0.55, -0.5, 0.35);
        from = plus(top, turned(less(flat(AT[upper]), flat(AT[girdle])), g[girdle])); base = g[girdle];
      } else { from = plus(pelvis, turned(less(flat(AT[upper]), flat(AT.hips)), g.hips)); base = g.hips; }
      const fold = clamp(-(along + off) * (raise > 0.4 ? 0 : 0.9), -0.35, 0.8) + Math.min(1.5, up * (front ? 3.6 : 2.2) + raise * (front ? 0.75 : 0.4));
      bendLeg(AT, g, [upper, lower, cannon, hoof], from, base, foot, fold, front);
      g[hoof] = fold * (up + raise > 0.03 ? 1.25 : 0);
    });
    for (const b of BONES) { const parent = parentIn('deer', b); bones[b].rotation.x = g[b] - (parent ? g[parent] : 0); }
    const look = z.state === 'idle' ? 1 : 0.25;
    bones.neck.rotation.y = Math.sin(t * 0.7) * 0.16 * look + this.lean * 0.5; bones.nape.rotation.y = Math.sin(t * 0.7 - 0.5) * 0.14 * look + this.lean * 0.4;
    bones.head.rotation.z = this.side * 0.1 + twitch * 0.3 + j(20) * 0.4; bones.head.rotation.y = twitch * 0.2 + this.jolt * this.joltSide * 0.4 + j(21) * 0.35;
    bones.spine.rotation.y = this.lean * 0.4; bones.chest.rotation.y = this.lean * 0.3; bones.tail.rotation.y = twitch * 0.8;
  }

  tip(flat: number): void {
    const { root } = this.deer;
    root.rotation.z += flat * this.side * 1.5;
    root.position.y += flat * 0.16 * root.scale.x;
  }

  fall(age: number, ground: number): void {
    const { deer, side } = this, { bones, root } = deer, k = root.scale.x, down = Math.min(1, age * 2.3), hit = down * down, slack = 1 - Math.exp(-age * 5);
    if (age > 3) { root.position.y = ground + 0.15 * k; return; }
    root.rotation.z = lerp(0, side * (Math.PI / 2 + 0.03), hit) + (down >= 1 ? Math.sin(Math.min(1, (age - 0.43) * 4) * Math.PI) * -0.09 * side : 0);
    root.rotation.x *= 1 - slack * 0.1;
    // The legs give way before it has gone over.
    root.position.y = ground + lerp(0, 0.15, hit) * k - Math.sin(down * Math.PI) * 0.22;
    const kick = Math.sin(age * 27) * Math.exp(-age * 2.2) * 0.32;
    const set = (b: DeerBone, x: number, y = 0, z = 0) => { const r = bones[b].rotation; r.x += (x - r.x) * slack * 0.2; r.y += (y - r.y) * slack * 0.2; r.z += (z - r.z) * slack * 0.2; };
    set('hips', 0.04); set('spine', 0.08, side * 0.05); set('chest', -0.05, side * 0.08);
    // One antler holds the head off the ground.
    set('neck', 0.25, side * 0.02); set('nape', -0.1, side * -0.16); set('head', -0.2, side * -0.22, side * 0.1); set('jaw', 0.3); set('tail', 0.2, 0.2);
    for (const S of ['L', 'R'] as const) {
      const top = (S === 'L') === side < 0, spread = (S === 'L' ? -1 : 1) * (top ? 0.16 : 0.03), odd = top ? 1 : 0.5;
      set(`scap${S}`, 0.1); set(`arm${S}`, -0.3 * odd + kick, 0, spread); set(`fore${S}`, 0.35 + kick); set(`wrist${S}`, 0.6 * odd + 0.2); set(`fingers${S}`, 0.4);
      set(`thigh${S}`, 0.3 * odd - kick, 0, spread); set(`shin${S}`, 0.15 - kick); set(`hock${S}`, 0.25); set(`toes${S}`, 0.4);
    }
  }

  pierce(heading: number, rng: () => number): void {
    const from = heading - this.deer.root.rotation.y, x = -Math.sin(from), z = -Math.cos(from), ahead = Math.abs(z) > 0.75;
    if (ahead && z > 0) this.deer.wound((rng() - 0.5) * 0.14, 0.85 + rng() * 0.3, 0.42, 0.04);
    else if (ahead) this.deer.wound((rng() - 0.5) * 0.14, 0.92 + rng() * 0.12, -0.72, 0.04);
    else this.deer.wound(Math.sign(x) * 0.15, 0.84 + rng() * 0.22, -0.6 + rng() * 0.85, 0.042);
  }
}

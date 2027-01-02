import * as THREE from 'three';
import type { Beast, GatorBone } from '../assets/beast';
import type { ZombieDef } from '../data/zombies';
import { clamp, lerp, smoothstep } from '../sim/math';
import type { Zombie } from '../sim/world';
import type { BeastBody } from './hound';
import { wrap } from './limb';
import { Grip, shake, surge } from './seizure';

/** Height of its body, where bullets meet it. */
export const GATOR_HEIGHT = 0.34;

const TAU = Math.PI * 2;

const STAND = { rise: 0, pitch: 0, head: 0, jaw: 0, curl: 0, tuck: 0, stiff: 0 };
type Stance = typeof STAND;
const stance = (s: Partial<Stance>): Stance => ({ ...STAND, ...s });
/** On its belly. */
const IDLE = stance({ rise: -0.115, jaw: 0.04 });
const WALK = stance({ rise: 0.035, head: -0.06, jaw: 0.1 });
const SWIM = stance({ rise: 0.02, head: -0.05, jaw: 0.08, tuck: 1 });
const RISE = stance({ rise: 0.03, pitch: -0.14, head: -0.3, jaw: 0.5 });
/** Drawn back to one side with its jaws open. */
const COIL = stance({ rise: -0.05, pitch: -0.07, head: -0.34, jaw: 0.68, curl: 1 });
const LUNGE = stance({ rise: 0.06, pitch: -0.1, head: -0.22, jaw: 0.62, tuck: 0.6 });
const SNAP = stance({ rise: -0.03, head: 0.04, jaw: 0.03 });
const SEIZED = stance({ rise: 0, pitch: -0.05, head: -0.4, jaw: 0.42, stiff: 1 });

/** Moves an alligator's bones: it winds from side to side over legs that take turns, lunges with open jaws, and thrashes what it bit. */
export class GatorBody implements BeastBody {
  readonly tall = 1.3;
  private readonly now: Stance = { ...IDLE };
  private readonly side: number;
  private phase: number;
  private pace = 0;
  private turn = 0;
  private facing: number | null = null;
  private jolt = 0;
  private readonly grip = new Grip();
  /** From the root to the tip. */
  private readonly tail: GatorBone[];

  /** `depth` says how many metres of water it is in, 0 on land. */
  constructor(readonly gator: Beast<'gator'>, id: number, private readonly depth: (x: number, z: number) => number) {
    this.phase = (id * 0.618034) % 1;
    this.tail = gator.names.filter((b) => b.startsWith('tail'));
    this.side = id % 2 ? 1 : -1;
    gator.root.scale.setScalar(0.96 + ((id * 0.37) % 1) * 0.14);
    gator.root.rotation.order = 'YXZ';
  }

  get carried(): number { return this.pace * 0.4; }

  get chains(): THREE.Object3D[][] {
    const { bones: b } = this.gator, back = [b.chest, b.spine, b.hips];
    return [[b.jaw, b.head, b.neck, ...back, b.tail1, b.tail2, b.tail3], [b.handL, b.foreL, b.armL, ...back, b.thighR, b.shinR, b.footR], [b.handR, b.foreR, b.armR, ...back, b.thighL, b.shinL, b.footL], [b[this.tail[this.tail.length - 1]], b.tail3, b.tail1, ...back.slice().reverse(), b.neck, b.head]];
  }

  struck(_heading: number, force: number): void { this.jolt = Math.min(1.2, this.jolt + force); }

  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { gator, now } = this, { bones, root } = gator, k = root.scale.x, t = time + z.id * 1.7, wet = this.depth(z.x, z.z) > 0.15;
    root.visible = !z.under;
    if (z.under) { Object.assign(now, SWIM); this.facing = null; return; }
    this.pace += ((dt > 0 ? moved / dt : 0) - this.pace) * (1 - Math.exp(-10 * dt));
    const speed = clamp(this.pace / def.speed, 0, 1.4), seized = this.grip.update(dt, !!z.ailing.active.electric);
    const [want, rate] = z.ailing.active.electric ? [SEIZED, 26] as const : z.state === 'idle' ? [IDLE, 4] as const : z.state === 'surface' ? [RISE, 9] as const : z.state === 'windup' ? [COIL, 9] as const
      : z.state === 'leap' ? [LUNGE, 26] as const : z.state === 'recover' ? [SNAP, 34] as const : z.wait > 0 && speed < 0.15 ? [RISE, 6] as const : wet ? [SWIM, 7] as const : [WALK, 7] as const;
    const ease = 1 - Math.exp(-rate * dt);
    for (const key of Object.keys(now) as (keyof Stance)[]) now[key] += (want[key] - now[key]) * ease;

    const stride = 0.85 * k, going = smoothstep(0.03, 0.25, speed);
    this.phase = (this.phase + moved / stride) % 1;
    const beat = this.phase * TAU, spin = this.facing === null || dt <= 0 ? 0 : wrap(root.rotation.y - this.facing) / dt;
    this.facing = root.rotation.y;
    this.turn += (clamp(spin * 0.22, -0.5, 0.5) - this.turn) * (1 - Math.exp(-7 * dt));
    this.jolt *= Math.exp(-7 * dt);

    const up = z.state === 'surface' ? 1 - clamp(z.timer / def.lurks!.rise, 0, 1) : 1;
    const tear = z.state === 'recover' ? smoothstep(0.35, 0.9, z.timer / def.recover) : 0, thrash = Math.sin(time * 19 + z.id) * tear;
    const arc = z.state === 'leap' && def.leaps ? Math.sin((1 - clamp(z.timer / def.leaps.seconds, 0, 1)) * Math.PI) * 0.16 : 0;
    const fit = seized * (0.4 + 0.6 * surge(time, z.id)), j = (n: number) => shake(time * 24, z.id + n) * fit, loose = 1 - now.stiff;
    const breath = Math.sin(t * 1.7) * 0.012, coil = now.curl * this.side;
    // Shoots up out of the water, head first.
    root.position.y += (now.rise + breath * 0.5) * k + arc - (1 - smoothstep(0, 0.75, up)) * 0.62 + Math.max(0, j(1)) * 0.06;
    root.rotation.x = now.pitch - (1 - up) * 0.35 + this.jolt * 0.05;
    root.rotation.z = Math.sin(beat) * 0.05 * going * (1 - now.tuck) + thrash * 0.42 + j(2) * 0.14;

    const wave = Math.sin(beat) * 0.15 * going * lerp(1, 0.5, now.tuck) * loose;
    const set = (b: GatorBone, x: number, y: number, r = 0) => bones[b].rotation.set(x, y, r);
    set('hips', 0, -wave * 0.7 + coil * 0.12); set('spine', breath + j(3) * 0.09, wave * 0.8 - coil * 0.2 + this.turn * 0.35 + j(4) * 0.12); set('chest', j(5) * 0.08, wave * 0.6 - coil * 0.24 + this.turn * 0.35 + thrash * 0.12);
    set('neck', now.head * 0.45 + this.jolt * 0.12 + j(6) * 0.16, -wave * 0.8 + coil * 0.3 + this.turn * 0.4 + thrash * 0.28 + j(7) * 0.2);
    set('head', now.head * 0.55 - this.jolt * 0.1 + j(8) * 0.2, -wave * 0.5 + coil * 0.2 + thrash * 0.3 + Math.sin(t * 0.8) * 0.06 * (1 - going), thrash * 0.3 + j(9) * 0.3);
    set('jaw', Math.max(0, now.jaw + Math.sin(t * 2.3) * 0.03 + this.jolt * 0.16 + Math.max(0, j(10)) * 0.3), 0);
    // The wave runs down the tail and grows. It swims with that, and swings it when it bites.
    const beatTail = lerp(beat, time * 7 + z.id, now.tuck * (1 - going)), sweep = lerp(0.1 + 0.13 * going, 0.24, now.tuck) * loose;
    // Written for five bones. One with more bends each of them less.
    const part = 5 / this.tail.length;
    this.tail.forEach((b, n) => { const i = n * part; set(b, ((n === 0 ? 0.05 : -0.015) - now.rise * 0.25 + j(12 + n) * 0.1) * part, (Math.sin(beatTail - 0.9 - i * 0.75) * sweep * (0.55 + i * 0.2) - this.turn * 0.35 - coil * 0.2 + Math.sin(time * 13 - i * 0.8) * tear * 0.2 + Math.sin(t * 0.9 - i * 0.6) * 0.05 + j(18 + n) * 0.22) * part); });

    // Legs: diagonal pairs, each pushing back while it is down and swinging forward through the air.
    const duty = 0.62;
    for (const [S, m] of [['L', 1], ['R', -1]] as const) for (const front of [true, false]) {
      const p = (this.phase + (front === (m > 0) ? 0 : 0.5)) % 1, n = 24 + (front ? 0 : 6) + (m > 0 ? 0 : 3);
      const s = (p - duty) / (1 - duty), along = (p < duty ? 0.5 - p / duty : -0.5 + smoothstep(0, 1, s)) * going, lift = p < duty ? 0 : Math.sin(s * Math.PI) * going;
      const crouch = -now.rise * 5, tuck = now.tuck * 0.9, kick = now.tuck * Math.sin(time * 8 + n) * 0.15;
      // A turn of a left leg toward the head is a turn to the right.
      const [upper, lower, paw] = front ? ([`arm${S}`, `fore${S}`, `hand${S}`] as const) : ([`thigh${S}`, `shin${S}`, `foot${S}`] as const);
      set(upper, 0, m * (-along * 0.95 + tuck * (front ? 0.95 : 0.55) + kick) + j(n) * 0.25, m * (lift * 0.55 + crouch + tuck * 0.12) + j(n + 1) * 0.3);
      set(lower, 0, m * (-along * 0.25 + tuck * 0.2), m * (-lift * 0.25 - crouch * 0.9) + j(n + 2) * 0.3);
      set(paw, lift * 0.5 + tuck * 0.9, m * along * 0.5, 0);
    }
  }

  /** Bowled over: on its back, legs in the air. */
  tip(flat: number): void {
    const { root } = this.gator, a = flat * 2.95;
    root.rotation.z += a * this.side;
    root.position.y += (1 - Math.cos(a)) * 0.29 * root.scale.x;
  }

  /** Its legs give way and it sinks onto its belly, tail lashing one last time. */
  fall(age: number, ground: number): void {
    const { gator, side } = this, { bones, root } = gator, k = root.scale.x, slack = 1 - Math.exp(-age * 5), down = Math.min(1, age * 3), lash = Math.exp(-age * 1.7);
    root.position.y += (ground - 0.125 * k - root.position.y) * (age > 1 ? 1 : 0.2);
    if (age > 3.5) return;
    root.rotation.x *= 0.85; root.rotation.z += (side * 0.09 + Math.sin(age * 12) * 0.3 * lash * (1 - down * 0.5) - root.rotation.z) * 0.25;
    const set = (b: GatorBone, x: number, y: number, z = 0) => { const r = bones[b].rotation; r.x += (x - r.x) * slack * 0.2; r.y += (y - r.y) * slack * 0.2; r.z += (z - r.z) * slack * 0.2; };
    set('spine', 0, side * 0.12); set('chest', 0, side * 0.1); set('neck', 0.08, side * -0.18); set('head', 0.06, side * -0.14, side * 0.2); set('jaw', 0.2, 0);
    const part = 5 / this.tail.length;
    this.tail.forEach((b, i) => set(b, 0, (side * 0.16 + Math.sin(age * 11 - i * part * 0.8) * 0.4 * lash) * part));
    for (const [S, m] of [['L', 1], ['R', -1]] as const) { set(`arm${S}`, 0, m * 0.35, m * 0.33); set(`fore${S}`, 0, 0, m * 0.2); set(`hand${S}`, 0.3, 0); set(`thigh${S}`, 0, m * 0.4, m * 0.33); set(`shin${S}`, 0, 0, m * 0.1); set(`foot${S}`, 0.3, 0); }
  }

  pierce(heading: number, rng: () => number): void {
    const from = heading - this.gator.root.rotation.y, x = -Math.sin(from), z = -Math.cos(from), ahead = Math.abs(z) > 0.8;
    if (ahead) this.gator.wound((rng() - 0.5) * 0.2, 0.42, z > 0 ? 0.45 + rng() * 0.4 : -0.7 + rng() * 0.3, 0.045);
    else this.gator.wound(Math.sign(x) * (0.14 + rng() * 0.1), 0.38 + rng() * 0.05, -0.5 + rng() * 1.1, 0.045);
  }
}

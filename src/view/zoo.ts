import * as THREE from 'three';
import { ZOO_SIZE, type ZooBeast, type ZooId } from '../assets/zooanimals';
import type { ZombieDef } from '../data/zombies';
import { clamp, lerp, smoothstep } from '../sim/math';
import type { Zombie } from '../sim/world';
import type { BeastBody } from './hound';
import { bendLeg, flat, less, plus, stands, turned, wrap, type Flat } from './limb';
import { Grip, shake, surge } from './seizure';

/** Height of their bodies, where bullets meet them. */
export const ZOO_HEIGHT: Record<ZooId, number> = { lion: 1, hyena: 0.74, chimp: 0.75, rhino: 1.15, python: 0.22, vulture: 0.55, penguin: 0.5 };

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------------ on four legs
type Side = 'L' | 'R';
/** Everything about a stance that eases into the next one. Lengths in the measures of the model, angles against the street. */
const STAND = { rise: 0, back: 0, pitch: 0, neck: 0, head: 0, jaw: 0, tail: 0, reachF: 0, liftF: 0, reachH: 0, liftH: 0, gait: 1, snarl: 0 };
type Stance = typeof STAND;
const stance = (s: Partial<Stance>): Stance => ({ ...STAND, ...s });
type Mood = 'idle' | 'chase' | 'run' | 'windup' | 'leap' | 'charge' | 'recover' | 'stunned' | 'flee' | 'roar' | 'perch' | 'drop' | 'seized';

interface Spec {
  /** Metres per second at which it goes over from a walk to its fastest gait. */
  bounds: [number, number];
  /** Metres covered by a stride, walking and at full speed. */
  stride: [number, number];
  /** Share of a stride that a foot is on the ground, and how high it is lifted. */
  duty: [number, number]; lift: [number, number];
  /** How much its back folds at full speed. */
  flex: number;
  /** Half as wide as it is, which is how high it lies when dead. */
  lies: number;
  /** Seconds it takes to go down. */
  topples: number;
  tall: number;
  moods: Partial<Record<Mood, Stance>>;
}
const SPECS: Record<'lion' | 'hyena' | 'chimp' | 'rhino', Spec> = {
  lion: {
    bounds: [2.6, 5], stride: [2.2, 4], duty: [0.66, 0.27], lift: [0.07, 0.2], flex: 1, lies: 0.12, topples: 0.55, tall: 2.1, moods: {
      idle: stance({ rise: -0.01, neck: 0.25, head: 0.05, jaw: 0.08, tail: 0.1 }), chase: stance({ rise: -0.1, neck: 0.3, head: -0.12, jaw: 0.12, tail: 0.25, snarl: 0.5 }), run: stance({ rise: -0.03, neck: 0.12, head: -0.05, jaw: 0.22, tail: 0.7, snarl: 0.6 }),
      windup: stance({ rise: -0.19, back: -0.1, pitch: 0.12, neck: 0.3, head: -0.3, jaw: 0.35, tail: 0.6, reachF: 0.12, reachH: 0.07, gait: 0, snarl: 1 }), leap: stance({ rise: 0.09, pitch: -0.28, neck: -0.05, head: -0.05, jaw: 0.75, tail: 0.9, reachF: 0.42, liftF: 0.36, reachH: -0.42, liftH: 0.12, gait: 0, snarl: 1 }),
      recover: stance({ rise: -0.08, pitch: 0.12, neck: 0.35, head: -0.1, jaw: 0.4, tail: 0.5, reachF: 0.12, reachH: 0.06, gait: 0.6, snarl: 1 }), roar: stance({ rise: 0.01, pitch: -0.07, neck: -0.32, head: -0.28, jaw: 0.85, tail: 0.5, reachF: 0.05, gait: 0, snarl: 1 }), flee: stance({ rise: -0.06, neck: 0.3, jaw: 0.15, tail: -0.1 }),
    },
  },
  hyena: {
    bounds: [2.4, 4.4], stride: [1.25, 2.5], duty: [0.62, 0.29], lift: [0.07, 0.17], flex: 0.8, lies: 0.115, topples: 0.32, tall: 1.75, moods: {
      idle: stance({ rise: -0.02, neck: 0.55, head: 0.1, jaw: 0.05 }), chase: stance({ rise: -0.05, neck: 0.42, head: -0.12, jaw: 0.08, tail: 0.3 }), run: stance({ rise: -0.03, neck: 0.3, head: -0.1, jaw: 0.2, tail: 1 }),
      windup: stance({ rise: -0.14, back: -0.08, pitch: 0.14, neck: 0.5, head: -0.45, jaw: 0.3, tail: 1.4, reachF: 0.1, reachH: 0.06, gait: 0 }), leap: stance({ rise: 0.05, pitch: -0.24, neck: 0.15, head: -0.15, jaw: 0.6, tail: 1.4, reachF: 0.36, liftF: 0.28, reachH: -0.34, liftH: 0.12, gait: 0 }),
      recover: stance({ rise: -0.09, pitch: 0.12, neck: 0.5, head: -0.25, jaw: 0.2, tail: 1.1, reachF: 0.1, reachH: 0.07, gait: 0.6 }),
    },
  },
  chimp: {
    bounds: [2.5, 5], stride: [1.15, 2.6], duty: [0.6, 0.34], lift: [0.06, 0.14], flex: 0.9, lies: 0.14, topples: 0.36, tall: 1.7, moods: {
      idle: stance({ rise: -0.03, neck: 0.25, head: 0.05, jaw: 0 }), chase: stance({ neck: 0.05, head: -0.05, jaw: 0.1 }), run: stance({ rise: -0.03, neck: -0.05, head: -0.1, jaw: 0.35 }),
      // On its hind legs, both fists over its head, screaming.
      windup: stance({ rise: 0.11, back: 0.1, pitch: -0.72, neck: 0.42, head: 0.1, jaw: 0.55, reachF: 0.05, liftF: 1.45, gait: 0 }), leap: stance({ rise: 0.1, pitch: -0.38, neck: 0.1, head: 0.05, jaw: 0.6, reachF: 0.42, liftF: 0.72, reachH: -0.2, liftH: 0.12, gait: 0 }),
      recover: stance({ rise: -0.1, pitch: 0.28, neck: 0.15, head: -0.35, jaw: 0.4, reachF: 0.24, reachH: 0.06, gait: 0.4 }), perch: stance({ rise: -0.2, back: 0.02, pitch: -0.5, neck: 0.55, head: 0.2, jaw: 0.1, reachF: -0.02, liftF: 0.12, reachH: 0.16, gait: 0 }),
      drop: stance({ rise: 0.06, pitch: -0.5, neck: 0.35, head: 0.2, jaw: 0.6, reachF: 0.12, liftF: 1.35, reachH: 0.04, liftH: 0.06, gait: 0 }),
    },
  },
  rhino: {
    bounds: [3, 6.5], stride: [2.7, 4.6], duty: [0.68, 0.36], lift: [0.05, 0.13], flex: 0.35, lies: 0.16, topples: 0.95, tall: 2.6, moods: {
      idle: stance({ neck: 0.22, head: 0.1, jaw: 0.05 }), chase: stance({ rise: -0.01, neck: 0.08, head: -0.05, jaw: 0.05, tail: 0.3 }), windup: stance({ rise: -0.045, pitch: 0.05, back: -0.05, neck: 0.4, head: 0.16, jaw: 0.1, tail: 0.9, gait: 0.4 }),
      charge: stance({ rise: -0.03, pitch: 0.02, neck: 0.4, head: 0.05, jaw: 0.12, tail: 1.1 }), recover: stance({ rise: -0.02, neck: -0.15, head: -0.35, jaw: 0.2, tail: 0.5, gait: 0.7 }), stunned: stance({ rise: -0.075, pitch: 0.09, neck: 0.45, head: 0.3, jaw: 0.35, reachF: 0.05, gait: 0 }),
    },
  },
};
const SEIZED = stance({ rise: 0.02, back: -0.02, pitch: -0.06, neck: -0.05, head: -0.4, jaw: 0.5, tail: 1.3, reachF: 0.12, reachH: -0.1, gait: 0, snarl: 1 });
/** How fast each mood is taken on. */
const RATE: Partial<Record<Mood, number>> = { idle: 5, windup: 13, leap: 24, recover: 16, charge: 10, roar: 7, drop: 18, seized: 30, stunned: 6 };

interface Limb { S: Side; front: boolean; /** Share of a stride by which it lags, at full speed and walking. */ run: number; walk: number }
const LIMBS: Limb[] = [{ S: 'L', front: false, run: 0, walk: 0 }, { S: 'R', front: false, run: 0.1, walk: 0.5 }, { S: 'R', front: true, run: 0.46, walk: 0.75 }, { S: 'L', front: true, run: 0.57, walk: 0.25 }];

/** Lion, hyena, chimp and rhino: feet that stay put while they are down, and a stance for all they do. */
class Prowler implements BeastBody {
  readonly tall: number;
  private readonly spec: Spec;
  private readonly now: Stance = { ...STAND };
  private readonly side: number;
  private readonly tail: string[];
  private readonly grip = new Grip();
  private readonly g: Record<string, number> = {};
  private phase: number;
  private pace = 0;
  private lean = 0;
  private facing: number | null = null;
  private jolt = 0;
  private joltSide = 0;
  private high = 0;
  /** It struck with a paw and did not spring. */
  private pawed = false;

  constructor(private readonly it: ZooBeast, private readonly kind: keyof typeof SPECS, id: number) {
    this.spec = SPECS[kind]; this.tall = this.spec.tall; this.phase = (id * 0.618034) % 1; this.side = id % 2 ? 1 : -1; this.tail = it.names.filter((b) => b.startsWith('tail'));
    it.root.scale.setScalar(ZOO_SIZE[kind] * (kind === 'lion' ? 1 : 0.95 + ((id * 0.37) % 1) * 0.11)); it.root.rotation.order = 'YXZ';
  }

  get chains(): THREE.Object3D[][] {
    const { bones: b } = this.it, back = [b.chest, b.spine, b.hips], fore = (S: Side) => [b[`fingers${S}`], b[`fore${S}`], b[`arm${S}`]], hind = (S: Side) => [b[`shin${S}`], b[`hock${S}`], b[`toes${S}`]];
    return [[b.jaw, b.head, b.neck, ...back], [...fore('L'), ...back, ...hind('R')], [...fore('R'), ...back, ...hind('L')], [b.head, b.neck, b.chest, ...fore('L').reverse()]];
  }
  get carried(): number { return this.pace * (this.kind === 'rhino' ? 0.75 : 0.55); }

  struck(heading: number, force: number): void { const k = this.kind === 'rhino' ? 0.25 : this.kind === 'lion' ? 0.55 : 1; this.jolt = Math.min(1.3 * k, this.jolt + force * k); this.joltSide = Math.sin(heading - this.it.root.rotation.y); }

  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { it, now, spec, g, kind } = this, { at, bones, root } = it, k = root.scale.x, t = time + z.id * 1.7, state = z.state as string;
    this.pace += ((dt > 0 ? moved / dt : 0) - this.pace) * (1 - Math.exp(-10 * dt));
    this.high = (z as { height?: number }).height ?? 0; root.position.y += this.high;
    const bound = smoothstep(spec.bounds[0], spec.bounds[1], this.pace), seized = this.grip.update(dt, !!z.ailing.active.electric);
    const mood: Mood = z.ailing.active.electric ? 'seized' : state in spec.moods && state !== 'chase' ? state as Mood : bound > 0.4 && spec.moods.run ? 'run' : 'chase';
    const want = mood === 'seized' ? SEIZED : spec.moods[mood]!, ease = 1 - Math.exp(-(RATE[mood] ?? 8) * dt), done = (total: number) => 1 - clamp(z.timer / total, 0, 1);
    for (const key of Object.keys(now) as (keyof Stance)[]) now[key] += (want[key] - now[key]) * ease;

    const stride = lerp(spec.stride[0], spec.stride[1], bound), going = smoothstep(0.05, 0.5, this.pace) * now.gait;
    this.phase = (this.phase + moved / stride) % 1;
    const beat = this.phase * TAU, flex = Math.sin(beat - 0.5) * bound * going * spec.flex, spin = this.facing === null || dt <= 0 ? 0 : wrap(root.rotation.y - this.facing) / dt;
    this.facing = root.rotation.y; this.lean += (clamp(spin * clamp(this.pace / 7, 0, 1) * 0.12, -0.28, 0.28) - this.lean) * (1 - Math.exp(-8 * dt)); this.jolt *= Math.exp(-7 * dt);

    if (state === 'windup') this.pawed = !z.charging; else if (state === 'leap') this.pawed = false;
    const winds = state === 'windup', shiver = winds ? Math.sin(time * 61 + z.id) * 0.010 * done(def.windup) : 0, twitch = Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 2.3) - 0.55) * Math.sin(t * 27);
    const arc = state === 'leap' && def.leaps && !this.high ? Math.sin(done(def.leaps.seconds) * Math.PI) * (kind === 'chimp' ? 0.95 : 0.5) : 0;
    // Tears at whatever it has hold of. A chimp drums with its fists instead, and a rhino tosses its horn.
    const bites = kind === 'lion' || kind === 'hyena', tear = state === 'recover' && bites ? Math.sin(time * (kind === 'lion' ? 17 : 25) + z.id) * smoothstep(0.25, 0.9, z.timer / def.recover) : 0;
    const roar = state === 'roar' ? 1 : 0, dazed = state === 'stunned' ? 1 : 0, fit = seized * (0.4 + 0.6 * surge(time, z.id)), j = (n: number) => shake(time * 24, z.id + n) * fit;
    root.position.y += arc + Math.max(0, j(1)) * 0.05 * k;
    root.rotation.z = -this.lean + this.jolt * this.joltSide * -0.2 + Math.sin(beat) * (kind === 'chimp' ? 0.07 : 0.03) * going * (1 - bound) + j(2) * 0.08 + dazed * Math.sin(time * 2.6) * 0.07;

    const breath = Math.sin(t * (bound > 0.3 ? 6 : 2.6)) * 0.014, nod = Math.sin(beat * 2 + 0.6) * 0.05 * going * (1 - bound), scream = kind === 'chimp' && (winds || state === 'drop') ? Math.sin(time * 33) * 0.05 : 0;
    // Hooks its horn upward at the end of a run.
    const hook = kind === 'rhino' && state === 'recover' ? smoothstep(0.55, 1, z.timer / def.recover) * 0.35 : 0, paws = kind === 'rhino' && winds;
    g.hips = now.pitch - flex * 0.28 + fit * 0.2 + j(3) * 0.07; g.spine = now.pitch * 1.03 + flex * 0.04 + j(4) * 0.06; g.chest = now.pitch * 1.06 + flex * 0.24 + breath - fit * 0.2 + j(5) * 0.07;
    g.neck = g.chest * 0.4 + now.neck + nod - flex * 0.12 - hook + j(6) * 0.22 + (paws ? Math.sin(time * 6 + z.id) * 0.1 : 0) + dazed * Math.sin(time * 1.9) * 0.1;
    g.head = g.neck + now.head - nod * 0.5 - flex * 0.04 - hook * 0.6 + this.jolt * 0.3 + j(7) * 0.28 + scream; g.jaw = g.head + Math.max(0, now.jaw + j(8) * 0.16 + Math.sin(t * 6.3) * 0.03 + bound * 0.05 + roar * Math.sin(time * 40) * 0.025 + scream * 1.6);
    const wag = Math.sin(beat - 1.2) * 0.22 * bound * going, lash = kind === 'lion' && winds ? Math.sin(time * 13) * 0.6 : 0; let last = g.hips;
    this.tail.forEach((b, i) => { last = g[b] = last + now.tail * [0.8, 0.3, 0.05, -0.1][i] + wag; bones[b].rotation.y = -this.lean * 0.8 + Math.sin(t * 2.1 - i * 0.7) * 0.14 + lash * Math.cos(i * 0.6); });

    const pelvis: Flat = [at.hips.y + now.rise + (Math.cos(beat + 0.6) * 0.045 * bound * spec.flex + Math.abs(Math.sin(beat * 2)) * 0.010) * going - this.jolt * 0.04 + shiver, at.hips.z + now.back + (tear ? Math.sin(time * 11) * 0.02 : 0)];
    const spine = plus(pelvis, turned(less(flat(at.spine), flat(at.hips)), g.hips)), chest = plus(spine, turned(less(flat(at.chest), flat(at.spine)), g.spine));
    bones.hips.position.set(0, pelvis[0], pelvis[1]);
    const duty = lerp(spec.duty[0], spec.duty[1], bound), reach = (duty * stride) / k;
    LIMBS.forEach(({ S, front, run, walk }, i) => {
      const [girdle, upper, lower, cannon, paw] = front ? [`scap${S}`, `arm${S}`, `fore${S}`, `wrist${S}`, `fingers${S}`] : [null, `thigh${S}`, `shin${S}`, `hock${S}`, `toes${S}`], p = (this.phase + 1 - lerp(walk, run, bound)) % 1;
      let along = 0, up = 0;
      if (p < duty) along = 0.5 - p / duty; else { const s = (p - duty) / (1 - duty); along = -0.5 + smoothstep(0, 1, s); up = Math.sin(s * Math.PI) ** 1.3 * lerp(spec.lift[0], spec.lift[1], bound); }
      along = along * reach * going + j(10 + i * 2) * 0.07; up = up * going + Math.max(0, j(11 + i * 2)) * 0.07;
      let off = front ? now.reachF : now.reachH, raise = front ? now.liftF : now.liftH;
      if (front && kind === 'chimp' && state === 'recover') { const s = Math.max(0, Math.sin(time * 19 + (S === 'L' ? 0 : Math.PI))) * smoothstep(0.3, 0.8, z.timer / def.recover); raise += s * 0.3; }
      // The lion strikes with one paw: up beside its head, then down and across.
      if (front && kind === 'lion' && !z.charging && (S === 'L') === this.side > 0) { const up2 = winds ? smoothstep(0, 0.7, done(def.windup)) : 0, hit = state === 'recover' && this.pawed ? smoothstep(0.2, 0.62, z.timer / def.recover) : 0; raise += up2 * 0.38 + hit * 0.12; off += up2 * 0.36 + hit * 0.42; bones[upper].rotation.z = (S === 'L' ? 1 : -1) * (up2 * 0.35 - hit * 0.45); }
      // A foot scrapes the ground before it runs.
      if (front && paws && (S === 'L') === this.side > 0) { const s = (time * 1.9) % 1; off += s < 0.45 ? lerp(0.13, -0.17, smoothstep(0, 0.45, s)) : lerp(-0.17, 0.13, smoothstep(0.45, 1, s)); raise += s < 0.45 ? 0 : Math.sin(((s - 0.45) / 0.55) * Math.PI) * 0.09; }
      const rest = stands(at, paw), foot: Flat = [rest[0] + up + raise, rest[1] + along + off]; let from: Flat, base: number;
      if (girdle) { const top = plus(chest, turned(less(flat(at[girdle]), flat(at.chest)), g.chest)); g[girdle] = g.chest - clamp((along + off) * 0.65 + raise * 0.5, -0.6, 0.9); from = plus(top, turned(less(flat(at[upper]), flat(at[girdle])), g[girdle])); base = g[girdle]; }
      else { from = plus(pelvis, turned(less(flat(at[upper]), flat(at.hips)), g.hips)); base = g.hips; }
      const heavy = kind === 'rhino' ? 0.5 : 1, high = smoothstep(0.4, 0.8, raise), fold = lerp(clamp(-(along + off) * 1.2 * heavy, -0.35, 0.8) + (up + Math.min(raise, 0.3) * 0.4) * (front ? 5.5 : 3) * heavy, -2.5, high);
      bendLeg(at, g, [upper, lower, cannon, paw], from, base, foot, fold, front); g[paw] = high > 0.1 ? fold : fold * (up + raise > 0.02 ? 1.15 : 0);
      // Raised arms spread a little.
      if (front && kind === 'chimp') bones[upper].rotation.z = (S === 'L' ? 1 : -1) * smoothstep(0.3, 0.9, raise) * 0.22;
    });
    for (const b of it.names) if (b in g) { const parent = it.parent[b]; bones[b].rotation.x = g[b] - (parent ? g[parent] : 0); }

    const look = state === 'idle' || state === 'perch' ? 1 : 0.2;
    bones.neck.rotation.z = tear * 0.12; bones.neck.rotation.y = tear * 0.3 + Math.sin(t * 0.8) * 0.22 * look + this.lean * 0.6;
    bones.head.rotation.z = j(20) * 0.45 + tear * 0.32 + twitch * 0.3 + this.side * 0.07 + dazed * Math.sin(time * 2.3) * 0.2; bones.head.rotation.y = j(21) * 0.35 + tear * 0.25 + twitch * 0.2 + this.jolt * this.joltSide * 0.5 + dazed * Math.sin(time * 1.7) * 0.25;
    bones.spine.rotation.y = this.lean * 0.45; bones.chest.rotation.y = this.lean * 0.35 - Math.sin(beat) * (kind === 'chimp' ? 0.13 : 0.04) * going * (1 - bound); bones.hips.rotation.y = Math.sin(beat) * 0.05 * going * (1 - bound);
    if (kind === 'lion') this.face(now.snarl, t);
  }

  /** The lips of the lion draw up from its teeth, and its ears go back. */
  private face(snarl: number, t: number): void {
    const { at, bones } = this.it;
    for (const [b, m] of [['lipL', 1], ['lipR', -1]] as const) { bones[b].position.copy(at[b]).sub(at.head).add(v.set(m * 0.004 * snarl, 0.0135 * snarl + 0.0015 * snarl * Math.sin(t * 47 + m), -0.007 * snarl)); bones[b].rotation.set(-0.3 * snarl, 0, m * 0.22 * snarl); }
    for (const [b, m] of [['earL', 1], ['earR', -1]] as const) bones[b].rotation.set(-0.75 * snarl, -m * 0.55 * snarl, -m * 0.45 * snarl);
  }

  tip(share: number): void { const { root } = this.it; root.rotation.z += share * this.side * 1.5; root.position.y += share * this.spec.lies * root.scale.x; }

  fall(age: number, ground: number): void {
    const { it: { bones, root }, side, spec, kind } = this, k = root.scale.x, lies = spec.lies * k; if (age > 4) { root.position.y = ground + lies; return; }
    // Heavy ones stand swaying for a moment, then the ground shakes.
    const waits = kind === 'rhino' ? 0.35 : 0, down = clamp((age - waits) / spec.topples, 0, 1), hit = down * down, slack = 1 - Math.exp(-Math.max(0, age - waits * 0.5) * (kind === 'rhino' ? 3.4 : 6)), after = Math.max(0, age - waits - spec.topples);
    this.high = Math.max(0, this.high - 9 * age * 0.016);
    root.rotation.z = waits && age < waits ? Math.sin(age * 9) * 0.05 * side : side * (Math.PI / 2 + 0.05) * hit - (after > 0 && after < 0.3 ? Math.sin((after / 0.3) * Math.PI) * 0.1 * side : 0); root.rotation.x *= 1 - slack * 0.1;
    root.position.y = ground + this.high + lerp(0, lies, hit) + Math.sin(down * Math.PI) * (kind === 'rhino' ? 0 : 0.12);
    const kick = Math.sin(age * (kind === 'rhino' ? 13 : 30)) * Math.exp(-age * (kind === 'rhino' ? 1.4 : 2.5)) * 0.3, set = (b: string, x: number, y = 0, z = 0) => { if (!bones[b]) return; const r = bones[b].rotation; r.x += (x - r.x) * slack * 0.2; r.y += (y - r.y) * slack * 0.2; r.z += (z - r.z) * slack * 0.2; };
    set('hips', 0.05); set('spine', 0.1, side * 0.07); set('chest', -0.06, side * 0.1); set('neck', kind === 'rhino' ? 0.05 : -0.2, side * 0.12); set('head', 0.1, side * 0.2, side * -0.12); set('jaw', 0.45); this.tail.forEach((b, i) => set(b, i ? 0.05 : 0.3, 0.2 + i * 0.05));
    for (const S of ['L', 'R'] as const) {
      const top = (S === 'L') === side < 0, spread = (S === 'L' ? -1 : 1) * (top ? 0.2 : 0.03), odd = top ? 1 : 0.5, limp_ = kind === 'chimp' ? 1.7 : 1;
      set(`scap${S}`, 0.1); set(`arm${S}`, (-0.35 * odd + kick) * limp_, 0, spread); set(`fore${S}`, 0.25 + kick); set(`wrist${S}`, 0.5); set(`fingers${S}`, 0.3); set(`thigh${S}`, 0.3 * odd - kick, 0, spread); set(`shin${S}`, 0.15 - kick); set(`hock${S}`, 0.2); set(`toes${S}`, 0.3);
    }
    if (kind === 'lion') this.face(Math.max(0, 0.6 - age), age);
  }

  pierce(heading: number, rng: () => number): void {
    const from = heading - this.it.root.rotation.y, x = -Math.sin(from), z = -Math.cos(from), ahead = Math.abs(z) > 0.72, [wide, low, high, back, front, size] = HIDES[this.kind];
    if (ahead) this.it.wound((rng() - 0.5) * wide, lerp(low, high, 0.3 + rng() * 0.7), z > 0 ? front : back, size); else this.it.wound(Math.sign(x) * wide, lerp(low, high, rng()), lerp(back, front, 0.12 + rng() * 0.76), size);
  }
}
/** Half as wide, how low and high, how far back and forward each can be hit, and how large the hole is. Metres of the living animal. */
const HIDES: Record<keyof typeof SPECS, [number, number, number, number, number, number]> = { lion: [0.2, 0.85, 1.15, -0.95, 0.6, 0.055], hyena: [0.155, 0.62, 0.86, -0.52, 0.45, 0.045], chimp: [0.2, 0.6, 0.98, -0.25, 0.42, 0.038], rhino: [0.49, 0.85, 1.4, -1.15, 1.05, 0.075] };
const v = new THREE.Vector3(), w = new THREE.Vector3(), basis = new THREE.Matrix4();

// ------------------------------------------------------------------ the python
/** Who it winds round. `shaken` runs from 0 to 1 as they break loose. */
export interface Prey { x: number; z: number; heading: number; shaken: number }
const SEGMENTS = 27, STEP = 0.2, LONG = SEGMENTS * STEP + 0.45;
interface Mark { x: number; z: number; s: number }

/** Its body follows the very way its head went, a wave to the left and right. It rears up to strike, and winds round whoever it catches. */
class PythonBody implements BeastBody {
  readonly tall = 1.5;
  /** Where its head went, the newest first, and how many metres that is into its way. */
  private track: Mark[] = [];
  private way = 0;
  private rear = 0;
  private lunge = 0;
  private wound = 0;
  private jaws = 0;
  private jolt = 0;
  private pace = 0;
  private roll = 0;
  private readonly grip = new Grip();
  private readonly spots: THREE.Vector3[] = Array.from({ length: SEGMENTS + 2 }, () => new THREE.Vector3());
  private readonly tops: THREE.Vector3[] = Array.from({ length: SEGMENTS + 2 }, () => new THREE.Vector3(0, 1, 0));
  private readonly last: THREE.Vector3[] = Array.from({ length: SEGMENTS + 2 }, () => new THREE.Vector3());

  constructor(private readonly it: ZooBeast, private readonly id: number, private readonly floor: (x: number, z: number) => number, private readonly prey: (id: number) => Prey | null) { it.root.scale.setScalar(ZOO_SIZE.python); it.root.rotation.order = 'YXZ'; }

  get carried(): number { return 0; }
  get chains(): THREE.Object3D[][] { const { bones: b } = this.it, s = (i: number) => b[`s${String(i).padStart(2, '0')}`]; return [[b.head, s(1), s(4), s(7), s(10)], [s(6), s(9), s(12), s(15), s(18)], [s(14), s(17), s(20), s(23), s(26)]]; }
  struck(_: number, force: number): void { this.jolt = Math.min(1.2, this.jolt + force * 0.8); }

  /** Curled up, when it is first seen. */
  private curl(z: Zombie): void {
    const n = 90, turn = this.id % 2 ? 1 : -1, cx = z.x - Math.cos(z.heading) * 0.86 * turn, cz = z.z + Math.sin(z.heading) * 0.86 * turn; let far = 0, px = z.x, pz = z.z;
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * (LONG + 0.4), r = Math.max(0.17, 0.86 - 0.118 * s), a = z.heading + turn * (Math.PI / 2 + s / Math.max(0.3, r)), x = cx + Math.sin(a) * r, y = cz + Math.cos(a) * r;
      far += Math.hypot(x - px, y - pz); px = x; pz = y; this.track.push({ x, z: y, s: -far });
    }
  }

  /** Where it lay, `s` metres behind its head. */
  private along(s: number, out: THREE.Vector3): void {
    const { track } = this, want = this.way - s; let a = track[0], b = track[1];
    for (let i = 1; i < track.length; i++) { a = track[i - 1]; b = track[i]; if (b.s <= want) break; }
    const k = clamp((a.s - want) / Math.max(1e-4, a.s - b.s), 0, want < b.s ? 40 : 1); out.set(lerp(a.x, b.x, k), 0, lerp(a.z, b.z, k));
  }

  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const state = z.state as string, ax = Math.sin(z.heading), az = Math.cos(z.heading), prey = state === 'hold' ? this.prey(z.id) : null, seized = this.grip.update(dt, !!z.ailing.active.electric), to = (n: number, want: number, rate: number) => n + (want - n) * (1 - Math.exp(-rate * dt));
    if (!this.track.length) this.curl(z);
    this.pace = to(this.pace, dt > 0 ? moved / dt : 0, 8); this.way += moved;
    // The wave is laid down where its head passes, so the rest of it runs through the same bends.
    const sway = Math.sin(this.way * 4.6 + this.id) * 0.15 * smoothstep(0, 0.8, this.pace), head = { x: z.x + az * sway, z: z.z - ax * sway, s: this.way };
    if (this.way - (this.track[1]?.s ?? -9) > 0.07) this.track.unshift(head); else this.track[0] = head;
    while (this.track.length > 4 && this.track[this.track.length - 2].s < this.way - LONG - 0.6) this.track.pop();

    this.rear = to(this.rear, state === 'windup' ? 1 : state === 'strike' ? 0.75 : state === 'chase' ? 0.22 : state === 'recover' ? 0 : 0.1, state === 'windup' ? 9 : 12); this.lunge = to(this.lunge, state === 'windup' ? -0.55 : state === 'strike' ? 1 : 0, state === 'strike' ? 28 : 9);
    this.wound = to(this.wound, prey ? 1 : 0, prey ? 11 : 8); this.jaws = to(this.jaws, state === 'windup' ? 0.75 : state === 'strike' ? 1.2 : prey ? 0.9 : state === 'recover' ? 0.35 : 0.05, 16); this.jolt *= Math.exp(-6 * dt);
    const { spots, tops, last } = this, dazed = state === 'recover' ? smoothstep(0, 0.5, z.timer / def.recover) : 0, rise = this.rear, y0 = this.floor(z.x, z.z);
    for (let i = 0; i < spots.length; i++) {
      // The first is its nose, the second the root of its skull, then one for every piece of its body.
      const s = i === 0 ? -0.4 : (i - 1) * STEP, p = spots[i], fit = seized * 0.09, near = smoothstep(1.5, 0, s), up = smoothstep(1.35, 0.1, s) * rise;
      this.along(Math.max(0, s), p); if (s < 0) { p.x += ax * 0.4; p.z += az * 0.4; }
      p.y = this.floor(p.x, p.z);
      // Rearing up, its neck stands in an S and its head looks down at you.
      const bow = Math.sin(clamp(s / 1.35, 0, 1) * TAU) * rise * 0.24, ahead = near * this.lunge * (0.95 + 0.3 * rise) + bow * smoothstep(1.5, 1.2, s); p.x += ax * ahead; p.z += az * ahead; p.y += up * (0.95 - Math.max(0, this.lunge) * 0.25) - (s < 0 ? up * 0.10 : 0) + near * 0.03 * Math.sin(time * 1.6 + this.id);
      const side = (Math.sin(time * 2.2 - s * 3 + this.id) * 0.02 + dazed * Math.sin(time * 9 - s * 4) * 0.10 + shake(time * 22, this.id + i) * fit + this.jolt * 0.10 * Math.sin(s * 5 + time * 26)) * smoothstep(-0.6, 0.2, s); p.x += az * side; p.z -= ax * side; p.y += Math.max(0, shake(time * 22, this.id + i + 40)) * fit;
      tops[i].copy(UP);
    }
    if (this.wound > 0.01 && (prey || this.old)) {
      const o = (this.old = prey ? { ...prey } : this.old!), loose = o.shaken, hy = this.floor(o.x, o.z), squeeze = Math.sin(time * 5) * 0.02, r = 0.36 + squeeze + loose * 0.16 + (1 - this.wound) * 0.5, facing = Math.atan2(z.x - o.x, z.z - o.z), jerk = Math.sin(time * 31) * 0.05 * smoothstep(0.02, 0.4, loose);
      for (let i = 0; i < spots.length; i++) {
        const s = i === 0 ? -0.4 : (i - 1) * STEP, turns = clamp((3.9 - s) / 3.9, 0, 1), a = facing + (3.9 - s) / 0.40, high = 0.14 + 1.28 * turns ** 1.15 - loose * 0.25 * turns, wrapped = this.wound * smoothstep(5, 3.7, s), out = lerp(r, 0.95 + s * 0.05, smoothstep(3.6, 4.6, s)) * (s < 0 ? 0.8 : 1);
        v.set(o.x + Math.sin(a) * out + jerk, hy + high + (s <= 0 ? 0.22 : 0), o.z + Math.cos(a) * out); spots[i].lerp(v, wrapped); tops[i].lerp(w.set(Math.sin(a), 0.35, Math.cos(a)).normalize(), wrapped).normalize();
      }
    } else this.old = null;
    for (let i = 0; i < spots.length; i++) last[i].copy(spots[i]);
    this.lay(y0); this.it.bones.jaw.rotation.x = Math.max(0, this.jaws + Math.sin(time * 7) * 0.03 + seized * 0.3);
  }
  private old: Prey | null = null;

  /** Puts its bones where `spots` says. */
  private lay(ground: number): void {
    const { it: { root, bones, at }, spots, tops } = this, k = root.scale.x, turn = root.rotation.y; root.rotation.set(0, turn, 0); root.position.y = ground;
    const c = Math.cos(-turn), s = Math.sin(-turn), into = (p: THREE.Vector3, out: THREE.Vector3) => { const x = p.x - root.position.x, z = p.z - root.position.z; return out.set((x * c + z * s) / k, (p.y - ground) / k, (z * c - x * s) / k); };
    const put = (bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3, top: THREE.Vector3, lift: number) => {
      into(from, a1); into(to, a2); const f = a2.sub(a1).normalize(), u = a3.set(top.x * c + top.z * s, top.y, top.z * c - top.x * s), r = a4.crossVectors(u, f); if (r.lengthSq() < 1e-6) r.set(1, 0, 0); r.normalize(); u.crossVectors(f, r);
      if (this.roll) { r.applyAxisAngle(f, this.roll); u.applyAxisAngle(f, this.roll); }
      bone.quaternion.setFromRotationMatrix(basis.makeBasis(r, u, f)); bone.position.copy(a1).addScaledVector(u, lift * Math.max(0.35, Math.abs(Math.cos(this.roll)))); if (this.roll) bone.position.y += (lift * (1 - Math.cos(this.roll))) * 0.5 * 1.0;
    };
    put(bones.head, spots[1], spots[0], tops[0], at.head.y);
    // A piece turns about its front end, which is the back end of the one before.
    for (let i = 0; i < SEGMENTS; i++) { const b = `s${String(i).padStart(2, '0')}`, next = spots[Math.min(spots.length - 1, i + 2)]; if (i === SEGMENTS - 1) { a5.copy(spots[i + 1]).multiplyScalar(2).sub(spots[i]); put(bones[b], spots[i + 1], a6.copy(spots[i + 1]).add(spots[i]).sub(a5).add(spots[i + 1]), tops[i + 1], at[b].y); } else put(bones[b], spots[i + 1], a6.copy(spots[i + 1]).multiplyScalar(2).sub(next), tops[i + 1], at[b].y); }
  }

  tip(share: number): void { this.it.root.position.y += share * 0.02; }

  /** It lashes about, turns up its belly, and the arm that sticks out of it waves for the last time. */
  fall(age: number, ground: number): void {
    const { spots, last, tops, it: { bones } } = this; if (age > 4) { return; }
    const wild = Math.exp(-age * 1.5) * smoothstep(0, 0.1, age), drop = clamp(age * 2.4, 0, 1) ** 2; this.roll = smoothstep(0.35, 1.5, age) * 2.55 * (this.id % 2 ? 1 : -1);
    for (let i = 0; i < spots.length; i++) {
      const s = i * STEP, a = last[Math.max(0, i - 1)], b = last[Math.min(last.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1, lash = Math.sin(age * 15 - s * 3.4) * 0.30 * wild * smoothstep(0, 0.8, s + 0.2); spots[i].set(last[i].x + (dz / d) * lash, 0, last[i].z - (dx / d) * lash);
      const low = this.floor(spots[i].x, spots[i].z); spots[i].y = lerp(Math.max(low, last[i].y), low, drop) + Math.max(0, Math.sin(age * 17 - s * 5)) * 0.22 * wild; tops[i].lerp(UP, drop * 0.3).normalize();
    }
    this.lay(ground); bones.jaw.rotation.x = 0.3 + 0.5 * wild + 0.1 * Math.sin(age * 20) * wild;
  }

  pierce(_: number, rng: () => number): void { this.it.wound((rng() < 0.5 ? -1 : 1) * 0.09, 0.18 + rng() * 0.05, 0.35 - rng() * 1.1, 0.03); }
}
const a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), a3 = new THREE.Vector3(), a4 = new THREE.Vector3(), a5 = new THREE.Vector3(), a6 = new THREE.Vector3();

// ------------------------------------------------------------------ the vulture
const FLY = { pitch: 0, spread: 1, sweep: 0, beat: 0.25, dihedral: 0.16, legs: 1, neck: 0, head: 0, jaw: 0 };
type Flight = typeof FLY;
const flight = (s: Partial<Flight>): Flight => ({ ...FLY, ...s });
const FLIGHTS = {
  circle: flight({ neck: 0.5, head: 0.4 }), windup: flight({ pitch: 0.35, spread: 0.75, sweep: 0.3, dihedral: 0.7, beat: 0, neck: 0.5, head: 0.2, jaw: 0.4 }), dive: flight({ pitch: 0.45, spread: 0.62, sweep: 0.6, dihedral: 0.5, beat: 0, legs: -0.9, neck: 0.1, head: -0.2, jaw: 0.6 }),
  recover: flight({ pitch: -0.55, spread: 0.55, sweep: 0.1, dihedral: 0.5, beat: 0.35, legs: 0, neck: 0.9, head: 0.2, jaw: 0.35 }), climb: flight({ pitch: -0.35, beat: 1, legs: 0.6, neck: 0.4, head: 0.3 }), ground: flight({ pitch: -0.6, spread: 0, dihedral: 0, beat: 0, legs: 0, neck: 0.85, head: 0.25 }),
};

/** Circles on ragged wings, folds them to dive, and hops about on the ground until it can get up again. */
class VultureBody implements BeastBody {
  readonly tall = 1.3;
  private readonly now: Flight = { ...FLY };
  private beat: number;
  private bank = 0;
  private facing: number | null = null;
  private jolt = 0;
  private high = 0;
  private hop = 0;
  private falls = 0;
  private readonly grip = new Grip();
  constructor(private readonly it: ZooBeast, private readonly id: number) { it.root.scale.setScalar(1.25 + ((id * 0.37) % 1) * 0.15); it.root.rotation.order = 'YXZ'; this.beat = id; }
  get carried(): number { return this.high > 1 ? 2.5 : 0.5; }
  get chains(): THREE.Object3D[][] { const { bones: b } = this.it, wing = (S: Side) => [b[`hand${S}`], b[`fore${S}`], b[`arm${S}`], b.chest]; return [[...wing('L'), ...wing('R').reverse()], [b.head, b.neck2, b.chest, b.hips, b.shinL], [...wing('R'), b.hips, b.footR]]; }
  struck(_: number, force: number): void { this.jolt = Math.min(1.2, this.jolt + force); }

  pose(dt: number, z: Zombie, _def: ZombieDef, moved: number, time: number): void {
    const { it: { root }, now } = this, state = z.state as string, t = time + this.id * 1.3; this.high = (z as { height?: number }).height ?? 0;
    const want = this.high < 0.3 && (state === 'idle' || state === 'chase' || state === 'recover') ? (state === 'recover' ? FLIGHTS.recover : FLIGHTS.ground) : state in FLIGHTS ? FLIGHTS[state as keyof typeof FLIGHTS] : FLIGHTS.circle, ease = 1 - Math.exp(-(state === 'dive' ? 14 : 7) * dt);
    for (const key of Object.keys(now) as (keyof Flight)[]) now[key] += (want[key] - now[key]) * ease;
    const spin = this.facing === null || dt <= 0 ? 0 : wrap(root.rotation.y - this.facing) / dt; this.facing = root.rotation.y; this.bank += (clamp(-spin * 0.55, -0.6, 0.6) * smoothstep(0.3, 1.5, this.high) - this.bank) * (1 - Math.exp(-4 * dt)); this.jolt *= Math.exp(-6 * dt);
    this.hop = (this.hop + moved / 0.45) % 1; this.beat += dt * lerp(5, 13, now.beat);
    // It glides most of the time, with a few strokes now and then.
    const strokes = state === 'circle' ? smoothstep(0.2, 0.6, Math.sin(t * 0.9)) : 1, seized = this.grip.update(dt, !!z.ailing.active.electric), flap = Math.sin(this.beat) * now.beat * (state === 'circle' ? 1.8 : 0.75) * strokes + shake(time * 24, this.id) * seized;
    root.position.y += this.high + (now.legs < 0.3 ? Math.abs(Math.sin(this.hop * Math.PI)) * 0.14 * smoothstep(0, 0.5, moved / Math.max(dt, 1e-3)) : -flap * 0.10); root.rotation.z = this.bank + shake(t * 2, 3) * 0.04;
    this.apply(flap, t, seized); }

  private apply(flap: number, t: number, seized: number): void {
    const { it: { bones: b, at }, now } = this, turn = now.pitch, shut = 1 - now.spread, [drop, ...fold] = this.it.painted ? [1.25, 0.1, -0.45, 0.8] : [0.75, 1.05, 2.25, 2.35]; b.hips.rotation.x = turn; b.hips.position.copy(at.hips); if (now.legs < 0.5) b.hips.position.y += 0.02 * (1 - now.legs);
    for (const [S, m] of [['L', 1], ['R', -1]] as const) {
      // Wings fold like a Z: back at the shoulder, forward at the elbow, back at the wrist.
      const up = now.dihedral + flap, lag = Math.sin(this.beat - 0.9) * now.beat * 0.6;
      b[`arm${S}`].rotation.set(shut * 0.25, m * (now.sweep * 0.5 + shut * fold[0]), m * (up - shut * drop)); b[`fore${S}`].rotation.set(0, -m * (now.sweep * 0.6 + shut * fold[1]), m * (lag * 0.35 + up * 0.15) * (1 - shut)); b[`hand${S}`].rotation.set(0, m * (now.sweep * 1.0 + shut * fold[2]), m * (lag * 0.6 + 0.12) * (1 - shut));
      // Legs trail behind it in the air and stand upright on the ground.
      const step = Math.sin(this.hop * TAU + (m > 0 ? 0 : 2.6)) * 0.35 * (1 - now.legs); b[`thigh${S}`].rotation.x = -turn * (1 - now.legs) + now.legs * 0.9 + step; b[`shin${S}`].rotation.x = now.legs * 0.7 - step * 0.3; b[`foot${S}`].rotation.x = now.legs * 0.4 - step * 0.7; b[`toes${S}`].rotation.x = now.legs * 0.6;
    }
    const peck = now.legs < 0.3 ? Math.max(0, Math.sin(t * 3.1)) ** 6 * 0.5 : 0, jab = shake(t * 3, 9) * 0.10 + seized * shake(t * 24, 5) * 0.4;
    b.chest.rotation.x = 0; b.neck1.rotation.x = -turn * 0.25 + now.neck * 0.55 - peck * 0.4 + jab; b.neck2.rotation.x = -now.neck * 0.35 + peck * 0.6; b.head.rotation.x = -turn * 0.75 + now.head * 0.5 + now.neck * -0.2 + peck * 0.5 + this.jolt * 0.4; b.head.rotation.y = shake(t * 1.7, 4) * 0.5; b.jaw.rotation.x = Math.max(0, now.jaw + Math.sin(t * 9) * 0.05); b.tail.rotation.x = -turn * 0.3 + flap * 0.12;
  }

  tip(share: number): void { this.it.root.rotation.z += share * 1.3; }
  /** Drops out of the sky with its wings trailing over it. */
  fall(age: number, ground: number): void {
    const { it: { root, bones: b }, now } = this, before = Math.max(0, this.high - 4.9 * age * age), landed = before <= 0; if (landed && !this.falls) this.falls = age + 0.001;
    const lie = landed ? smoothstep(0, 0.3, age - this.falls) : 0, up = landed ? Math.sin(clamp((age - this.falls) / 0.25, 0, 1) * Math.PI) * 0.12 : 0; if (age > this.falls + 3 && landed) { root.position.y = ground + 0.02; return; }
    root.position.y = ground + before + up - 0.30 * lie * root.scale.y + 0.02; root.rotation.x += ((landed ? 0.1 : 0.9) - root.rotation.x) * 0.15; if (!landed) { root.rotation.z += 0.09 * (this.id % 2 ? 1 : -1); root.rotation.y += 0.12; } else root.rotation.z += (0.25 * (this.id % 2 ? 1 : -1) - wrap(root.rotation.z)) * 0.3 * lie + 0;
    now.spread += ((landed ? 0.85 : 0.6) - now.spread) * 0.12; now.dihedral += ((landed ? -0.12 : 1.05) - now.dihedral) * 0.15; now.sweep *= 0.95; now.pitch *= 0.9; now.beat = landed ? 0 : 0.4; now.legs += (1 - now.legs) * 0.1; now.jaw = 0.5; this.beat += 0.4;
    this.apply(Math.sin(age * 30) * 0.12 * Math.exp(-age * 2), 0, 0); b.neck1.rotation.x = 0.5 * lie; b.head.rotation.y = 0.8 * lie; b.neck1.rotation.y = 0.5 * lie;
  }
  pierce(_: number, rng: () => number): void { this.it.wound((rng() - 0.5) * 0.18, 0.42 + rng() * 0.12, -0.15 + rng() * 0.35, 0.026); }
}

// ------------------------------------------------------------------ the penguin
/** Waddles, flops onto its belly and slides at you with its beak open. */
class PenguinBody implements BeastBody {
  readonly tall = 1.25;
  private step: number;
  private pace = 0;
  private flop = 0;
  private flap = 0;
  private jaw = 0;
  private jolt = 0;
  private joltSide = 0;
  private readonly side: number;
  private readonly grip = new Grip();
  constructor(private readonly it: ZooBeast, private readonly id: number) { it.root.scale.setScalar(0.9 + ((id * 0.37) % 1) * 0.16); it.root.rotation.order = 'YXZ'; this.step = id * 0.61; this.side = id % 2 ? 1 : -1; }
  get carried(): number { return this.pace * 0.7; }
  get chains(): THREE.Object3D[][] { const { bones: b } = this.it; return [[b.head, b.neck, b.chest, b.hips, b.footL], [b.foreL, b.armL, b.chest, b.armR, b.foreR], [b.jaw, b.neck, b.hips, b.footR]]; }
  struck(heading: number, force: number): void { this.jolt = Math.min(1.2, this.jolt + force); this.joltSide = Math.sin(heading - this.it.root.rotation.y); }

  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { it: { root, bones: b, at } } = this, state = z.state as string, t = time + this.id * 1.3, to = (n: number, want: number, rate: number) => n + (want - n) * (1 - Math.exp(-rate * dt)), done = (total: number) => 1 - clamp(z.timer / total, 0, 1);
    this.pace = to(this.pace, dt > 0 ? moved / dt : 0, 10); const slides = state === 'charge', winds = state === 'windup', k = root.scale.x, seized = this.grip.update(dt, !!z.ailing.active.electric);
    this.flop = to(this.flop, slides ? 1 : winds ? -0.14 + 0.25 * smoothstep(0.6, 1, done(def.windup)) : state === 'recover' ? smoothstep(0.9, 0.35, done(def.recover)) * 0.9 : 0, slides ? 13 : 14); this.jaw = to(this.jaw, slides ? 0.75 : winds ? 0.6 : state === 'idle' ? 0 : 0.18 + 0.2 * Math.max(0, Math.sin(t * 5)), 14); this.jolt *= Math.exp(-7 * dt);
    if (!slides) this.step += moved / (0.36 * k); const beat = this.step * Math.PI, going = smoothstep(0.1, 0.8, this.pace) * (1 - clamp(this.flop, 0, 1)), sway = Math.sin(beat), lie = clamp(this.flop, 0, 1);
    this.flap += dt * (slides ? 26 : winds ? 34 : state === 'recover' ? 30 : 9);
    // It turns about its feet as it falls forward, and rides on its belly.
    root.rotation.x = this.flop * (Math.PI / 2 - 0.06) + lie * Math.sin(time * 23 + this.id) * 0.03; root.rotation.z = sway * 0.20 * going + lie * Math.sin(time * 7 + this.id) * 0.10 - this.jolt * this.joltSide * 0.3 + shake(time * 24, this.id) * seized * 0.25; root.position.y += lie * 0.155 * k + Math.abs(sway) * 0.02 * going; const slip = -0.45 * lie * k; root.position.x += Math.sin(z.heading) * slip; root.position.z += Math.cos(z.heading) * slip;
    b.hips.position.copy(at.hips); b.hips.rotation.set(0, sway * 0.12 * going, 0); b.chest.rotation.set(0.06 * going, -sway * 0.16 * going, -sway * 0.06 * going); b.neck.rotation.set(-lie * 0.75 + 0.05 * going, 0, -sway * 0.10 * going);
    b.head.rotation.set(-lie * 0.70 + this.jolt * 0.4 + shake(t * 24, 3) * seized * 0.4, shake(t * 1.6, this.id) * (state === 'idle' ? 0.8 : 0.15), this.side * 0.12 + shake(t * 2.2, this.id + 5) * 0.2); b.jaw.rotation.x = Math.max(0, this.jaw + Math.sin(t * 17) * 0.06);
    for (const [S, m] of [['L', 1], ['R', -1]] as const) {
      const swing = Math.max(0, m * sway) * going, wave = Math.sin(this.flap + (m > 0 ? 0 : 0.8)); b[`foot${S}`].rotation.set(-swing * 0.5 + lie * 1.35, m * 0.15, 0); b[`foot${S}`].position.copy(at[`foot${S}`]).sub(at.hips); b[`foot${S}`].position.y += swing * 0.05; b[`foot${S}`].position.z += Math.cos(beat) * m * -0.05 * going;
      const out = lie * (0.55 + wave * 0.35) + (winds ? 1.1 + wave * 0.35 : 0.28 * going + 0.08 + wave * 0.06) + seized * 0.8; b[`arm${S}`].rotation.set(lie * 0.9 + 0.25 * going, 0, m * out); b[`fore${S}`].rotation.set(0, 0, m * out * 0.25);
    }
    b.tail.rotation.set(0, Math.sin(t * 9) * 0.25, 0);
  }

  tip(share: number): void { this.it.root.rotation.z += share * this.side * 1.4; this.it.root.position.y += share * 0.13; }
  /** Keels over stiff as a skittle, bounces, and its feet paddle on. */
  fall(age: number, ground: number): void {
    const { it: { root, bones: b }, side } = this, k = root.scale.x; if (age > 3) { root.position.y = ground + 0.135 * k; return; }
    const down = clamp(age / 0.34, 0, 1) ** 2, hop = age > 0.34 ? Math.abs(Math.sin((age - 0.34) * 9)) * Math.exp(-(age - 0.34) * 5) : 0; root.rotation.x *= 0.88; root.rotation.z += (side * (Math.PI / 2 + hop * 0.12) - root.rotation.z) * (0.12 + down * 0.5); root.position.y = ground + lerp(0, 0.135, down) * k + hop * 0.10;
    const paddle = Math.sin(age * 24) * Math.exp(-age * 1.6); b.footL.rotation.x = 0.5 + paddle * 0.6; b.footR.rotation.x = 0.5 - paddle * 0.6; b.jaw.rotation.x = 0.5; b.head.rotation.x += (0.35 - b.head.rotation.x) * 0.1; b.armL.rotation.z = 0.5 + paddle * 0.4; b.armR.rotation.z = -0.5 + paddle * 0.4;
  }
  pierce(heading: number, rng: () => number): void { const from = heading - this.it.root.rotation.y, a = Math.atan2(-Math.sin(from), -Math.cos(from)) + (rng() - 0.5); this.it.wound(Math.sin(a) * 0.15, 0.3 + rng() * 0.35, Math.cos(a) * 0.135, 0.026); }
}

/** The body of any animal of the zoo. `prey` tells whom a python holds right now. */
export function zooBody(it: ZooBeast, id: number, floor: (x: number, z: number) => number, prey: (id: number) => Prey | null): BeastBody {
  const { kind } = it;
  return kind === 'python' ? new PythonBody(it, id, floor, prey) : kind === 'vulture' ? new VultureBody(it, id) : kind === 'penguin' ? new PenguinBody(it, id) : new Prowler(it, kind, id);
}

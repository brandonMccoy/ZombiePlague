import * as THREE from 'three';
import { HOLE, LINKS, TENTACLE, TENTACLES, type Glutton, type GluttonBone } from '../assets/glutton';
import type { ZombieDef } from '../data/zombies';
import { clamp, lerp } from '../sim/math';
import type { Zombie } from '../sim/world';
import type { BeastBody } from './hound';
import { smooth } from './limb';
import { Grip, shake, surge } from './seizure';

/** Height of his middle, where bullets meet him. */
export const GLUTTON_HEIGHT = 0.95;

const V = () => new THREE.Vector3(), a = V(), b = V(), side = V(), up = V(), ahead = V(), spot = V(), basis = new THREE.Matrix4();
const points = Array.from({ length: LINKS + 1 }, V);
/** What the scene draws as his belly opens: skin tearing, the burst itself, slime dripping. */
export type Gore = (what: 'seep' | 'burst' | 'drip', x: number, y: number, z: number, heading: number) => void;

interface Arm {
  /** Where it comes out of the cave, how far to the side it leans, and what sets it apart from the others. */
  from: THREE.Vector3; lean: number; seed: number;
  /** The bend and the tip as they are now, and how fast they move. */
  bend: THREE.Vector3; tip: THREE.Vector3; bendV: THREE.Vector3; tipV: THREE.Vector3;
}

/**
 * Sits there like the dead man he is until someone comes close. Then his belly swells, bursts, and what lived in it reaches out: it sways, rears
 * up over his head to strike, and lashes at a spot on the floor.
 */
export class GluttonBody implements BeastBody {
  readonly tall = 2.4;
  /** His body never goes away. */
  readonly stays = true;
  readonly carried = 0;
  private readonly arms: Arm[];
  private readonly grip = new Grip();
  private readonly at: Record<'chest' | 'neck' | 'head' | 'jaw' | 'arms' | 'roll', number> = { chest: 0, neck: 0.25, head: 0.2, jaw: 0, arms: 0, roll: 0 };
  /** Seconds since he burst, or below zero. */
  private since = -1;
  private jolt = 0;
  private joltSide = 0;
  private seen = 0;
  private drips = 0;
  private readonly tilt: number;

  constructor(readonly glutton: Glutton, id: number, private readonly gore: Gore) {
    this.tilt = ((id * 0.618034) % 1) - 0.5;
    glutton.root.rotation.order = 'YXZ';
    this.arms = Array.from({ length: TENTACLES }, (_, i) => {
      const lean = (i / (TENTACLES - 1)) * 2 - 1, from = new THREE.Vector3(lean * 0.2, 0.74 + (i % 2 ? 0.1 : -0.04), 0.34);
      return { from, lean, seed: i * 1.7 + id * 0.9, bend: from.clone(), tip: from.clone().setZ(0.5), bendV: V(), tipV: V() };
    });
  }

  get chains(): THREE.Object3D[][] {
    const { bones: o, tentacles } = this.glutton, trunk = [o.head, o.neck, o.chest, o.hips], inner = (i: number) => tentacles[i].bones.filter((_, k) => k % 3 === 0);
    return this.since < 0 ? [[...trunk, o.legL, o.footL], [o.handL, o.foreL, o.armL, o.chest, o.armR, o.foreR, o.handR], [...trunk, o.legR, o.footR]]
      : [[...trunk, ...inner(1)], [o.handL, o.foreL, o.armL, o.chest, o.hips, ...inner(4)], [...trunk, ...inner(2)], [o.handR, o.foreR, o.armR, o.hips, ...inner(5)]];
  }

  struck(heading: number, force: number): void {
    this.jolt = Math.min(1.2, this.jolt + force * 0.7); this.joltSide = Math.sin(heading - this.glutton.root.rotation.y);
  }

  pose(dt: number, z: Zombie, def: ZombieDef, _moved: number, time: number): void {
    const { glutton, at } = this, open = !!z.gut?.open, t = time + z.id * 1.7, splitting = z.state === 'windup' && !open ? 1 - clamp(z.timer / def.gut!.splitting, 0, 1) : 0;
    glutton.clock.value = time + z.id * 3;
    if (open && this.since < 0) { this.since = 0; glutton.open(true); this.place('burst', HOLE.x, HOLE.y, HOLE.z + 0.1); this.jolt = 1.2; }
    else if (open) this.since += dt;
    if (splitting > 0.35 && Math.random() < dt * 30 * splitting) this.place('seep', (Math.random() - 0.5) * 0.5, HOLE.y + (Math.random() - 0.5) * 0.4, HOLE.z + 0.12);
    glutton.stirs.value += ((splitting ? 0.25 + 0.75 * splitting ** 1.5 : 0) - glutton.stirs.value) * (1 - Math.exp(-12 * dt));

    const seized = this.grip.update(dt, !!z.ailing.active.electric), fit = seized * (0.4 + 0.6 * surge(time, z.id)), j = (n: number) => shake(time * 24, z.id + n) * fit;
    this.jolt *= Math.exp(-5 * dt);
    const fresh = this.since >= 0 ? Math.exp(-this.since * 1.4) : 0, throes = Math.max(splitting, fresh);
    // Awake for the first time in weeks, screaming. Afterwards he hangs over what comes out of him, and only it is still alive.
    const heave = z.state === 'windup' && open ? 1 - clamp(z.timer / def.windup, 0, 1) : 0, lash = z.state === 'recover' ? clamp(z.timer / def.recover, 0, 1) : 0;
    const want = { chest: -0.16 * throes - 0.06 * heave + 0.07 * lash, neck: lerp(0.24, -0.35, throes) + 0.1 * lash, head: lerp(0.26, -0.5, throes), jaw: 0.42 * smooth(0.1, 0.6, throes) + (open ? 0.12 : 0), arms: throes, roll: this.tilt * lerp(0.5, 0.15, throes) };
    const ease = 1 - Math.exp(-(throes > 0.05 || heave || lash ? 9 : 2.5) * dt);
    for (const k of Object.keys(at) as (keyof typeof at)[]) at[k] += (want[k] - at[k]) * ease;
    const breath = Math.sin(t * 1.15), trem = Math.sin(time * 41) * throes * 0.05;
    const set = (o: GluttonBone, x: number, y = 0, r = 0) => glutton.bones[o].rotation.set(x, y, r);
    set('hips', 0); glutton.bones.hips.scale.set(1 + breath * 0.004, 1 + breath * 0.006, 1 + breath * 0.008);
    set('chest', at.chest + breath * 0.012 + this.jolt * 0.05 + j(1) * 0.05, this.jolt * this.joltSide * 0.08 + trem * 0.5, j(2) * 0.04);
    set('neck', at.neck - breath * 0.01 + this.jolt * 0.1 + j(3) * 0.15 - fit * 0.3, trem, at.roll * 0.5);
    set('head', at.head + this.jolt * 0.12 + j(4) * 0.25 + trem, Math.sin(t * 0.23) * 0.12 + this.jolt * this.joltSide * 0.2, at.roll + j(5) * 0.2);
    set('jaw', at.jaw + Math.max(0, Math.sin(time * 9)) * 0.06 * throes + fit * 0.2);
    for (const [S, m] of [['L', 1], ['R', -1]] as const) {
      // His hands beat on the floor.
      const beat = Math.max(0, Math.sin(time * 17 + (m > 0 ? 0 : 1.6))) * at.arms;
      set(`arm${S}`, -0.35 * at.arms - beat * 0.35 + j(m + 8) * 0.12, 0, m * (0.16 * at.arms + 0.06 * beat)); set(`fore${S}`, -0.45 * at.arms - beat * 0.25 + j(m + 10) * 0.2, 0, -m * 0.1 * at.arms); set(`hand${S}`, 0.5 * at.arms + 0.3 * beat);
      set(`leg${S}`, -Math.max(0, Math.sin(time * 13 + m * 2)) * 0.05 * throes, 0, 0); set(`foot${S}`, Math.sin(time * 15 + m) * 0.2 * throes);
    }
    if (!open) return;
    if ((this.drips -= dt) < 0) { this.drips = 0.12 + Math.random() * 0.25; const o = this.arms[Math.floor(Math.random() * TENTACLES)].tip; this.place('drip', o.x, o.y, o.z); }

    // The spot it lashes at, as he sees it.
    const { root } = glutton, dx = z.gut!.x - root.position.x, dz = z.gut!.z - root.position.z, s = Math.sin(root.rotation.y), c = Math.cos(root.rotation.y);
    spot.set(dx * c - dz * s, 0.07, dx * s + dz * c);
    const far = Math.hypot(spot.x, spot.z) || 1, wx = spot.x / far, wz = spot.z / far;
    for (const [i, arm] of this.arms.entries()) {
      const { lean, seed } = arm, out = this.since < 0.55 ? smooth(0, 0.16, this.since - i * 0.03) : 1;
      let rate = 46, damp = 9;
      if (this.since < 0.6) {
        // Out they come, all at once and in every direction.
        const w = lean * 1.35;
        a.set(Math.sin(w) * 1.0, 1.15 + (i % 2) * 0.35, HOLE.z + 0.45 + Math.cos(w) * 0.35); b.set(Math.sin(w) * 2.3, 1.1 + Math.sin(seed * 3) * 0.9, HOLE.z + 0.3 + Math.cos(w) * 1.9);
        rate = 260; damp = 20;
      } else if (z.state === 'windup' && z.timer > 0.13) {
        // Reared up over his head like snakes, every tip turned on its prey.
        a.set(lean * 0.95 - wx * 0.1, 2.15 + (i % 2) * 0.35, HOLE.z + 0.15 - wz * 0.1); b.set(lean * 0.8 + wx * 1.15, 2.55 + (i % 2) * 0.45 + Math.sin(time * 23 + seed) * 0.05, HOLE.z * 0.6 + wz * 1.05);
        rate = 120; damp = 15;
      } else if (z.state === 'windup' || (z.state === 'recover' && lash > 0.42)) {
        // Down on it.
        const w = seed * 2.4, r = i % 3 === 0 ? 0.12 : 0.55;
        a.set(lerp(HOLE.x, spot.x, 0.5) - wz * lean * 0.75, 1.15 + (i % 2) * 0.45 - lash * 0.25, lerp(HOLE.z, spot.z, 0.5) + wx * lean * 0.75); b.set(spot.x + Math.sin(w) * r, 0.08, spot.z + Math.cos(w) * r);
        rate = 1500; damp = 62;
      } else {
        // Feeling about in the air and over the floor.
        const w = lean * 1.25 + Math.sin(t * 0.7 + seed) * 0.35, low = i % 2 === 0, long = 1.7 + Math.sin(t * 0.9 + seed * 2) * 0.45;
        a.set(Math.sin(w) * 0.95, (low ? 0.95 : 1.5) + Math.sin(t * 1.3 + seed) * 0.3, HOLE.z + 0.35 + Math.cos(w) * 0.55);
        b.set(Math.sin(w * 1.15 + Math.sin(t * 1.1 + seed) * 0.4) * long, (low ? 0.28 : 1.45) + Math.sin(t * 1.7 + seed) * (low ? 0.2 : 0.55), HOLE.z + 0.15 + Math.cos(w) * long);
      }
      a.x += j(20 + i) * 0.5; b.y += Math.abs(j(26 + i)) * 0.8; b.x += j(32 + i) * 0.9;
      const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
      for (let k = 0; k < n; k++) {
        arm.bendV.addScaledVector(up.subVectors(a, arm.bend), rate * h).multiplyScalar(Math.exp(-damp * h)); arm.bend.addScaledVector(arm.bendV, h);
        arm.tipV.addScaledVector(up.subVectors(b, arm.tip), rate * h).multiplyScalar(Math.exp(-damp * h)); arm.tip.addScaledVector(arm.tipV, h);
      }
      this.lay(i, arm, t, 0.11 * (rate > 1000 ? 0.35 : 1), out);
    }
  }

  /** Bends one tentacle from its root over `bend` to its tip, and lets waves run along it. */
  private lay(i: number, arm: Arm, t: number, waves: number, out: number): void {
    const { from, bend, tip, seed } = arm, { bones } = this.glutton.tentacles[i];
    for (let k = 0; k <= LINKS; k++) {
      const f = (k / LINKS) * out, u = 1 - f, p = points[k];
      // Out through the hole first, whatever way it goes after that.
      const x1 = lerp(HOLE.x, from.x, 0.9), y1 = HOLE.y + (from.y - HOLE.y) * 0.8, z1 = HOLE.z + 0.28;
      p.set(0, 0, 0).addScaledVector(from, u * u * u).addScaledVector(bend, 3 * u * f * f * 0.82).addScaledVector(tip, f * f * f + 3 * u * f * f * 0.18);
      const w = 3 * u * u * f; p.x += x1 * w; p.y += y1 * w; p.z += z1 * w;
      const amp = waves * Math.sin(Math.min(1, f * 1.3) * Math.PI * 0.62) * (0.4 + f), phase = f * 7.5 - t * 3.1 + seed * 2;
      p.x += Math.sin(phase) * amp; p.y += Math.cos(phase * 1.13 + 1) * amp;
      p.y = Math.max(p.y, 0.035 + 0.075 * u);
    }
    up.set(0, 1, 0);
    for (let k = 0; k < LINKS; k++) {
      const o = bones[k];
      ahead.subVectors(points[k + 1], points[k]);
      const long = ahead.length() || 1e-4;
      ahead.divideScalar(long);
      side.crossVectors(up, ahead);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0); else side.normalize();
      up.crossVectors(ahead, side).normalize();
      o.position.copy(points[k]);
      o.quaternion.setFromRotationMatrix(basis.makeBasis(side, up, ahead));
      // Stretched thin when it reaches far.
      const stretch = long / (TENTACLE / LINKS), thick = clamp(1.12 / Math.sqrt(Math.max(0.3, stretch)), 0.75, 1.25);
      o.scale.set(thick, thick, Math.max(0.05, stretch));
    }
  }

  private place(what: Parameters<Gore>[0], x: number, y: number, z: number): void {
    const { root } = this.glutton, s = Math.sin(root.rotation.y), c = Math.cos(root.rotation.y);
    this.gore(what, root.position.x + x * c + z * s, y, root.position.z - x * s + z * c, root.rotation.y);
  }

  /** Nothing knocks him over. */
  tip(): void { /* He is too heavy. */ }

  /** He slumps where he sits, and what came out of him writhes, sinks and lies still. */
  fall(age: number, ground: number): void {
    const { glutton } = this, { bones: o, root } = glutton, dt = Math.min(0.05, Math.max(0, age - this.seen));
    this.seen = age;
    root.position.y = ground;
    if (age > 5) return;
    const slack = 1 - Math.exp(-3.2 * dt), set = (n: GluttonBone, x: number, y = 0, z = 0) => { const r = o[n].rotation; r.x += (x - r.x) * slack; r.y += (y - r.y) * slack; r.z += (z - r.z) * slack; }, way = this.tilt < 0 ? -1 : 1;
    glutton.stirs.value *= 1 - slack;
    set('chest', 0.12, way * 0.05, way * 0.06); set('neck', 0.36, 0, way * 0.18); set('head', 0.42, way * 0.15, way * 0.3); set('jaw', 0.32);
    for (const S of ['L', 'R'] as const) { set(`arm${S}`, 0.03); set(`fore${S}`, 0); set(`hand${S}`, 0); set(`leg${S}`, 0); set(`foot${S}`, 0, 0, S === 'L' ? -0.25 : 0.25); }
    if (this.since < 0) return;
    const life = Math.exp(-age * 1.5);
    for (const [i, arm] of this.arms.entries()) {
      // They whip about first, then drop one after the other.
      const drop = smooth(0.15 + i * 0.12, 0.75 + i * 0.12, age), { bend, tip, seed, lean } = arm;
      const flat = Math.hypot(tip.x, tip.z), long = Math.min(flat, 2.5) / (flat || 1);
      a.set(tip.x * long * 0.62 + lean * 0.3 + Math.sin(age * 19 + seed) * 0.5 * life, lerp(1.4, 0.05, drop), Math.max(1.25, tip.z * long * 0.62));
      b.set(tip.x * long + Math.sin(age * 23 + seed) * 0.7 * life, lerp(1.6 + Math.sin(age * 21 + seed) * 0.9, 0.05, drop), Math.max(0.9, tip.z * long) + Math.cos(age * 17 + seed) * 0.3 * life);
      const k = 1 - Math.exp(-(5 + 9 * drop) * dt);
      bend.lerp(a, k); tip.lerp(b, k);
      this.lay(i, arm, age * 2 * life + seed, 0.10 * life + 0.05, 1);
    }
  }

  pierce(heading: number, rng: () => number): void {
    const from = heading - this.glutton.root.rotation.y, x = -Math.sin(from), z = -Math.cos(from), r = () => rng() - 0.5;
    if (z > 0.55) this.glutton.wound(r() * 0.8, this.since < 0 ? 0.6 + rng() * 0.6 : 1.2 + rng() * 0.25, 0.68, 0.055);
    else if (z < -0.55) this.glutton.wound(r() * 0.8, 0.6 + rng() * 0.7, -0.6, 0.055);
    else this.glutton.wound(Math.sign(x) * 0.72, 0.6 + rng() * 0.7, r() * 0.5, 0.055);
  }
}

import * as THREE from 'three';
import type { Crab } from '../assets/crab';
import type { Person } from '../assets/people';
import { MONGER } from '../data/docksgear';
import type { ZombieDef, ZombieId } from '../data/zombies';
import { clamp, lerp } from '../sim/math';
import type { Zombie } from '../sim/world';
import type { BeastBody } from './hound';
import { armTo, chestOf, head, spine } from './motion';
import { shake } from './seizure';

/** How the dead of the docks move, on top of what every zombie does: the fishmonger with his cleavers and his hook, the diver under all his lead, the drowned who come over the edge. */
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); }, over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const at = new THREE.Vector3(), pole = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
type J = Parameters<Person['turn']>[0];
/** Which of the recorded ways to move suits them. */
export const DOCK_GAIT: Partial<Record<ZombieId, ZombieId>> = { fishmonger: 'walker', drowned: 'walker', diver: 'brute' };
export const isDockFolk = (z: Zombie): boolean => z.kind in DOCK_GAIT;

export class Docker {
  private since = 0;
  private state: Zombie['state'] | '' = '';
  private strode = 0;
  private readonly offset = new THREE.Vector3();
  private readonly tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  constructor(readonly root: THREE.Object3D, private readonly p: Person, z: Zombie) { this.kind = z.kind; }
  private readonly kind: ZombieId;
  lies(_: Zombie): boolean { return false; }

  /** Goes after ZombieBody.pose, which has the root back at its spot. */
  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { root } = this, { x, y, z: zz } = root.position;
    if (z.state !== this.state) { this.since = 0; this.state = z.state; } else this.since += dt;
    this.strode += moved;
    if (this.kind === 'fishmonger') this.monger(z, def, time);
    else if (this.kind === 'diver') this.diver(z, def, time);
    else this.drowned(z, def, time);
    this.offset.set(root.position.x - x, root.position.y - y, root.position.z - zz); this.tilt.copy(root.rotation);
  }
  hold(): void { this.root.position.add(this.offset); this.root.rotation.set(this.tilt.x, this.root.rotation.y, this.tilt.z, 'YXZ'); }
  die(_: { heading: number; push: number }): void { /* All they hold is part of them. */ }

  /** Bends an arm to a spot in the space of the root, blended over the pose it has by `k`. */
  private arm(S: 'L' | 'R', k: number, x: number, y: number, z: number, elbow: [number, number, number], hand: [number, number, number], curl: number): void {
    const { p } = this, names = [`clav${S}`, `arm${S}`, `fore${S}`, `hand${S}`, `grip${S}`] as J[], had = k < 1 ? names.map((j) => p.bones[j].quaternion.clone()) : null;
    armTo(p, S, at.set(x, y, z), pole.set(...elbow), q.setFromEuler(e.set(...hand)).clone(), curl);
    if (had) names.forEach((j, i) => p.bones[j].quaternion.slerp(had[i], 1 - k));
  }

  private monger(z: Zombie, def: ZombieDef, time: number): void {
    const { p, root, since } = this, t = time + z.id, awake = z.state !== 'idle', bob = Math.sin(t * 2.2) * 0.03;
    if (z.charging || z.state === 'charge') { // The hook goes back over his shoulder, and he comes behind it.
      const k = z.state === 'windup' ? over(since, 0, MONGER.winds * 0.8) : 1, run = z.state === 'charge' ? 1 : 0, jolt = Math.sin(this.strode * 4.2) * 0.05 * run;
      spine(p, lerp(0.05, 0.34, run) - 0.16 * k * (1 - run), 0.62 * k, 0); head(p, -0.18, -0.5 * k, 0); root.updateMatrixWorld(true); chestOf(p);
      this.arm('L', k, 0.44, 1.86 + jolt, lerp(-0.1, 0.05, run), [0.9, 0.4, -0.4], [-2.5, 0, 0.2], 1.35); this.arm('R', k * 0.9, -0.36, 1.12 - jolt, 0.42, [-0.9, -0.6, -0.4], [-1.3, 0, 0], 1.35); return;
    }
    if (z.state === 'recover' && since < 0.45 && (z.bunch ?? 0) === 0 && z.wait > MONGER.wait[0]) { // The hook comes down.
      const k = 1 - over(since, 0.1, 0.45); spine(p, 0.5 * k, -0.7 * k, 0); head(p, -0.3 * k, 0.4 * k, 0); root.updateMatrixWorld(true); chestOf(p); this.arm('L', k, -0.06, 0.92, 0.66, [0.9, 0.2, 0.2], [-0.8, 0, -0.2], 1.35); return;
    }
    const wind = z.state === 'windup' ? 1 - clamp(z.timer / MONGER.aims, 0, 1) : -1, thrown = z.state === 'recover' ? 1 - clamp(z.timer / def.recover, 0, 1) : -1;
    if (wind >= 0) {
      const b = over(wind, 0, 0.7), f = over(wind, 0.88, 1); spine(p, -0.2 * b + 0.5 * f, -0.7 * b + 1.2 * f, 0); head(p, 0, 0.6 * b - f, 0); root.updateMatrixWorld(true); chestOf(p);
      this.arm('R', 1, lerp(lerp(-0.25, -0.40, b), -0.08, f), lerp(lerp(1.3, 1.92, b), 1.5, f), lerp(lerp(0.3, -0.28, b), 0.66, f), [-0.9, lerp(-0.4, 0.3, b), -0.6], [lerp(-1.4, -2.8, b) + f * 1.8, 0, 0], 1.35); this.arm('L', b, 0.34, 1.2, 0.46, [0.9, -0.6, 0], [-1.4, 0, 0], 1.35); return;
    }
    if (thrown >= 0) { // Follows through, and pulls the next one out of the rack on his chest.
      const k = 1 - over(thrown, 0, 0.35), d = Math.sin(clamp((thrown - 0.35) / 0.65, 0, 1) * Math.PI); spine(p, 0.42 * k, 0.5 * k, 0); head(p, -0.2 * k + 0.35 * d, -0.4 * k, 0); root.updateMatrixWorld(true); chestOf(p);
      this.arm('R', Math.max(k, d), lerp(-0.12, 0.05, k), lerp(1.24, 0.95, k), lerp(0.24, 0.55, k), [-0.9, -0.4, -0.3], [-1.3, 0, 0.3], 1.35); return;
    }
    if (awake) { root.updateMatrixWorld(true); chestOf(p); this.arm('R', 0.7, -0.38, 1.16 + bob, 0.32, [-0.9, -0.7, -0.4], [-1.4, 0, 0], 1.35); this.arm('L', 0.6, 0.42, 0.98 - bob, 0.18, [0.9, -0.5, -0.4], [-1.1, 0, 0], 1.35); }
  }

  /** Every step lifts a boot of lead. He leans into it, and brings both fists down together. */
  private diver(z: Zombie, def: ZombieDef, time: number): void {
    const { p, root } = this, t = time * 0.8 + z.id, wind = z.state === 'windup' ? 1 - clamp(z.timer / def.windup, 0, 1) : -1, rest = z.state === 'recover' ? 1 - clamp(z.timer / def.recover, 0, 1) : -1, sway = Math.sin(this.strode * 2.4) * 0.09;
    root.rotation.z += sway * 0.55;
    if (wind >= 0) { const b = over(wind, 0, 0.72), f = over(wind, 0.86, 1); spine(p, -0.32 * b + 0.75 * f, 0, 0); head(p, 0.1 * b, 0, 0); root.updateMatrixWorld(true); chestOf(p); for (const [S, m] of [['L', 1], ['R', -1]] as const) this.arm(S, 1, m * 0.2, lerp(lerp(1.2, 1.98, b), 0.95, f), lerp(lerp(0.4, 0.02, b), 0.72, f), [m * 0.9, 0, -0.2], [lerp(-1.4, -2.9, b) + f * 1.9, 0, 0], 1.5); return; }
    if (rest >= 0) { const k = 1 - over(rest, 0.25, 0.9); spine(p, 0.46 * k, 0, 0); root.updateMatrixWorld(true); chestOf(p); for (const [S, m] of [['L', 1], ['R', -1]] as const) this.arm(S, k, m * 0.22, 0.8, 0.62, [m * 0.9, -0.1, -0.2], [-1, 0, 0], 1.5); return; }
    spine(p, z.state === 'idle' ? 0.1 : 0.2, sway, sway * -0.5); head(p, Math.sin(t) * 0.03, Math.sin(t * 0.7) * 0.10, 0); root.updateMatrixWorld(true); chestOf(p);
    for (const [S, m] of [['L', 1], ['R', -1]] as const) this.arm(S, 0.75, m * 0.42, 0.98 + Math.sin(t * 1.7 + m) * 0.03, 0.22 + m * sway * 2, [m * 0.9, -0.2, -0.5], [-0.6, 0, m * 0.2], 0.9);
  }

  /** Arms held off the swollen belly, the head lolling as if it still floated. */
  private drowned(z: Zombie, _: ZombieDef, time: number): void {
    const { p } = this, t = time * 0.9 + z.id * 1.7; if (z.state === 'windup' || z.state === 'recover') return;
    head(p, 0.12 + Math.sin(t) * 0.12, Math.sin(t * 0.63) * 0.3, Math.sin(t * 0.8 + 1) * 0.34); this.root.rotation.z += Math.sin(t * 1.3) * 0.05;
  }
}

/** Height at which a crab is hit. */
export const CRAB_HEIGHT = 0.18;
/** Runs sideways, and turns its claws to whoever it wants. */
export class CrabBody implements BeastBody {
  readonly tall = 0.75;
  private pace = 0; private side: number; private jolt = 0; private yaw = 0; private readonly spin: number;
  constructor(private readonly crab: Crab, id: number) { this.side = id % 2 ? 1 : -1; this.spin = ((id * 0.618) % 1) * 2 - 1; crab.root.scale.setScalar(1.25 * (0.85 + ((id * 0.37) % 1) * 0.35)); }
  get chains(): THREE.Object3D[][] { return [[this.crab.turned, this.crab.root]]; }
  get carried(): number { return this.pace * 0.6; }
  struck(_: number, force: number): void { this.jolt = Math.min(1, this.jolt + force); }
  pierce(): void { /* The shell has holes enough. */ }
  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { crab: { root, turned, moves } } = this, t = time * 1.3 + z.id;
    this.pace += ((dt > 0 ? moved / dt : 0) - this.pace) * (1 - Math.exp(-12 * dt));
    const run = clamp(this.pace / def.speed, 0, 1), faces = z.state === 'windup' || z.state === 'leap' || z.state === 'recover' || run < 0.12, fit = z.ailing.active.electric ? 1 : 0;
    if (Math.sin(t * 0.7) > 0.995) this.side = -this.side;
    this.yaw += ((faces ? 0 : this.side * 1.25) - this.yaw) * (1 - Math.exp(-11 * dt)); turned.rotation.set(0, this.yaw + shake(time * 26, z.id) * fit * 0.4, 0);
    moves.walk.value = (moves.walk.value + moved * 3.4) % 1; moves.going.value += (smooth(run * 3) - moves.going.value) * (1 - Math.exp(-14 * dt));
    const want = z.state === 'windup' ? 1 : z.state === 'leap' ? 0.8 : z.state === 'recover' ? 0.5 + 0.5 * Math.sin(time * 30 + z.id) : z.state === 'idle' ? 0.08 + 0.08 * Math.sin(t * 2) : 0.42 + 0.2 * Math.sin(t * 5); moves.claws.value += (want - moves.claws.value) * (1 - Math.exp(-20 * dt));
    this.jolt *= Math.exp(-9 * dt); moves.hurt.value = this.jolt * 0.35;
    const arc = z.state === 'leap' && def.leaps ? Math.sin((1 - clamp(z.timer / def.leaps.seconds, 0, 1)) * Math.PI) : 0;
    root.position.y += arc * 0.5 + Math.abs(Math.sin(moves.walk.value * Math.PI * 2)) * 0.012 * run; root.rotation.x = -arc * 0.35 - (z.state === 'windup' ? 0.22 : 0); root.rotation.z = this.jolt * 0.35 * this.spin + shake(time * 22, z.id + 3) * fit * 0.4;
  }
  tip(flat: number): void { this.crab.root.rotation.z += flat * Math.PI; this.crab.root.position.y += flat * 0.2; }
  /** Over on its back, and its legs close. */
  fall(age: number, ground: number): void {
    const { root, turned, moves } = this.crab, k = smooth(age / 0.35); turned.rotation.y += Math.exp(-age * 5) * 0.12 * this.spin; root.rotation.set(0, root.rotation.y, k * Math.PI * (this.spin < 0 ? -0.94 : 0.94)); root.position.y = ground + 0.26 * k * root.scale.y + Math.sin(clamp(age / 0.35, 0, 1) * Math.PI) * 0.3;
    moves.hurt.value = 0; moves.going.value = Math.exp(-age * 2) * 0.6; moves.walk.value = (age * 5) % 1; moves.claws.value *= 0.95; moves.curl.value = smooth((age - 0.5) / 1.8);
  }
}

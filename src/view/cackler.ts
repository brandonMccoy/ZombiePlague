import * as THREE from 'three';
import type { Person } from '../assets/people';
import type { ZombieDef } from '../data/zombies';
import { clamp, lerp } from '../sim/math';
import type { Zombie } from '../sim/world';
import { armTo, chestOf, head, spine } from './motion';

/** How high her toes hang, metres, and the height round which she tips over when she flies. */
const HANGS = 0.34, MIDDLE = 0.95;
const at = new THREE.Vector3(), pole = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
const drift = new THREE.Vector3();

/** The laughing woman. She hangs in the air with her legs trailing, shakes with laughter, and lies flat on the wind when she comes. */
export class Cackler {
  private lean = 0; private rise = 0; private thrown = 0; private reach = 0; private shaking = 1; private trail = 0; private age: number;
  private readonly offset = new THREE.Vector3();
  private readonly tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  constructor(readonly root: THREE.Object3D, private readonly p: Person, z: Zombie) { this.age = z.id * 1.7; }
  lies(_: Zombie): boolean { return false; }

  /** Goes after ZombieBody.pose, which has the root back at its spot. */
  pose(dt: number, z: Zombie, def: ZombieDef, moved: number): void {
    const { root, p } = this, t = (this.age += dt), ease = (rate: number) => 1 - Math.exp(-rate * dt), waits = z.state === 'idle', flies = z.state === 'charge', rears = z.state === 'windup';
    const claws = rears && !z.charging ? 1 - clamp(z.timer / def.windup, 0, 1) : 0, pace = dt > 0 ? moved / dt : 0;
    this.lean += ((flies ? 1.08 : rears ? -0.24 : waits ? 0.04 : clamp(pace / def.speed, 0, 1) * 0.42) - this.lean) * ease(flies ? 13 : 6);
    this.rise += ((rears && z.charging ? 0.3 : flies ? 0.12 : 0) - this.rise) * ease(7);
    this.thrown += ((rears ? 1 : 0) - this.thrown) * ease(12);
    this.reach += ((flies ? 1 : waits ? 0 : 0.35) - this.reach) * ease(9);
    this.trail += (clamp(pace / 9, 0, 1) - this.trail) * ease(5);
    this.shaking += ((waits || z.state === 'recover' ? 1 : 0.25) - this.shaking) * ease(5);

    // Laughter comes in fits, and the breath between them lifts her.
    const fit = this.shaking * clamp(Math.sin(t * 1.3) * 2 + 0.9, 0, 1), ha = Math.abs(Math.sin(t * 17)) * fit, sway = Math.sin(t * 0.9), { lean } = this;
    const up = HANGS + this.rise + Math.sin(t * 1.55) * 0.07 + ha * 0.012, back = -MIDDLE * Math.sin(lean) * 0.8;
    this.offset.set(Math.sin(z.heading) * back + Math.cos(z.heading) * sway * 0.05, up + MIDDLE * (1 - Math.cos(lean)) * 0.75, Math.cos(z.heading) * back - Math.sin(z.heading) * sway * 0.05);
    this.tilt.set(lean, 0, Math.sin(t * 0.7 + 1) * 0.05);

    p.bones.hips.position.copy(p.at.hips); this.turn('hips', 0, Math.sin(t * 0.6) * 0.06, 0);
    spine(p, 0.1 - 0.34 * this.thrown - 0.25 * this.reach + ha * 0.07, sway * 0.08, sway * 0.05);
    // Her head lies on one shoulder while she waits. On the wing it looks ahead.
    head(p, lerp(lerp(-0.08, -0.75, this.reach), -0.5, this.thrown) - ha * 0.1 - fit * 0.12, Math.sin(t * 0.5) * 0.16 * (1 - this.reach), lerp(0.42, 0.08, Math.max(this.reach, this.thrown)) + sway * 0.06);
    for (const [S, m] of [['L', 1], ['R', -1]] as const) {
      const w = Math.sin(t * 1.25 + m * 1.1), kick = Math.sin(t * 2.3 + m) * 0.1 * this.trail;
      this.turn(`thigh${S}`, 0.05 + m * 0.06 + w * 0.045 + 0.08 * this.trail + kick * 0.4, 0, -m * 0.07);
      this.turn(`calf${S}`, 0.26 + m * 0.13 + w * 0.08 + 0.3 * this.thrown - 0.1 * this.trail + kick, 0, 0);
      this.turn(`foot${S}`, 0.78 + w * 0.08, 0, 0);
    }
    this.root.position.add(this.offset); this.hold(false); root.updateMatrixWorld(true); chestOf(p);
    for (const [S, m] of [['L', 1], ['R', -1]] as const) {
      const w = Math.sin(t * 1.4 + m * 0.8) * 0.03, r = this.reach, b = this.thrown, strikes = S === 'R' ? claws : claws * 0.5;
      // Limp and a little away from her sides, flung wide as she rears up, stretched out at whoever she wants.
      at.set(m * lerp(lerp(0.4, 0.2, r), 0.62, b), lerp(lerp(0.96 + w - ha * 0.02, 1.72, r), 1.62 + w, b), lerp(lerp(0.16 + w, 0.44, r), -0.06, b));
      if (strikes) at.lerp(pole.set(m * 0.08, 1.25, 0.62), strikes ** 3);
      armTo(p, S, at, pole.set(m * 0.9, -0.3, -0.5), q.setFromEuler(e.set(lerp(lerp(-0.45, -2.5, r), -2.1, b), 0, m * lerp(0.15, 0.7, b))), lerp(0.35, 0.75, Math.max(r, b)) + w * 3);
    }

    // The wind she makes lies in the gown and in her hair. In the space of the body, so it turns with her.
    drift.set(Math.sin(t * 1.1) * 0.05, 0.03 + 0.05 * this.thrown - 0.04 * this.trail, -0.05 - 0.2 * this.trail - 0.08 * Math.max(0, Math.sin(t * 0.8)));
    p.blow(drift, t);
  }
  /** Keeps her where the last pose had her, when nothing else may move. */
  hold(moves = true): void { const { root, tilt } = this; if (moves) root.position.add(this.offset); root.rotation.set(tilt.x, root.rotation.y, tilt.z, 'YXZ'); }
  die(_: { heading: number; push: number }): void { this.p.blow(drift.set(0, 0, 0), this.age); for (const o of this.p.bones.head.children) if (o.name === 'eye') o.visible = false; }

  private turn(joint: Parameters<Person['turn']>[0], x: number, y: number, z: number): void { this.p.turn(joint, q.setFromEuler(e.set(x, y, z))); }
}

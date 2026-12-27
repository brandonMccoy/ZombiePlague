import * as THREE from 'three';
import { MUZZLE, PIVOT, type Helicopter } from '../../assets/helicopter';
import { Person } from '../../assets/people';
import { CELL, type Sprites } from '../sprites';
import { Actor, type Bearing } from './rig';

const v = new THREE.Vector3(), way = new THREE.Vector3();
const r = () => Math.random() - 0.5;

/** The four on board, in their places, and the door gun. They ride along with the helicopter. */
export class Crew {
  readonly gunner = new Actor(new Person('sogunner1', 0, 11));
  readonly chief = new Actor(new Person('sochief1', 0, 23));
  readonly pilots = [new Actor(new Person('sopilot1', 0, 37)), new Actor(new Person('sopilot2', 0, 41))];
  /** Where the door gun points: toward the nose, and down. */
  yaw = 0; pitch = 0.2;
  private wait = 0;
  private recoil = 0;
  constructor(readonly heli: Helicopter) { heli.root.add(this.gunner.root, this.chief.root, ...this.pilots.map((p) => p.root)); }

  /** Behind the gun on his knees, both hands on its grips. */
  man(t: number, more: Partial<Bearing> = {}): void {
    const { heli, gunner: g, yaw, pitch } = this, k = this.recoil;
    this.recoil *= 0.6;
    heli.aim(yaw + r() * 0.012 * k, pitch + r() * 0.012 * k);
    const out = Math.PI / 2 - yaw, back = 0.80 + k * 0.012;
    g.root.position.set(PIVOT.x - Math.sin(out) * back, 0.63, PIVOT.z - Math.cos(out) * back); g.root.rotation.set(0, out, 0);
    // The grips stand behind the gun and rise as the barrel drops.
    const y = PIVOT.y - 0.63 + Math.sin(pitch) * 0.36, z = back - Math.cos(pitch) * 0.36;
    g.pose({
      legs: { hips: 0.56, back: -0.12, tilt: 0.12 + pitch * 0.2, thighL: [-0.95, 0.22, 0.10], calfL: 1.55, footL: -0.5, thighR: [0.05, -0.2, -0.12], calfR: 1.62, footR: 0.8 },
      spine: [0.16 + pitch * 0.45 + k * 0.02, 0, Math.sin(t * 1.1) * 0.02], head: [0.02 + pitch * 0.25 + r() * 0.03 * k, 0, 0.05],
      handL: { x: 0.085, y, z, elbow: [1, -0.5, -0.4], hand: [-1.5, 0, 0.2], curl: 1.6 }, handR: { x: -0.085, y, z, elbow: [-1, -0.5, -0.4], hand: [-1.5, 0, -0.2], curl: 1.6 }, ...more,
    });
  }

  /** At the controls, or thrown about in the belts. `sway` leans them left. */
  fly(t: number, sway = 0, flinch = 0): void {
    this.pilots.forEach((p, i) => {
      p.root.position.set(i ? -0.52 : 0.52, 0.18, 4.95 - 2.62); p.root.rotation.set(0, 0, 0);
      const f = flinch * (i ? 0.7 : 1);
      p.pose({
        legs: { hips: 0.98, thighL: [-1.42, 0.12, 0.08], calfL: 1.0, footL: 0.1, thighR: [-1.42, -0.12, -0.08], calfR: 1.0, footR: 0.1 },
        spine: [0.02 + f * 0.25, Math.sin(t * 0.7 + i) * 0.04, sway * 0.35], head: [0.06 - f * 0.35, Math.sin(t * 0.6 + i * 2) * 0.22 * (1 - f) + f * (i ? 0.5 : -0.5), sway * 0.3],
        handR: f > 0.4 ? { x: -0.10, y: 1.62, z: 0.36, elbow: [-1, -0.3, 0], hand: [-2.6, 0, 0], curl: 0.4 } : { x: -0.04 + sway * 0.1, y: 1.13, z: 0.44, elbow: [-1, -0.5, -0.2], hand: [-1.1, 0, 0], curl: 1.8 },
        handL: { x: 0.30, y: 1.02, z: 0.34, elbow: [1, -0.3, -0.8], hand: [-1.3, 0, 0], curl: 1.7 },
      });
    });
  }

  /** A round every eleventh of a second. Calls back with where each one starts and which way it goes. */
  fire(dt: number, sprites: Sprites, light: THREE.PointLight, round: (from: THREE.Vector3, way: THREE.Vector3) => void): boolean {
    this.wait -= dt;
    if (this.wait > 0) return false;
    this.wait = Math.max(-0.02, this.wait) + 0.092; this.recoil = 1;
    this.heli.muzzle(v, way);
    muzzleFlash(sprites, v, way);
    light.color.setHex(0xffa850); light.position.copy(v).addScaledVector(way, 0.35); light.intensity = 60 + Math.random() * 60;
    // Brass leaves on the right side of the gun and drops out of the door.
    const side = new THREE.Vector3(-way.z, 0, way.x).normalize(), at = v.clone().addScaledVector(way, -MUZZLE + 0.05);
    sprites.add({ look: 'bits', cell: CELL.streak, x: at.x + side.x * 0.08, y: at.y - 0.04, z: at.z + side.z * 0.08, vx: side.x * (1.2 + Math.random()) + way.x * 0.6, vy: -0.4 + Math.random() * 1.2, vz: side.z * (1.2 + Math.random()) + way.z * 0.6, size: 0.085, wide: 0.3, flies: true, life: 0.9, gravity: 9, color: 0xffc870, heat: 0.9, hold: 0.9 });
    round(v.clone(), way.clone());
    return true;
  }
}

export function muzzleFlash(s: Sprites, at: THREE.Vector3, way: THREE.Vector3, big = 1): void {
  const l = (0.95 + Math.random() * 0.5) * big, along = { x: way.x, y: way.y, z: way.z };
  s.add({ look: 'bits', cell: CELL.flash + Math.floor(Math.random() * 4), x: at.x + way.x * l * 0.42, y: at.y + way.y * l * 0.42, z: at.z + way.z * l * 0.42, size: l, life: 0.042, along, wide: 0.8, color: 0xffb060, heat: 11, glows: true, hold: 0.9 });
  s.add({ look: 'bits', cell: CELL.star + Math.floor(Math.random() * 2), x: at.x, y: at.y, z: at.z, size: l * 0.9, life: 0.034, turn: Math.random() * 6, color: 0xffa550, heat: 7, glows: true });
  s.add({ look: 'bits', cell: CELL.glow, x: at.x, y: at.y, z: at.z, size: l * 3.4, life: 0.06, color: 0xff8a3a, heat: 0.4, glows: true });
  s.add({ look: 'puff', cell: 3, last: 34, x: at.x, y: at.y, z: at.z, vx: way.x * 3 + r(), vy: way.y * 3 + r() * 0.5, vz: way.z * 3 + r(), size: 0.15, end: 1.1, life: 0.5, turn: Math.random() * 6, color: 0x55504a, alpha: 0.16, drag: 2 });
}

/** A round on its way, seen as a streak from here to there. */
export function tracer(s: Sprites, a: THREE.Vector3, b: THREE.Vector3, bright = 1): void {
  const d = a.distanceTo(b) || 1, x = (b.x - a.x) / d, y = (b.y - a.y) / d, z = (b.z - a.z) / d, long = Math.min(d, 6.5), speed = 150, off = Math.random() * 6 % Math.max(0.1, d - long);
  s.add({ look: 'bits', cell: CELL.streak, x: a.x + x * (off + long / 2), y: a.y + y * (off + long / 2), z: a.z + z * (off + long / 2), vx: x * speed, vy: y * speed, vz: z * speed, size: long, wide: 0.2 / long, along: { x, y, z }, life: Math.max(0.03, (d - long - off) / speed + 0.02), color: 0xff6a30, heat: 16 * bright, glows: true, hold: 0.95 });
  s.add({ look: 'bits', cell: CELL.streak, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, size: d, wide: 0.06 / d, along: { x, y, z }, life: 0.12, color: 0xffa070, heat: 0.14 * bright, glows: true, hold: 0 });
}

import * as THREE from 'three';
import { Kit } from '../assets/kit';
import { hasModel } from '../assets/models';
import { makeProp } from '../assets/props';
import { makeCan } from '../assets/station';
import type { ExplosiveId } from '../data/props';
import { raycast, type Collider } from '../sim/collision';
import type { Effects } from './effects';

const GRAVITY = 14;
/** How fast each shell is thrown up, how high its middle is when it lies on its side, and how far its torn end tips up then. */
const SHELL: Record<ExplosiveId, { up: number; rest: number; tip: number; middle: number }> = {
  barrel: { up: 7.5, rest: 0.42, tip: 0.36, middle: 0.4 },
  propane: { up: 10.5, rest: 0.33, tip: 0.2, middle: 0.33 },
  fueldrum: { up: 5, rest: 0.48, tip: 0.4, middle: 0.4 },
  gascan: { up: 6, rest: 0.2, tip: 0.3, middle: 0.2 },
  // Only its roof flies. The rest stays where it stood.
  powerunit: { up: 8, rest: 0.42, tip: 0.5, middle: 0.6 },
};
/** Seconds until each shell is back on the ground. */
export const WRECK_FALLS: Record<ExplosiveId, number> = { barrel: 15 / GRAVITY, propane: 21 / GRAVITY, fueldrum: 10 / GRAVITY, gascan: 12 / GRAVITY, powerunit: 16 / GRAVITY };

/** Where the bolts of a power unit start: the tips of its insulators, and the hole in its front once it is open. Metres, before it is turned. */
export const TERMINALS = [[-0.42, 2.12, -0.08], [0.06, 2.05, 0.2], [0.42, 2.12, -0.08], [0, 1.1, 0.66]] as const;

/** A power unit, whole and broken. Only one of the two shows. */
export function makePowerUnit(): THREE.Group {
  const g = new THREE.Group(), whole = makeExplosive('powerunit'), broken = hasModel('powerunit.hurt') ? new Kit().model('powerunit.hurt', 0, 0, 0).build() : whole.clone();
  broken.visible = false;
  return g.add(whole, broken);
}

const whole = new Map<ExplosiveId, THREE.Group>();
/** A barrel or tank waiting to be hit. Copies share their geometry. */
export function makeExplosive(id: ExplosiveId): THREE.Object3D {
  if (id === 'gascan') { const g = new THREE.Group(), can = makeCan(); can.position.y = 0.23; return g.add(can); }
  if (!whole.has(id)) whole.set(id, makeProp(id, Math.random));
  return whole.get(id)!.clone();
}

function makeShell(id: ExplosiveId): THREE.Group {
  const k = new Kit(), { middle } = SHELL[id];
  if (id === 'gascan') return k.box(0.34, 0.12, 0.26, 0, 0, 0, 0x1c1210, { rx: 0.2 }).build();
  if (hasModel(`wreck.${id}`)) return k.model(`wreck.${id}`, 0, -middle, 0).build();
  return k.cyl(0.42, 0.28, 0.6, 0, 0, 0, 0x1c1815, {}, 9).build();
}

interface Wreck { model: THREE.Object3D; rest: number; x: number; z: number; vx: number; vz: number; vy: number; y: number; from: THREE.Quaternion; axis: THREE.Vector3; spin: number; lies: THREE.Quaternion; age: number; falls: number; smokes: number }

/** The torn shells that barrels and tanks leave. They fly up, land on their side and smoke. Nobody bumps into them. */
export class Wrecks {
  private readonly shells = {} as Record<ExplosiveId, THREE.Group>;
  private list: Wreck[] = [];
  private stumps: THREE.Object3D[] = [];

  constructor(private readonly scene: THREE.Scene, private readonly floor: (x: number, z: number) => number, private readonly base: (x: number, z: number) => number) {
    for (const id of Object.keys(SHELL) as ExplosiveId[]) this.shells[id] = makeShell(id);
  }

  clear(): void {
    for (const w of [...this.list.map((w) => w.model), ...this.stumps]) this.scene.remove(w);
    this.list = []; this.stumps = [];
  }

  /** Those that lie where the ground is gone go with it. */
  hollow(over: (x: number, z: number) => boolean): void {
    this.list = this.list.filter((w) => { const gone = over(w.x + w.vx * w.falls, w.z + w.vz * w.falls); if (gone) this.scene.remove(w.model); return !gone; });
  }

  /** What is left standing of a power unit. */
  leave(x: number, z: number, turn: number): void {
    const k = new Kit(), stump = (hasModel('powerunit.stump') ? k.model('powerunit.stump', 0, 0, 0) : k.box(1.5, 0.6, 1.4, 0, 0.3, 0, 0x1c1a18)).build();
    stump.position.set(x, this.floor(x, z), z); stump.rotation.y = turn;
    this.stumps.push(stump); this.scene.add(stump);
  }

  launch(id: ExplosiveId, x: number, z: number, colliders: readonly Collider[]): void {
    const { up, rest, tip } = SHELL[id], falls = WRECK_FALLS[id], a = Math.random() * 6.28, dx = Math.sin(a), dz = Math.cos(a);
    // It lands short of whatever stands in the way.
    const wanted = 0.6 + Math.random() * 1.8, far = Math.max(0, raycast(colliders, x, z, dx, dz, wanted + 0.7) - 0.7);
    const model = this.shells[id].clone(), up3 = new THREE.Vector3(0, 1, 0);
    // The torn end points where it flew.
    const lies = new THREE.Quaternion().setFromUnitVectors(up3, new THREE.Vector3(dx * Math.cos(tip), Math.sin(tip), dz * Math.cos(tip)));
    this.list.push({ model, rest, x, z, y: 0.5, vx: (dx * far) / falls, vz: (dz * far) / falls, vy: up, from: new THREE.Quaternion(), axis: new THREE.Vector3(dz, (Math.random() - 0.5) * 0.6, -dx).normalize(), spin: (Math.random() < 0.5 ? 1 : -1) * (7 + Math.random() * 6), lies, age: 0, falls, smokes: 9 });
    this.scene.add(model);
  }

  update(dt: number, effects: Effects): void {
    const turn = new THREE.Quaternion();
    for (const w of this.list) {
      if (w.age > w.falls + 0.4 && w.smokes <= 0) continue;
      w.age += dt;
      const flown = Math.min(w.age, w.falls), x = w.x + w.vx * flown, z = w.z + w.vz * flown, ground = this.floor(x, z) + w.rest;
      const settle = Math.min(1, Math.max(0, (w.age - w.falls * 0.8) / (w.falls * 0.2)));
      // One small bounce.
      const after = w.age - w.falls, hop = after > 0 && after < 0.3 ? Math.sin((after / 0.3) * Math.PI) * 0.16 : 0;
      const y = after > 0 ? ground + hop : Math.max(ground, ground + w.vy * flown - (GRAVITY / 2) * flown * flown);
      w.model.position.set(x, y, z);
      turn.setFromAxisAngle(w.axis, w.spin * flown);
      w.model.quaternion.copy(turn).slerp(w.lies, settle * settle);
      if (after > 0 && after <= dt) effects.dust(x, z, 1);
      const up = y - this.base(x, z);
      if (after < 0) { if (Math.random() < dt * 40) effects.flame(x, up, z, 0.5); } else if ((w.smokes -= dt) > 0 && Math.random() < dt * 5) effects.flame(x, up, z, 0.35 + w.smokes * 0.03);
    }
  }
}

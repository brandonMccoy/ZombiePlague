import * as THREE from 'three';
import { isBoss, movesOf, type Crew, type Move } from '../../data/gallery';
import { ZOMBIES, type ZombieDef } from '../../data/zombies';
import type { Zombie } from '../../sim/world';
import { makeClownCar } from '../fairview';
import { Roaches } from '../roaches';
import type { Exhibited, SceneView } from '../scene';
import type { Shown } from './shown';

/** Seconds one lies there before the next one gets up, and how long that one stands before it falls as well. */
const LIES = 4.5, STANDS = 1.2;
/** They walk in a circle this wide, so that they never get anywhere. */
const ROUND = 80;

/** Metres up to the top of what some of them have with them: an umbrella, balloons. */
const WITH: Partial<Record<Zombie['kind'], number>> = { vendor: 2.7, clowncar: 2.9, balloons: 3.3 };

/** Two that the street does not draw like the others. */
function oddOne(z: Zombie, group: THREE.Object3D): Exhibited | null {
  if (z.kind === 'roaches') {
    const root = new THREE.Group(), swarm = new Roaches(root, () => 0), all = [z];
    group.add(root);
    let time = 0;
    return { root, tall: 0.9, pose: (dt) => { time += dt; swarm.update(dt, all, { x: z.x + 50, z: z.z }); }, fall: () => { swarm.died(z.id); all.length = 0; }, remove: () => { root.removeFromParent(); root.traverse((o) => { if (o instanceof THREE.InstancedMesh) { o.geometry.dispose(); o.dispose(); } }); } };
  }
  if (z.kind !== 'clowncar') return null;
  const car = makeClownCar();
  let open = 0, time = 0;
  car.wrecked(false);
  group.add(car.group);
  return {
    root: car.group, tall: 1.9, fall: () => {}, remove: () => { car.group.removeFromParent(); },
    pose: (dt) => {
      const out = z.state === 'recover', drives = z.state === 'chase';
      time += dt; open += (Number(out) - open) * (1 - Math.exp(-9 * dt));
      car.group.position.set(z.x, drives ? Math.abs(Math.sin(time * 17)) * 0.05 : 0, z.z); car.group.rotation.set(0, z.heading - Math.PI / 2, 0);
      car.roll(); car.door(open); car.shake(out ? 1 : drives ? 0.35 : 0);
    },
  };
}

/** One of the dead of the street or of a level, moved by the same states as in the game. */
export class DeadShown implements Shown {
  readonly moves: string[]; readonly wide: number;
  private body: Exhibited;
  private readonly list: Move[];
  private move: Move; private at = 0; private age = 0; private fallen = false; private stands = 0;

  constructor(private readonly view: SceneView, private readonly fresh: () => Zombie, private who: Zombie, private readonly crew: Crew | undefined, private readonly seed: number, private readonly group: THREE.Object3D) {
    const z = who, def: ZombieDef = ZOMBIES[z.kind];
    if (isBoss(z.kind)) throw new Error(`${z.kind} is a boss`);
    this.list = movesOf(z.kind); this.moves = this.list.map((m) => m.name); this.move = this.list[0];
    this.wide = 1 + ((def.long ?? 0) + def.radius) * 2 + (z.kind === 'vulture' || z.kind === 'python' ? 1.6 : z.kind === 'vendor' ? 1.8 : 0);
    this.body = this.make();
  }
  private make(): Exhibited { this.who.state = 'idle'; this.who.under = false; return oddOne(this.who, this.group) ?? this.view.exhibit(this.who, this.crew, this.seed); }
  get root(): THREE.Object3D { return this.body.root; }
  get tall(): number { return WITH[this.who.kind] ?? this.body.tall; }
  get x(): number { return this.who.x; }
  get z(): number { return this.who.z; }
  get heading(): number { return this.who.heading; }

  private renew(): void {
    const { x, z, heading, id } = this.who;
    this.body.remove();
    this.who = Object.assign(this.fresh(), { x, z, heading, id });
    this.body = this.make(); this.fallen = false;
  }

  begin(i: number): void {
    // Some moves leave something behind: a cart let go of, a body on the ground, a height in the air.
    if (this.fallen) this.renew();
    this.move = this.list[i]; this.at = 0; this.age = 0; this.stands = this.move.dies ? 0.25 : 0;
    this.who.height = undefined; this.who.charging = false; this.who.wait = 0;
  }

  step(dt: number): void {
    const { move } = this, { who: z } = this;
    this.age += dt;
    if (move.dies) {
      z.state = 'idle';
      if (!this.fallen && this.age > this.stands) { this.fallen = true; this.age = 0; this.body.fall(z.heading + Math.PI + 0.35, 2.6); }
      else if (this.fallen && this.age > LIES) { this.renew(); this.age = 0; this.stands = STANDS; }
      this.body.pose(dt);
      return;
    }
    let step = move.steps[this.at];
    if (this.age > step.seconds && move.steps.length > 1) { this.age = 0; this.at = (this.at + 1) % move.steps.length; step = move.steps[this.at]; }
    const { state, seconds, speed = 0, charging = false, height } = step;
    z.state = state as Zombie['state']; z.timer = Math.max(0, seconds - this.age); z.charging = charging;
    if (height) z.height = height[0] + (height[1] - height[0]) * Math.min(1, this.age / seconds); else z.height = undefined;
    z.heading += (speed * dt) / (z.kind === 'vulture' ? 14 : ROUND);
    z.x += Math.sin(z.heading) * speed * dt; z.z += Math.cos(z.heading) * speed * dt;
    this.body.pose(dt);
  }

  remove(): void { this.body.remove(); }
}

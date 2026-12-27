import * as THREE from 'three';
import { roachShape, roachSkin } from '../assets/roach';
import { ZOMBIES } from '../data/zombies';
import { clamp } from '../sim/math';
import type { Zombie } from '../sim/world';

/** Cockroaches of one whole swarm, and the most of them that are drawn at once, the dead ones among them. */
const EACH = 60, MOST = 1100;
/** Seconds that the dead lie about, and that the others need to get away. */
const LIE = 14, FLEE = 2.6;

interface Roach {
  x: number; y: number; z: number; vy: number; heading: number; speed: number; size: number; tone: number; gait: number;
  /** Where in its swarm it wants to be, and for how long yet. */
  ox: number; oz: number; wait: number;
  /** Seconds until it comes out of the nest. */
  late: number;
  /** Out of the swarm: on its back, or running for its life. */
  end?: 'dead' | 'flees'; age: number; roll: number;
}
interface Swarm { roaches: Roach[]; x: number; z: number; scare: number; way: number }

const r = () => Math.random() - 0.5, turn = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** Every cockroach of every swarm. The world only knows where the middle of a swarm is and how much of it is left. Each of them finds its own way there. */
export class Roaches {
  private readonly mesh: THREE.InstancedMesh;
  private readonly gait: THREE.InstancedBufferAttribute;
  private readonly swarms = new Map<number, Swarm>();
  private strays: Roach[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(private readonly scene: THREE.Object3D, private readonly floor: (x: number, z: number) => number) {
    const shape = roachShape();
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1).setUsage(THREE.DynamicDrawUsage);
    shape.setAttribute('gait', this.gait);
    this.mesh = new THREE.InstancedMesh(shape, roachSkin(), MOST);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.color.set(1, 1, 1));
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.count = 0; this.mesh.visible = false;
    this.dummy.rotation.order = 'YXZ';
    scene.add(this.mesh);
  }

  clear(): void { this.swarms.clear(); this.strays = []; this.mesh.count = 0; this.mesh.visible = false; }
  dispose(): void { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }

  /** They scatter from a shot. */
  hit(id: number, heading: number): void { const s = this.swarms.get(id); if (s) { s.scare = 1; s.way = heading; } }

  /** What is left of a swarm lies on its back or runs. */
  died(id: number): void {
    const s = this.swarms.get(id);
    if (!s) return;
    for (const o of s.roaches) this.lose(o, s, Math.random() < 0.5);
    this.swarms.delete(id);
  }

  private lose(o: Roach, s: Swarm, dead: boolean): void {
    if (o.late > 0) return;
    o.end = dead ? 'dead' : 'flees'; o.age = Math.random() * (dead ? 4 : 0.6);
    if (dead) { o.vy = 1.2 + Math.random() * 2.4; o.speed = 0.4 + Math.random() * 1.6; o.heading = s.scare > 0.2 ? s.way + r() * 1.6 : Math.random() * 6.28; }
    else { o.heading = Math.atan2(o.x - s.x, o.z - s.z) + r() * 1.4; o.speed = 3 + Math.random() * 2; }
    this.strays.push(o);
  }

  update(dt: number, zombies: readonly Zombie[], player: { x: number; z: number }): void {
    const alive = new Set<number>();
    for (const z of zombies) {
      if (z.kind !== 'roaches') continue;
      alive.add(z.id);
      let s = this.swarms.get(z.id);
      if (!s) {
        const born = z.state === 'thrown';
        s = { x: z.x, z: z.z, scare: 0, way: 0, roaches: Array.from({ length: EACH }, () => {
          const o = this.slot({ x: 0, y: 0, z: 0, vy: 0, heading: Math.random() * 6.28, speed: 0, size: 0.72 + Math.random() ** 2 * 0.65, tone: 0.55 + Math.random() * 0.8, gait: Math.random() * 6, ox: 0, oz: 0, wait: 0, late: 0, age: 0, roll: 0 });
          if (born) { o.x = z.x + r() * 0.9; o.z = z.z - 0.75 + r() * 0.5; o.y = 0.2 + Math.random() * 0.35; o.vy = 0.8 * Math.random(); o.heading = r() * 2.4; o.speed = 2; o.late = Math.random() * 0.7; }
          else { o.x = z.x + o.ox; o.z = z.z + o.oz; }
          return o;
        }) };
        this.swarms.set(z.id, s);
      }
      s.x = z.x; s.z = z.z; s.scare *= Math.exp(-3 * dt);
      const left = Math.max(1, Math.ceil(EACH * clamp(z.health / ZOMBIES.roaches.health, 0, 1)));
      while (s.roaches.length > left) this.lose(s.roaches.splice(Math.floor(Math.random() * s.roaches.length), 1)[0], s, true);
      const cold = z.ailing.active.ice ? 0.25 : z.ailing.active.electric ? 0 : 1;
      for (const o of s.roaches) this.run(o, s, dt, cold, player);
    }
    for (const id of this.swarms.keys()) if (!alive.has(id)) this.swarms.delete(id);
    this.strays = this.strays.filter((o) => this.stray(o, dt));

    let n = 0;
    const draw = (o: Roach, tint?: Zombie) => {
      if (n >= MOST || o.late > 0) return;
      const { dummy: d } = this, over = o.end === 'dead' ? Math.min(1, o.roll) : 0, gone = o.end === 'flees' ? clamp((FLEE - o.age) * 3, 0, 1) : o.end === 'dead' ? clamp(LIE - o.age, 0, 1) : 1, k = o.size * gone;
      d.position.set(o.x, this.floor(o.x, o.z) + o.y + over * 0.026 * k, o.z);
      // It runs up whatever it cannot run round.
      d.rotation.set(o.end ? 0 : -clamp(o.y * 6, 0, 1.3), o.heading, over * Math.PI * (o.tone > 0.95 ? 1 : 0.86));
      d.scale.setScalar(k); d.updateMatrix();
      this.mesh.setMatrixAt(n, d.matrix);
      this.color.setScalar(o.tone);
      const a = tint?.ailing.active;
      if (a?.ice) this.color.setRGB(2.4, 5, 9).multiplyScalar(o.tone); else if (a?.acid) this.color.setRGB(1, 2.6, 0.8); else if (a?.fire) this.color.setRGB(3.4, 1.2, 0.5);
      this.mesh.setColorAt(n, this.color);
      this.gait.array[n++] = o.gait;
    };
    // The living come first, should there ever be too many.
    for (const z of zombies) if (z.kind === 'roaches') for (const o of this.swarms.get(z.id)!.roaches) draw(o, z);
    for (const o of this.strays) draw(o);
    this.mesh.count = n; this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = this.gait.needsUpdate = this.mesh.instanceColor!.needsUpdate = n > 0;
  }

  /** A new place in the swarm, denser towards the middle. */
  private slot(o: Roach): Roach {
    const a = Math.random() * 6.28, d = Math.random() ** 0.7 * (Math.random() < 0.12 ? 1.25 : 0.82);
    o.ox = Math.sin(a) * d; o.oz = Math.cos(a) * d; o.wait = 0.25 + Math.random() * 0.9;
    return o;
  }

  private run(o: Roach, s: Swarm, dt: number, warm: number, player: { x: number; z: number }): void {
    if (o.late > 0) { o.late -= dt; return; }
    if ((o.wait -= dt * (1 + s.scare * 3)) < 0) this.slot(o);
    const spread = 1 + s.scare * 0.9, dx = s.x + o.ox * spread - o.x, dz = s.z + o.oz * spread - o.z, d = Math.hypot(dx, dz);
    // In dashes, with a stop now and then. The farther behind, the faster.
    const want = d < 0.1 ? 0 : Math.min(6.5, 1.4 + d * 4.5) * warm;
    o.speed += (want - o.speed) * (1 - Math.exp(-14 * dt));
    if (d > 0.1) o.heading += clamp(turn(Math.atan2(dx, dz) + Math.sin(o.gait * 0.21) * 0.5 - o.heading), -13 * dt, 13 * dt);
    this.step(o, dt);
    o.gait += dt * (6 + o.speed * 24) * Math.max(0.1, warm);
    // Up his boots and legs.
    const near = Math.hypot(o.x - player.x, o.z - player.z), up = near < 0.3 ? (0.3 - near) * 3.4 * Math.min(1, o.tone) : 0;
    if (up > o.y) { o.y += (up - o.y) * (1 - Math.exp(-9 * dt)); o.vy = 0; } else if (o.y > 0) { o.vy -= 9 * dt; o.y = Math.max(up, o.y + o.vy * dt); } else o.vy = 0;
  }

  private step(o: Roach, dt: number): void { o.x += Math.sin(o.heading) * o.speed * dt; o.z += Math.cos(o.heading) * o.speed * dt; }

  private stray(o: Roach, dt: number): boolean {
    o.age += dt;
    if (o.end === 'flees') { o.heading += r() * 14 * dt; this.step(o, dt); o.gait += dt * 90; o.y = Math.max(0, o.y - 2 * dt); return o.age < FLEE; }
    if (o.y > 0 || o.vy > 0) { o.vy -= 9 * dt; o.y = Math.max(0, o.y + o.vy * dt); this.step(o, dt); if (o.y <= 0) o.vy = 0; }
    o.roll += dt * 5;
    // On their backs they go on kicking for a while.
    o.gait += dt * 40 * Math.exp(-o.age * 0.45);
    return o.age < LIE;
  }
}

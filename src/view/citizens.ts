import * as THREE from 'three';
import { BIKE, Carried, makeBag, makeBentBike, makeBike, makeBriefcase, makeBurntCart, makeCart, makeShield, type Bike, type Cart } from '../assets/citygear';
import type { Person } from '../assets/people';
import { CART, COURIER, HUG, SHIELD, type ZombieDef, type ZombieId } from '../data/zombies';
import { clamp, lerp } from '../sim/math';
import type { Zombie } from '../sim/world';
import { legTo } from './attendant';
import { armAt, armTo, chestOf, head, spine } from './motion';

/** How the dead of the city center move, on top of the shambling and running that every zombie does, and the things they ride, push and carry. */
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), hipsTurn = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), pole = new THREE.Vector3(), foot = new THREE.Vector3(), v1 = new THREE.Vector3();
const SIDES = [['L', 1], ['R', -1]] as const;
type J = Parameters<Person['turn']>[0];
const turned = (x: number, y = 0, z = 0) => q1.setFromEuler(e1.set(x, y, z));

/** Turns a joint toward `x`, `y`, `z`, measured from a standing body, by the share `k`. */
function mix(p: Person, j: J, k: number, x: number, y = 0, z = 0): void {
  const bone = p.bones[j];
  q2.copy(bone.quaternion);
  p.turn(j, turned(x, y, z));
  bone.quaternion.slerp(q2, 1 - clamp(k, 0, 1));
}
/** Tips a whole body about its middle, which ends up `high` metres above (`x`, `z`) and `ahead` of it. */
function tip(root: THREE.Object3D, x: number, y: number, z: number, heading: number, pitch: number, roll = 0, middle = 0.95): void {
  root.rotation.set(pitch, heading, roll, 'YXZ');
  root.position.set(0, -middle * root.scale.y, 0).applyEuler(root.rotation);
  root.position.x += x; root.position.y += y; root.position.z += z;
}

/** Which of the recorded ways to move suits them. */
export const GAIT: Partial<Record<ZombieId, ZombieId>> = { courier: 'runner', riot: 'walker', mascot: 'brute', jumper: 'walker', vendor: 'walker' };

/** Things that were dropped, thrown or blown about, and stay in the street. */
interface Loose { o: THREE.Object3D; vx: number; vy: number; vz: number; spin: THREE.Vector3; lie: THREE.Euler; low: number; age: number; settle: number }
export class Litter {
  private list: Loose[] = [];
  constructor(readonly scene: THREE.Object3D, private readonly floor: (x: number, z: number) => number) {}
  /** It flies off from where it is, and comes to rest turned to `lie`, `low` metres above the ground. */
  drop(o: THREE.Object3D, vx: number, vy: number, vz: number, lie: [number, number, number], low: number, settle = 0.5): void {
    o.updateWorldMatrix(true, false);
    const m = o.matrixWorld.clone();
    o.removeFromParent(); this.scene.add(o);
    m.decompose(o.position, o.quaternion, o.scale); o.rotation.reorder('YXZ');
    this.list.push({ o, vx, vy, vz, spin: new THREE.Vector3(), lie: new THREE.Euler(...lie, 'YXZ'), low, age: 0, settle });
    if (this.list.length > 14) this.list.shift()!.o.removeFromParent();
  }
  update(dt: number): void {
    for (const l of this.list) {
      if (l.age > 4) continue;
      l.age += dt;
      const { o } = l, ground = this.floor(o.position.x, o.position.z) + l.low, down = o.position.y <= ground + 0.01 && l.vy <= 0;
      l.vy -= 13 * dt;
      o.position.x += l.vx * dt; o.position.y += l.vy * dt; o.position.z += l.vz * dt;
      if (o.position.y < ground) { o.position.y = ground; l.vy = l.vy < -2.5 ? -l.vy * 0.28 : 0; }
      if (down) { const slow = Math.exp(-4.5 * dt); l.vx *= slow; l.vz *= slow; }
      o.quaternion.slerp(q1.setFromEuler(l.lie), 1 - Math.exp((-dt * 3.2) / l.settle));
    }
  }
  clear(): void { for (const l of this.list) l.o.removeFromParent(); this.list = []; }
}

/** What the city's dead ask of the scene. `y` is above the floor. */
/** How the courier lies on his back: height of his hips, and how far he leans back. */
const PROPPED = { y: 0.18, back: 1.48 };

export interface CityHooks {
  litter: Litter;
  floor(x: number, z: number): number;
  /** Metres from there to the player. */
  gap(x: number, z: number): number;
  /** Flame out of the cart's tank. */
  jet(x: number, y: number, z: number, heading: number, share: number): void;
  /** Sparks and grit where metal scrapes the street. */
  scrape(x: number, z: number): void;
}

let blot: THREE.Texture | undefined;
/** The dark spot under somebody who comes down from a roof. */
function shadeOf(scene: THREE.Object3D): THREE.Mesh {
  if (!blot) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.55, 'rgba(0,0,0,.8)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    blot = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blot, transparent: true, depthWrite: false }));
  scene.add(m);
  return m;
}

const OWN: ReadonlySet<ZombieId> = new Set<ZombieId>(['courier', 'riot', 'mascot', 'jumper', 'vendor']);
/** Whether this one needs a Citizen on top of its body. */
export const isCitizen = (z: Zombie, crew?: string): boolean => OWN.has(z.kind) || (crew === 'city' && z.kind === 'walker' && z.id % 5 < 3);

export class Citizen {
  private readonly kind: ZombieId;
  private bike?: Bike;
  private shield?: THREE.Group;
  private cart?: Cart;
  private rolled = 0;
  private bank = 0;
  private was = 0;
  private tipped = false;
  /** Seconds in the state it is in. */
  private since = 0;
  private state: Zombie['state'] | '' = '';
  private readonly guard = { x: 0.06, y: 1.12, z: 0.42, pitch: 0, yaw: 0, roll: 0, low: 0 };
  /** Lies where it fell until it first gets going. */
  private landed = false;
  private push = 0;
  private flail = 0;
  /** What the root was moved by, so that it can be put back while the body is not posed. */
  private readonly offset = new THREE.Vector3();
  private readonly tilt = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(readonly root: THREE.Object3D, private readonly p: Person, z: Zombie, private readonly hooks: CityHooks) {
    this.kind = z.kind; this.was = z.heading;
    const s = 1 / root.scale.y;
    if (z.riding) { this.bike = makeBike(); this.bike.group.scale.setScalar(s); root.add(this.bike.group); }
    if (z.kind === 'riot') { this.shield = makeShield(); this.shield.scale.setScalar(s); root.add(this.shield); }
    if (z.cart !== undefined) { this.cart = makeCart(); this.cart.group.scale.setScalar(s); root.add(this.cart.group); }
    if (z.kind === 'walker') {
      const pick = z.id % 5, hand = (S: 'L' | 'R', o: THREE.Object3D, long: number) => root.add(new Carried(o, p.bones[`grip${S}`], root, long, () => hooks.floor(root.position.x, root.position.z)));
      if (pick === 0) hand('R', makeBriefcase(), 0.36);
      else { hand('L', makeBag((1 + (z.id % 3)) as 1 | 2 | 3), 0.5); if (pick === 2) hand('R', makeBag((1 + ((z.id + 1) % 3)) as 1 | 2 | 3), 0.5); }
    }
    root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  }

  /** Whether it is on the ground in its own way, not knocked over like the others. */
  lies(z: Zombie): boolean { return this.kind === 'jumper' && (!!z.fall || !!z.crawls || this.landed || this.state === ''); }

  /** Goes after ZombieBody.pose, which has the root back at its spot. */
  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { root } = this;
    if (z.state !== this.state) { this.since = 0; this.state = z.state; } else this.since += dt;
    const x = root.position.x, y = root.position.y, zz = root.position.z;
    if (this.kind === 'courier') this.courier(dt, z, moved, time);
    else if (this.kind === 'riot') this.riot(dt, z, def, time);
    else if (this.kind === 'mascot') this.mascot(dt, z, def, time);
    else if (this.kind === 'jumper') this.jumper(z, moved, time);
    else if (this.kind === 'vendor') this.vendor(dt, z, def, time);
    this.offset.set(root.position.x - x, root.position.y - y, root.position.z - zz);
    this.tilt.copy(root.rotation);
  }
  /** For frames in which the body keeps the pose it has. */
  hold(): void { this.root.position.add(this.offset); this.root.rotation.set(this.tilt.x, this.root.rotation.y, this.tilt.z, 'YXZ'); }

  // ---- the courier

  private ride(z: Zombie, time: number, stand: number, reach: number): void {
    const { p, root } = this, bike = this.bike!, s = root.scale.y, spin = this.rolled / 5.2 * Math.PI * 2, rock = Math.sin(spin) * stand;
    bike.crank.rotation.x = spin;
    for (const w of bike.wheels) w.rotation.x = this.rolled / BIKE.wheel;
    bike.group.rotation.z = -rock * 0.12;
    bike.bars.rotation.y = clamp(this.bank * 0.35, -0.4, 0.4) + Math.sin(time * 7 + z.id) * 0.03;
    root.rotation.z = -this.bank * 0.42;
    // Off the saddle and over the bars in a sprint.
    p.bones.hips.position.set(rock * 0.05, (BIKE.saddle.y + 0.07 + stand * 0.09) / s, (BIKE.saddle.z + 0.02 + stand * 0.17) / s);
    p.turn('hips', hipsTurn.copy(turned(0.55 + stand * 0.12, 0, rock * 0.08)));
    spine(p, 0.42 + stand * 0.1, 0, -rock * 0.1);
    head(p, -0.85, Math.sin(time * 1.7 + z.id) * 0.12, Math.sin(time * 2.3 + z.id * 2) * 0.22);
    for (const [S, m] of SIDES) {
      const a = spin + (m > 0 ? 0 : Math.PI);
      foot.set(m * 0.115, BIKE.crank.y + Math.cos(a) * BIKE.crank.long + 0.09, BIKE.crank.z + Math.sin(a) * BIKE.crank.long - 0.06).divideScalar(s);
      legTo(p as never, S, hipsTurn, foot, m * 0.12, 0.25 + Math.sin(a) * 0.2, 0, 0);
    }
    root.updateMatrixWorld(true); chestOf(p);
    for (const [S, m] of SIDES) {
      const yaw = bike.bars.rotation.y;
      at.set(m * BIKE.grips.x, BIKE.head.y + BIKE.grips.y + 0.045, BIKE.head.z + BIKE.grips.z - 0.14);
      at.x += Math.sin(yaw) * 0.05; at.z -= m * Math.sin(yaw) * BIKE.grips.x; at.divideScalar(s);
      if (m > 0 && reach > 0) at.lerp(v1.set(0.28, 1.55 + Math.sin(time * 17) * 0.05, 0.95), reach); // Claws at them as he comes.
      armTo(p, S, at, pole.set(m * 0.8, -0.5, -0.3), turned(-1.2 - (m > 0 ? reach * 0.4 : 0), 0, m * 0.25), m > 0 ? lerp(1.2, 0.3, reach) : 1.2);
    }
  }

  private courier(dt: number, z: Zombie, moved: number, time: number): void {
    const { root, p } = this, going = z.heading - this.was;
    this.was = z.heading; this.rolled += moved;
    this.bank += (clamp(Math.atan2(Math.sin(going), Math.cos(going)) / Math.max(dt, 0.005) / 1.6, -1, 1) - this.bank) * (1 - Math.exp(-6 * dt));
    if (z.state === 'crash') {
      if (this.bike) this.leave(z, 1);
      // Over the handlebars, once round, and along the street on his back.
      const k = 1 - clamp(z.timer / COURIER.crash, 0, 1), air = clamp(k / 0.62, 0, 1);
      tip(root, z.x, lerp(1.1, PROPPED.y, air) + Math.sin(air * Math.PI) * 0.75, z.z, z.heading, lerp(0.7, Math.PI * 2 - PROPPED.back, smooth(air) * 0.35 + air * 0.65), Math.sin(air * Math.PI) * 0.4);
      const tuck = Math.sin(air * Math.PI), slap = over(k, 0.58, 0.66);
      for (const [S, m] of SIDES) {
        mix(p, `thigh${S}`, 1, -1.0 * tuck - 0.25 * slap + (m > 0 ? 0.35 : -0.2) * Math.sin(k * 19), 0, m * 0.3); mix(p, `calf${S}`, 1, 1.1 * tuck + 0.4 + 0.3 * Math.sin(k * 23 + m));
        armAt(p, S, lerp(2.4, 1.2, k) + Math.sin(k * 21 + m) * 0.5, 0.7 + slap * 0.5, 0.4, 0, 0.2);
      }
      spine(p, 0.35 * tuck - 0.15 * slap, 0, 0); head(p, 0.4 * tuck - 0.4 * slap, 0, 0);
      if (k > 0.6 && k < 0.95) this.hooks.scrape(z.x, z.z);
      return;
    }
    if (z.state === 'stunned') {
      const fell = clamp(this.since / 0.35, 0, 1);
      if (this.bike) { // Stiff with current he goes over sideways, still in the saddle.
        this.tipped = true; this.ride(z, time, 0, 0);
        root.rotation.z = fell * fell * 1.45;
        if (fell < 1) return;
        this.leave(z, 0);
      }
      const up = clamp(1 - z.timer / 0.7, 0, 1), flat = 1 - smooth(up), shake = Math.sin(time * 41) * (this.tipped ? 0.06 : 0.02) * flat;
      tip(root, z.x, lerp(0.95 * root.scale.y, PROPPED.y, flat ** 1.1), z.z, z.heading, -PROPPED.back * flat, shake);
      const curl = Math.sin(clamp(up, 0, 1) * Math.PI), kick = Math.sin(time * 6 + z.id) * 0.12 * flat;
      spine(p, curl * 0.8 + 0.1, 0, shake * 2); head(p, 0.2 * flat + curl * 0.4, Math.sin(time * 3.1) * 0.5 * flat, 0.2 * flat);
      for (const [S, m] of SIDES) {
        const k = Math.max(flat, curl);
        mix(p, `thigh${S}`, k, -(m > 0 ? 0.75 : 0.15) * flat - curl * 1.0 + kick * m, 0, m * 0.22); mix(p, `calf${S}`, k, (m > 0 ? 1.15 : 0.3) * flat + curl * 1.1); mix(p, `foot${S}`, k, 0.3 * flat);
        armAt(p, S, (m > 0 ? 0.9 : 0.35) * flat + curl * 0.3 + kick * 2, 0.75 * flat + 0.15, 0.5 + 0.5 * flat, 0.2, 0.7);
      }
      return;
    }
    if (!z.riding) { if (this.bike) this.leave(z, 0); return; }
    this.push += ((z.state === 'charge' ? 1 : 0) - this.push) * (1 - Math.exp(-7 * dt));
    this.flail += ((z.state === 'windup' || z.state === 'charge' ? 1 : 0) - this.flail) * (1 - Math.exp(-9 * dt));
    this.ride(z, time, this.push, z.state === 'charge' ? this.flail : 0);
  }
  /** Leaves the bike behind, bent when it hit something. */
  private leave(z: Zombie, force: number): void {
    const bike = this.bike!, sin = Math.sin(z.heading), cos = Math.cos(z.heading);
    this.bike = undefined;
    if (force) {
      const bent = makeBentBike();
      bent.position.set(this.root.position.x, this.root.position.y + 0.25, this.root.position.z); bent.rotation.set(0.5, z.heading, 0.9, 'YXZ');
      bike.group.removeFromParent();
      this.hooks.litter.drop(bent, sin * 3.2 + cos * 0.8, 2.4, cos * 3.2 - sin * 0.8, [0, z.heading + 1.1, 0], 0.02, 0.45);
    } else this.hooks.litter.drop(bike.group, sin * 0.7, 0, cos * 0.7, [0, z.heading + 0.2, 1.42], 0.1, 0.3);
  }

  // ---- the riot cop

  private riot(dt: number, z: Zombie, def: ZombieDef, time: number): void {
    const { p, root, guard: g } = this, s = root.scale.y, shocked = !!z.ailing.active.electric, open = z.open ?? 0, blasted = open > SHIELD.missed;
    let to = { x: 0.08, y: 1.10 + Math.sin(time * 1.9 + z.id) * 0.015, z: 0.46, pitch: -0.04, yaw: 0, roll: Math.sin(time * 1.3 + z.id) * 0.03, low: 0.07 }, quick = 9, twist = 0.22, lean = 0.12;
    if (z.state === 'idle') to = { ...to, x: 0.3, y: 0.86, z: 0.24, yaw: 0.75, low: 0 };
    if (z.state === 'windup') { // Drawn back and up over the shoulder, which bares him.
      const k = smooth(1 - z.timer / def.windup);
      to = { x: lerp(0.08, 0.52, k), y: lerp(1.1, 1.34, k), z: lerp(0.46, 0.02, k), pitch: -0.35 * k, yaw: 1.0 * k, roll: -0.35 * k, low: 0.12 * k }; quick = 24; twist = 0.22 + 0.75 * k; lean = -0.1 * k;
    } else if (z.state === 'recover' && this.since < 0.3) { to = { x: -0.02, y: 1.18, z: 0.80, pitch: 0.12, yaw: -0.25, roll: 0, low: 0.16 }; quick = 30; twist = -0.5; lean = 0.55; }
    else if (shocked || z.ailing.active.ice || open > 0) { to = { x: 0.62, y: blasted ? 0.72 : 0.82, z: blasted ? -0.1 : 0.2, pitch: 0.5, yaw: 1.35, roll: 0.35, low: 0.05 }; quick = 12; twist = 0.55; lean = blasted ? -0.28 : 0.3; }
    const e = 1 - Math.exp(-quick * dt);
    for (const k of Object.keys(to) as (keyof typeof to)[]) g[k] += (to[k] - g[k]) * e;
    this.push += (twist - this.push) * e; this.flail += (lean - this.flail) * e;
    const jerk = shocked ? Math.sin(time * 47) * 0.05 : 0;
    // He crouches behind it, one shoulder first.
    p.bones.hips.position.y -= g.low;
    for (const [S, m] of SIDES) { p.bones[`thigh${S}`].rotateX(-g.low * 2.6); p.bones[`calf${S}`].rotateX(g.low * 4.6); p.bones[`foot${S}`].rotateX(-g.low * 1.9); void m; }
    spine(p, this.flail + jerk, -this.push, 0); head(p, -this.flail * 0.8 + 0.1, this.push * 0.8, Math.sin(time * 1.1 + z.id) * 0.12);
    const sh = this.shield!;
    sh.position.set(g.x + jerk, g.y, g.z).divideScalar(s); sh.rotation.set(g.pitch, g.yaw, g.roll + jerk * 2, 'YXZ');
    root.updateMatrixWorld(true); chestOf(p);
    at.set(g.x, g.y, g.z - 0.02).divideScalar(s);
    armTo(p, 'L', at, pole.set(0.8, -0.8, -0.3), q2.setFromEuler(e1.set(-1.35 + g.pitch, g.yaw, 0.6)), 1.4);
    if (z.state !== 'windup' && z.state !== 'recover' && z.state !== 'idle') { at.set(-0.26, 1.02 + Math.sin(time * 2.7 + z.id) * 0.04, 0.34); armTo(p, 'R', at, pole.set(-0.8, -0.6, -0.4), turned(-1.1, 0.2, 0), 0.9); }
  }

  // ---- the mascot

  private mascot(dt: number, z: Zombie, def: ZombieDef, time: number): void {
    const { p, root } = this, burns = !!z.ailing.active.fire && z.state === 'chase', t = time + z.id, hug = z.state === 'hug';
    this.flail += ((burns ? 1 : 0) - this.flail) * (1 - Math.exp(-8 * dt));
    this.push += ((z.state === 'windup' ? 1 : hug ? 1 : 0) - this.push) * (1 - Math.exp(-(hug ? 20 : 8) * dt));
    // The big head wobbles a moment after the body.
    const wob = Math.sin(t * 5.1) * 0.13, k = this.push, f = this.flail;
    p.bones.head.rotateZ(wob); p.bones.head.rotateX(Math.sin(t * 6.3) * 0.06);
    root.rotation.z = Math.sin(t * 4.2) * 0.05 * (1 - k) + Math.sin(time * 19) * 0.10 * f;
    if (f > 0.02) {
      for (const [S, m] of SIDES) { mix(p, `clav${S}`, f, 0, 0, m * 0.15); mix(p, `arm${S}`, f, -2.4 + Math.sin(time * 23 + m * 1.4) * 0.6, 0, m * (0.6 + Math.sin(time * 17 + m) * 0.45)); mix(p, `fore${S}`, f, -0.7 + Math.sin(time * 27 + m * 2) * 0.6); }
      p.bones.chest.rotateY(Math.sin(time * 14) * 0.35 * f); p.bones.head.rotateX(-0.45 * f);
    }
    if (k > 0.02) {
      const shut = hug ? over(this.since, 0, 0.13) : 0, squeeze = hug ? Math.max(0, Math.sin((this.since / HUG.every) * Math.PI * 2)) * shut : 0, rock = hug ? Math.sin(this.since * 7) * 0.09 : 0;
      mix(p, 'spine', k, lerp(-0.18, 0.24, shut) + squeeze * 0.08, rock, rock); mix(p, 'chest', k, lerp(-0.2, 0.22, shut) + squeeze * 0.08, rock, rock);
      mix(p, 'neck', k, lerp(-0.1, 0.1, shut)); mix(p, 'head', k, lerp(-0.1, 0.25, shut), rock * 3, 0.3 * shut + rock * 2);
      root.updateMatrixWorld(true); chestOf(p);
      for (const [S, m] of SIDES) {
        // Wide open first, for everybody to see, then wrapped round and crossed behind the back.
        at.set(m * lerp(0.86, 0.06, shut), lerp(1.62, m > 0 ? 1.18 : 1.02, shut), lerp(0.30, 0.74 - squeeze * 0.08, shut)).divideScalar(1);
        const b = [`clav${S}`, `arm${S}`, `fore${S}`, `hand${S}`, `grip${S}`] as J[], had = b.map((j) => p.bones[j].quaternion.clone());
        armTo(p, S, at, pole.set(m, lerp(-0.4, 0.05, shut), lerp(-0.4, 0.2, shut)), turned(-1.4, m * lerp(0.5, -1.4, shut), 0), lerp(0.1, 0.9, shut));
        b.forEach((j, i) => p.bones[j].quaternion.slerp(had[i], 1 - k));
      }
      if (hug) { const near = Math.max(0, this.hooks.gap(z.x, z.z) - 0.46) * shut; root.position.x += Math.sin(z.heading) * near; root.position.z += Math.cos(z.heading) * near; root.rotation.x = 0.05 * shut; }
    }
    void def;
  }

  // ---- those who fall off buildings

  private jumper(z: Zombie, moved: number, time: number): void {
    const { p, root } = this, t = time + z.id * 1.3, base = root.position.y;
    if (z.fall) {
      this.landed = true;
      const shade = (this.shade ??= shadeOf(this.hooks.litter.scene)), near = z.fall.t / z.fall.seconds;
      shade.position.set(z.x, base + 0.04, z.z); shade.scale.setScalar(lerp(3.4, 1.5, near)); (shade.material as THREE.Material).opacity = lerp(0.25, 0.9, near);
      const k = clamp(z.fall.t / z.fall.seconds, 0, 1), y = z.fall.high * (1 - k * k);
      tip(root, z.x, base + y + lerp(0.95, 0.35, k), z.z, z.heading, lerp(0.15, 1.35, smooth(k)), Math.sin(t * 5) * 0.15);
      for (const [S, m] of SIDES) {
        const w = time * 15 + (m > 0 ? 0 : 2.1);
        armAt(p, S, 1.9 + Math.sin(w) * 0.9, 0.9 + Math.cos(w) * 0.4, 0.4, 0, 0.1);
        mix(p, `thigh${S}`, 1, -0.3 + Math.sin(w * 0.8) * 0.6, 0, m * 0.25); mix(p, `calf${S}`, 1, 0.7 + Math.cos(w * 0.8) * 0.5); mix(p, `foot${S}`, 1, 0.5);
      }
      spine(p, -0.35, Math.sin(t * 6) * 0.25, 0); head(p, -0.5, 0, Math.sin(t * 9) * 0.2);
      return;
    }
    this.clearShade();
    if (z.state !== 'down' && !z.crawls) { this.landed = false; return; }
    if (z.state === 'down' && !this.landed && !z.crawls) return;
    const up = z.crawls || z.state !== 'down' ? 0 : over(1 - z.timer, 0.3, 1), flat = 1 - up, crawl = z.crawls && z.state !== 'down';
    this.rolled += moved;
    if (crawl) {
      this.landed = false;
      // Belly down, legs dead behind, one arm after the other.
      const w = (this.rolled / 0.8) * Math.PI * 2, rush = z.state === 'windup' ? 1 : 0;
      tip(root, z.x, base + 0.17 + Math.abs(Math.sin(w)) * 0.03, z.z, z.heading, 1.5, Math.sin(w) * 0.12, 0.95);
      spine(p, -0.55 - rush * 0.25, Math.sin(w) * 0.25, Math.sin(w) * 0.12); head(p, -0.75, 0, Math.sin(t * 1.4) * 0.3);
      for (const [S, m] of SIDES) {
        const a = Math.sin(w + (m > 0 ? 0 : Math.PI)), out = 0.5 + 0.5 * a;
        armAt(p, S, lerp(1.35, 2.75, rush ? 1 : out), 0.35, lerp(1.5, 0.2, rush ? 1 : out), -0.4, lerp(1.2, 0.2, out));
      }
      const drag = Math.sin(w) * 0.05;
      mix(p, 'thighL', 1, 0.12 + drag, 0, 0.12); mix(p, 'calfL', 1, 0.05); mix(p, 'footL', 1, 1.0);
      mix(p, 'thighR', 1, 0.05 - drag, 0.5, -0.45); mix(p, 'calfR', 1, 0.7, 0, 0.9); mix(p, 'footR', 1, 0.6, 1.1, 0); // This one points where no knee should.
      return;
    }
    // Flat on his face, then up on his hands, then up.
    const hit = Math.exp(-this.since * 9), hands = Math.sin(clamp(up, 0, 1) * Math.PI), twitch = Math.sin(time * 13 + z.id) * 0.05 * flat;
    tip(root, z.x, base + lerp(0.93 * root.scale.y, 0.15, flat ** 1.8) + hit * Math.abs(Math.sin(this.since * 22)) * 0.12, z.z, z.heading, 1.52 * flat, twitch);
    spine(p, -0.1 * flat - hands * 0.3, 0.2 * flat, 0); head(p, -0.2 * flat - hands * 0.5, 0.9 * flat, 0);
    for (const [S, m] of SIDES) {
      const k = Math.max(flat, hands);
      armAt(p, S, (m > 0 ? 2.3 : 0.9) * flat + hands * 0.9, 0.9 * flat, 0.7 * flat + hands * 0.7, 0, 0.4);
      mix(p, `thigh${S}`, k, (m > 0 ? 0.1 : -0.5) * flat - hands * (m > 0 ? 1.3 : 0.5), 0, m * 0.4 * flat); mix(p, `calf${S}`, k, (m > 0 ? 0.2 : 1.2) * flat + hands * (m > 0 ? 1.4 : 0.8)); mix(p, `foot${S}`, k, 0.8 * flat);
    }
  }

  // ---- the hot dog vendor

  private vendor(dt: number, z: Zombie, def: ZombieDef, time: number): void {
    const { p, root } = this, s = root.scale.y;
    if (z.cart === undefined) { if (this.cart) this.wreck(z, true); return; }
    const cart = this.cart;
    if (!cart) return;
    const charge = z.state === 'charge', wind = z.state === 'windup' ? smooth(1 - z.timer / def.windup) : 0, e = 1 - Math.exp(-(charge ? 25 : 10) * dt), going = clamp(this.speed(z, dt), 0, 7);
    this.push += ((charge ? 0.12 : -cart.back * wind) - this.push) * e; this.flail += ((charge ? 0.55 : 0.2 - 0.3 * wind) - this.flail) * e;
    const rattle = Math.sin(time * 31 + z.id) * 0.012 * Math.min(1.6, going / 2), g = cart.group;
    g.position.set(0, Math.abs(rattle) * 0.7, CART.ahead - cart.near + this.push).divideScalar(s); g.rotation.set(-0.12 * wind + rattle * 0.6, 0, rattle * 0.8);
    if (cart.wheels) { for (const w of cart.wheels) w.rotation.x += (going * dt) / 0.265; cart.umbrella.rotation.set(Math.abs(rattle) * 4, 0, rattle * 3); } else { cart.umbrella.rotation.z = -0.09 + Math.sin(time * 2.7 + z.id) * 0.03 + rattle * 3; cart.umbrella.rotation.x = (charge ? -0.14 : 0) + rattle * 2; }
    spine(p, this.flail + cart.lean, 0, Math.sin(time * 2.2) * 0.04); head(p, -(this.flail + cart.lean) * 0.7, Math.sin(time * 1.4 + z.id) * 0.2, Math.sin(time * 1.1) * 0.2);
    root.updateMatrixWorld(true); chestOf(p);
    for (const [S, m] of SIDES) { at.set(m * cart.grips.x, cart.grips.y, CART.ahead - cart.near + this.push + cart.grips.z).divideScalar(s); armTo(p, S, at, pole.set(m * 0.9, -0.6, -0.5), turned(-1.2, 0, 0), 1.4); }
    if (z.cart < 0.5) { cart.tank.getWorldPosition(v1); const sin = Math.sin(z.heading), cos = Math.cos(z.heading); this.hooks.jet(z.x + sin * (CART.ahead + 0.9) + cos * 0.2, 0.75, z.z + cos * (CART.ahead + 0.9) - sin * 0.2, z.heading + 0.5, 1 - z.cart * 2); }
  }
  private lastX = NaN;
  private lastZ = 0;
  private speed(z: Zombie, dt: number): number { const v = Number.isNaN(this.lastX) || dt <= 0 ? 0 : Math.hypot(z.x - this.lastX, z.z - this.lastZ) / dt; this.lastX = z.x; this.lastZ = z.z; return v; }
  /** The cart is on its own now: blown to pieces, or on its side without its tank. */
  private wreck(z: { heading: number }, blown: boolean): void {
    const { group, umbrella, tank } = this.cart!, { litter } = this.hooks, h = z.heading, sin = Math.sin(h), cos = Math.cos(h);
    this.cart = undefined;
    if (blown) {
      const burnt = makeBurntCart();
      group.updateWorldMatrix(true, false); burnt.position.setFromMatrixPosition(group.matrixWorld); burnt.rotation.set(-0.3, h, 0.4, 'YXZ');
      litter.drop(umbrella, cos * 3, 9, -sin * 3, [1.95, h + 2, 0.3], 0.55, 1.4);
      group.removeFromParent();
      litter.drop(burnt, sin * 0.5, 3.2, cos * 0.5, [0, h + 0.35, 0], 0, 0.5);
    } else { tank.visible = false; litter.drop(group, cos * 0.9, 1.2, -sin * 0.9, [0, h, -1.5], 0.5, 0.4); }
  }

  private shade?: THREE.Mesh;
  private clearShade(): void { if (this.shade) { this.shade.removeFromParent(); (this.shade.material as THREE.Material).dispose(); this.shade = undefined; } }

  /** His cart goes up. */
  blow(heading: number): void { if (this.cart) this.wreck({ heading }, true); }
  /** It died. What it held stays behind. */
  die(z: { heading: number; push: number }): void {
    const sin = Math.sin(z.heading), cos = Math.cos(z.heading), way = this.root.rotation.y;
    this.clearShade();
    if (this.bike) { const { group } = this.bike; this.bike = undefined; this.hooks.litter.drop(group, Math.sin(way) * 2.5, 0.5, Math.cos(way) * 2.5, [0, way + 0.5, 1.42], 0.1, 0.35); }
    if (this.shield) { const s = this.shield; this.shield = undefined; this.hooks.litter.drop(s, sin * 1.4, 1.8, cos * 1.4, [-1.5, way + 0.7, 0], 0.06, 0.5); }
    if (this.cart) this.wreck({ heading: way }, false);
  }
}

// ---- the player

/** Ridden down: thrown on the back toward `heading`, and up again. `t` runs from 0 to 1. The root stands at the player's feet. */
export function felled(root: THREE.Object3D, p: Person, t: number, heading: number): void {
  const down = over(t, 0, 0.24), up = over(t, 0.55, 1), flat = down * (1 - up), curl = Math.sin(up * Math.PI), hop = Math.sin(clamp(t / 0.24, 0, 1) * Math.PI) * 0.35, away = heading + Math.PI - root.rotation.y, face = root.rotation.y + Math.atan2(Math.sin(away), Math.cos(away)) * over(t, 0, 0.12) * (1 - over(t, 0.8, 1));
  const x = root.position.x, y = root.position.y, z = root.position.z;
  tip(root, x, y + lerp(0.95 * root.scale.y, 0.17, flat ** 1.6) + hop, z, face, -1.52 * flat, Math.sin(t * 9) * 0.06 * flat);
  spine(p, curl * 0.7 - 0.1 * flat, 0, 0); head(p, 0.35 * flat + curl * 0.2, 0, 0);
  for (const [S, m] of SIDES) {
    const k = Math.max(flat, curl), kick = Math.max(0, 1 - t * 3);
    mix(p, `thigh${S}`, k, -(m > 0 ? 0.95 : 0.35) * flat - kick * 0.7 - curl * 0.9, 0, m * 0.2); mix(p, `calf${S}`, k, (m > 0 ? 1.3 : 0.5) * flat + curl); mix(p, `foot${S}`, k, 0.2);
  }
  const arms = ['clavL', 'armL', 'foreL', 'handL'] as J[], had = arms.map((j) => p.bones[j].quaternion.clone());
  armAt(p, 'L', 0.7 + 1.2 * Math.max(0, 1 - t * 4), 1.0, 0.4, 0, 0.3);
  arms.forEach((j, i) => p.bones[j].quaternion.slerp(had[i], 1 - Math.max(flat, curl)));
  root.updateMatrixWorld(true);
}

/** Lets both arms lie where they fell, by `k`. Call after felled(). True while it could not hold a gun. */
export function limp(p: Person, k: number): boolean {
  const arm = ['clavR', 'armR', 'foreR', 'handR', 'clavL', 'armL', 'foreL', 'handL'] as J[], had = arm.map((j) => p.bones[j].quaternion.clone());
  armAt(p, 'R', 0.25, 0.95, 0.55, 0, 0.35); armAt(p, 'L', 0.1, 0.6, 0.8, 0, 0.4);
  arm.forEach((j, i) => p.bones[j].quaternion.slerp(had[i], 1 - k));
  p.root.updateMatrixWorld(true);
  return k > 0.45;
}

/** In the arms of a mascot, who stands toward `toward`: off the ground, arched back, legs kicking. `t` in seconds. */
export function hugged(root: THREE.Object3D, p: Person, t: number, toward: number): void {
  const k = over(t, 0, 0.18), squeeze = Math.max(0, Math.sin((t / HUG.every) * Math.PI * 2)) * k, rel = toward - root.rotation.y, c = Math.cos(rel), s = Math.sin(rel);
  root.rotation.order = 'YXZ';
  root.position.y += 0.2 * k + squeeze * 0.05;
  root.rotation.x += (-0.2 - squeeze * 0.12) * c * k; root.rotation.z += (0.2 + squeeze * 0.12) * s * k + Math.sin(t * 7) * 0.09 * k;
  mix(p, 'neck', k, -0.25 - squeeze * 0.2, 0, Math.sin(t * 13) * 0.15); mix(p, 'head', k, -0.3 - squeeze * 0.3, Math.sin(t * 11) * 0.3);
  for (const [S, m] of SIDES) { const w = Math.sin(t * 17 + (m > 0 ? 0 : Math.PI)); mix(p, `thigh${S}`, k, -0.35 + w * 0.55, 0, m * 0.12); mix(p, `calf${S}`, k, 0.75 - w * 0.45); mix(p, `foot${S}`, k, 0.6); }
  root.updateMatrixWorld(true);
}

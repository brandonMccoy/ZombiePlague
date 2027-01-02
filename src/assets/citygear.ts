import * as THREE from 'three';
import { Kit, textPlane } from './kit';
import { hasModel } from './models';
import { hasThing, makeThing } from './things';

/** What the dead of the city center ride, push and carry. The models come from art/citygear.py, and plain shapes stand in without them. */
const model = (name: string, plain: (k: Kit) => Kit): THREE.Group => (hasModel(name) ? new Kit().model(name) : plain(new Kit())).build();
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0): T => { o.position.set(x, y, z); o.rotation.y = ry; return o; };

/** Metres: a wheel's radius, where both axles, the pedals' axle and the top of the fork are, and the pedals' reach. Same as in art/citygear.py. */
export const BIKE = { wheel: 0.34, rear: -0.5, front: 0.54, crank: { y: 0.28, z: -0.05, long: 0.165 }, head: { y: 0.86, z: 0.345 }, saddle: { y: 0.975, z: -0.27 }, grips: { x: 0.25, y: 0.075, z: 0.05 } } as const;

export interface Bike { group: THREE.Group; bars: THREE.Group; crank: THREE.Group; wheels: [THREE.Group, THREE.Group] }
/** Stands on the ground with its origin between the wheels. */
export function makeBike(): Bike {
  const group = new THREE.Group(), wheel = () => model('citybikewheel1', (k) => k.cyl(BIKE.wheel, BIKE.wheel, 0.03, 0, 0, 0, 0x101010, { rz: Math.PI / 2 }));
  const frame = model('citybike1', (k) => k.box(0.04, 0.04, 0.7, 0, 0.8, 0, 0xd8581a).box(0.04, 0.5, 0.04, 0, 0.55, -0.15, 0xd8581a).box(0.12, 0.04, 0.24, 0, 0.97, -0.27, 0x17181a));
  const bars = new THREE.Group(), rear = at(wheel(), 0, BIKE.wheel, BIKE.rear), front = at(wheel(), 0, BIKE.wheel - BIKE.head.y, BIKE.front - BIKE.head.z);
  bars.add(model('citybikebars1', (k) => k.box(0.6, 0.03, 0.03, 0, 0.075, 0.05, 0x8d9296).box(0.03, 0.55, 0.03, 0, -0.25, 0.1, 0xd8581a)), front);
  const crank = at(model('citybikecrank1', (k) => k.box(0.12, 0.03, 0.03, 0, 0, 0, 0x8d9296)), 0, BIKE.crank.y, BIKE.crank.z);
  at(bars, 0, BIKE.head.y, BIKE.head.z);
  group.add(frame, bars, crank, rear);
  return { group, bars, crank, wheels: [rear, front] };
}
/** What a wall left of it. Lies on the ground. */
export const makeBentBike = (): THREE.Group => model('citybike2', (k) => k.box(0.6, 0.05, 0.05, 0, 0.06, 0, 0xd8581a).cyl(0.34, 0.34, 0.03, 0, 0.05, -0.5, 0x101010).cyl(0.34, 0.3, 0.03, 0, 0.1, 0.6, 0x101010));

const clear = new THREE.MeshPhysicalMaterial({ color: 0x9fb4bc, transparent: true, opacity: 0.2, roughness: 0.18, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
/** A riot shield, its front along +z. The handle is at the origin. */
export function makeShield(): THREE.Group {
  const g = model('riotshield1', (k) => k.box(0.6, 0.56, 0.03, 0, -0.24, 0.1, 0x1b1e24).box(0.6, 0.04, 0.04, 0, 0.53, 0.08, 0x101010));
  const w = 0.3, R = 0.62, pane = new THREE.PlaneGeometry(w * 2 - 0.02, 0.84, 12, 1), p = pane.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const a = p.getX(i) / R; p.setXYZ(i, Math.sin(a) * R, p.getY(i) + 0.1, Math.cos(a) * R - R + 0.1); }
  pane.computeVertexNormals();
  g.add(new THREE.Mesh(pane, clear), at(textPlane('POLICE', 0.13, '#c9c7bd'), 0, -0.22, 0.128));
  return g;
}

export interface Cart { group: THREE.Group; /** What falls off first. */ umbrella: THREE.Object3D; tank: THREE.Object3D; /** Brandon's has no umbrella but a loose lid, and its wheels roll. */ wheels?: THREE.Object3D[]; /** Where his wrists go. */ grips: { x: number; y: number; z: number }; /** Metres it is closer to him, how far he draws it back, and how much more he leans on it. */ near: number; back: number; lean: number }
/** A hot dog cart, long along z, with its middle at the origin. Whoever pushes it stands at -z with the hands at CART_GRIPS. */
export const CART_GRIPS = { x: 0.3, y: 1.0, z: -0.8 } as const;
export function makeCart(tank = true): Cart {
  if (hasThing('hotdogcart')) {
    const group = makeThing('hotdogcart', ['body', 'lid', 'tank', 'wheelL', 'wheelR']), part = (n: string) => group.getObjectByName(n)!, inside = darkness();
    group.add(inside); part('tank').visible = tank;
    return { group, umbrella: part('lid'), tank: part('tank'), wheels: [part('wheelL'), part('wheelR')], grips: { x: 0.3, y: 1.03, z: -0.86 }, near: 0.08, back: 0.06, lean: 0.14 };
  }
  const group = model('hotdogcart1', (k) => k.box(0.95, 0.55, 1.35, 0, 0.72, 0, 0x9a2018).box(1, 0.04, 1.4, 0, 1, 0, 0x8d9296).cyl(0.25, 0.25, 1, 0, 0.25, -0.4, 0x101010, { rz: Math.PI / 2 }));
  const umbrella = at(model('cartumbrella1', (k) => k.cyl(0.05, 1, 0.3, 0, 0.2, 0, 0x9a2018)), 0.4, 2.0, -0.02), gas = model('carttank1', (k) => k.cyl(0.165, 0.165, 0.4, 0, 0.54, 0.84, 0xb8b4a4));
  umbrella.rotation.z = -0.09;
  group.add(umbrella, gas);
  gas.visible = tank;
  for (const m of [-1, 1]) group.add(at(textPlane('HOT DOGS', 0.3, '#f0d890'), m * 0.482, 0.72, 0, (m * Math.PI) / 2));
  group.add(at(textPlane("FRANK'S", 0.2, '#f0d890'), 0, 0.74, 0.672));
  return { group, umbrella, tank: gas, grips: { x: CART_GRIPS.x, y: CART_GRIPS.y + 0.04, z: CART_GRIPS.z - 0.03 }, near: 0, back: 0.34, lean: 0 };
}
/** What shows where its lid and its tank were. */
const darkness = (): THREE.Mesh => { const o = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.66, 1.1), new THREE.MeshStandardMaterial({ color: 0x0b0807, roughness: 1 })); o.position.set(0, 0.66, 0.1); return o; };
export function makeBurntCart(): THREE.Group {
  if (hasThing('hotdogcart')) {
    // One wheel lies beside it, and it has sunk down on that side.
    const g = makeThing('hotdogcart', ['body', 'wheelL', 'wheelR'], true), off = g.getObjectByName('wheelR')!;
    g.add(darkness()); off.position.set(-0.95, 0.12, 0.75); off.rotation.set(0, 0.5, 1.45);
    return g;
  }
  const g = model('hotdogcart2', (k) => k.box(0.95, 0.4, 1.2, 0, 0.4, 0, 0x2a1a14)), lid = at(model('cartumbrella2', (k) => k.cyl(0.05, 1, 0.3, 0, 0.2, 0, 0x5a1410)), -1.3, 0.5, 0.9);
  lid.rotation.set(1.9, 0.6, 0); g.add(lid);
  return g;
}

/** Something that hangs from a hand and swings. It follows the hand by itself, whoever moves the body, and lies down where the hand reaches the ground. */
export class Carried extends THREE.Object3D {
  private readonly hand = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private readonly was = new THREE.Vector3();
  private begun = false;
  private last = 0;
  constructor(what: THREE.Object3D, private readonly from: THREE.Object3D, private readonly body: THREE.Object3D, private readonly long: number, private readonly floor: () => number) { super(); this.add(what); }

  override updateMatrixWorld(): void {
    const { hand, end, was, long } = this;
    hand.setFromMatrixPosition(this.from.matrixWorld);
    const now = performance.now(), steps = Math.min(4, Math.floor((now - this.last) / 8));
    if (!this.begun || end.distanceToSquared(hand) > 4) { end.copy(hand); end.y -= long; was.copy(end); this.begun = true; }
    else for (let i = 0; i < steps; i++) {
      const x = end.x, y = end.y, z = end.z;
      end.x += (x - was.x) * 0.975; end.y += (y - was.y) * 0.975 - 0.0011; end.z += (z - was.z) * 0.975; was.set(x, y, z);
    }
    if (steps > 0) this.last = now;
    const low = this.floor() + 0.06;
    end.y = Math.max(end.y, low);
    down.subVectors(hand, end);
    end.copy(hand).addScaledVector(down.normalize(), -long);
    if (end.y < low) { // Laid along the ground.
      const h = Math.min(long, Math.max(0, hand.y - low)), flat = Math.hypot(down.x, down.z) || 1, w = Math.sqrt(long * long - h * h);
      end.set(hand.x - (down.x / flat) * w, low, hand.z - (down.z / flat) * w); was.lerp(end, 0.5);
      down.subVectors(hand, end).normalize();
    }
    // Its broad side keeps to the side of whoever carries it.
    side.setFromMatrixColumn(this.body.matrixWorld, 0).addScaledVector(down, -down.dot(side)).normalize();
    out.crossVectors(down, side).normalize(); side.crossVectors(out, down);
    this.matrixWorld.makeBasis(out, down, side).setPosition(hand);
    for (const c of this.children) c.updateMatrixWorld(true);
  }
}
const down = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3();

export const makeBag = (n: 1 | 2 | 3): THREE.Group => model(`shoppingbag${n}`, (k) => k.box(0.3, 0.34, 0.12, 0, -0.35, 0, [0xc8c0ac, 0x15161a, 0x9a2050][n - 1]));
export const makeBriefcase = (): THREE.Group => model('briefcase1', (k) => k.box(0.42, 0.3, 0.1, 0, -0.21, 0, 0x2a160c));

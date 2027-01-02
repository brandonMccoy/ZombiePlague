import * as THREE from 'three';
import { BALLOON_COLORS, BARBELL, makeBalloon, makeBarbell, makeKnife, makeShard, makeStilt, makeStirrup, makeString, makeStump } from '../assets/parkgear';
import type { Person } from '../assets/people';
import { DOUBLE, STILTS, STRONGMAN, type ZombieDef, type ZombieId } from '../data/zombies';
import { clamp, lerp } from '../sim/math';
import type { Zombie } from '../sim/world';
import { legTo } from './attendant';
import type { Litter } from './citizens';
import { armAt, armTo, chestFrame, chestOf, head, spine } from './motion';

/** How the dead of the amusement park move, on top of what every zombie does, and the things they lift, throw, walk on and sell. */
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), hipsTurn = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const at = new THREE.Vector3(), pole = new THREE.Vector3(), foot = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), inv = new THREE.Matrix4();
const SIDES = [['L', 1], ['R', -1]] as const;
const DOWN = new THREE.Vector3(0, -1, 0);
type J = Parameters<Person['turn']>[0];
const turned = (x: number, y = 0, z = 0) => q1.setFromEuler(e1.set(x, y, z));
function mix(p: Person, j: J, k: number, x: number, y = 0, z = 0): void {
  const bone = p.bones[j]; q2.copy(bone.quaternion); p.turn(j, turned(x, y, z)); bone.quaternion.slerp(q2, 1 - clamp(k, 0, 1));
}
/** Tips a whole body about its middle, which ends up `y` metres above the ground at (`x`, `z`). */
function tip(root: THREE.Object3D, x: number, y: number, z: number, heading: number, pitch: number, roll = 0, middle = 0.95): void {
  root.rotation.set(pitch, heading, roll, 'YXZ'); root.position.set(0, -middle * root.scale.y, 0).applyEuler(root.rotation);
  root.position.x += x; root.position.y += y; root.position.z += z;
}

export interface CarnyHooks { litter: Litter; /** Height of the floor there. */ floor(x: number, z: number): number }

/** Which of the recorded ways to move suits them. */
export const PARK_GAIT: Partial<Record<ZombieId, ZombieId>> = { strongman: 'brute', clown: 'runner', stilts: 'walker', knives: 'walker', balloons: 'walker', double: 'runner', folded: 'runner' };

const OWN: ReadonlySet<ZombieId> = new Set<ZombieId>(['strongman', 'clown', 'stilts', 'knives', 'balloons', 'double', 'folded']);
/** Whether this one needs a Carny on top of its body: the special ones, whoever rides the carousel, and visitors who still hold a balloon. */
export const isCarny = (z: Zombie, crew?: string): boolean => OWN.has(z.kind) || (crew === 'park' && (z.state === 'rides' || (z.kind === 'walker' && z.id % 5 < 2)));

/** Balloons on strings that all end in one hand. They pull up, sway, and push each other aside. */
class Bunch {
  readonly group = new THREE.Group();
  private readonly list: { o: THREE.Object3D; line: THREE.Line; p: THREE.Vector3; v: THREE.Vector3; rest: THREE.Vector3; long: number }[] = [];
  constructor(n: number, seed: number, long: number, size: number) {
    for (let i = 0; i < n; i++) {
      const o = makeBalloon(BALLOON_COLORS[(i + seed) % BALLOON_COLORS.length]), a = i * 2.4, r = n > 1 ? 0.24 + 0.17 * Math.sqrt(i) : 0; o.scale.setScalar(size * (0.9 + 0.2 * Math.abs(Math.sin(i * 7.7 + seed))));
      const line = makeString(6); this.group.add(o, line);
      this.list.push({ o, line, p: new THREE.Vector3(), v: new THREE.Vector3(), rest: new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), long: long * (1 - 0.07 * i % 0.4) });
    }
  }
  get size(): number { return this.list.length; }
  /** Lets the last one go. */
  shed(): void { const l = this.list.pop(); if (l) { l.o.removeFromParent(); l.line.removeFromParent(); l.line.geometry.dispose(); } }
  /** `hand` and everything here is in the world. */
  update(dt: number, hand: THREE.Vector3, time: number): void {
    const h = Math.min(dt, 0.05);
    for (const [i, l] of this.list.entries()) {
      if (!l.p.lengthSq() || l.p.distanceToSquared(hand) > 30) l.p.copy(hand).add(l.rest).setY(hand.y + l.long);
      v1.copy(hand).add(l.rest); v1.y += l.long; v1.x += Math.sin(time * 0.9 + i * 1.3) * 0.07; v1.z += Math.cos(time * 0.7 + i * 2.1) * 0.07;
      l.v.addScaledVector(v2.subVectors(v1, l.p), 16 * h).multiplyScalar(Math.exp(-2.6 * h)); l.p.addScaledVector(l.v, h);
      // The string does not stretch.
      v2.subVectors(l.p, hand); const d = v2.length(), most = Math.hypot(l.long, l.rest.length()) * 1.03; if (d > most) l.p.copy(hand).addScaledVector(v2, most / d);
      l.o.position.copy(l.p); v2.normalize(); l.o.quaternion.setFromUnitVectors(v3.set(0, 1, 0), v2);
      const g = l.line.geometry.getAttribute('position') as THREE.BufferAttribute, low = v3.copy(l.p).addScaledVector(v2, -0.42 * l.o.scale.y);
      for (let k = 0; k < 6; k++) { const t = k / 5, sag = Math.sin(t * Math.PI) * 0.05; g.setXYZ(k, lerp(hand.x, low.x, t) + sag * Math.sin(i), lerp(hand.y, low.y, t) - sag, lerp(hand.z, low.z, t) + sag * Math.cos(i)); }
      g.needsUpdate = true;
    }
  }
  remove(): void { this.group.removeFromParent(); for (const l of this.list) l.line.geometry.dispose(); this.list.length = 0; }
}

/** Metres his soles are above the ground. */
const HIGH = 2.05;

/** How the strongman holds his barbell, like a lifter after a clean: across the front of his shoulders above his chest, hands beside them with the palms up, elbows ahead. In metres. */
const RACK: Readonly<Record<'y' | 'z' | 'wide' | 'hand', number>> = { y: 1.75, z: 0.24, wide: 0.5, hand: -4.0 };
/** From his wrist to the bar in his fist, with the arm hanging. */
const PALM = new THREE.Vector3(0, -0.12, -0.035);

export class Carny {
  private readonly kind: ZombieId;
  private since = 0;
  private state: Zombie['state'] | '' = '';
  private rolled = 0;
  private a = 0;
  private b = 0;
  private barbell?: THREE.Group;
  private lying = false;
  private stilts?: { pole: THREE.Group; stirrup: THREE.Group; at: THREE.Vector3; from: THREE.Vector3 }[];
  private stumps = false;
  private knives: THREE.Object3D[] = [];
  private bunch?: Bunch;
  private readonly offset = new THREE.Vector3();
  private readonly tilt = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(readonly root: THREE.Object3D, private readonly p: Person, z: Zombie, private readonly hooks: CarnyHooks) {
    this.kind = z.kind; const s = 1 / root.scale.y;
    if (z.kind === 'strongman') { this.barbell = makeBarbell(); this.barbell.scale.setScalar(s); root.add(this.barbell); }
    if (z.kind === 'clown' && p.name.startsWith('pa')) { p.bones.head.scale.setScalar(1.28); for (const S of ['L', 'R'] as const) p.bones[`hand${S}`].scale.setScalar(1.3); }
    if (z.kind === 'stilts') {
      this.stilts = SIDES.map(([, m]) => { const pole_ = makeStilt(), stirrup = makeStirrup(); if (m < 0) stirrup.scale.x = -1; const g = new THREE.Vector3(z.x + m * 0.2, 0, z.z); root.add(stirrup); hooks.litter.scene.add(pole_); return { pole: pole_, stirrup, at: g, from: g.clone() }; });
    }
    if (z.kind === 'knives') for (let i = 0; i < 4; i++) { const k = makeKnife(); k.scale.setScalar(1.25); (i < 3 ? p.bones.gripR : p.bones.gripL).add(k); this.knives.push(k); }
    if (z.kind === 'balloons') this.bunch = new Bunch(z.bunch ?? 8, z.id, 1.25, 0.95);
    if (z.kind === 'walker' && z.state !== 'rides') this.bunch = new Bunch(1, z.id, 1.35, 0.85);
    if (this.bunch) hooks.litter.scene.add(this.bunch.group);
    if (z.kind === 'double') this.splinter(z.id);
    root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  }

  lies(z: Zombie): boolean { return (this.kind === 'stilts' && (!!z.crawls || z.toppling !== undefined)) || this.kind === 'folded'; }

  /** Goes after ZombieBody.pose, which has the root back at its spot. */
  pose(dt: number, z: Zombie, def: ZombieDef, moved: number, time: number): void {
    const { root } = this;
    if (z.state !== this.state) { this.since = 0; this.state = z.state; } else this.since += dt;
    this.rolled += moved;
    const x = root.position.x, y = root.position.y, zz = root.position.z;
    if (z.state === 'rides') this.rides(z, time);
    else if (this.kind === 'strongman') this.strongman(dt, z, def, time);
    else if (this.kind === 'clown') this.clown(z, def, time);
    else if (this.kind === 'stilts') this.stalks(dt, z, time, moved);
    else if (this.kind === 'knives') this.throws(dt, z, def, time);
    else if (this.kind === 'balloons') this.sells(z, def, time);
    else if (this.kind === 'double') this.double(z, def, time);
    else if (this.kind === 'folded') this.scuttles(dt, z, def, time);
    else if (this.bunch) { mix(this.p, 'armL', 0.75, -0.75 + Math.sin(time * 1.3 + z.id) * 0.1, 0, 0.18); mix(this.p, 'foreL', 0.8, -1.1); mix(this.p, 'gripL', 1, 0, 0, -1.5); }
    if (this.bunch) { root.updateMatrixWorld(true); this.bunch.update(dt, v3.setFromMatrixPosition(this.p.bones.gripL.matrixWorld).clone(), time); }
    this.offset.set(root.position.x - x, root.position.y - y, root.position.z - zz); this.tilt.copy(root.rotation);
  }
  hold(): void { this.root.position.add(this.offset); this.root.rotation.set(this.tilt.x, this.root.rotation.y, this.tilt.z, 'YXZ'); }

  /** Bends an arm to a spot in the space of the root, blended over the pose it has by `k`. */
  private arm(S: 'L' | 'R', k: number, x: number, y: number, z: number, elbow: [number, number, number], hand: [number, number, number], curl: number): void {
    const { p } = this, names = [`clav${S}`, `arm${S}`, `fore${S}`, `hand${S}`, `grip${S}`] as J[], had = k < 1 ? names.map((j) => p.bones[j].quaternion.clone()) : null;
    armTo(p, S, at.set(x, y, z), pole.set(...elbow), q2.setFromEuler(e1.set(...hand)).clone(), curl);
    if (had) names.forEach((j, i) => p.bones[j].quaternion.slerp(had[i], 1 - k));
  }

  // ---- on the carousel

  private rides(z: Zombie, time: number): void {
    const { p, root } = this, t = time + z.id * 1.7, m = z.id % 2 ? 1 : -1, S = m > 0 ? 'L' : 'R', O = m > 0 ? 'R' : 'L';
    spine(p, 0.12 + Math.sin(t * 0.8) * 0.05, m * 0.12, Math.sin(t * 0.6) * 0.1); head(p, 0.35 + Math.sin(t * 0.5) * 0.12, Math.sin(t * 0.37) * 0.4, Math.sin(t * 0.7) * 0.25);
    root.updateMatrixWorld(true); chestOf(p);
    this.arm(S, 1, m * 0.02, 1.42, 0.34, [m, -0.6, -0.2], [-1.2, 0, 0], 1.5);
    armAt(p, O, 0.15 + Math.sin(t * 0.9) * 0.08, 0.12, 0.25, 0.3, 0.5);
  }

  // ---- the strongman

  private strongman(dt: number, z: Zombie, def: ZombieDef, time: number): void {
    const { p, root, hooks } = this, s = root.scale.y, bar = this.barbell;
    if (z.barbell === 'thrown' && bar) { bar.removeFromParent(); this.barbell = undefined; }
    if (z.barbell === 'lying' && z.barbellAt && !this.barbell) {
      const o = (this.barbell = makeBarbell()); this.lying = true; const f = z.barbellAt;
      o.position.set(f.x, hooks.floor(f.x, f.z) + BARBELL.globe, f.z); o.rotation.set(0, f.turn + Math.PI / 2, 0); hooks.litter.scene.add(o);
    }
    // Stoops for it, gets his fingers under, and heaves it up with his back.
    const fetch = z.state === 'recover' && z.fetching ? clamp(1 - z.timer / STRONGMAN.fetches, 0, 1) : -1, wind = z.state === 'windup' && z.barbell === 'held' ? clamp(1 - z.timer / (z.charging ? STRONGMAN.aims : STRONGMAN.slam.windup), 0, 1) : -1;
    const after = z.state === 'recover' && fetch < 0 && z.barbell === 'held' ? clamp(1 - z.timer / def.recover, 0, 1) : -1, threw = z.state === 'recover' && z.barbell !== 'held' && fetch < 0 && this.since < 0.6 && this.b > 0 ? this.since / 0.6 : -1;
    if (z.state === 'windup') this.b = z.charging ? 1 : 0; else if (z.state !== 'recover') this.b = 0;
    if (fetch > 0.42 && this.lying) { this.lying = false; const o = this.barbell!; o.removeFromParent(); o.scale.setScalar(1 / s); root.add(o); }
    if (z.barbell === 'held' && this.lying) { this.lying = false; const o = this.barbell!; o.removeFromParent(); o.scale.setScalar(1 / s); root.add(o); }
    // Where the bar is, how the back bends, how deep he squats, how the bar is turned about y and rolled, how the hands are turned, and how much the bar rests on him.
    const { y: up, z: out } = RACK, breath = Math.sin(time * 1.6 + z.id) * 0.02;
    let to = { x: 0, y: up, z: out, turn: 0, roll: Math.sin(this.rolled * 1.8) * 0.03, back: -0.04 + breath, twist: 0, low: 0.02, nod: -0.02, hand: RACK.hand, rest: 1 }, quick = 10;
    if (fetch >= 0) { // Up along his shins and his belly, then the elbows whip round under it and it lands on his shoulders.
      const d = over(fetch, 0, 0.36), u = over(fetch, 0.48, 0.9), c = over(fetch, 0.8, 1); quick = 60;
      to = { x: 0, y: lerp(lerp(1.0, 0.28, d), up, u), z: lerp(lerp(0.55, 0.40, u), out, c), turn: 0, roll: Math.sin(fetch * 31) * 0.05 * (1 - u), back: lerp(1.22 * d, -0.04, u), twist: 0, low: 0.50 * d * (1 - u) + 0.07 * Math.sin(c * Math.PI), nod: 0.4 * d * (1 - u) - 0.1, hand: lerp(-0.5, RACK.hand, over(fetch, 0.66, 1)), rest: over(fetch, 0.9, 1) };
    } else if (wind >= 0 && z.charging) {
      const u = over(wind, 0, 0.5), b = over(wind, 0.45, 1); quick = 60; // Pressed up past his face, and far back over his head.
      to = { x: 0, y: lerp(up, 2.46, u) - b * 0.04, z: lerp(out, 0.16, u) - b * 0.46, turn: 0, roll: Math.sin(time * 23) * 0.025 * u, back: -0.06 * u - 0.30 * b, twist: 0, low: 0.10 * b, nod: 0.15 * b, hand: lerp(RACK.hand, -2.9, u) - 0.3 * b, rest: 1 - over(wind, 0, 0.12) };
    } else if (wind >= 0) {
      const u = over(wind, 0, 0.55), d = over(wind, 0.82, 1) ** 2; quick = 80;
      to = { x: 0, y: lerp(lerp(up, 2.46, u), 0.27, d), z: lerp(lerp(out, 0.02, u), 0.58, Math.sqrt(d)), turn: 0, roll: 0, back: lerp(-0.18 * u, 1.3, d), twist: 0, low: 0.52 * d, nod: -0.1, hand: lerp(lerp(RACK.hand, -2.9, u), -0.9, d), rest: 1 - over(wind, 0, 0.12) };
    } else if (after >= 0) {
      const u = over(after, 0.35, 0.92), c = over(after, 0.78, 1), shake = Math.exp(-this.since * 7) * Math.sin(this.since * 60) * 0.03; quick = 60;
      to = { x: 0, y: lerp(0.27, up, u) + shake, z: lerp(lerp(0.58, 0.42, u), out, c), turn: 0, roll: 0, back: lerp(1.3, -0.04, u), twist: 0, low: 0.52 * (1 - u), nod: -0.3 * (1 - u), hand: lerp(-0.9, RACK.hand, over(after, 0.62, 1)), rest: over(after, 0.9, 1) };
    }
    const h = this.hand, e = 1 - Math.exp(-quick * dt);
    for (const k of Object.keys(to) as (keyof typeof to)[]) h[k] += (to[k] - h[k]) * e;
    if (z.barbell === 'held' || fetch >= 0) {
      p.bones.hips.position.y -= h.low * 0.9; p.bones.hips.position.z -= h.low * 0.55;
      if (h.low > 0.03) for (const [S, m] of SIDES) { hipsTurn.identity(); foot.set(p.at[`foot${S}`].x * 1.5, p.at[`foot${S}`].y, 0.02 + (m > 0 ? 0.05 : -0.05)); p.turn('hips', hipsTurn); legTo(p as never, S, hipsTurn, foot, m * 0.45, 0, m * 0.35, 0); }
      spine(p, h.back, h.twist, 0); head(p, h.nod - h.back * 0.6, Math.sin(time * 1.1 + z.id) * 0.12 * (wind < 0 ? 1 : 0), 0);
      root.updateMatrixWorld(true); chestOf(p);
      // On his shoulders it goes wherever his chest goes.
      v1.set(0, up / s, out / s).sub(p.at.chest).applyMatrix4(chestFrame(inv)).multiplyScalar(s); e1.setFromRotationMatrix(inv); const turn = h.turn + e1.y * h.rest, roll = h.roll + e1.z * h.rest;
      const held = this.barbell && !this.lying, x = lerp(h.x, v1.x, h.rest), y = lerp(h.y, v1.y, h.rest), far = lerp(h.z, v1.z, h.rest), rack = clamp(1 - Math.abs(y - up) * 2.5, 0, 1), wide = lerp(BARBELL.grip + 0.08, RACK.wide, rack);
      if (held) { this.barbell!.position.set(x, y, far).divideScalar(s); this.barbell!.rotation.set(0, turn, roll); }
      // The bar lies in the palms, a hand's length from the wrists.
      v2.copy(PALM).applyEuler(e1.set(h.hand, 0, 0));
      for (const [S, m] of SIDES) this.arm(S, 1, (m * wide + x) / s, (y - v2.y + m * roll * wide) / s, (far - v2.z - m * turn * wide) / s, y > 1.2 ? [m * lerp(0.9, 0.15, rack), lerp(-0.5, -0.45, rack), lerp(0.4, 1, rack)] : [m * 0.9, 0.1, -0.7], [h.hand, 0, 0], 1.55);
    } else if (threw >= 0) { // Everything he had went into it. He nearly goes along.
      const k = 1 - threw; spine(p, 0.75 * k, 0, 0); head(p, -0.6 * k, 0, 0); p.bones.hips.position.y -= 0.12 * k;
      for (const [S] of SIDES) armAt(p, S, lerp(0.5, 1.75, k), 0.18, 0.12 + 0.3 * threw, 0.4 * k, 0.1);
    }
  }
  private readonly hand = { x: 0, y: RACK.y, z: RACK.z, turn: 0, roll: 0, back: -0.04, twist: 0, low: 0.02, nod: -0.02, hand: RACK.hand, rest: 1 };

  // ---- the clowns

  private clown(z: Zombie, def: ZombieDef, time: number): void {
    const { p, root } = this, t = time * 1.15 + z.id * 1.9;
    if (z.state === 'thrown') { // Out of the car head over heels.
      const k = clamp(this.since / 0.5, 0, 1), air = Math.sin(k * Math.PI), y = root.position.y, s = root.scale.y;
      tip(root, z.x, y + lerp(0.55, 0.8 * s, k) + air * 0.55, z.z, z.heading, (1 - smooth(k)) * -Math.PI * 2 + 0.2 * (1 - k), Math.sin(k * 9 + z.id) * 0.25 * air, 0.8);
      spine(p, 0.7 * air, 0, 0); head(p, 0.5 * air, 0, 0);
      for (const [S, m] of SIDES) { mix(p, `thigh${S}`, air, -1.6, 0, m * 0.35); mix(p, `calf${S}`, air, 1.7); armAt(p, S, lerp(0.6, 2.6, k), 0.7, 0.8 * air, 0, 0); }
      return;
    }
    // They skip and roll from side to side. The big head comes a moment later, and never stops nodding.
    const w = this.rolled * 3.1;
    root.rotation.z = Math.sin(w) * 0.13; p.bones.hips.position.y += Math.abs(Math.sin(w)) * 0.05;
    p.bones.neck.rotateZ(-Math.sin(w - 0.7) * 0.22 + Math.sin(t * 2.1) * 0.1); p.bones.head.rotateX(Math.sin(t * 7) * 0.10); p.bones.head.rotateZ(Math.sin(t * 1.3) * 0.2);
    if (z.state === 'chase') for (const [S, m] of SIDES) { const f = Math.sin(time * 11 + m * 1.5 + z.id); mix(p, `arm${S}`, 0.75, -1.9 - f * 0.45, 0, m * (0.55 + 0.25 * f)); mix(p, `fore${S}`, 0.7, -0.6 + 0.4 * Math.sin(time * 13 + m)); }
    if (z.state === 'windup') { const k = 1 - clamp(z.timer / def.windup, 0, 1); p.bones.hips.position.y += Math.sin(k * Math.PI) * 0.18; for (const [S, m] of SIDES) armAt(p, S, lerp(1.6, 2.8, k), 0.35, 0.3, 0, 0.1, m * 0); }
    if (z.state === 'recover' && this.since < 0.22) { const k = this.since / 0.22; for (const [S] of SIDES) armAt(p, S, lerp(2.4, 0.5, smooth(k)), 0.1, 0.25, 0.4, 1.2); spine(p, 0.7 * Math.sin(k * 2.4), 0, 0); }
  }

  // ---- the stilt walker

  private stalks(dt: number, z: Zombie, time: number, moved: number): void {
    const { p, root } = this, s = root.scale.y, base = root.position.y, list = this.stilts;
    if (z.crawls) { this.crawls(z, base, time); return; }
    if (!list) return;
    const sin = Math.sin(z.heading), cos = Math.cos(z.heading), stride = 2.5, going = clamp(moved / Math.max(dt, 0.004) / 0.8, 0, 1);
    this.a += (going - this.a) * (1 - Math.exp(-6 * dt));
    const step = this.rolled / stride, sway = Math.sin(step * Math.PI * 2), stomping = !!z.stomp && (z.state === 'windup' || z.state === 'recover'), wind = z.state === 'windup' ? clamp(1 - z.timer / STILTS.stomp, 0, 1) : z.stomp ? 1 : 0, back = z.state === 'recover' ? over(1 - z.timer / STILTS.lifts, 0.25, 1) : 0;
    // Lifted high, held there for everybody to see, then all of him comes down on it. After a stomp the world names the next foot already.
    const which = stomping ? (z.state === 'windup' ? z.foot : z.foot === 'L' ? 'R' : 'L') : '', up = over(wind, 0, 0.5) * (1 - over(wind, 0.80, 1)), out = over(wind, 0.35, 0.98), lunge = stomping ? out * (1 - back) : 0;
    const tx = z.stomp ? z.stomp.x - z.x : 0, tz = z.stomp ? z.stomp.z - z.z : 0, far = Math.hypot(tx, tz) || 1, fx = tx / far, fz = tz / far;
    const topple = z.toppling ?? 0, idle = 1 - this.a, wob = (Math.sin(time * 1.9 + z.id) * 0.035 + Math.sin(time * 3.1) * 0.015) * (0.4 + idle), drop = lunge * 0.55;
    // His hips, over the middle of both feet and a little ahead with a stomp.
    const hx = z.x + fx * lunge * far * 0.42 + cos * (sway * 0.10 * this.a + wob), hz = z.z + fz * lunge * far * 0.42 - sin * (sway * 0.10 * this.a + wob);
    root.position.set(hx, base + HIGH - drop, hz);
    const lean = 0.10 + 0.35 * lunge - 0.28 * up, roll = -sway * 0.05 * this.a - wob * 0.8;
    p.bones.hips.position.copy(p.at.hips); p.turn('hips', hipsTurn.setFromEuler(e1.set(lean * 0.4, 0, roll))); const hips = hipsTurn.clone();
    spine(p, lean, 0, -roll * 2); head(p, 0.55 - lean * 0.4, Math.sin(time * 0.9 + z.id) * 0.25, Math.sin(time * 1.3) * 0.15);
    // Arms out like a man on a rope, with fingers that point down at whoever is below.
    for (const [S, m] of SIDES) armAt(p, S, 0.35 + 0.25 * Math.sin(time * 1.7 + m) + up * 1.2 - lunge * 0.6, 0.85 + 0.25 * Math.sin(time * 2.3 + m * 1.7) + wob * m * 5 + up * 0.5, 0.35, 0.5, 0.3);
    root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
    if (topple > 0 && this.b === 0) { this.b = 1; }
    for (const [i, [S, m]] of SIDES.entries()) {
      const l = list[i], phase = (step + (m > 0 ? 0 : 0.5)) % 1, swing = phase > 0.6 ? (phase - 0.6) / 0.4 : 0, along = phase < 0.6 ? 0.5 - phase / 0.6 : -0.5 + smooth(swing);
      let gx = z.x + cos * m * 0.24 + sin * along * stride * 0.6 * this.a, gz = z.z - sin * m * 0.24 + cos * along * stride * 0.6 * this.a, gy = Math.sin(swing * Math.PI) * 0.34 * this.a;
      if (which === S) { const k = out * (1 - back); gx = lerp(gx, z.stomp!.x, k); gz = lerp(gz, z.stomp!.z, k); gy = up * 1.25 + Math.sin(back * Math.PI) * 0.35 * (z.state === 'recover' ? 1 : 0); }
      if (topple > 0) { const kick = over(topple, 0, 0.35); if (m < 0) { gx += sin * 0.7 * kick; gz += cos * 0.7 * kick; gy += 0.7 * kick; } }
      l.at.set(gx, base + gy, gz);
      // The foot is on the way from hip to ground, at nearly a leg's length.
      v1.copy(p.at[`thigh${S}`]).sub(p.at.hips).applyQuaternion(hips).add(p.bones.hips.position); const hip = v1.clone(), g = l.at.clone().applyMatrix4(inv), way = g.clone().sub(hip), long = way.length(), leg = p.at[`thigh${S}`].distanceTo(p.at[`calf${S}`]) + p.at[`calf${S}`].distanceTo(p.at[`foot${S}`]);
      const knee = which === S ? up : swing > 0 ? Math.sin(swing * Math.PI) * 0.35 * this.a : 0, reach = leg * (0.985 - 0.22 * knee);
      way.divideScalar(long); foot.copy(hip).addScaledVector(way, Math.min(reach, long - 0.3));
      legTo(p as never, S, hips, foot, m * 0.12, 0, m * 0.08, 0);
      l.stirrup.position.copy(foot).divideScalar(1); l.stirrup.scale.set(m / s, 1 / s, 1 / s); l.stirrup.quaternion.setFromUnitVectors(DOWN, way);
      const top = v2.copy(foot).addScaledVector(way, 0.10 / s).applyMatrix4(root.matrixWorld); l.pole.position.copy(top); v3.subVectors(l.at, top); l.pole.scale.set(m, Math.max(0.3, v3.length()), 1); l.pole.quaternion.setFromUnitVectors(DOWN, v3.normalize());
    }
    if (topple > 0) this.topples(z, base, topple, time);
  }
  /** He goes over like a tree, about the foot that still stands, with both arms beating the air. */
  private topples(z: Zombie, base: number, k: number, time: number): void {
    const { p, root } = this, way = z.falls ?? z.heading, a = k * k * 1.42 + Math.sin(k * 14) * 0.03 * (1 - k), axis = v1.set(Math.cos(way), 0, -Math.sin(way)).clone(), q = new THREE.Quaternion().setFromAxisAngle(axis, a), c = new THREE.Vector3(z.x, base, z.z);
    root.position.sub(c).applyQuaternion(q).add(c); root.quaternion.premultiply(q); root.rotation.setFromQuaternion(root.quaternion, 'YXZ');
    for (const l of this.stilts!) { l.pole.position.sub(c).applyQuaternion(q).add(c); l.pole.quaternion.premultiply(q); }
    for (const [S, m] of SIDES) { const w = time * 19 + m * 1.6; armAt(p, S, 1.7 + Math.sin(w) * 1.0, 0.8 + Math.cos(w) * 0.5, 0.3, 0, 0.1); }
    spine(p, -0.3 + Math.sin(time * 15) * 0.15, 0, 0); head(p, -0.45, 0, Math.sin(time * 17) * 0.2);
  }
  private snaps(z: Zombie): void {
    const list = this.stilts; if (!list) return;
    this.stilts = undefined; this.stumps = true; const way = z.falls ?? z.heading, sin = Math.sin(way), cos = Math.cos(way);
    for (const [i, l] of list.entries()) {
      l.stirrup.removeFromParent(); const m = i ? -1 : 1, stub = makeStump(0.34 + i * 0.22), foot_ = this.p.bones[i ? 'footR' : 'footL']; stub.position.set(0, -0.08, 0.02); foot_.add(stub);
      l.pole.scale.y = 1.35; this.hooks.litter.drop(l.pole, sin * (1.5 + i) + cos * m * 1.6, 2.2, cos * (1.5 + i) - sin * m * 1.6, [Math.PI / 2, way + m * 0.9, 0], 0.06, 0.4);
    }
  }
  private crawls(z: Zombie, base: number, time: number): void {
    const { p, root } = this, t = time + z.id * 1.3; this.snaps(z);
    const down = z.state === 'down', up = down ? over(1 - z.timer / 1.2, 0.55, 1) : 1, w = (this.rolled / 0.85) * Math.PI * 2, hit = down ? Math.exp(-this.since * 7) : 0, rush = z.state === 'windup' ? 1 : 0;
    tip(root, z.x, base + 0.17 + Math.abs(Math.sin(w)) * 0.035 + hit * Math.abs(Math.sin(this.since * 20)) * 0.16, z.z, z.heading, 1.5, (down ? 0 : Math.sin(w) * 0.14) + Math.sin(this.since * 24) * hit * 0.2, 0.95);
    spine(p, (-0.5 - rush * 0.25) * up, Math.sin(w) * 0.25 * up, Math.sin(w) * 0.12); head(p, -0.8 * up, (1 - up) * 0.8, Math.sin(t * 1.4) * 0.3);
    for (const [S, m] of SIDES) { const a = Math.sin(w + (m > 0 ? 0 : Math.PI)), out = 0.5 + 0.5 * a; armAt(p, S, lerp(m > 0 ? 2.5 : 1.3, lerp(1.35, 2.8, rush ? 1 : out), up), lerp(0.9, 0.35, up), lerp(0.4, lerp(1.5, 0.2, rush ? 1 : out), up), -0.4 * up, lerp(1.2, 0.2, out)); }
    // The legs come along with what is left of the wood, one of them the wrong way round.
    const drag = Math.sin(w) * 0.10; mix(p, 'thighL', 1, 0.10 + drag, 0, 0.16); mix(p, 'calfL', 1, 0.12); mix(p, 'footL', 1, -0.18); mix(p, 'thighR', 1, 0.02 - drag, 0.4, -0.35); mix(p, 'calfR', 1, 0.10, 0, 0.8); mix(p, 'footR', 1, -0.10, 0.9, 0.15);
  }

  // ---- the knife thrower

  private throws(dt: number, z: Zombie, def: ZombieDef, time: number): void {
    const { p, root } = this, wind = z.state === 'windup' ? 1 - clamp(z.timer / def.windup, 0, 1) : -1, thrown = z.state === 'recover' ? 1 - clamp(z.timer / def.recover, 0, 1) : -1, t = time + z.id;
    this.a += ((z.backs ? 1 : 0) - this.a) * (1 - Math.exp(-8 * dt));
    const ready = z.state === 'idle' ? 0 : 1, drawing = thrown >= 0 ? Math.sin(clamp((thrown - 0.4) / 0.6, 0, 1) * Math.PI) : 0;
    let sx = 0.05 - this.a * 0.16, twist = 0.35 * ready; // Side on, light on his feet, as he stood on every stage.
    if (wind >= 0) { const b = over(wind, 0, 0.7), f = over(wind, 0.88, 1); twist = lerp(0.35, -0.85, b) + f * 1.3; sx = -0.22 * b + f * 0.5; }
    if (thrown >= 0) { const k = Math.exp(-thrown * 5); twist = 0.35 + 0.5 * k; sx = 0.05 + 0.42 * k; }
    spine(p, sx, twist, 0); head(p, -sx * 0.7, -twist * 0.85, Math.sin(t * 0.9) * 0.22);
    root.updateMatrixWorld(true); chestOf(p);
    if (ready) this.arm('L', 0.9, lerp(0.24, 0.10, wind >= 0 ? 1 : 0), 1.32 + Math.sin(t * 2.1) * 0.03, wind >= 0 ? 0.62 : 0.42, [0.9, -0.8, -0.1], [-1.5, 0.2, 0.4], 1.3);
    if (wind >= 0) { const b = over(wind, 0, 0.7), f = over(wind, 0.88, 1); this.arm('R', 1, lerp(lerp(-0.25, -0.42, b), -0.10, f), lerp(lerp(1.3, 1.86, b), 1.55, f), lerp(lerp(0.3, -0.30, b), 0.62, f), [-0.9, lerp(-0.4, 0.3, b), -0.6], [lerp(-1.4, -2.9, b) + f * 1.8, 0, 0], 1.3); }
    else if (thrown >= 0) { const k = 1 - over(thrown, 0, 0.35); this.arm('R', 1, lerp(lerp(-0.26, 0.16, k), 0.12, drawing), lerp(lerp(1.22, 1.0, k), 1.30, drawing), lerp(lerp(0.40, 0.55, k), 0.20, drawing), [-0.9, -0.4, -0.3], [-1.3, 0, 0], lerp(1.3, 0.2, k)); }
    else if (ready) this.arm('R', 0.9, -0.27, 1.22 + Math.sin(t * 2.4 + 1) * 0.03, 0.40, [-0.9, -0.7, -0.2], [-1.4, 0, 0], 1.3);
    // Three in a fan in his right hand, and one that he plays with in his left.
    const full = thrown < 0 || thrown > 0.72;
    for (const [i, k] of this.knives.entries()) {
      k.visible = i === 3 || full;
      if (i < 3) { k.position.set(0.0 + (i - 1) * 0.012, -0.05, 0.03); k.rotation.set(-0.25, 0, 0); k.rotation.order = 'YXZ'; k.rotation.x = 0.15 + (i - 1) * 0.38; }
      else { k.position.set(0, -0.05, 0.03); k.rotation.set(0.2 + (z.state === 'chase' ? Math.max(0, Math.sin(t * 1.9) - 0.6) * 15.7 : 0), 0, 0); }
    }
  }

  // ---- the balloon seller

  private sells(z: Zombie, def: ZombieDef, time: number): void {
    const { p, root, bunch } = this, t = time + z.id, wind = z.state === 'windup' && z.charging ? 1 - clamp(z.timer / def.windup, 0, 1) : -1;
    while (bunch && bunch.size > (z.bunch ?? 0)) bunch.shed();
    root.updateMatrixWorld(true); chestOf(p);
    if (bunch?.size) this.arm('L', 1, 0.30 + Math.sin(t * 1.3) * 0.03, 1.52 + Math.sin(t * 1.7) * 0.03, 0.26, [0.9, -0.9, -0.2], [-2.6, 0, 0], 1.55);
    if (wind >= 0) { // Picks one out, and offers it with a bow.
      const take = over(wind, 0, 0.45), give = over(wind, 0.5, 1); spine(p, 0.05 + 0.4 * give, 0.25 * take - 0.3 * give, 0); head(p, -0.2 * give, 0, 0.35 * give); root.updateMatrixWorld(true); chestOf(p);
      this.arm('R', 1, lerp(lerp(-0.2, 0.18, take), -0.16, give), lerp(lerp(1.1, 1.78, take), 1.42, give), lerp(lerp(0.2, 0.26, take), 0.66, give), [-0.9, -0.5, -0.2], [lerp(-2.4, -1.5, give), 0, 0], lerp(1.4, 0.4, give));
      if (bunch?.size) this.arm('L', 1, 0.34, 1.50, 0.16, [0.9, -0.9, -0.2], [-2.6, 0, 0], 1.55);
    }
  }

  // ---- the mirror double

  /** Splinters of the mirror it came through, in its back, its shoulders and where its nails were. */
  private splinter(id: number): void {
    const { p } = this, r = (n: number) => { const v = Math.sin(id * 12.9 + n * 78.2) * 43758.5; return v - Math.floor(v); };
    const put = (j: J, x: number, y: number, z: number, long: number, wide: number, way: THREE.Vector3) => { const o = makeShard(long, wide), b = p.bones[j]; o.position.set(x, y, z).sub(p.at[j]); o.quaternion.setFromUnitVectors(DOWN, way.normalize()); o.position.addScaledVector(way, 0); b.add(o); };
    for (let i = 0; i < 9; i++) { const y = 1.22 + r(i) * 0.28, x = (r(i + 20) - 0.5) * 0.34, back = i < 6; put('chest', x, y, back ? p.at.chest.z - 0.13 : p.at.chest.z + 0.12, 0.10 + r(i + 40) * 0.16, 0.05 + r(i + 60) * 0.05, new THREE.Vector3((r(i + 3) - 0.5) * 0.9, (r(i + 9) - 0.2) * 0.8, back ? -1 : 1)); }
    for (const [S, m] of SIDES) {
      put(`arm${S}`, p.at[`arm${S}`].x + m * 0.05, p.at[`arm${S}`].y + 0.03, p.at[`arm${S}`].z, 0.17, 0.07, new THREE.Vector3(m, 0.8, -0.3));
      const g = p.at[`grip${S}`], t = p.at[`tip.grip${S}`] ?? g, way = t.clone().sub(g).normalize(), side = new THREE.Vector3(0, 0, 1);
      for (let i = 0; i < 4; i++) { const o = makeShard(0.17 + 0.03 * Math.sin(i * 1.3), 0.026); o.position.copy(way).multiplyScalar(0.05).addScaledVector(side, (i - 1.5) * 0.021); o.quaternion.setFromUnitVectors(DOWN, way.clone().addScaledVector(side, (i - 1.5) * 0.10).normalize()); p.bones[`grip${S}`].add(o); }
    }
    p.material.color.setRGB(0.72, 0.84, 0.95);
  }
  private double(z: Zombie, def: ZombieDef, time: number): void {
    const { p, root } = this, t = time + z.id, step = z.state === 'surface' ? clamp(1 - z.timer / DOUBLE.steps, 0, 1) : -1, wind = z.state === 'windup' ? clamp(1 - z.timer / def.windup, 0, 1) : -1, leap = z.state === 'leap' ? clamp(this.since / 0.32, 0, 1) : -1, land = z.state === 'recover' ? clamp(1 - z.timer / def.recover, 0, 1) : -1;
    if (step >= 0) { // One leg over the frame first, then the head, sideways.
      const k = Math.sin(step * Math.PI); spine(p, 0.7 * k, 0.4 * k, 0.3 * k); head(p, -0.3 * k, -0.5 * k, 0.5 * k); mix(p, 'thighL', k, -1.3); mix(p, 'calfL', k, 1.2); for (const [S, m] of SIDES) armAt(p, S, 0.9 + 0.3 * m, 0.6, 0.7, -0.6, 0.6); return;
    }
    // It has watched the player's walk, and gets it nearly right. Its head jerks to where theirs was.
    const tick = Math.floor(t * 3.1), snap = Math.sin(tick * 12.9) * 0.55 * Math.exp(-(t * 3.1 - tick) * 2.2); p.bones.head.rotateZ(snap); p.bones.neck.rotateY(snap * 0.7);
    if (wind >= 0) { const k = smooth(wind); p.bones.hips.position.y -= 0.26 * k; for (const [S, m] of SIDES) { mix(p, `thigh${S}`, k, m > 0 ? -1.15 : -0.35, 0, m * 0.12); mix(p, `calf${S}`, k, m > 0 ? 1.25 : 1.15); mix(p, `foot${S}`, k, m > 0 ? -0.1 : 0.3); armAt(p, S, -0.55 * k, 0.65, 0.9, 0, 0.4); } spine(p, 0.65 * k, 0, 0); head(p, -0.55 * k, 0, 0.35 * k); }
    else if (leap >= 0) { const k = Math.sin(leap * Math.PI); root.position.y += k * 0.55; root.rotation.x = 0.55 * (1 - leap * 0.5); for (const [S, m] of SIDES) { armAt(p, S, 1.75 + 0.35 * m * (0.5 - leap), 0.35, 0.15, -0.5, 0.15); mix(p, `thigh${S}`, 1, m > 0 ? 0.55 : -0.55); mix(p, `calf${S}`, 1, m > 0 ? 0.7 : 0.9); mix(p, `foot${S}`, 1, 0.7); } spine(p, -0.25, 0, 0); head(p, -0.4, 0, 0); }
    else if (land >= 0) { const k = 1 - over(land, 0.3, 1), rake = over(land, 0, 0.22); p.bones.hips.position.y -= 0.22 * k; for (const [S, m] of SIDES) { mix(p, `thigh${S}`, k, m > 0 ? -1.0 : -0.1); mix(p, `calf${S}`, k, m > 0 ? 1.05 : 0.95); armAt(p, S, lerp(1.8, 0.35, rake) * (m > 0 ? 1 : 0.85), 0.3 - 0.35 * rake, 0.35, 0.4, 0.9); } spine(p, 0.75 * k, -0.3 * k, 0); head(p, -0.6 * k, 0, 0); }
    else if (z.state === 'chase') for (const [S, m] of SIDES) { mix(p, `arm${S}`, 0.6, -0.55 + Math.sin(this.rolled * 2.6 + (m > 0 ? 0 : Math.PI)) * 0.45, 0, m * 0.3); mix(p, `fore${S}`, 0.6, -0.9); mix(p, `hand${S}`, 0.8, 0.5); }
  }

  // ---- the contortionist

  /** She walks on her hands and feet with her belly up, head first, and looks at you upside down. */
  private scuttles(dt: number, z: Zombie, def: ZombieDef, time: number): void {
    const { p, root } = this, s = root.scale.y, base = root.position.y, t = time + z.id * 1.7, fold = z.state === 'surface' ? clamp(z.folded ?? z.timer / 0.9, 0, 1) : 0, out = 1 - fold, wind = z.state === 'windup' ? clamp(1 - z.timer / def.windup, 0, 1) : 0, leap = z.state === 'leap' ? clamp(this.since / 0.26, 0, 1) : -1, land = z.state === 'recover' ? Math.exp(-this.since * 5) : 0;
    const w = this.rolled / 0.95, arch = over(out, 0.45, 1), pop = (n: number) => over(out, n, n + 0.12), sin = Math.sin(z.heading), cos = Math.cos(z.heading), fly = leap >= 0 ? Math.sin(leap * Math.PI) : 0, moving = clamp(this.a, 0, 1);
    this.a += ((z.state === 'chase' ? 1 : 0.15) - this.a) * (1 - Math.exp(-10 * dt));
    // Joints jump into place one after the other as she comes out.
    const high = lerp(0.28, 0.60, arch) - wind * 0.22 + fly * 0.65 - land * 0.18 + Math.abs(Math.sin(w * Math.PI * 2)) * 0.05 * moving, rock = Math.sin(w * Math.PI * 2) * 0.16 * moving;
    tip(root, z.x - sin * (0.05 + wind * 0.25), base + high, z.z - cos * (0.05 + wind * 0.25), z.heading + Math.PI, lerp(-0.5, -1.52, pop(0.45)) - fly * 0.25 + wind * 0.2, rock, 1.02);
    p.bones.hips.position.copy(p.at.hips); hipsTurn.identity(); p.turn('hips', hipsTurn);
    const curl = 1 - pop(0.3), bow = -0.95 * arch - 0.35 * fly; spine(p, curl * 1.9 + bow, rock * 1.2, Math.sin(t * 13) * 0.05 * (fold > 0 ? 1 : 0));
    // Her chin points at the sky and her eyes at the player. The head turns all the way round, a little at a time.
    const tick = Math.floor(t * 1.7), spin = Math.sin(tick * 7.7) * 0.7 * over(t * 1.7 - tick, 0, 0.14); head(p, curl * 1.2 - 1.55 * arch, spin * 0.5 * arch, spin * arch);
    root.updateMatrixWorld(true); chestOf(p); inv.copy(root.matrixWorld).invert();
    for (const [i, [S, m]] of SIDES.entries()) {
      const side = -m, pace = (n: number): [number, number] => { const k = (((w + n) % 1) + 1) % 1; return k < 0.55 ? [0.5 - k / 0.55, 0] : [-0.5 + smooth((k - 0.55) / 0.45), Math.sin(((k - 0.55) / 0.45) * Math.PI)]; };
      const [ha, hh] = pace(i * 0.5), [fa, fh] = pace(i * 0.5 + 0.5), reach = 0.50 * moving, ground = (f: number, r: number, y: number) => v1.set(z.x + sin * f + cos * r, base + y, z.z + cos * f - sin * r).applyMatrix4(inv).clone();
      const hf = 0.66 + ha * reach + wind * 0.05 + fly * 0.65, hr = side * (0.34 + 0.06 * wind), hand = ground(hf, hr, 0.07 + hh * 0.17 + fly * (0.75 + 0.1 * m)), ff = -0.62 + fa * reach - wind * 0.05 - fly * 0.5, feet = ground(ff, side * 0.33, 0.08 + fh * 0.15 + fly * 0.55);
      const names = [`clav${S}`, `arm${S}`, `fore${S}`, `hand${S}`, `grip${S}`] as J[], k = pop(m > 0 ? 0.55 : 0.68), lk = pop(m > 0 ? 0.12 : 0.24);
      armAt(p, S, lerp(1.4, 2.4, out), 0.5 * out, 2.2 * (1 - out) + 0.2, 0.6, 1); const had = names.map((j) => p.bones[j].quaternion.clone());
      armTo(p, S, hand, pole.set(m * 0.9, 0.5, 0.7), q2.setFromEuler(e1.set(Math.PI - 0.5, 0, m * 0.2)).clone(), 0.1); names.forEach((j, n) => p.bones[j].quaternion.slerp(had[n], 1 - k));
      const legs = [`thigh${S}`, `calf${S}`, `foot${S}`] as J[]; mix(p, `thigh${S}`, 1, -2.3, 0, m * 0.35); mix(p, `calf${S}`, 1, 2.3); mix(p, `foot${S}`, 1, 0.6); const was = legs.map((j) => p.bones[j].quaternion.clone());
      legTo(p as never, S, hipsTurn.identity(), feet, m * 0.75, 0.3, 0, 0); legs.forEach((j, n) => p.bones[j].quaternion.slerp(was[n], 1 - lk));
    }
    void s;
  }

  /** Taken out of the world without dying: nothing it carried stays behind. */
  gone(): void { this.bunch?.remove(); this.bunch = undefined; for (const l of this.stilts ?? []) l.pole.removeFromParent(); this.stilts = undefined; }
  /** It died. What it held stays behind. */
  die(z: { heading: number; push: number }): void {
    const sin = Math.sin(z.heading), cos = Math.cos(z.heading), way = this.root.rotation.y, { litter } = this.hooks;
    if (this.barbell && !this.lying) { const o = this.barbell; this.barbell = undefined; litter.drop(o, sin * 1.2, 1.5, cos * 1.2, [0, way + 0.4, 0], BARBELL.globe, 0.4); }
    this.bunch?.remove(); this.bunch = undefined;
    for (const [i, k] of this.knives.entries()) if (k.visible && i > 1) { k.updateWorldMatrix(true, false); litter.drop(k, sin * (1 + i * 0.3), 1.4, cos * (1 + i * 0.3), [0, way + i, 0], 0.02, 0.5); }
    if (this.stilts) for (const [i, l] of this.stilts.entries()) { l.stirrup.removeFromParent(); litter.drop(l.pole, sin * 1.5 + cos * (i ? -1 : 1), 1, cos * 1.5 - sin * (i ? -1 : 1), [Math.PI / 2, way + i, 0], 0.06, 0.4); }
    this.stilts = undefined; void this.stumps;
  }
}

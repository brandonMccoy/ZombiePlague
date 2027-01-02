import * as THREE from 'three';
import { CABLE, Herd, LINKS, makeCable, makeCore, RINGS, ratSkin, ratTurns, type RatTurns } from '../assets/ratking';
import { DEN, sag } from '../data/ratden';
import { RAT_SCENE } from '../data/ratking';
import { WHIRL, whirl } from '../data/ratwhirl';
import { clamp, lerp, smoothstep } from '../sim/math';
import { RATKING_SIZE, type MassPose, type RatKingLook, type RatKingMoment, type RatKingPose, type Spot } from './ratkinglook';

/** Rats in all, more that only fly through the air, and cables of tails. */
const RATS = 72, AIR = 9, CABLES = 9;
const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const V = () => new THREE.Vector3(), a = V(), b = V(), n = V(), t1 = V(), side = V(), up = V(), fwd = V(), at = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), m1 = new THREE.Matrix4();
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/** A number of its own for each rat, 0 to 1. */
const chance = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

/** The lump in metres, whole: height, place ahead and width of each of its five rings, from the lowest up. */
type Shape = readonly [y: readonly number[], z: readonly number[], wide: readonly number[]];
const SHAPES = {
  crawl: [[0.35, 0.95, 1.6, 2.25, 2.75], [-0.25, -0.2, 0.05, 0.4, 0.75], [1.75, 1.5, 1.3, 1.1, 1.0]],
  low: [[0.3, 0.65, 1.05, 1.45, 1.8], [-0.3, -0.2, 0, 0.25, 0.5], [1.85, 1.75, 1.55, 1.3, 1.1]],
  rear: [[0.35, 1.05, 1.95, 2.85, 3.5], [-0.3, -0.35, -0.2, 0.15, 0.6], [1.75, 1.35, 1.12, 1.12, 1.1]],
  ball: [[0.62, 1.16, 1.7, 2.24, 2.78], [0, 0, 0, 0, 0], [1.35, 1.35, 1.35, 1.35, 1.35]],
  slump: [[0.2, 0.45, 0.75, 1.05, 1.3], [-0.3, -0.1, 0.2, 0.55, 0.85], [2.1, 2.0, 1.75, 1.4, 1.1]],
  splat: [[0.12, 0.28, 0.5, 0.75, 0.95], [0, 0, 0, 0, 0], [2.5, 2.4, 2.1, 1.7, 1.3]],
  lunge: [[0.45, 0.9, 1.3, 1.6, 1.75], [-0.6, -0.1, 0.6, 1.35, 2.05], [1.6, 1.4, 1.2, 1.1, 1.05]],
  swim: [[-0.5, -0.1, 0.4, 0.85, 1.2], [-1.0, -0.6, 0, 0.6, 1.1], [1.6, 1.6, 1.5, 1.3, 1.1]],
  hump: [[-0.2, 0.5, 1.2, 1.9, 2.4], [-0.1, -0.1, 0, 0.2, 0.45], [1.8, 1.6, 1.4, 1.2, 1.05]],
  fall: [[0.3, 1.0, 1.8, 2.6, 3.3], [0, 0, 0, 0, 0], [1.5, 1.35, 1.15, 0.95, 0.8]],
  heap: [[0.15, 0.4, 0.75, 1.1, 1.4], [0, 0, 0, 0, 0], [1.9, 1.75, 1.5, 1.2, 1.0]],
  rag: [[0.04, 0.12, 0.22, 0.34, 0.44], [0.2, 0.1, 0, -0.1, -0.2], [1.5, 1.4, 1.2, 0.95, 0.7]],
} satisfies Record<string, Shape>;

/** How a mass holds itself: its shape, how fast it takes it, metres in the air, how hard its mouths scream, and how its rats behave. */
interface Mood { shape: keyof typeof SHAPES; rate: number; lift: number; scream: number; /** 0 to 1: the lowest rats stand on the floor and carry it. */ feet: number; limp: number; shake: number }

/** A place on a ball that a rat holds on to. */
interface Slot { u: THREE.Vector3; foot: boolean; /** How far it leans out of the lump, radians: 0 lies on it. */ out: number; yaw: number }
function slots(many: number): Slot[] {
  return Array.from({ length: many }, (_, i) => {
    const y = -0.86 + (1.84 * (i + 0.5)) / many, r = Math.sqrt(1 - y * y), w = i * 2.399963;
    const foot = y < -0.56, ahead = y > 0.1 && Math.cos(w) * r > 0.35, out = foot || (!ahead && chance(i, 1) < 0.4) ? 0.12 : 0.45 + chance(i, 2) * 0.6 + (ahead ? 0.15 : 0);
    return { u: new THREE.Vector3(Math.sin(w) * r, y, Math.cos(w) * r), foot, out, yaw: (chance(i, 3) - 0.5) * 2.7 };
  });
}
const WHOLE = slots(RATS), PART = slots(RATS / 3);

class Mass {
  readonly core;
  /** Placed so that a point on the ball of radius 1 comes to where the ring takes it. */
  readonly rings = RINGS.map(() => new THREE.Matrix4());
  private readonly turns = RINGS.map(() => new THREE.Quaternion());
  readonly y: number[]; readonly z: number[]; readonly wide: number[];
  readonly root = V();
  heading = 0; size = 1; lift = 0; spin = 0; twist = 0; feet = 1; scream = 0; limp = 0; shake = 0; speed = 0;
  /** Radians its top is turned further than its foot, when it is wrung by the water. */
  wring = 0;
  /** How much of the lump is there, 0 to 1. */
  grown = 0;
  /** It lags behind where it goes, like the bag of meat it is. */
  private readonly lag = V(); private readonly lagV = V(); private readonly last = V();

  constructor(skin: ReturnType<typeof ratSkin>) {
    this.core = makeCore(skin);
    const s: Shape = SHAPES.heap;
    this.y = [...s[0]]; this.z = [...s[1]]; this.wide = [...s[2]];
  }

  place(dt: number, mood: Mood, x: number, y: number, z: number, heading: number, time: number): void {
    const { rings, turns, lag, lagV, last } = this, k = ease(mood.rate, dt), s = this.size * Math.max(0.02, this.grown);
    this.lift = mood.lift; this.heading = heading;
    this.feet += (mood.feet - this.feet) * ease(14, dt); this.scream += (mood.scream - this.scream) * ease(12, dt); this.limp += (mood.limp - this.limp) * ease(7, dt); this.shake = mood.shake;
    if (dt > 0) {
      a.set((x - last.x) / dt, 0, (z - last.z) / dt); if (a.lengthSq() > 900) a.set(0, 0, 0);
      this.speed = a.length();
      const h = Math.min(dt, 0.04);
      lagV.addScaledVector(b.copy(a).multiplyScalar(-0.055).clampLength(0, 0.55).sub(lag), 120 * h).multiplyScalar(Math.exp(-9 * h)); lag.addScaledVector(lagV, h);
    }
    last.set(x, 0, z);
    this.root.set(x, y + mood.lift, z);
    const target: Shape = SHAPES[mood.shape], turn = q1.setFromAxisAngle(UP, heading + this.twist), mid = SHAPES.ball[0][2] * this.size, roll = new THREE.Quaternion().setFromAxisAngle(side.set(1, 0, 0), this.spin);
    const lx = lag.x * Math.cos(-heading) + lag.z * Math.sin(-heading), lz = -lag.x * Math.sin(-heading) + lag.z * Math.cos(-heading), loose = 1 - clamp(Math.abs(this.spin) * 9, 0, 1);
    for (let i = 0; i < 5; i++) {
      this.y[i] += (target[0][i] - this.y[i]) * k; this.z[i] += (target[1][i] - this.z[i]) * k; this.wide[i] += (target[2][i] - this.wide[i]) * k;
    }
    for (let i = 0; i < 5; i++) {
      const up_ = i / 4, breath = Math.sin(time * 2.1 - i * 0.7) * 0.035, sway = Math.sin(time * 1.3 + i * 0.8) * 0.10 * up_ * loose, tremble = Math.sin(time * 47 + i * 2) * 0.05 * mood.shake * up_;
      const lo = Math.max(0, i - 1), hi = Math.min(4, i + 1), dy = (this.y[hi] - this.y[lo]) / (hi - lo), dz = (this.z[hi] - this.z[lo]) / (hi - lo), long = Math.hypot(dy, dz) / 0.4;
      at.set((sway + tremble + lx * up_ * up_ * loose) * s, (this.y[i] + breath * up_) * s, (this.z[i] + lz * up_ * up_ * loose) * s);
      turns[i].setFromAxisAngle(side.set(1, 0, 0), Math.atan2(dz, dy) * loose);
      if (this.spin) { at.y -= mid; at.applyQuaternion(roll); at.y += mid; turns[i].premultiply(roll); }
      if (this.wring) { const wrung = q2.setFromAxisAngle(UP, this.wring * up_); at.applyQuaternion(wrung); turns[i].premultiply(wrung); }
      at.applyQuaternion(turn); turns[i].premultiply(turn);
      const w = this.wide[i] * (1 + breath) * s;
      rings[i].compose(at.add(this.root), turns[i], b.set(w, Math.max(0.05, long * 1.05) * s, w));
      const o = this.core.bones[i];
      o.position.copy(at); o.quaternion.copy(turns[i]); o.scale.copy(b);
      rings[i].multiply(m1.makeTranslation(0, -RINGS[i], 0));
    }
    this.core.mesh.visible = this.grown > 0.03;
  }

  /** Where a point of the ball is now, and which way is out there. */
  on(u: THREE.Vector3, out: THREE.Vector3, normal: THREE.Vector3): void {
    const f = clamp((u.y + 0.8) / 0.4, 0, 3.999), i = Math.floor(f), k = f - i;
    out.copy(u).applyMatrix4(this.rings[i]).multiplyScalar(1 - k).addScaledVector(b.copy(u).applyMatrix4(this.rings[i + 1]), k);
    normal.set(u.x / this.wide[i], u.y, u.z / this.wide[i]).normalize().applyQuaternion(this.turns[k > 0.5 ? i + 1 : i]);
  }
}

interface Rat {
  i: number; size: number; order: number;
  /** Where it is when it does not hold on: place, speed, which way it looks. */
  p: THREE.Vector3; v: THREE.Vector3; yaw: number; q: THREE.Quaternion;
  state: 'on' | 'free' | 'gone' | 'dead';
  /** 0 to 1: how far it has got back to its place on the lump, and where from. */
  hold: number; from: THREE.Vector3; fromQ: THREE.Quaternion;
  goal: Spot | null; pace: number; phase: number;
  /** Which mass it belongs to, and its place there. */
  mass: number; slot: Slot;
  /** Seconds in the whirlpool, and on its way down the hole. */
  whirls: number; dive: number;
  run: number; claw: number; jaw: number; jolt: number; limp: number; dead: number; side: number;
  turns: RatTurns;
}

interface Cable { u: THREE.Vector3; made: ReturnType<typeof makeCable>; root: THREE.Vector3; dir: THREE.Vector3; bend: THREE.Vector3; tip: THREE.Vector3; bendV: THREE.Vector3; tipV: THREE.Vector3; seed: number; grown: number; /** What it holds on to. */ grip?: Spot; thick: number; points: THREE.Vector3[] }

/**
 * The Rat King. Every rat of it is a rat of its own that holds on to a lump of flesh. It can let go, run, leap back on, or die, and so the lump can
 * split, pour itself into a pipe or run across the room as a line, without anything being swapped for something else.
 */
export class RatKingBody implements RatKingLook {
  readonly root = new THREE.Group();
  on?: RatKingLook['on'];
  /** Height of the floor under a rat that runs. */
  floor: (x: number, z: number) => number = () => 0;
  private readonly skin = ratSkin();
  private readonly herd = new Herd(RATS + AIR, this.skin);
  private readonly masses: Mass[] = [];
  private readonly rats: Rat[] = [];
  private readonly cables: Cable[] = [];
  private readonly air = new Map<number, { slot: number; seen: boolean; x: number; z: number; age: number }>();
  private readonly turns = ratTurns();
  private count = 1;
  private clock = 0;
  private stage = '';
  private last = { stage: '', age: 0, act: ['', '', ''], phase: ['', '', ''], slam: -1 };
  private readonly tossed = V();
  private spinV = 0;

  constructor() {
    for (let i = 0; i < 3; i++) { const m = new Mass(this.skin); this.masses.push(m); this.root.add(m.core.mesh); }
    const color = new THREE.Color();
    for (let i = 0; i < RATS + AIR; i++) {
      this.herd.tint(i, color.setHSL(0.02 + chance(i, 5) * 0.07, 0.08 + chance(i, 6) * 0.35, 0.5).multiplyScalar(1.1 + chance(i, 7) ** 2 * 2.4));
      this.herd.hide(i);
    }
    for (let i = 0; i < RATS; i++) this.rats.push({
      i, size: (1.1 + chance(i, 8) ** 1.5 * 0.75) * (WHOLE[i].u.y > 0.1 && WHOLE[i].u.z > 0.35 ? 1.22 : 1), order: chance(i, 9), p: V(), v: V(), yaw: 0, q: new THREE.Quaternion(), state: 'on', hold: 1, from: V(), fromQ: new THREE.Quaternion(), goal: null, pace: 0, phase: chance(i, 10),
      mass: 0, slot: WHOLE[i], whirls: 0, dive: 0, run: 0, claw: 0, jaw: 0, jolt: 0, limp: 0, dead: 0, side: chance(i, 11) < 0.5 ? -1 : 1, turns: ratTurns(),
    });
    for (let i = 0; i < CABLES; i++) {
      const w = Math.PI + ((i % 3) - 1) * 0.95 + (Math.floor(i / 3) - 1) * 0.33, y = 0.35 + (i % 2) * 0.3, r = Math.sqrt(1 - y * y), made = makeCable(this.skin);
      this.root.add(made.mesh);
      this.cables.push({ u: new THREE.Vector3(Math.sin(w) * r, y, Math.cos(w) * r), made, root: V(), dir: V(), bend: V(), tip: V(), bendV: V(), tipV: V(), seed: i * 1.7, grown: 1, thick: 1, points: Array.from({ length: LINKS + 1 }, V) });
    }
    this.root.add(this.herd.root);
  }

  private say(what: RatKingMoment, p: THREE.Vector3, strength = 1): void { this.on?.(what, p.x, p.y, p.z, strength); }

  pose(dt: number, king: RatKingPose, time: number): void {
    const { skin, last } = this;
    if (king.stage === 'dead' && last.stage !== 'dead' && last.stage !== 'dying') { this.skip(king); return; }
    const near = (u: { value: number }, want: number, rate: number) => { u.value += (want - u.value) * ease(rate, dt); };
    near(skin.ice, king.frozen ? 1 : 0, 6); near(skin.burn, king.burning ? 1 : 0, 3); skin.shock.value = king.electric ? 0.5 + 0.5 * Math.sin(time * 60) : 0; near(skin.hurt, king.hurt, 30);
    const step = king.frozen ? dt * 0.04 : dt;
    this.clock += step;
    for (const f of this.air.values()) f.seen = false;
    if (king.stage === 'enter') this.enter(step, king);
    else if (king.stage === 'fight') this.fight(step, king);
    else this.die(step, king);
    if (king.stage !== 'dead' || last.stage !== 'dead') for (const r of this.rats) this.draw(step, r, king);
    for (const [id, f] of this.air) if (!f.seen) { f.age = -1; this.herd.hide(RATS + f.slot); this.air.delete(id); }
    this.herd.done();
    last.stage = king.stage; last.age = king.age;
    king.masses.forEach((m, i) => { last.act[i] = m.act; last.phase[i] = m.phase; });
  }

  /** What is left, for whoever comes back when it is long over. */
  private skip(king: RatKingPose): void {
    const on = this.on; this.on = undefined;
    this.sortOut(1);
    const way = whirl(king.grate, { x: king.grate.x + 5, z: king.grate.z }, { x: king.grate.x - 9, z: king.grate.z });
    for (let age = 0; age < WHIRL.gone + 2; age += 1 / 30) { const o = way.at(age); this.pose(1 / 30, { ...king, stage: 'dying', age, water: age > WHIRL.gone ? 0 : 0.85, spin: age < WHIRL.gone ? 1 : 0, masses: [{ ...king.masses[0], x: o.x, z: o.z }], whirl: { way: way.way, turn: o.turn, sink: o.sink } }, age); }
    this.on = on;
    this.pose(1 / 30, king, 0);
  }

  // ---- rats

  /** Hands out the places when it splits or comes together. */
  private sortOut(count: number): void {
    this.count = count;
    for (const r of this.rats) {
      const mass = count === 1 ? 0 : r.i % 3, slot = count === 1 ? WHOLE[r.i] : PART[Math.floor(r.i / 3)];
      if (r.state === 'on' && r.slot !== slot) this.leave(r);
      if (r.state === 'free') r.state = 'on';
      r.mass = mass; r.slot = slot;
    }
  }
  private leave(r: Rat): void { r.from.copy(r.p); r.fromQ.copy(r.q); r.hold = 0; }
  /** Lets go and falls to the floor. */
  private free(r: Rat, vx = 0, vy = 0, vz = 0): void {
    if (r.state === 'free') return;
    r.state = 'free'; r.hold = 0; r.v.set(vx, vy, vz);
    fwd.set(0, 0, 1).applyQuaternion(r.q); r.yaw = Math.atan2(fwd.x, fwd.z);
  }
  /** Climbs back on. */
  private back(r: Rat): void { if (r.state === 'on') return; if (r.state === 'gone') { r.state = 'on'; return; } r.state = 'on'; this.leave(r); }
  private put(r: Rat, x: number, y: number, z: number, yaw: number): void { r.p.set(x, y, z); r.v.set(0, 0, 0); r.yaw = yaw; r.q.setFromAxisAngle(UP, yaw); }

  private roam(dt: number, r: Rat, water: number): void {
    // On its way down the hole.
    if (r.dive > 0) { r.p.y -= (1.5 + r.dive * 9) * dt; r.run = 1; r.phase += dt * 3; e1.set(0.9, r.yaw, 0); r.q.slerp(q1.setFromEuler(e1), ease(10, dt)); return; }
    const { p, v } = r, ground = this.floor(p.x, p.z), wet = water > 0.25, floor = wet ? Math.max(ground, water - 0.2 * r.size) : ground;
    if (p.y > floor + 0.03 || v.y > 0) {
      v.y -= 17 * dt; p.addScaledVector(v, dt);
      if (p.y <= floor) { p.y = floor; if (v.y < -5 && r.i % 4 === 0) this.say(wet ? 'splash' : 'thud', p, 0.2); v.y = 0; }
      r.run += (0.3 - r.run) * ease(8, dt);
    } else {
      p.y += (floor - p.y) * ease(20, dt); v.y = 0;
      let want = 0;
      if (r.goal) {
        const dx = r.goal.x - p.x, dz = r.goal.z - p.z, far = Math.hypot(dx, dz);
        want = Math.min(r.pace, far * 9);
        if (far > 0.12) r.yaw += wrap(Math.atan2(dx, dz) + Math.sin(this.clock * 5 + r.i) * Math.min(0.3, far * 0.1) - r.yaw) * ease(14, dt);
      }
      v.x += (Math.sin(r.yaw) * want - v.x) * ease(16, dt); v.z += (Math.cos(r.yaw) * want - v.z) * ease(16, dt);
      p.x += v.x * dt; p.z += v.z * dt;
    }
    const speed = Math.hypot(v.x, v.z);
    r.phase += (speed * dt) / (0.95 * r.size); r.run += (clamp(speed / 3, 0, 1) - r.run) * ease(12, dt);
    e1.set(clamp(-v.y * 0.05, -0.7, 0.7), r.yaw, 0); r.q.slerp(q1.setFromEuler(e1), ease(18, dt));
  }

  /** Its place on the lump now: rump in the flesh and head out, flat against it, or on the floor under it. */
  private hang(dt: number, r: Rat): void {
    const m = this.masses[r.mass], { u, foot, out, yaw } = r.slot, t = this.clock + r.i * 1.37, k = r.size;
    m.on(u, at, n);
    const wild = Math.sin(t * 5.3) * 0.13 + Math.sin(t * 11.7 + 2) * 0.09, scream = m.scream, lean = lerp(out + (out > 0.2 ? wild + scream * 0.35 : wild * 0.3), 0.15, m.limp * 0.7) - r.jolt * 0.4;
    // Up the side and toward the front, each a little askew.
    t1.set(Math.sin(m.heading) * 0.75, 0.75 - m.limp * 1.3, Math.cos(m.heading) * 0.75);
    t1.addScaledVector(n, -t1.dot(n)); if (t1.lengthSq() < 0.01) t1.set(1, 0, 0).addScaledVector(n, -n.x); t1.normalize();
    t1.applyAxisAngle(n, yaw + Math.sin(t * 2.3) * 0.14);
    fwd.copy(t1).multiplyScalar(Math.cos(lean)).addScaledVector(n, Math.sin(lean));
    up.copy(n).multiplyScalar(Math.cos(lean)).addScaledVector(t1, -Math.sin(lean));
    side.crossVectors(up, fwd);
    r.q.setFromRotationMatrix(m1.makeBasis(side, up, fwd));
    // Hips where the lump holds it.
    a.set(0, out > 0.2 ? 0.16 : 0.05, out > 0.2 ? -0.22 : -0.02).multiplyScalar(k).applyQuaternion(r.q);
    at.sub(a);
    if (foot && m.feet > 0.01) {
      // One of those that carry it.
      const wide = 0.62 + chance(r.i, 12) * 0.5, w = Math.atan2(u.x, u.z) + m.heading + m.twist, far = (m.wide[1] * 0.62 + wide * 0.5) * m.size;
      a.set(m.root.x + Math.sin(w) * far, m.root.y - m.lift, m.root.z + Math.cos(w) * far);
      a.y += Math.abs(Math.sin(t * 9)) * 0.03;
      const going = clamp(m.speed / 1.5, 0, 1), face = m.heading + wrap(w - m.heading) * lerp(0.85, 0.22, going) + Math.sin(t * 3) * 0.15;
      e1.set(-0.05, face, 0); q1.setFromEuler(e1);
      at.lerp(a, m.feet); r.q.slerp(q1, m.feet);
      r.phase += (m.speed * dt) / (0.8 * k); r.run += (going * m.feet - r.run) * ease(10, dt);
    } else r.run += (0 - r.run) * ease(8, dt);
  }

  private draw(dt: number, r: Rat, king: RatKingPose): void {
    if (r.state === 'gone') { this.herd.hide(r.i); return; }
    const m = this.masses[r.mass];
    if (r.state === 'free' || r.state === 'dead') this.roam(dt, r, king.spin ? Math.max(0, king.water - sag(king.spin, Math.hypot(r.p.x - king.grate.x, r.p.z - king.grate.z))) : king.water);
    else {
      // The lump may have been far away when it was told to come back.
      const far = r.hold < 1 ? Math.hypot(r.from.x - m.root.x, r.from.z - m.root.z) : 0;
      this.hang(dt, r);
      if (r.hold < 1) {
        r.hold = Math.min(1, r.hold + dt / (0.3 + r.order * 0.25 + Math.min(0.5, far * 0.04)));
        const s = smoothstep(0, 1, r.hold);
        r.p.lerpVectors(r.from, at, s); r.p.y += Math.sin(s * Math.PI) * (0.5 + far * 0.08);
        r.q.copy(q1.copy(r.fromQ).slerp(r.q, s));
      } else r.p.copy(at);
    }
    if (king.electric && r.state === 'on') { r.p.x += (Math.random() - 0.5) * 0.06; r.p.y += (Math.random() - 0.5) * 0.05; }
    const on = r.state === 'on' ? 1 : 0, k = ease(12, dt), want = r.state === 'dead' ? 1 : on * m.limp * 0.75;
    r.claw += ((on && !(r.slot.foot && m.feet > 0.5) ? 1 - m.limp : r.state === 'free' && r.v.y ? 0.7 : 0) - r.claw) * k;
    r.jaw += ((on ? 0.12 + Math.max(0, Math.sin(this.clock * (3 + r.order * 3) + r.i)) * 0.3 + m.scream * 0.65 : r.state === 'free' ? 0.18 : 0.4) - r.jaw) * k;
    r.limp += (want - r.limp) * ease(9, dt); r.jolt *= Math.exp(-7 * dt);
    if (r.state === 'dead') r.dead = Math.min(1, r.dead + dt * 3.2);
    this.bend(r, on * m.scream);
    q1.copy(r.q); a.copy(r.p);
    if (r.dead > 0) { const d = r.dead * r.dead; q1.multiply(new THREE.Quaternion().setFromAxisAngle(side.set(0, 0, 1), r.side * 2.1 * d)); a.y += (0.2 * d + Math.sin(d * Math.PI) * 0.2) * r.size; }
    this.herd.set(r.i, m1.compose(a, q1, b.setScalar(r.size)), r.turns);
  }

  /** Bones: hips, spine, chest, neck, head, jaw, five of the tail, then for each side upper arm, forearm, wrist, fingers, thigh, shin, foot, toes. */
  private bend(r: Rat, scream: number): void {
    const o = r.turns, t = this.clock * (0.8 + r.order * 0.5) + r.i * 2.1, p = r.phase * TAU, { run, claw, limp } = r, live = 1 - limp, flex = Math.sin(p) * 0.3 * run;
    const set = (i: number, x: number, y = 0, z = 0) => { o[i * 3] = x; o[i * 3 + 1] = y; o[i * 3 + 2] = z; };
    const thrash = claw * live, shake = Math.sin(t * 31) * 0.1 * scream;
    set(0, -flex); set(1, flex * 1.1 - 0.12 * thrash + limp * 0.18, Math.sin(t * 3.1) * 0.2 * thrash + r.side * limp * 0.12, Math.sin(t * 2.3) * 0.12 * thrash);
    set(2, flex * 0.8 - 0.14 * thrash + limp * 0.2, Math.sin(t * 3.1 + 0.9) * 0.24 * thrash, 0);
    set(3, -flex * 0.6 - 0.15 * thrash - scream * 0.3 - r.jolt * 0.4, Math.sin(t * 4.3) * 0.38 * thrash + shake + r.side * limp * 0.25, 0);
    set(4, -0.1 * thrash - scream * 0.28 + 0.1 * limp - r.jaw * 0.2, Math.sin(t * 4.3 + 0.8) * 0.45 * thrash + shake * 2, Math.sin(t * 5.7) * 0.22 * thrash + r.side * limp * 0.2);
    set(5, r.jaw * 0.95);
    for (let i = 0; i < 5; i++) set(6 + i, (i ? 0 : 0.25 * run) + Math.sin(t * 5 + i) * 0.1 * live, Math.sin(t * lerp(3, 9, run) - i * 0.95) * (0.16 + i * 0.05) * live + r.side * limp * 0.3, 0);
    for (let s = 0; s < 2; s++) {
      const q = 11 + s * 8, arm = Math.sin(p + 2.8 + s * 0.5), leg = Math.sin(p + s * 0.35), reach = Math.sin(t * 9 + s * 2.6), kick = Math.sin(t * 7 + s * 2.2), m = s ? -1 : 1;
      set(q, arm * 0.75 * run + (-0.75 + reach * 0.6) * thrash - 0.35 * limp, 0, m * 0.2 * thrash); set(q + 1, Math.max(0, Math.cos(p + 2.8)) * 0.7 * run * -1 + (-0.3 + reach * 0.4) * thrash - 0.5 * limp);
      set(q + 2, 0.3 * run * arm + 0.3 * thrash + 0.7 * limp); set(q + 3, 0.2 * thrash + 0.4 * limp);
      set(q + 4, leg * 0.7 * run + kick * 0.35 * thrash - 0.2 * limp); set(q + 5, Math.max(0, Math.cos(p)) * 0.6 * run + kick * 0.2 * thrash + 0.3 * limp); set(q + 6, -leg * 0.4 * run + 0.4 * limp); set(q + 7, 0.3 * limp);
    }
  }

  // ---- the lump

  private mood(p: MassPose, k: number, water: number): Mood {
    const { act, phase, t } = p, deep = water > 0.6, m: Mood = { shape: deep ? 'swim' : 'crawl', rate: 9, lift: 0, scream: 0, feet: deep ? 0 : 1, limp: 0, shake: 0 };
    const set = (o: Partial<Mood>) => Object.assign(m, o), wind = phase === 'windup', hit = phase === 'hit';
    switch (act) {
      case 'roll': set(wind ? { shape: 'ball', rate: 11, shake: t, feet: 0, scream: 0.5 } : hit ? { shape: 'ball', rate: 30, feet: 0, scream: 0.3 } : { shape: 'low', feet: 1 }); break;
      case 'stunned': set({ shape: wind ? 'splat' : t < 0.85 || hit ? 'slump' : 'crawl', rate: wind ? 26 : 6, limp: wind || hit ? 1 : 0, feet: wind || hit ? 0.3 : 1 }); break;
      case 'whip': set(wind ? { shape: 'low', scream: 0.4 * t, shake: t * 0.5 } : hit ? { shape: 'crawl', rate: 14, scream: 1 } : { shape: 'low' }); break;
      case 'bite': set(wind ? { shape: 'rear', rate: 12, scream: smoothstep(0.2, 0.9, t), shake: t, feet: deep ? 0 : 1 } : hit ? { shape: 'lunge', rate: 32, scream: 1, feet: deep ? 0 : 1 } : { shape: 'low', rate: 9 }); break;
      case 'pipe': set(wind ? { shape: 'heap', rate: 7 } : { shape: 'lunge', rate: 20, scream: 1, feet: phase === 'recover' && t > 0.6 ? 1 : 0 }); break;
      case 'drop': set(wind ? { shape: 'fall', rate: 8, feet: 0, lift: 9 * t ** 1.6 } : hit ? { shape: 'fall', rate: 20, feet: 0, scream: 1, lift: 14 * (1 - t * t) } : { shape: t < 0.4 ? 'splat' : 'crawl', rate: t < 0.4 ? 40 : 8, feet: t > 0.3 ? 1 : 0 }); break;
      case 'toss': set({ shape: wind ? 'rear' : 'low', rate: wind ? 7 : 16, scream: hit ? 0.8 : 0.3 }); break;
      case 'grab': set(wind ? { shape: 'low', shake: t } : { shape: 'crawl', scream: p.tail?.held ? 0.7 : 0.3, shake: p.tail?.held ? 0.5 : 0 }); break;
      case 'tear': set(wind ? { shape: 'low', shake: 0.4 + t * 0.6, scream: 0.3 } : hit ? { shape: 'rear', rate: 22, scream: 1 } : { shape: 'rear', scream: 1, shake: 0.5 }); break;
      case 'split': set({ scream: 1 - t, shake: 1 - t, shape: this.count === 1 ? 'rear' : 'low' }); break;
      case 'stream': set(wind ? { shape: 'heap' } : hit ? { shape: 'heap', feet: 0 } : { shape: 'crawl', rate: 7 }); break;
      case 'dive': set({ shape: 'heap', feet: 0, lift: -3 * k, rate: 7 }); break;
      case 'smash': set(wind ? { shape: 'rear', feet: 0, rate: 8, scream: smoothstep(0.3, 1, t), lift: lerp(-3, 0.4, smoothstep(0, 0.7, t)) * k } : { shape: t > 0.7 ? 'splat' : 'fall', rate: 24, feet: 0, scream: 1, lift: Math.sin(Math.min(1, t * 1.15) * Math.PI) * 1.6 * (1 - t) }); break;
      case 'reach': set({ shape: 'hump', feet: 0, rate: 6, scream: 0.5, shake: 0.3, lift: (wind ? lerp(-2.4, 0, smoothstep(0, 0.9, t)) : phase === 'recover' ? lerp(0, -2.4, smoothstep(0, 1, t)) : 0) * k }); break;
      case 'breach': set(wind ? { shape: 'heap', feet: 0, lift: lerp(-3, -1.6, t) } : hit ? { shape: 'fall', feet: 0, rate: 14, scream: 1, lift: Math.sin(t * Math.PI) * 5 - 0.8 } : { shape: 'heap', feet: 0, lift: lerp(-0.8, -3, smoothstep(0, 0.6, t)) }); break;
      case 'drag': set({ shape: 'slump', rate: 5, limp: 0.45, shake: 0.4 }); break;
      default: if (deep) set({ lift: 0 });
    }
    if (p.high !== undefined) m.lift = p.high;
    return m;
  }

  private fight(dt: number, king: RatKingPose): void {
    const { masses, rats, last } = this, many = king.masses.length;
    if (this.stage !== 'fight') { this.stage = 'fight'; this.spinV = 0; for (const r of rats) { r.dead = 0; if (r.state !== 'on') { r.state = 'on'; r.hold = 1; } } for (const m of masses) m.grown = 0; this.sortOut(many); masses[0].grown = 1; }
    if (this.count !== many) {
      this.sortOut(many);
      if (many === 3) for (const i of [1, 2]) { const m = masses[i], o = masses[0]; m.y.splice(0, 5, ...o.y); m.z.splice(0, 5, ...o.z); m.wide.splice(0, 5, ...o.wide); }
      this.say('gore', masses[0].root, 1); this.say('squelch', masses[0].root, 1);
    }
    const whole = many === 1;
    for (let i = 0; i < 3; i++) {
      const m = masses[i], p = king.masses[i];
      if (!p) { m.grown = Math.max(0, m.grown - dt * 3); if (m.grown > 0) m.place(dt, { shape: 'heap', rate: 8, lift: 0, scream: 0, feet: 0, limp: 0, shake: 0 }, lerp(m.root.x, king.masses[0].x, ease(9, dt)), 0, lerp(m.root.z, king.masses[0].z, ease(9, dt)), m.heading, this.clock); else m.core.mesh.visible = false; continue; }
      const size = whole ? 1 : RATKING_SIZE.part.ball / RATKING_SIZE.whole.ball, begins = last.act[i] !== p.act || last.phase[i] !== p.phase, mine = rats.filter((r) => r.mass === i);
      m.size += (size - m.size) * ease(7, dt);
      const mood = this.mood(p, m.size, king.water), wind = p.phase === 'windup', hit = p.phase === 'hit';
      let { x, z } = p, grown = 1, rate = 5;
      // Rolling turns the whole lump over, and it comes to rest the right way up.
      const ball = RATKING_SIZE.whole.ball * m.size;
      if (p.act === 'roll' && hit) { this.spinV = Math.max(p.speed, 4) / ball; m.spin += this.spinV * dt; }
      else if (p.act === 'roll' && wind) m.spin = -Math.sin(p.t * Math.PI * 0.5) * 0.7 * smoothstep(0.3, 1, p.t);
      else if (m.spin) { m.spin = wrap(m.spin); m.spin += ((p.act === 'stunned' ? 0 : 0) - m.spin) * ease(9, dt); if (Math.abs(m.spin) < 0.01) m.spin = 0; }
      // Round with its tails.
      if (p.act === 'whip') m.twist = wind ? -0.9 * smoothstep(0, 1, p.t) : hit ? lerp(-0.9, TAU, p.t) : 0; else if (m.twist) { m.twist = wrap(m.twist) * Math.exp(-10 * dt); if (Math.abs(m.twist) < 0.01) m.twist = 0; }

      if (p.act === 'pipe' && p.from && wind) {
        // Rat by rat into the pipe, and what holds them together last.
        for (const r of mine) if (r.state === 'on' && p.t > r.order * 0.72) { this.free(r, 0, 1.5, 0); r.goal = p.from; r.pace = 9 + r.order * 4; }
        for (const r of mine) if (r.state === 'free' && Math.hypot(r.p.x - p.from.x, r.p.z - p.from.z) < 1.1) r.state = 'gone';
        const k = smoothstep(0.45, 1, p.t); x = lerp(x, p.from.x, k); z = lerp(z, p.from.z, k); grown = lerp(1, 0.55, p.t);
      } else if (p.act === 'pipe' && hit) { for (const r of mine) r.state = 'gone'; grown = 0; m.grown = 0; }
      else if (p.act === 'pipe' && begins) {
        const o = p.to ?? p;
        for (const r of mine) { this.put(r, o.x + (chance(r.i, 20) - 0.5) * 2, 0.6 + chance(r.i, 21) * 1.8, o.z + (chance(r.i, 22) - 0.5) * 2, p.heading); r.state = 'gone'; this.back(r); this.leave(r); r.hold = 0.35 + r.order * 0.4; }
        m.grown = 0.7; this.say('gore', m.root, 0.6);
      } else if (p.act === 'drop') {
        const gone = !wind && m.root.y > 9 || wind && mood.lift > 6.5;
        for (const r of mine) { r.state = gone ? 'gone' : 'on'; r.hold = 1; }
        if (gone) { grown = 0; m.grown = 0; } else if (!m.grown) m.grown = 1;
      } else if (p.act === 'stream' && p.from && p.to && !(p.phase === 'recover')) {
        const dx = p.to.x - p.from.x, dz = p.to.z - p.from.z, far = Math.hypot(dx, dz) || 1, run = wind ? 0 : p.t * (far + 9);
        for (const r of mine) {
          if (r.state === 'on' && (hit || p.t > r.order * 0.7)) this.free(r, 0, 1, 0);
          if (r.state !== 'free') continue;
          const k = clamp((run - r.order * 9) / far, 0, 1), off = (chance(r.i, 23) - 0.5) * 1.3;
          r.goal = { x: p.from.x + dx * k - (dz / far) * off - (wind ? (dx / far) * r.order * 1.6 : 0), z: p.from.z + dz * k + (dx / far) * off - (wind ? (dz / far) * r.order * 1.6 : 0) }; r.pace = wind ? 6 : 34;
        }
        // The knot is dragged along in the middle of them.
        const k = clamp((run - 4.5) / far, 0, 1); x = p.from.x + dx * k; z = p.from.z + dz * k; grown = wind ? lerp(1, 0.45, p.t) : 0.45; rate = 12;
      } else for (const r of mine) if (r.state !== 'on') this.back(r);

      if (p.act === 'split' && whole === false) grown = smoothstep(0, 0.45, p.t);
      m.grown += (grown - m.grown) * ease(rate, dt);
      const ground = p.act === 'smash' || p.act === 'stunned' ? p.ground ?? 0 : p.act === 'dive' || p.act === 'breach' || p.act === 'reach' ? 0 : p.ground ?? 0;
      m.place(dt, mood, x, ground, z, p.heading, this.clock);
      if (begins && ((p.act === 'drop' && p.phase === 'recover') || (p.act === 'smash' && last.act[i] === 'smash' && hit) || (p.act === 'stunned' && wind))) { this.say('thud', m.root, whole ? 1 : 0.6); for (const r of mine) r.jolt = 1; }
      this.lash(dt, i, p, m, king, whole);
    }
    if (many === 1) for (const i of [3, 4, 5, 6, 7, 8]) if (!this.cables[i].made.mesh.visible) this.cables[i].grown = 0;
  }

  // ---- the cables

  /** Every cable of mass `i`. */
  private lash(dt: number, i: number, p: MassPose, m: Mass, king: RatKingPose, whole: boolean): void {
    const mine = this.cables.filter((_, c) => whole || c % 3 === i), size = m.size, { x, y, z } = m.root, wind = p.phase === 'windup', hit = p.phase === 'hit', t = this.clock, aim = p.to ?? king.player;
    const gone = (p.act === 'pipe' && hit) || !m.core.mesh.visible, rush = clamp(m.speed / 7, 0, 1);
    for (const [c, o] of mine.entries()) {
      o.made.mesh.visible = !gone;
      if (gone) { o.grown = 0; continue; }
      if (!o.grown) { m.on(o.u, o.root, o.dir); o.tip.copy(o.root); o.bend.copy(o.root); o.tipV.set(0, 0, 0); o.bendV.set(0, 0, 0); }
      const curled = p.act === 'roll' && !(p.phase === 'recover') || p.act === 'stream' && hit;
      o.grown += ((curled ? 0.35 : 1) - o.grown) * ease(curled ? 9 : 6, dt);
      m.on(o.u, o.root, o.dir);
      const w = Math.atan2(o.dir.x, o.dir.z), sway = Math.sin(t * 1.4 + o.seed) * 0.4, fx = Math.sin(w + sway), fz = Math.cos(w + sway), hx = Math.sin(m.heading), hz = Math.cos(m.heading), lie = m.limp;
      // Feeling about in the air. It drags them behind it when it is fast.
      const long = (2.6 + Math.sin(t * 0.9 + o.seed * 2) * 0.6) * size, over = o.root.y + (0.8 + Math.sin(t * 1.7 + o.seed) * 0.7) * size;
      a.set(o.root.x + fx * long * 0.5 - hx * rush, lerp(o.root.y + 1.1 * size, 0.7, lie), o.root.z + fz * long * 0.5 - hz * rush);
      b.set(o.root.x + fx * long - hx * rush * 1.7 * size, lerp(lerp(over, 0.7, rush * 0.6), 0.12 + (p.ground ?? 0), lie), o.root.z + fz * long - hz * rush * 1.7 * size);
      let rate = 50, damp = 9, waves = 0.16, thick = 1;
      if (p.act === 'whip' && !(p.phase === 'recover' && p.t > 0.5)) {
        const reach = RATKING_SIZE[whole ? 'whole' : 'part'].whip, turned = m.heading + (hit ? p.t * TAU : p.phase === 'recover' ? TAU : -0.9 * p.t), v = turned - (hit ? c * 0.13 : c * 0.2) - (wind ? 0.6 : 0), r = reach * (wind ? 0.55 : 1 - (c % 3) * 0.06), h = wind ? 2.6 * size + (c % 3) * 0.4 : 0.35 + (c % 3) * 0.3;
        a.set(x + Math.sin(v - 0.25) * r * 0.6, h + 0.6 * size, z + Math.cos(v - 0.25) * r * 0.6); b.set(x + Math.sin(v - 0.45) * r, h, z + Math.cos(v - 0.45) * r);
        rate = hit ? 5000 : 130; damp = hit ? 110 : 15; waves = hit ? 0.05 : 0.2; thick = hit ? 1.6 : 1.2;
      } else if (p.act === 'grab' && c === 0) {
        if (wind) { a.set(x - hx * 1.2, y + 4.2 * size, z - hz * 1.2); b.set(x - hx * 0.4 + hx * p.t, y + (4.6 + Math.sin(t * 30) * 0.08) * size, z - hz * 0.4 + hz * p.t); rate = 120; damp = 15; thick = 1.2; }
        else if (p.tail) {
          const pull = p.tail.held ? 1 : 0, shot = p.tail.torn;
          b.set(p.tail.x, (p.tail.held ? 1.0 : 0.9) + this.floor(p.tail.x, p.tail.z), p.tail.z); a.copy(o.root).lerp(b, 0.55); a.y = lerp(1.5, 1.35, pull) + Math.sin(t * 26) * 0.12 * pull;
          rate = 9000; damp = 150; waves = lerp(0.16, 0.06, pull) + Math.sin(t * 40) * 0.05 * shot; thick = lerp(2.0, 1.3, shot);
        }
      } else if (p.act === 'reach' && p.slams?.length && !(p.phase === 'recover')) {
        const next = p.slam ?? 0, many = mine.length; let j = c; while (j < next - 1) j += many;
        const s = p.slams[j];
        if (s && (hit || p.t > 0.3)) {
          const down = j < next, top = this.floor(s.x, s.z);
          a.set(lerp(o.root.x, s.x, 0.5), down ? top + 2.2 : top + 4, lerp(o.root.z, s.z, 0.5)); b.set(s.x, down ? top + 0.1 : top + 3.1 + Math.sin(t * 21 + c) * 0.1, s.z);
          rate = down ? 3000 : 90; damp = down ? 90 : 13; waves = down ? 0.04 : 0.14; thick = 1.6;
        }
      } else if (p.act === 'toss' && c === 1 && !(p.phase === 'recover')) {
        if (wind && p.t < 0.45) { m.on(n.set(-0.55, 0.62, -0.55), a, side); b.copy(a); a.y += 1; rate = 300; damp = 26; }
        else if (wind) { a.set(x - hx * 1.4, y + 3.9 * size, z - hz * 1.4); b.set(x - hx * 1.3, y + 5 * size, z - hz * 1.3); rate = 160; damp = 17; }
        else { const far = Math.hypot(aim.x - x, aim.z - z) || 1; a.set(x, y + 4.2 * size, z); b.set(x + ((aim.x - x) / far) * 2.6, y + 3.2 * size, z + ((aim.z - z) / far) * 2.6); rate = 1500; damp = 60; }
        thick = 1.1;
      } else if (p.act === 'tear' && !(p.phase === 'recover')) {
        // Every tail down through the bars, and up with them.
        const v = c * 0.7, r = 1.5;
        b.set(king.grate.x + Math.sin(v) * r, wind ? -0.1 : 3.4, king.grate.z + Math.cos(v) * r); a.set(x + Math.sin(v) * 2.6, wind ? 1.6 : 4, z + Math.cos(v) * 2.6);
        rate = wind ? 200 : 700; damp = wind ? 20 : 34; waves = 0.07;
      } else if (p.act === 'smash' || p.act === 'breach' || p.act === 'bite') {
        a.set(o.root.x + fx * 1.1 * size, o.root.y + 1.5 * size, o.root.z + fz * 1.1 * size); b.set(o.root.x + fx * 1.9 * size - hx * 0.8, o.root.y + (hit ? 0.6 : 2.3) * size, o.root.z + fz * 1.9 * size - hz * 0.8); rate = 90; damp = 12;
      }
      this.spring(dt, o, rate, damp);
      this.lay(o, t, waves, thick * lerp(0.75, 1.25, (size - 0.6) / 0.4), 0.1, p.act === 'grab' && c === 0 && !!p.tail?.held);
    }
    // The rat it is about to throw hangs from the end of the tail.
    const o = mine[1];
    if (o) this.tossed.copy(o.tip);
    if (p.act === 'toss' && (wind ? p.t > 0.45 : hit && p.t < 0.3)) this.flying(-1 - i, o.tip.x, o.tip.y - 0.5, o.tip.z);
    if (p.act === 'toss' && wind && p.t > 0.45 && this.last.act[i] === 'toss' && !this.ripped) { this.ripped = true; this.say('tear', o.tip, 1); }
    if (p.act !== 'toss' || !wind) this.ripped = false;
  }
  private ripped = false;

  private spring(dt: number, o: Cable, rate: number, damp: number): void {
    const steps = Math.max(1, Math.ceil(dt * (rate > 2000 ? 600 : 240))), h = dt / steps;
    for (let k = 0; k < steps; k++) {
      o.bendV.addScaledVector(up.subVectors(a, o.bend), rate * h).multiplyScalar(Math.exp(-damp * h)); o.bend.addScaledVector(o.bendV, h);
      o.tipV.addScaledVector(up.subVectors(b, o.tip), rate * h).multiplyScalar(Math.exp(-damp * h)); o.tip.addScaledVector(o.tipV, h);
    }
  }

  /** Bends a cable from its root over `bend` to its tip, with waves running down it. */
  private lay(o: Cable, t: number, waves: number, thick: number, low = 0.1, coils = false): void {
    const { root, dir, bend, tip, points, seed } = o, reach = root.distanceTo(tip) * 0.3 + 0.2;
    for (let k = 0; k <= LINKS; k++) {
      const loop = LINKS - 7, p = points[k];
      if (coils && k > loop) {
        // Once and a half round whoever it has caught.
        const w = Math.atan2(root.x - tip.x, root.z - tip.z) + ((k - loop) / 7) * TAU * 1.35;
        p.set(tip.x + Math.sin(w) * 0.33, tip.y + 0.12 - (k - loop) * 0.05, tip.z + Math.cos(w) * 0.33);
        continue;
      }
      const f = coils ? k / loop : (k / LINKS) * o.grown, u = 1 - f;
      p.copy(root).multiplyScalar(u * u * u + 3 * u * u * f).addScaledVector(dir, 3 * u * u * f * reach).addScaledVector(bend, 3 * u * f * f * 0.85).addScaledVector(tip, f * f * f + 3 * u * f * f * 0.15);
      const amp = waves * Math.sin(Math.min(1, f * 1.25) * Math.PI * 0.6) * (0.3 + f), phase = f * 8 - t * 3.4 + seed * 2;
      p.x += Math.sin(phase) * amp; p.y += Math.cos(phase * 1.13 + 1) * amp; p.z += Math.cos(phase * 0.9) * amp;
      p.y = Math.max(p.y, low);
    }
    up.set(0, 1, 0);
    for (let k = 0; k < LINKS; k++) {
      const bone = o.made.bones[k];
      fwd.subVectors(points[k + 1], points[k]);
      const long = fwd.length() || 1e-4;
      fwd.divideScalar(long);
      side.crossVectors(up, fwd); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); else side.normalize();
      up.crossVectors(fwd, side).normalize();
      const stretch = long / (CABLE / LINKS), wide = coils && k > LINKS - 8 ? 0.62 : clamp(1.25 / Math.sqrt(Math.max(0.3, stretch)), 0.62, 1.4) * thick;
      bone.position.copy(points[k]); bone.quaternion.setFromRotationMatrix(m1.makeBasis(side, up, fwd)); bone.scale.set(wide, wide, Math.max(0.05, stretch));
    }
  }

  // ---- how it comes, and how it goes

  /** One rat, a few, a flood. They heap up in the middle, and rise. */
  private enter(dt: number, king: RatKingPose): void {
    const S = RAT_SCENE, { age, pipe } = king, m = this.masses[0], p = king.masses[0];
    if (this.stage !== 'enter') {
      this.stage = 'enter'; this.sortOut(1);
      for (const r of this.rats) { r.state = 'gone'; r.dead = r.limp = 0; r.hold = 0; r.goal = null; }
      for (const o of this.masses) { o.grown = 0; o.core.mesh.visible = false; o.size = 1; o.spin = o.twist = 0; }
      m.y.splice(0, 5, ...SHAPES.heap[0]); m.z.splice(0, 5, ...SHAPES.heap[1]); m.wide.splice(0, 5, ...SHAPES.heap[2]);
      for (const c of this.cables) { c.grown = 0; c.made.mesh.visible = false; }
    }
    const away = Math.atan2(p.x - pipe.x, p.z - pipe.z);
    let on = 0;
    for (const r of this.rats) {
      // The lowest places are taken first.
      const starts = r.i === 0 ? S.first : r.i < 7 ? S.few + (r.i - 1) * 0.16 : S.flood + ((r.i - 7) / (RATS - 7)) * (S.knot - 0.9 - S.flood);
      if (r.state === 'gone' && age >= starts) {
        const wide = r.i < 7 ? 1 : 2.2;
        this.put(r, pipe.x + Math.cos(away) * (chance(r.i, 30) - 0.5) * wide, r.i > 6 && r.i % 3 === 0 ? 0.5 + chance(r.i, 31) : 0, pipe.z - Math.sin(away) * (chance(r.i, 30) - 0.5) * wide, away);
        r.state = 'free'; r.run = 1; r.pace = r.i === 0 ? 5.5 : 8.5 + r.order * 3.5; r.v.set(Math.sin(away) * r.pace, r.p.y ? 1 : 0, Math.cos(away) * r.pace);
      }
      if (r.state === 'free') {
        // Those that came first wait in the middle, noses up, and scatter a little.
        const w = r.i * 2.4, ring = r.i === 0 ? 0 : 1.0 + chance(r.i, 32) * 0.9;
        r.goal = { x: p.x + Math.sin(w) * ring, z: p.z + Math.cos(w) * ring };
        if (age > S.pile - 0.2 + r.order * 0.3 && Math.hypot(r.p.x - p.x, r.p.z - p.z) < 2.6) this.back(r);
      }
      if (r.state === 'on') on += r.hold;
    }
    const heap = on / RATS, knot = smoothstep(S.knot, S.rears, age), shout = smoothstep(S.scream - 0.1, S.scream + 0.15, age) * (1 - smoothstep(S.ends - 0.7, S.ends, age));
    m.grown = Math.max(m.grown, 0.25 + 0.75 * smoothstep(0, 1, heap)) * (heap > 0.02 ? 1 : 0);
    const shape = age < S.knot ? 'heap' : age < S.rears ? 'low' : age < S.ends - 0.4 ? 'rear' : 'crawl';
    m.place(dt, { shape, rate: age < S.rears ? 3 : 5.5, lift: 0, scream: Math.max(shout, knot * 0.25), feet: smoothstep(S.rears - 0.3, S.rears + 0.4, age), limp: 0, shake: knot * (1 - smoothstep(S.rears, S.scream, age)) * 0.6 + shout }, p.x, p.ground ?? 0, p.z, p.heading, this.clock);
    for (const [c, o] of this.cables.entries()) {
      // Tail finds tail: they grow out of the heap, wind up over it and pull tight.
      const out = smoothstep(S.knot - 0.2 + c * 0.07, S.rears + c * 0.04, age);
      o.made.mesh.visible = out > 0;
      if (!out) continue;
      m.on(o.u, o.root, o.dir);
      if (o.grown === 0) { o.tip.copy(o.root); o.bend.copy(o.root); o.tipV.set(0, 0, 0); o.bendV.set(0, 0, 0); }
      o.grown = out;
      const w = o.seed + age * 2.2, tight = 1 - smoothstep(S.rears - 0.2, S.scream, age), r = lerp(3.0, 0.8, tight);
      const far = Math.atan2(o.dir.x, o.dir.z) * (1 - tight) + w * tight;
      a.set(p.x + Math.sin(far) * r * 0.7, m.root.y + lerp(3.6, 2.8, tight), p.z + Math.cos(far) * r * 0.7);
      b.set(p.x + Math.sin(far + 0.4) * r, m.root.y + lerp(3.2 + shout * 1.4 + Math.sin(age * 9 + c) * 0.4, 2.2, tight), p.z + Math.cos(far + 0.4) * r);
      this.spring(dt, o, 90, 11); this.lay(o, this.clock, 0.15 + shout * 0.12, 1.25);
    }
    const passed = (t: number) => this.last.age < t && age >= t;
    if (passed(S.scream)) this.say('scream', m.root, 1);
    if (passed(S.knot)) this.say('squelch', m.root, 1);
  }

  /** The water takes it: it holds on, loses its grip, is carried round to the middle, wrung out and sucked down. Only its tails stay, caught on the bars. */
  private die(dt: number, king: RatKingPose): void {
    const W = WHIRL, done = king.stage === 'dead', age = done ? 99 : king.age, m = this.masses[0], p = king.masses[0], { grate, water } = king, { way, turn, sink } = king.whirl ?? { way: 1, turn: 0, sink: done ? 1 : 0 };
    const passed = (t: number) => this.last.age < t && age >= t;
    if (this.stage !== 'die') { this.stage = 'die'; if (this.count !== 1) this.sortOut(1); for (const r of this.rats) { if (r.state !== 'on') this.back(r); r.goal = null; r.dive = 0; } m.grown = 1; m.size = 1; this.last.age = -1; }
    for (const o of [this.masses[1], this.masses[2]]) o.core.mesh.visible = false;
    if (done && this.last.stage === 'dead') return;
    const slips = smoothstep(W.pulls - 0.3, W.pulls + 0.5, age), over = smoothstep(W.sinks - 1.2, W.sinks, age), shout = smoothstep(0.1, 0.4, age) * (1 - 0.45 * smoothstep(W.pulls, W.pulls + 1, age)) * (1 - smoothstep(0.5, 0.9, sink));

    for (const r of this.rats) {
      const tears = W.pulls + 0.7 + r.order * (W.sinks - W.pulls - 0.2), stays = r.i % 9 === 4;
      // Two of three are torn off on the way round. The rest goes down with it.
      if (r.state === 'on' && r.i % 3 && age >= tears && sink < 0.3) {
        m.on(r.slot.u, at, n); const w = Math.atan2(at.x - grate.x, at.z - grate.z) + (way * Math.PI) / 2;
        this.free(r, Math.sin(w) * 5 + n.x * 3, 2.5 + r.order * 2, Math.cos(w) * 5 + n.z * 3); r.whirls = 0;
        if (r.i % 5 === 0) this.say('gore', r.p, 0.4);
      }
      if (r.state !== 'free') continue;
      // They swim for their lives, and it does not help.
      const dx = r.p.x - grate.x, dz = r.p.z - grate.z, far = Math.hypot(dx, dz) || 0.01, w = Math.atan2(dx, dz);
      r.whirls += dt;
      if (r.dive > 0 || (far < (stays ? 2.5 : 1.5) && r.whirls > 0.4)) {
        if (!r.dive) this.say('squelch', r.p, 0.25);
        r.dive += dt; r.goal = null;
        const a_ = w + way * 6 * dt, near = Math.max(0.3, far - 0.9 * dt); r.p.x = grate.x + Math.sin(a_) * near; r.p.z = grate.z + Math.cos(a_) * near; r.v.set(0, 0, 0); r.yaw = a_ + (way * Math.PI) / 2;
        if (r.dive > 0.7) r.state = 'gone';
        continue;
      }
      // Some are caught where the bars are bent, and drown there.
      if (stays && far > 2.5 && far < 3.1 && age > W.sinks - 1) { r.state = 'dead'; r.goal = null; r.v.set(0, 0, 0); continue; }
      const ahead = w + way * 0.7, next = Math.max(stays ? 2.9 : 0.6, far - 0.75 - r.whirls * 0.35);
      r.goal = { x: grate.x + Math.sin(ahead) * next, z: grate.z + Math.cos(ahead) * next }; r.pace = 6 + 4 / Math.max(1, far); r.jaw = 0.8;
      if (age > W.gone + 1.4) r.state = stays && far > 2.5 ? 'dead' : 'gone';
    }

    // Afloat, it sits as deep as the water lets it. Over the hole it stands up on end and goes.
    const ground = this.floor(p.x, p.z), base = Math.max(Math.hypot(p.x - grate.x, p.z - grate.z) < DEN.grate.r ? -2 : ground, (water - sag(king.spin ?? 0, Math.hypot(p.x - grate.x, p.z - grate.z)) - 0.75) * slips), down = sink * sink * 5.2;
    this.afloat += (base - this.afloat) * (age < 0.05 ? 1 : ease(9, dt));
    m.size = 1 - 0.42 * smoothstep(0, 0.8, sink); m.twist = turn;
    m.wring = way * (0.7 * slips + 1.9 * over);
    m.place(dt, { shape: age < W.pulls ? 'low' : sink > 0 || over > 0.5 ? 'fall' : 'crawl', rate: age < W.pulls ? 4 : 2.6, lift: Math.sin(age * 5.3) * 0.12 * slips * (1 - sink) - down, scream: shout, feet: 1 - slips, limp: 0.35 * smoothstep(0.4, 1, sink), shake: (1 - slips) * smoothstep(0, 0.5, age) * 0.9 + 0.25 }, p.x, this.afloat, p.z, p.heading, this.clock);
    if (sink >= 1) { m.core.mesh.visible = false; for (const r of this.rats) if (r.state === 'on') r.state = 'gone'; }

    if (passed(0.2)) this.say('scream', m.root, 1);
    if (passed(W.pulls)) { this.say('tear', m.root, 1); this.say('splash', m.root, 1); }
    if (passed(W.sinks)) this.say('scream', m.root, 0.8);
    if (passed(W.gone)) { this.say('splash', at.set(grate.x, water, grate.z), 1); this.say('last', at, 1); }

    for (const [c, o] of this.cables.entries()) {
      const w0 = Math.atan2(o.dir.x, o.dir.z), lets = W.pulls - 0.2 + c * 0.09, last = c % 2 === 0;
      if (sink < 1) m.on(o.u, o.root, o.dir); else { o.root.set(grate.x, m.root.y + 2.6, grate.z); o.dir.set(0, 1, 0); }
      o.made.mesh.visible = true; o.grown += (1 - o.grown) * ease(4, dt);
      const rim = (c / this.cables.length) * TAU, edge = DEN.grate.r + 1.5 + chance(c, 50) * 1.1;
      if (age < lets) {
        // Dug in. The harder the water pulls, the tauter they get.
        if (!o.grip || age < 0.05) { const w = w0 + (chance(c, 51) - 0.5) * 0.6, far = 3.1 + chance(c, 52) * 1.2; o.grip = { x: m.root.x + Math.sin(w) * far, z: m.root.z + Math.cos(w) * far }; }
        b.set(o.grip.x, this.floor(o.grip.x, o.grip.z) + 0.1, o.grip.z); a.lerpVectors(o.root, b, 0.5); a.y += 1.3 * (1 - age / lets) + Math.sin(age * 31 + o.seed) * 0.07;
        this.spring(dt, o, 160, 13); this.lay(o, age * 5, 0.05, 1.2, 0.05);
      } else if (last && (sink > 0.12 || sink >= 1)) {
        // The last hold it has: over the edge of the hole. They stay there when the rest is gone.
        const limp = smoothstep(0.9, 1, sink), out = edge * (1 - 0.12 * limp);
        b.set(grate.x + Math.sin(rim) * out, 0.1, grate.z + Math.cos(rim) * out); a.set(lerp(grate.x, b.x, 0.68), 0.34 + (1 - limp) * 0.5 + Math.sin(age * 37 + c) * 0.06 * (1 - limp), lerp(grate.z, b.z, 0.68));
        this.spring(dt, o, 240, 17); this.lay(o, o.seed * 3, 0.03, 1.15, -9);
      } else if (sink >= 1) o.made.mesh.visible = false;
      else {
        // They trail behind it as it spins, and stream upward as it goes down.
        const w = w0 - way * (0.5 + 0.7 * over), far = 2.3 + (c % 3) * 0.5, lash = Math.sin(age * 9 + o.seed) * 0.5;
        a.set(o.root.x + Math.sin(w0 - way * 0.3) * far * 0.6, o.root.y + 0.5 + lash * 0.5 + sink * 1.4, o.root.z + Math.cos(w0 - way * 0.3) * far * 0.6);
        b.set(o.root.x + Math.sin(w) * far * (1 - 0.5 * sink), o.root.y + 0.2 + lash + sink * 3, o.root.z + Math.cos(w) * far * (1 - 0.5 * sink));
        this.spring(dt, o, 75, 9); this.lay(o, age * 4, 0.12, 1.15, sink > 0 ? -9 : 0.09);
      }
    }
  }
  /** Height it floats at while the water has it. */
  private afloat = 0;

  // ---- what the fight asks

  flying(id: number, x: number, y: number, z: number): void {
    let f = this.air.get(id);
    if (!f) {
      const used = new Set([...this.air.values()].map((o) => o.slot));
      let slot = 0; while (used.has(slot)) slot++;
      if (slot >= AIR) return;
      this.air.set(id, (f = { slot, seen: true, x, z, age: 0 }));
    }
    f.seen = true;
    if (Math.hypot(x - f.x, z - f.z) > 0.001) { f.age += 1; f.x = x; f.z = z; }
    const t = this.clock * 9 + id * 2, o = this.turns, r = { ...this.rats[0], i: RATS + f.slot, turns: o, claw: 1, run: 0, limp: 0, jaw: 0.7, jolt: 0, order: 0.9 } as Rat;
    this.bend(r, 1);
    e1.set(id < 0 ? 1.4 + Math.sin(t * 2) * 0.3 : t, id * 1.3 + t * 0.2, Math.sin(t) * 0.5);
    this.herd.set(RATS + f.slot, m1.compose(a.set(x, y, z), q1.setFromEuler(e1), b.setScalar(1.6)), o);
    this.herd.done();
  }

  hand(): THREE.Vector3 { return this.tossed.clone(); }
  crown(i: number): THREE.Vector3 { const m = this.masses[i]; return new THREE.Vector3(m.root.x, m.root.y + (m.y[4] + 0.9) * m.size, m.root.z); }
  cable(k: number): THREE.Vector3 { const { points } = this.cables[0], f = clamp(k, 0, 1) * LINKS, i = Math.min(LINKS - 1, Math.floor(f)); return points[i].clone().lerp(points[i + 1], f - i); }

  struck(i: number, heading: number, force: number): THREE.Vector3 {
    const m = this.masses[i], w = heading + Math.PI - m.heading - m.twist, y = 0.05 + Math.random() * 0.45, r = Math.sqrt(1 - y * y), out = V();
    m.on(a.set(Math.sin(w) * r, y, Math.cos(w) * r), out, n);
    for (const o of this.rats) if (o.mass === i && o.state === 'on') { const d = o.p.distanceTo(out); if (d < 1.4) o.jolt = Math.min(1.2, o.jolt + force * (1 - d / 1.4) * 1.5); }
    return out;
  }

  dispose(): void { this.herd.dispose(); for (const m of this.masses) { (m.core.mesh.material as THREE.Material).dispose(); m.core.mesh.skeleton.dispose(); } for (const c of this.cables) { (c.made.mesh.material as THREE.Material).dispose(); c.made.mesh.skeleton.dispose(); } }
}

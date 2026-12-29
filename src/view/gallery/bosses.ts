import * as THREE from 'three';
import { ANCHOR, ANCHOR_ACTS, ANCHOR_DEATH, ANCHOR_SCENE } from '../../data/anchor';
import { ATTENDANT, ATTENDANT_ACTS, ATTENDANT_DEATH, ATTENDANT_SCENE, PROWL } from '../../data/attendant';
import { ACTS, BOSS, DEATH, HEADS, type HeadAct } from '../../data/boss';
import type { BossId } from '../../data/gallery';
import { HAUL, HAULER, HAULER_ACTS, HAULER_DEATH } from '../../data/hauler';
import { BEAR, BEAR_ACTS, BEAR_DEATH } from '../../data/polar';
import { CAPTAIN, CAPTAIN_ACTS } from '../../data/captain';
import { PUMPER, PUMPER_ACTS, PUMPER_DEATH } from '../../data/pumper';
import { RAT_ACTS, RAT_SCENE, RATKING } from '../../data/ratking';
import { ELEPHANT, ELEPHANT_ACTS, RING_ACTS, RING_DEATH, RING_SCENE, RINGMASTER } from '../../data/ringmaster';
import { lerp } from '../../sim/math';
import type { Polar } from '../../sim/polar';
import { AnchorBody } from '../anchor';
import { AttendantBody } from '../attendant';
import { BossBody, calm } from '../colossus';
import { ElephantBody } from '../elephant';
import { HaulerBody } from '../hauler';
import { CaptainBody } from '../captain';
import { PolarBody } from '../polar';
import { PumperBody } from '../pumper';
import { RatKingBody } from '../ratking';
import { RingmasterBody } from '../ringmaster';
import type { Shown } from './shown';

type Beat = 'windup' | 'hit' | 'recover';
type Beats = Record<Beat, number>;
/** All a body is told, as far as every boss is told the same. What only one of them wants is added in its row below. */
interface State { x: number; y: number; z: number; heading: number; speed: number; gait: number; act: string; phase: Beat; t: number; dead: number; scene: number; anger: number; health: number; aim: { x: number; z: number }; time: number; /** Which time it does the same thing. */ round: number }
interface Move { name: string; /** Runs through one of its acts again and again. */ act?: string; /** Metres a second it goes along. */ speed?: number; /** Its opening or its death instead, until this many seconds have passed. */ scene?: number; dead?: number; /** For an act that lasts as long as it takes: seconds. */ lasts?: number; anger?: number; /** Changes on top of it, with `k` the share of the phase that is over. */ also?(s: State, k: number): void }
interface Boss { tall: number; /** Metres across, for how far away it is looked at. */ wide: number; stride: number; acts: Record<string, Beats>; rest: string; moves: Move[]; make(): { root: THREE.Object3D; pose(dt: number, s: State): void; dispose?(): void }; /** Goes along +x and never turns. */ straight?: boolean }

const plain = { frozen: false, electric: false, burning: false, hurt: 0 };
/** Up and down again over a phase, `high` metres. */
const hop = (high: number) => (s: State, k: number) => { s.y = s.phase === 'hit' ? 4 * high * k * (1 - k) : 0; };
/** Runs only in the middle of an act. */
const rush = (speed: number) => (s: State) => { s.speed = s.phase === 'hit' ? speed : 0; };
const act = (name: string, id: string, more: Partial<Move> = {}): Move => ({ name, act: id, ...more });

/** How a head of the alligator takes part in what it does. */
function headed(s: State): ReturnType<typeof calm> {
  const p = calm(s.x, s.z), lost = s.dead >= 0;
  Object.assign(p, { speed: s.speed, gait: s.gait, charging: s.speed > 8, dead: s.dead });
  HEADS.forEach((id, i) => {
    const h = p.heads[id];
    Object.assign(h, { ...plain, health: s.health, dead: lost, aim: { x: s.x + (s.act === 'rest' ? 16 : BOSS.head + 1.5), z: s.z + (i - 1) * (s.act === 'rest' ? 5.6 : 2.4) } });
    // The heads take turns, or it would tear itself apart.
    if (s.act !== 'rest' && i === s.round % 3) Object.assign(h, { act: s.act as HeadAct, phase: s.phase, t: s.t });
  });
  return p;
}

export const KEEPERS: Record<BossId, Boss> = {
  colossus: {
    tall: 6, wide: 19, stride: BOSS.stride, acts: ACTS, rest: 'rest', straight: true,
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: 3 }, { name: 'Charge', speed: 12.5 }, act('Strike', 'strike'), act('Bite', 'chomp'), act('Toss', 'flip'), act('Vomit', 'vomit'), { name: 'Die', dead: DEATH.still + 2 }],
    make: () => { const b = new BossBody(() => 0); return { root: b.root, pose: (dt, s) => b.pose(dt, headed(s), s.time), dispose: () => b.dispose() }; },
  },
  hauler: {
    tall: 4.1, wide: 4.8, stride: HAULER.stride[0], acts: HAULER_ACTS, rest: 'move',
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: HAUL.walk }, { name: 'Run', speed: HAUL.run }, act('Charge', 'charge', { lasts: 1.8, also: rush(9) }), act('Swing', 'swing'), act('Throw a limb', 'throw'), act('Burst', 'burst', { anger: 1 }), act('Roar', 'roar'), act('Dazed', 'reel'), { name: 'Die', dead: HAULER_DEATH.still + 2 }],
    make: () => {
      const b = new HaulerBody(), ways = Array.from({ length: 11 }, (_, i) => (i / 11) * Math.PI * 2);
      return { root: b.root, pose: (dt, s) => { b.pose(dt, { ...plain, ...s, act: s.act as never, ways }, s.time); b.fly([]); }, dispose: () => b.dispose?.() };
    },
  },
  attendant: {
    tall: 6.2, wide: 7.4, stride: ATTENDANT.stride[0], acts: ATTENDANT_ACTS, rest: 'move',
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: PROWL.walk }, { name: 'Run', speed: PROWL.run }, act('Swipe', 'swipe'), act('Slam', 'slam'), act('Leap', 'leap', { also: hop(1.2) }), act('Roll', 'roll', { lasts: 2, also: rush(9) }), act('Call the swarm', 'call'), act('Dazed', 'reel'), { name: 'The change', scene: ATTENDANT_SCENE.ends + 0.6 }, { name: 'Die', dead: ATTENDANT_DEATH.still + 2 }],
    make: () => { const b = new AttendantBody(); return { root: b.root, pose: (dt, s) => b.pose(dt, { ...plain, ...s, act: s.act as never, car: null }, s.time), dispose: () => b.dispose?.() }; },
  },
  pumper: {
    tall: 2.1, wide: 2.4, stride: PUMPER.stride[0], acts: PUMPER_ACTS, rest: 'move',
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: 2.4 }, { name: 'Run', speed: 5.4 }, act('Flame', 'line'), act('Sweep', 'sweep'), act('Spin', 'spin', { also: (s, k) => { if (s.phase === 'hit') s.heading += k * Math.PI * 2; } }), act('Throw a can', 'toss'), act('Flare', 'shot'), act('Drink', 'drink'), { name: 'Die', dead: PUMPER_DEATH.still + 1 }],
    make: () => { const b = new PumperBody(); return { root: b.root, pose: (dt, s) => b.pose(dt, { ...plain, ...s, act: s.act as never, turns: 0, fire: 0, throws: 0, cans: 1, pump: s.dead < 0 ? null : { x: s.x - 2.6, y: 1.1, z: s.z - 1.6 } }, s.time), dispose: () => b.dispose?.() }; },
  },
  ratking: {
    tall: 4.8, wide: 7, stride: 3, acts: RAT_ACTS, rest: 'move',
    moves: [{ name: 'Stand' }, { name: 'Crawl', speed: RATKING.speed.whole }, act('Whip', 'whip'), act('Bite', 'bite'), act('Throw a rat', 'toss'), act('Roll', 'roll', { lasts: 1.8, also: rush(8) }), act('Dazed', 'stunned'), { name: 'It gathers', scene: RAT_SCENE.ends }],
    make: () => {
      const b = new RatKingBody(); b.floor = () => 0;
      return {
        root: b.root, dispose: () => b.dispose?.(),
        pose: (dt, s) => {
          const at = { x: s.x, z: s.z }, ahead = { x: s.x + Math.sin(s.heading) * 6, z: s.z + Math.cos(s.heading) * 6 };
          b.pose(dt, { ...plain, stage: s.scene >= 0 ? 'enter' : 'fight', age: Math.max(0, s.scene), masses: [{ ...at, heading: s.heading, speed: s.speed, act: s.act as never, phase: s.phase, t: s.t, from: at, to: ahead, ground: 0 }], joins: 0, health: s.health, water: 0, pipe: { x: s.x - 7, z: s.z - 5 }, grate: at, player: ahead }, s.time);
        },
      };
    },
  },
  anchor: {
    tall: 2.6, wide: 3.8, stride: ANCHOR.stride[0], acts: ANCHOR_ACTS, rest: 'move',
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: ANCHOR.walk }, { name: 'Run', speed: ANCHOR.run }, act('Slam', 'slam'), act('Scream', 'scream'), act('Smash', 'smash'), act('Forecast', 'forecast'), act('Lights out', 'dark'), act('Dazed', 'stunned'), act('Shocked', 'shocked'), { name: 'The change', scene: ANCHOR_SCENE.ends + 0.6 }, { name: 'Sign off', dead: ANCHOR_DEATH.down + 2 }],
    make: () => { const b = new AnchorBody(); return { root: b.root, pose: (dt, s) => b.pose(dt, { ...plain, ...s, act: s.act as never, lit: false, mic: null, pull: null }, s.time), dispose: () => b.dispose?.() }; },
  },
  ringmaster: {
    tall: 2.5, wide: 2.6, stride: RINGMASTER.stride[0], acts: RING_ACTS, rest: 'move',
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: RINGMASTER.walk }, { name: 'Run', speed: RINGMASTER.run }, { name: 'Limp', speed: RINGMASTER.limp, anger: 3 }, act('Whip', 'whip'), act('Hoops', 'hoops'), act('Throw his hat', 'hat', { lasts: 1.4 }), act('Call the elephant', 'call'), act('Dazed', 'stunned'), { name: 'The show begins', scene: RING_SCENE.ends + 0.6 }, { name: 'Last bow', dead: RING_DEATH.ends + 2 }],
    make: () => { const b = new RingmasterBody(); return { root: b.root, pose: (dt, s) => b.pose(dt, { ...plain, ...s, act: s.act as never, hatted: !(s.act === 'hat' && s.phase === 'hit'), lash: null }, s.time), dispose: () => b.dispose?.() }; },
  },
  elephant: {
    tall: 3.9, wide: 6.6, stride: ELEPHANT.stride, acts: ELEPHANT_ACTS, rest: 'walk',
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: ELEPHANT.walk }, act('Charge', 'charge', { lasts: 2, also: rush(11) }), act('Stomp', 'stomp'), act('Spray', 'spray'), act('Dazed', 'stunned'), act('Fall', 'fall', { lasts: 0.7 })],
    make: () => { const b = new ElephantBody(); return { root: b.root, pose: (dt, s) => b.pose(dt, { ...plain, ...s, act: s.act as never, battered: 0 }, s.time), dispose: () => b.dispose?.() }; },
  },
  captain: {
    tall: CAPTAIN.tall, wide: 5.4, stride: CAPTAIN.stride, acts: CAPTAIN_ACTS, rest: 'move',
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: CAPTAIN.walk }, { name: 'Run', speed: CAPTAIN.run }, act('Swing', 'swing'), act('Slam', 'slam'), act('Pull', 'pull', { lasts: 0.5 }), act('Throw', 'throw'), act('Blow the horn', 'horn'), act('Rush', 'rush', { lasts: 0.8, also: rush(10) }), act('Tear off the nets', 'tear'), act('Dazed', 'stunned'), { name: 'Without the nets', anger: 3 }],
    make: () => {
      const b = new CaptainBody();
      return {
        root: b.root, dispose: () => b.dispose?.(),
        pose: (dt, s) => b.pose(dt, { x: s.x, y: 0, lift: s.y, z: s.z, heading: s.heading, act: s.act as never, phase: s.phase, t: s.t, speed: s.speed, gait: s.gait, scene: -1, dead: -1, anger: s.anger, bared: s.anger ? 8 : 0, loose: s.anger > 2, way: s.heading, side: 1, hook: null, spot: s.act === 'slam' ? { x: s.x + Math.sin(s.heading) * 4.4, z: s.z + Math.cos(s.heading) * 4.4 } : null, tilt: 0, frozen: false, electric: false, burning: false, hurt: 0, health: s.health }, s.time),
      };
    },
  },
  polar: {
    tall: 4.3, wide: 5.6, stride: BEAR.stride, acts: BEAR_ACTS, rest: 'move',
    moves: [{ name: 'Stand' }, { name: 'Walk', speed: 2.6 }, { name: 'Run', speed: 8 }, act('Maul', 'maul'), act('Swing', 'club'), act('Hurl', 'hurl'), act('Breath', 'breath'), act('Slide', 'slide', { lasts: 1.4, also: rush(11) }), act('Pounce', 'pounce', { also: hop(0.6) }), act('Slam', 'slam'), act('Roar', 'roar'), act('Dazed', 'stunned'), { name: 'Rage', anger: 3 }, { name: 'Die', dead: BEAR_DEATH.still + 2 }],
    make: () => {
      const b = new PolarBody();
      return {
        root: b.root, dispose: () => b.dispose(),
        // It is told the bear of the fight itself, so here is one that has all it looks at.
        pose: (dt, s) => b.pose(dt, { x: s.x, z: s.z, lift: s.y, heading: s.heading, act: s.act, actPhase: s.phase, t: s.t, speed: s.speed, gait: s.gait, anger: s.anger, deadFor: s.dead, bared: s.anger * 3, under: false, scene: -1, caught: false, aim: s.aim, phase: 'fight', zombie: { ailing: { active: {} } } } as unknown as Polar, 0, s.time),
      };
    },
  },
};

/** Seconds between two rounds of an act, and that a body lies there before it gets up again. */
const REST = 0.9;

export class BossShown implements Shown {
  readonly tall: number; readonly wide: number; readonly moves: string[];
  root: THREE.Object3D;
  x = 0; z = 0;
  readonly turned: number;
  private body: ReturnType<Boss['make']>;
  private readonly it: Boss;
  private move: Move;
  private age = 0;
  private readonly s: State;

  constructor(id: BossId, private readonly group: THREE.Object3D) {
    const it = (this.it = KEEPERS[id]);
    this.tall = it.tall; this.wide = it.wide; this.moves = it.moves.map((m) => m.name); this.move = it.moves[0]; this.turned = it.straight ? Math.PI / 2 : 0;
    this.s = { x: 0, y: 0, z: 0, heading: 0, speed: 0, gait: 0, act: it.rest, phase: 'windup', t: 0, dead: -1, scene: -1, anger: 0, health: 1, aim: { x: 0, z: 8 }, time: 0, round: 0 };
    this.body = it.make(); this.root = this.body.root;
    group.add(this.root);
  }
  get heading(): number { return this.it.straight ? 0 : this.s.heading; }

  /** Dying and changing leave marks that only a new body is without. */
  private renew(): void { this.group.remove(this.root); this.body.dispose?.(); this.body = this.it.make(); this.root = this.body.root; this.group.add(this.root); }

  begin(i: number): void {
    if (this.move.dead || this.move.scene) this.renew();
    this.move = this.it.moves[i]; this.age = 0;
    this.s.y = this.s.round = 0;
  }

  step(dt: number, time: number): void {
    const { s, move, it } = this, rest = (): void => { s.act = it.rest; s.phase = 'windup'; s.t = 0; };
    this.age += dt;
    s.speed = move.speed ?? 0; s.anger = move.anger ?? 0; s.dead = s.scene = -1; s.time = time; s.health = move.anger ? 0.4 : 1;
    rest();
    const lasts = move.dead ?? move.scene;
    if (lasts !== undefined && this.age > lasts + REST) { this.age = 0; this.renew(); }
    if (move.dead !== undefined) { s.dead = Math.min(this.age, lasts!); s.health = 0; }
    else if (move.scene !== undefined) { if (this.age < move.scene) s.scene = this.age; }
    else if (move.act) {
      const beats = it.acts[move.act], whole = (['windup', 'hit', 'recover'] as const).map((p) => ({ p, long: beats[p] || (p === 'hit' ? move.lasts ?? 0 : 0) })), all = whole.reduce((sum, o) => sum + o.long, 0);
      if (this.age > all + REST) { this.age = 0; s.round++; }
      let t = this.age;
      for (const { p, long } of whole) {
        if (t < long) { s.act = move.act; s.phase = p; s.t = t / long; break; }
        t -= long;
      }
    }
    const turn = s.heading;
    move.also?.(s, s.t);
    if (s.act === it.rest && move.act) s.y = 0;
    s.gait = (s.gait + (s.speed * dt) / (it.stride * lerp(1, 1.6, Math.min(1, s.speed / 8)))) % 1;
    if (it.straight) s.x += s.speed * dt; else { s.x += Math.sin(s.heading) * s.speed * dt; s.z += Math.cos(s.heading) * s.speed * dt; }
    s.aim = { x: s.x + Math.sin(turn) * 7, z: s.z + Math.cos(turn) * 7 };
    this.x = s.x; this.z = s.z;
    this.body.pose(dt, s);
    s.heading = turn + (it.straight ? 0 : (s.speed * dt) / 80);
  }

  remove(): void { this.group.remove(this.root); this.body.dispose?.(); }
}

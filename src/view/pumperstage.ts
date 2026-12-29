import * as THREE from 'three';
import { Kit } from '../assets/kit';
import { makeCan, makeStation, type Station as StationModel } from '../assets/station';
import { PROPS } from '../data/props';
import { PUMPER_ACTS, PUMPER_ATTACKS, PUMPER_DEATH, PUMPER_DRINKS, PUMPER_SCENE, type PumperAct, type PumperPhase } from '../data/pumper';
import { overHole, PIT, SOCKET } from '../data/station';
import { clamp, lerp } from '../sim/math';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';
import { gate } from './haulerstage';

export interface PumperPose {
  x: number; z: number; heading: number; speed: number; gait: number;
  /** `reel` with speed is the way to where he dies. */
  act: PumperAct; phase: PumperPhase; t: number;
  /** Which way round he turns with the fire: 1 if his heading grows, -1 if it shrinks, 0 if he does not turn. */
  turns: number;
  /** How much fire leaves the nozzle, 0 to 1. */
  fire: number;
  aim: { x: number; z: number };
  /** Cans that have left his hand in this throw, of how many. */
  throws: number; cans: number;
  anger: number;
  /** Seconds since the hose began to wind round him, or -1. */
  dead: number;
  /** Seconds into the opening, or -1. */
  scene: number;
  frozen: boolean; electric: boolean; burning: boolean;
  /** 0 to 1, just after he was hit. */
  hurt: number;
  health: number;
  /** Where the hose comes out of the pump. */
  pump: { x: number; y: number; z: number } | null;
}
/** What draws him, see pumper.ts in this folder. */
export interface PumperLook {
  readonly root: THREE.Object3D;
  /** Where fire breaks out on him in the last `pose`. */
  readonly popped?: readonly THREE.Vector3[];
  pose(dt: number, b: PumperPose, time: number): void;
  crown(): THREE.Vector3;
  foot(side: 'L' | 'R'): THREE.Vector3;
  /** The end of the nozzle, and which way it points. */
  muzzle(): { at: THREE.Vector3; way: THREE.Vector3 };
  /** Where his mouth is, for what he belches after a drink. */
  mouth?(): THREE.Vector3;
  /** Heading of the body as drawn: he turns to the camera to drink. */
  faces?(): number;
  /** The burning end of his flare, or null while it is out. */
  flare(): THREE.Vector3 | null;
  /** Where the can in his hand is, with its origin in the middle of its handle. False if he holds none. */
  can(out: THREE.Matrix4): boolean;
  /** A place on the hose, from 0 at the pump to 1 at the nozzle. It tears at `snapAt`. */
  hose(k: number): THREE.Vector3;
  readonly snapAt?: number;
  dispose?(): void;
}

/** Metres the view is away, with him close by and at his farthest and in the opening, and how far the player may be from its middle. */
const VIEW = { near: 24, far: 30, scene: 13.5, end: 20, wide: 9.5, deep: 4.6, /** Seconds it stays on what is left of him. */ lingers: 0.8 };
/** Seconds a gate takes to slide, and the pump to come apart. */
const SLIDES = 1.1, BLOWS = 1.2;
/** Seconds between two licks of the stream. */
const LICK = 1 / 12;
/** The same as he spins, in radians. */
const SPIN_LICK = 0.08;

/** A ring on the ground where a can comes down. */
const RED = 0xff3a1c, GREEN = 0x7dff6a;

/** Height of the ground at a spot over what it was: less than 0 only in the hole. */
export function sunk({ level: { station: at }, pumper }: World, x: number, z: number): number { return at && pumper?.open && overHole(x - at.x, z - at.z) < 1.02 ? PIT.bottom : 0; }

/** Draws the fight at the gas station: the station itself, its gate, the man who works there, his fire, his cans, and the end of the pump. */
export class PumperStage {
  private readonly group = new THREE.Group();
  private body: PumperLook | null = null;
  private world!: World;
  private station: StationModel | null = null;
  private way: THREE.Object3D | null = null;
  private shutWay = 0;
  private readonly cans: THREE.Object3D[] = [];
  private held: THREE.Object3D | null = null;
  private readonly rings: THREE.Mesh[] = [];
  private light!: THREE.PointLight;
  private kicked = 9;
  private blown = 0;
  private flash = 0;
  private lick = 0;
  private burnt = 0;
  shake = 0;
  private heave = 0;
  private heaved = 9;
  /** 0 while the view follows the player, 1 while it holds both of them. */
  private watched = 0;
  private apart = 0;
  /** 1 in the opening, and as he dies. */
  private close = 1;
  private readonly at = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();

  constructor(scene: THREE.Scene, private readonly effects: Effects, private readonly floor: (x: number, z: number) => number, private readonly make: () => PumperLook, /** Clears away what lay on ground that is gone. */ private readonly gone: (over: (x: number, z: number) => boolean) => void) {
    scene.add(this.group);
    // Always there, since another light would mean new shaders for everything.
    this.light = new THREE.PointLight(0xff4a1c, 0, 8, 1.7);
    scene.add(this.light);
  }

  reset(world: World): void {
    // The hole in the ground belongs to every street, so it is shut again first.
    this.station?.blow(0);
    this.world = world;
    this.body?.dispose?.();
    this.group.clear();
    this.body = this.way = this.station = this.held = null;
    this.cans.length = this.rings.length = 0;
    this.watched = this.shake = this.heave = this.flash = this.apart = this.blown = this.lick = this.burnt = 0;
    this.heaved = this.kicked = 9; this.close = 1;
    this.light.intensity = 0;
    const at = world.level.station;
    if (!at) return;
    this.station = makeStation();
    // The lot is as high as a kerb.
    this.group.position.y = this.floor(at.x, at.z + 3);
    this.station.group.position.set(at.x, 0, at.z);
    this.station.group.traverse((o) => { if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) o.castShadow = o.receiveShadow = true; });
    this.shutWay = world.gates.way ? 1 : 0;
    this.way = gate(at.way);
    this.body = this.make();
    this.body.root.visible = false;
    this.held = makeCan('handle'); this.held.visible = false;
    this.group.add(this.station.group, this.way, this.body.root, this.held);
    this.slide(0);
  }

  /** What has to be on the graphics card before the fight. */
  rare(): THREE.Object3D[] {
    if (!this.body || !this.held) return [];
    const all = [this.body.root, this.held];
    for (const o of all) o.visible = true;
    return all;
  }

  /** Where his bar stands. */
  brow(): THREE.Vector3 { const h = this.world.pumper!; return this.at.set(h.x, 2.45, h.z); }
  /** The ways a current takes through him. */
  wires(): THREE.Vector3[][] {
    const h = this.world.pumper!, b = this.body;
    if (!b) return [];
    const l = b.foot('L'), r = b.foot('R'), top = b.crown(), hips = new THREE.Vector3(h.x, 1, h.z), hand = b.muzzle().at;
    return [[l, hips, top], [r, hips, hand], [hand, hips, top], [l, hips, r]];
  }

  // ---- what happens

  handle(e: GameEvent): void {
    const { effects, world } = this, h = world.pumper, at = world.level.station;
    switch (e.type) {
      case 'stationShuts': this.jolt(0.15); break;
      case 'pumperScene':
        if (e.beat === 'kick') { this.kicked = 0; this.jolt(0.3); if (at) effects.dust(at.x, at.z + 0.4, 1); }
        if (e.beat === 'open') { this.jolt(0.5); if (at) for (let i = 0; i < 4; i++) effects.dust(at.x + (i - 1.5) * 0.9, at.z + 0.7, 1.4); }
        if (e.beat === 'nozzle' && at) { this.jolt(0.15); effects.scrape(at.x + SOCKET.x, 0.9, at.z + SOCKET.z, -2, 6); }
        break;
      case 'pumperRoar': this.jolt(0.45); break;
      case 'pumperStep': { const p = this.body?.root.visible ? this.body.foot(e.side) : this.at.set(e.x, 0, e.z); if (e.force > 0.5) effects.dust(p.x, p.z, 0.45); break; }
      case 'pumperFire': this.jolt(e.act === 'shot' ? 0.12 : 0.3); if (e.act === 'shot' && h) this.dart(h.aim); break;
      case 'pumperGulp': {
        // He grows stronger with every gulp.
        const c = this.body?.crown() ?? this.at.set(e.x, 1.8, e.z);
        effects.motes(c.x, 1.2, c.z, 14, GREEN);
        effects.label(`+${Math.round((PUMPER_DRINKS.heals / e.of) * 100)}%`, e.x + (e.n % 2 ? 0.5 : -0.5), 2.7, e.z, '#7dff6a');
        break;
      }
      case 'pumperHeals': effects.ring(e.x, e.z, 1.8, GREEN); this.jolt(0.35); break;
      case 'canLands': effects.dust(e.x, e.z, 0.7); this.jolt(0.08); break;
      case 'zombieHit': if (h?.zombie.id === e.id) this.flash = Math.max(this.flash, clamp(e.damage / 60, 0.35, 1)); break;
      case 'pumperDied': effects.label(`+${e.xp} XP`, e.x, 2.9, e.z, '#ffd84a'); this.jolt(0.4); break;
      case 'pumperBeat':
        if (e.beat === 'pull') this.jolt(0.18);
        if (e.beat === 'snap') { this.jolt(0.4); const p = this.torn(); for (let i = 0; i < 3; i++) effects.scrape(p.x, p.y, p.z, (i - 1) * 3, 6); }
        if (e.beat === 'lit') { const p = this.torn(); effects.splashFire(p.x, p.z, 0.9); }
        if (e.beat === 'pump' && at) this.explode(at.hole.x, at.hole.z, at.pump);
        if (e.beat === 'burns' && this.body) { const c = this.body.crown(); effects.splashFire(c.x, c.z, 1.3); this.jolt(0.4); }
        if (e.beat === 'falls') { const f = this.body?.foot('L') ?? this.at.set(e.x, 0, e.z); effects.dust(f.x, f.z, 1.2); this.jolt(0.2); }
        break;
    }
  }

  private torn(): THREE.Vector3 { return this.body!.hose(this.body!.snapAt ?? 0.5); }

  /** The pump and all that is under it. */
  private explode(x: number, z: number, pump: { x: number; z: number }): void {
    const { effects } = this, over = (px: number, pz: number) => sunk(this.world, px, pz) < 0;
    effects.hollow(over); this.gone(over);
    effects.blast(pump.x, pump.z, 5.2);
    effects.ring(x, z, 7, 0xffb070);
    effects.splashFire(pump.x, pump.z, 3.6);
    for (let i = 0; i < 7; i++) effects.tremor(x + Math.sin(i * 0.9) * 3.4, z + Math.cos(i * 0.9) * 2.7, 1);
    effects.slam(x, z, 3.4);
    this.jolt(1.3); this.stomp(0.6);
  }

  /** A short lance of fire at a can. */
  private dart(to: { x: number; z: number }): void {
    const n = this.nozzle(), far = Math.hypot(to.x - n.x, to.z - n.z);
    this.effects.stream(n.x, n.y, n.z, Math.atan2(to.x - n.x, to.z - n.z), far);
  }

  private nozzle(): THREE.Vector3 {
    const h = this.world.pumper!;
    // The lot is as high as a kerb, and he stands on it.
    return this.body?.root.visible ? this.body.muzzle().at.setY(this.body.muzzle().at.y + this.group.position.y) : new THREE.Vector3(h.nozzle.x, 1.1, h.nozzle.z);
  }

  private jolt(force: number): void { this.shake = Math.max(this.shake, force); }
  private stomp(metres: number): void { this.heave = metres; this.heaved = 0; }
  /** Metres the whole view is lowered by the last heavy step. */
  sink(): number { return -this.heave * Math.exp(-this.heaved * 7) * Math.sin(this.heaved * 24); }

  // ---- each frame

  update(dt: number, time: number): void {
    const { world, body, station } = this, at = world.level.station, h = world.pumper;
    this.heaved += dt; this.kicked += dt;
    if (!at || !body || !station) return;
    this.slide(dt);
    this.flash = Math.max(0, this.flash - dt * 6);
    const seen = h && !world.player.dead && (h.alive || (h.winds < PUMPER_DEATH.still + VIEW.lingers)) ? 1 : 0;
    this.watched += clamp(seen - this.watched, -dt * 0.6, dt * (h && h.scene >= 0 ? 1.4 : 0.9));
    station.setDoors(h ? h.doors : 0);
    station.rattle(this.kicked < 0.6 ? Math.exp(-this.kicked * 8) * Math.abs(Math.cos(this.kicked * 22)) : 0);
    station.takeNozzle(!!h && (h.scene < 0 || h.scene >= PUMPER_SCENE.nozzle));
    if (h?.open && this.blown < 1) { this.blown = Math.min(1, this.blown + dt / BLOWS); station.blow(Math.max(1e-3, this.blown)); }
    if (!h) { this.light.intensity = 0; return; }
    const d = Math.hypot(h.x - world.player.x, h.z - world.player.z);
    this.apart += (clamp((d - 6) / 13, 0, 1) - this.apart) * (1 - Math.exp(-2 * dt));
    // Close on him in the opening, and farther out again before the first fire.
    const want = h.scene >= 0 ? 1 - clamp((h.scene - PUMPER_SCENE.points) / 1.6, 0, 1) : 0;
    this.close += (want - this.close) * (1 - Math.exp(-3 * dt));
    const { active } = h.zombie.ailing;
    body.root.visible = true;
    if (dt > 0) body.pose(dt, {
      x: h.x, z: h.z, heading: h.heading, speed: h.speed, gait: h.gait, act: h.act, phase: h.actPhase, t: h.t, turns: h.turning, fire: h.fire, aim: h.aim,
      throws: h.throws, cans: h.targets.length, anger: h.anger, dead: h.winds, scene: h.scene, frozen: !!active.ice, electric: !!active.electric, burning: !!active.fire, hurt: this.flash, health: h.share,
      pump: { x: at.x + SOCKET.x, y: SOCKET.y, z: at.z + SOCKET.z },
    }, time);
    for (const p of body.popped ?? []) this.effects.flame(p.x, p.y, p.z, 1.4);
    this.fire(dt);
    this.throwing(time);
    this.dying(dt);
    const torch = body.flare();
    if (torch) { this.light.position.set(torch.x, torch.y + 0.5, torch.z + 0.3); this.light.intensity = 9 + Math.sin(time * 31) * 2 + Math.sin(time * 47) * 1.5; } else this.light.intensity = 0;
  }

  /** Which way the last lick of a spin went. */
  private spun: number | null = null;

  /** What comes out of the nozzle. */
  private fire(dt: number): void {
    const h = this.world.pumper!, { effects } = this;
    if (h.act === 'spin' && h.flaming) {
      // He turns so fast that there has to be a new lick for every few degrees, not for every so many moments.
      const n = this.nozzle(), gone = this.spun === null ? 0 : h.way - this.spun, licks = this.spun === null ? 1 : Math.floor(Math.abs(gone) / SPIN_LICK);
      for (let i = 1; i <= licks; i++) effects.stream(h.x + Math.sin(h.way - gone * (1 - i / licks)) * 0.9, n.y, h.z + Math.cos(h.way - gone * (1 - i / licks)) * 0.9, h.way - gone * (1 - i / licks), Math.max(1, h.reach), 0.45);
      if (licks) this.spun = h.way;
      return;
    }
    this.spun = null;
    this.lick += dt;
    if (this.lick < LICK) return;
    this.lick %= LICK;
    if (!h.alive) return;
    const n = this.nozzle(), way = h.phase === 'enter' ? h.heading : h.way;
    if (h.fire > 0 && h.phase === 'enter') effects.jet(n.x, n.y, n.z, way, Math.max(1, h.reach));
    else if (h.flaming) {
      if (h.act === 'burst') { effects.jet(n.x, n.y, n.z, h.heading, h.reach); effects.jet(n.x, n.y, n.z, h.heading, h.reach * 0.8); }
      else if (h.act === 'line') effects.cone(n.x, n.y, n.z, h.heading, Math.max(1, h.reach), PUMPER_ATTACKS.line.widens);
      else effects.stream(n.x, n.y, n.z, h.heading, Math.max(1, h.reach));
    } else if (h.act === 'drink') {
      const at = h.actPhase === 'recover' ? h.actTime - PUMPER_ACTS.drink.recover * 0.35 : -1, m = this.body?.mouth?.();
      if (m && at >= 0 && at < 0.3) effects.jet(m.x, m.y + 0.05, m.z, this.body?.faces?.() ?? h.heading, 1.2);
    } else if (h.phase === 'fight' && h.scene < 0) effects.tongue(n.x, n.y, n.z, 0.16);
  }

  /** The can in his hand, those in the air, and a ring where each comes down. */
  private throwing(time: number): void {
    const h = this.world.pumper!, held = this.held!;
    held.visible = this.body!.can(this.m);
    if (held.visible) this.m.decompose(held.position, held.quaternion, held.scale);
    while (this.cans.length < h.flying.length) {
      const can = makeCan(), ring = new THREE.Mesh(new THREE.RingGeometry(0.955, 1, 60).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.6, depthWrite: false }));
      can.traverse((o) => { o.castShadow = true; });
      ring.renderOrder = 3; ring.scale.setScalar(PROPS.gascan.explodes.radius);
      this.cans.push(can); this.rings.push(ring); this.group.add(can, ring);
    }
    this.cans.forEach((can, i) => {
      const c = h.flying[i];
      can.visible = !!c;
      if (c) { can.position.set(c.x, c.y, c.z); can.rotation.set(c.age * 7.5, c.id * 2.4 + c.age * 2, 0); }
    });
    // The ring stays until the can goes off.
    const spots = [...h.flying.map((c) => c.to), ...this.world.objects.filter((o) => o.prop === 'gascan')];
    while (this.rings.length < spots.length) { const r = this.rings[0].clone(); r.material = (this.rings[0].material as THREE.Material).clone(); this.rings.push(r); this.group.add(r); }
    this.rings.forEach((ring, i) => {
      ring.visible = !!spots[i];
      if (spots[i]) { ring.position.set(spots[i].x, 0.07, spots[i].z); (ring.material as THREE.MeshBasicMaterial).opacity = 0.42 + 0.25 * Math.sin(time * 14); }
    });
  }

  /** Fire along the hose both ways, over him, and round the hole. */
  private dying(dt: number): void {
    const h = this.world.pumper!, at = this.world.level.station!, body = this.body!, { effects } = this, w = h.winds, { snap, lit, burns, pump, out, falls } = PUMPER_DEATH;
    if (w < snap) return;
    this.burnt += dt;
    const go = this.burnt > 0.03 ? (this.burnt = 0, true) : false;
    if (!go) return;
    const tear = body.snapAt ?? 0.5, r = Math.random;
    // Fuel sprays from the torn end first.
    if (w < lit) { const p = body.hose(tear); effects.water(p.x, p.y, p.z, 0.4); }
    if (w >= lit && w < pump + 0.1) { const k = clamp((w - lit) / (pump - lit), 0, 1); for (let i = 0; i < 2; i++) { const p = body.hose(tear * (1 - k * (i ? r() : 1))); effects.flame(p.x, p.y + 0.1, p.z, 0.8); } }
    if (w >= lit && w < burns + 1.4) { const k = clamp((w - lit) / (burns - lit), 0, 1); for (let i = 0; i < 2; i++) { const p = body.hose(tear + 0.02 + (0.98 - tear) * k * (i ? r() : 1)); effects.flame(p.x, p.y + 0.1, p.z, 0.8); } }
    if (w >= burns && w < out + 0.6) {
      // From his feet to his head, lower as he goes down and out in the end.
      const top = body.crown(), foot = body.foot(r() < 0.5 ? 'L' : 'R'), force = clamp((out + 0.6 - w) / 1.6, 0, 1);
      for (let i = 0; i < 3; i++) if (r() < force + 0.1) { const k = r(); effects.flame(lerp(foot.x, top.x, k) + (r() - 0.5) * 0.4, Math.max(0.1, lerp(foot.y, top.y, k) - 0.15), lerp(foot.z, top.z, k) + (r() - 0.5) * 0.4, 0.9 + force * 0.7); }
      if (r() < 0.4) effects.tongue(top.x, top.y - 0.2, top.z, 1.1 * force + 0.2);
      this.light.position.set(top.x, 2, top.z);
    }
    if (w > falls && r() < 0.12) { const p = body.crown(); effects.ember(p.x, p.y, p.z); }
    // Small fires at the edge of the hole mark where it is.
    if (w >= pump + 0.5) for (const [i, a] of [0.4, 1.9, 3.3, 4.6, 5.6].entries()) if (r() < 0.35 - i * 0.03) effects.flame(at.hole.x + Math.cos(a) * at.hole.rx * 1.22, 0.1, at.hole.z + Math.sin(a) * at.hole.rz * 1.25, 0.55 + i * 0.06);
  }

  private slide(dt: number): void {
    const { gates, level } = this.world, { way } = level.station!, was = this.shutWay;
    this.shutWay = was + clamp((gates.way ? 1 : 0) - was, -dt / SLIDES, dt / SLIDES);
    if (was < 1 && this.shutWay === 1) this.jolt(0.25);
    const k = this.shutWay * this.shutWay * (3 - 2 * this.shutWay);
    this.way!.position.set(way.x, 0, (way.z0 + way.z1) / 2 - (way.z1 - way.z0) * 0.97 * (1 - k));
    this.way!.visible = this.shutWay > 0;
  }

  private get eased(): number { return this.watched * this.watched * (3 - 2 * this.watched); }
  /** Metres from the camera to the middle of the picture. */
  distance(usual: number): number {
    const h = this.world.pumper, end = h && h.winds >= 0 ? clamp(h.winds / 1.5, 0, 1) : 0;
    return lerp(usual, lerp(lerp(lerp(VIEW.near, VIEW.far, this.apart), VIEW.scene, this.close), VIEW.end, end), this.eased);
  }

  /** Where the middle of the picture should be: between the two, and never far from the player. In the opening it is on him, and at the end on him and the pump. */
  focus(x: number, z: number): { x: number; z: number } {
    const { pumper: h, player: p, level } = this.world;
    if (!h || this.watched <= 0) return { x, z };
    if (h.scene >= 0) return { x: lerp(x, h.x + (h.scene < PUMPER_SCENE.open ? 0 : 0.6), this.eased), z: lerp(z, h.z + lerp(2.6, 0.4, clamp((h.scene - PUMPER_SCENE.open) / 1.5, 0, 1)), this.eased) };
    if (!h.alive) { const { hole } = level.station!; return { x: lerp(x, (h.x + hole.x) / 2 - 0.6, this.eased), z: lerp(z, (h.z + hole.z) / 2 + 0.4, this.eased) }; }
    return { x: lerp(x, p.x + clamp((h.x - p.x) * 0.5, -VIEW.wide, VIEW.wide), this.eased), z: lerp(z, p.z + clamp((h.z - p.z) * 0.5, -VIEW.deep, VIEW.deep), this.eased) };
  }
}

/** Boxes in the shape of him, for a copy of the game without the models. */
export class PlainPumper implements PumperLook {
  readonly root = new THREE.Group();
  private readonly man = new THREE.Group();
  private readonly legs: THREE.Object3D[] = [];
  private readonly char: THREE.Object3D;
  private readonly torch = new Kit().box(0.04, 0.3, 0.04, 0, 0, 0, 0xc03020).glowBox(0.07, 0.07, 0.07, 0, 0.18, 0, 0xff6a40).build();
  private last!: PumperPose;
  constructor() {
    this.man.add(new Kit().box(0.5, 0.75, 0.3, 0, 1.15, 0, 0x9a2a1c).box(0.24, 0.26, 0.24, 0, 1.68, 0, 0x7d8a68).box(0.3, 0.08, 0.34, 0, 1.84, 0.05, 0xd8c9a0).box(0.12, 0.12, 0.6, -0.3, 1.3, 0.3, 0x7d8a68).box(0.12, 0.6, 0.12, 0.32, 1.1, 0, 0x7d8a68).build());
    for (const s of [1, -1]) { const leg = new THREE.Group(); leg.add(new Kit().box(0.18, 0.8, 0.2, 0, -0.4, 0, 0x26303c).build()); leg.position.set(s * 0.13, 0.8, 0); this.legs.push(leg); this.man.add(leg); }
    this.torch.position.set(0.32, 0.85, 0.2);
    this.man.add(this.torch);
    this.char = new Kit().box(0.6, 0.25, 1.5, 0, 0.12, 0, 0x14100e).box(0.26, 0.2, 0.26, 0, 0.12, 0.85, 0x100c0a).build();
    this.root.add(this.man, this.char);
  }
  pose(_dt: number, b: PumperPose): void {
    this.last = b;
    const down = b.dead > PUMPER_DEATH.falls;
    this.man.visible = !down; this.char.visible = down;
    for (const o of [this.man, this.char]) { o.position.set(b.x, 0, b.z); o.rotation.y = b.heading; }
    this.man.scale.y = b.dead > PUMPER_DEATH.knees ? 0.6 : 1;
    this.legs.forEach((l, i) => { l.rotation.x = Math.sin((b.gait + i / 2) * 6.283) * 0.6 * clamp(b.speed / 3, 0, 1); });
    this.torch.visible = b.scene < 0 ? b.dead < 0 : b.scene > PUMPER_SCENE.flare;
  }
  private spot(side: number, y: number, ahead: number): THREE.Vector3 { const { x, z, heading: a } = this.last; return new THREE.Vector3(x + Math.cos(a) * side + Math.sin(a) * ahead, y, z - Math.sin(a) * side + Math.cos(a) * ahead); }
  crown(): THREE.Vector3 { return this.last.dead > PUMPER_DEATH.falls ? this.spot(0, 0.2, 0.9) : this.spot(0, 1.8, 0); }
  foot(side: 'L' | 'R'): THREE.Vector3 { return this.spot(side === 'L' ? 0.13 : -0.13, 0, 0); }
  muzzle(): { at: THREE.Vector3; way: THREE.Vector3 } { return { at: this.spot(-0.3, 1.3, 0.75), way: new THREE.Vector3(Math.sin(this.last.heading), 0, Math.cos(this.last.heading)) }; }
  flare(): THREE.Vector3 | null { return this.torch.visible ? this.spot(0.32, 1.05, 0.2) : null; }
  can(out: THREE.Matrix4): boolean {
    const b = this.last;
    if (b.act !== 'toss' || b.phase === 'recover' || b.throws >= b.cans || (b.phase === 'hit' && b.t > PUMPER_ATTACKS.toss.leaves)) return false;
    out.makeRotationY(b.heading).setPosition(this.spot(0.35, 1.6, 0));
    return true;
  }
  hose(k: number): THREE.Vector3 {
    const from = this.last.pump ?? { x: this.last.x, y: 0, z: this.last.z }, to = this.spot(-0.3, 1.2, 0.3);
    return new THREE.Vector3(lerp(from.x, to.x, k), Math.max(0.05, lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * 0.9), lerp(from.z, to.z, k));
  }
}

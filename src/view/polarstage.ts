import * as THREE from 'three';
import { crystal, iceMaterial, MOST_CRACKS, RinkModel, type RinkView } from '../assets/rink';
import { ZooTrain } from '../assets/zootrain';
import { BEAR_ATTACKS, BEAR_CRASH, BEAR_DEATH, BEAR_SCENE } from '../data/polar';
import { RINK, SLABS, SLAB_MIDDLES } from '../data/rink';
import { clamp, lerp, makeRng, smoothstep } from '../sim/math';
import type { Polar } from '../sim/polar';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';
import type { LionPose } from './lion';
import type { PolarLook } from './polar';

/** Metres the view is away: with him close by and at his farthest, in the opening, while the train comes and at the end. */
const VIEW = { near: 24, far: 32, scene: 15.5, crash: 31, end: 25, wide: 8, deep: 4.5 };
const COLD = 0x9fdcff, RED = 0xff3a1c, PLATE_ICE = 0xbfe4f2;
const ease = (k: number) => k * k * (3 - 2 * k);
const TAU = Math.PI * 2;
interface Light { x: number; y: number; z: number; to: { x: number; z: number }; color: number; power: number; angle: number; far: number }
export interface LionLook { readonly root: THREE.Object3D; pose(o: LionPose): void; dispose?(): void }

const glows = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

/** Draws the fight on the ice: the pool and all that breaks in it, the bear, what is left of the lion, and the train. */
export class PolarStage {
  private readonly group = new THREE.Group();
  private rink: RinkModel | null = null; private body: PolarLook | null = null; private lion: LionLook | null = null; private own: ZooTrain | null = null;
  private world!: World; private base = 0;
  private readonly marks: { line: THREE.Mesh; fill: THREE.Mesh }[] = []; private readonly rings: THREE.Mesh[] = [];
  private lane!: THREE.Mesh; private breath!: THREE.Mesh; private glow!: THREE.Sprite; private shards!: THREE.InstancedMesh;
  private readonly flying: { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; spin: number; age: number; lasts: number }[] = [];
  private cracks: { x: number; z: number; r: number; k: number; age: number; lasts: number }[] = [];
  private flash = 0; private gate = 0; private shade = 0; private mist = 0; private watched = 0; private apart = 0; private wound = 0; private seen = false;
  private slabAt: THREE.Vector4[] = [];
  shake = 0;
  private readonly at = new THREE.Vector3(); private readonly luck = makeRng(31);

  constructor(private readonly scene: THREE.Scene, private readonly camera: THREE.Camera, private readonly effects: Effects, private readonly floor: (x: number, z: number) => number, private readonly make: () => PolarLook, private readonly makeLion: () => LionLook, private readonly zooTrain: () => ZooTrain | null) { this.scene.add(this.group); }

  private get boss(): Polar | null { return this.world?.bear ?? null; }

  reset(world: World): void {
    const same = this.world?.level === world.level && this.rink; this.world = world;
    const at = world.level.rink;
    this.body?.dispose?.(); this.lion?.dispose?.(); this.body = this.lion = null;
    this.group.clear(); this.marks.length = this.rings.length = this.flying.length = this.cracks.length = 0;
    this.flash = this.shade = this.mist = this.watched = this.apart = this.shake = this.wound = 0;
    if (!at) { this.rink = null; return; }
    this.base = this.floor(at.x, at.z); this.gate = world.gates.way ? 1 : 0;
    const rink = (this.rink = same || new RinkModel()); rink.group.position.set(at.x, this.base, at.z);
    this.body = this.make(); this.body.root.visible = false; this.lion = this.makeLion(); this.lion.root.visible = false;
    if (!this.zooTrain()) { this.own ??= new ZooTrain(); this.own.root.visible = false; this.group.add(this.own.root); }
    this.lane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glows(RED, 0.2)); this.lane.renderOrder = 3; this.lane.visible = false;
    this.breath = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 40, 24, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2), breathMaterial()); this.breath.visible = false; this.breath.renderOrder = 6; this.breath.frustumCulled = false;
    const luck = makeRng(5), shard = new THREE.BufferGeometry(); shard.setAttribute('position', new THREE.Float32BufferAttribute(crystal(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 1, 0), 1, 0.3, luck), 3)); shard.computeVertexNormals();
    this.shards = new THREE.InstancedMesh(shard, iceMaterial(), 220); this.shards.count = 0; this.shards.frustumCulled = false; this.shards.castShadow = true;
    this.glow = new THREE.Sprite(glowMaterial()); this.glow.visible = false; this.glow.renderOrder = 7;
    this.group.add(this.glow, rink.group, this.body.root, this.lion.root, this.lane, this.breath, this.shards);
    this.update(1e-4, 0);
  }

  /** What has to be on the graphics card before the fight. */
  rare(): THREE.Object3D[] {
    if (!this.rink || !this.body || !this.lion) return [];
    const all = [this.body.root, this.lion.root, this.lane, this.breath];
    for (const o of all) o.visible = true;
    return all;
  }
  brow(): THREE.Vector3 { const { boss: b } = this, c = this.body!.crown(); return this.at.set(b!.x, Math.max(c.y, this.base + 2.6) + 0.5, b!.z); }
  /** The ways a current takes through him. */
  currents(): THREE.Vector3[][] { const { body: b } = this; return b ? [[b.foot(0), b.heart(), b.crown()], [b.foot(1), b.heart(), b.foot(2)], [b.foot(3), b.crown()]] : []; }
  /** What the few real lights shine on, the most important first. The tank throws green light over the ice. */
  lights(): Light[] {
    const at = this.world?.level.rink, r = this.boss, p = this.world?.player;
    if (!at || !p || Math.hypot(p.x - at.x, p.z - at.z) > 32) return [];
    const out: Light[] = [], tank = r && r.flood > 0 ? 0 : 1, sees = r && !r.under ? r : null;
    if (sees) out.push({ x: sees.x + 1, y: 11, z: sees.z + 6, to: sees, color: 0xc4dcf4, power: 85, angle: 0.42, far: 26 });
    out.push({ x: at.x - 5, y: 5.2, z: at.z - 12, to: { x: at.x - 4, z: at.z + 1 }, color: 0x2fd0c4, power: 32 * tank, angle: 0.95, far: 26 }, { x: at.x + 7, y: 5.2, z: at.z - 12, to: { x: at.x + 6, z: at.z + 1 }, color: 0x2fd0c4, power: 32 * tank, angle: 0.95, far: 26 });
    out.push({ x: p.x - 2, y: 12, z: p.z + 5, to: p, color: 0xb4c8e8, power: 120, angle: 0.6, far: 24 });
    if (r && r.act === 'breath' && r.actPhase === 'hit') out[out.length - 1] = { x: r.jaws.x, y: 4, z: r.jaws.z, to: { x: r.jaws.x + Math.sin(r.wind) * 6, z: r.jaws.z + Math.cos(r.wind) * 6 }, color: 0x7fd4ff, power: 180, angle: 0.8, far: 20 };
    return out;
  }
  /** Metres the player floats while the flood has them. */
  lift(): number { const r = this.boss; return r ? 1.05 * smoothstep(BEAR_DEATH.takes - 0.3, BEAR_DEATH.takes + 0.7, r.deadFor) : 0; }

  private jolt(k: number): void { this.shake = Math.max(this.shake, k); }
  private crack(x: number, z: number, r: number, lasts = 6): void { const at = this.world.level.rink!; this.cracks = this.cracks.slice(-(MOST_CRACKS - 2)); this.cracks.push({ x: x - at.x, z: z - at.z, r, k: 0, age: 0, lasts }); }
  /** Splinters of ice thrown up from a spot. */
  private burst(x: number, y: number, z: number, n: number, force: number, big = 1): void {
    for (let i = 0; i < n; i++) { const a = this.luck() * TAU, v = force * (0.3 + this.luck()); if (this.flying.length > 215) this.flying.shift(); this.flying.push({ x: x + Math.sin(a) * 0.6, y, z: z + Math.cos(a) * 0.6, vx: Math.sin(a) * v, vy: force * (0.5 + this.luck() * 1.1), vz: Math.cos(a) * v, size: (0.14 + this.luck() ** 2 * 0.75) * big, spin: this.luck() * 12 - 6, age: 0, lasts: 2.5 + this.luck() * 3 }); }
    this.effects.motes(x, y + 0.4, z, Math.ceil(n / 3), PLATE_ICE);
  }

  // ---- what happens

  handle(e: GameEvent): void {
    const { effects, body, rink } = this, r = this.boss, at = this.world.level.rink;
    if (!rink || !body || !at) return;
    switch (e.type) {
      case 'rinkShuts': this.jolt(0.25); break;
      case 'bearScene':
        if (e.beat === 'paw') { this.jolt(0.9); this.burst(e.x, 0.1, e.z, 34, 6); effects.water(e.x, 0, e.z, 1.6); this.crack(e.x, e.z, 5, 30); effects.splash(e.x, 1.8, e.z, 0, 3, 26, 4); }
        if (e.beat === 'slams') { this.jolt(1); this.burst(e.x, 0.1, e.z, 20, 4); effects.slam(e.x, e.z, 1.4); effects.stain(e.x, e.z, 1.6); this.crack(e.x, e.z, 7, 30); }
        if (e.beat === 'bites') { this.jolt(0.4); effects.gush(e.x, e.z, 2); effects.splash(e.x, 1.4, e.z, 0, 3, 30, 5); }
        if (e.beat === 'under') { effects.water(e.x, 0, e.z, 1.8); this.jolt(0.5); effects.stain(e.x, e.z, 2.2); }
        if (e.beat === 'cracks') this.crack(r!.stage.player.x, r!.stage.player.z, 6, 30);
        break;
      case 'bearStep': if (e.force > 0.6) effects.dust(e.x, e.z, 0.5); this.jolt(0.05 + e.force * 0.1); break;
      case 'bearRoar': this.jolt(e.why === 'rage' ? 1 : 0.7); effects.ring(e.x, e.z, 7, COLD); if (e.why === 'rage') effects.frost(e.x, e.z, 4); break;
      case 'bearHit':
        if (e.act === 'maul') this.jolt(0.25);
        if (e.act === 'smash' || e.act === 'ram') { this.jolt(0.8); effects.slam(e.x, e.z, 1.3); }
        if (e.act === 'slam') { this.jolt(0.9); effects.slam(e.x, e.z, 1.6); this.burst(e.x, 0.1, e.z, 20, 4); }
        if (e.act === 'slide') effects.dust(e.x, e.z, 2);
        break;
      case 'bearDives': effects.water(e.x, 0, e.z, 2); this.burst(e.x, 0.1, e.z, 14, 3.4); this.jolt(0.4); break;
      case 'iceBulges': this.crack(e.x, e.z, 3.4, 5); this.jolt(0.25); break;
      case 'bearBursts': this.jolt(1); this.burst(e.x, 0.1, e.z, 44, 7.5, 1.3); effects.water(e.x, 0.1, e.z, 2.6); effects.ring(e.x, e.z, e.radius, COLD); this.crack(e.x, e.z, 6.5, 14); break;
      case 'bearLands': this.jolt(0.95); effects.slam(e.x, e.z, 1.5); effects.ring(e.x, e.z, e.radius, COLD); this.burst(e.x, 0.1, e.z, 16, 4); break;
      case 'bearCrashes': this.jolt(1); effects.slam(e.x, e.z, 1.4); this.burst(e.x, 0.6, e.z, 26, 5.5); if (!r!.broken) this.crack(e.x, e.z, 5, 12); break;
      case 'bearStunned': effects.label('Stunned', e.x, 4.4, e.z, '#ffe08a'); break;
      case 'lionLands': if (e.radius) { this.jolt(0.6); effects.slam(e.x, e.z, 1.1); effects.gush(e.x, e.z, 1.6); this.crack(e.x, e.z, 3, 8); } else effects.stain(e.x, e.z, 1.2); break;
      case 'bergBreaks': this.jolt(0.65); effects.frost(e.x, e.z, 2.4); this.burst(e.x, 1.4, e.z, 30, 5); break;
      case 'trestleCracks': this.jolt(0.7); effects.dust(e.x, e.z, 1.8); effects.label('The bridge is giving way', e.x, 6.2, e.z, '#ffe08a'); break;
      case 'plateBreaks': { const p = body.plate(e.i); this.burst(p.x, p.y - this.base, p.z, 16, 3.6, 0.8); if (e.melted) effects.water(p.x, p.y - this.base, p.z, 0.5); this.jolt(0.18); break; }
      case 'floeCracks': this.crack(e.x, e.z, 5, 1.6); this.jolt(0.35); break;
      case 'floeBreaks': this.jolt(0.8); effects.water(e.x, 0, e.z, 2.4); this.burst(e.x, 0.1, e.z, 30, 5, 1.4); break;
      case 'crashBeat': this.crash(e.beat, e.caught, e.x, e.z); break;
      case 'zombieHit': {
        if (e.kind !== 'polar' || !r || (!e.bullet && e.damage < 12)) break;
        this.flash = 1;
        const y = 1.2 + this.luck() * 1.6, x = e.x - Math.sin(e.heading) * 1.1, z = e.z - Math.cos(e.heading) * 1.1;
        // Ice splinters where there is still some on him, and he bleeds where there is none.
        if (this.luck() < (1 - r.bared / 9) * 0.75) { effects.motes(x, y, z, 2, PLATE_ICE); if (this.luck() < 0.5) this.burst(x, y, z, 1, 2, 0.5); } else effects.wound(x, y, z, e.heading, e.bullet ? 0.6 : 0.2);
        break;
      }
      case 'bearDied': effects.label('Snowflake is dying', e.x, 4.8, e.z, '#bfe8ff'); break;
      case 'bearBeat':
        if (e.beat === 'falls') { this.jolt(0.4); break; }
        if (e.beat === 'still') { effects.stain(e.x, e.z, 2.4); effects.gush(e.x, e.z - 1, 1.8); break; }
        if (e.beat === 'bursts') { this.jolt(1.3); for (let i = 0; i < 7; i++) { const x = at.x - 12 + i * 4; effects.water(x, 2.5, at.z + RINK.glass.z + 1, 3); this.burst(x, 2 + this.luck() * 4, at.z + RINK.glass.z + 1, 16, 8, 1.2); } }
        break;
    }
  }
  private crash(beat: string, caught: boolean, x: number, z: number): void {
    const { effects } = this, at = this.world.level.rink!, rail = at.z + RINK.bridge.z;
    switch (beat) {
      case 'gives': this.jolt(0.8); for (const i of RINK.weak) { const t = RINK.trestles[i]; effects.dust(at.x + t.x, at.z + t.z, 2.4); effects.slam(at.x + t.x, at.z + t.z, 0.8); } if (caught) effects.label('Caught under the bridge', x, 4.6, z, '#ffe08a'); break;
      case 'sags': this.jolt(1); for (let i = 0; i < 6; i++) { effects.slam(at.x - 6 + i * 2, rail, 1); effects.dust(at.x - 6 + i * 2, rail, 2.4); } this.crack(at.x - 1.5, rail, 9, 30); break;
      case 'comes': this.jolt(0.3); break;
      case 'meets': this.jolt(1.4); effects.blast(x, rail, caught ? 3.4 : 2.2); this.burst(x, 0.8, rail, 50, 9, 1.4); if (caught) { effects.gush(x, rail, 3); effects.label('Hit by a train', x, 5, z, '#ffe08a'); } break;
      case 'cracks': this.crack(at.x - 2, at.z - 5, 22, 30); this.crack(at.x + 6, at.z + 2, 16, 30); this.crack(at.x - 9, at.z + 3, 16, 30); this.jolt(0.8); break;
      case 'breaks': this.jolt(1.4); this.cracks = []; for (const m of SLAB_MIDDLES) { effects.water(at.x + m.x + 3, 0, at.z + m.z + 2.6, 1.8); this.burst(at.x + m.x + 3.6, 0, at.z + m.z, 9, 4.5, 1.2); } effects.water(x, 0, rail, 3); break;
    }
  }

  // ---- each frame

  update(dt: number, time: number): void {
    const { rink, body, lion, world } = this, at = world?.level.rink, r = this.boss;
    if (!rink || !body || !lion || !at) return;
    const own = (o: { x: number; z: number }) => ({ x: o.x - at.x, z: o.z - at.z });
    this.gate += ((world.gates.way ? 1 : 0) - this.gate) * (1 - Math.exp(-7 * dt)); this.flash = Math.max(0, this.flash - dt * 7);
    this.watched = clamp(this.watched + (r ? dt : -dt) / 1.2, 0, 1); this.apart += ((r ? clamp((Math.hypot(r.x - world.player.x, r.z - world.player.z) - 6) / 14, 0, 1) : 0) - this.apart) * (1 - Math.exp(-1.6 * dt));
    for (const c of this.cracks) { c.age += dt; c.k = Math.min(1, c.age * 3.2) * clamp((c.lasts - c.age) / 1.5, 0, 1); }
    this.cracks = this.cracks.filter((c) => c.age < c.lasts);
    // Under solid ice he is a shape. In open water it shows between the slabs, and through them.
    const shows = !r || !r.alive ? 0 : r.scene >= 0 ? (r.time < BEAR_SCENE.stalks + 2.6 ? 0.35 * smoothstep(0.6, 2, r.time) : r.time < BEAR_SCENE.under ? 0.8 : smoothstep(BEAR_SCENE.quiet + 1, BEAR_SCENE.cracks, r.time)) : r.under ? 1 : 0;
    this.shade += (shows - this.shade) * (1 - Math.exp(-5 * dt));
    let shade = r ? { ...own(r), heading: r.heading } : { x: 0, z: 0, heading: 0 };
    if (r && r.scene >= 0) {
      // He circles while the lion comes, waits below it, and at last goes for the player.
      const s = r.time, paw = own(r.stage.paw), p = own(r.stage.player), S = BEAR_SCENE, a = s * 1.1 + 2, near = smoothstep(1.6, S.leaps, s), goes = smoothstep(S.cracks - 0.6, S.bursts - 0.4, s), x = lerp(paw.x + Math.sin(a) * 6 * (1 - near), p.x, goes), z = lerp(paw.z + Math.cos(a) * 4 * (1 - near), p.z, goes);
      const way = goes > 0 ? Math.atan2(p.x - paw.x, p.z - paw.z) : lerp(a + Math.PI / 2, r.heading, near); shade = { x, z, heading: way };
    }
    const view: RinkView = {
      seen: this.under(r), time, holes: r && !r.broken ? r.holes.map((h) => ({ ...own(h), r: 1.9 * r.open(h) * clamp(h.age * 9, 0.4, 1) })) : [], cracks: this.cracks, shade: { ...shade, k: this.shade },
      broken: !!r?.broken, smashed: r?.smashed ?? SLABS.map(() => false), shakes: r?.shakes ?? null, bergs: r?.bergs ?? RINK.bergs.map(() => ({ up: true, age: 0 })), crash: r?.crash ?? -1, blows: r?.blows ?? [0, 0],
      crack: r && r.deadFor >= 0 ? 0.45 * smoothstep(BEAR_DEATH.falls + 0.7, BEAR_DEATH.falls + 1, r.deadFor) + 0.55 * smoothstep(BEAR_DEATH.still, BEAR_DEATH.bursts, r.deadFor) : 0, flood: r?.flood ?? 0, after: r && r.deadFor > BEAR_DEATH.takes ? world.player.z - at.z : -99, gate: this.gate,
    };
    rink.update(dt, view);
    this.drawTrain(dt, r, at); this.drawShards(dt); this.drawMarks(r, time);
    body.root.visible = !!r && (!r.under || this.arm(r) || (r.act === 'dive' && r.actPhase === 'windup') || r.lift > -3.3);
    this.glow.visible = false; this.lane.visible = !!r?.lane && r.alive; this.breath.visible = false;
    if (!r) { lion.root.visible = false; return; }
    if (body.root.visible) { body.pose(this.seen ? dt : 1, r, this.flash, time); body.root.position.y += this.base + this.arms(r); body.root.updateMatrixWorld(true); }
    this.seen = body.root.visible;
    this.drawLion(r, time);
    if (r.lane) { const { from, to, k } = r.lane, dx = to.x - from.x, dz = to.z - from.z; this.lane.position.set((from.x + to.x) / 2, this.base + 0.05, (from.z + to.z) / 2); this.lane.rotation.y = Math.atan2(dx, dz); this.lane.scale.set(BEAR_ATTACKS.slide.wide * 2, 1, Math.max(0.1, Math.hypot(dx, dz))); (this.lane.material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.2 * k; }
    if (r.act === 'slide' && r.actPhase === 'hit' && this.luck() < dt * 50) { this.effects.dust(r.x, r.z, 1.3); this.burst(r.x - Math.sin(r.way) * 2, 0.1, r.z - Math.cos(r.way) * 2, 1, 2.5, 0.6); }
    this.blow(r, dt, time);
    // Laid bare, the heart is what to shoot at: its light beats through his chest, whichever way he stands.
    const bare = r.alive && !r.under && r.anger === 3; this.glow.visible = bare;
    if (bare) { this.glow.position.copy(body.heart()); this.glow.parent!.worldToLocal(this.glow.position); const beat = Math.exp(-3.2 * ((world.time * 1.9) % 1)); this.glow.scale.setScalar(2.3 + beat * 1.1); this.glow.material.opacity = 0.5 + beat * 0.5; }
    // The wound drips, water runs off him, and in his rage cold smokes from the heart.
    if (r.alive && !r.under && (this.wound += dt) > 0.12) { this.wound = 0; const h = body.heart(); if (r.anger === 3) this.effects.chill(h.x, h.z); if (r.bared > 4) this.effects.spurt(h.x, h.y - this.base, h.z, r.heading + 1.4, 0.12); }
    if (r.flood > 0 && r.deadFor < BEAR_DEATH.over + 2 && this.luck() < dt * 26) { const p = world.player; this.effects.water(p.x + (this.luck() - 0.5) * 9, 1, p.z + (this.luck() - 0.5) * 6, 1.3); }
  }
  /** Where the two of them are on the screen, while they are behind the bridge. */
  private under(r: Polar | null): THREE.Vector4[] {
    const at = this.world.level.rink!;
    if (!r || (r.alive && (r.crash >= 0 || r.broken))) return [];
    return [r, this.world.player].map((o, i) => { const v = this.at.set(o.x, this.base + (i ? 1 : 1.7), o.z).project(this.camera), k = i || !r.under ? smoothstep(-2, -5, o.z - at.z) : 0; return new THREE.Vector4(v.x, v.y, i ? 0.24 : r.alive ? 0.62 : 0.8, k); });
  }
  /** Only an arm of him, or his head and shoulders, are up through the hole. */
  private arm(r: Polar): boolean { return r.scene >= BEAR_SCENE.paw - 0.1 && r.scene < BEAR_SCENE.under + 0.8; }
  private arms(r: Polar): number {
    if (r.scene < 0 || r.scene >= BEAR_SCENE.bursts) return 0;
    const s = r.scene, S = BEAR_SCENE; return 3.4 + lerp(-6.2, lerp(-4.5, -2.7, smoothstep(S.slams, S.bites, s)), smoothstep(S.paw - 0.12, S.paw + 0.1, s)) - 4 * smoothstep(S.under - 0.35, S.under + 0.35, s) ** 2;
  }

  private drawLion(r: Polar, time: number): void {
    const { root } = this.lion!, S = BEAR_SCENE, s = r.scene, { stage, lion: l } = r, limp: LionPose = { rise: 0.55, walk: 0, stalk: 0, headLow: 1.1, headTurn: 0.3, snarl: 0.5, roar: 0, eyes: 0, breath: 0 };
    root.visible = l.state !== 'gone' && !(s >= S.under + 0.6 && s < S.bursts) && (s >= 0 || !r.under || l.state === 'lies' || l.state === 'flies') && r.deadFor < BEAR_DEATH.bursts;
    if (!root.visible) return;
    if (s >= 0 && s < S.paw + 0.02) {
      // It comes over the ice, stops to roar, crouches and jumps. The paw is where the jump is highest.
      const way = Math.atan2(stage.player.x - stage.from.x, stage.player.z - stage.from.z), k = ease(clamp(s / S.roars, 0, 1)), leap = clamp((s - S.leaps) / (S.paw - S.leaps), 0, 1), walk = k * 3.6, roar = smoothstep(S.roars, S.roars + 0.3, s) - smoothstep(S.leaps - 0.75, S.leaps - 0.4, s), low = smoothstep(S.leaps - 0.6, S.leaps - 0.1, s) * (1 - leap);
      const from = { x: stage.from.x - Math.sin(way) * 1.2, z: stage.from.z - Math.cos(way) * 1.2 }, there = { x: from.x + Math.sin(way) * walk, z: from.z + Math.cos(way) * walk };
      this.lion!.pose({ rise: 1, walk: walk / 0.7, stalk: clamp(0.75 - roar * 0.5 + low * 0.6, 0, 1.2), headLow: 0.25 * (1 - roar), headTurn: 0, snarl: 0.8, roar: Math.max(roar, leap > 0 ? 0.9 : 0), eyes: 1, breath: time * 0.6 });
      root.position.set(lerp(there.x, stage.paw.x, leap), this.base + 2.1 * Math.sin((leap * Math.PI) / 2), lerp(there.z, stage.paw.z, leap)); root.rotation.set(-0.5 * leap * (1 - leap) * 2.5, way, 0, 'YXZ');
      return;
    }
    this.lion!.pose({ ...limp, breath: time * 0.2, headLow: 1.1 + 0.2 * Math.sin(time * 5) });
    const mouth = this.body!.mouth();
    if (s >= 0 && s < S.bursts) {
      // Struck out of the air, onto the ice, and then he has it.
      const slam = smoothstep(S.paw, S.slams, s), bitten = smoothstep(S.bites - 0.15, S.bites, s), spin = r.heading + slam * 1.6; root.position.set(stage.paw.x + Math.sin(r.heading) * 1.7 * slam, this.base + lerp(2.1 + 1.1 * Math.sin(slam * Math.PI), 0.42, slam * slam), stage.paw.z + Math.cos(r.heading) * 1.7 * slam);
      root.rotation.set(0, spin, lerp(0, 1.5, slam), 'YXZ'); if (bitten > 0) root.position.lerp(mouth.clone().add(new THREE.Vector3(0, 0.1, 0)), bitten);
      return;
    }
    if (l.state === 'jaws') {
      // Across his jaws, held by the middle, legs and head hanging down on both sides.
      const way = Math.atan2(mouth.x - r.x, mouth.z - r.z); root.rotation.set(0.25 * Math.sin(time * 6) * clamp(r.speed / 6, 0.1, 1), way + Math.PI / 2, 0.25, 'YXZ'); root.position.set(mouth.x, mouth.y - 1.05, mouth.z);
      return;
    }
    root.position.set(l.x, this.base + (l.state === 'lies' ? 0.4 : l.y), l.z); root.rotation.set(l.state === 'flies' ? l.age * 5 : 0, l.way, 1.5, 'YXZ');
  }

  private drawTrain(dt: number, r: Polar | null, at: { x: number; z: number }): void {
    const zoo = this.zooTrain(), train = zoo ?? this.own, front = r?.engine() ?? null, runs = !!r && (r.crash >= 0 || r.broken), rail = RINK.bridge;
    if (r && this.world.zoo && runs) this.world.zoo.train.held = true;
    if (!train) return;
    if (!zoo) train.root.visible = !!front || !!r?.broken;
    if (!runs) return;
    // Before it comes it is far away in the dark.
    const nose = front?.x ?? (r!.broken ? this.wreck : -60), sunk = front?.sunk ?? (r!.broken ? 1 : 0); if (front) this.wreck = front.x;
    const { x0, x1 } = rail.falls, half = (x1 - x0) / 2, long = Math.sqrt(half ** 2 - rail.y ** 2), turn = -rail.to - 40;
    const path = (m: number) => { let x = turn, y: number = rail.y, left = m; const flat = x0 - turn; if (left < flat) x += left; else { left -= flat; if (left < half) { x = x0 + (left / half) * long; y = rail.y * (1 - left / half); } else { x = x0 + long + left - half; y = 0; } } return { x: at.x + x, y, z: at.z + rail.z }; };
    // How far along the track its nose is, for a place on the ice.
    const along = nose < x0 ? nose - turn : nose < x0 + long ? x0 - turn + ((nose - x0) / long) * half : x0 - turn + half + nose - x0 - long;
    train.place(path, along, this.base + 0.05); train.update(dt, front && sunk <= 0 ? 16 : 0);
    // It goes through the ice nose first, and hangs there by its last cars.
    train.cars.forEach((car, i) => { const k = ease(sunk) * [1, 0.6, 0.18, 0][i]; car.position.y -= k * 2.7; car.rotation.z -= k * 0.42; car.rotation.x = k * [0.4, -0.35, 0.2, 0][i]; });
    if (front && sunk <= 0 && this.luck() < dt * 40) { const [engine] = train.cars; this.effects.ember(engine.position.x + 2, engine.position.y - this.base + 0.2, engine.position.z + this.luck() - 0.5); }
  }
  private wreck = 4;

  /** Where he is about to come down or up, and the rings he sends over the ice. */
  private drawMarks(r: Polar | null, time: number): void {
    const spots = r?.alive ? r.dangers : [];
    while (this.marks.length < spots.length) { const line = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 60).rotateX(-Math.PI / 2), glows(RED, 0.7)), fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), glows(RED, 0.2)); line.renderOrder = fill.renderOrder = 4; this.marks.push({ line, fill }); this.group.add(line, fill); }
    this.marks.forEach(({ line, fill }, i) => { const o = spots[i]; line.visible = fill.visible = !!o; if (!o) return; line.position.set(o.x, this.base + 0.07, o.z); line.scale.setScalar(o.radius); fill.position.set(o.x, this.base + 0.06, o.z); fill.scale.setScalar(Math.max(0.05, o.radius * o.k)); });
    const waves = r?.alive ? r.rings.filter((w) => w.r < 26) : [];
    while (this.rings.length < waves.length) { const g = new THREE.BufferGeometry(), out: number[] = [], luck = makeRng(this.rings.length + 3); for (let i = 0; i < 84; i++) { const a = (i / 84) * TAU, up = new THREE.Vector3(Math.sin(a) * 0.35, 1, Math.cos(a) * 0.35).normalize(); out.push(...crystal(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), up, 0.6 + luck() * 0.7, 0.1, luck)); } g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, ringMaterial()); m.frustumCulled = false; this.rings.push(m); this.group.add(m); }
    const at = this.world.level.rink!;
    this.rings.forEach((m, i) => { const o = waves[i]; m.visible = !!o; if (!o) return; m.position.set(o.x, this.base, o.z); const u = (m.material as THREE.ShaderMaterial).uniforms; u.r.value = o.r; u.time.value = time; u.pool.value.set(at.x, at.z, RINK.half.x, RINK.half.z); });
  }

  /** Splinters fly, turn, and lie there until they are gone. */
  private drawShards(dt: number): void {
    for (let i = this.flying.length - 1; i >= 0; i--) { const s = this.flying[i]; s.age += dt; if (s.age > s.lasts) { this.flying.splice(i, 1); continue; } s.vy -= 15 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < s.size * 0.12) { s.y = s.size * 0.12; if (s.vy < -2) s.vy *= -0.25; else s.vy = 0; s.vx *= 0.86; s.vz *= 0.86; s.spin *= 0.8; } }
    this.flying.forEach((s, i) => { const k = clamp((s.lasts - s.age) / 0.5, 0, 1) * s.size; m4.compose(this.at.set(s.x, this.base + s.y, s.z), q4.setFromEuler(e3.set(s.spin * s.age + i, i * 1.7, 1.3 + s.spin * s.age * 0.6)), s3.set(k, k, k)); this.shards.setMatrixAt(i, m4); });
    this.shards.count = this.flying.length; this.shards.instanceMatrix.needsUpdate = true;
  }

  /** His breath: a cone of white cold with snow in it, cut off where an iceberg stands. */
  private blow(r: Polar, dt: number, time: number): void {
    if (r.act !== 'breath' || r.actPhase === 'recover') { this.mist = 0; return; }
    const mouth = this.body!.mouth(), { arc, long } = BEAR_ATTACKS.breath;
    if (r.actPhase === 'windup') { if (this.luck() < dt * 30 * r.t) this.effects.motes(mouth.x, mouth.y - this.base, mouth.z, 1, COLD); return; }
    this.mist = Math.min(1, this.mist + dt * 5);
    const m = this.breath, u = (m.material as THREE.ShaderMaterial).uniforms, reach = long * this.mist, wide = Math.tan((arc * Math.PI) / 180) * long; m.visible = true;
    m.position.set(mouth.x, mouth.y, mouth.z); m.rotation.set(0.055, r.wind, 0, 'YXZ'); m.scale.set(wide, wide * 0.55, reach); u.time.value = time; u.wind.value.set(r.wind, (arc * Math.PI) / 180); u.power.value = this.mist * clamp((1 - r.t) * 9, 0, 1);
    // What an iceberg keeps off, it keeps off in a strip behind it.
    const at = r.jaws; this.slabAt = r.bergs.filter((b) => b.up).slice(0, 5).map((b) => new THREE.Vector4(b.x, b.z, Math.hypot(b.x - at.x, b.z - at.z), RINK.berg)); u.bergs.value.forEach((o: THREE.Vector4, i: number) => { const b = this.slabAt[i]; if (b) o.copy(b); else o.set(0, 0, 1e6, 0); }); u.jaws.value.set(at.x, at.z);
    // Fog that tumbles along with it.
    for (let i = 0; i < 4; i++) if (this.luck() < dt * 55) this.effects.gust(at.x, 1.5, at.z, r.wind + (this.luck() - 0.5) * 2 * ((arc * Math.PI) / 180) * 0.8, 15 + this.luck() * 8, 1.1);
    for (let i = 0; i < 3; i++) if (this.luck() < dt * 40) { const a = r.wind + (this.luck() - 0.5) * 0.3, d = 3 + this.luck() * 20, x = at.x + Math.sin(a) * d, z = at.z + Math.cos(a) * d; if (r.cover({ x, z }) < 0) this.effects.chill(x, z); }
    this.jolt(0.22);
  }

  // ---- the camera

  sink(): number { return 0; }
  distance(usual: number): number {
    const r = this.boss;
    if (!r) return usual;
    const S = BEAR_SCENE, fight = lerp(VIEW.near, VIEW.far, this.apart), scene = r.scene >= 0 ? 1 - smoothstep(S.cracks, S.bursts, r.scene) : 0, end = smoothstep(0.4, 2.4, r.deadFor), train = r.crash >= 0 ? smoothstep(0, 1, r.crash) * (1 - smoothstep(BEAR_CRASH.breaks, BEAR_CRASH.ends, r.crash)) : 0;
    return lerp(usual, lerp(lerp(lerp(fight, VIEW.crash, train), VIEW.scene, scene), VIEW.end, end), ease(this.watched));
  }
  /** Where the middle of the picture should be: between the two. On the lion in the opening, and toward the glass at the end. */
  focus(x: number, z: number): { x: number; z: number } {
    const { player: p } = this.world, r = this.boss, at = this.world.level.rink;
    if (!r || !at || this.watched <= 0) return { x, z };
    const k = ease(this.watched), S = BEAR_SCENE;
    if (!r.alive) { const lets = smoothstep(BEAR_DEATH.bursts, BEAR_DEATH.takes + 0.5, r.deadFor), to = { x: lerp(r.x, p.x, 0.25), z: Math.max(r.z, at.z - 9) + 2.2 }; return { x: lerp(to.x, p.x, lets), z: lerp(to.z, p.z - 1.5, lets) }; }
    const scene = r.scene >= 0 ? 1 - smoothstep(S.cracks, S.bursts, r.scene) : 0, train = r.crash >= 0 ? smoothstep(0, 1, r.crash) * (1 - smoothstep(BEAR_CRASH.breaks, BEAR_CRASH.ends, r.crash)) : 0, far = r.scene >= 0 ? p : r;
    const mid = { x: p.x + clamp((far.x - p.x) * 0.5, -VIEW.wide, VIEW.wide), z: p.z + clamp((far.z - p.z) * 0.5, -VIEW.deep, VIEW.deep) - 0.6 }, scenes = { x: lerp(r.stage.player.x, r.stage.paw.x, 0.72), z: lerp(r.stage.player.z, r.stage.paw.z, 0.72) - 0.4 }, wreck = { x: lerp(p.x, at.x - 2, 0.75), z: lerp(p.z, at.z - 8, 0.75) };
    const o = { x: lerp(lerp(mid.x, wreck.x, train), scenes.x, scene), z: lerp(lerp(mid.z, wreck.z, train), scenes.z, scene) };
    return { x: lerp(x, o.x, k), z: lerp(z, o.z, k) };
  }
}
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), s3 = new THREE.Vector3();

const NOISE2 = /* glsl */ `float h2(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n2(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h2(i), h2(i + vec3(1,0,0)), f.x), mix(h2(i + vec3(0,1,0)), h2(i + vec3(1,1,0)), f.x), f.y), mix(mix(h2(i + vec3(0,0,1)), h2(i + vec3(1,0,1)), f.x), mix(h2(i + vec3(0,1,1)), h2(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
/** Light round the bare heart. Seen through him, as he hides it from above. */
function glowMaterial(): THREE.SpriteMaterial {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, k = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  k.addColorStop(0, 'rgba(210,244,255,1)'); k.addColorStop(0.12, 'rgba(120,225,255,1)'); k.addColorStop(0.26, 'rgba(10,130,255,.92)'); k.addColorStop(0.55, 'rgba(0,50,190,.5)'); k.addColorStop(1, 'rgba(0,20,110,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, color: new THREE.Color(1.6, 1.6, 1.6), depthTest: false, depthWrite: false, transparent: true, fog: false });
}
/** Cold that streams out of him. It has its point at the origin and runs along +z. */
function breathMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
    uniforms: { wind: { value: new THREE.Vector2() }, time: { value: 0 }, power: { value: 0 }, jaws: { value: new THREE.Vector2() }, bergs: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 1e6, 0)) } },
    vertexShader: 'varying vec3 at, world; varying float edge; void main() { at = position; vec4 w = modelMatrix * vec4(position, 1.0); w.y = max(w.y, 0.12); world = w.xyz; vec3 n = normalize(normalMatrix * normal), v = normalize((viewMatrix * w).xyz); edge = abs(dot(n, v)); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 at, world; varying float edge; uniform float time, power; uniform vec2 jaws, wind; uniform vec4 bergs[5];${NOISE2}
      void main() {
        float d = distance(world.xz, jaws); vec2 way = (world.xz - jaws) / max(d, 0.01);
        for (int i = 0; i < 5; i++) { vec2 b = bergs[i].xy - jaws; float along = dot(b, way), off = abs(b.x * way.y - b.y * way.x); if (along > 0.0 && d > bergs[i].z - 0.2 && off < bergs[i].w) discard; }
        float a = atan(at.y, at.x), stream = n2(vec3(a * 2.6, d * 0.55 - time * 13.0, 1.0)) * 0.6 + n2(vec3(a * 7.0, d * 1.6 - time * 24.0, 4.0)) * 0.4, thin = smoothstep(34.0, 12.0, d) * smoothstep(0.0, 1.2, d);
        float snow = step(0.80, n2(vec3(world.x * 5.0, world.y * 5.0 + time * 3.0, world.z * 5.0 - time * 20.0))); float off = atan(way.x, way.y) - wind.x; off = abs(atan(sin(off), cos(off))) / wind.y; float soft = 1.0 - smoothstep(0.35, 0.95, off + (stream - 0.5) * 0.7);
        float alpha = (smoothstep(0.35, 0.85, stream) * 0.55 + 0.05) * thin * power * soft * smoothstep(0.0, 0.4, edge); snow *= soft;
        gl_FragColor = vec4(mix(vec3(0.10, 0.36, 0.62), vec3(0.55, 0.82, 1.0), stream) + snow * vec3(0.4, 0.45, 0.5), min(0.85, alpha + snow * 0.35 * thin * power));
        #include <colorspace_fragment>
      }`,
  });
}
/** A ring of spikes that shoot up out of the ice and sink back, only where there is a pool. */
function ringMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { r: { value: 1 }, time: { value: 0 }, pool: { value: new THREE.Vector4() } },
    vertexShader: 'uniform float r; uniform vec4 pool; varying vec3 n; varying float up; varying vec3 at; void main() { vec2 way = normalize(position.xz); vec3 p = vec3(position.x + way.x * (r - 1.0), position.y, position.z + way.y * (r - 1.0)); vec4 w = modelMatrix * vec4(p, 1.0); at = w.xyz; n = normalize(normal); up = position.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform vec4 pool; varying vec3 n; varying float up; varying vec3 at; void main() { vec2 d = abs(at.xz - pool.xy); if (d.x > pool.z || d.y > pool.w || d.x + d.y > pool.z + pool.w - 3.4) discard; float light = 0.35 + 0.65 * max(0.0, dot(n, normalize(vec3(-0.4, 0.8, 0.45)))); gl_FragColor = vec4(mix(vec3(0.10, 0.36, 0.50), vec3(0.62, 0.90, 1.0), clamp(up, 0.0, 1.0)) * light * 1.2, 1.0);\n#include <colorspace_fragment>\n}',
  });
}

/** Something in the shape of him, for a copy of the game without the models. */
export class PlainPolar implements PolarLook {
  readonly root = new THREE.Group(); private readonly body: THREE.Mesh; private readonly head: THREE.Mesh;
  constructor() {
    const m = new THREE.MeshLambertMaterial({ color: 0xc8c8b8, flatShading: true });
    this.body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 4), m); this.body.position.y = 1.7; this.head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 1.6), m); this.head.position.set(0, 2.4, 2.5);
    this.root.add(this.body, this.head); for (const [x, z] of [[0.6, 1.5], [-0.6, 1.5], [0.6, -1.4], [-0.6, -1.4]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.2, 0.6), m); l.position.set(x, 0.6, z); this.root.add(l); }
    this.root.traverse((o) => { o.castShadow = true; });
  }
  pose(_: number, b: Polar): void { this.root.position.set(b.x, b.lift, b.z); const rears = ['smash', 'slam', 'ram', 'roar'].includes(b.act) && b.actPhase === 'windup' ? b.t : 0; this.root.rotation.set(-rears * 0.8, b.heading, b.act === 'stunned' || b.deadFor > BEAR_DEATH.falls ? 2.8 : 0, 'YXZ'); this.root.updateMatrixWorld(true); }
  private spot(x: number, y: number, z: number): THREE.Vector3 { return this.root.localToWorld(new THREE.Vector3(x, y, z)); }
  plate(i: number): THREE.Vector3 { return this.spot((i % 3) - 1, 2.4, 1.5 - (i % 4)); }
  crown(): THREE.Vector3 { return this.spot(0, 3, 2.5); }
  mouth(): THREE.Vector3 { return this.spot(0, 2.2, 3.2); }
  heart(): THREE.Vector3 { return this.spot(0, 1.8, 0.4); }
  foot(i: number): THREE.Vector3 { return this.spot(i < 2 ? 0.6 : -0.6, 0.1, i % 2 ? 1.5 : -1.4); }
}
export class PlainLion implements LionLook {
  readonly root = new THREE.Group();
  constructor() { const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 2), new THREE.MeshLambertMaterial({ color: 0x9a7a48 })); m.position.y = 0.8; m.castShadow = true; this.root.add(m); }
  pose(): void {}
}

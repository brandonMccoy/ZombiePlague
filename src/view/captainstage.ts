import * as THREE from 'three';
import { MOST_HOLES, onArm, PierModel } from '../assets/pier';
import { shadeIn } from '../assets/river';
import { BLAZE, GAP, CAPTAIN, CAPTAIN_ATTACKS, CAPTAIN_DEATH as END, CAPTAIN_EDGE, CAPTAIN_SCENE as SCENE, FUEL } from '../data/captain';
import { CRATE, CRATES, HINGE, LAST, PIER, RIVER } from '../data/pier';
import type { Captain } from '../sim/captain';
import { clamp, lerp, makeRng } from '../sim/math';
import type { GameEvent, World } from '../sim/world';
import type { CaptainLook, CaptainPose } from './captain';
import type { Effects } from './effects';
import { OrcaBody } from './orca';

/** Metres the view is away: with him close by and at his farthest, under the pier, in the opening, at the end and on the way off. */
const VIEW = { near: 24, far: 32, under: 28, scene: 23, end: 18.5, after: 27, wide: 8, deep: 4.5 };
const RED = 0xff3a1c, TAU = Math.PI * 2;
const ease = (k: number) => k * k * (3 - 2 * k), smooth = (a: number, b: number, x: number) => ease(clamp((x - a) / (b - a), 0, 1));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
interface Light { x: number; y: number; z: number; to: { x: number; z: number }; color: number; power: number; angle: number; far: number }
const glows = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
/** The way the fins go round what is left of the pier, there on the inside and back on the outside. In metres from its foot. */
const ROUND = new THREE.CatmullRomCurve3([[-42, -13], [-54, -13.5], [-64, -12.5], [-67.5, -4], [-67.5, 5], [-63, 13.5], [-52, 14], [-41, 14], [-38, 18], [-50, 19.5], [-66, 18], [-73, 7], [-73, -7], [-66, -18], [-50, -18.5], [-39, -18]].map(([x, z]) => V(x, 0, z)), true, 'centripetal');

/** Draws the fight on the old pier: the deck and all that breaks off it, containers, the crane, fuel, fire and fog, him and the orcas. The boat is drawn by docksstage.ts. */
export class CaptainStage {
  private readonly group = new THREE.Group();
  private pier: PierModel | null = null; private body: CaptainLook | null = null; private orcas: OrcaBody[] = [];
  private world!: World; private base = 0;
  private readonly marks: { line: THREE.Mesh; fill: THREE.Mesh }[] = []; private lane!: THREE.Mesh; private shaky!: THREE.Mesh;
  private mist!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private glow!: THREE.Sprite; private readonly pools: THREE.Mesh[] = [];
  private flash = 0; private watched = 0; private apart = 0; private seen = false; private fell = -1; private tore: number[] = []; private wet = 0; private lick = 0; private smoke = 0; private hung = V(); private swims = 0; private fin = 0; private dark = 0; private strobe = 0; private drips = 0;
  /** How dark and how thick with fog it is, for the scene. */
  fog = 0;
  shake = 0;
  private readonly at = V(); private readonly luck = makeRng(53);

  constructor(private readonly scene: THREE.Scene, private readonly effects: Effects, private readonly floor: (x: number, z: number) => number, private readonly make: () => CaptainLook, private readonly boat: () => THREE.Object3D | null) { this.scene.add(this.group); }

  private get boss(): Captain | null { return this.world?.captain ?? null; }

  reset(world: World): void {
    const same = this.world?.level === world.level && this.pier; this.world = world;
    const at = world.level.pier;
    this.body?.dispose?.(); this.body = null; for (const o of this.orcas) o.dispose(); this.orcas = [];
    this.group.clear(); this.marks.length = this.pools.length = 0; this.tore = [];
    this.flash = this.watched = this.apart = this.shake = this.fog = this.dark = this.strobe = 0; this.fell = -1;
    if (!at) { this.pier?.dispose(); this.pier = null; return; }
    this.base = this.floor(at.x, at.z);
    const pier = (this.pier = same || new PierModel()); pier.root.position.set(at.x, this.base, at.z); pier.flood(true); pier.hole([]); pier.arm(0, 0);
    this.hung.set(-24, 8.6, -14.5);
    this.body = this.make(); this.body.root.visible = false;
    this.lane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glows(RED, 0.2)); this.lane.renderOrder = 23; this.lane.visible = false;
    this.shaky = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glows(RED, 0.16)); this.shaky.renderOrder = 23; this.shaky.visible = false;
    this.mist = new THREE.Mesh(new THREE.PlaneGeometry(190, 150).rotateX(-Math.PI / 2), mistMaterial()); this.mist.position.set(at.x - 40, this.base + 1.1, at.z); this.mist.renderOrder = 20; this.mist.visible = false;
    this.glow = new THREE.Sprite(glowMaterial()); this.glow.visible = false; this.glow.renderOrder = 22;
    for (const o of FUEL) { const m = new THREE.Mesh(pool(this.luck), oil()); m.position.set(at.x + o.x, this.base + 0.022, at.z + o.z); m.visible = false; this.pools.push(m); this.group.add(m); }
    this.orcas = Array.from({ length: 4 }, (_, i) => { const o = new OrcaBody(i % 2); o.root.visible = false; this.group.add(o.root); return o; });
    this.group.add(pier.root, this.body.root, this.lane, this.shaky, this.mist, this.glow);
    this.update(1e-4, 0);
  }

  /** What has to be on the graphics card before the fight. */
  rare(): THREE.Object3D[] {
    if (!this.pier || !this.body) return [];
    const all = [this.body.root, this.lane, this.mist, this.glow, ...this.orcas.map((o) => o.root), ...this.pools];
    for (const o of all) o.visible = true;
    return all;
  }
  brow(): THREE.Vector3 { const { boss: b } = this, c = this.body!.crown(); return this.at.set(b!.x, Math.max(c.y, this.base + 2.2) + 0.45, b!.z); }
  /** Whether he is lost in the fog. */
  get hidden(): boolean { const r = this.boss, p = this.world.player; return !!r && r.fog > 0.5 && Math.hypot(r.x - p.x, r.z - p.z) > 8.5; }
  currents(): THREE.Vector3[][] { const { body: b } = this; return b ? [[b.foot(0), b.heart(), b.crown()], [b.foot(1), b.heart(), b.hand('L')], [b.hand('R'), b.iron()]] : []; }

  private near(): boolean { const at = this.world?.level.pier, p = this.world?.player; return !!at && !!p && (!!this.boss || Math.hypot(p.x - (at.x - 24), p.z - at.z) < 34); }
  /** What the few real lights shine on, the most important first. */
  lights(): Light[] {
    const at = this.world?.level.pier, r = this.boss, p = this.world?.player;
    if (!at || !p || !this.pier || !this.near()) return [];
    const out: Light[] = [], day = 1 - this.dark, up = r && this.body && r.lift > -3.4;
    if (up && day > 0.02) out.push({ x: r.x + 1, y: 11, z: r.z + 6, to: r, color: 0xc4d6f0, power: 92 * day, angle: 0.42, far: 26 });
    if (up && day <= 0.5 && r.alive) { const l = this.body!.lamp(); out.push({ x: l.x, y: l.y + 1.4, z: l.z + 0.4, to: { x: r.x, z: r.z + 0.3 }, color: 0xffa040, power: 46, angle: 1.15, far: 11 }); }
    out.push({ x: p.x - 2, y: 12, z: p.z + 5, to: p, color: 0xb4c8e8, power: lerp(105, 62, this.dark), angle: 0.6, far: 24 });
    // Whatever burns closest to the two of them.
    const wreck = this.wreck(), hot = [...(r?.fires ?? []).filter((f) => f.age > 0.1), ...(r?.pools ?? []).flatMap((left, i) => (left > 0 ? [r!.at(FUEL[i])] : []))].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0], beat = 0.85 + 0.15 * Math.sin(this.lick * 11) * Math.sin(this.lick * 4.7);
    if (wreck) out.push({ x: wreck.x, y: wreck.y - this.base + 2.6, z: wreck.z + 1, to: { x: lerp(wreck.x, p.x, 0.45), z: lerp(wreck.z, p.z, 0.45) }, color: 0xff7a2a, power: 260 * beat * (r!.alive ? 1 : 0.7), angle: 1.25, far: 30 });
    else if (hot) out.push({ x: hot.x, y: 3.4, z: hot.z + 0.5, to: hot, color: 0xff7a2a, power: 95 * beat, angle: 1.2, far: 15 });
    const floods = [...this.pier.floods].map((f) => ({ f, d: Math.hypot(at.x + f.to.x - p.x, at.z + f.to.z - p.z) })).sort((a, b) => a.d - b.d);
    for (const { f, d } of floods) { if (out.length >= 4 || day < 0.02) break; out.push({ x: at.x + f.x, y: f.y, z: at.z + f.z, to: { x: at.x + f.to.x, z: at.z + f.to.z }, color: 0xdce8ff, power: 300 * day * clamp((30 - d) / 8, 0, 1), angle: 0.95, far: 28 }); }
    return out;
  }
  /** Where the wreck burns, if it does. */
  private wreck(): THREE.Vector3 | null {
    const r = this.boss, boat = this.boat(); if (!r || !boat || !(r.boat.state === 'sinks' || (r.boat.state === 'lies' && r.pools?.some((left) => left > 0)))) return null;
    return boat.localToWorld(V(0, 2.6, -3.6));
  }
  /** Metres the player is off the deck: thrown from the bow, on the last piece as it tips, and on the fallen arm. */
  lift(): number {
    const r = this.boss, p = this.world.player; if (!r) return 0;
    if (r.scene >= SCENE.thrown && r.scene < SCENE.lands) { const k = (r.scene - SCENE.thrown) / (SCENE.lands - SCENE.thrown); return 0.8 * (1 - k) + 9.5 * k * (1 - k); }
    const o = r.own(p); return Math.max(r.height(p), r.crossable ? onArm(o.x, o.z) : -99);
  }

  private jolt(k: number): void { this.shake = Math.max(this.shake, k); }
  /** Water thrown up where something breaks its surface. */
  private spray(x: number, z: number, size: number): void { this.effects.water(x, RIVER + 0.15, z, size); }
  private splinters(x: number, z: number, n: number, force: number): void { this.effects.scrape(x, 0.3, z, 0, 0); this.effects.meatFrom(x, 0.3, z, 0, 6.3, n, force, [0x3a2a1c, 0x5a4430, 0x241a12]); }

  // ---- what happens

  handle(e: GameEvent): void {
    const { effects, body, pier } = this, r = this.boss;
    if (!pier || !body || !r) return;
    switch (e.type) {
      case 'captainScene': this.beat(e.beat, e.x, e.z, r); break;
      case 'captainStep': if (e.force > 0.6) effects.dust(e.x, e.z, 0.6); if (r.anger === 0 || r.loose) this.jolt(0.05 + e.force * 0.12); if (this.drips > 0) effects.water(e.x, 0.1, e.z, 0.12); break;
      case 'captainHit':
        if (e.act === 'swing' || e.act === 'hang') this.jolt(0.3);
        if (e.act === 'hang') { effects.scrape(e.x, 0.3, e.z, 0, 14); }
        break;
      case 'crateFalls': this.jolt(0.3); effects.scrape(e.x, 2.7, e.z, 0, 18); break;
      case 'crateFlies': this.jolt(0.35); break;
      case 'crateLands': this.jolt(e.thrown ? 0.95 : 0.8); effects.slam(e.x, e.z, 1.9); effects.scrape(e.x, 0.5, e.z, 0, 26); for (const d of [-2, 0, 2]) effects.dust(e.x + d, e.z, 1.8); this.splinters(e.x, e.z, 14, 5); break;
      case 'crateSinks': this.jolt(0.35); this.spray(e.x, e.z, 2.2); break;
      case 'flukeSlams': this.jolt(0.95); effects.slam(e.x, e.z, 1.5); effects.scrape(e.x, 0.3, e.z, 0, 26); effects.ring(e.x, e.z, 2.6, 0xc8b08a); this.splinters(e.x, e.z, 22, 6); break;
      case 'deckShakes': this.jolt(0.2); break;
      case 'anchorPunches': this.jolt(0.85); effects.slam(e.x, e.z, 1.1); this.splinters(e.x, e.z, 34, 8); effects.water(e.x, 0.1, e.z, 1.1); pier.hole(r.gaps.slice(-MOST_HOLES).map((o) => ({ x: o.x, z: o.z, r: GAP }))); effects.hollow((x, z) => Math.hypot(x - e.x, z - e.z) < GAP); break;
      case 'deckCreaks': this.jolt(0.3); break;
      case 'deckTears': this.jolt(0.9); this.spray(e.x, e.z, 2.8); this.splinters(e.x, e.z, 26, 6); for (const d of [-2.4, 2.4]) effects.dust(e.x + d, e.z, 2); this.hollow(); break;
      case 'deckBreaks': this.jolt(1.4); for (let x = -44; x < 0; x += 4.5) { const o = r.at({ x, z: 0 }); this.spray(o.x, o.z, 1.8); this.splinters(o.x, o.z + (this.luck() - 0.5) * 5, 14, 7); effects.dust(o.x, o.z, 2.4); } this.hollow(); break;
      case 'chainHooks': this.jolt(e.what === 'player' ? 0.5 : 0.25); effects.scrape(e.x, 1, e.z, 0, 12); break;
      case 'fuelBurns': this.jolt(0.4); effects.splashFire(e.x, e.z, BLAZE.pool); effects.scorch(e.x, e.z); break;
      case 'boatLies': this.jolt(1); effects.slam(e.x, e.z, 2); for (const d of [-7, -3, 1, 5]) { effects.dust(e.x + d, e.z, 2.4); effects.scrape(e.x + d, 0.2, e.z + 2.4, 0, 12); } break;
      case 'captainCrashes': this.jolt(1.1); effects.slam(e.x, e.z, 1.5); effects.scrape(e.x, 1.4, e.z, 0, 34); break;
      case 'captainStunned': effects.label('Stunned', e.x, 4.6, e.z, '#ffe08a'); break;
      case 'captainDives': this.spray(e.x, e.z, 2.6); this.jolt(0.4); break;
      case 'captainLeaps': this.spray(e.x, e.z, 2.4); this.jolt(0.5); break;
      case 'captainLands': this.jolt(1); effects.slam(e.x, e.z, 1.6); effects.ring(e.x, e.z, e.radius, 0xc8b08a); effects.water(e.x, 0.1, e.z, 1.2); this.splinters(e.x, e.z, 18, 5); break;
      case 'hornBlows': this.jolt(1); effects.ring(e.x, e.z, 9, 0xa8c0c8); if (e.first) { this.strobe = 0.5; pier.flood(false); const at = this.world.level.pier!; for (const f of pier.floods) { effects.arc(at.x + f.x, 6.9, at.z + f.z, 1.6, 26); effects.scrape(at.x + f.x, 6.8, at.z + f.z, 0, 16); } } break;
      case 'netsTear': this.jolt(0.6); effects.water(e.x, 1.6, e.z, 0.8); break;
      case 'shellBreaks': { const o = body.shell(e.i), y = o.y - this.base; effects.meatFrom(o.x, y, o.z, 0, 6.3, 16, 3.6, [0x9a9684, 0x6e6a5c, 0x3c3c34]); effects.wound(o.x, y, o.z, r.heading, 0.7); this.jolt(0.18); break; }
      case 'zombieHit': {
        if (e.kind !== 'captain' || (!e.bullet && e.damage < 12)) break;
        this.flash = 1; const y = 1.3 + this.luck() * 2.2, x = e.x - Math.sin(e.heading) * 0.8, z = e.z - Math.cos(e.heading) * 0.8;
        // Off what grows on him it chips, and off the anchor too.
        if (this.luck() < (1 - r.bared / 8) * 0.55) effects.meatFrom(x, y, z, e.heading + Math.PI, 1.4, 3, 3, [0x9a9684, 0x6e6a5c]); else effects.wound(x, y, z, e.heading, e.bullet ? 0.6 : 0.2);
        break;
      }
      case 'captainDied': effects.label('The Captain is going under', e.x, 5, e.z, '#ffe08a'); break;
      case 'captainBeat': this.ends(e.beat, r); break;
    }
  }
  private beat(beat: string, x: number, z: number, r: Captain): void {
    const { effects } = this;
    switch (beat) {
      case 'rams': this.jolt(1.3); for (const d of [-3, -1, 1.4]) { this.spray(x + d - 4, z + d, 2); effects.scrape(x - 4 + d, 0.3, z + 1.5, 0, 22); effects.dust(x + d, z, 2); } break;
      case 'lands': effects.dust(this.world.player.x, this.world.player.z, 1.2); this.jolt(0.25); break;
      case 'lunges': this.jolt(0.5); this.spray(r.orca.x, r.orca.z, 2.6); break;
      case 'anchor': { const o = r.orca; this.jolt(1.1); effects.gush(o.x, o.z, 1.6); effects.splash(o.x, 1.2, o.z, 0.8, 3, 34, 5); effects.meatFrom(o.x, 1, o.z, 0.8, 2.2, 9, 5); effects.slam(o.x, o.z, 1); break; }
      case 'still': effects.gush(x, z, 1.2); break;
      case 'tight': this.jolt(0.35); effects.water(r.x, RIVER + 1, r.z, 0.7); break;
      case 'hand': this.jolt(0.6); effects.water(r.x, 0.1, r.z, 1.4); this.splinters(r.x, r.z + 1, 12, 4); break;
      case 'stands': this.jolt(0.8); effects.slam(r.x, r.z, 1.2); effects.water(r.x, 1.4, r.z, 2); break;
      case 'frees': effects.gush(r.orca.x, r.orca.z, 1.2); this.jolt(0.3); break;
      case 'roars': this.jolt(0.8); effects.ring(r.x, r.z, 8, 0xa8c0c8); break;
    }
  }
  private ends(beat: string, r: Captain): void {
    const { effects, body } = this, y = Math.max(0.2, body!.heart().y - this.base), h = body!.heart();
    const rip = (n: number) => { this.jolt(0.6 + n * 0.1); effects.splash(h.x, y, h.z, 0, 6.3, 26 + n * 6, 5); effects.meatFrom(h.x, y, h.z, 0, 6.3, 8 + n * 2, 5); effects.wound(h.x, y, h.z, Math.PI, 1.4); this.spray(h.x - 2, h.z, 1.8); };
    if (beat === 'tips') { this.jolt(1); for (const z of [-6, 0, 6]) { const o = r.at({ x: HINGE, z }); this.splinters(o.x, o.z, 14, 5); effects.dust(o.x, o.z, 2); } }
    if (beat === 'holds') this.jolt(0.3); if (beat === 'first') rip(0); if (beat === 'second') rip(1); if (beat === 'third') rip(2);
    if (beat === 'takes') { rip(4); this.spray(h.x - 3, h.z, 3); } if (beat === 'quiet') { this.spray(r.x - 1, r.z, 1.6); }
    if (beat === 'lands') { const o = r.at(CAPTAIN_EDGE); effects.stain(o.x, o.z, 2.6); }
    if (beat === 'groans') this.jolt(0.5);
    if (beat === 'lands') { this.jolt(1.5); const o = r.at(PIER.crane.falls); effects.slam(o.x, o.z, 2); this.splinters(o.x, o.z, 40, 7); effects.scrape(o.x, 0.5, o.z, 0, 40); for (let x = -46; x < 0; x += 6) { const s = r.at({ x, z: lerp(-8.2, -21, (x + 51) / 69) }); this.spray(s.x, s.z, 1.7); } for (const x of [2, 6, 11]) { const s = r.at({ x, z: -18.5 }); effects.dust(s.x, s.z, 2.6); } }
  }
  /** Marks and scraps lie on nothing where the deck is gone. */
  private hollow(): void { const r = this.boss!; this.effects.hollow((x, z) => { const o = r.own({ x, z }); return o.x < 1 && o.x > -63 && Math.abs(o.z) < 10 && !r.solid({ x, z }); }); }

  // ---- each frame

  update(dt: number, time: number): void {
    const { pier, body, world } = this, at = world?.level.pier, r = this.boss;
    if (!pier || !body || !at) return;
    pier.root.visible = Math.hypot(world.player.x - at.x + 24, world.player.z - at.z) < 120;
    const near = (k: number) => 1 - Math.exp(-k * dt);
    this.flash = Math.max(0, this.flash - dt * 7); this.shake = Math.max(0, this.shake - dt * 1.7); this.lick += dt; this.watched = clamp(this.watched + (r ? dt : -dt) / 1.2, 0, 1);
    this.apart += ((r ? clamp((Math.hypot(r.x - world.player.x, r.z - world.player.z) - 6) / 14, 0, 1) : 0) - this.apart) * near(1.6);
    this.strobe = Math.max(0, this.strobe - dt); this.dark += ((r?.dark && this.strobe <= 0 ? 1 : 0) - this.dark) * (this.strobe > 0 ? 0 : near(30));
    this.fog += ((r ? r.fog : 0) - this.fog) * near(3);
    this.deck(dt, r); this.boxes(dt, r, time); this.arm(r, time); this.burns(dt, r); this.drawMarks(r); this.swim(dt, r, time); this.drawMist(r, time);
    if (!r) { body.root.visible = this.glow.visible = this.lane.visible = this.shaky.visible = false; return; }
    this.drips = r.lift < -0.5 ? 8 : Math.max(0, this.drips - dt);
    const D = r.deadFor, sinks = D >= END.takes ? 3.4 * (D - END.takes) ** 1.6 : 0;
    body.root.visible = (r.scene < 0 || r.scene > SCENE.anchor - 0.45) && D < END.takes + 1.4;
    if (body.root.visible) {
      const spot = r.dangers.find((o) => o.what === 'slam' || o.what === 'punch') ?? (r.act === 'slam' ? r.lands : r.act === 'punch' && r.gaps.length ? r.gaps[r.gaps.length - 1] : null);
      const pose: CaptainPose = { x: r.x, y: this.base + r.height(r), lift: r.lift - sinks, z: r.z, heading: r.heading, speed: r.speed, gait: r.gait, act: r.act, phase: r.actPhase, t: r.t, scene: r.scene, dead: D, anger: r.anger, bared: r.bared, loose: r.loose, way: r.way, side: r.side, hook: r.hook ? { x: r.hook.x, z: r.hook.z, y: this.hookHeight(r), caught: r.hook.caught !== null, back: r.hook.back } : null, spot, tilt: r.x - at.x < HINGE ? r.tilt : 0, frozen: !!r.zombie.ailing.active.ice, electric: !!r.zombie.ailing.active.electric, burning: !!r.zombie.ailing.active.fire, hurt: this.flash, health: r.share };
      body.pose(this.seen ? dt : 1, pose, time);
      if (D >= 0) { const heap = body.rags, x = heap.position.x - 3.4 * dt * smooth(END.tips, END.holds, D); if (r.loose) { heap.position.x = x; heap.position.y = this.base + r.height(heap.position) - Math.max(0, D - END.holds); } }
      body.root.updateMatrixWorld(true);
      // Water runs off him for a while, sparks fly where the anchor scrapes, and his wounds drip.
      if (dt && this.luck() < dt * (r.lift < -0.5 ? 0 : 9 * Math.max(0.12, this.drips / 6))) { const h = body.heart(); this.effects.splash(h.x + (this.luck() - 0.5), h.y - this.base - 0.4, h.z, this.luck() * 6, 1, 1, 0.4, 0x6a7a80); }
      if (dt && (r.act === 'drag' || r.act === 'rush') && r.actPhase === 'hit' && this.luck() < dt * 50) { const o = body.iron(); this.effects.scrape(o.x, 0.15, o.z, 0, 3); if (r.act === 'drag') this.effects.dust(o.x, o.z, 0.8); }
      if (dt && r.alive && (this.wet += dt) > 0.14) { this.wet = 0; if (r.bared > 3) { const o = body.shell(Math.floor(this.luck() * r.bared)); this.effects.spurt(o.x, o.y - this.base, o.z, r.heading + 1.4, 0.1); } }
    }
    this.seen = body.root.visible;
    // In the fog his lantern is what there is to see of him.
    const lamp = body.root.visible ? body.lamp() : null; this.glow.visible = !!lamp && r.lift > -3 && D < END.takes; if (lamp) { this.glow.position.copy(lamp); this.glow.scale.setScalar((1.1 + 2.3 * this.fog) * (1 + 0.07 * Math.sin(time * 13) * Math.sin(time * 5))); this.glow.material.opacity = 0.35 + 0.65 * this.fog; }
    const l = r.alive ? r.lane : null; this.lane.visible = !!l;
    if (l) { const dx = l.to.x - l.from.x, dz = l.to.z - l.from.z; this.lane.position.set((l.from.x + l.to.x) / 2, this.base + 0.05, (l.from.z + l.to.z) / 2); this.lane.rotation.y = Math.atan2(dx, dz); this.lane.scale.set(l.wide * 2, 1, Math.max(0.1, Math.hypot(dx, dz))); (this.lane.material as THREE.MeshBasicMaterial).opacity = 0.07 + 0.2 * l.k; }
  }
  private hookHeight(r: Captain): number {
    if (r.scene >= 0) return r.scene < SCENE.anchor ? 0.6 : r.scene < SCENE.frees ? 0.8 : r.scene < SCENE.shuts - 0.55 ? 1.1 : 3.4;
    return r.act === 'topple' ? 3.4 : r.act === 'haul' ? 1.4 : r.hook?.caught === 'player' ? 1.1 : 0.9;
  }

  /** Pieces that shake, that he pulls down, and the last one as it tips. */
  private deck(dt: number, r: Captain | null): void {
    const pier = this.pier!, shakes = r?.shakes ?? null, drop = (o: { root: THREE.Object3D; x: number; z: number }, age: number, i: number) => {
      const s = Math.sin(i * 7.3), c = Math.cos(i * 4.1), k = Math.min(age, 4), sunk = Math.max(0, k - 0.55); o.root.visible = age < 9;
      // Down onto the water, and then slowly under and away with it.
      o.root.position.set(o.x - sunk * 0.55, -Math.min(2.05, 7 * k * k) - sunk * 0.16 - Math.max(0, age - 4) * 0.5, o.z + s * 0.3 * k); o.root.rotation.set(s * 0.30 * Math.min(1, k * 1.6), 0.1 * c * k, c * 0.26 * Math.min(1, k * 1.6));
    };
    if (r?.broken) this.fell = this.fell < 0 ? 0 : this.fell + dt; else this.fell = -1;
    pier.rest.forEach((o, i) => { if (this.fell < 0) { o.root.visible = true; o.root.position.set(o.x, 0, o.z); o.root.rotation.set(0, 0, 0); } else drop(o, Math.max(0, this.fell - 0.05 * (i % 5)), i); });
    pier.pieces.forEach((o, i) => {
      if (r?.torn[i]) { this.tore[i] = (this.tore[i] ?? 0) + dt; drop(o, this.tore[i], i + 40); return; }
      this.tore[i] = 0; o.root.visible = true; const k = shakes?.piece === i ? 0.02 + 0.05 * shakes.k : 0, t = this.lick * 47;
      o.root.position.set(o.x, k * Math.sin(t), o.z); o.root.rotation.set(k * 0.5 * Math.sin(t * 1.3), 0, i === LAST && r ? r.tilt : k * 0.4 * Math.cos(t * 0.9));
    });
    this.shaky.visible = !!shakes; if (shakes && r) { const p = pier.pieces[shakes.piece]; this.shaky.position.set(r.pier.x + p.x, this.base + 0.06, r.pier.z + p.z); this.shaky.scale.set(8, 1, shakes.piece > 5 ? 6.6 : 5); (this.shaky.material as THREE.MeshBasicMaterial).opacity = (0.06 + 0.26 * shakes.k) * (0.7 + 0.3 * Math.sin(this.lick * (10 + 14 * shakes.k))); }
  }

  private boxes(dt: number, r: Captain | null, time: number): void {
    const pier = this.pier!, at = this.world.level.pier!;
    pier.crates.forEach((o, i) => {
      const c = r?.crates[i];
      if (!c) { const d = this.placed(i); o.visible = true; o.position.set(d.x, d.y, d.z); o.rotation.set(0, d.rot, 0); return; }
      o.visible = c.state !== 'gone'; const falls = c.state === 'falls' ? Math.sin(clamp(c.age / CAPTAIN_ATTACKS.topple.seconds, 0, 1) * Math.PI) : 0, flies = c.state === 'flies' ? clamp(c.age / CAPTAIN_ATTACKS.throw.flight, 0, 1) : 0, sinks = c.state === 'sinks' ? smooth(0, 1.2, c.age) : 0;
      o.position.set(c.x - at.x, c.y + (r!.broken && r!.torn[LAST] ? 0 : r!.height(c)), c.z - at.z); o.rotation.set(falls * 0.5 + sinks * 0.5, c.rot, c.state === 'flies' ? Math.sin(flies * Math.PI) * 0.45 : c.state === 'held' ? 0.05 * Math.sin(time * 9) : sinks * 0.6 * (i % 2 ? 1 : -1), 'YXZ');
    });
    void dt;
  }
  private placed(i: number): { x: number; y: number; z: number; rot: number } { return this.home[i]; }
  private readonly home = homes();

  /** The crane with the container on it. */
  private arm(r: Captain | null, time: number): void {
    const pier = this.pier!, D = r?.deadFor ?? -1, k = clamp((D - END.falls) / (END.lands - END.falls), 0, 1), after = Math.max(0, D - END.lands), down = D < END.falls ? 0 : k < 1 ? k ** 2.2 : 1 - 0.025 * Math.abs(Math.sin(after * 7)) * Math.exp(-after * 3.4);
    pier.arm(down, D >= END.groans && D < END.falls ? 0.004 * Math.sin(time * 31) : 0.0012 * Math.sin(time * 0.5));
    const s = r?.swing, to = s ? { x: s.x - r!.pier.x, y: 0.25 + 1.6 * Math.abs(Math.cos(s.k * TAU)) * 0.8, z: s.z - r!.pier.z } : { x: -24, y: 8.6, z: -14.6 }, near = 0.06;
    // It comes down before it swings, and goes back up.
    this.hung.x += (to.x - this.hung.x) * (s ? 0.2 : near * 0.5); this.hung.y += (to.y - this.hung.y) * (s ? 0.12 : near * 0.5); this.hung.z = s && r!.actPhase === 'hit' ? to.z : this.hung.z + (to.z - this.hung.z) * near;
    pier.hang(D >= END.falls + 0.3 ? null : { x: this.hung.x, y: this.hung.y, z: this.hung.z, lean: s && r!.actPhase === 'hit' ? 0.34 * Math.cos(s.k * TAU) : 0.03 * Math.sin(time * 0.7) });
  }

  private burns(dt: number, r: Captain | null): void {
    const { effects } = this; this.pools.forEach((m, i) => { m.visible = !!r?.pools && !r.broken; if (m.visible) (m.material as THREE.MeshStandardMaterial).opacity = r!.pools![i] > 0 ? 0.35 : 0.85; });
    if (!dt || !r) return;
    for (const f of r.fires) { const k = Math.min(1, f.age * 4) * clamp((f.lasts - f.age) / 1.2, 0, 1); if (this.luck() < dt * 15 * k) effects.tongue(f.x + (this.luck() - 0.5) * 1.5, 0.05, f.z + (this.luck() - 0.5) * 1.5, (0.8 + this.luck() * 0.8) * (0.5 + 0.5 * k)); if (this.luck() < dt * 0.7) effects.scorch(f.x, f.z); }
    r.pools?.forEach((left, i) => { if (left <= 0) return; const o = r.at(FUEL[i]), k = clamp(left / 1.5, 0, 1); for (let n = 0; n < 3; n++) if (this.luck() < dt * 15 * k) { const a = this.luck() * TAU, d = Math.sqrt(this.luck()) * BLAZE.pool; effects.tongue(o.x + Math.sin(a) * d, 0.05, o.z + Math.cos(a) * d, (1 + this.luck() * 1.2) * k); } });
    // The house of the boat, for as long as it is over the water.
    const w = this.wreck(); if (!w) return;
    const boat = this.boat()!; for (let i = 0; i < 3; i++) if (this.luck() < dt * 18) { const o = boat.localToWorld(V((this.luck() - 0.5) * 4, 1.6 + this.luck() * 1.6, -5.6 + this.luck() * 4.6)); if (o.y > this.base + RIVER + 0.2) effects.tongue(o.x, o.y - this.base, o.z, 1.6 + this.luck() * 1.9); }
    if ((this.smoke -= dt) < 0) { this.smoke = 0.28; effects.plume(w.x, w.y - this.base + 1.6, w.z, 1.5); } if (this.luck() < dt * 6) effects.ember(w.x, w.y - this.base + 1, w.z);
  }

  /** Where something is about to come down or up. */
  private drawMarks(r: Captain | null): void {
    const spots = r?.alive ? r.dangers : [];
    while (this.marks.length < spots.length) { const line = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 60).rotateX(-Math.PI / 2), glows(RED, 0.7)), fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), glows(RED, 0.2)); line.renderOrder = fill.renderOrder = 24; this.marks.push({ line, fill }); this.group.add(line, fill); }
    this.marks.forEach(({ line, fill }, i) => { const o = spots[i]; line.visible = fill.visible = !!o; if (!o) return; const j = o.what === 'punch' ? 0.05 * Math.sin(this.lick * 60) : 0; line.position.set(o.x + j, this.base + 0.07, o.z); line.scale.setScalar(o.radius); fill.position.set(o.x, this.base + 0.06, o.z); fill.scale.setScalar(Math.max(0.05, o.radius * clamp(o.k, 0, 1))); if (o.what === 'punch' && this.luck() < 0.4) this.effects.dust(o.x + (this.luck() - 0.5) * 2, o.z + (this.luck() - 0.5) * 2, 0.35); });
  }

  /** The one that followed the boat, the fins that come round once the deck is open, and the four that take him. */
  private swim(dt: number, r: Captain | null, time: number): void {
    const water = this.base + RIVER;
    this.orcas.forEach((o, i) => {
      o.root.visible = false; shadeIn(i + 1); if (!r) return;
      if (r.scene >= 0) {
        const w = r.orca; if (i || w.state === 'gone' || r.scene > SCENE.free) return;
        o.root.visible = true; o.root.position.set(w.x, this.base + w.y + 0.45, w.z); o.root.rotation.set(w.state === 'lunges' ? -0.32 + 0.5 * smooth(SCENE.lunges, SCENE.anchor, r.scene) : w.y < -2 ? -0.05 : 0.1, w.heading, 0, 'YXZ');
        o.pose(dt, { speed: w.state === 'dead' ? 0.2 : w.state === 'lunges' ? 9 : 5, jaw: w.jaw, roll: w.roll, dead: false, toss: w.state === 'dead' && r.scene < SCENE.still ? 0.5 * Math.sin(time * 19) * (1 - smooth(SCENE.anchor, SCENE.still, r.scene)) : 0 });
        if (w.y < -1.5) shadeIn(1, w.x, w.z, w.heading, Math.max(0, water - (this.base + w.y + 0.45) - 0.9), 0.8); return;
      }
      const D = r.deadFor, u = D >= 0 ? r.orcaLeap(i) : -1;
      if (u > 0 && u < 1.35) {
        // Out of the river beside the edge he hangs on, across him with its jaws open, and back down.
        const edge = r.at(CAPTAIN_EDGE), side = [-1, 1, -0.55, 0.15][i], last = i === 3, k = Math.min(u, 1.35), over_ = 0.42, x = last ? lerp(-7.5, 0.4, Math.min(1, k / over_)) + (k > over_ ? -(k - over_) * 9 : 0) : lerp(-7, 3.2, k), z = side * (last ? 1 : lerp(7.5, -5.5, k)), y = (last ? 11 : 13) * k * (1.02 - k) - 2.4 * (1 - Math.min(1, k * 4)) - Math.max(0, k - 0.8) * 6;
        const X = edge.x + (last ? x : -3.4 + 3.2 * Math.sin(Math.PI * Math.min(1, k))), Z = edge.z + z, Y = this.base + RIVER - 0.6 + y, way = last ? Math.PI / 2 : Math.atan2(0.45, -side), rise = Math.atan2((last ? 11 : 13) * (1.02 - 2 * k), last ? 8 : 13);
        o.root.visible = true; o.root.position.set(X, Y, Z); o.root.rotation.set(last && k > over_ ? -0.35 : -rise, way, 0, 'YXZ'); o.pose(dt, { speed: 9, jaw: k < 0.42 ? smooth(0.1, 0.3, k) : last ? 0.35 : 0.25, roll: side * 0.35, dead: false, toss: k > 0.38 && k < 0.8 ? 0.7 * Math.sin(time * 24) : 0 });
        if (u < 0.1 || (u > 0.95 && u < 1.05)) this.spray(X, Z, 0.5); return;
      }
      if (u >= 1.35 && i < 3 && D < END.takes + 1.4) {
        // They stay and tear at him from three sides, until they pull him under together.
        const [sx, sz, way] = [[-1.2, -0.7, 0.4], [-0.9, 0.9, Math.PI - 0.45], [-2.3, -0.1, 1.15]][i], edge = r.at(CAPTAIN_EDGE), here = smooth(1.35, 1.75, u), off = Math.max(0, D - END.takes), pulls = 0.35 * Math.sin(time * 5.2 + i * 2.1), back = 3.3 + pulls + 3 * (1 - here), X = edge.x + sx - Math.sin(way) * back - 5.5 * Math.min(1, off) ** 2, Z = edge.z + sz - Math.cos(way) * back;
        o.root.visible = true; o.root.position.set(X, this.base + RIVER - 0.25 - 2.6 * (1 - here) + 0.18 * Math.sin(time * 4.1 + i) - 3 * Math.max(0, off - 0.5) ** 2, Z); o.root.rotation.set(-0.24 * here, way, 0, 'YXZ'); o.pose(dt, { speed: 7, jaw: 0.2 + 0.16 * Math.sin(time * 6.3 + i * 1.7), roll: 0.3 * Math.sin(time * 5.2 + i), dead: false, toss: 0.8 * Math.sin(time * 15 + i * 2) });
        if (dt && this.luck() < dt * 9) { const x = edge.x + sx, z = edge.z + sz; this.spray(x + this.luck() - 0.5, z + this.luck() - 0.5, 0.35); if (this.luck() < 0.6) this.effects.splash(x, RIVER + 0.7, z, this.luck() * TAU, 3, 7, 3); }
        return;
      }
      const many = r.dark || D >= 0 ? 4 : r.broken ? 2 : 0; if (i >= many || D > END.quiet + 5) return;
      if (i === 0) this.swims += dt * (D >= 0 ? 7 : 4.2);
      const long = ROUND.getLength(), k = (((this.swims + (i * long) / many + 3 * Math.sin(time * 0.2 + i)) / long) % 1 + 1) % 1, a = ROUND.getPointAt(k, this.at), at = r.pier, x = at.x + a.x, z = at.z + a.z, way = ROUND.getTangentAt(k), depth = 0.34 + 0.32 * Math.sin(time * 0.55 + i * 2.1) + 3 * (1 - smooth(1, 5, this.fell)), h = Math.atan2(way.x, way.z);
      o.root.visible = depth < 2; o.root.position.set(x, water - depth - 0.9, z); o.root.rotation.set(0, h, 0); o.pose(dt, { speed: 4, jaw: 0, roll: 0, dead: false }); shadeIn(i + 1, x, z, h, Math.max(0, depth), 0.9);
      if (dt && depth < 0.3 && (this.fin += dt) > 0.35) { this.fin = 0; this.effects.water(x + way.x, RIVER + 0.1, z + way.z, 0.12); }
    });
  }

  private drawMist(r: Captain | null, time: number): void {
    const m = this.mist, u = m.material.uniforms, p = this.world.player; m.visible = this.fog > 0.01; if (!m.visible) return;
    u.time.value = time; u.thick.value = this.fog; u.me.value.set(p.x, p.z); const lamp = r?.alive && this.body!.root.visible && r.lift > -3 ? this.body!.lamp() : null; u.lamp.value.set(lamp?.x ?? 0, lamp ? lamp.z - 1 : 0, lamp ? 1 : 0); const w = this.wreck(); u.wreck.value.set(w?.x ?? 0, w ? w.z - 1.5 : 0, w ? 1 : 0);
  }

  // ---- the camera

  sink(): number { return 0; }
  distance(usual: number): number {
    const r = this.boss; if (!r) return usual;
    const S = SCENE, fight = lerp(VIEW.near, VIEW.far, this.apart), under = r.alive && r.phase === 'fight' && (!r.up || r.dark) ? 1 : 0, scene = r.scene >= 0 ? 1 - smooth(S.shuts, S.free, r.scene) : 0, end = smooth(0.4, 2.4, r.deadFor), after = smooth(END.quiet, END.falls, r.deadFor);
    this.low += (under - this.low) * 0.03;
    return lerp(usual, lerp(lerp(lerp(fight, VIEW.under, this.low), VIEW.scene + 4 * smooth(S.tight, S.stands, r.scene), scene), lerp(VIEW.end, VIEW.after, after), end), ease(this.watched));
  }
  private low = 0;
  /** Where the middle of the picture should be: between the two. On the ramp in the opening, on the edge at the end, then along the arm of the crane. */
  focus(x: number, z: number): { x: number; z: number } {
    const { player: p } = this.world, r = this.boss; if (!r || this.watched <= 0) return { x, z };
    const k = ease(this.watched), S = SCENE, s = r.scene;
    if (!r.alive) {
      const D = r.deadFor, lets = smooth(END.free, END.free + 1.2, D), look = smooth(END.quiet + 0.2, END.groans + 0.4, D), a = { x: lerp(r.x, p.x, 0.35), z: lerp(r.z, p.z, 0.35) - 0.4 }, b = r.at({ x: -42, z: -8.5 }), to = { x: lerp(a.x, b.x, look), z: lerp(a.z, b.z, look) };
      return { x: lerp(x, lerp(to.x, x, lets), k), z: lerp(z, lerp(to.z, z, lets), k) };
    }
    const sees = r.up && !this.hidden, far = s >= 0 ? p : r, w = sees ? 0.5 : 0.18, mid = { x: p.x + clamp((far.x - p.x) * w, -VIEW.wide, VIEW.wide), z: p.z + clamp((far.z - p.z) * w, -VIEW.deep, VIEW.deep) - 0.6 };
    if (s < 0) { this.mid.x += (mid.x - this.mid.x) * 0.12; this.mid.z += (mid.z - this.mid.z) * 0.12; if (Math.hypot(this.mid.x - mid.x, this.mid.z - mid.z) > 12) Object.assign(this.mid, mid); return { x: lerp(x, this.mid.x, k), z: lerp(z, this.mid.z, k) }; }
    const ramp = r.at({ x: -8.4, z: -5 }), hero = { x: lerp(r.x, p.x, 0.35), z: lerp(r.z, p.z, 0.35) - 0.6 }, a = smooth(0.2, S.thrown, s), b = smooth(S.tight - 0.2, S.stands - 0.6, s), c = smooth(S.shuts + 0.2, S.free, s), to = { x: lerp(lerp(lerp(p.x, ramp.x, a), hero.x, b), mid.x, c), z: lerp(lerp(lerp(p.z, ramp.z, a), hero.z, b), mid.z, c) }; Object.assign(this.mid, to);
    return { x: lerp(x, to.x, k), z: lerp(z, to.z, k) };
  }
  private readonly mid = { x: 0, z: 0 };
}
function homes() { return CRATES.map((o) => ({ x: o.x, y: o.top ? CRATE.high : 0, z: o.z, rot: (o.rot * Math.PI) / 180 })); }

/** A puddle of fuel with colours on it. */
function pool(luck: () => number): THREE.BufferGeometry { const s = new THREE.Shape(), f = luck() * 9; for (let i = 0; i <= 40; i++) { const t = (i / 40) * TAU, d = BLAZE.pool * (0.9 + 0.09 * Math.sin(t * 3 + f) + 0.05 * Math.sin(t * 7 + f)); if (i) s.lineTo(Math.cos(t) * d, Math.sin(t) * d); else s.moveTo(d, 0); } return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); }
function oil(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x0a0806, roughness: 0.05, transparent: true, opacity: 0.85, depthWrite: false, envMapIntensity: 1.5 });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position.xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vO;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat film = length(vO) * 5.0 + sin(vO.x * 3.1 + sin(vO.y * 2.3)) * 2.2 + sin(vO.y * 4.7) * 0.8; totalEmissiveRadiance += (0.5 + 0.5 * cos(film + vec3(0.0, 2.1, 4.2))) * vec3(0.030, 0.026, 0.034) * smoothstep(2.0, 1.2, length(vO));'); };
  m.customProgramCacheKey = () => 'pier-oil'; return m;
}
/** Fog over everything farther than a few metres from the player, lit by his lantern and by the wreck. */
function mistMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { time: { value: 0 }, thick: { value: 0 }, me: { value: new THREE.Vector2() }, lamp: { value: new THREE.Vector3() }, wreck: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec2 at; void main() { vec4 w = modelMatrix * vec4(position, 1.0); at = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 at; uniform float time, thick; uniform vec2 me; uniform vec3 lamp, wreck;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float f(vec2 p) { float a = 0.0, s = 0.5; for (int i = 0; i < 4; i++) { a += s * n(p); p = p * 2.03 + 7.1; s *= 0.5; } return a; }
      void main() {
        vec2 drift = vec2(time * 0.5, time * 0.16); float a = f(at * 0.16 - drift * 0.32 + f(at * 0.23 + drift * 0.2) * 1.6), b = f(at * 0.42 - drift * 0.9);
        float far = distance(at, me - vec2(0.0, 0.7)), clear = smoothstep(4.6, 10.4, far + (a - 0.5) * 5.0), veil = clear * (0.80 + 0.2 * b) + (1.0 - clear) * 0.14 * smoothstep(0.35, 0.8, a);
        vec3 c = mix(vec3(0.020, 0.026, 0.031), vec3(0.058, 0.070, 0.078), a * 0.7 + b * 0.4);
        float l = distance(at, lamp.xy), w = distance(at, wreck.xy); c += vec3(1.0, 0.46, 0.13) * lamp.z * (0.42 * exp(-l * l * 0.10) + 0.10 * exp(-l * 0.35)) * (0.6 + 0.8 * a); c += vec3(1.0, 0.34, 0.08) * wreck.z * (0.30 * exp(-w * w * 0.02) + 0.06 * exp(-w * 0.12)) * (0.5 + a) * (0.92 + 0.08 * sin(time * 11.0) * sin(time * 4.3));
        veil *= 1.0 - 0.45 * lamp.z * exp(-l * l * 0.16) - 0.55 * wreck.z * exp(-w * w * 0.03);
        gl_FragColor = vec4(c, clamp(veil, 0.0, 0.97) * thick); }`,
  });
}
function glowMaterial(): THREE.SpriteMaterial {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, k = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  k.addColorStop(0, 'rgba(255,236,190,1)'); k.addColorStop(0.1, 'rgba(255,190,96,.85)'); k.addColorStop(0.3, 'rgba(255,130,40,.32)'); k.addColorStop(1, 'rgba(200,70,10,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, color: new THREE.Color(1.5, 1.5, 1.5), depthTest: false, depthWrite: false, transparent: true, fog: false, blending: THREE.AdditiveBlending });
}

/** Stands in for him where his model is missing. */
export class PlainCaptain implements CaptainLook {
  readonly root = new THREE.Group(); readonly rags = new THREE.Group(); private readonly man = new THREE.Group(); private readonly hook: THREE.Mesh; private readonly held = V();
  constructor() {
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8 })); m.position.set(x, y, z); m.castShadow = true; return m; };
    this.man.add(box(0.5, 1.9, 0.6, -0.45, 0.95, 0, 0x2a2c30), box(0.5, 1.9, 0.6, 0.45, 0.95, 0, 0x2a2c30), box(1.7, 1.8, 1.1, 0, 2.7, 0, 0x8a6a18), box(0.7, 0.75, 0.7, 0, 4, 0.1, 0x7a8678), box(0.8, 0.22, 0.9, 0, 4.4, 0.1, 0xb0aca0), box(0.4, 1.7, 0.4, 1.1, 2.6, 0.2, 0x8a6a18), box(0.4, 1.7, 0.4, -1.1, 2.6, 0.2, 0x8a6a18));
    this.hook = box(0.3, 2.2, 0.3, 0, 0, 0, 0x4a2a18); this.hook.add(box(1.8, 0.3, 0.3, 0, -1, 0, 0x4a2a18)); this.root.add(this.man, this.hook);
  }
  pose(_dt: number, b: CaptainPose): void {
    this.man.position.set(b.x, b.y + b.lift, b.z); this.man.rotation.y = b.heading; const s = b.act === 'swing' && b.phase === 'hit' ? b.way - b.side * (b.t - 0.5) * 3.6 : b.heading - 0.8, d = b.act === 'swing' && b.phase === 'hit' ? 5.6 : 1.4;
    this.held.set(b.hook?.x ?? b.x + Math.sin(s) * d, b.y + (b.hook?.y ?? 1.4), b.hook?.z ?? b.z + Math.cos(s) * d); this.hook.position.copy(this.held);
  }
  private up(y: number, x = 0): THREE.Vector3 { return this.man.localToWorld(V(x, y, 0)); }
  crown(): THREE.Vector3 { return this.up(CAPTAIN.tall); } heart(): THREE.Vector3 { return this.up(3); } foot(i: number): THREE.Vector3 { return this.up(0, i ? -0.45 : 0.45); } hand(s: 'L' | 'R'): THREE.Vector3 { return this.up(1.8, s === 'L' ? 1.1 : -1.1); } shell(): THREE.Vector3 { return this.up(3); } lamp(): THREE.Vector3 { return this.up(1.9, -0.7); } horn(): THREE.Vector3 { return this.up(3.6, 0.6); } iron(): THREE.Vector3 { return this.held.clone(); }
}

import * as THREE from 'three';
import { Kit } from '../assets/kit';
import { makeDen, type Den as DenModel } from '../assets/ratden';
import { DEN, denHeight, FRONT, sag, SLAB } from '../data/ratden';
import { RATKING, RAT_ATTACKS, RAT_DEATH, RAT_SCENE } from '../data/ratking';
import { clamp, lerp } from '../sim/math';
import { RatKing, type RatBody } from '../sim/ratking';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';
import { RATKING_SIZE, type MassPose, type RatKingLook, type RatKingPose } from './ratkinglook';

/** Metres the view is away: on the wet floor, as three, in deep water, in the opening and at its end, and how far the middle of the picture may be from the player. */
const VIEW = { near: [23, 26, 28], far: [30, 31, 31], scene: 21, reared: 15.5, end: 18, /** While the whirlpool has it. */ whirl: 25, ladder: 21, /** At most, with a pipe and the player in the picture. */ whole: 42, wide: 8.5, deep: 4.4, /** Seconds it stays on what is left, and then on the way out. */ lingers: 0.3, shows: 2 };
/** Metres it sinks where it swims over the hole. */
const DIP = 0.4;
/** Seconds the gate takes to come down, the grate to come out and a slab to go to pieces. */
const SHUTS = 0.7, TEARS = 0.6, BREAKS = 0.55;
const RED = 0xff3a1c, SPLAT = 0x4a100c, FUR: readonly number[] = [0x2e1c14, 0x4a100c, 0x3a2a20];
/** Waves on the water that are there at the same time, and seconds a current shows. */
const WAVES = 40, SHOCKS = 0.32;
const NONE = DEN.slabs.map(() => false);

/** Height of the slabs, their steps and their rubble over the floor of the round chamber. 0 everywhere else. */
export function denLift({ level: { den }, ratking }: World, x: number, z: number): number {
  return den && Math.hypot(x - den.x, z - den.z) < DEN.radius ? denHeight(x - den.x, z - den.z, ratking?.smashed ?? NONE) : 0;
}

/** A soft ring, for waves that run outward over the water. */
function wave(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!, fade = g.createRadialGradient(64, 64, 30, 64, 64, 63);
  for (const [at, a] of [[0, 0], [0.42, 0.1], [0.62, 0.7], [0.74, 0.15], [0.86, 0.4], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Pale stone along the edges of a slab and foam round it, so that it can be told from the water it hardly rises out of. */
function shore(): THREE.CanvasTexture {
  const wide = SLAB.wide + 1.2, deep = SLAB.deep + 1.2, c = document.createElement('canvas'); c.width = 256; c.height = Math.round((256 * deep) / wide);
  const g = c.getContext('2d')!, k = 256 / wide, x = 0.6 * k, w = SLAB.wide * k, h = SLAB.deep * k, luck = (i: number) => { const v = Math.sin(i * 127.1) * 43758.5; return v - Math.floor(v); };
  g.fillStyle = 'rgba(255,255,255,0.09)'; g.fillRect(x, x, w, h);
  for (const [line, a] of [[20, 0.08], [10, 0.16], [4, 0.45]]) { g.lineWidth = line; g.strokeStyle = `rgba(255,255,255,${a})`; g.strokeRect(x, x, w, h); }
  // Worn away here and there, and foam that clings to it outside.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 46; i++) { const t = luck(i) * 2 * (w + h), px = t < w ? x + t : t < w + h ? x + w : t < 2 * w + h ? x + 2 * w + h - t : x, pz = t < w ? x : t < w + h ? x + t - w : t < 2 * w + h ? x + h : x + 2 * (w + h) - t; g.fillStyle = `rgba(0,0,0,${0.3 + luck(i + 0.5) * 0.5})`; g.beginPath(); g.arc(px, pz, 2 + luck(i + 0.3) * 6, 0, 7); g.fill(); }
  return new THREE.CanvasTexture(c);
}

/** The hole under the water: dark, with a broken rim of foam. It turns only once the whirlpool begins. */
function pit(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!, dark = g.createRadialGradient(128, 128, 0, 128, 128, 126);
  for (const [at, a] of [[0, 1], [0.55, 0.94], [0.82, 0.72], [0.95, 0.3], [1, 0]]) dark.addColorStop(at, `rgba(4,6,3,${a})`);
  g.fillStyle = dark; g.fillRect(0, 0, 256, 256);
  g.lineCap = 'round';
  const luck = (i: number) => { const v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); };
  for (let i = 0; i < 150; i++) {
    const a = luck(i) * 6.283, r = 114 + (luck(i + 0.3) - 0.5) * 16, patch = 0.5 + 0.5 * Math.sin(a * 3 + 1) * Math.cos(a * 2);
    g.fillStyle = `rgba(176,186,142,${0.4 * patch})`; g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 1.5 + luck(i + 0.6) * 5, 0, 7); g.fill();
  }
  return new THREE.CanvasTexture(c);
}

interface Wave { mesh: THREE.Mesh; age: number; life: number; from: number; to: number; strength: number }

/** Draws the fight in the round chamber: the chamber, its gate and its water, the Rat King, what it throws, and the ladder out. */
export class RatStage {
  private readonly group = new THREE.Group();
  private body: RatKingLook | null = null;
  private den: DenModel | null = null;
  private world!: World;
  private readonly rings: THREE.Mesh[] = [];
  private readonly waves: Wave[] = [];
  private readonly crest = new THREE.MeshBasicMaterial({ color: 0x8f9a72, transparent: true, depthWrite: false, map: null });
  private readonly shores: THREE.Mesh[] = [];
  private readonly foam = new THREE.MeshBasicMaterial({ color: 0x9aa384, transparent: true, depthWrite: false, opacity: 0 });
  private readonly swirl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
  /** How low it swims over the hole. */
  private readonly dips = new Map<number, number>();
  /** How far the whirlpool has turned. */
  private wound = 0;
  private shutWay = 0;
  private torn = 0;
  private readonly broken: number[] = DEN.slabs.map(() => 0);
  private flash = 0;
  private hurtOne = 0;
  /** Seconds since current ran, and from where. */
  private shocked = 9; private readonly source = new THREE.Vector3();
  private trail = 0; private drip = 0; private dripping = 0; private readonly dripAt = new THREE.Vector3();
  shake = 0;
  private heave = 0; private heaved = 9;
  /** 0 while the view follows the player, 1 while it holds both. */
  private watched = 0;
  private apart = 0;
  private readonly at = new THREE.Vector3();

  constructor(scene: THREE.Scene, private readonly effects: Effects, private readonly make: () => RatKingLook) {
    scene.add(this.group);
    this.crest.map = wave(); this.foam.map = shore(); this.swirl.material.map = pit();
  }

  /** Height of whatever is underfoot, water or stone. */
  private top(x: number, z: number): number { return Math.max(denLift(this.world, x, z), this.level(x, z)); }
  /** Height of the water there, with the hollow of the whirlpool. */
  private level(x: number, z: number): number { const r = this.world.ratking; if (!r) return DEN.water.wet; const d = Math.hypot(x - r.den.x, z - r.den.z); return r.level(d) - sag(r.spin, d); }

  reset(world: World): void {
    this.world = world;
    this.body?.dispose?.();
    this.group.clear();
    this.body = null; this.den = null;
    this.rings.length = this.waves.length = this.shores.length = 0;
    this.torn = this.wound = this.flash = this.watched = this.apart = this.shake = this.heave = this.trail = this.drip = this.dripping = 0;
    this.heaved = this.shocked = 9;
    this.broken.fill(0);
    const at = world.level.den;
    if (!at) return;
    this.den = makeDen();
    this.den.group.position.set(at.x, 0, at.z);
    this.shutWay = world.gates.way ? 1 : 0;
    this.den.gate(this.shutWay);
    this.body = this.make();
    this.body.root.visible = false;
    this.body.floor = (x, z) => denLift(this.world, x, z);
    this.body.on = (what, x, y, z, strength) => this.moment(what, x, y, z, strength);
    this.group.add(this.den.group, this.body.root);
    this.swirl.position.set(at.x + DEN.grate.x, 0, at.z + DEN.grate.z); this.swirl.scale.setScalar(DEN.grate.r * 2.15); this.swirl.renderOrder = 1; this.swirl.visible = false;
    this.group.add(this.swirl); this.dips.clear();
    for (const s of DEN.slabs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(SLAB.wide + 1.2, SLAB.deep + 1.2).rotateX(-Math.PI / 2), this.foam);
      m.position.set(at.x + s.x, SLAB.top + 0.03, at.z + s.z); m.rotation.y = (s.turn * Math.PI) / 180; m.renderOrder = 2;
      this.shores.push(m); this.group.add(m);
    }
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < WAVES; i++) {
      const mesh = new THREE.Mesh(flat, this.crest.clone());
      mesh.visible = false; mesh.renderOrder = 2;
      this.waves.push({ mesh, age: 1, life: 1, from: 0, to: 1, strength: 0 }); this.group.add(mesh);
    }
  }

  /** What has to be on the graphics card before the fight. */
  rare(): THREE.Object3D[] {
    if (!this.body) return [];
    this.body.root.visible = true;
    return [this.body.root];
  }

  private index(id: number): number { return this.world.ratking?.bodies.findIndex((b) => b.zombie.id === id) ?? -1; }
  /** Where a bar stands: over each of the three, though they share one health, or over the tail that holds the player. */
  brow(id: number): THREE.Vector3 {
    const r = this.world.ratking!, i = this.index(id), { tailBody: t } = r;
    if (i < 0) return this.at.set(t?.x ?? r.x, 2.1, t?.z ?? r.z);
    const b = r.bodies[i];
    // The body heaves and throws itself about. The bar does not.
    return this.at.set(b.x, (b.form === 'whole' ? 4.5 : 2.7) + (b.act === 'drop' && b.phase === 'windup' ? 9 * RatKing.t(b) ** 1.6 : Math.min(3, r.height(b))), b.z);
  }
  /** The ways a current takes through one of them. */
  wires(id: number): THREE.Vector3[][] {
    const r = this.world.ratking, i = this.index(id);
    if (!r || i < 0) return [];
    const b = r.bodies[i], wide = RATKING.radius[b.form], tall = b.form === 'whole' ? 3 : 1.7, spot = (a: number, y: number, k = 1) => new THREE.Vector3(b.x + Math.sin(a) * wide * k, y * tall + 0.05, b.z + Math.cos(a) * wide * k);
    return [0, 1, 2, 3].map((k) => [spot(k * 1.57 + 0.3, 0), spot(k * 1.57 + 0.9, 0.5), spot(k * 1.57 + 2, 1, 0.4)]);
  }
  /** Current that runs over the water just now, from where it got in. */
  shocks(): { ways: THREE.Vector3[][]; power: number } | null {
    const r = this.world.ratking, at = this.world.level.den;
    if (!r || !at || this.shocked >= SHOCKS) return null;
    const y = r.water + 0.06, ways: THREE.Vector3[][] = [], beat = Math.floor(this.shocked * 14);
    for (const b of r.bodies) if (!b.zombie.under) ways.push([this.source, new THREE.Vector3(b.x, y + 0.6, b.z)]);
    for (let k = 0; k < 6; k++) { const a = k * 2.4 + beat * 1.3, d = 3 + ((k * 7 + beat * 5) % 11); ways.push([this.source, new THREE.Vector3(at.x + Math.sin(a) * d, y, at.z + Math.cos(a) * d)]); }
    return { ways, power: 1.7 * (1 - this.shocked / SHOCKS) };
  }

  // ---- what happens

  /** A wave that runs outward over the water, or a ripple on the wet floor. */
  private ripple(x: number, z: number, to: number, life: number, strength: number, from = 0.3): void {
    const deep = (this.world.ratking?.water ?? 0) > 0.15;
    if (!deep || denLift(this.world, x, z) > this.world.ratking!.water) return;
    const w = this.waves.reduce((a, b) => (b.age / b.life > a.age / a.life ? b : a));
    if (!w) return;
    Object.assign(w, { age: 0, life, from, to, strength });
    w.mesh.position.set(x, 0, z); w.mesh.rotation.y = Math.random() * 6;
  }
  /** Something breaks the surface. */
  private splash(x: number, z: number, size: number): void {
    const { effects } = this, y = this.level(x, z);
    if (y < 0.15) { effects.dust(x, z, size); return; }
    effects.water(x, y, z, size);
    effects.splash(x, y, z, 0, 3.14, Math.round(16 * size), 3.4 * size ** 0.5, 0x2c3018);
    for (let i = 0; i < 3; i++) this.ripple(x, z, (3 + i * 2.2) * size, 0.9 + i * 0.35, 0.5);
  }

  /** What the body says it does. */
  private moment(what: Parameters<NonNullable<RatKingLook['on']>>[0], x: number, y: number, z: number, strength: number): void {
    const { effects } = this;
    switch (what) {
      case 'gore': effects.splash(x, Math.max(0.4, y), z, 0, 3.14, Math.round(26 * strength), 3.5, SPLAT); effects.meatFrom(x, Math.max(0.5, y), z, 0, Math.PI, Math.round(9 * strength), 3.4, FUR); break;
      case 'tear': effects.wound(x, Math.max(0, y), z, Math.random() * 6, 0.7 * strength); break;
      case 'squelch': effects.splash(x, 0.6, z, 0, 3.14, 10, 2, SPLAT); break;
      case 'splash': this.splash(x, z, 0.4 * strength); break;
      case 'last': effects.splash(x, 0.1, z, 0, 3.14, 8, 1.4, SPLAT); break;
    }
  }

  handle(e: GameEvent): void {
    const { effects, world } = this, r = world.ratking, at = world.level.den;
    if (!at) return;
    switch (e.type) {
      case 'denShuts': break;
      case 'ratScene':
        if (e.beat === 'flood') this.jolt(0.25);
        if (e.beat === 'knot') this.jolt(0.2);
        if (e.beat === 'rears') { this.jolt(0.35); effects.dust(e.x, e.z, 2); }
        break;
      case 'ratRoar': this.jolt(e.why === 'enter' ? 0.75 : 0.5); effects.ring(e.x, e.z, 6, 0x8a7a5a); break;
      case 'ratHit':
        if (e.act === 'whip') { this.jolt(0.18); this.ripple(e.x, e.z, RAT_ATTACKS.whip.reach[e.form] * 2.2, 0.7, 0.6); if ((r?.water ?? 0) < 0.15) effects.dust(e.x, e.z, 1.4); }
        if (e.act === 'roll') effects.dust(e.x, e.z, 1.2);
        break;
      case 'ratWall': this.jolt(0.6); this.stomp(0.14); effects.tremor(e.x, e.z, 0.35); for (let i = 0; i < 4; i++) effects.dust(e.x, e.z, 2); break;
      case 'ratDrips': this.dripping = e.seconds; this.dripAt.set(e.x, 1.6, e.z); break;
      case 'ratBursts': this.jolt(0.5); effects.splash(e.x, 1.4, e.z, Math.atan2(at.x - e.x, at.z - e.z), 0.7, 46, 6, 0x2c3018); effects.gore(e.x, e.z, 2, 0x3a3a1c, 0x22240f, FUR); break;
      case 'ratRubble': {
        // Chips and dust out of the dark, right under where it crawls.
        for (let i = 0; i < 3; i++) effects.splash(e.x, 6 + i, e.z, i * 2, 1, 2, 0.5, 0x6a6258);
        effects.dust(e.x, e.z, 0.7); this.ripple(e.x, e.z, 1.2, 0.5, 0.5);
        break;
      }
      case 'ratLands': this.jolt(0.8); this.stomp(0.2); if ((r?.water ?? 0) > 0.15) this.splash(e.x, e.z, 1.3); else { effects.tremor(e.x, e.z, 0.7); effects.slam(e.x, e.z, 2); } break;
      case 'ratSplat': effects.gore(e.x, e.z, e.radius * 0.8, SPLAT, 0x2e0705, FUR); effects.stain(e.x, e.z, 0.9); this.ripple(e.x, e.z, 3, 0.7, 0.5); this.jolt(0.14); break;
      case 'ratTail':
        if (e.beat === 'cut') { effects.wound(e.x, 1.1, e.z, 0, 1); effects.splash(e.x, 1.1, e.z, 0, 3.14, 40, 4, SPLAT); this.jolt(0.3); }
        if (e.beat === 'holds') this.jolt(0.35);
        break;
      case 'ratTears': this.jolt(0.9); this.stomp(0.25); this.torn = Math.max(this.torn, 0.01); effects.scrape(e.x, 0.4, e.z, 5, 26); effects.tremor(e.x, e.z, 0.6); effects.water(e.x, 0.3, e.z, 2.2); break;
      case 'ratJoins': this.jolt(0.4); effects.gore(e.x, e.z, 2.4, SPLAT, 0x2e0705, FUR); break;
      case 'ratSplashes': this.splash(e.x, e.z, 0.6 + e.force * 0.9); break;
      case 'slabBreaks':
        this.jolt(1); this.stomp(0.3); this.splash(e.x, e.z, 1.2);
        if (e.whole) this.den?.crack(e.slab); else { this.broken[e.slab] = 0.01; for (let i = 0; i < 6; i++) effects.dust(e.x + Math.sin(i) * 1.4, e.z + Math.cos(i) * 1.4, 1.8); }
        effects.slam(e.x, e.z, 2.6);
        break;
      case 'ratSlams': this.jolt(0.2); effects.slam(e.x, e.z, 0.7); this.ripple(e.x, e.z, 2.4, 0.6, 0.6); break;
      case 'currentRuns': this.shocked = 0; this.source.set(e.x, (r?.water ?? 0) + 0.1, e.z); effects.arc(e.x, 1, e.z, 1.1, 8); this.jolt(0.12); break;
      case 'playerLeaps': effects.dust(e.x, e.z, 0.8); break;
      case 'zombieHit': {
        const i = this.index(e.id);
        if (e.kind === 'rattail') { if (e.bullet) { effects.wound(e.x, 1.05, e.z, e.heading, 0.5); this.hurtOne = 1; } break; }
        if (i < 0 || !this.body?.root.visible) break;
        this.flash = Math.max(this.flash, clamp(e.damage / 60, 0.3, 1));
        if (!e.bullet && e.damage < 12) break;
        const p = this.body.struck(i, e.heading, clamp(e.damage / 30, 0.35, 1.1));
        effects.wound(p.x, Math.max(0.2, p.y) - denLift(world, p.x, p.z), p.z, e.heading, e.bullet ? 0.6 : 0.2);
        break;
      }
      case 'ratDied': effects.label(`+${e.xp} XP`, e.x, 3.6, e.z, '#ffd84a'); this.jolt(0.6); break;
      case 'ratBeat':
        if (e.beat === 'pulls') { this.jolt(0.5); this.splash(r!.x, r!.z, 1.2); }
        if (e.beat === 'sinks') this.jolt(0.3);
        if (e.beat === 'gone') { this.jolt(0.7); effects.water(e.x, r!.level(0) - 0.4, e.z, 2.4); effects.splash(e.x, r!.level(0) - 0.4, e.z, 0, 3.14, 60, 7, 0x2c3018); }
        break;
      case 'ladderDrops': this.jolt(0.12); break;
      case 'ladderDown': this.jolt(0.3); effects.dust(e.x, e.z, 1.1); effects.scrape(e.x, 0.15, e.z, 0.5, 8); break;
    }
  }

  private jolt(force: number): void { this.shake = Math.max(this.shake, force); }
  private stomp(metres: number): void { this.heave = metres; this.heaved = 0; }
  /** Metres the whole view is lowered by the last heavy blow. */
  sink(): number { return -this.heave * Math.exp(-this.heaved * 7) * Math.sin(this.heaved * 24); }

  // ---- each frame

  update(dt: number, time: number): void {
    const { world, body, den } = this, at = world.level.den, r = world.ratking, p = world.player;
    this.heaved += dt; this.shocked += dt;
    if (!at || !body || !den) return;
    this.shutWay += clamp((world.gates.way ? 1 : 0) - this.shutWay, -dt / SHUTS, dt / SHUTS);
    den.gate(this.shutWay);
    this.flash = Math.max(0, this.flash - dt * 6); this.hurtOne = Math.max(0, this.hurtOne - dt * 6);
    const seen = !r || p.dead ? 0 : r.alive || r.winds < RAT_DEATH.down + VIEW.shows ? 1 : 0;
    this.watched = clamp(this.watched + (seen ? dt * (r?.phase === 'enter' ? 1.1 : 0.8) : -dt * 0.6), 0, 1);
    this.swell(dt);
    if (!r) return;
    den.water(r.water, r.flooding);
    this.wound += dt * 3.2 * r.spin;
    den.whirl(r.spin, this.wound, r.whirl?.way ?? 1);
    this.foam.opacity = 0.5 * clamp((r.water - 0.3) / 0.5, 0, 1);
    this.shores.forEach((m, i) => { m.visible = this.foam.opacity > 0.01 && !r.smashed[i]; });
    if (this.torn > 0 && this.torn < 1) this.torn = Math.min(1, this.torn + dt / TEARS);
    // Whoever comes back to a fight that is under way finds it as it was.
    if (r.anger > 0 && !this.torn) this.torn = 1;
    den.tear(this.torn);
    const middle = r.level(0);
    this.swirl.material.opacity = 0.85 * this.torn * clamp((middle - 0.08) / 0.25, 0, 1) * clamp((r.risen - 0.8) / 0.2, 0, 1) * (1 - clamp(r.spin * 4, 0, 1));
    this.swirl.visible = this.swirl.material.opacity > 0.01;
    this.swirl.position.y = middle + 0.02; this.swirl.rotation.y += dt * 0.12;
    for (const b of r.bodies) {
      const over = r.phase === 'fight' && !r.change && r.anger > 0 ? clamp((DEN.grate.r + 0.4 - Math.hypot(b.x - r.den.x, b.z - r.den.z)) / 1.4, 0, 1) : 0, was = this.dips.get(b.zombie.id) ?? 0;
      this.dips.set(b.zombie.id, was + (over * DIP - was) * (1 - Math.exp(-6 * dt)));
    }
    r.smashed.forEach((gone, i) => { if (gone && this.broken[i] < 1) { this.broken[i] = Math.min(1, this.broken[i] + dt / BREAKS); den.smash(i, this.broken[i]); } });
    den.ladder(r.ladder);
    const far = Math.max(...r.bodies.map((b) => Math.hypot(b.x - p.x, b.z - p.z)));
    this.apart += (clamp((far - 6) / 15, 0, 1) - this.apart) * (1 - Math.exp(-2 * dt));
    body.root.visible = true;
    if (dt > 0) {
      body.pose(dt, this.asks(r), time);
      for (const f of r.flying) body.flying(f.id, f.x, f.y, f.z);
    }
    this.mark(time);
    this.stir(dt, r);
  }

  /** The state of the fight in the words of ratkinglook.ts. */
  private asks(r: RatKing): RatKingPose {
    const { world } = this, { den, phase } = r, { player: p } = world, any = (id: 'ice' | 'electric' | 'fire') => r.bodies.some((b) => !!b.zombie.ailing.active[id]);
    const dying = phase === 'dying' && r.winds >= 0, north = DEN.pipes[1];
    return {
      stage: phase === 'enter' ? 'enter' : phase === 'dead' ? 'dead' : dying ? 'dying' : 'fight', age: phase === 'enter' ? r.time : Math.max(0, r.winds),
      masses: r.bodies.map((b) => this.mass(r, b)), joins: r.joins, health: r.share, hurt: this.flash, frozen: any('ice'), electric: any('electric'), burning: any('fire'), water: r.water, spin: r.spin,
      whirl: r.whirl && !r.alive ? { way: r.whirl.way, ...this.taken(r) } : undefined,
      pipe: { x: den.x + north.x, z: den.z + north.z }, grate: { x: den.x, z: den.z }, player: { x: p.x, z: p.z },
    };
  }

  private taken(r: RatKing): { turn: number; sink: number } { const { turn, sink } = r.whirl!.at(r.winds); return { turn, sink }; }

  private mass(r: RatKing, b: RatBody): MassPose {
    const { act, phase } = b, m: MassPose = { x: b.x, z: b.z, heading: b.heading, speed: b.speed, act, phase, t: RatKing.t(b), from: b.from, ground: denLift(this.world, b.x, b.z) - (this.dips.get(b.zombie.id) ?? 0) };
    if (act === 'pipe' && phase === 'recover') { m.to = b.from; m.high = r.height(b); }
    // Most of the time it is over the ceiling, and only the last moment is the fall.
    if (act === 'drop' && phase === 'hit') m.t = clamp((b.time - (b.lasts - 0.45)) / 0.45, 0, 1);
    if (act === 'breach' && phase === 'hit') m.high = r.height(b);
    if (act === 'stream' || act === 'smash') m.to = b.to;
    if (act === 'reach') { m.slams = b.slams; m.slam = b.slam; }
    if (b.tail) m.tail = { x: b.tail.x, z: b.tail.z, held: b.tail.held, torn: Math.max(r.torn, this.hurtOne * 0.6) };
    return m;
  }

  /** Rings where something is about to come down. */
  private mark(time: number): void {
    const spots = this.world.ratking!.rings;
    while (this.rings.length < spots.length) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 60).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.6, depthWrite: false }));
      const shade = new THREE.Mesh(new THREE.CircleGeometry(0.93, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false }));
      ring.renderOrder = shade.renderOrder = 3; ring.add(shade);
      this.rings.push(ring); this.group.add(ring);
    }
    this.rings.forEach((ring, i) => {
      const s = spots[i];
      ring.visible = !!s;
      if (!s) return;
      ring.position.set(s.x, this.top(s.x, s.z) + 0.07, s.z); ring.scale.set(s.radius, 1, s.radius);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.35 * s.soon + 0.15 * Math.sin(time * 16);
      // Its shadow grows as it comes nearer.
      const shade = ring.children[0] as THREE.Mesh;
      shade.scale.setScalar(0.25 + 0.75 * s.soon); (shade.material as THREE.MeshBasicMaterial).opacity = 0.15 + 0.4 * s.soon;
    });
  }

  /** What moves in the water, and what runs out of a pipe before something comes out of it. */
  private stir(dt: number, r: RatKing): void {
    const { effects } = this, p = this.world.player;
    if (this.dripping > 0) {
      this.dripping -= dt; this.drip += dt;
      const { x, z } = this.dripAt, way = Math.atan2(r.den.x - x, r.den.z - z), sx = Math.cos(way), sz = -Math.sin(way);
      while (this.drip > 0.11) {
        // Whatever it pushes along in front of it comes first.
        this.drip -= 0.11;
        const k = (Math.random() - 0.5) * 1.6, far = 1.3 + Math.random() * 1.2, from = { x: x + sx * k, y: 1.1, z: z + sz * k };
        effects.vomit(from, { x: from.x + Math.sin(way) * far, z: from.z + Math.cos(way) * far }, 0.4);
        effects.splash(from.x, 0.8, from.z, way, 0.5, 9, 2.6, 0x3a3f16);
      }
      if (Math.random() < dt * 9) effects.dust(x + Math.sin(way), z + Math.cos(way), 0.5);
    }
    this.trail += dt;
    if (this.trail < 0.13) return;
    this.trail = 0;
    if (r.water < 0.15 && !r.flooding) return;
    const b0 = r.main, flood = r.flooding, { den } = r;
    if (flood) for (let i = 0; i < 5; i++) {
      const a = Math.random() * 6.283, d = i ? (flood.k / FRONT.by) * (DEN.radius + FRONT.long) - 1.2 : Math.random() * 1.5, x = den.x + Math.sin(a) * d, z = den.z + Math.cos(a) * d;
      if (d < 0 || d > DEN.radius - 0.4 || (!i && flood.k > 0.8)) continue;
      effects.splash(x, Math.max(this.level(x, z), denLift(this.world, x, z)) + 0.1, z, a, i ? 0.8 : 3.14, i ? 7 : 14, i ? 2.6 : 4.6, 0x4a4c2c);
      if (!i) effects.water(x, this.level(x, z) + 0.3, z, 1.1);
    }
    // Dragged round, it throws up water in front of it.
    if (!r.alive && r.winds < RAT_DEATH.sinks + 0.8 && b0.speed > 1) {
      const way = Math.atan2(b0.x - r.den.x, b0.z - r.den.z) + (r.whirl!.way * Math.PI) / 2, x = b0.x + Math.sin(way) * 1.9, z = b0.z + Math.cos(way) * 1.9, y = this.level(x, z);
      effects.water(x, y, z, 0.8); effects.splash(x, y, z, way, 1.2, 9, 3.4, 0x2c3018);
    }
    for (const b of r.bodies) {
      const race = b.act === 'dive' && b.wants === 'smash' && !!b.lasts, under = b.act === 'dive';
      if (!r.alive || r.height(b) > 0.5 || (!under && b.speed < 0.6)) continue;
      const fast = clamp(b.speed / RATKING.speed.swim, 0.25, 1), wide = RATKING_SIZE[b.form === 'whole' ? 'whole' : 'part'].radius;
      this.ripple(b.x, b.z, wide * (race ? 3.4 : 2.6), race ? 0.9 : 0.8, race ? 0.95 : 0.12 + fast * 0.16, wide * 0.7);
      if (race) { effects.water(b.x, this.level(b.x, b.z), b.z, 0.8); effects.splash(b.x, this.level(b.x, b.z), b.z, b.heading + Math.PI, 1, 8, 3, 0x2c3018); }
      else if (under && Math.random() < 0.3) effects.splash(b.x, r.water, b.z, b.heading, 0.6, 3, 1.4, 0x2c3018);
    }
    // Before it breaches, the water swells there.
    for (const b of r.bodies) if (b.act === 'breach' && b.phase === 'windup') { this.ripple(b.x, b.z, 5, 0.7, 0.9, 1.2); effects.water(b.x, r.water, b.z, 0.35 + RatKing.t(b) * 0.5); }
    for (const z of this.world.zombies) if (z.kind === 'rat' && Math.random() < 0.4) this.ripple(z.x, z.z, 0.9, 0.5, 0.35, 0.2);
    if (!p.roll && Math.hypot(p.vx, p.vz) > 0.5 && this.world.depthAt(p.x, p.z) > 0.1 && Math.random() < 0.5) this.ripple(p.x, p.z, 1.9, 0.7, 0.4, 0.4);
  }

  private swell(dt: number): void {
    for (const [i, w] of this.waves.entries()) {
      w.mesh.visible = (w.age += dt) < w.life;
      if (!w.mesh.visible) continue;
      const t = w.age / w.life;
      w.mesh.position.y = this.level(w.mesh.position.x, w.mesh.position.z) + 0.025 + i * 0.0004;
      w.mesh.scale.setScalar(lerp(w.from, w.to, 1 - (1 - t) ** 1.7) * 2);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = w.strength * (1 - t) * Math.min(1, t * 8) * 0.6;
    }
  }

  // ---- the view

  private get eased(): number { return this.watched * this.watched * (3 - 2 * this.watched); }

  /** Metres from the camera to the middle of the picture. */
  /** The pipe or the stretch of wall that something goes into or comes out of. All of them are on the far side, so the view has to go up there with it. */
  private get way(): { x: number; z: number } | null {
    const { ratking: r } = this.world, b = r?.phase === 'fight' ? r.bodies.find((o) => o.act === 'pipe' || o.act === 'drop' || o.wants === 'pipe' || o.wants === 'drop') : undefined;
    if (!r || !b) return null;
    if (b.act === 'drop' && b.phase !== 'windup') return null;
    if (b.act !== 'pipe' || b.phase === 'windup') return b.act === 'move' ? { x: (b.x + b.to.x) / 2, z: (b.z + b.to.z) / 2 } : b;
    const p = DEN.pipes[b.out];
    return { x: r.den.x + p.x * 0.85, z: r.den.z + p.z * 0.85 };
  }
  distance(usual: number): number {
    const r = this.world.ratking;
    if (!r || this.watched <= 0) return usual;
    let want = lerp(VIEW.near[r.anger], VIEW.far[r.anger], this.apart);
    const { way } = this, p = this.world.player;
    if (way) want = clamp(Math.max(want, 13 + Math.abs(p.z - way.z) * 1.35, 13 + Math.abs(p.x - way.x) * 0.6), 0, VIEW.whole);
    if (r.phase === 'enter') want = lerp(lerp(VIEW.scene, VIEW.reared, clamp((r.time - RAT_SCENE.pile) / 3, 0, 1)), want, clamp((r.time - RAT_SCENE.whole + 0.4) / 1.2, 0, 1));
    else if (!r.alive) want = r.winds < 0 ? want : lerp(lerp(VIEW.whirl, VIEW.end, clamp((r.winds - RAT_DEATH.sinks + 1) / 2.5, 0, 1)), VIEW.ladder, this.leaves(r));
    this.held += (want - this.held) * 0.06;
    return lerp(usual, this.held, this.eased);
  }
  private held = VIEW.scene;
  /** 0 to 1 as the view goes from what is left of it to the ladder. */
  private leaves(r: RatKing): number { const k = clamp((r.winds - RAT_DEATH.ends - VIEW.lingers) / 0.9, 0, 1); return k * k * (3 - 2 * k); }

  /** Where the middle of the picture should be. */
  focus(x: number, z: number): { x: number; z: number } {
    const { ratking: r, player: p } = this.world;
    if (!r || this.watched <= 0) return { x, z };
    const { den } = r, to = (a: number, b: number) => ({ x: lerp(x, a, this.eased), z: lerp(z, b, this.eased) });
    if (r.phase === 'enter') {
      // From the pipe they come out of to the middle, where they heap up.
      const k = clamp((r.time - RAT_SCENE.first) / (RAT_SCENE.few + 0.6), 0, 1);
      return to(den.x, den.z + lerp(-9, -1.6, k * k * (3 - 2 * k)));
    }
    if (!r.alive) { const k = this.leaves(r); return to(lerp(den.x, den.x + DEN.ladder.x, k), lerp(den.z + 0.6, den.z + DEN.ladder.z - 0.4, k)); }
    // All three of them, and in deep water more of the chamber than of what cannot be seen.
    const { bodies } = r, n = bodies.length;
    let mx = bodies.reduce((s, b) => s + b.x, 0) / n, mz = bodies.reduce((s, b) => s + b.z, 0) / n;
    if (r.anger === 2) { mx = lerp(mx, den.x, 0.7); mz = lerp(mz, den.z, 0.7); }
    const { way } = this;
    if (way) return to(clamp((p.x + way.x) / 2, den.x - 8, den.x + 8), clamp((p.z + way.z) / 2 + 1.3, den.z - 9, den.z + 6.5));
    // Beyond the wall there is nothing to see.
    return to(clamp(p.x + clamp((mx - p.x) * 0.55, -VIEW.wide, VIEW.wide), den.x - 8, den.x + 8), clamp(p.z + clamp((mz - p.z) * 0.55, -VIEW.deep, VIEW.deep), den.z - 8, den.z + 6.5));
  }
}

/** Heaps in the shape of it, for a copy of the game without the models. */
export class PlainRatKing implements RatKingLook {
  readonly root = new THREE.Group();
  floor: (x: number, z: number) => number = () => 0;
  private readonly heaps = [0, 1, 2].map(() => new Kit().box(2.4, 1.2, 2.4, 0, 0.6, 0, 0x4a3428).box(1.9, 1.1, 1.9, 0, 1.7, 0.1, 0x5a4032).box(1.3, 0.9, 1.3, 0, 2.7, 0.3, 0x6a4a3a).box(0.9, 0.3, 0.3, 0, 2.7, 1, 0xd8c9a0).build());
  private readonly tail = new Kit().box(0.18, 0.18, 1, 0, 0, 0.5, 0xb07a70).build();
  private readonly thrown: THREE.Object3D[] = [];
  private last!: RatKingPose;
  constructor() { this.root.add(...this.heaps, this.tail); }
  pose(_dt: number, b: RatKingPose): void {
    this.last = b;
    for (const o of this.thrown) o.visible = false;
    this.tail.visible = false;
    this.heaps.forEach((o, i) => {
      const m = b.masses[i];
      o.visible = !!m && !((m.act === 'pipe' || m.act === 'drop') && m.phase === 'hit' && m.t < 0.5);
      if (!m) return;
      const size = (b.masses.length > 1 ? 0.6 : 1) * (b.stage === 'enter' ? clamp((b.age - RAT_SCENE.few) / 4, 0.1, 1) : 1), low = m.act === 'stunned' ? 0.6 : b.stage === 'dying' ? Math.max(0.12, 1 - b.age / 4) : b.stage === 'dead' ? 0.12 : 1;
      o.position.set(m.x, (m.ground ?? 0) + (m.high ?? 0) - (m.act === 'dive' ? 3 : 0), m.z); o.rotation.set(m.act === 'roll' && m.phase === 'hit' ? b.age * 6 : 0, m.heading, 0, 'YXZ'); o.scale.set(size, size * low, size);
      if (m.tail) { const dx = m.tail.x - m.x, dz = m.tail.z - m.z; this.tail.visible = true; this.tail.position.set(m.x, 1.1, m.z); this.tail.rotation.y = Math.atan2(dx, dz); this.tail.scale.z = Math.hypot(dx, dz); }
    });
  }
  flying(id: number, x: number, y: number, z: number): void {
    let o = this.thrown.find((t) => !t.visible);
    if (!o) { o = new Kit().box(0.3, 0.3, 0.7, 0, 0, 0, 0x5a4032).build(); this.thrown.push(o); this.root.add(o); }
    o.visible = true; o.position.set(x, y, z); o.rotation.set(y * 3, id, 0);
  }
  crown(i: number): THREE.Vector3 { const m = this.last.masses[i]; return new THREE.Vector3(m.x, this.last.masses.length > 1 ? 2 : 3.4, m.z); }
  hand(): THREE.Vector3 { return this.crown(0); }
  cable(k: number): THREE.Vector3 { const m = this.last.masses.find((o) => o.tail) ?? this.last.masses[0], t = m.tail ?? m; return new THREE.Vector3(lerp(m.x, t.x, k), 1.1, lerp(m.z, t.z, k)); }
  struck(i: number, heading: number): THREE.Vector3 { const m = this.last.masses[i]; return new THREE.Vector3(m.x - Math.sin(heading), 1.4, m.z - Math.cos(heading)); }
}

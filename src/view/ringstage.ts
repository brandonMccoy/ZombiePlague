import * as THREE from 'three';
import { Kit } from '../assets/kit';
import { BIGTOP, CANVAS, ELEPHANT, RING_ATTACKS, RING_DEATH, RING_SCENE } from '../data/ringmaster';
import { clamp, lerp } from '../sim/math';
import type { Ringmaster } from '../sim/ringmaster';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';
import type { BigTopModel, ElephantLook, ElephantPose, RingLook, RingPose } from './ringlook';

/** Metres the view is away: with him close by and at his farthest, on the elephant, in the opening and at the end. */
const VIEW = { near: 25, far: 32, ride: 33, scene: 15, end: 15, wide: 9, deep: 5, rode: 7.5 };
const RED = 0xff3a1c, GOLD = 0xffc060, SHUTS = 0.9, LINKS = 14;
const PARTY = [0xff4a3a, 0xffd23a, 0x4ac8ff, 0xff5ad0, 0x8aff5a];

const flat = (w = 1, d = 1) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
/** The middle of the ring and its radius. What glows on the ground ends there. */
const edge = { value: new THREE.Vector3(0, 0, 1e6) };
const glows = (color: number, opacity = 0.5) => {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.edge = edge;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <project_vertex>', '#include <project_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround; uniform vec3 edge;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (distance(vGround, edge.xy) > edge.z) discard;');
  };
  return m;
};
/** A pool of light that is soft at its edge. */
const pool = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { power: { value: 0 } },
  vertexShader: 'varying vec2 at; void main() { at = position.xz / 2.6; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 at; uniform float power; void main() { gl_FragColor = vec4(vec3(1.0, 0.88, 0.62) * power * (1.0 - smoothstep(0.35, 1.0, length(at))), 1.0); }',
});
const ease = (k: number) => k * k * (3 - 2 * k);
interface Light { x: number; y: number; z: number; to: { x: number; z: number }; color: number; power: number; angle: number; far: number }

/** Draws the fight in the big top: the tent, the Ringmaster, his elephant, and all they throw about. */
export class RingStage {
  private readonly group = new THREE.Group();
  private tent: BigTopModel | null = null; private body: RingLook | null = null; private beast: ElephantLook | null = null;
  private world!: World;
  private hat!: THREE.Object3D; private readonly hoops: THREE.Object3D[] = [];
  private readonly rings: { line: THREE.Mesh; fill: THREE.Mesh }[] = []; private readonly waves: THREE.Mesh[] = [];
  private lane!: THREE.Mesh; private line!: THREE.Mesh; private spot!: THREE.Mesh; private beam!: THREE.Mesh; private whip!: THREE.InstancedMesh; private rockets!: THREE.InstancedMesh;
  private shutWay = 0; private curtain = 0; private kick = 0; private lit = 1; private flash = 0; private beastFlash = 0; private lick = 0; private fuseTick = 0;
  private burst = [0, 0, 0];
  shake = 0;
  private heave = 0; private heaved = 9;
  private watched = 0; private apart = 0; private close = 1; private mounted = 0;
  private readonly at = new THREE.Vector3();

  constructor(scene: THREE.Scene, private readonly effects: Effects, private readonly make: () => RingLook, private readonly makeBeast: () => ElephantLook, private readonly makeTent: () => BigTopModel) { scene.add(this.group); }

  private get boss(): Ringmaster | null { return this.world.ringmaster; }
  /** 1 while it is dark in the tent, 0 with all lights on. */
  get dark(): number { return this.world?.level.ring && this.inside ? 1 - this.lit : 0; }
  private get inside(): boolean { const at = this.world.level.ring!, p = this.world.player; return Math.hypot(p.x - at.x, p.z - at.z) < BIGTOP.stands.to; }

  reset(world: World): void {
    this.world = world;
    this.body?.dispose?.(); this.beast?.dispose?.();
    this.group.clear();
    this.tent = this.body = this.beast = null;
    this.hoops.length = this.rings.length = this.waves.length = 0;
    this.curtain = this.kick = this.flash = this.beastFlash = this.lick = this.fuseTick = this.shake = this.heave = this.watched = this.apart = this.mounted = 0;
    this.burst = [0, 0, 0]; this.heaved = 9; this.close = 1; this.lit = 0;
    const at = world.level.ring;
    if (!at) return;
    edge.value.set(at.x, at.z, BIGTOP.radius);
    const tent = (this.tent = this.makeTent());
    tent.group.position.set(at.x, 0, at.z);
    this.shutWay = world.gates.way ? 1 : 0;
    tent.setWay(this.shutWay); tent.setCurtain(0); tent.lights(0);
    BIGTOP.poles.forEach((p, i) => { tent.poles[i].position.set(at.x + p.x, 0, at.z + p.z); tent.poles[i].quaternion.identity(); });
    tent.cannon.group.position.set(at.x + BIGTOP.cannon.x, 0, at.z + BIGTOP.cannon.z); tent.cannon.group.rotation.y = Math.PI / 2; tent.cannon.barrel.rotation.x = -0.6;
    for (const o of [...tent.canvases, ...tent.boxes.map((b) => b.group)]) o.visible = false;
    this.body = this.make(); this.beast = this.makeBeast(); this.beast.root.visible = false;
    this.hat = this.body.hat?.() ?? new Kit().box(0.62, 0.06, 0.62, 0, 0, 0, 0x1a1012).box(0.36, 0.42, 0.36, 0, 0.22, 0, 0x1a1012).box(0.38, 0.09, 0.38, 0, 0.08, 0, 0x8a1418).build();
    this.lane = new THREE.Mesh(flat(), glows(0xff1a08, 0.2)); this.line = new THREE.Mesh(flat(), glows(0xff1a08, 0.3)); this.lane.renderOrder = this.line.renderOrder = 3;
    this.spot = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48).rotateX(-Math.PI / 2), pool()); this.spot.renderOrder = 2;
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 1, 1, 28, 1, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { power: { value: 0 } },
      vertexShader: 'varying float h, e; void main() { h = -position.y; vec3 n = normalize(normalMatrix * vec3(normal.x, 0.0, normal.z)), v = normalize((modelViewMatrix * vec4(position, 1.0)).xyz); e = abs(dot(n, v)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float h, e; uniform float power; void main() { gl_FragColor = vec4(vec3(1.0, 0.92, 0.74) * power * pow(clamp(e, 0.0001, 1.0), 1.6) * pow(clamp(1.0 - h * 0.8, 0.0001, 1.0), 1.2), 1.0); }',
    }));
    this.whip = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1, 1, 6), new THREE.MeshLambertMaterial({ color: 0x2a1610 }), LINKS); this.whip.frustumCulled = false; this.whip.castShadow = true;
    this.rockets = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.5, 6), new THREE.MeshBasicMaterial({ color: 0xffd890 }), 24); this.rockets.frustumCulled = false; this.rockets.count = 0;
    this.group.add(tent.group, tent.cannon.group, ...tent.poles, ...tent.canvases, ...tent.boxes.map((b) => b.group), this.body.root, this.beast.root, this.hat, this.lane, this.line, this.spot, this.beam, this.whip, this.rockets);
    this.update(1e-4, 0);
  }

  /** What has to be on the graphics card before the fight. */
  rare(): THREE.Object3D[] {
    if (!this.tent || !this.body || !this.beast) return [];
    while (this.hoops.length < 2) this.addHoop();
    const all = [this.body.root, this.beast.root, this.hat, this.lane, this.line, this.whip, ...this.tent.canvases, ...this.tent.boxes.map((b) => b.group), ...this.hoops];
    for (const o of all) o.visible = true;
    return all;
  }
  private addHoop(): void { const h = this.tent!.hoop(); this.hoops.push(h); this.group.add(h); }

  /** Where the bar of one of them stands, or that of the cannon or a box. */
  brow(id: number): THREE.Vector3 | null {
    const r = this.boss;
    if (!r || !this.body || !this.beast) return null;
    if (id === r.zombie.id) { const c = this.body.crown(); return this.at.set(r.x, c.y + 0.5, r.z); }
    if (r.elephant && id === r.elephant.zombie.id) { const c = this.beast.crown(); return this.at.set(r.elephant.x, Math.max(c.y, 4) + (r.riding ? 2.4 : 0.6), r.elephant.z); }
    const g = r.gear.find((o) => o.body.id === id);
    return g ? this.at.set(g.body.x, g.what === 'box' ? 3.2 : 2.8, g.body.z) : null;
  }
  /** The ways a current takes through him or his elephant. */
  currents(id: number): THREE.Vector3[][] {
    const { body: b, beast, boss: r } = this;
    if (!r || !b || !beast) return [];
    if (id === r.elephant?.zombie.id) { const top = beast.crown(), up = beast.saddle(); return [[beast.foot(0), up, top], [beast.foot(3), up, top], [beast.foot(1), up, beast.foot(2)]]; }
    const hips = new THREE.Vector3(r.x, r.y + 1.3, r.z), top = b.crown();
    return [[b.foot('L'), hips, top], [b.foot('R'), hips, b.hand('R')], [b.hand('L'), hips, top]];
  }
  /** What the few real lights shine on in here, the most important first. */
  lights(): Light[] {
    const at = this.world?.level.ring, r = this.boss;
    if (!at || !this.inside) return [];
    const p = this.world.player, out: Light[] = [];
    if (r?.act === 'cannon') out.push({ x: r.cannonAt.x + 2, y: 9, z: r.cannonAt.z + 5, to: r.cannonAt, color: 0xffd090, power: 130 + 50 * Math.sin(r.time * 12), angle: 0.32, far: 24 });
    else if (r) out.push({ x: r.x + 0.5, y: r.y + 10, z: r.z + 4.5, to: r, color: 0xffe2b0, power: (r.scene >= 0 ? clamp((r.scene - RING_SCENE.spot) * 8, 0, 1) * 85 : 60) * (r.hidden ? 0 : 1), angle: r.riding ? 0.55 : 0.32, far: 24 });
    if (this.lit > 0.02) {
      const warm = 150 * this.lit;
      out.push({ x: at.x, y: 13, z: at.z + 3, to: at, color: 0xffb878, power: warm * 1.8, angle: 1.1, far: 34 });
      out.push({ x: p.x + 1, y: 9.5, z: p.z + 5, to: p, color: 0xffd0a0, power: warm * 0.75, angle: 0.6, far: 22 });
    }
    for (const c of r?.canvases ?? []) out.push({ x: c.x, y: 4, z: c.z, to: c, color: 0xff7a2c, power: 90 + 25 * Math.random(), angle: 1.15, far: 16 });
    return out;
  }

  // ---- what happens

  handle(e: GameEvent): void {
    const { effects, tent } = this, r = this.boss, at = this.world.level.ring;
    if (!tent || !at) return;
    const party = (x: number, y: number, z: number, n: number) => { for (const c of PARTY) effects.motes(x, y, z, n, c); };
    switch (e.type) {
      case 'ringShuts': this.jolt(0.2); break;
      case 'ringScene': if (e.beat === 'lights') { this.jolt(0.5); for (const [x, z] of [[-8, -9], [8, -9], [-11, 5], [11, 5]]) { effects.arc(at.x + x, 0.6, at.z + z, 1.2, 10); party(at.x + x, 2.5, at.z + z, 5); } } break;
      case 'ringStep': if (e.force > 0.7) effects.dust(e.x, e.z, 0.35); break;
      case 'whipCracks': this.jolt(0.3); effects.arc(e.x, 0.35, e.z, 0.7, 9); effects.dust(e.x, e.z, 0.9); break;
      case 'hoopJumped': party(e.x, 1.3, e.z, 3); break;
      case 'hoopBounces': effects.dust(e.x, e.z, 0.6); break;
      case 'hoopOut': effects.dust(e.x, e.z, 0.8); for (let i = 0; i < 8; i++) effects.ember(e.x + Math.random() - 0.5, 0.6, e.z + Math.random() - 0.5); break;
      case 'cannonFires': { const m = tent.cannon.muzzle.getWorldPosition(new THREE.Vector3()); this.kick = 1; this.jolt(0.9); this.stomp(0.3); effects.arc(m.x, m.y, m.z, 2, 24); effects.plume(m.x, m.y, m.z, 1.2); party(m.x, m.y, m.z, 7); break; }
      case 'cannonBackfires': this.kick = 1; this.jolt(1); this.stomp(0.4); effects.blast(e.x, e.z, 2.6); effects.label('Backfired', e.x, 4, e.z, '#ffe08a'); break;
      case 'ringLands': this.jolt(0.85); this.stomp(0.4); effects.slam(e.x, e.z, e.radius); effects.ring(e.x, e.z, e.radius, GOLD); effects.dust(e.x, e.z, 2.2); break;
      case 'ringWindup': if (e.act === 'box') for (const b of BIGTOP.boxes) effects.dust(at.x + b.x, at.z + b.z, 1.4); break;
      case 'boxesSwap': effects.dust(e.x, e.z, 0.7); break;
      case 'boxFound': this.jolt(0.5); effects.label('Stunned', e.x, 3.6, e.z, '#ffe08a'); effects.scrape(e.x, 1.4, e.z, 3, 12); party(e.x, 1.6, e.z, 5); break;
      case 'boxOpens': party(e.x, 1.6, e.z, 6); break;
      case 'boxBursts': this.jolt(0.7); this.burst[e.i] = 1e-3; effects.arc(e.x, 1.4, e.z, 2.2, 28); party(e.x, 1.8, e.z, 12); effects.scrape(e.x, 1.2, e.z, 4, 14); effects.dust(e.x, e.z, 2.2); break;
      case 'rocketFlies': effects.arc(e.x, 2, e.z, 0.6, 5); break;
      case 'rocketBursts': this.jolt(0.35); effects.arc(e.x, 0.5, e.z, 1.5, 14); party(e.x, 0.8, e.z, 6); effects.scorch(e.x, e.z); break;
      case 'elephantComes': this.jolt(0.4); break;
      case 'elephantStep': { this.jolt(0.12 + 0.3 * e.force); this.stomp(0.05 + 0.12 * e.force); const f = this.beast?.foot(e.foot) ?? this.at.set(e.x, 0, e.z); effects.dust(f.x, f.z, 0.7 + e.force); break; }
      case 'elephantWindup': if (e.act === 'stunned') { this.jolt(1); effects.label('Stunned', e.x, 5.4, e.z, '#ffe08a'); } break;
      case 'elephantHits':
        if (e.act === 'stomp') { this.jolt(0.95); this.stomp(0.5); effects.slam(e.x, e.z, 3); effects.dust(e.x, e.z, 2.6); }
        if (e.act === 'halt') { this.jolt(0.6); effects.dust(e.x, e.z, 2.4); effects.scrape(e.x, 0.8, e.z, 3, 8); }
        break;
      case 'poleCracks': this.jolt(0.9); this.stomp(0.4); effects.scrape(e.x, 1.6, e.z, 4, 20); break;
      case 'poleFalls': this.jolt(1); this.stomp(0.5); effects.scrape(e.x, 1.4, e.z, 4, 22); effects.dust(e.x, e.z, 2); break;
      case 'canvasLands': this.jolt(0.7); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; effects.dust(e.x + Math.sin(a) * CANVAS.radius * 0.85, e.z + Math.cos(a) * CANVAS.radius * 0.85, 2.2); effects.flame(e.x + Math.sin(a) * 2.6, 0.4, e.z + Math.cos(a) * 2.6, 1.6); } break;
      case 'elephantFalls': effects.label('The elephant is down', e.x, 5.6, e.z, '#ffd84a'); this.jolt(0.4); break;
      case 'elephantDown': this.jolt(1); this.stomp(0.7); effects.slam(e.x, e.z, 3.2); for (let i = 0; i < 6; i++) effects.dust(e.x + (Math.random() - 0.5) * 5, e.z + (Math.random() - 0.5) * 4, 2.6); effects.pool(e.x, e.z + 1, 2.4); break;
      case 'zombieHit': {
        const big = r?.elephant?.zombie.id === e.id;
        if (r?.zombie.id === e.id) { this.flash = Math.max(this.flash, clamp(e.damage / 60, 0.35, 1)); if (e.bullet) effects.wound(e.x, r.y + 1.3 + Math.random() * 0.7, e.z, e.heading, 0.6); }
        else if (big) { this.beastFlash = Math.max(this.beastFlash, clamp(e.damage / 90, 0.25, 1)); if (e.bullet) effects.wound(e.x - Math.sin(e.heading) * ELEPHANT.radius * 0.8, 1.2 + Math.random() * 1.6, e.z - Math.cos(e.heading) * ELEPHANT.radius * 0.8, e.heading, 0.8); }
        else if (e.kind === 'ringgear' && e.bullet) effects.scrape(e.x, 1.5, e.z, -Math.sin(e.heading) * 3, 3);
        break;
      }
      case 'ringDied': effects.label(`+${e.xp} XP`, e.x, 3.6, e.z, '#ffd84a'); this.jolt(0.6); effects.pool(e.x, e.z, 1.2); break;
    }
  }
  private jolt(force: number): void { this.shake = Math.max(this.shake, force); }
  private stomp(metres: number): void { if (metres < this.heave * Math.exp(-this.heaved * 7)) return; this.heave = metres; this.heaved = 0; }
  /** Metres the whole view is lowered by the last heavy blow. */
  sink(): number { return -this.heave * Math.exp(-this.heaved * 7) * Math.sin(this.heaved * 24); }

  // ---- each frame

  update(dt: number, time: number): void {
    const { world, tent, body, beast } = this, at = world.level.ring, r = this.boss;
    this.heaved += dt; this.flash = Math.max(0, this.flash - dt * 6); this.beastFlash = Math.max(0, this.beastFlash - dt * 6);
    if (!at || !tent || !body || !beast) return;
    const p = world.player, stage = { x: at.x + BIGTOP.stage.x, z: at.z + BIGTOP.stage.z };
    this.shutWay += clamp((world.gates.way ? 1 : 0) - this.shutWay, -dt / SHUTS, dt / SHUTS); tent.setWay(this.shutWay);
    // Dark until he has said his line. The fire is lower in the end.
    const want = !r || (r.scene >= 0 && r.scene < RING_SCENE.lights) ? 0.05 : r.deadFor >= 0 ? 0.6 : 1;
    this.lit += clamp(want - this.lit, -dt / 1.2, dt / 0.35);
    tent.lights(r && r.scene >= RING_SCENE.lights && r.scene < RING_SCENE.lights + 0.6 && Math.random() < 0.3 ? 0.2 : this.lit);
    tent.crowd(time, r?.mood ?? 0, r?.hush ?? 0);
    const came = r?.elephant && r.elephant.act === 'enter' ? 1 : r?.elephant ? 0.35 : 0;
    this.curtain += clamp(came - this.curtain, -dt / 1.4, dt / 0.5); tent.setCurtain(this.curtain);
    const a = r?.zombie.ailing.active;
    const pose: RingPose = r ? {
      x: r.x, y: r.y, z: r.z, heading: r.heading, speed: r.speed, gait: r.gait, act: r.act, phase: r.actPhase, t: r.t, scene: r.scene, dead: r.deadFor, anger: r.anger, hatted: r.hat.state === 'worn', lash: r.lash, aim: r.aim,
      frozen: !!a?.ice, electric: !!a?.electric, burning: !!a?.fire, hurt: this.flash, health: r.zombie.health / r.zombie.fullHealth,
    } : { ...stage, y: 0, heading: Math.PI, speed: 0, gait: 0, act: 'move', phase: 'windup', t: 0, scene: 0, dead: -1, anger: 0, hatted: true, lash: null, aim: stage, frozen: false, electric: false, burning: false, hurt: 0, health: 1 };
    // His own saddle moves with the elephant's back.
    const e = r?.elephant;
    beast.root.visible = !!e;
    if (e) {
      const b = e.zombie.ailing.active, long = Math.sin(e.jet), deep = Math.cos(e.jet);
      const look: ElephantPose = { x: e.x, z: e.z, heading: e.heading, speed: e.speed, gait: e.gait, act: e.act, phase: e.actPhase, t: e.t, aim: e.act === 'spray' ? { x: e.brow.x + long * 8, z: e.brow.z + deep * 8 } : e.aim, battered: e.battered, frozen: !!b.ice, electric: !!b.electric, burning: !!b.fire, hurt: this.beastFlash, health: e.share };
      if (dt > 0) beast.pose(dt, look, time);
      if (r.riding) { const s = beast.saddle(); pose.x = s.x; pose.y = s.y; pose.z = s.z; }
    }
    body.root.visible = !r?.hidden;
    if (dt > 0) body.pose(dt, pose, time);
    if (r) this.follow(r, dt, time); else { this.hat.visible = this.lane.visible = this.line.visible = this.whip.visible = this.spot.visible = this.beam.visible = false; for (const h of this.hoops) h.visible = false; }
    const seen = r && !p.dead ? 1 : 0;
    this.watched += clamp(seen - this.watched, -dt * 0.6, dt * (r && r.scene >= 0 ? 0.9 : 1.2));
    if (!r) return;
    const o = r.elephant?.alive ? r.elephant : r;
    this.apart += (clamp((Math.hypot(o.x - p.x, o.z - p.z) - 6) / 12, 0, 1) - this.apart) * (1 - Math.exp(-2 * dt));
    this.mounted += ((r.elephant?.alive || r.act === 'call' ? 1 : 0) - this.mounted) * (1 - Math.exp(-1.6 * dt));
    this.close += ((r.scene >= 0 ? 1 - clamp((r.scene - RING_SCENE.lights + 0.3) / 1, 0, 1) : 0) - this.close) * (1 - Math.exp(-3.5 * dt));
  }

  /** Everything of the fight that moves apart from the two. */
  private follow(r: Ringmaster, dt: number, time: number): void {
    const { effects, body, beast } = this, tent = this.tent!, at = r.ring, { hoops: hoop, whip } = RING_ATTACKS;
    // The spotlight of the opening, which stays on him a little and finds him again at the end.
    const spot = (r.scene >= 0 ? clamp((r.scene - RING_SCENE.spot) * 12, 0, 1) * (1 - 0.8 * clamp((r.scene - RING_SCENE.lights) * 2, 0, 1)) : r.deadFor >= 0 ? clamp((r.deadFor - RING_DEATH.limps) / 1.5, 0, 1) : 0.2) * (r.hidden || r.riding ? 0 : 1);
    this.spot.visible = this.beam.visible = spot > 0.02;
    this.spot.position.set(r.x, 0.12, r.z); (this.spot.material as THREE.ShaderMaterial).uniforms.power.value = 0.16 * spot;
    this.beam.position.set(r.x + 0.8, 9, r.z - 1.6);
    const way = new THREE.Vector3(r.x, 0, r.z).sub(this.beam.position), long = way.length();
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), way.normalize()); this.beam.scale.set(2.4, long, 2.4);
    (this.beam.material as THREE.ShaderMaterial).uniforms.power.value = 0.2 * spot;
    // His hat.
    this.hat.visible = r.hat.state !== 'worn';
    this.hat.position.set(r.hat.x, r.hat.y, r.hat.z); this.hat.rotation.set(0.12 * Math.sin(time * 9), time * 22, 0);
    if (this.hat.visible && Math.random() < dt * 25) effects.scrape(r.hat.x, r.hat.y, r.hat.z, (Math.random() - 0.5) * 5, 1);
    // Hoops roll about their own axis, which lies across their way.
    while (this.hoops.length < r.hoops.length) this.addHoop();
    this.hoops.forEach((m, i) => {
      const h = r.hoops[i]; m.visible = !!h;
      if (!h) return;
      m.position.set(h.x, 0, h.z); m.rotation.set(0, h.way - Math.PI / 2, 0);
      const wheel = m.children[0]; if (wheel?.name === 'wheel') wheel.rotation.z = -h.rolled / hoop.radius;
      for (let n = dt * 34; n > 0; n--) if (Math.random() < n) { const a = Math.random() * 6.28, out = Math.cos(a) * hoop.radius; effects.tongue(h.x + Math.sin(h.way) * out, hoop.radius + Math.sin(a) * hoop.radius, h.z + Math.cos(h.way) * out, 0.5 + Math.random() * 0.4, Math.sin(h.way) * 3, Math.cos(h.way) * 3); }
    });
    this.lash(r);
    // The cannon.
    const { cannon } = tent, fuse = r.fuse, lift = r.act === 'cannon' ? 0.75 : 0.6;
    this.kick = Math.max(0, this.kick - dt * 1.8);
    cannon.group.rotation.y = r.barrel; cannon.barrel.rotation.x += (-lift - cannon.barrel.rotation.x) * (1 - Math.exp(-4 * dt)); cannon.kick(this.kick); cannon.soot?.(r.soot);
    if (r.act === 'cannon' && fuse >= 0) cannon.group.position.x = at.x + BIGTOP.cannon.x + Math.sin(time * 60) * 0.02 * (1 - fuse); else cannon.group.position.x = at.x + BIGTOP.cannon.x;
    if (fuse >= 0 && (this.fuseTick += dt) > 0.035) { this.fuseTick = 0; const f = cannon.fuseFoot.getWorldPosition(new THREE.Vector3()).lerp(cannon.fuseTip.getWorldPosition(this.at), fuse); effects.arc(f.x, f.y, f.z, 0.7, 5); }
    if (r.soot && r.act === 'sooty' && Math.random() < dt * 14) effects.plume(r.x, r.y + 1.6, r.z, 0.6);
    // The boxes.
    r.boxes.forEach((b, i) => {
      const m = tent.boxes[i]; m.group.visible = b.up > 0;
      if (b.up <= 0) { this.burst[i] = 0; m.burst(0); return; }
      if (this.burst[i] > 0) this.burst[i] = Math.min(1, this.burst[i] + dt * 2.2);
      const waits = r.asks && b.state === 'whole' ? Math.max(0, Math.sin(time * 5 + i * 2)) ** 8 * 0.05 : 0;
      m.group.position.set(b.x, (ease(b.up) - 1) * (BIGTOP.box[1] + 0.05), b.z); m.group.rotation.set(0, 0, Math.sin(time * 40) * waits); m.doors(b.door); m.burst(this.burst[i]);
    });
    // Rockets in a high bow.
    const { flight } = RING_ATTACKS.fireworks, m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (const k of r.rockets) {
      if (k.age < 0 || n >= 24) continue;
      const t = clamp(k.age / flight, 0, 1), pos = (s: number) => new THREE.Vector3(lerp(k.from.x, k.to.x, s), 1.6 * (1 - s) + 16 * s * (1 - s), lerp(k.from.z, k.to.z, s)), here = pos(t);
      this.rockets.setMatrixAt(n++, m.compose(here, q.setFromUnitVectors(up, pos(t + 0.03).sub(here).normalize()), one));
      if (Math.random() < dt * 60) effects.ember(here.x, here.y, here.z);
    }
    this.rockets.count = n; this.rockets.instanceMatrix.needsUpdate = true;
    // Poles tip over about their feet, and pull the canvas down.
    r.poles.forEach((o, i) => {
      const k = o.state === 'up' ? 0 : clamp(o.age / CANVAS.falls, 0, 1), pole = tent.poles[i], sheet = tent.canvases[i];
      if (k > 0) pole.quaternion.setFromAxisAngle(new THREE.Vector3(Math.cos(o.way), 0, -Math.sin(o.way)), k * k * (Math.PI / 2 - 0.05));
      sheet.visible = k > 0;
      if (!sheet.visible) return;
      const fall = k * k; sheet.position.set(o.canvas.x, (1 - fall) * 11, o.canvas.z); sheet.scale.set(0.75 + 0.25 * fall, 1 + (1 - fall) * 3, 0.75 + 0.25 * fall); sheet.rotation.y = i * 1.4 + (1 - fall) * 0.4;
      if (o.state === 'falling' && Math.random() < dt * 40) effects.flame(o.canvas.x + (Math.random() - 0.5) * 6, sheet.position.y, o.canvas.z + (Math.random() - 0.5) * 6, 1.4);
    });
    this.lick += dt * r.canvases.length * 30;
    for (; this.lick > 1; this.lick--) { const c = r.canvases[Math.floor(Math.random() * r.canvases.length)], a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * (CANVAS.radius - 0.3); effects.tongue(c.x + Math.sin(a) * d, 0.15, c.z + Math.cos(a) * d, 0.9 + Math.random() * 1.1); if (Math.random() < 0.02) effects.plume(c.x + Math.sin(a) * d, 1.6, c.z + Math.cos(a) * d, 0.9); }
    // What is about to come down where, and what comes along where.
    const spots = r.alive ? r.dangers : [];
    while (this.rings.length < spots.length) { const line = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 60).rotateX(-Math.PI / 2), glows(RED, 0.7)), fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), glows(RED, 0.22)); line.renderOrder = fill.renderOrder = 4; this.rings.push({ line, fill }); this.group.add(line, fill); }
    this.rings.forEach(({ line, fill }, i) => {
      const s = spots[i]; line.visible = fill.visible = !!s;
      if (!s) return;
      // He himself throws a real shadow, darker the nearer he is.
      const shadow = s.what === 'cannon', mat = fill.material as THREE.MeshBasicMaterial; mat.color.setHex(shadow ? 0x000000 : RED); mat.opacity = shadow ? 0.25 + 0.5 * s.k : 0.22;
      line.position.set(s.x, 0.15, s.z); line.scale.setScalar(s.radius); fill.position.set(s.x, 0.14, s.z); fill.scale.setScalar(Math.max(0.05, s.radius * (shadow ? 0.35 + 0.65 * s.k : s.k)));
    });
    const strip = (mesh: THREE.Mesh, o: { from: { x: number; z: number }; to: { x: number; z: number }; k: number } | null, wide: number, power: number) => {
      mesh.visible = !!o && r.alive;
      if (!o) return;
      const dx = o.to.x - o.from.x, dz = o.to.z - o.from.z;
      mesh.position.set((o.from.x + o.to.x) / 2, 0.13, (o.from.z + o.to.z) / 2); mesh.rotation.y = Math.atan2(dx, dz); mesh.scale.set(wide * 2, 1, Math.max(0.1, Math.hypot(dx, dz)));
      (mesh.material as THREE.MeshBasicMaterial).opacity = power * (0.35 + 0.65 * o.k);
    };
    strip(this.line, r.line, whip.wide, 0.5);
    strip(this.lane, r.elephant?.lane ?? null, ELEPHANT.charge.wide, 0.26 + 0.05 * Math.sin(time * 14));
    // Rings of the elephant's stomp, and the filth from its trunk.
    const waves = r.elephant?.waves.filter((w) => w.waits <= 0 && w.r < BIGTOP.radius * 1.7) ?? [];
    while (this.waves.length < waves.length) { const w = new THREE.Mesh(new THREE.TorusGeometry(1, 0.02, 6, 72).rotateX(-Math.PI / 2), glows(0xffb878, 0.8)); w.renderOrder = 4; this.waves.push(w); this.group.add(w); }
    this.waves.forEach((w, i) => {
      const o = waves[i]; w.visible = !!o;
      if (!o) return;
      w.position.set(o.x, 0.15, o.z); w.scale.set(o.r, 14, o.r);
      if (Math.random() < dt * 45) { const a = Math.random() * 6.28, x = o.x + Math.sin(a) * o.r, z = o.z + Math.cos(a) * o.r; if (Math.hypot(x - at.x, z - at.z) < BIGTOP.radius) effects.dust(x, z, 0.8); }
    });
    const e = r.elephant;
    if (e?.act === 'spray' && e.actPhase === 'hit') { const o = beast!.trunk(); effects.filth(o.x, o.y, o.z, e.jet, ELEPHANT.spray.long, dt); }
    if (r.deadFor >= 0 && r.deadFor < RING_DEATH.ends && Math.random() < dt * 3) { const c = body!.crown(); effects.spurt(c.x, c.y - 0.9, c.z, r.heading, 0.35); }
  }

  /** The whip from his hand to its tip, in a wave that runs out along it. */
  private lash(r: Ringmaster): void {
    const tip = r.lash;
    this.whip.visible = !!tip;
    if (!tip) return;
    const hand = this.body!.hand('R'), end = new THREE.Vector3(tip.x, tip.y, tip.z), along = end.clone().sub(hand), side = new THREE.Vector3(along.z, 0, -along.x).normalize(), slack = r.actPhase === 'hit' ? 1 - r.t : r.actPhase === 'windup' ? 0.8 : 0.5;
    const at = (k: number) => hand.clone().lerp(end, k).add(new THREE.Vector3(0, Math.sin(k * Math.PI) * 1.1 * slack, 0)).addScaledVector(side, Math.sin(k * 7 + r.t * 4) * 0.5 * slack * k);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let from = at(0);
    for (let i = 0; i < LINKS; i++) { const to = at((i + 1) / LINKS), d = to.clone().sub(from), long = d.length() || 0.01, thick = lerp(0.045, 0.014, i / LINKS); this.whip.setMatrixAt(i, m.compose(from.clone().lerp(to, 0.5), q.setFromUnitVectors(up, d.normalize()), new THREE.Vector3(thick, long * 1.05, thick))); from = to; }
    this.whip.instanceMatrix.needsUpdate = true;
  }

  private get eased(): number { return ease(clamp(this.watched, 0, 1)); }
  /** Metres from the camera to the middle of the picture. */
  distance(usual: number): number {
    const r = this.boss;
    if (!r) return usual;
    const end = r.deadFor >= 0 ? clamp((r.deadFor - 0.4) / 2, 0, 1) : 0, fight = lerp(lerp(VIEW.near, VIEW.far, this.apart), VIEW.ride, this.mounted);
    return lerp(usual, lerp(lerp(fight, VIEW.scene, this.close), VIEW.end, ease(end)), this.eased);
  }
  /** Where the middle of the picture should be: between the two. On him in the opening and at the end. */
  focus(x: number, z: number): { x: number; z: number } {
    const { player: p } = this.world, r = this.boss;
    if (!r || this.watched <= 0) return { x, z };
    const deep = lerp(VIEW.deep, VIEW.rode, this.mounted), k = this.eased, o = r.elephant?.alive ? r.elephant : r;
    if (!r.alive) return { x: lerp(x, r.x, k), z: lerp(z, r.z - 0.6, k) };
    const on = r.scene >= 0 ? this.close : 0, mid = { x: p.x + clamp((o.x - p.x) * 0.5, -VIEW.wide, VIEW.wide), z: p.z + clamp((o.z - p.z) * 0.5, -deep, deep) - 0.6 };
    return { x: lerp(x, lerp(mid.x, r.x, on), k), z: lerp(z, lerp(mid.z, r.z - 0.6, on), k) };
  }
}

/** Boxes in the shape of him, for a copy of the game without the models. */
export class PlainRingmaster implements RingLook {
  readonly root = new THREE.Group();
  private readonly head = new Kit().box(0.26, 0.32, 0.26, 0, 0.16, 0, 0x9aa284).box(0.22, 0.05, 0.04, 0, 0.06, 0.13, 0xa01018).build();
  private readonly top = new Kit().box(0.62, 0.06, 0.62, 0, 0, 0, 0x1a1012).box(0.36, 0.42, 0.36, 0, 0.22, 0, 0x1a1012).build();
  private readonly face = new Kit().box(0.15, 0.15, 0.15, 0, 0.08, 0, 0xb0a890).build();
  private readonly legs: THREE.Object3D[] = []; private readonly arms: THREE.Object3D[] = [];
  constructor() {
    this.root.add(new Kit().box(0.46, 0.9, 0.28, 0, 1.55, 0, 0x7a1418).box(0.5, 0.7, 0.05, 0, 1, -0.15, 0x7a1418).box(0.12, 0.6, 0.02, 0, 1.6, 0.15, 0xc8a040).build(), this.head);
    this.head.position.y = 2; this.face.position.y = 0.32; this.top.position.y = 0.34; this.head.add(this.face, this.top);
    for (const s of [1, -1]) {
      const leg = new THREE.Group(), arm = new THREE.Group();
      leg.add(new Kit().box(0.16, 1.1, 0.18, 0, -0.55, 0, 0xc8c0b0).box(0.18, 0.5, 0.24, 0, -0.86, 0.03, 0x141010).build()); leg.position.set(s * 0.13, 1.12, 0);
      arm.add(new Kit().box(0.13, 0.9, 0.14, 0, -0.45, 0, 0x7a1418).box(0.12, 0.14, 0.12, 0, -0.95, 0, 0xe0dcd0).build()); arm.position.set(s * 0.31, 1.95, 0);
      this.legs.push(leg); this.arms.push(arm); this.root.add(leg, arm);
    }
  }
  pose(_dt: number, b: RingPose, time: number): void {
    const { act, phase, t } = b, bow = b.scene >= RING_SCENE.bows && b.scene < RING_SCENE.hat + 0.4 ? Math.sin(clamp((b.scene - RING_SCENE.bows) / 1.7, 0, 1) * Math.PI) : 0;
    this.root.position.set(b.x, b.y, b.z);
    this.root.rotation.set(bow * 0.9 + (act === 'flight' && phase === 'hit' ? 1.3 : act === 'stunned' || act === 'sooty' ? 0.4 : 0), b.heading, b.anger === 3 || b.dead >= 0 ? Math.sin(b.gait * 6.283) * 0.14 : 0, 'YXZ');
    this.root.scale.y = act === 'ride' || (act === 'whip' && b.y > 2) ? 0.8 : act === 'stunned' ? 0.7 : 1;
    this.top.visible = b.hatted && b.dead < RING_DEATH.hat; this.top.position.y = 0.34 + (b.scene > RING_SCENE.hat && b.scene < RING_SCENE.speaks ? 0.3 : 0);
    const up = act === 'whip' ? (phase === 'windup' ? 2.6 : 1.4) : act === 'hat' || act === 'hoops' || act === 'call' ? 2.4 * (phase === 'recover' ? 1 - t : 1) : 0.15;
    this.arms.forEach((o, i) => { o.rotation.x = -(i ? up : act === 'hoops' ? up : 0.15) + Math.sin((b.gait + i / 2) * 6.283) * 0.3; o.rotation.z = b.electric ? Math.sin(time * 60) * 0.3 : 0; });
    this.legs.forEach((o, i) => { o.rotation.x = act === 'ride' ? -1.2 : Math.sin((b.gait + i / 2) * 6.283) * 0.6 * clamp(b.speed / 3, 0, 1); });
  }
  private spot(side: number, y: number, ahead: number): THREE.Vector3 { this.root.updateMatrix(); return new THREE.Vector3(side, y, ahead).applyMatrix4(this.root.matrix); }
  crown(): THREE.Vector3 { return this.spot(0, 2.6, 0); }
  foot(side: 'L' | 'R'): THREE.Vector3 { return this.spot(side === 'L' ? 0.13 : -0.13, 0, 0); }
  hand(side: 'L' | 'R'): THREE.Vector3 { const i = side === 'L' ? 0 : 1, a = -this.arms[i].rotation.x; return this.spot(i ? -0.31 : 0.31, 1.95 - Math.cos(a) * 0.95, Math.sin(a) * 0.95); }
}

export class PlainElephant implements ElephantLook {
  readonly root = new THREE.Group();
  private readonly legs: THREE.Object3D[] = []; private readonly nose = new THREE.Group(); private readonly body = new THREE.Group();
  constructor() {
    this.body.add(new Kit().box(2.3, 2, 3.8, 0, 2.5, -0.3, 0x5a564e).box(2.4, 0.12, 2, 0, 3.55, -0.3, 0x7a1c4a).box(1.5, 1.6, 1.3, 0, 2.9, 2.1, 0x625e54).box(1.2, 1.4, 0.12, 1.2, 2.9, 1.7, 0x4e4a42, { ry: 0.4 }).box(1.2, 1.4, 0.12, -1.2, 2.9, 1.7, 0x4e4a42, { ry: -0.4 }).box(0.16, 0.16, 1, 0.5, 2.2, 3, 0xd8d0b8).box(0.16, 0.16, 0.6, -0.5, 2.2, 2.9, 0xd8d0b8).build(), this.nose);
    this.nose.add(new Kit().box(0.4, 0.4, 1.9, 0, 0, 0.9, 0x5a564e).build()); this.nose.position.set(0, 2.5, 2.6);
    this.root.add(this.body);
    for (const [x, z] of [[0.75, 1.1], [-0.75, 1.1], [0.75, -1.7], [-0.75, -1.7]]) { const l = new THREE.Group(); l.add(new Kit().box(0.62, 1.8, 0.7, 0, -0.9, 0, 0x524e46).build()); l.position.set(x, 1.8, z); this.legs.push(l); this.root.add(l); }
  }
  pose(_dt: number, b: ElephantPose): void {
    const rears = b.act === 'stomp' ? (b.phase === 'windup' ? ease(b.t) : b.phase === 'hit' ? 1 - b.t : 0) : 0, over = b.act === 'fall' ? (b.phase === 'hit' ? b.t * b.t : 0) : b.act === 'down' ? 1 : 0;
    this.root.position.set(b.x, over * 0.5, b.z); this.root.rotation.set(-rears * 0.5, b.heading, over * 1.45, 'YXZ'); this.root.position.y += rears * 0.6;
    this.legs.forEach((l, i) => { l.rotation.x = Math.sin((b.gait + [0, 0.5, 0.75, 0.25][i]) * 6.283) * 0.5 * clamp(b.speed / 2, 0, 1); });
    this.nose.rotation.x = b.act === 'spray' ? 0.1 : b.act === 'charge' ? -0.6 : 1.2;
    this.nose.rotation.y = b.act === 'spray' ? clamp(Math.atan2(Math.sin(Math.atan2(b.aim.x - b.x, b.aim.z - b.z) - b.heading), Math.cos(Math.atan2(b.aim.x - b.x, b.aim.z - b.z) - b.heading)), -1, 1) : 0;
    this.root.updateMatrixWorld(true);
  }
  private spot(x: number, y: number, z: number): THREE.Vector3 { this.root.updateMatrix(); return new THREE.Vector3(x, y, z).applyMatrix4(this.root.matrix); }
  crown(): THREE.Vector3 { return this.spot(0, 3.8, 2); }
  trunk(): THREE.Vector3 { return this.nose.localToWorld(new THREE.Vector3(0, 0, 1.9)); }
  saddle(): THREE.Vector3 { return this.spot(0, ELEPHANT.saddle - 0.6, -0.2); }
  foot(i: number): THREE.Vector3 { const [x, z] = [[0.75, 1.1], [-0.75, 1.1], [0.75, -1.7], [-0.75, -1.7]][i]; return this.spot(x, 0, z); }
}

/** The big top in boxes, until src/assets/bigtop.ts is there. */
export function plainBigTop(): BigTopModel {
  const group = new THREE.Group(), { radius, curb, way, curtain, stands, main, box, cannon: gun } = BIGTOP, k = new Kit(), seats = new Kit();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(radius + 2, 64).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8a6a42 })); floor.position.y = 0.03; floor.receiveShadow = true; group.add(floor);
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2, sin = Math.sin(a), cos = Math.cos(a);
    if (Math.abs(sin) * radius < (cos > 0 ? way : curtain) && Math.abs(cos) > 0.5) continue;
    k.box(1.62, curb[0], curb[1], sin * (radius + curb[1] / 2), curb[0] / 2, cos * (radius + curb[1] / 2), i % 2 ? 0x8a1a1c : 0xc8b88a, { ry: a });
    if (cos > 0.45) continue;
    for (let row = 0; row < 5; row++) { const d = stands.from + 1 + row * 1.8, y = 0.6 + row * 0.9; k.box(d * 0.115, 0.2, 1.7, sin * d, y, cos * d, 0x4a3626, { ry: a }); for (const s of [-0.5, 0.5]) seats.box(0.5, 0.9, 0.4, sin * d + cos * s, y + 0.55, cos * d - sin * s, [0x4a5a48, 0x5a4a52, 0x3e4a5a][(i + row) % 3], { ry: a }); }
  }
  k.box(main.r * 2, 14, main.r * 2, main.x, 7, main.z, 0xb8a27a);
  const crowd = seats.build(); group.add(k.build(), crowd);
  const gate = new Kit().box(way * 2, 1.4, 0.2, 0, 0.7, 0, 0x8a1a1c).build(), drape = [1, -1].map((s) => { const m = new Kit().box(curtain, 5, 0.2, 0, 2.5, 0, 0x6a1020).build(); m.position.set((s * curtain) / 2, 0, -radius - 1); return m; }); gate.position.z = radius + 0.3; group.add(gate, ...drape);
  const bulbs = new THREE.Group(), bulb = new THREE.MeshBasicMaterial({ color: 0xffd890 }); for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; if (Math.cos(a) > 0.45) continue; const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), bulb); m.position.set(Math.sin(a) * 15.6, 0.95, Math.cos(a) * 15.6); bulbs.add(m); } group.add(bulbs);
  const poles = BIGTOP.poles.map(() => { const g = new THREE.Group(); g.add(new Kit().box(BIGTOP.pole * 2, 11, BIGTOP.pole * 2, 0, 5.5, 0, 0xa03028).build()); return g; });
  const canvases = BIGTOP.poles.map(() => { const g = new THREE.Group(), kit = new Kit(); for (let i = 0; i < 9; i++) kit.box(1.1, 0.14 + (i % 3) * 0.1, 2 * Math.sqrt(Math.max(1, CANVAS.radius ** 2 - (i - 4) ** 2 * 1.1)), (i - 4) * 1.04, 0.1, 0, i % 2 ? 0x5a1814 : 0x6e6450, { rz: (i % 2 ? 1 : -1) * 0.12 }); g.add(kit.build()); return g; });
  const carriage = new THREE.Group(), barrel = new THREE.Group(), muzzle = new THREE.Object3D(), fuseFoot = new THREE.Object3D(), fuseTip = new THREE.Object3D(), tube = new Kit().box(1.1, 1.1, 3.2, 0, 0, 0.6, 0x243a7a).box(1.2, 1.2, 0.2, 0, 0, 2.1, 0xd0a840).build();
  barrel.add(tube, muzzle, fuseFoot, fuseTip); barrel.position.y = gun.pivot; muzzle.position.z = gun.muzzle; fuseFoot.position.set(0, 0.6, -0.9); fuseTip.position.set(0, 1.1, -1);
  carriage.add(new Kit().box(1.5, 0.3, 2.4, 0, 0.6, 0, 0x8a1a1c).box(0.2, 1.1, 1.1, 0.85, 0.55, 0, 0xc8a040).box(0.2, 1.1, 1.1, -0.85, 0.55, 0, 0xc8a040).build(), barrel);
  const boxes = BIGTOP.boxes.map(() => {
    const g = new THREE.Group(), shell = new Kit().box(box[0], box[1], 0.1, 0, box[1] / 2, -box[2] / 2, 0x3a1a5a).box(0.1, box[1], box[2], box[0] / 2, box[1] / 2, 0, 0x3a1a5a).box(0.1, box[1], box[2], -box[0] / 2, box[1] / 2, 0, 0x3a1a5a).box(box[0] + 0.2, 0.2, box[2] + 0.2, 0, box[1], 0, 0xd0a840).build(), door = new THREE.Group();
    door.add(new Kit().box(box[0], box[1] - 0.1, 0.1, box[0] / 2, box[1] / 2, 0, 0x5a2a8a).box(0.5, 0.5, 0.04, box[0] / 2, 1.7, 0.06, 0xf0c848, { rz: 0.785 }).build()); door.position.set(-box[0] / 2, 0, box[2] / 2); g.add(shell, door);
    return { group: g, doors: (n: number) => { door.rotation.y = -n * 1.9; }, burst: (n: number) => { door.visible = n <= 0; shell.scale.y = n > 0 ? 0.35 : 1; } };
  });
  return {
    group, poles, canvases, boxes,
    setWay: (n) => { gate.visible = n > 0; gate.position.y = (n - 1) * 1.4; }, setCurtain: (n) => drape.forEach((d, i) => { d.scale.x = 1 - n * 0.8; d.position.x = (i ? -1 : 1) * (curtain - (curtain / 2) * (1 - n * 0.8)); }),
    crowd: (t, mood, hush = 0) => { crowd.position.y = Math.abs(Math.sin(t * (4 + Math.abs(mood) * 7))) * 0.25 * Math.abs(mood) * (1 - hush); }, lights: (n) => bulb.color.setHex(0xffd890).multiplyScalar(0.05 + n * 1.7),
    cannon: { group: carriage, barrel, muzzle, fuseFoot, fuseTip, kick: (n) => { tube.position.z = -n * 0.6; }, soot: (n) => { tube.scale.setScalar(1 + n * 0.001); } },
    hoop: () => { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.TorusGeometry(RING_ATTACKS.hoops.radius - 0.06, 0.07, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff9a3a })); m.name = 'wheel'; m.position.y = RING_ATTACKS.hoops.radius; g.add(m); return g; },
  };
}

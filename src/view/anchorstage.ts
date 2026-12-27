import * as THREE from 'three';
import { Kit } from '../assets/kit';
import { ANCHOR_ATTACKS, ANCHOR_DEATH, ANCHOR_SCENE, PLAZA, SPOTLIGHT, TOWER, WEATHER } from '../data/anchor';
import type { Anchor } from '../sim/anchor';
import { clamp, lerp } from '../sim/math';
import type { GameEvent, World } from '../sim/world';
import type { AnchorLook, AnchorPose } from './anchorlook';
import { AnchorScreen, WEATHER_LOOK, weatherSign } from './anchorscreen';
import type { Effects } from './effects';
import { Ticker } from './ticker';

/** The plaza as src/assets/plaza.ts makes it. */
export interface PlazaModel {
  group: THREE.Object3D;
  screen: THREE.Mesh; strip: THREE.Mesh;
  setGlass(k: number): void;
  desk: THREE.Object3D; deskBroken: THREE.Object3D;
  vans: THREE.Object3D[]; wrecked(i: number, k: number): void;
  towers: { root: THREE.Object3D; lamps(on: number): void; broken(): void }[];
  crane: { root: THREE.Object3D; aim(x: number, z: number): void; on(k: number): void; broken(k: number): void };
  light(i: number, on: number): void;
  setGate(k: number): void; setWay(k: number): void;
}

/** Metres the view is away: with him close by and at his farthest, in the opening, in a commercial and at the end. */
const VIEW = { near: 25, far: 32, scene: 17, /** While he is still on the air, so that the screen is seen. */ news: 25, end: 14, wide: 9, deep: 5, /** The picture leans toward the screen. */ up: 1.2, /** Then it looks up at the last picture on the screen, from this second of his death to that. */ card: [7.9, 10.4] as const, cards: 28 };
const RED = 0xff3a1c, SHUTS = 1, BREAKS = 0.7;
/** Stretches of a cable, and pellets of hail. */
const LINKS = 10, HAIL = 260;
/** How high the desk is held, and the arm of a light tower. */
const LAMP = 7.4;

const flat = (w = 1, d = 1) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
const glows = (color: number, opacity = 0.5) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

/** Some rods in a row that make a bent cable. */
class Cable {
  readonly mesh: THREE.InstancedMesh;
  private used = 0;
  private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly up = new THREE.Vector3(0, 1, 0); private readonly way = new THREE.Vector3(); private readonly mid = new THREE.Vector3(); private readonly size = new THREE.Vector3();
  constructor(max: number, private readonly radius: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshLambertMaterial({ color: 0x17181c }), max * LINKS);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.count = 0;
  }
  begin(): void { this.used = 0; }
  through(at: (k: number) => THREE.Vector3): void {
    let from = at(0);
    for (let i = 1; i <= LINKS && this.used < this.mesh.instanceMatrix.count; i++) {
      const to = at(i / LINKS), long = this.way.copy(to).sub(from).length();
      this.q.setFromUnitVectors(this.up, this.way.normalize());
      this.mesh.setMatrixAt(this.used++, this.m.compose(this.mid.copy(from).lerp(to, 0.5), this.q, this.size.set(this.radius, long * 1.04, this.radius)));
      from = to;
    }
  }
  end(): void { this.mesh.count = this.used; this.mesh.instanceMatrix.needsUpdate = true; }
}

/** A flat field for each kind of weather: its colour, a frame and its sign. */
function field(kind: 'lightning' | 'hail' | 'fire'): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!, { color } = WEATHER_LOOK[kind];
  g.globalAlpha = 0.22; g.fillStyle = color; g.fillRect(6, 6, 244, 244);
  g.globalAlpha = 0.9; g.strokeStyle = color; g.lineWidth = 7; g.strokeRect(8, 8, 240, 240);
  g.globalAlpha = 0.95; weatherSign(g, kind, 128, 128, 130);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Draws the fight on the network's plaza: the plaza with its screen, the anchor, all he throws about, the weather, and the ticker. */
export class AnchorStage {
  readonly ticker = new Ticker();
  private readonly group = new THREE.Group();
  private body: AnchorLook | null = null;
  private plaza: PlazaModel | null = null;
  private world!: World;
  private screen: AnchorScreen | null = null;
  private cables!: Cable; private wires!: Cable; private mic!: THREE.Object3D;
  private readonly rings: { line: THREE.Mesh; fill: THREE.Mesh }[] = [];
  private lane!: THREE.Mesh; private spot!: THREE.Mesh; private beam!: THREE.Mesh; private cone!: THREE.Mesh; private hail!: THREE.InstancedMesh;
  private readonly fields: THREE.Mesh[] = [];
  private maps!: Record<'lightning' | 'hail' | 'fire', THREE.CanvasTexture>;
  private glass = 0; private shutWay = 0; private gate = 0; private broken = 9; private readonly dents = [0, 0, 0]; private cameraBroken = 0; private airs = 0;
  private bolts: { x: number; z: number; age: number }[] = [];
  private flash = 0; private lick = 0; private spark = 0; private gone = false;
  shake = 0;
  private heave = 0; private heaved = 9;
  /** 0 while the view follows the player, 1 while it holds both. */
  private watched = 0;
  private apart = 0; private close = 1; private studio = 0;
  private readonly at = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, private readonly effects: Effects, private readonly floor: (x: number, z: number) => number, private readonly make: () => AnchorLook, private readonly makePlaza: () => PlazaModel) { scene.add(this.group); }

  /** 0 with all lights on, 1 in the dark. */
  get dark(): number { return this.shade; }
  private shade = 0;
  private get anchor(): Anchor | null { return this.world.anchor; }

  reset(world: World): void {
    this.world = world;
    this.body?.dispose?.();
    this.group.clear();
    this.body = this.plaza = null;
    this.rings.length = this.fields.length = this.bolts.length = 0;
    this.dents.fill(0);
    this.glass = this.gate = this.cameraBroken = this.airs = this.flash = this.lick = this.spark = this.shake = this.heave = this.watched = this.apart = this.studio = this.shade = 0;
    this.broken = this.heaved = 9; this.close = 1; this.gone = false;
    this.ticker.reset(); this.ticker.update(0, world);
    const at = world.level.plaza;
    if (!at) return;
    this.group.position.y = this.floor(at.x, at.z + 6);
    this.screen ??= new AnchorScreen();
    this.maps ??= { lightning: field('lightning'), hail: field('hail'), fire: field('fire') };
    const plaza = (this.plaza = this.makePlaza());
    plaza.group.position.set(at.x, 0, at.z);
    plaza.screen.material = this.screen.face; plaza.strip.material = this.screen.strip;
    this.shutWay = world.gates.way ? 1 : 0;
    plaza.setGlass(0); plaza.setGate(0); plaza.setWay(this.shutWay);
    plaza.deskBroken.visible = false;
    PLAZA.vans.forEach((v, i) => { plaza.vans[i].position.set(at.x + v.x, 0, at.z + v.z); plaza.vans[i].rotation.y = (v.turn * Math.PI) / 180; });
    PLAZA.towers.forEach((t, i) => { plaza.towers[i].root.position.set(at.x + t.x, 0, at.z + t.z); plaza.towers[i].root.rotation.set(0, 0, 0); plaza.towers[i].lamps(1); });
    PLAZA.lights.forEach((_, i) => plaza.light(i, 1));
    plaza.crane.aim(0, 11); plaza.crane.on(1);
    plaza.desk.position.set(at.x + PLAZA.desk.x, PLAZA.window.floor, at.z + PLAZA.desk.z);
    this.body = this.make();
    this.cables = new Cable(3, 0.035); this.wires = new Cable(PLAZA.wires.length, 0.05);
    this.mic = new Kit().box(0.16, 0.34, 0.16, 0, 0, 0, 0x23242a).box(0.26, 0.24, 0.26, 0, 0.26, 0, 0x8a8f98).box(0.3, 0.12, 0.3, 0, 0.02, 0, 0xb3121a).build(); this.mic.scale.setScalar(1.5);
    this.lane = new THREE.Mesh(flat(), glows(RED, 0.3)); this.lane.renderOrder = 3;
    this.spot = new THREE.Mesh(new THREE.CircleGeometry(SPOTLIGHT.radius, 48).rotateX(-Math.PI / 2), glows(0xfff2c8, 0.16)); this.spot.renderOrder = 2;
    this.spot.add(new THREE.Mesh(new THREE.RingGeometry(SPOTLIGHT.radius - 0.1, SPOTLIGHT.radius, 60).rotateX(-Math.PI / 2), glows(0xfff2c8, 0.6)));
    // From 0 at the lens to 1 on the ground, bent into place each frame.
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 1, 1, 28, 1, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { power: { value: 0 } },
      vertexShader: 'varying float h, e; void main() { h = -position.y; vec3 n = normalize(normalMatrix * vec3(normal.x, 0.0, normal.z)), v = normalize((modelViewMatrix * vec4(position, 1.0)).xyz); e = abs(dot(n, v)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float h, e; uniform float power; void main() { gl_FragColor = vec4(vec3(1.0, 0.94, 0.78) * power * pow(clamp(e, 0.0001, 1.0), 1.6) * pow(clamp(1.0 - h, 0.0001, 1.0), 1.3), 1.0); }',
    }));
    this.cone = this.sound();
    this.hail = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xd8f2ff }), HAIL); this.hail.count = 0; this.hail.frustumCulled = false;
    const { lot } = at, w = (lot.x1 - lot.x0) / WEATHER.across, d = (lot.z1 - lot.z0) / WEATHER.deep;
    for (let i = 0; i < WEATHER.across * WEATHER.deep; i++) {
      const m = new THREE.Mesh(flat(w - 0.15, d - 0.15), new THREE.MeshBasicMaterial({ map: this.maps.fire, transparent: true, depthWrite: false }));
      m.position.set(lot.x0 + ((i % WEATHER.across) + 0.5) * w, 0.06, lot.z0 + (Math.floor(i / WEATHER.across) + 0.5) * d); m.renderOrder = 3; m.visible = false;
      this.fields.push(m); this.group.add(m);
    }
    this.group.add(plaza.group, plaza.desk, plaza.deskBroken, ...plaza.vans, ...plaza.towers.map((t) => t.root), this.body.root, this.cables.mesh, this.wires.mesh, this.mic, this.lane, this.spot, this.beam, this.cone, this.hail);
    for (const o of [this.lane, this.cone, this.mic]) o.visible = false;
    this.update(1e-4, 0);
  }

  /** Waves of sound that run out over the ground, as wide as they are heard. */
  private sound(): THREE.Mesh {
    const { long, arc } = ANCHOR_ATTACKS.scream, a = (arc * Math.PI) / 180;
    const m = new THREE.Mesh(new THREE.CircleGeometry(long, 40, -a, a * 2).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: { value: 0 }, k: { value: 0 }, far: { value: long } },
      vertexShader: 'varying float d; void main() { d = length(position.xz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying float d; uniform float time, k, far;
        void main() { float w = pow(0.5 + 0.5 * sin(d * 3.2 - time * 34.0), 5.0), front = 1.0 - smoothstep(k * far * 6.0 - 1.0, k * far * 6.0, d), edge = 1.0 - smoothstep(far - 2.5, far, d);
          gl_FragColor = vec4(vec3(1.0, 0.55, 0.4) * 1.3, k < 0.0 ? 0.16 * edge : (0.1 + 0.55 * w) * front * edge); }`,
    }));
    m.renderOrder = 4;
    return m;
  }

  /** What has to be on the graphics card before the fight. */
  rare(): THREE.Object3D[] {
    if (!this.plaza || !this.body) return [];
    return [this.body.root, this.mic, this.lane, this.cone, this.plaza.deskBroken];
  }

  /** Where his bar stands, or that of something that can be shot. */
  brow(id: number): THREE.Vector3 | null {
    const h = this.anchor!;
    if (id === h.zombie.id) { const c = this.body!.crown(); return this.at.set(h.x, Math.max(c.y, h.y + 1.6) + 0.55, h.z); }
    const g = h.gear.find((o) => o.body?.id === id);
    return g?.body ? this.at.set(g.body.x, g.what === 'light' ? 3.2 : g.what === 'camera' ? 3 : 2.6, g.body.z) : null;
  }
  /** The ways a current takes through him. */
  currents(): THREE.Vector3[][] {
    const b = this.body, h = this.anchor;
    if (!b || !h) return [];
    const l = b.foot('L'), r = b.foot('R'), top = b.crown(), hips = new THREE.Vector3(h.x, h.y + 1.2, h.z), hand = b.hand('R');
    return [[l, hips, top], [r, hips, hand], [hand, hips, top], [l, hips, r]];
  }
  /** Lightning from the sky, and what jumps about on live wires. */
  shocks(time: number): { way: THREE.Vector3[]; width: number; power: number; seed: number }[] {
    const h = this.anchor, out: { way: THREE.Vector3[]; width: number; power: number; seed: number }[] = [];
    for (const [i, b] of this.bolts.entries()) if (b.age >= 0) out.push({ way: [new THREE.Vector3(b.x + 1.5, 16, b.z - 2), new THREE.Vector3(b.x - 0.5, 8, b.z - 0.6), new THREE.Vector3(b.x, 0, b.z)], width: 0.6, power: 2.4 * (1 - b.age / 0.3), seed: i * 5 + Math.floor(b.age * 14) });
    if (h && h.dark >= 1 && h.alive) for (const [i, w] of h.wires.entries()) if (w.live === 2) out.push({ way: [new THREE.Vector3(w.x, 0.2, w.z), new THREE.Vector3((w.x + w.tip.x) / 2, 0.35, (w.z + w.tip.z) / 2), new THREE.Vector3(w.tip.x, 0.25, w.tip.z)], width: 0.3, power: 1.1, seed: i * 11 + Math.floor(time * 16) });
    return out;
  }
  /** The light towers, as lamps of the street. */
  towers(): { x: number; y: number; z: number; to: { x: number; z: number }; far: number; wide: number; color: number; power: number; out: () => boolean }[] {
    const at = this.world.level.plaza;
    return at ? PLAZA.towers.map((t, i) => ({ x: at.x + t.x, y: LAMP, z: at.z + t.z, to: { x: at.x + t.x * 0.35 + 1, z: at.z + 10.5 + (t.z - 10.5) * 0.35 }, far: 26, wide: 0.95, color: 0xe6ecff, power: 85, out: () => !!this.anchor && this.anchor.towers[i].state !== 'up' })) : [];
  }
  /** What the few real lights shine on here, the most important first: `spot` is the camera's, `wire` a live wire. */
  lights(): { what: 'spot' | 'him' | 'wire'; x: number; y: number; z: number; to: { x: number; z: number }; color: number; power: number; angle: number }[] {
    const h = this.anchor, at = this.world.level.plaza, out: ReturnType<AnchorStage['lights']> = [];
    if (!h || !at) return out;
    if (this.airs > 0.02) out.push({ what: 'spot', x: h.spot.x - 1, y: 11, z: h.spot.z - 2, to: h.spot, color: 0xffeec4, power: 420 * this.airs, angle: 0.36 });
    // He would be lost in the dark.
    if (h.dark > 0 && h.alive) out.push({ what: 'him', x: h.x + 0.6, y: h.y + 9, z: h.z + 4, to: h, color: 0xa9bfff, power: 95 * h.dark, angle: 0.4 });
    if (h.dark >= 1 && h.alive) for (const w of [...h.wires].filter((o) => o.live).sort((a, b) => b.live - a.live)) out.push({ what: 'wire', x: w.tip.x, y: 3.4, z: w.tip.z + 0.4, to: w.tip, color: 0x7fb0ff, power: (w.live === 2 ? 95 : 25) * (0.45 + 0.55 * Math.random()), angle: 1.15 });
    return out;
  }

  // ---- what happens

  handle(e: GameEvent): void {
    this.ticker.handle(e, this.world);
    const { effects, plaza } = this, h = this.anchor, at = this.world.level.plaza;
    if (!plaza || !at) return;
    switch (e.type) {
      case 'plazaShuts': this.jolt(0.2); break;
      case 'anchorScene':
        if (e.beat === 'glass') { this.glass = 1e-3; this.jolt(0.7); for (let i = 0; i < 7; i++) effects.scrape(at.x - 3 + i, 1.6 + (i % 3) * 0.7, at.z + 0.3, (i - 3) * 1.4, 7); }
        if (e.beat === 'lands') { this.jolt(0.5); this.stomp(0.3); effects.dust(at.x, at.z + 4, 1.8); }
        if (e.beat === 'cables') this.jolt(0.3);
        if (e.beat === 'scream') this.jolt(0.7);
        break;
      case 'anchorStep': { const p = this.body?.foot(e.side) ?? this.at.set(e.x, 0, e.z); if (e.force > 0.6) effects.dust(p.x, p.z, 0.35); break; }
      case 'anchorHits': if (e.act === 'scream') this.jolt(0.45); break;
      case 'anchorSlams': this.jolt(e.act === 'drop' ? 0.75 : 0.4); this.stomp(e.act === 'drop' ? 0.35 : 0.15); effects.slam(e.x, e.z, e.radius); effects.ring(e.x, e.z, e.radius, 0xffb070); effects.dust(e.x, e.z, 1.6); if (e.act === 'slam') effects.arc(e.x, 0.3, e.z, 0.8, 8); break;
      case 'deskLands': this.jolt(0.55); this.stomp(0.25); effects.slam(e.x, e.z, 1.8); effects.dust(e.x, e.z, 1.8); break;
      case 'deskBreaks':
        this.jolt(0.35); this.broken = 0; plaza.deskBroken.visible = true; plaza.deskBroken.position.set(e.x, 0, e.z); plaza.deskBroken.rotation.y = h?.desk.turn ?? 0;
        for (let i = 0; i < 3; i++) effects.dust(e.x + (i - 1) * 0.8, e.z, 1.3);
        break;
      case 'vanHits': this.jolt(0.8); break;
      case 'vanStops': this.jolt(0.4); effects.dust(e.x, e.z, 2); break;
      case 'weatherHits':
        if (e.kind === 'lightning') { this.jolt(0.7); for (const s of e.spots) for (let i = 0; i < 2; i++) this.bolts.push({ x: s.x + (Math.random() - 0.5) * 4.5, z: s.z + (Math.random() - 0.5) * 4.5, age: -Math.random() * 0.12 }); for (const s of e.spots) { effects.tremor(s.x, s.z, 0.5); effects.arc(s.x, 0.3, s.z, 1.5, 5); } }
        break;
      case 'gearBreaks': {
        const y = e.gear === 'camera' ? 5.6 : e.gear === 'light' ? 2.4 : 1.2;
        effects.arc(e.x, y, e.z, 1.3, 18); this.jolt(0.25);
        if (e.gear === 'camera') { this.cameraBroken = 1; plaza.crane.broken(1); }
        if (e.gear === 'light') plaza.light(e.i, 0);
        break;
      }
      case 'cameraOn': this.cameraBroken = 0; plaza.crane.broken(0); break;
      case 'towerLands': {
        this.jolt(1); this.stomp(0.5); plaza.towers[e.i].broken(); plaza.towers[e.i].lamps(0);
        for (let k = 2; k <= TOWER.long; k += 1.6) effects.dust(e.x + Math.sin(e.way) * k, e.z + Math.cos(e.way) * k, 1.8);
        const x = e.x + Math.sin(e.way) * LAMP, z = e.z + Math.cos(e.way) * LAMP; effects.arc(x, 0.6, z, 2, 26); effects.slam(x, z, 2.2);
        if (e.hit) effects.label('Stunned', e.x + Math.sin(e.way) * 5, 3.2, e.z + Math.cos(e.way) * 5, '#ffe08a');
        break;
      }
      case 'adStarts': PLAZA.lights.forEach((_, i) => plaza.light(i, 1)); break;
      case 'lightsOut': this.jolt(0.8); for (const t of PLAZA.towers) effects.arc(at.x + t.x, LAMP, at.z + t.z, 1.6, 22); break;
      case 'wireShocks': effects.arc(e.x, 1, e.z, 1.4, e.who === 'boss' ? 24 : 8); this.jolt(e.who === 'boss' ? 0.5 : 0.2); if (e.who === 'boss') effects.label('Shocked', e.x, 3.2, e.z, '#9cc8ff'); break;
      case 'zombieHit': {
        if (h?.zombie.id === e.id) { this.flash = Math.max(this.flash, clamp(e.damage / 60, 0.35, 1)); if (e.bullet) effects.wound(e.x, h.y + 1.3 + Math.random() * 0.6, e.z, e.heading, 0.6); }
        else if (e.kind === 'newsgear' && e.bullet) effects.scrape(e.x, 1.4, e.z, -Math.sin(e.heading) * 3, 3);
        break;
      }
      case 'anchorDied': effects.label(`+${e.xp} XP`, e.x, 3.2, e.z, '#ffd84a'); this.jolt(0.5); break;
      case 'anchorBeat':
        if (e.beat === 'bursts') { const c = this.body!.crown(); this.gone = true; effects.wound(c.x, c.y, c.z, 0, 1.4); effects.meatFrom(c.x, c.y, c.z, 0, Math.PI, 34, 5); effects.splash(c.x, c.y, c.z, 0, Math.PI, 90, 6); effects.pool(e.x, e.z, 1.8); this.jolt(0.7); }
        if (e.beat === 'down') { effects.dust(e.x, e.z, 1.2); effects.pool(e.x, e.z + 0.8, 1.4); this.jolt(0.25); }
        break;
    }
  }

  private jolt(force: number): void { this.shake = Math.max(this.shake, force); }
  private stomp(metres: number): void { this.heave = metres; this.heaved = 0; }
  /** Metres the whole view is lowered by the last heavy blow. */
  sink(): number { return -this.heave * Math.exp(-this.heaved * 7) * Math.sin(this.heaved * 24); }

  // ---- each frame

  update(dt: number, time: number): void {
    const { world, body, plaza } = this, at = world.level.plaza, h = this.anchor;
    this.heaved += dt; this.flash = Math.max(0, this.flash - dt * 6);
    if (!at || !body || !plaza || !this.screen) return;
    const p = world.player;
    this.ticker.update(dt, world);
    this.screen.player = p; this.screen.update(dt, time, h, this.ticker);
    this.shutWay += clamp((world.gates.way ? 1 : 0) - this.shutWay, -dt / SHUTS, dt / SHUTS); plaza.setWay(this.shutWay);
    if (h && h.deadFor > ANCHOR_DEATH.gate) this.gate = Math.min(1, this.gate + dt / (ANCHOR_DEATH.open - ANCHOR_DEATH.gate)); plaza.setGate(this.gate);
    if (this.glass > 0 && this.glass < 1) { this.glass = Math.min(1, this.glass + dt / 0.8); plaza.setGlass(this.glass); }
    // Lights go out one after the other, with a flicker.
    this.shade += clamp((h?.dark ?? 0) - this.shade, -dt / 0.8, dt / 1.1);
    PLAZA.towers.forEach((_, i) => { if (h && h.towers[i].state === 'down') return; const k = clamp(this.shade * 4 - i * 0.7, 0, 1); plaza.towers[i].lamps(k <= 0 ? 1 : k >= 1 ? 0 : Math.random() < 0.5 ? 1 : 0.1); });
    const seen = h && !p.dead && (h.alive || h.deadFor < VIEW.card[1]) ? 1 : 0;
    this.watched += clamp(seen - this.watched, -dt * 0.6, dt * (h && h.scene >= 0 ? 1.4 : 0.9));
    this.cables.begin(); this.wires.begin();
    const a = h?.zombie.ailing.active, off = h?.act ?? 'move';
    const pose: AnchorPose = h ? {
      x: h.x, y: h.y, z: h.z, heading: h.heading, speed: h.speed, gait: h.gait, act: off, phase: h.actPhase, t: h.t, scene: h.scene, dead: h.deadFor, anger: h.anger, lit: h.onAir,
      mic: h.mic, pull: h.pull, aim: h.aim, frozen: !!a?.ice, electric: !!a?.electric, burning: !!a?.fire, hurt: this.flash, health: h.share,
    } : { x: at.x + PLAZA.desk.x, y: PLAZA.window.floor, z: at.z + PLAZA.desk.seat, heading: 0, speed: 0, gait: 0, act: 'move', phase: 'windup', t: 0, scene: 0, dead: -1, anger: 0, lit: false, mic: null, pull: null, aim: { x: at.x, z: at.z + 9 }, frozen: false, electric: false, burning: false, hurt: 0, health: 1 };
    body.root.visible = true;
    if (dt > 0) body.pose(dt, pose, time);
    if (h) this.follow(h, dt, time);
    this.cables.end(); this.wires.end();
    if (!h) { this.spot.visible = this.beam.visible = false; return; }
    const d = Math.hypot(h.x - p.x, h.z - p.z);
    this.apart += (clamp((d - 6) / 13, 0, 1) - this.apart) * (1 - Math.exp(-2 * dt));
    const want = h.scene >= 0 ? 1 - clamp((h.scene - ANCHOR_SCENE.scream) / 1.4, 0, 1) : 0;
    this.close += (want - this.close) * (1 - Math.exp(-3 * dt));
    this.studio += ((h.act === 'break' && h.actPhase !== 'recover') || h.act === 'forecast' ? 1 : 0) * 0 + (((h.act === 'break' && h.actPhase !== 'recover') || h.act === 'forecast' ? 1 : 0) - this.studio) * (1 - Math.exp(-2.2 * dt));
  }

  /** Everything of the fight that moves apart from him. */
  private follow(h: Anchor, dt: number, time: number): void {
    const { plaza, body, effects } = this, at = this.world.level.plaza!, { desk } = h;
    // The desk.
    this.broken += dt;
    const p = plaza!;
    p.desk.visible = desk.state !== 'gone';
    p.desk.position.set(desk.x, desk.y, desk.z); p.desk.rotation.set(desk.state === 'flying' ? Math.sin(desk.age * 7) * 0.5 : 0, desk.turn, desk.state === 'flying' ? desk.age * 4 : 0);
    if (p.deskBroken.visible) p.deskBroken.scale.setScalar(clamp(0.8 + this.broken / BREAKS * 0.2, 0.8, 1));
    // The vans.
    h.vans.forEach((v, i) => {
      const m = p.vans[i], tugged = h.vanAt === i && h.act === 'van' && h.actPhase === 'windup';
      m.position.set(v.x, tugged ? Math.abs(Math.sin(time * 31)) * 0.06 : 0, v.z); m.rotation.set(0, v.turn, v.slid >= 0 ? Math.sin(time * 19) * 0.03 : 0);
      if (v.wrecked && this.dents[i] < 1) { this.dents[i] = Math.min(1, this.dents[i] + dt); p.wrecked(i, this.dents[i]); }
      if (v.slid >= 0 && (this.spark += dt) > 0.04) { this.spark = 0; const s = Math.random() < 0.5 ? 1 : -1; effects.scrape(v.x + Math.sin(v.turn) * s, 0.15, v.z + Math.cos(v.turn) * s, s * 4, 4); effects.dust(v.x, v.z, 1.1); }
    });
    // The light towers tip over about their feet.
    h.towers.forEach((t, i) => {
      if (t.state === 'up') return;
      const k = t.state === 'down' ? 1 : clamp(t.age / TOWER.falls, 0, 1), { root } = p.towers[i];
      root.quaternion.setFromAxisAngle(new THREE.Vector3(Math.cos(t.way), 0, -Math.sin(t.way)), k * k * (Math.PI / 2 - 0.04));
    });
    // The spotlight.
    const on = h.phase === 'enter' ? clamp((h.time - ANCHOR_SCENE.looks) * 2, 0, 1) : h.spot.mends > 0 ? 0 : h.commercial >= 0 ? 0.35 : 1;
    this.airs += (on - this.airs) * (1 - Math.exp(-9 * dt));
    p.crane.aim(h.spot.x - at.x, h.spot.z - at.z); p.crane.on(this.airs * (this.cameraBroken ? 0 : 1));
    this.spot.visible = this.beam.visible = this.airs > 0.03;
    this.spot.position.set(h.spot.x, 0.05, h.spot.z);
    (this.spot.material as THREE.MeshBasicMaterial).opacity = this.airs * (!h.alive ? 0.05 : h.onAir ? 0.2 : 0.08);
    this.spot.children[0].visible = h.alive;
    const lens = new THREE.Vector3(at.x + PLAZA.crane.x, 6, at.z + PLAZA.crane.z), to = new THREE.Vector3(h.spot.x, 0, h.spot.z); lens.lerp(new THREE.Vector3(h.spot.x, 7.5, h.spot.z), 0.45);
    const way = to.clone().sub(lens), long = way.length();
    this.beam.position.copy(lens); this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), way.normalize()); this.beam.scale.set(SPOTLIGHT.radius, long, SPOTLIGHT.radius);
    (this.beam.material as THREE.ShaderMaterial).uniforms.power.value = 0.16 * this.airs;
    // What is about to come down where.
    const spots = h.alive ? h.dangers : [];
    while (this.rings.length < spots.length) { const line = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 60).rotateX(-Math.PI / 2), glows(RED, 0.7)), fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), glows(RED, 0.22)); line.renderOrder = fill.renderOrder = 4; this.rings.push({ line, fill }); this.group.add(line, fill); }
    this.rings.forEach(({ line, fill }, i) => {
      const s = spots[i]; line.visible = fill.visible = !!s;
      if (!s) return;
      line.position.set(s.x, 0.08, s.z); line.scale.setScalar(s.radius); fill.position.set(s.x, 0.07, s.z); fill.scale.setScalar(Math.max(0.05, s.radius * s.k));
    });
    const lane = h.alive ? h.lane : null;
    this.lane.visible = !!lane;
    if (lane) {
      const dx = lane.to.x - lane.from.x, dz = lane.to.z - lane.from.z;
      this.lane.position.set((lane.from.x + lane.to.x) / 2, 0.07, (lane.from.z + lane.to.z) / 2); this.lane.rotation.y = Math.atan2(dx, dz); this.lane.scale.set(ANCHOR_ATTACKS.van.wide * 2, 1, Math.max(0.1, Math.hypot(dx, dz)));
      (this.lane.material as THREE.MeshBasicMaterial).opacity = 0.1 + 0.12 * Math.abs(Math.sin(time * 9));
    }
    // His voice.
    const screams = h.act === 'scream' && h.actPhase !== 'recover', shout = this.cone.material as THREE.ShaderMaterial;
    this.cone.visible = screams;
    if (screams) { this.cone.position.set(h.x, 0.09, h.z); this.cone.rotation.y = h.heading; shout.uniforms.time.value = time % 100; shout.uniforms.k.value = h.actPhase === 'hit' ? h.t : -1; }
    // His microphone, and the cables that hold things, unless his body draws them.
    this.mic.visible = !!h.mic;
    const back = new THREE.Vector3(h.x, h.y + 1.6, h.z), hang = (from: THREE.Vector3, end: { x: number; y: number; z: number }, sag: number) => this.cables.through((k) => new THREE.Vector3(lerp(from.x, end.x, k), lerp(from.y, end.y, k) - Math.sin(k * Math.PI) * sag, lerp(from.z, end.z, k)));
    if (h.mic) { this.mic.position.set(h.mic.x, h.mic.y, h.mic.z); this.mic.rotation.set(Math.PI / 2, Math.atan2(h.mic.x - h.x, h.mic.z - h.z), 0, 'YXZ'); if (!body!.tip) hang(body!.hand('R'), h.mic, 0.1); }
    if (h.pull && !body!.tip) { hang(back, h.pull, 0.15); hang(back.clone().add(new THREE.Vector3(0.2, 0.2, 0)), { ...h.pull, y: h.pull.y + 0.3 }, 0.05); }
    // Torn cables on the ground.
    if (h.dark > 0) h.wires.forEach((w, i) => {
      const jump = w.live === 2 ? 0.35 : 0.04;
      this.wires.through((k) => { const s = Math.sin(k * 7 + time * (w.live === 2 ? 13 : 0) + i) * 0.4 * k * (1 - k) * 3; return new THREE.Vector3(lerp(w.x, w.tip.x, k) + s * 0.6, 0.06 + Math.abs(Math.sin(k * 9 + time * 11 * (w.live === 2 ? 1 : 0))) * jump * k, lerp(w.z, w.tip.z, k) + s * 0.6); });
      if (w.live && h.alive && Math.random() < dt * (w.live === 2 ? 14 : 5)) effects.arc(w.tip.x, 0.25, w.tip.z, w.live === 2 ? 0.8 : 0.4, w.live === 2 ? 5 : 2);
    });
    this.rain(h, dt, time);
    for (const b of this.bolts) b.age += dt;
    this.bolts = this.bolts.filter((b) => b.age < 0.3);
    // Something still runs out of his neck.
    if (this.gone && h.deadFor < ANCHOR_DEATH.down + 1 && Math.random() < dt * 12) { const c = body!.crown(); effects.spurt(c.x, c.y, c.z, 0, 0.5); }
  }

  /** The squares of the weather report on the ground, and what falls on them. */
  private rain(h: Anchor, dt: number, time: number): void {
    const { effects } = this, w = h.weather, left = h.strikes ?? 0, on = !!w && left <= 0, { across, deep } = WEATHER, { lot } = h.plaza, dx = (lot.x1 - lot.x0) / across, dz = (lot.z1 - lot.z0) / deep;
    this.fields.forEach((f, i) => {
      f.visible = !!w?.squares[i];
      if (!w || !f.visible) return;
      const m = f.material as THREE.MeshBasicMaterial;
      m.map = this.maps[w.kind];
      // It blinks faster the nearer it is.
      m.opacity = on ? 0.55 : clamp((w.round ? 1 : w.age * 4), 0, 1) * (0.55 + 0.4 * Math.sin(time * (left < 0.7 ? 26 : 10)));
    });
    this.hail.count = 0;
    if (!w || !on) return;
    const hit = w.squares.flatMap((s, i) => (s ? [i] : []));
    if (w.kind === 'hail') {
      const m = new THREE.Matrix4();
      for (let i = 0; i < HAIL; i++) {
        const k = (time * 2.6 + i * 0.618) % 1, n = hit[i % hit.length], turn = Math.floor(time * 2.6 + i * 0.618), luck = (v: number) => { const s = Math.sin(v * 91.7) * 43758.5; return s - Math.floor(s); };
        const x = lot.x0 + ((n % across) + luck(i + turn * 3.1)) * dx, z = lot.z0 + (Math.floor(n / across) + luck(i * 2 + turn * 1.7)) * dz;
        this.hail.setMatrixAt(i, m.makeTranslation(x + (1 - k) * 1.2, 11 * (1 - k), z));
        if (k > 0.96 && Math.random() < 0.25) effects.water(x, 0.1, z, 0.3);
      }
      this.hail.count = HAIL; this.hail.instanceMatrix.needsUpdate = true;
    }
    if (w.kind === 'fire') {
      this.lick += dt * hit.length * 13;
      for (; this.lick > 1; this.lick--) { const n = hit[Math.floor(Math.random() * hit.length)]; effects.tongue(lot.x0 + ((n % across) + 0.08 + Math.random() * 0.84) * dx, 0.1, lot.z0 + (Math.floor(n / across) + 0.08 + Math.random() * 0.84) * dz, 1 + Math.random() * 0.9); }
    }
  }

  /** The face of him the network's camera has while he is at his desk, and when he signs off. */
  private readonly lens = new THREE.PerspectiveCamera(36, 768 / 346, 0.3, 60);
  /** The live picture for the big screen, once the game's own is drawn. */
  film(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const h = this.anchor, at = this.world.level.plaza;
    if (!at || !this.screen || !this.body) return;
    const near = at.z + 34 > this.world.player.z && (!h || (h.scene >= 0 && h.scene < ANCHOR_SCENE.leaps) || (h.deadFor >= 0 && h.deadFor < ANCHOR_DEATH.card));
    if (near) {
      if (!this.screen.due) return;
      const c = this.body.crown(), way = h ? h.heading : 0, far = 2, y = c.y + this.group.position.y;
      this.lens.position.set(c.x + Math.sin(way) * far, y - 0.05, c.z + Math.cos(way) * far); this.lens.lookAt(c.x, y - 0.5, c.z);
      this.screen.face.visible = false;
      this.screen.shoot(renderer, this.scene, this.lens);
      this.screen.face.visible = true;
      return;
    }
    const v = this.at.set(h ? h.x : at.x, h ? h.y + 1 : 1.5, h ? h.z : at.z).project(camera), { width, height } = renderer.domElement;
    this.screen.take(renderer, (v.x * 0.5 + 0.5) * width, (v.y * 0.5 + 0.5) * height);
  }

  /** 1 while the view is on the card at the end. */
  private get looksUp(): number { const k = clamp(((this.anchor?.deadFor ?? -1) - VIEW.card[0]) / 0.8, 0, 1); return k * k * (3 - 2 * k); }
  private get eased(): number { return this.watched * this.watched * (3 - 2 * this.watched); }
  /** Metres from the camera to the middle of the picture. */
  distance(usual: number): number {
    const h = this.anchor;
    if (!h) return usual;
    const end = h.deadFor >= 0 ? clamp(h.deadFor / 1.6, 0, 1) : 0, last = lerp(VIEW.end, VIEW.cards, this.looksUp);
    return lerp(usual, lerp(lerp(lerp(VIEW.near, VIEW.far, Math.max(this.apart, this.studio)), lerp(VIEW.news, VIEW.scene, h.scene >= 0 ? clamp((h.scene - ANCHOR_SCENE.stands) / 1.3, 0, 1) : 1), this.close), last, end), this.eased);
  }

  /** Where the middle of the picture should be: between the two and a little up the plaza. On him in the opening and at the end. */
  focus(x: number, z: number): { x: number; z: number } {
    const { player: p } = this.world, h = this.anchor;
    if (!h || this.watched <= 0) return { x, z };
    const k = this.eased, on = h.scene >= 0 ? this.close : 0, mid = { x: p.x + clamp((h.x - p.x) * 0.5, -VIEW.wide, VIEW.wide), z: p.z + clamp((h.z - p.z) * 0.5, -VIEW.deep, VIEW.deep) - VIEW.up - this.studio * 1.5 };
    if (!h.alive) { const up = this.looksUp, at = this.world.level.plaza!; return { x: lerp(x, lerp(h.x, at.x + 3, up), k), z: lerp(z, lerp(h.z - 0.4, at.z + 0.5, up), k) }; }
    return { x: lerp(x, lerp(mid.x, h.x, on), k), z: lerp(z, lerp(mid.z, h.z - 0.3 - (h.scene >= 0 && h.scene < ANCHOR_SCENE.leaps ? 0.4 : 0), on), k) };
  }
}

/** Boxes in the shape of him, for a copy of the game without the models. */
export class PlainAnchor implements AnchorLook {
  readonly root = new THREE.Group();
  private readonly head = new Kit().box(0.26, 0.3, 0.26, 0, 0.15, 0, 0x8a9a78).box(0.32, 0.14, 0.34, 0, 0.35, -0.02, 0x5a3a1c).box(0.2, 0.12, 0.08, 0, 0.02, 0.14, 0x4a0c0c).build();
  private readonly legs: THREE.Object3D[] = []; private readonly arms: THREE.Object3D[] = [];
  private last!: AnchorPose;
  constructor() {
    this.root.add(new Kit().box(0.5, 0.85, 0.28, 0, 1.45, 0, 0x1c2742).box(0.14, 0.5, 0.02, 0, 1.55, 0.15, 0xe8e4da).box(0.07, 0.46, 0.03, 0, 1.52, 0.16, 0xb3121a).build(), this.head);
    this.head.position.y = 1.92;
    for (const s of [1, -1]) {
      const leg = new THREE.Group(), arm = new THREE.Group();
      leg.add(new Kit().box(0.17, 1.05, 0.2, 0, -0.52, 0, 0x161e34).build()); leg.position.set(s * 0.13, 1.05, 0);
      arm.add(new Kit().box(0.13, 0.8, 0.14, 0, -0.4, 0, 0x1c2742).box(0.12, 0.14, 0.12, 0, -0.86, 0, 0x8a9a78).build()); arm.position.set(s * 0.33, 1.82, 0);
      this.legs.push(leg); this.arms.push(arm); this.root.add(leg, arm);
    }
  }
  pose(_dt: number, b: AnchorPose, time: number): void {
    this.last = b;
    const { act, phase, t } = b, up = act === 'swing' || act === 'smash' || act === 'desk' || act === 'dark' ? 2.7 : act === 'forecast' || act === 'van' || act === 'scream' ? 1.4 : act === 'slam' ? (phase === 'windup' ? 2.8 : 0.9) : 0.2;
    this.root.position.set(b.x, b.y, b.z); this.root.rotation.set(act === 'scream' ? (phase === 'windup' ? -0.35 * t : 0.3) : 0, b.heading, 0, 'YXZ');
    this.root.scale.y = act === 'stunned' ? 0.65 : act === 'perch' || (b.scene >= 0 && b.scene < ANCHOR_SCENE.stands) ? 0.72 : 1;
    this.arms.forEach((a, i) => { a.rotation.x = -up + Math.sin((b.gait + i / 2) * 6.283) * 0.3; a.rotation.z = act === 'shocked' ? Math.sin(time * 60) * 0.4 : 0; });
    this.legs.forEach((l, i) => { l.rotation.x = Math.sin((b.gait + i / 2) * 6.283) * 0.6 * clamp(b.speed / 3, 0, 1); });
    this.head.visible = b.dead < ANCHOR_DEATH.bursts;
    if (b.dead > ANCHOR_DEATH.falls) this.root.rotation.x = -(clamp((b.dead - ANCHOR_DEATH.falls) / 0.7, 0, 1) ** 2) * 1.5;
  }
  private spot(side: number, y: number, ahead: number): THREE.Vector3 { this.root.updateMatrix(); return new THREE.Vector3(side, y, ahead).applyMatrix4(this.root.matrix); }
  crown(): THREE.Vector3 { return this.spot(0, this.last.dead > ANCHOR_DEATH.bursts ? 1.9 : 2.3, 0); }
  mouth(): THREE.Vector3 { return this.spot(0, 1.95, 0.2); }
  foot(side: 'L' | 'R'): THREE.Vector3 { return this.spot(side === 'L' ? 0.13 : -0.13, 0, 0); }
  hand(side: 'L' | 'R'): THREE.Vector3 { const i = side === 'L' ? 0 : 1, a = -this.arms[i].rotation.x; return this.spot(i ? -0.33 : 0.33, 1.82 - Math.cos(a) * 0.9, Math.sin(a) * 0.9); }
}

/** The plaza in boxes, until src/assets/plaza.ts is there. */
export function plainPlaza(): PlazaModel {
  const group = new THREE.Group(), { window: w, screen: s, strip, lot, exit, way } = PLAZA, wall = 0x3a4048, k = new Kit();
  k.box(w.x0 - lot.x0, 12, 1, (w.x0 + lot.x0) / 2, 6, -0.5, wall).box(exit.x0 - w.x1, 12, 1, (w.x1 + exit.x0) / 2, 6, -0.5, wall).box(10, 8.2, 1, 0, 7.9, -0.5, wall).box(10, w.sill, 0.5, 0, w.sill / 2, -0.25, 0x20242c).box(10, w.floor, 5, 0, w.floor / 2 - 0.02, -2.5, 0x6a4a3a).box(10, 4, 0.2, 0, 2, -5, 0x24407a);
  group.add(k.build());
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h)), line = new THREE.Mesh(new THREE.PlaneGeometry(strip.w, strip.h));
  screen.position.set(s.x, s.y, 0.35); screen.rotation.x = s.leans / s.h; line.position.set(0, strip.y, 0.1); group.add(screen, line);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(10, w.top - w.sill), new THREE.MeshBasicMaterial({ color: 0x9cc0e0, transparent: true, opacity: 0.14 })); glass.position.set(0, (w.top + w.sill) / 2, 0); group.add(glass);
  const bulbs = PLAZA.lights.map((l) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.16), new THREE.MeshBasicMaterial({ color: 0xfff0c0 })); m.position.set(l.x, 2.3, l.z); group.add(m); return m; });
  const [dw, dh, dd] = PLAZA.desk.size, desk = new Kit().box(dw, dh, dd, 0, dh / 2, 0, 0x7a4a2a).box(dw + 0.2, 0.08, dd + 0.2, 0, dh, 0, 0xc8ccd4).box(1, 0.4, 0.03, 0, 0.6, dd / 2 + 0.02, 0xb3121a).build();
  const deskBroken = new Kit().box(1, 0.1, 0.8, -0.8, 0.08, 0.2, 0x7a4a2a, { ry: 0.5 }).box(1.1, 0.1, 0.6, 0.7, 0.1, -0.3, 0x7a4a2a, { ry: -0.7 }).box(0.8, 0.08, 0.4, 0.1, 0.16, 0.5, 0xc8ccd4, { ry: 1.2 }).build();
  const [vw, vh, vd] = PLAZA.van, vans = PLAZA.vans.map(() => new Kit().box(vw, vh - 0.5, vd, 0, vh / 2 + 0.2, 0, 0xd8dce4).box(vw + 0.02, 0.4, vd + 0.02, 0, 1.3, 0, 0xb3121a).box(1, 0.1, 1, -1, vh + 0.4, 0, 0xc0c4cc, { rz: 0.5 }).box(0.8, 0.7, 0.2, 1.7, 0.35, 0.95, 0x101010).box(0.8, 0.7, 0.2, -1.7, 0.35, 0.95, 0x101010).build());
  const towers = PLAZA.towers.map(() => {
    const root = new THREE.Group(), lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 0.2), new THREE.MeshBasicMaterial({ color: 0xfff4d8 }));
    root.add(new Kit().box(0.22, TOWER.long, 0.22, 0, TOWER.long / 2, 0, 0x8a8f98).box(1, 0.2, 1, 0, 0.1, 0, 0x4a4f58).build(), lamp); lamp.position.y = 7.9;
    return { root, lamps: (on: number) => lamp.material.color.setHex(0xfff4d8).multiplyScalar(0.05 + on * 1.6), broken: () => undefined };
  });
  const crane = new THREE.Group(), arm = new THREE.Group(); crane.position.set(PLAZA.crane.x, 0, PLAZA.crane.z);
  arm.add(new Kit().box(0.14, 0.14, 7, 0, 0, 3, 0x6a7078).box(0.5, 0.5, 0.8, 0, -0.3, 6.4, 0x20242c).build()); arm.position.y = 6; crane.add(new Kit().box(0.3, 6, 0.3, 0, 3, 0, 0x4a4f58).build(), arm); group.add(crane);
  const bars = (x0: number, x1: number) => { const g = new THREE.Group(), kit = new Kit(); for (let x = x0; x <= x1 + 0.01; x += 0.35) kit.box(0.06, 2.4, 0.06, x, 1.2, 0, 0x2c3336); for (const y of [0.2, 2.2]) kit.box(x1 - x0, 0.1, 0.1, (x0 + x1) / 2, y, 0, 0x2c3336); g.add(kit.build()); return g; };
  const mid = (exit.x0 + exit.x1) / 2, half = (exit.x1 - exit.x0) / 2, left = bars(0, half), right = bars(-half, 0), shut = bars(way.x0, way.x1);
  left.position.set(exit.x0, 0, exit.z); right.position.set(exit.x1, 0, exit.z); shut.position.set(0, 0, way.z); group.add(left, right, shut); void mid;
  return {
    group, screen, strip: line, desk, deskBroken, vans, towers, setGlass: (g) => { glass.visible = g <= 0; }, wrecked: () => undefined,
    crane: { root: crane, aim: (x, z) => { arm.rotation.y = Math.atan2(x - PLAZA.crane.x, z - PLAZA.crane.z); }, on: () => undefined, broken: (b) => { arm.rotation.x = b * 0.5; } },
    light: (i, on) => bulbs[i].material.color.setHex(0xfff0c0).multiplyScalar(0.05 + on * 1.8),
    setGate: (g) => { left.rotation.y = g * 1.7; right.rotation.y = -g * 1.7; }, setWay: (g) => { shut.position.x = (1 - g) * -13; shut.visible = g > 0; },
  };
}

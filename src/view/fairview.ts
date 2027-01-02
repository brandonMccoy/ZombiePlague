import * as THREE from 'three';
import { festoons, makeFenceEnd, makePartitions } from '../assets/funfair';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { makeBalloon, makeBarbell, makeKnife } from '../assets/parkgear';
import { makeProp } from '../assets/props';
import type { LevelDef } from '../data/level';
import { BUMPERS, CAROUSEL, COASTER, DOLLS, FIGURES, GALLERY, LATE, STRIKER, SWINGS, TRACK, trackAt, trainAt, WANDERS, WELCOME, WHEEL } from '../data/park';
import { clamp, lerp, makeRng, rad } from '../sim/math';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';

/**
 * The amusement park in motion: gate, carousel, swings, trains, wheel, everything that flies, and the mirrors of the fun house.
 * The models are made in src/assets/rides.ts. Without that file, plain shapes stand in for them.
 */
export interface Ride { group: THREE.Object3D }
export interface Rides {
  makeFairGate(): Ride & { rows(k: number): void };
  makeCarousel(): Ride & { turn(angle: number): void; power(k: number): void };
  makeSwing(): Ride & { pose(angle: number, speed: number): void };
  makeBumperFloor(): Ride & { spark(k: number): void };
  makeCoasterTrack(): Ride;
  makeTrain(cars: number): Ride & { place(at: typeof trackAt, metres: number): void; lamp(k: number): void };
  makeFerris(): { stand: THREE.Object3D; wheel: THREE.Object3D; roll(angle: number): void; broken(): THREE.Object3D };
  makeStriker(): Ride & { puck(k: number): void };
  makeGallery(): Ride & { targets(all: { x: number; up: number }[]): void; prize(open: boolean): void };
  makeDolls(): Ride & { missing(i: number): void };
  makeHauntFigure(kind: number): Ride & { pop(k: number): void };
  makeClownDoll?(): THREE.Object3D;
  /** Its nose is at +x. `roll` turns its wheels as far as its group was moved. */
  makeClownCar(): Ride & { roll(): void; door(k: number): void; shake(k: number): void; wrecked(b: boolean): void };
}
const files = import.meta.glob<Partial<Rides>>('../assets/rides.ts', { eager: true }), found = Object.values(files)[0] ?? {};

const STEEL = new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.6, metalness: 0.7 }), PAINT = new THREE.MeshStandardMaterial({ color: 0x7a1c18, roughness: 0.8 }), BULB = new THREE.MeshBasicMaterial({ color: 0xffc878 });
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const boxed = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
const group = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };
const PLAIN: Rides = {
  makeFairGate() {
    const rows = Array.from({ length: WELCOME.rows }, (_, i) => boxed(16 - i, 0.16, 0.16, BULB, 0, 5.4 + i * 0.5, 0.9)), g = group(boxed(5, 8, 1.6, PAINT, -7.5, 4), boxed(5, 8, 1.6, PAINT, 7.5, 4), boxed(10, 3, 1.6, PAINT, 0, 6.5), ...rows);
    return { group: g, rows: (k) => rows.forEach((o, i) => { o.visible = k * rows.length > i + 0.5; }) };
  },
  makeCarousel() { const deck = group(mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.3, 32), PAINT, 0, 0.15), mesh(new THREE.CylinderGeometry(1.4, 1.4, 4, 16), PAINT, 0, 2), ...Array.from({ length: 8 }, (_, i) => mesh(new THREE.CylinderGeometry(0.05, 0.05, 3), STEEL, Math.sin(i * Math.PI / 4) * 4.6, 1.6, Math.cos(i * Math.PI / 4) * 4.6))); return { group: group(deck), turn: (a) => { deck.rotation.y = a; }, power: () => {} }; },
  makeSwing() { const arms = group(...Array.from({ length: 12 }, () => group(boxed(0.5, 0.5, 0.5, PAINT, 0, 0, 4.2)))); arms.children.forEach((o, i) => { o.rotation.y = i * Math.PI / 6; }); return { group: group(mesh(new THREE.CylinderGeometry(0.6, 1.6, 8), STEEL, 0, 4), arms), pose: (a, s) => { arms.rotation.y = a; arms.position.y = 1 + s; for (const o of arms.children) o.children[0].position.z = lerp(4.2, 8, s); } }; },
  makeBumperFloor: () => ({ group: group(boxed(16, 0.06, 11, STEEL, 0, 0.03)), spark: () => {} }),
  makeCoasterTrack() { const c = new THREE.CatmullRomCurve3(TRACK.map(([x, y, z]) => new THREE.Vector3(x, y + 0.15, z)), true); return { group: group(mesh(new THREE.TubeGeometry(c, 600, 0.12, 5, true), STEEL)) }; },
  makeTrain(cars) { const list = Array.from({ length: cars }, () => boxed(1.5, 1, 2.7, PAINT)); return { group: group(...list), lamp: () => {}, place: (at, m) => list.forEach((o, i) => { const p = at(m - 1.5 - i * 3); o.position.set(p.x, p.y + 0.8, p.z); o.lookAt(p.x + p.dx, p.y + 0.8 + p.dy, p.z + p.dz); }) }; },
  makeFerris() { const wheel = group(mesh(new THREE.TorusGeometry(12, 0.3, 6, 40), STEEL, 0, 0, -1.8), mesh(new THREE.TorusGeometry(12, 0.3, 6, 40), STEEL, 0, 0, 1.8), ...Array.from({ length: 8 }, (_, i) => { const o = boxed(24, 0.2, 0.2, STEEL); o.rotation.z = i * Math.PI / 8; return o; })); return { stand: group(boxed(0.6, 13, 0.6, STEEL, 0, 6.5, -2.6), boxed(0.6, 13, 0.6, STEEL, 0, 6.5, 2.6)), wheel, roll: (a) => { wheel.rotation.z = -a; }, broken: () => new THREE.Group() }; },
  makeStriker() { const puck = boxed(0.3, 0.2, 0.2, BULB, 0, 1, 0.5); return { group: group(puck), puck: (k) => { puck.position.y = 1 + k * 4.6; } }; },
  makeGallery() { const list = Array.from({ length: GALLERY.targets }, () => mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 16).rotateX(Math.PI / 2), BULB)); return { group: group(...list), targets: (all) => all.forEach((o, i) => { list[i].position.set(o.x, GALLERY.y, 0); list[i].rotation.x = -(1 - o.up) * 1.5; }), prize: () => {} }; },
  makeDolls() { const list = Array.from({ length: DOLLS.row }, (_, i) => mesh(new THREE.SphereGeometry(0.3), PAINT, (i - 2.5) * 0.8, 1.4, 0.6)); return { group: group(...list), missing: (i) => list.forEach((o, k) => { o.visible = k !== i; }) }; },
  makeClownCar: () => ({ group: group(boxed(1.9, 1.3, 1.2, PAINT, 0, 0.8)), roll: () => {}, door: () => {}, shake: () => {}, wrecked: () => {} }),
  makeHauntFigure: () => { const o = boxed(0.5, 1.8, 0.4, PAINT); return { group: group(o), pop: (k) => { o.position.y = lerp(-1, 0.9, k); } }; },
};
const RIDES: Rides = { ...PLAIN, ...found };
export const makeClownCar: Rides['makeClownCar'] = () => RIDES.makeClownCar();

/** Metres in front of the wall that the glass lies. */
const GLASS = 0.025;
/** The camera looks down so steeply that upright glass would show it the floor alone. So the glass reflects as if it leaned back by this much (radians) around this height, which also stretches people a little. */
const LEANS = 0.31, PIVOT = 2.5;

/** Old glass: a little dim and green, with grime and scratches on it, and the picture bent as in a fun house. */
const OLD_GLASS = {
  name: 'OldGlass',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: { value: 0 } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vAt;
    void main() { vUv = textureMatrix * vec4(position, 1.0); vAt = position + vec3(0.0, 2.5, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; uniform float time; varying vec4 vUv; varying vec3 vAt;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      float pane = floor(vAt.x / 1.6), bend = hash(vec2(pane, 3.0)) - 0.5;
      vec2 uv = vUv.xy / vUv.w; uv.x += 0.012 * bend * sin(vAt.y * 3.4 + pane) ; uv.y += 0.008 * bend * sin(vAt.x * 4.0);
      vec3 c = texture2D(tDiffuse, uv).rgb;
      float dirt = noise(vAt.xy * 3.0) * noise(vAt.xy * 11.0), low = smoothstep(0.9, 0.0, vAt.y), edge = smoothstep(0.05, 0.0, abs(fract(vAt.x / 1.6 + 0.5) - 0.5) * 1.6);
      c = c * color * (0.86 - 0.5 * dirt - 0.25 * low) + vec3(0.006, 0.008, 0.007) * (1.0 + 3.0 * dirt);
      gl_FragColor = vec4(mix(c, vec3(0.05, 0.042, 0.03), edge), 1.0);
    }`,
};

/** Light that the rides give off, for the lamps of the scene. */
export function rideLamps(level: LevelDef): { x: number; y: number; z: number; failing: boolean; color: number; power: number }[] {
  if (!level.fair) return [];
  const { floor: f } = BUMPERS, lamp = (x: number, y: number, z: number, color: number, power: number, failing = false) => ({ x, y, z, color, power, failing });
  return [
    lamp(-3.5, 6, -3, 0xffc070, 80), lamp(3.5, 6, -3, 0xffc070, 80), ...[0, 1, 2, 3].map((i) => lamp(CAROUSEL.x + Math.sin(i * 1.571 + 0.7) * 6, 4.6, CAROUSEL.z + Math.cos(i * 1.571 + 0.7) * 6, 0xffb070, 80)), lamp(SWINGS.x, 6, SWINGS.z + 3, 0xff8a5a, 75),
    lamp((f.x0 + f.x1) / 2, 4.6, (f.z0 + f.z1) / 2, 0x9ac0ff, 60, true), lamp(83, 4, -47.6, 0xffc890, 60), lamp(STRIKER.x, 4.5, STRIKER.z + 1.8, 0xff9060, 60),
    ...[-75.5, -82.5, -89.5, -96.5].flatMap((z, i) => [118, 133].map((x, k) => lamp(x + (i % 2) * 4, 3.6, z, i % 2 ? 0xc05cff : 0x52d0c0, 42, (i + k) % 3 === 0))),
    ...level.props.filter((p) => p.prop === 'bulbpole').map((p, i) => lamp(p.x, 4.2, p.z + 0.5, 0xffbe78, 46, i % 6 === 2)),
  ];
}

export class FairStage {
  private world!: World;
  private level: LevelDef | null = null;
  private root = new THREE.Group();
  private things: ReturnType<FairStage['build']> | null = null;
  private readonly flying = new Map<number, THREE.Object3D>();
  private readonly balloons = new Map<number, THREE.Object3D>();
  private readonly cars = new Map<number, { car: ReturnType<Rides['makeClownCar']>; open: number; dead: number }>();
  private readonly rng = makeRng(77);
  /** Where the player was, for the reflection that hangs back. */
  private readonly trail: { t: number; x: number; y: number; z: number; turn: number }[] = [];
  private time = 0;
  private rows = 0;
  private bell = 0;
  private spark = 0;
  private falling = 0;
  private pops: number[] = [];
  /** How far the fence at the end has burst, 0 to 1. */
  private torn = 0;

  /** `player` is the model of the player, whose reflection may come late. */
  constructor(private readonly scene: THREE.Scene, private readonly effects: Effects, private readonly floor: (x: number, z: number) => number, private readonly player: THREE.Object3D) {}

  reset(world: World): void {
    this.world = world;
    for (const o of [...this.flying.values(), ...this.balloons.values()]) o.removeFromParent();
    for (const { car } of this.cars.values()) car.group.removeFromParent();
    this.cars.clear(); this.flying.clear(); this.balloons.clear(); this.trail.length = 0; this.rows = world.fair?.rows ?? 0; this.bell = this.spark = 0; this.pops = FIGURES.map(() => 0);
    if (this.level !== world.level) { this.root.removeFromParent(); this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); if (o instanceof Reflector) o.dispose(); }); this.root = new THREE.Group(); this.things = null; this.level = world.level; }
    if (!world.fair) return;
    if (!this.things) { this.things = this.build(world.level); this.scene.add(this.root); }
    const { ferris, stand, rubble, breaks, fence } = this.things, lies = world.fair.wheel.state === 'lies';
    this.falling = lies ? 1 : 0;
    ferris.wheel.rotation.set(0, 0, 0); stand.visible = true; rubble.visible = lies; fence.burst(lies ? 1 : 0); this.torn = lies ? 1 : 0;
    for (const b of breaks) b.model.visible = !lies || Math.abs(b.z - WHEEL.z) > WHEEL.band || b.x < WHEEL.x;
    this.update(0, 0);
  }

  private build(level: LevelDef) {
    const add = <T extends { group: THREE.Object3D }>(o: T, x: number, z: number, turn = 0): T => { o.group.position.set(x, this.floor(x, z), z); o.group.rotation.y = rad(turn); this.root.add(o.group); return o; };
    const { floor: f } = BUMPERS, rng = makeRng(31), ferris = RIDES.makeFerris(), stand = ferris.stand, rubble = ferris.broken();
    stand.position.set(WHEEL.x, 0, WHEEL.z);
    rubble.position.set(WHEEL.falls, 0, WHEEL.z);
    this.root.add(stand, ferris.wheel, rubble, ...makePartitions(level), ...festoons(level));
    const breaks = (level.breaks ?? []).map((o) => { const model = makeProp(o.prop, rng); model.position.set(o.x, this.floor(o.x, o.z), o.z); model.rotation.y = rad(o.rot ?? 0); this.root.add(model); return { x: o.x, z: o.z, model }; });
    const fence = makeFenceEnd(); fence.group.position.set(WHEEL.wall, 0, WHEEL.z); fence.group.rotation.y = Math.PI / 2; fence.burst(0); this.root.add(fence.group);
    const wanders = WANDERS.map((o) => { const d = RIDES.makeClownDoll?.() ?? mesh(new THREE.SphereGeometry(0.3), PAINT, 0, 0.3); const g = group(d); g.position.set(o.x, 0, o.z); g.rotation.y = rad(o.turn); this.root.add(g); return g; });
    return {
      gate: add(RIDES.makeFairGate(), 0, 0.2), carousel: add(RIDES.makeCarousel(), CAROUSEL.x, CAROUSEL.z), swing: add(RIDES.makeSwing(), SWINGS.x, SWINGS.z), bumpers: add(RIDES.makeBumperFloor(), (f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2),
      track: add(RIDES.makeCoasterTrack(), 0, 0), trains: Array.from({ length: COASTER.trains }, () => add(RIDES.makeTrain(COASTER.cars), 0, 0)), striker: add(RIDES.makeStriker(), STRIKER.x, STRIKER.z), gallery: add(RIDES.makeGallery(), GALLERY.prize.x, GALLERY.z), dolls: add(RIDES.makeDolls(), DOLLS.x, DOLLS.z),
      figures: FIGURES.map((o, i) => add(RIDES.makeHauntFigure(i), o.x, o.z, o.turn)), ferris, stand, rubble, breaks, fence, wanders, mirrors: this.mirrors(level),
      signals: COASTER.crossings.flatMap((x, i) => [[x + 2.4, -104], [x - 2.4, -136]].map(([lx, lz], k) => { const color = new THREE.MeshBasicMaterial({ color: 0x300000, toneMapped: false }), o = mesh(new THREE.SphereGeometry(0.14, 10, 8), color, lx, 2.5, lz + 0.2); this.root.add(o); return { color, i, k }; })),
    };
  }

  /** One sheet of glass for all mirrors in a row, because every sheet costs a second look at the scene. Only the nearest one is live. */
  private mirrors(level: LevelDef): { z: number; glass: Reflector }[] {
    const rows = new Map<number, THREE.BufferGeometry[]>();
    for (const w of level.partitions ?? []) if (w.look === 'mirror' && w.x1 - w.x0 > 2) rows.set(w.z1, [...(rows.get(w.z1) ?? []), new THREE.PlaneGeometry(w.x1 - w.x0 - 0.1, w.h - 0.24).translate((w.x0 + w.x1) / 2, w.h / 2 - PIVOT, 0).rotateX(LEANS)]);
    return [...rows].map(([z, list]) => {
      const glass = new Reflector(joined(list), { textureWidth: 1024, textureHeight: 640, multisample: 0, clipBias: 0.002, color: 0xd6e2da, shader: OLD_GLASS });
      glass.position.set(0, PIVOT, z + GLASS); glass.rotation.x = -LEANS; glass.visible = false; this.root.add(glass);
      const draw = glass.onBeforeRender;
      glass.onBeforeRender = (...a) => { const back = this.lagging(z); draw.apply(glass, a); back?.(); };
      return { z, glass };
    });
  }

  /** Puts the player where they were a moment ago while a late mirror is drawn, and returns how to put them back. */
  private lagging(z: number): (() => void) | null {
    const late = this.world.fair?.doubles.find((o) => o.late && !o.out && o.watched >= 0 && Math.abs(o.z - z) < 1);
    if (!late) return null;
    const was = this.trail.find((o) => o.t >= this.time - LATE.seconds);
    if (!was) return null;
    const { position: p, rotation: r } = this.player, keep = { x: p.x, y: p.y, z: p.z, turn: r.y };
    p.set(was.x, was.y, was.z); r.y = was.turn; this.player.updateMatrixWorld(true);
    return () => { p.set(keep.x, keep.y, keep.z); r.y = keep.turn; this.player.updateMatrixWorld(true); };
  }

  /** 0 to 1: how little light there is from above. In the haunted house only the torch helps. */
  get dark(): number { return this.shade; }
  private shade = 0;

  handle(e: GameEvent): void {
    if (!this.world.fair || !this.things) return;
    const { effects } = this;
    switch (e.type) {
      case 'rideStarts': if (e.ride === 'striker') this.bell = 1.2; effects.arc(e.x, 1, e.z, 0.5, 6); break;
      case 'floorSparks': { this.spark = 1; const { floor: f } = BUMPERS; for (let i = 0; i < 4; i++) effects.arc(lerp(f.x0, f.x1, this.rng()), 0.15, lerp(f.z0, f.z1, this.rng()), 1.1, 3); break; }
      case 'targetFalls': effects.scrape(e.x, GALLERY.y, e.z + 0.3, 0, 5); break;
      case 'wheelCrushes': { const b = this.things.breaks.find((o) => o.x === e.x && o.z === e.z); if (b) b.model.visible = false; effects.meatFrom(e.x, 1, e.z, Math.PI / 2, 2.6, 26, 6, [0x6a5a44, 0x4a3c30, 0x8a2a20, 0xb0a890]); effects.dust(e.x, e.z, 1.6); break; }
      case 'wheelBreaks': for (const s of [-1, 1]) { effects.scrape(e.x, 12, e.z + s * 2.4, 3, 14); effects.dust(e.x, e.z + s * 2.4, 2); } break;
      case 'wheelRolls': effects.slam(e.x, e.z, 2.4); effects.tremor(e.x, e.z, 1); break;
      case 'fenceBursts': this.torn = 0.01; effects.meatFrom(e.x, 1, e.z, Math.PI / 2, 2.4, 40, 9, [0xd8d4c8, 0x9a958a]); break;
      case 'wheelFalls': effects.tremor(e.x, e.z, 1.4); for (let i = 0; i < 9; i++) effects.dust(e.x - 9 + i * 2.4, e.z + (this.rng() - 0.5) * 7, 2.6); this.things.rubble.visible = true; break;
      case 'trainHits': effects.scrape(e.x, 0.6, e.z, 5, 12); break;
      case 'barbellLands': effects.slam(e.x, e.z, 0.8); break;
      case 'strongSlams': effects.slam(e.x, e.z, e.radius * 0.7); break;
      case 'stomps': effects.dust(e.x, e.z, 0.6); break;
      case 'toppled': effects.slam(e.x + Math.sin(e.heading) * 2.4, e.z + Math.cos(e.heading) * 2.4, 0.8); effects.meatFrom(e.x, 0.6, e.z, e.heading, 1.4, 16, 4, [0x7a5c3a, 0x5a4028]); break;
      case 'balloonPops': effects.splash(e.x, 1.3, e.z, 0, 6.3, 22, 3.6, 0x7a8c1c); break;
      case 'knifeSticks': if (e.wall) effects.scrape(e.x, 1.2, e.z, 0, 4); break;
      case 'doubleSteps': effects.motes(e.x, 1.3, e.z - 0.4, 26, 0xcfe6ea); effects.scrape(e.x, 1.4, e.z - 0.4, 0, 6); break;
      case 'unfolds': effects.dust(e.x, e.z, 0.7); break;
    }
  }

  update(dt: number, time: number): void {
    const { fair, player: p } = this.world, t = this.things;
    this.time = time;
    if (!fair || !t) { this.shade = 0; return; }
    const inside = fair.inside;
    this.shade += ((inside === 'haunted' ? 0.92 : inside === 'funhouse' ? 0.6 : 0) - this.shade) * (dt ? 1 - Math.exp(-2.5 * dt) : 1);
    // The lamps come on with a flutter.
    this.rows += clamp(fair.rows - this.rows, -9 * dt, 5 * dt);
    t.gate.rows((this.rows - (this.rows < fair.rows && this.rng() < 0.4 ? 0.6 : 0)) / WELCOME.rows);
    t.carousel.turn(fair.carousel.angle); t.carousel.power(p.z < 6 && fair.rows ? 1 : 0);
    t.swing.pose(fair.swing.angle, fair.swing.speed);
    this.spark = Math.max(0, this.spark - dt * 4); t.bumpers.spark(fair.bumpers.left > 0 ? 0.35 + this.spark * 0.65 : 0);
    t.trains.forEach((o, k) => { const front = trainAt(k, fair.time); o.place(trackAt, front); o.lamp(1); });
    for (const { color, i, k } of t.signals) color.color.setHex(fair.warns[i] && (Math.floor(time * 4) + k) % 2 ? 0xff2a14 : 0x300402);
    this.bell = Math.max(0, this.bell - dt); t.striker.puck(this.bell > 0.9 ? (1.2 - this.bell) / 0.3 : this.bell > 0 ? Math.sqrt(this.bell / 0.9) : 0);
    t.gallery.targets(fair.gallery.standing.map((up, i) => ({ x: fair.target(i) - GALLERY.prize.x, up: up && fair.gallery.left > 0 ? 1 : 0 }))); t.gallery.prize(fair.gallery.won);
    t.dolls.missing(fair.dolls.gone ? DOLLS.gone : -1);
    // The one that left is only ever where nobody has looked yet.
    t.wanders.forEach((o, i) => { const { x, z } = WANDERS[i], far = Math.hypot(x - p.x, z - p.z); if (far > 26) o.visible = fair.dolls.gone; });
    t.figures.forEach((o, i) => { const near = fair.startled[i]; this.pops[i] = clamp(this.pops[i] + (near ? dt * 7 : -dt * 0.7), 0, 1); o.pop(this.pops[i]); });
    this.rollWheel(dt, fair.wheel);
    // Mirrors: the first row north of the player that they are near.
    const row = inside === 'funhouse' ? t.mirrors.filter((m) => m.z < p.z + 0.2).sort((a, b) => b.z - a.z)[0] : undefined;
    for (const m of t.mirrors) m.glass.visible = m === row;
    if (dt) { const { position, rotation } = this.player; this.trail.push({ t: time, x: position.x, y: position.y, z: position.z, turn: rotation.y }); while (this.trail.length && this.trail[0].t < time - 1.5) this.trail.shift(); }
    this.showFlying(dt, time);
    this.showCars(dt, time);
    if (this.torn && this.torn < 1) t.fence.burst(this.torn = Math.min(1, this.torn + dt / 1.2));
  }

  private rollWheel(dt: number, w: NonNullable<World['fair']>['wheel']): void {
    const { ferris } = this.things!, { radius } = WHEEL, wheel = ferris.wheel, high = 14.2;
    ferris.roll(w.angle);
    // It drops off its stand, bounces, and in the end tips over.
    const drop = w.state === 'stands' ? 0 : w.state === 'breaks' ? clamp((w.t - WHEEL.breaks + 0.55) / 0.55, 0, 1) ** 2 : 1, shiver = w.state === 'breaks' ? Math.sin(w.t * 46) * 0.05 * Math.min(1, w.t) : 0;
    this.things!.rubble.visible = w.state === 'lies';
    if (w.state === 'lies') this.falling = Math.min(1, this.falling + dt / 1.5);
    const over = this.falling ** 2.2 * 1.42, bump = w.state === 'rolls' ? Math.abs(Math.sin(w.angle * 5)) * 0.12 : 0;
    const holder = wheel.parent === this.root ? this.hold(wheel) : wheel.parent!;
    holder.position.set(w.x, 0, WHEEL.z); holder.rotation.x = -over;
    wheel.position.set(shiver, lerp(high, radius, drop) + bump + Math.sin(over) * 1.2, 0);
    if (w.state === 'rolls' && dt && this.rng() < dt * 26) { this.effects.dust(w.x + (this.rng() - 0.5) * 3, WHEEL.z + (this.rng() - 0.5) * 6, 1.3); this.effects.scrape(w.x - 1, 0.1, WHEEL.z + (this.rng() < 0.5 ? -1.9 : 1.9), -4, 5); }
  }
  /** The wheel hangs in something that tips about its foot. */
  private hold(wheel: THREE.Object3D): THREE.Object3D { const g = new THREE.Group(); this.root.add(g); g.add(wheel); return g; }

  /** The clown car, which stays where it blew up. */
  private showCars(dt: number, time: number): void {
    for (const z of this.world.zombies) if (z.kind === 'clowncar') {
      let c = this.cars.get(z.id);
      if (!c) { c = { car: RIDES.makeClownCar(), open: 0, dead: 0 }; c.car.wrecked(false); this.cars.set(z.id, c); this.root.add(c.car.group); }
      const { group: g } = c.car, out = z.state === 'recover' && !!z.clowns, drives = z.state === 'chase' && !!z.clowns;
      g.position.set(z.x, this.floor(z.x, z.z) + (drives ? Math.abs(Math.sin(time * 17)) * 0.05 : 0), z.z); g.rotation.set(0, z.heading - Math.PI / 2, 0); c.car.roll();
      c.open += ((out ? 1 : 0) - c.open) * (1 - Math.exp(-9 * dt)); c.car.door(c.open); c.car.shake(out ? 1 : drives ? 0.35 : 0);
    }
    for (const [id, c] of this.cars) if (!this.world.zombies.some((z) => z.id === id)) {
      if (!c.dead) c.car.wrecked(true);
      if ((c.dead += dt) > 40) { c.car.group.removeFromParent(); this.cars.delete(id); }
    }
  }

  /** How much the ground shakes under the player, 0 to 1. */
  get shake(): number { const { fair, player: p } = this.world; if (!fair || fair.wheel.state !== 'rolls') return 0; return clamp(1 - Math.hypot(p.x - fair.wheel.x, p.z - WHEEL.z) / 38, 0, 1) * 0.3; }

  private showFlying(dt: number, time: number): void {
    const { flying, balloons } = this.world, sync = <T extends { id: number }>(list: T[], have: Map<number, THREE.Object3D>, make: (o: T) => THREE.Object3D, put: (o: T, m: THREE.Object3D) => void) => {
      for (const [id, m] of have) if (!list.some((o) => o.id === id)) { m.removeFromParent(); have.delete(id); }
      for (const o of list) { let m = have.get(o.id); if (!m) { m = make(o); have.set(o.id, m); this.root.add(m); } put(o, m); }
    };
    sync(flying, this.flying, (o) => (o.kind === 'knife' ? group(makeKnife()) : group(makeBarbell())), (o, m) => {
      m.position.set(o.x, this.floor(o.x, o.z) + (o.kind === 'knife' ? 1.2 : 1.15), o.z); m.rotation.y = o.heading;
      if (dt) { if (o.kind === 'knife') m.children[0].rotation.x += dt * 22; else m.children[0].rotation.x += dt * 9; }
    });
    sync(balloons, this.balloons, () => { const m = makeBalloon(0x7f9a1e); m.scale.setScalar(1.25); return m; }, (o, m) => {
      m.position.set(o.x, this.floor(o.x, o.z) + 1.45 + Math.sin(time * 1.7 + o.id) * 0.16, o.z); m.rotation.set(Math.sin(time * 1.1 + o.id) * 0.18, o.id, Math.cos(time * 0.9 + o.id) * 0.18);
    });
  }

  /** What has to be drawn once before play, or the game would stop for a moment as it shows up. */
  rare(): THREE.Object3D[] { return this.things ? [this.things.rubble, ...this.things.mirrors.map((m) => { m.glass.visible = true; return m.glass; }).slice(0, 1)] : []; }
}

/** Several flat pieces as one. */
function joined(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const at: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  for (const g of list) { const n = at.length / 3; at.push(...g.getAttribute('position').array); normal.push(...g.getAttribute('normal').array); uv.push(...g.getAttribute('uv').array); index.push(...Array.from(g.index!.array, (i) => i + n)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
  return g;
}

import * as THREE from 'three';
import { buoy, deckThing, dockWalls, driftwood, hangingLoads, marketGate, shutBoxes, SIGNAL } from '../assets/docksworld';
import { KERB } from '../assets/ground';
import { hullIn, makeRiver, shadeIn, stillRiver } from '../assets/river';
import { aboard, DECK_LAMPS, makeTrawler } from '../assets/trawler';
import { COURSE, DROP, RIVER_LEVEL, WINCH } from '../data/docksgear';
import type { LevelDef, Rect } from '../data/level';
import { Docks } from '../sim/docks';
import { clamp, makeRng, rad } from '../sim/math';
import type { GameEvent, World } from '../sim/world';
import type { Effects } from './effects';
import { OrcaBody } from './orca';

/** The docks in motion: loads that fall from the cranes, doors that burst, the gate, the river, the boat with everything on it, and the orca. */
type Things = ReturnType<DocksStage['build']>;
/** Height of the water as it is drawn. */
export const WATER = RIVER_LEVEL + KERB;
/** The far side draws its own water no farther than this. All of the river is one surface here. */
const WATERS: Rect[] = [{ x0: -96, z0: 7.9, x1: 14, z1: 76 }, { x0: 13.9, z0: -50.1, x1: 256, z1: 76 }, { x0: 25.9, z0: -132, x1: 256, z1: -50.1 }];

export class DocksStage {
  private world!: World;
  private level: LevelDef | null = null;
  private root = new THREE.Group();
  private things: Things | null = null;
  private readonly cleavers = new Map<number, THREE.Object3D>();
  private readonly rng = makeRng(91);
  /** Where the lamps of the boat are. The scene reads them as any others. */
  readonly lamps = DECK_LAMPS.map((l) => ({ x: 0, y: l.y, z: 0, failing: false, color: 0xffc890, power: l.power }));
  private doors: number[] = [];
  private rattle: number[] = [];
  private fallen: number[] = [];
  private x = 0; private z = 0; private roll = 0; private flow = 0;
  private swim = { x: 0, z: 0, heading: 0, depth: 1, arch: 0, speed: 0, toss: 0 };
  private smoke = 0;
  shake = 0;

  constructor(private readonly scene: THREE.Scene, private readonly effects: Effects, private readonly floor: (x: number, z: number) => number) {}

  /** The boat, for whoever films it or fights on it. */
  get boat(): THREE.Object3D | null { return this.things?.boat.root ?? null; }

  reset(world: World): void {
    this.world = world; this.shake = 0;
    for (const o of this.cleavers.values()) o.removeFromParent(); this.cleavers.clear();
    if (this.level !== world.level) {
      this.things?.orca.dispose(); this.root.removeFromParent(); this.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      this.root = new THREE.Group(); this.things = null; this.level = world.level; stillRiver();
    }
    const { docks, voyage } = world;
    if (!docks || !voyage) return;
    if (!this.things) { this.things = this.build(world.level); this.scene.add(this.root); }
    this.doors = docks.shut.map((o) => (o.state === 'open' ? 1 : 0)); this.rattle = docks.shut.map(() => 0); this.fallen = docks.loads.map((o) => (o.state === 'lies' ? 1 : 0));
    this.x = voyage.x; this.z = voyage.z; this.roll = voyage.roll; this.flow = voyage.flow;
    if (voyage.orca) Object.assign(this.swim, { x: voyage.orca.x, z: voyage.orca.z, heading: rad(voyage.orca.heading), depth: voyage.orca.depth, arch: 0, toss: 0 });
    this.update(0, 0);
  }

  private build(level: LevelDef) {
    const { root } = this, up = <T extends THREE.Object3D>(o: T, y = KERB): T => { o.position.y += y; root.add(o); return o; };
    root.add(...dockWalls(level, KERB));
    const river = makeRiver(WATERS, WATER); root.add(river.root);
    const loads = hangingLoads(level), shut = shutBoxes(), gate = marketGate(), boat = makeTrawler(), orca = new OrcaBody(), drift = driftwood();
    for (const o of loads) { up(o.root); up(o.post); } for (const o of shut) up(o.root); up(gate.whole); up(gate.broken);
    root.add(boat.root, orca.root);
    const crates = this.world.voyage!.crates.map(() => { const o = deckThing('deckcrate1'); boat.root.add(o); return o; }), net = deckThing('decknet1'), lever = deckThing('decklever1'), lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 7), SIGNAL.red), rope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 5).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: 0x1a1712, roughness: 0.9 })); net.rotation.y = 1;
    aboard(lever, WINCH.a, WINCH.b); aboard(lamp, WINCH.a, WINCH.b, 1.1); boat.root.add(net, lever, lamp, rope);
    for (const o of drift) { o.position.y = WATER; root.add(o); }
    const buoys = [-22, 14, 50].flatMap((x, i) => [-1, 1].map((s) => { const b = buoy(s < 0); b.root.position.set(x + i, WATER, COURSE.z + s * 9.5); root.add(b.root); return { ...b, x }; }));
    return { river, loads, shut, gate, boat, orca, drift: drift.map((o) => ({ o, x: o.position.x, turn: o.rotation.y })), buoys, crates, net, lamp, rope };
  }

  handle(e: GameEvent): void {
    const { effects, things: t, world: w } = this;
    if (!t || !w.voyage) return;
    const v = w.voyage, wet = (x: number, z: number, size: number) => effects.water(x, WATER + 0.1, z, size);
    switch (e.type) {
      case 'loadFalls': { const i = w.docks!.loads.findIndex((o) => o.x === e.x && o.z === e.z); if (i >= 0) effects.scrape(e.x, DROP.high + 3, e.z, 0, 16); break; }
      case 'loadLands': effects.slam(e.x, e.z, 2.2); effects.tremor(e.x, e.z, 1); for (let i = -2; i < 3; i++) effects.dust(e.x + i * 1.2, e.z + (i % 2) * 1.2, 2.2); if (e.gate) { effects.scrape(2, 1.4, -47, 5, 40); effects.dust(4, -46.6, 2.6); } this.shake = 0.9; break;
      case 'bangs': { const i = this.shutAt(e.x, e.z); if (i >= 0) this.rattle[i] = e.hard ? 1 : 0.55; effects.dust(e.x, e.z, 0.4); break; }
      case 'doorsBurst': effects.dust(e.x, e.z, 1.8); effects.scrape(e.x, 1.2, e.z, 0, 14); this.shake = Math.max(this.shake, 0.4); break;
      case 'climbsOut': { const out = v.away ? Math.sign(e.z - v.z) : 0; wet(e.x, e.z + out * 0.9, 0.9); effects.water(e.x, 0.3, e.z, 0.3); break; }
      case 'voyage': if (e.phase === 'castoff' || e.phase === 'approach') { this.smoke = 3; this.shake = Math.max(this.shake, 0.25); } break;
      case 'crateSlams': if (e.hard > 0.3) effects.dust(e.x, e.z, 0.5 + e.hard); break;
      case 'overboard': wet(e.x, e.z, 1.2); break;
      case 'orcaComes': wet(e.x, e.z + e.side * 3, 0.6); break;
      case 'orcaBumps': wet(e.x, e.z, 1.6); this.shake = 0.7; break;
      case 'orcaBeaches': for (const d of [-1.4, 0, 1.4]) wet(e.x + d, e.z + e.side * 0.5, 1.7); effects.scrape(e.x, 0.6, e.z, 0, 10); this.shake = 1; break;
      case 'orcaBites': effects.splash(e.x, 0.7, e.z, 0, 6.3, 10, 3, 0x9ab0b4); this.shake = Math.max(this.shake, 0.35); break;
      case 'orcaEats': effects.splash(e.x, 0.9, e.z, 0, 6.3, 18, 4); effects.gush(e.x, e.z, 1.1); effects.meatFrom(e.x, 0.9, e.z, 0, 6.3, 7, 4); break;
      case 'orcaHurt': effects.splash(e.x, 0.9, e.z, 0, 6.3, 5, 2.4); break;
      case 'orcaSlides': for (const d of [-1, 1]) wet(e.x + d, e.z + Math.sign(e.z - v.z) * 2, 1.9); if (e.hurt) effects.splash(e.x, 0.6, e.z, 0, 6.3, 20, 3); break;
    }
  }
  private shutAt(x: number, z: number): number { return this.world.docks!.shut.findIndex((o) => Math.hypot(o.x - x, o.z - z) < 4.5); }

  update(dt: number, time: number): void {
    const t = this.things, { docks, voyage: v, player: p } = this.world ?? {};
    this.shake = Math.max(0, this.shake - dt * 1.7);
    if (!t || !docks || !v) return;
    const { effects } = this, near = (k: number) => (dt ? 1 - Math.exp(-k * dt) : 1);
    // The rules move in steps, so the boat is drawn between two of them.
    const smooth = (a: number, b: number, k: number) => (dt && Math.abs(b - a) < 3 ? a + (b - a) * near(k) : b);
    this.x = smooth(this.x, v.x, 30); this.z = smooth(this.z, v.z, 30); this.roll = smooth(this.roll, v.roll, 25); this.flow = v.flow;
    t.river.update(dt, time, this.flow);

    // ---- the yard
    docks.loads.forEach((o, i) => {
      const l = t.loads[i], lies = Docks.lies(o), k = o.state === 'hangs' ? 0 : o.state === 'lies' ? 1 : clamp((o.t + 1 / 120) / DROP.seconds, 0, 1), was = this.fallen[i]; this.fallen[i] = o.state === 'lies' ? Math.min(2, Math.max(1, was + dt * 3)) : 0;
      const swing = o.state === 'hangs' ? 0.022 * Math.sin(time * 0.8 + i * 2) : 0.09 * Math.sin(time * 2.4 + i) * Math.exp(-Math.max(0, this.fallen[i] - 1) * 2), hop = o.state === 'lies' ? Math.abs(Math.sin(this.fallen[i] * Math.PI)) * 0.24 * (2 - this.fallen[i]) : 0, a = rad(o.rot), dx = (lies.x - o.x) * k * k, dz = (lies.z - o.z) * k * k;
      l.box.position.set(dx * Math.cos(a) - dz * Math.sin(a), DROP.high * (1 - k * k) + hop, dx * Math.sin(a) + dz * Math.cos(a));
      l.box.rotation.set(0, rad(lies.rot - o.rot) * k, (o.state === 'falls' ? 0.13 * Math.sin(k * 3) : 0) + (o.state === 'hangs' ? swing : 0)); l.hook.position.y = DROP.high + (o.state === 'hangs' ? 0 : 0.5); l.hook.rotation.z = swing; l.lamp.material = o.state === 'hangs' ? (time % 1.2 < 0.75 ? SIGNAL.red : SIGNAL.off) : SIGNAL.green;
    });
    t.gate.whole.visible = !!docks.gate; t.gate.broken.visible = !docks.gate;
    docks.shut.forEach((o, i) => {
      this.doors[i] = clamp(this.doors[i] + (o.state === 'open' ? dt * 3.6 : 0), 0, 1); this.rattle[i] *= dt ? Math.exp(-9 * dt) : 1;
      const k = this.doors[i], open = k * (2 - k) * (1 + 0.1 * Math.sin(k * 9)), shut = 0.07 * this.rattle[i] * Math.abs(Math.sin(time * 34)) + 0.012;
      t.shut[i].doors[0].rotation.y = -(open * 3.5 + shut); t.shut[i].doors[1].rotation.y = open * 3.2 + shut;
    });

    // ---- the boat
    const { root, gate } = t.boat, heave = v.away ? Math.sin(time * 0.85) * 0.05 : Math.sin(time * 0.6) * 0.02;
    root.position.set(this.x, KERB + (v.y ?? 0) + (v.y === undefined ? heave * 0.4 : 0), this.z); root.rotation.set(-(v.pitch ?? 0), rad(v.heading), this.roll, 'YXZ');
    gate.visible = v.phase !== 'moored' || v.time > 0;
    v.crates.forEach((c, i) => { aboard(t.crates[i], c.a, c.b); t.crates[i].rotation.y = -c.turn; });
    const { swing, rest } = v.winch, k = swing ?? 0, back = swing === null ? clamp((rest - (WINCH.rest - 5)) / 5, 0, 1) : 0, at = swing === null ? back * back : k * k * (3 - 2 * k), a = WINCH.from + 0.4 + (WINCH.to - WINCH.from) * at, low = Math.sin(at * Math.PI), y = 5.7 - 2.35 * low;
    aboard(t.net, a, 0.4 * Math.sin(time * 0.7) * (1 - low), y); t.net.rotation.x = swing === null ? 0.05 * Math.sin(time * 0.9) : -Math.cos(k * Math.PI) * 0.45;
    // From the end of the gantry, or the mast behind it, whichever holds it.
    const top = new THREE.Vector3(0, 7.5, -6.4), to = t.net.position, d = to.clone().sub(top); t.rope.position.copy(top); t.rope.scale.y = d.length(); t.rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize());
    t.lamp.material = v.lever ? (time % 0.6 < 0.4 ? SIGNAL.green : SIGNAL.off) : SIGNAL.red;
    this.lamps.forEach((l, i) => { l.x = this.x + DECK_LAMPS[i].a; l.z = this.z + DECK_LAMPS[i].b; l.power = Math.hypot(p.x - this.x, p.z - this.z) < 45 ? DECK_LAMPS[i].power : 0; });
    const fast = v.phase === 'moored' ? 0 : v.speed; hullIn(0, this.x, this.z, rad(v.heading), v.y !== undefined && v.y < -2.5 ? null : fast);
    this.smoke -= dt * (v.away ? 1.4 : 0.5) * (0.5 + this.rng());
    if (dt && this.smoke <= 0 && Math.abs(p.x - this.x) < 30 && v.y === undefined) { this.smoke = 0.16; effects.plume(this.x - 8.3, 4.3, this.z + 0.9 - this.roll * 4, v.away ? 0.75 : 0.45); }
    if (dt && v.away && fast > 2 && this.rng() < dt * 9) for (const s of [-1, 1]) effects.water(this.x + 9.4 + this.rng(), WATER + 0.15, this.z + s * (1.6 + this.rng()), 0.2 + fast * 0.03);

    // ---- what floats by. It comes round again far ahead of the boat.
    const drifts = v.phase === 'moored' || v.phase === 'castoff' || v.phase === 'battle' ? this.flow : v.flow, mid = COURSE.holds, wide = 36, wrap = (x: number) => mid + ((((x - drifts + wide) % (wide * 2)) + wide * 2) % (wide * 2)) - wide;
    for (const o of t.drift) { o.o.position.x = wrap(o.x); o.o.position.y = WATER + 0.05 * Math.sin(time * 1.1 + o.turn * 3); o.o.rotation.set(0.05 * Math.sin(time * 0.9 + o.x), o.turn + time * 0.03, 0.06 * Math.sin(time * 1.2 + o.turn)); o.o.visible = Math.abs(o.o.position.x - p.x) < 34; }
    t.buoys.forEach((b, i) => { b.root.position.x = wrap(b.x); b.root.position.y = WATER + 0.07 * Math.sin(time * 1.3 + i); b.root.rotation.set(0.1 * Math.sin(time * 1.1 + i), 0, 0.12 * Math.sin(time * 0.9 + i * 2)); b.lamp.visible = (time + i * 0.7) % 2 < 0.9; });
    this.showOrca(dt, t);
    this.showCleavers(dt);
  }

  private showOrca(dt: number, t: Things): void {
    const o = this.world.voyage!.orca, s = this.swim;
    if (!o || Math.abs(o.x - this.world.player.x) > 40) { t.orca.root.visible = false; shadeIn(0); return; }
    const near = dt ? 1 - Math.exp(-22 * dt) : 1, was = { x: s.x, z: s.z }; if (Math.hypot(o.x - s.x, o.z - s.z) > 6) { s.x = o.x; s.z = o.z; }
    s.x += (o.x - s.x) * near; s.z += (o.z - s.z) * near; const off = ((((rad(o.heading) - s.heading + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI; s.heading += off * near; s.depth += (o.depth - s.depth) * near;
    const v = dt ? Math.hypot(s.x - was.x, s.z - was.z) / dt : 0; s.speed += (Math.min(12, v) - s.speed) * (dt ? 1 - Math.exp(-4 * dt) : 1);
    s.arch = clamp(-s.depth / 1.35, 0, 1); s.toss += ((o.act === 'lies' ? o.chomps * (o.side > 0 ? -1 : 1) : 0) * -1 - s.toss) * (dt ? 1 - Math.exp(-26 * dt) : 1);
    const { root } = t.orca; root.visible = true;
    // Its back is 0.9 above its middle. Up on the edge it lies over the rail.
    root.position.set(s.x, WATER - s.depth - 0.9 + s.arch * 2.05, s.z); root.rotation.set(0.1 * s.arch - (o.act === 'lies' && o.t < 0.4 ? 0.25 * (1 - o.t / 0.4) : 0), s.heading, 0, 'YXZ');
    t.orca.pose(dt, { speed: o.act === 'lies' ? 3.5 : s.speed, jaw: o.jaw, roll: o.roll, dead: false, arch: s.arch, toss: s.toss });
    shadeIn(0, s.x, s.z, s.heading, Math.max(0, s.depth), s.depth > -0.3 ? 1 : 0.25);
  }

  private showCleavers(dt: number): void {
    const { flying } = this.world;
    for (const [id, m] of this.cleavers) if (!flying.some((o) => o.id === id)) { m.removeFromParent(); this.cleavers.delete(id); }
    for (const o of flying) {
      if (o.kind !== 'cleaver') continue;
      let m = this.cleavers.get(o.id);
      if (!m) { m = new THREE.Group(); const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.15, 0.27), STEEL), grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.15, 7).rotateX(Math.PI / 2), GRIP); blade.position.z = 0.1; grip.position.set(0, 0.04, -0.1); m.add(blade, grip); m.traverse((c) => { c.castShadow = true; }); this.cleavers.set(o.id, m); this.scene.add(m); }
      m.position.set(o.x, this.floor(o.x, o.z) + 1.15 + Math.min(0.3, o.left * 0.03), o.z); m.rotation.set(m.rotation.x + dt * 19, o.heading, 0, 'YXZ');
    }
  }
}
const STEEL = new THREE.MeshStandardMaterial({ color: 0x9a9c9a, roughness: 0.3, metalness: 0.9 }), GRIP = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.8 });

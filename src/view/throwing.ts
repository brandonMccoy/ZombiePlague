import * as THREE from 'three';
import { Kit, spill } from '../assets/kit';
import { hasModel } from '../assets/models';
import { THROWABLES, THROWABLE_ORDER, type ThrowableId } from '../data/throwables';
import { clamp, lerp, makeRng } from '../sim/math';
import { burns, patchRadius, thrownAt, type Patch, type World } from '../sim/world';
import { hills } from './acid';
import type { Effects, Floor } from './effects';

const DOTS = 30;
/** Seconds the dots take to run the whole path. */
const RUN = 2.2;
const CRYSTALS = 22;

export function makeThrowable(id: ThrowableId): THREE.Group {
  const k = new Kit();
  if (hasModel(id)) return k.model(id).build();
  if (id === 'frag') k.cyl(0.09, 0.09, 0.16, 0, 0, 0, 0x4a5230).box(0.05, 0.08, 0.05, 0, 0.12, 0, 0x3a4048);
  else if (id === 'molotov') k.cyl(0.08, 0.08, 0.24, 0, -0.06, 0, 0x3a2208).cyl(0.03, 0.05, 0.14, 0, 0.13, 0, 0x3a2208).glowBox(0.05, 0.08, 0.05, 0, 0.24, 0, 0xff9a40);
  else k.cyl(0.08, 0.08, 0.24, 0, 0, 0, 0xb9cdd6).glowBox(0.17, 0.06, 0.05, 0, 0, 0, 0x58c8ff);
  return k.build();
}

/** Clear ice over the road: cracks, trapped white bubbles, and frost where it thins out at the rim. */
function sheetOfIce(): { map: THREE.Texture; bump: THREE.Texture } {
  const size = 512, cells = 7, rnd = makeRng(23), octaves = [5, 10, 20, 40].map((n) => hills(rnd, n));
  const fbm = (x: number, y: number) => octaves.reduce((sum, o, i) => sum + o(x, y) / 2 ** (i + 1), 0) / 0.9375;
  const seeds = Array.from({ length: cells * cells }, (_, i) => [((i % cells) + rnd()) / cells, (Math.floor(i / cells) + rnd()) / cells]);
  const canvases = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = size; return c; });
  const [paint, height] = canvases.map((c) => c.getContext('2d')!.createImageData(size, size));
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, r = Math.hypot(u * 2 - 1, v * 2 - 1), soft = fbm(u, v), n = (j * size + i) * 4;
    // A crack runs wherever two seeds are equally near.
    const wu = u + (soft - 0.5) * 0.07, wv = v + (fbm(v, u) - 0.5) * 0.07, cu = Math.floor(wu * cells), cv = Math.floor(wv * cells);
    let first = 9, second = 9;
    for (let y = cv - 1; y <= cv + 1; y++) for (let x = cu - 1; x <= cu + 1; x++) {
      const s = seeds[y * cells + x];
      if (!s || x < 0 || x >= cells) continue;
      const d = Math.hypot(s[0] - wu, s[1] - wv);
      if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    const crack = clamp(1 - (second - first) * cells * 20, 0, 1) * clamp((fbm(v + 0.31, u) - 0.36) * 5, 0, 1), rim = clamp((r - 0.5) * 2.4 + (soft - 0.5) * 1.6, 0, 1);
    const cover = clamp((0.97 - r + (soft - 0.5) * 0.42) / 0.09, 0, 1) * clamp((1 - r) / 0.03, 0, 1), white = clamp(crack * 0.4 + rim * 0.5 + clamp((soft - 0.5) * 4, 0, 1) * 0.4, 0, 1);
    paint.data[n] = 34 + 150 * white; paint.data[n + 1] = 54 + 142 * white; paint.data[n + 2] = 66 + 140 * white;
    paint.data[n + 3] = 255 * cover * (0.45 + 0.4 * white);
    height.data[n] = height.data[n + 1] = height.data[n + 2] = 255 * clamp(0.6 - crack * 0.5 + (soft - 0.5) * 0.5, 0, 1); height.data[n + 3] = 255;
  }
  const [map, bump] = [paint, height].map((data, i) => { canvases[i].getContext('2d')!.putImageData(data, 0, 0); return new THREE.CanvasTexture(canvases[i]); });
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

/** Splinters of ice standing out of the ground, thickest toward the rim and leaning outward. Fits a radius of 1 across, and real metres upward. */
function splinters(): THREE.BufferGeometry {
  const at: number[] = [], one = new THREE.ConeGeometry(1, 1, 5, 1).translate(0, 0.42, 0).toNonIndexed(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3();
  for (let i = 0; i < CRYSTALS; i++) {
    const a = i * 2.4 + Math.random() * 0.6, d = i % 5 === 0 ? 0.1 + Math.random() * 0.35 : 0.55 + Math.random() * 0.36, tall = 0.16 + Math.random() ** 2 * 0.5, thin = 0.012 + tall * 0.035;
    q.setFromEuler(new THREE.Euler(Math.sin(a) * 0.5, Math.random() * 6, -Math.cos(a) * 0.5));
    m.compose(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), q, new THREE.Vector3(thin, tall, thin));
    const c = one.getAttribute('position');
    for (let k = 0; k < c.count; k++) { p.fromBufferAttribute(c, k).applyMatrix4(m); at.push(p.x, p.y, p.z); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}

interface Rink { group: THREE.Group; ice: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; spikes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> }

/** Draws the aiming path and marker, whatever is in the air, and the ground it burns or freezes. */
export class Throwing {
  private readonly dots: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly marker = new THREE.Group();
  private readonly edge: THREE.Mesh;
  private readonly fill: THREE.Mesh;
  private readonly lines: THREE.MeshBasicMaterial;
  private readonly shade: THREE.MeshBasicMaterial;
  /** One of each for the hand, and as many in the air as are thrown. */
  readonly held = {} as Record<ThrowableId, THREE.Group>;
  private readonly flying = new Map<number, THREE.Group>();
  private readonly rinks = new Map<number, Rink>();
  private readonly spare: Rink[] = [];
  /** The light of burning fuel on the ground under its flames. */
  private readonly embers = new Map<number, THREE.Mesh>();
  private readonly ember = spill(0xff5a14, 4);
  private readonly look = sheetOfIce();
  private readonly plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

  constructor(private readonly scene: THREE.Scene, private readonly floor: Floor, private readonly base: Floor, private readonly slope: Floor) {
    const plain = { transparent: true, depthWrite: false, depthTest: false } as const;
    this.lines = new THREE.MeshBasicMaterial({ ...plain, opacity: 0.9 });
    this.shade = new THREE.MeshBasicMaterial({ ...plain, opacity: 0.025 });
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ ...plain, opacity: 0.85 }), DOTS);
    this.dots.frustumCulled = false;
    this.edge = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 72).rotateX(-Math.PI / 2), this.lines);
    this.fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), this.shade);
    const spot = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 32).rotateX(-Math.PI / 2), this.lines), ticks = Array.from({ length: 4 }, (_, i) => {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.24).rotateX(-Math.PI / 2).translate(0, 0, 0.45), this.lines);
      t.rotation.y = (i * Math.PI) / 2;
      return t;
    });
    this.marker.add(this.fill, this.edge, spot, ...ticks);
    for (const o of [this.dots, ...this.marker.children]) o.renderOrder = 8;
    this.dots.visible = this.marker.visible = false;
    scene.add(this.dots, this.marker);
    for (const id of THROWABLE_ORDER) { this.held[id] = makeThrowable(id); this.held[id].visible = false; scene.add(this.held[id]); }
    // Ready before play, so the first ice grenade compiles nothing.
    for (let i = 0; i < 2; i++) this.spare.push(this.rink());
  }

  clear(): void {
    for (const o of this.flying.values()) this.scene.remove(o);
    this.flying.clear();
    for (const r of this.rinks.values()) this.melt(r);
    this.rinks.clear();
    for (const e of this.embers.values()) this.scene.remove(e);
    this.embers.clear();
  }

  update(world: World, time: number, dt: number, effects: Effects, near: (x: number, z: number) => boolean): void {
    this.aim(world, time);
    this.fly(world, dt, effects);
    const present = new Set<number>();
    for (const p of world.patches) {
      const r = patchRadius(p);
      present.add(p.id);
      if (burns(p)) { this.smoulder(p, r, time); if (near(p.x, p.z)) this.burn(p, r, dt, effects); continue; }
      this.freeze(p, r);
      // Cold air creeps over the edge.
      if (near(p.x, p.z) && Math.random() < dt * 7) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r; effects.chill(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d); }
    }
    for (const [id, e] of this.embers) if (!present.has(id)) { this.scene.remove(e); this.embers.delete(id); }
    for (const [id, r] of this.rinks) if (!present.has(id)) { this.melt(r); this.rinks.delete(id); }
  }

  private aim(world: World, time: number): void {
    const p = world.player, spot = world.landing();
    this.dots.visible = this.marker.visible = !!spot;
    if (!spot) return;
    const { color, radius } = THROWABLES[p.throwable], ready = p.throwWait <= 0, y = this.floor(spot.x, spot.z) + 0.06, from = this.base(p.x, p.z), m = new THREE.Matrix4();
    for (const material of [this.lines, this.shade, this.dots.material]) material.color.set(color);
    this.lines.opacity = ready ? 0.9 : 0.35;
    this.marker.position.set(spot.x, y, spot.z);
    this.marker.rotation.x = -Math.atan(this.slope(spot.x, spot.z));
    this.edge.scale.setScalar(radius); this.fill.scale.setScalar(radius);
    for (const o of this.marker.children.slice(2)) o.scale.setScalar(1 + Math.sin(time * 6) * 0.07);
    for (let i = 0; i < DOTS; i++) {
      const t = (i + ((time / RUN) * DOTS) % 1) / DOTS, at = thrownAt({ x0: p.x, z0: p.z, x1: spot.x, z1: spot.z }, t), size = 0.055 * clamp((t - 0.05) * 12, 0, 1);
      this.dots.setMatrixAt(i, m.makeScale(size, size, size).setPosition(at.x, at.y + lerp(from, y, t), at.z));
    }
    this.dots.instanceMatrix.needsUpdate = true;
  }

  private fly(world: World, dt: number, effects: Effects): void {
    const present = new Set<number>();
    for (const t of world.thrown) {
      present.add(t.id);
      let o = this.flying.get(t.id);
      if (!o) { this.flying.set(t.id, (o = this.held[t.kind].clone())); o.visible = true; this.scene.add(o); }
      const at = thrownAt(t, Math.min(1, t.age / t.flight));
      // From one floor to another it may cross the gap between them.
      const y = at.y + lerp(this.floor(t.x0, t.z0), this.floor(t.x1, t.z1), Math.min(1, t.age / t.flight)), up = y - this.base(at.x, at.z);
      o.position.set(at.x, y, at.z);
      o.rotation.set(t.age * 11, t.id, t.age * 4);
      if (t.kind === 'molotov' && Math.random() < dt * 60) effects.tongue(at.x, up, at.z, 0.4);
      if (t.kind === 'ice' && Math.random() < dt * 40) effects.motes(at.x, up, at.z, 1, 0xcdeaff);
    }
    for (const [id, o] of this.flying) if (!present.has(id)) { this.scene.remove(o); this.flying.delete(id); }
  }

  private smoulder(p: Patch, r: number, time: number): void {
    let e = this.embers.get(p.id);
    if (!e) {
      this.embers.set(p.id, (e = new THREE.Mesh(this.plane, this.ember)));
      e.position.set(p.x, this.floor(p.x, p.z) + 0.04, p.z);
      e.rotation.x = -Math.atan(this.slope(p.x, p.z));
      this.scene.add(e);
    }
    e.position.x = p.x;
    e.scale.setScalar(r * (1.3 + Math.sin(time * 13 + p.id) * 0.03 + Math.sin(time * 31) * 0.02));
  }

  private burn(p: Patch, r: number, dt: number, effects: Effects): void {
    // As thick on a small fire as on a wide one.
    for (let due = dt * 34 * r * r; due > 0; due--) {
      if (Math.random() > due) break;
      const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r * 0.95, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      const up = this.floor(x, z) - this.base(x, z);
      if (up < -0.5) continue; // Over the edge of a floor.
      effects.tongue(x, up, z, 0.6 + (1 - d / (r + 0.01)) * 0.75 + Math.random() * 0.35);
    }
  }

  private freeze(p: Patch, r: number): void {
    let rink = this.rinks.get(p.id);
    if (!rink) {
      this.rinks.set(p.id, (rink = this.spare.pop() ?? this.rink()));
      rink.group.visible = true;
      rink.group.position.set(p.x, this.floor(p.x, p.z) + 0.03 + (p.id % 6) * 0.001, p.z);
      rink.group.rotation.set(-Math.atan(this.slope(p.x, p.z)), p.id * 2.4, 0);
    }
    rink.group.position.x = p.x;
    const { lasts, fades } = THROWABLES.ice.ground, melting = clamp((p.age - lasts) / fades, 0, 1), up = clamp(p.age * 7, 0, 1);
    rink.ice.scale.set(r, 1, r);
    rink.ice.material.opacity = 1 - melting ** 2;
    rink.spikes.scale.set(r, Math.max(0.001, up * (1 - melting) * (1 + Math.sin(up * Math.PI) * 0.35)), r);
  }

  private melt(r: Rink): void { r.group.visible = false; this.spare.push(r); }

  private rink(): Rink {
    const group = new THREE.Group(), { map, bump } = this.look;
    const ice = new THREE.Mesh(this.plane, new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2, roughness: 0.12, emissive: 0x2a5a78, emissiveMap: map, emissiveIntensity: 0.1, transparent: true, depthWrite: false }));
    const spikes = new THREE.Mesh(splinters() as THREE.BufferGeometry, new THREE.MeshStandardMaterial({ color: 0x9fd0ea, roughness: 0.12, emissive: 0x17506e, emissiveIntensity: 0.5, transparent: true, opacity: 0.82, flatShading: true }));
    ice.receiveShadow = true;
    ice.renderOrder = -1;
    group.add(ice, spikes);
    group.visible = false;
    this.scene.add(group);
    return { group, ice, spikes };
  }
}

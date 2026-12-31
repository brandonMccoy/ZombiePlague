import * as THREE from 'three';
import { softDisc } from '../assets/kit';
import { PUDDLE } from '../data/zombies';
import { clamp, lerp, makeRng } from '../sim/math';
import { puddleKind, puddleRadius, type Puddle } from '../sim/world';

/** Share of the picture's half width that the acid fills, so the drawn edge is where it stops hurting. */
const FILL = 0.88;
const WISPS = 5;
/** Enough light of its own to be seen in the dark. */
const GLOW = 0.45;

/** Smooth random hills, 0 to 1, repeating every `cells`. */
export function hills(rnd: () => number, cells: number): (x: number, y: number) => number {
  const grid = Float32Array.from({ length: cells * cells }, rnd), at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
  return (x, y) => {
    const X = x * cells, Y = y * cells, i = Math.floor(X), j = Math.floor(Y), u = (X - i) ** 2 * (3 - 2 * (X - i)), v = (Y - j) ** 2 * (3 - 2 * (Y - j));
    return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
  };
}

/** The same hills at every point of a picture, `size` points to each side, in rows. */
function land(rnd: () => number, cells: number, size: number): Float32Array {
  const grid = Float32Array.from({ length: cells * cells }, rnd), out = new Float32Array(size * size);
  const near = new Int32Array(size), next = new Int32Array(size), share = new Float64Array(size);
  for (let i = 0; i < size; i++) { const at = (i / size) * cells, k = Math.floor(at); near[i] = k; next[i] = (k + 1) % cells; share[i] = (at - k) ** 2 * (3 - 2 * (at - k)); }
  for (let j = 0, n = 0; j < size; j++) {
    const a = near[j] * cells, b = next[j] * cells, v = share[j];
    for (let i = 0; i < size; i++, n++) {
      const l = near[i], r = next[i], u = share[i], up = grid[a + l] + (grid[a + r] - grid[a + l]) * u, down = grid[b + l] + (grid[b + r] - grid[b + l]) * u;
      out[n] = up + (down - up) * v;
    }
  }
  return out;
}

/** Murky bile: a ragged pool with flung drops, scum where it is drying, and a surface that catches the light. */
function bile(): { map: THREE.Texture; bump: THREE.Texture } {
  const size = 512, rnd = makeRng(11), octaves = [4, 8, 16, 32, 64].map((cells) => land(rnd, cells, size));
  const fbm = (from: number) => {
    const out = new Float64Array(size * size), whole = 1 - 0.5 ** (octaves.length - from);
    octaves.slice(from).forEach((o, i) => { const share = 0.5 ** (i + 1) / whole; for (let n = 0; n < out.length; n++) out[n] += o[n] * share; });
    return out;
  };
  const rough = fbm(1), fine = fbm(2);
  const drops = Array.from({ length: 34 }, () => { const a = rnd() * 6.28, d = FILL + rnd() * 0.1; return [Math.cos(a) * d, Math.sin(a) * d, 0.008 + rnd() ** 2 * 0.03]; });
  const canvases = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = size; return c; });
  const [paint, height] = canvases.map((c) => c.getContext('2d')!.createImageData(size, size));
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = j * size + i, x = (i / size) * 2 - 1, y = (j / size) * 2 - 1, r = Math.hypot(x, y);
    // How far this spot lies inside the ragged edge.
    let inside = FILL + (rough[at] - 0.5) * 0.5 - r;
    // Below zero it makes no difference how far.
    if (r > FILL - 0.05) for (const [dx, dy, dr] of drops) { const far = (x - dx) ** 2 + (y - dy) ** 2; if (far < dr * dr) inside = Math.max(inside, dr - Math.sqrt(far)); }
    const cover = clamp(inside / 0.025, 0, 1) * clamp((1 - r) / 0.03, 0, 1), deep = clamp(inside / 0.3, 0, 1);
    const murk = rough[i * size + j], grain = fine[at];
    const scum = clamp((murk - 0.52) * 7, 0, 1) * clamp(grain * 2 - 0.5, 0, 1), rim = clamp(1 - inside / 0.07, 0, 1) * clamp(grain * 2.4 - 0.7, 0, 1);
    const light = 0.35 + murk * 0.6 + grain * 0.5, pale = Math.max(scum * 0.6, rim * 0.7), n = at * 4;
    paint.data[n] = lerp(30, 124, pale) * light; paint.data[n + 1] = lerp(44, 134, pale) * light; paint.data[n + 2] = lerp(6, 50, pale) * light;
    paint.data[n + 3] = 255 * cover * lerp(0.62, 0.93, deep);
    height.data[n] = height.data[n + 1] = height.data[n + 2] = 255 * clamp(deep * 0.3 + murk * 0.4 + pale * 0.3, 0, 1); height.data[n + 3] = 255;
  }
  const [map, bump] = [paint, height].map((data, i) => { canvases[i].getContext('2d')!.putImageData(data, 0, 0); return new THREE.CanvasTexture(canvases[i]); });
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}

interface Pool { group: THREE.Group; at?: number; liquid: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; wisps: THREE.Sprite[] }

/** Draws the puddles bloaters leave, each as wide as it is dangerous. */
export class Acid {
  private readonly pools = new Map<number, Pool>();
  private readonly spare: Pool[] = [];
  private readonly look = bile();
  private readonly plane = new THREE.PlaneGeometry(2 / FILL, 2 / FILL).rotateX(-Math.PI / 2);

  constructor(private readonly scene: THREE.Scene, private readonly floor: (x: number, z: number) => number, private readonly slope: (x: number, z: number) => number) {
    // Ready before play, so the first burst compiles nothing.
    for (let i = 0; i < 4; i++) this.spare.push(this.make());
  }

  clear(): void {
    for (const pool of this.pools.values()) this.retire(pool);
    this.pools.clear();
  }

  /** `bubble` is called now and then with a spot where the acid boils. */
  update(puddles: readonly Puddle[], time: number, dt: number, bubble: (x: number, z: number) => void): void {
    const present = new Set<number>();
    for (const p of puddles) {
      present.add(p.id);
      let pool = this.pools.get(p.id);
      if (!pool) {
        this.pools.set(p.id, (pool = this.spare.pop() ?? this.make()));
        pool.group.visible = true;
        pool.liquid.rotation.y = p.id * 2.4;
      }
      // Its ramp may have gone over to another floor.
      if (pool.at !== p.x) {
        pool.at = p.x;
        pool.group.position.set(p.x, this.floor(p.x, p.z) + 0.027 + (p.id % 6) * 0.001, p.z);
        pool.group.rotation.x = -Math.atan(this.slope(p.x, p.z));
      }
      const r = puddleRadius(p), { lasts, evaporates } = puddleKind(p), drying = clamp((p.age - lasts) / evaporates, 0, 1);
      pool.liquid.scale.set(r, 1, r);
      pool.liquid.material.opacity = 1 - drying ** 3 * 0.6;
      pool.liquid.material.emissiveIntensity = GLOW * (1 + Math.sin(time * 3 + p.id) * 0.2);
      pool.wisps.forEach((wisp, i) => {
        // Steam climbs from inside the edge, and thickens as the puddle boils away.
        const t = (time * 0.45 + i / WISPS + p.id * 0.37) % 1, a = i * 2.4 + p.id + Math.floor(time * 0.45 + i / WISPS + p.id * 0.37) * 1.9;
        wisp.position.set(Math.cos(a) * r * 0.6, 0.2 + t * 1.7, Math.sin(a) * r * 0.6);
        wisp.scale.setScalar((0.5 + t * 1.3) * (0.4 + (r / PUDDLE.radius) * 0.6));
        wisp.material.opacity = Math.sin(t * Math.PI) * (0.13 + Math.sin(drying * Math.PI) * 0.2);
      });
      if (Math.random() < dt * (p.trail ? 4 : 12)) {
        const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r * 0.9;
        bubble(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d);
      }
    }
    for (const [id, pool] of this.pools) {
      if (present.has(id)) continue;
      this.retire(pool);
      this.pools.delete(id);
    }
  }

  private retire(pool: Pool): void {
    pool.group.visible = false; pool.at = undefined;
    this.spare.push(pool);
  }

  private make(): Pool {
    const { map, bump } = this.look, group = new THREE.Group();
    const liquid = new THREE.Mesh(this.plane, new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: GLOW, bumpMap: bump, bumpScale: 3, roughness: 0.3, transparent: true, depthWrite: false }));
    liquid.receiveShadow = true;
    // Over blood, under everything else that is see-through.
    liquid.renderOrder = -1;
    const wisps = Array.from({ length: WISPS }, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: softDisc(), color: 0x7d8c58, transparent: true, opacity: 0, depthWrite: false })));
    group.add(liquid, ...wisps);
    group.visible = false;
    this.scene.add(group);
    return { group, liquid, wisps };
  }
}

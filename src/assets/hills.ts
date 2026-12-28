import { AREAS } from '../data/park';
import { AREAS as ZOO } from '../data/zoogear';
import * as THREE from 'three';
import type { LevelDef, Rect } from '../data/level';
import { clamp, type Rng } from '../sim/math';
import { hasModel, variants } from './models';
import { carpet, landOf, Stand, woodsStuff } from './woods';

/** The wooded hillsides around a town: every `wild` rectangle of a level. Trees and undergrowth are the ones of the forest, see woods.ts. */

/** Metres past the map that are drawn, as in ground.ts. */
const MARGIN = 12, FINE = 2, DEEP = 17;

interface Field { area: Rect; w: number; h: number; far: Float32Array }
const fields = new WeakMap<LevelDef, Field>();

/** How far it is from anywhere to the edge of the woods, measured once for each level. */
function field(level: LevelDef): Field {
  let f = fields.get(level);
  if (f) return f;
  const b = level.bounds, area = { x0: b.x0 - MARGIN, z0: b.z0 - MARGIN, x1: b.x1 + MARGIN, z1: b.z1 + MARGIN }, w = Math.ceil((area.x1 - area.x0) * FINE), h = Math.ceil((area.z1 - area.z0) * FINE);
  const wild = new Uint8Array(w * h);
  for (const r of level.wild ?? []) for (let j = Math.max(0, Math.round((r.z0 - area.z0) * FINE)); j < Math.min(h, Math.round((r.z1 - area.z0) * FINE)); j++) wild.fill(1, j * w + Math.max(0, Math.round((r.x0 - area.x0) * FINE)), j * w + Math.min(w, Math.round((r.x1 - area.x0) * FINE)));
  const measure = (of: number) => { // Two sweeps, each step a half metre or its diagonal.
    const d = new Float32Array(w * h).map((_, i) => (wild[i] === of ? 99 : 0)), a = 1 / FINE, c = a * Math.SQRT2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; if (i) d[k] = Math.min(d[k], d[k - 1] + a); if (j) { d[k] = Math.min(d[k], d[k - w] + a, i ? d[k - w - 1] + c : 99, i < w - 1 ? d[k - w + 1] + c : 99); } }
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const k = j * w + i; if (i < w - 1) d[k] = Math.min(d[k], d[k + 1] + a); if (j < h - 1) { d[k] = Math.min(d[k], d[k + w] + a, i < w - 1 ? d[k + w + 1] + c : 99, i ? d[k + w - 1] + c : 99); } }
    return d;
  };
  const into = measure(1), out = measure(0);
  fields.set(level, (f = { area, w, h, far: into.map((v, i) => (wild[i] ? v - 0.25 : 0.25 - out[i])) }));
  return f;
}

/** Metres into the woods. Below zero in the open. */
export function intoWild(level: LevelDef, x: number, z: number): number {
  const { area, w, h, far } = field(level), i = clamp((x - area.x0) * FINE - 0.5, 0, w - 1.001), j = clamp((z - area.z0) * FINE - 0.5, 0, h - 1.001), a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, k = b * w + a;
  return (far[k] * (1 - u) + far[k + 1] * u) * (1 - v) + (far[k + w] * (1 - u) + far[k + w + 1] * u) * v;
}
/** How much higher the hillside is than the ground beside it. */
const rise = (level: LevelDef, x: number, z: number) => {
  const t = clamp(intoWild(level, x, z) / 7, 0, 1);
  return t * t * (3 - 2 * t) * (0.95 + 0.3 * Math.sin(x * 0.41 + Math.sin(z * 0.27) * 2) + 0.2 * Math.sin(z * 0.63 - x * 0.19));
};

/** The slopes, for the ground's own material. */
export function slopes(level: LevelDef, base: number, material: THREE.Material): THREE.Mesh[] {
  const out = carpet(field(level).area, 1, (x, z) => base - 0.03 + rise(level, x, z), (x, z) => { const d = intoWild(level, x, z); return d > -0.6 && d < DEEP + 2; }, material);
  for (const { geometry: g } of out) g.setAttribute('zone', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(-2), 1));
  return out;
}

/** Trees, undergrowth, and weeds along every edge of what people once kept tidy. */
export function makeHills(level: LevelDef, rng: Rng, base: number): THREE.Object3D[] {
  if (!level.wild?.length || !hasModel('fir1')) return [];
  woodsStuff();
  const { area } = field(level), range = (a: number, b: number) => a + rng() * (b - a), pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)], some = (kind: string) => pick(variants(kind));
  const stand = new Stand((x, z) => base + rise(level, x, z)), into = (x: number, z: number) => intoWild(level, x, z);
  /** How tall something may be before the camera sees it in front of the way. */
  const room = (x: number, z: number) => { for (let d = 0.5; d < 11; d += 0.9) if (into(x, z - d) < -0.6 || into(x - 1.4, z - d) < -0.6 || into(x + 1.4, z - d) < -0.6) return (d + 1.6) * 1.25; return 20; };
  const wander = (step: number, visit: (x: number, z: number, d: number) => void) => {
    for (let gx = area.x0; gx < area.x1; gx += step) for (let gz = area.z0; gz < area.z1; gz += step) { const x = gx + rng() * step, z = gz + rng() * step, d = into(x, z); if (d < DEEP) visit(x, z, d); }
  };
  // Late autumn: more of it has turned than in the forest.
  const greens = [0xffffff, 0xe6ecd8, 0xd2dcc4, 0xf2e6c8, 0xc6d0bc], browned = [0xc89a5c, 0xa87a48, 0xb88c58, 0xd0a868], tint = (share: number) => (rng() < share ? pick(browned) : pick(greens));
  wander(2.6, (x, z, d) => {
    if (d < 1.3) return;
    const h = room(x, z), turn = rng() * 6.3;
    if (h > 9) { if (rng() < 0.24) stand.put('deadtree1', x, z, turn, range(0.8, 1.1)); else stand.put(pick(['fir1', 'fir2', 'fir3', 'pine1', 'pine2']), x, z, turn, range(0.8, 1.1), tint(0.12)); }
    else if (h > 5) { if (rng() < 0.3) stand.put('deadtree2', x, z, turn, range(0.8, 1.1)); else stand.put('sapling2', x, z, turn, 1, tint(0.2)); }
    else if (h > 3 && rng() < 0.7) stand.put('sapling1', x, z, turn, range(0.7, 1.05), tint(0.3));
  });
  wander(1.25, (x, z, d) => {
    if (d < 0.45 || d > 7) return;
    const edge = d < 2.6, luck = rng(), turn = rng() * 6.3;
    if (edge ? luck < 0.46 : luck < 0.14) stand.put(some('bush'), x, z, turn, range(0.75, 1.3), tint(0.45));
    else if (luck < 0.66) stand.put(some('fern'), x, z, turn, range(0.8, 1.35), tint(0.5));
    else if (luck < 0.7 && edge) stand.put(some('boulder'), x, z, turn, range(0.35, 0.7));
    else if (luck < 0.76) stand.put(some('rock'), x, z, turn, range(0.8, 1.5));
    else if (luck < 0.84) stand.put(some('deadwood'), x, z, turn, range(0.8, 1.3));
    else if (luck < 0.86) stand.put(some('stump'), x, z, turn, range(0.8, 1.2));
    else if (luck < 0.88 && d > 2.4) stand.put(some('log'), x, z, turn, 1);
    else stand.put('grass3', x, z, turn, range(1, 1.6), tint(0.5));
  });
  const straw = [0xb8b48a, 0xd8d0a0, 0xa0a078, 0xe0c890], built = (x: number, z: number) => level.buildings.some((b) => x > b.x0 - 0.1 && x < b.x1 + 0.1 && z > b.z0 - 0.1 && z < b.z1 + (b.look ? 1 : 0.1)), hard = (x: number, z: number, by: number) => [...level.roads, ...level.lots, ...level.sidewalks].some((r) => x > r.x0 - by && x < r.x1 + by && z > r.z0 - by && z < r.z1 + by);
  const indoors = (x: number, z: number) => (level.fair ? [AREAS.funhouse, AREAS.haunted] : level.zoo ? [ZOO.primates, ZOO.reptiles, ZOO.court, ZOO.yard, ZOO.tunnel, ZOO.landing, { x0: -15, z0: -15, x1: 15, z1: 15 }] : []).some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  const tuft = (x: number, z: number, size: number) => { if (into(x, z) < 1 && !hard(x, z, 0.25) && !built(x, z) && !indoors(x, z)) stand.put(pick(['grass2', 'grass3', 'grass3']), x, z, rng() * 6.3, size * range(0.7, 1.2), pick(straw)); };
  wander(0.7, (x, z, d) => { if (d > -2.4 && d < 0.8 && rng() < 0.75 + d * 0.25) tuft(x, z, 1); });
  // Yards nobody has mown, in patches, and weeds in the gravel.
  for (const r of level.parks) for (let i = 0; i < (r.x1 - r.x0) * (r.z1 - r.z0) * 1.5; i++) { const x = range(r.x0, r.x1), z = range(r.z0, r.z1); if (Math.sin(x * 0.52 + Math.sin(z * 0.37) * 2) + Math.sin(z * 0.61 - x * 0.2) > -0.5) tuft(x, z, 0.85); }
  for (const r of level.gravel ?? []) for (let i = 0; i < (r.x1 - r.x0) * (r.z1 - r.z0) * 0.35; i++) { const x = range(r.x0, r.x1), z = range(r.z0, r.z1); if (Math.sin(x * 0.4 + 1) + Math.sin(z * 0.45 + x * 0.1) > 0.7) tuft(x, z, 0.7); }
  for (const r of [...level.parks, ...level.lots.filter((l) => !l.plain), ...(level.gravel ?? []), ...level.buildings]) for (let i = 0; i < ((r.x1 - r.x0) + (r.z1 - r.z0)) * 3; i++) {
    const across = rng() < (r.x1 - r.x0) / (r.x1 - r.x0 + r.z1 - r.z0), x = across ? range(r.x0, r.x1) : rng() < 0.5 ? r.x0 : r.x1, z = across ? (rng() < 0.5 ? r.z0 : r.z1) : range(r.z0, r.z1);
    tuft(x + range(-0.35, 0.35), z + range(-0.35, 0.35), 0.75);
  }
  landOf(area, FINE, (x, z) => -into(x, z));
  return stand.build();
}

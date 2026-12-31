import * as THREE from 'three';
import { AREAS as ZOO_AREAS } from '../data/zoogear';
import { denFloor } from './zoo';
import { inRiver, RIVER } from '../data/docksgear';
import { AREAS, BIG_TOP, CAROUSEL, SWINGS } from '../data/park';
import { around, heightAt, within, type FloorPaint, type LevelDef, type Rect, type Road } from '../data/level';
import { slopes } from './hills';
import { creekAt, groundIn, insideWoods } from '../data/woods';
import type { Rng } from '../sim/math';
import { sewerHeight } from '../data/sewerfloor';
import { hasModels } from './models';
import { LAST, layerOf, makeSurface, sheets, tileSize, type Surface } from './surface';
import { clouds } from '../view/post';
import { clamp, rad } from '../sim/math';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PX = 20; // pixels per metre, without the Blender files
const MARGIN = 12; // metres drawn past the playable area, so the fog has something to cover

export const makeGround = (level: LevelDef, rng: Rng): THREE.Object3D => (level.woods ? plainWoods(level) : hasModels ? texturedGround(level, rng) : paintedGround(level, rng));

/** Lines between the bays of the parking lots. The largest have a double row down the middle as well. An alley has none. */
function bays(level: LevelDef): { x: number; z: number; w: number; d: number }[] {
  return level.lots.filter((r) => !r.plain && r.z1 - r.z0 > 10).flatMap((r) => {
    const mid = (r.z0 + r.z1) / 2, large = r.z1 - r.z0 > 40, out = large ? [{ x: r.x0 + 5.7, z: mid, w: Math.floor((r.x1 - r.x0 - 11.4) / 3.2) * 3.2, d: 0 }] : [];
    for (let x = r.x0 + 2.5; x < r.x1; x += 3.2) {
      out.push({ x, z: r.z0 + 2.5, w: 0, d: 5 }, { x, z: r.z1 - 8.5, w: 0, d: 5 });
      if (large && x > r.x0 + 5 && x < r.x1 - 5) out.push({ x, z: mid - 5, w: 0, d: 10 });
    }
    return out;
  });
}

/** How far everything beside the road stands above it, metres. */
export const KERB = hasModels ? 0.13 : 0;
/** Metres inside the nearest road. Below zero beside it. */
const intoRoad = (level: LevelDef, x: number, z: number) => Math.max(...level.roads.map((r) => Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z)));
/** The same for streets with a kerb. The others lie as high as the ground beside them. */
const intoStreet = (level: LevelDef, x: number, z: number) => { let best = -Infinity; for (const r of level.roads) if (!r.kind) best = Math.max(best, Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z)); return best; };
/** Height of the street, floor or ramp under a spot. Feet ride over a kerb instead of jumping. */
export const groundAt = (level: LevelDef, x: number, z: number): number => level.boss && x > level.boss.x - 1 && Math.abs(z - level.boss.z) < 9.6 ? 0 : level.sewer ? sewerHeight(level.sewer, x, z) : level.woods ? groundIn(level.woods, x, z) : level.zoo && Math.hypot(x, z) < 14.6 ? denFloor(x, z, KERB) : heightAt(level, x, z) ?? KERB * clamp(0.5 - intoStreet(level, x, z) / 0.36, 0, 1);

/** Where the ground is cut along the river. */
const SHORES: Rect[] = [...RIVER, { x0: -500, z0: 40, x1: 500, z1: 500 }, { x0: 26, z0: -500, x1: 500, z1: -50 }];
/** The bank on which the river throws whatever it carries, down into the water to the south and the east. */
function mudBank(material: THREE.Material): THREE.Mesh {
  const x0 = -92, z0 = 8, nx = 80, nz = 56, step = 0.8, g = new THREE.PlaneGeometry(nx * step, nz * step, nx, nz).rotateX(-Math.PI / 2).translate(x0 + (nx * step) / 2, 0, z0 + (nz * step) / 2), p = g.getAttribute('position'), keep: number[] = [], out = (x: number, z: number) => Math.max(x + 34, z - 40);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = out(x, z) + 0.45 * Math.sin(x * 0.8 + z * 0.5) + 0.3 * Math.sin(x * 1.9 - z * 1.3), t = clamp((d + 0.6) / 6.5, 0, 1); p.setY(i, KERB - 0.03 - 3.2 * t * t * (2.2 - 1.2 * t) - (out(x, z) < 0 ? 0.05 : 0) + (t > 0.05 ? 0.07 * Math.sin(x * 2.3) * Math.sin(z * 2.9) : 0)); }
  const at = g.getIndex()!; for (let i = 0; i < at.count; i += 3) { let near = false; for (let k = 0; k < 3; k++) near ||= out(p.getX(at.getX(i + k)), p.getZ(at.getX(i + k))) > -0.3; if (near) keep.push(at.getX(i), at.getX(i + 1), at.getX(i + 2)); }
  g.setIndex(keep); g.computeVertexNormals(); g.setAttribute('zone', new THREE.BufferAttribute(new Float32Array(p.count).fill(-1), 1));
  const o = new THREE.Mesh(g, material); o.receiveShadow = true; return o;
}

/** Pixels per metre of the picture that says where road paint and repairs are. */
const PLAN = 14;

/** Scanned asphalt, paving, grass and mud, mixed for each pixel, wet from the rain. */
function texturedGround(level: LevelDef, rng: Rng): THREE.Object3D {
  const { x0, z0, x1, z1 } = level.bounds, left = x0 - MARGIN, top = z0 - MARGIN, w = x1 - x0 + MARGIN * 2, h = z1 - z0 + MARGIN * 2;
  const range = (a: number, b: number) => a + rng() * (b - a), group = new THREE.Group();
  const inside = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

  // Cut along every edge there is, so each piece is one kind of ground.
  const decks = level.storeys?.decks ?? [], ramps = level.storeys?.ramps ?? [], all = [...level.roads, ...level.sidewalks, ...level.lots, ...level.parks, ...(level.gravel ?? []), ...(level.wild ?? []), ...decks, ...(level.docks ? SHORES : [])], streets = level.roads.filter((r) => !r.kind), rural = level.roads.filter((r) => r.kind);
  const cuts = (from: number, to: number, list: number[]) => [...new Set([from, to, ...list.filter((v) => v > from && v < to)])].sort((a, b) => a - b);
  const xs = cuts(left, left + w, all.flatMap((r) => [r.x0, r.x1])), zs = cuts(top, top + h, all.flatMap((r) => [r.z0, r.z1]));
  const pieces: THREE.BufferGeometry[] = [];
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const x = (xs[i] + xs[i - 1]) / 2, z = (zs[j] + zs[j - 1]) / 2, is = (list: Rect[]) => list.some((r) => inside(r, x, z));
    if (is(decks) || (level.docks && inRiver(x, z))) continue;
    // 0 is asphalt, 1 paving, 2 grass, 3 anything else. Below, 4 is a floor under a roof, 5 one under the sky, 6 a ramp. -1 is gravel and -2 a wooded hillside.
    const road = is(level.roads), zone = road || is(level.lots) ? 0 : is(level.sidewalks) ? 1 : is(level.parks) ? 2 : is(level.gravel ?? []) ? -1 : is(level.wild ?? []) ? -2 : level.wild && !level.sidewalks.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) ? 2 : 3;
    const g = new THREE.PlaneGeometry(xs[i] - xs[i - 1], zs[j] - zs[j - 1]).rotateX(-Math.PI / 2).translate(x, is(streets) ? 0 : KERB, z);
    g.setAttribute('zone', new THREE.BufferAttribute(new Float32Array(4).fill(zone), 1));
    pieces.push(g);
  }
  const lay = (r: Rect, zone: number, north: number, south: number) => {
    const deep = r.z1 - r.z0, g = new THREE.PlaneGeometry(r.x1 - r.x0, deep).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2), at = g.getAttribute('position');
    for (let i = 0; i < 4; i++) at.setY(i, at.getZ(i) < r.z0 + deep / 2 ? north : south);
    g.computeVertexNormals();
    g.setAttribute('zone', new THREE.BufferAttribute(new Float32Array(4).fill(zone), 1));
    pieces.push(g);
  };
  // The ramp from below comes up through an opening.
  for (const d of decks) for (const r of around(d, ramps.find((o) => o.copy < 0 && within(d, o.x0, o.z0)))) lay(r, d.open ? 5 : 4, d.y, d.y);
  for (const r of ramps) lay(r, 6, r.y0, r.y1);
  // A country road lies as high as its verges, and comes down to a street that has a kerb.
  for (const r of rural) for (const o of streets) {
    const a = Math.max(r.x0, o.x0), b = Math.min(r.x1, o.x1);
    if (b - a < 0.5) continue;
    if (r.z0 < o.z0 && r.z1 > o.z0 - 0.1) lay({ x0: a, x1: b, z0: o.z0, z1: o.z0 + 0.9 }, 0, KERB, 0.003);
    if (r.z1 > o.z1 && r.z0 < o.z1 + 0.1) lay({ x0: a, x1: b, z0: o.z1 - 0.9, z1: o.z1 }, 0, 0.003, KERB);
  }
  const plan = roadPlan(level, rng, left, top, w, h);
  const kinds = new Set<number>(), surface = groundMaterial(plan, new THREE.Vector4(left, top, w, h), rural.length && streets.length ? streets : level.roads, rural, level.storeys?.pitch, level.fair, level.zoo, level.rink, kinds), ground = new THREE.Mesh(mergeGeometries(pieces), surface);
  if (level.wild?.length) for (const o of slopes(level, KERB, surface)) { o.renderOrder = LAST.ground; group.add(o); }
  if (level.docks) group.add(mudBank(surface));
  for (const { geometry: g } of [ground, ...group.children] as THREE.Mesh[]) for (const zone of new Set((g.getAttribute('zone') as THREE.BufferAttribute).array)) kinds.add(zone);
  ground.userData.own = plan; // Goes away with the street.
  ground.receiveShadow = true;
  ground.renderOrder = LAST.ground;
  group.add(ground);

  // Kerb stones, no two set quite alike.
  const stones: THREE.BufferGeometry[] = [];
  for (const r of streets) {
    const along = r.x1 - r.x0 > r.z1 - r.z0;
    for (const side of [-1, 1]) {
      const edge = along ? (side < 0 ? r.z0 : r.z1) : side < 0 ? r.x0 : r.x1, from = along ? r.x0 : r.z0, to = along ? r.x1 : r.z1;
      for (let a = from; a < to; a += 1) {
        const x = along ? a + 0.5 : edge + side * 0.09, z = along ? edge + side * 0.09 : a + 0.5;
        if (intoRoad(level, x, z) > -0.05) continue;
        const g = stone(rng() < 0.12 ? range(0.7, 0.9) : 0.985, KERB + 0.1, 0.18, range(0.02, 0.05));
        g.rotateY((along ? 0 : Math.PI / 2) + (side < 0 ? Math.PI : 0) + range(-0.012, 0.012)).rotateX(range(-0.02, 0.02));
        dress(g, 'concrete', [0x6d6860, 0x7a756b, 0x5c5850, 0x6b665f][Math.floor(rng() * 4)], range(0, 9));
        stones.push(g.translate(x, KERB / 2 - 0.045 + range(-0.012, 0.004), z));
      }
    }
  }
  const loose = [...inTiles(stones, makeSurface(), true), ...litter(level, rng)];
  if (loose.length) group.add(...loose);
  return group;
}

/** Metres. */
const TILE = 40;
/** Joins shapes that lie near each other, so whatever is off screen costs nothing. */
function inTiles(pieces: THREE.BufferGeometry[], material: THREE.Material, castShadow = false): THREE.Mesh[] {
  const tiles = new Map<string, THREE.BufferGeometry[]>();
  for (const g of pieces) {
    const p = g.getAttribute('position'), key = `${Math.floor(p.getX(0) / TILE)},${Math.floor(p.getZ(0) / TILE)}`;
    const tile = tiles.get(key);
    if (tile) tile.push(g); else tiles.set(key, [g]);
  }
  return [...tiles.values()].map((list) => {
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.castShadow = castShadow; mesh.receiveShadow = true;
    return mesh;
  });
}

/** A block with its upper edges knocked off. Its front faces -z. */
function stone(w: number, h: number, d: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 1, 2, 1).toNonIndexed(), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getY(i)) < 0.001) p.setY(i, h / 2 - bevel);
    else if (p.getY(i) > 0) { p.setZ(i, p.getZ(i) * (1 - bevel / d)); p.setX(i, p.getX(i) * (1 - bevel / w / 2)); }
  }
  g.computeVertexNormals();
  g.setIndex([...Array(p.count).keys()]);
  return g;
}

/** Colour, texture and layer for a shape made here. */
function dress(g: THREE.BufferGeometry, surface: Surface, color: number, shift = 0): void {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(p.count * 2), rgb = new Float32Array(p.count * 3), c = new THREE.Color(color), size = tileSize(surface);
  for (let i = 0; i < p.count; i++) {
    const up = Math.abs(n.getY(i)) > 0.6, side = Math.abs(n.getX(i)) > 0.6;
    uv[i * 2] = ((side ? p.getZ(i) : p.getX(i)) + shift) / size; uv[i * 2 + 1] = ((up ? p.getZ(i) : p.getY(i)) + shift * 0.7) / size;
    c.toArray(rgb, i * 3);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(p.count).fill(layerOf(surface)), 1));
}

/** Dead leaves and paper, curled so that they catch the light, thickest in the gutters and along the walls. */
function litter(level: LevelDef, rng: Rng): THREE.Mesh[] {
  const range = (a: number, b: number) => a + rng() * (b - a), pieces: THREE.BufferGeometry[] = [];
  const drop = (x: number, z: number, paper: boolean) => {
    const w = paper ? range(0.1, 0.21) : range(0.05, 0.11), d = paper ? w * 1.35 : w * range(0.5, 0.8), g = new THREE.PlaneGeometry(w, d, 2, 1).rotateX(-Math.PI / 2), p = g.getAttribute('position'), curl = range(0.02, 0.35) * w;
    for (let i = 0; i < p.count; i++) {
      const edge = Math.abs(p.getX(i)) > 0.001;
      if (edge) p.setY(i, curl * range(0.4, 1));
      // Leaves end in points.
      if (edge && !paper) p.setZ(i, p.getZ(i) * 0.15);
      if (paper) p.setXYZ(i, p.getX(i) + range(-0.02, 0.02), p.getY(i), p.getZ(i) + range(-0.02, 0.02));
    }
    g.computeVertexNormals();
    dress(g, paper ? 'plain' : 'leather', paper ? [0x6f6a5e, 0x57534a, 0x7d776a][Math.floor(rng() * 3)] : [0x3a2412, 0x4a3216, 0x2c1e12, 0x54401c, 0x3b2a18][Math.floor(rng() * 5)], range(0, 9));
    pieces.push(g.rotateY(range(0, 6.28)).translate(x, groundAt(level, x, z) + 0.008, z));
  };
  const spot = (r: Rect) => [range(r.x0, r.x1), range(r.z0, r.z1)] as const, places = [...level.sidewalks, ...level.roads, ...(level.storeys?.decks ?? [])], some = places.length;
  for (let i = 0; i < some * 10; i++) {
    // Drifts, blown together.
    const r = places[i % some], [x, z] = spot(r), n = range(8, 40), long = range(0.4, 2.2), a = r.x1 - r.x0 > r.z1 - r.z0 ? 0 : Math.PI / 2;
    for (let k = 0; k < n; k++) { const u = (rng() + rng() - 1) * long, v = (rng() + rng() - 1) * 0.35; drop(x + Math.cos(a) * u - Math.sin(a) * v, z + Math.sin(a) * u + Math.cos(a) * v, false); }
  }
  for (const r of level.roads) for (const side of [-1, 1]) for (let i = 0; i < 420; i++) {
    const along = r.x1 - r.x0 > r.z1 - r.z0, out = side * (0.06 + rng() ** 2 * 0.7);
    const x = along ? range(r.x0, r.x1) : (side < 0 ? r.x0 : r.x1) - out, z = along ? (side < 0 ? r.z0 : r.z1) - out : range(r.z0, r.z1);
    if (Math.abs(intoRoad(level, x, z)) < 0.9) drop(x, z, false);
  }
  for (const r of level.parks) for (let i = 0; i < 700; i++) { const [x, z] = spot(r); drop(x, z, false); }
  for (let i = 0; i < some * 150; i++) { const [x, z] = spot(places[i % some]); drop(x, z, i % 9 === 0); }
  const material = makeSurface();
  material.side = THREE.DoubleSide;
  return inTiles(pieces, material);
}

/** Red: white paint. Green: yellow paint. Blue: patches of newer asphalt. */
function roadPlan(level: LevelDef, rng: Rng, left: number, top: number, w: number, h: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = w * PLAN; c.height = h * PLAN;
  const g = c.getContext('2d')!, range = (a: number, b: number) => a + rng() * (b - a);
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.scale(PLAN, PLAN); g.translate(-left, -top);
  g.globalCompositeOperation = 'lighter';
  const [main, cross] = level.roads;
  g.fillStyle = '#00f';
  for (let i = 0; i < level.roads.length * 13; i++) { const r = level.roads[i % level.roads.length]; g.fillRect(range(r.x0, r.x1), range(r.z0, r.z1), range(0.8, 3.6), range(0.7, 2.4)); }
  for (const r of level.roads) if (r.kind) paintRural(level, r, g, range);
  if (level.roads.length === 2) crossroads(); else paintGrid(level, g, range);
  for (const b of bays(level)) g.fillRect(b.x, b.z, b.w || 0.12, b.d || 0.12);
  for (const d of level.storeys?.decks ?? []) for (const p of d.paint) paintFloor(g, p);
  if (level.fair) paintFair(g);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.NoColorSpace;
  map.anisotropy = 8;
  map.flipY = false;
  return map;

  function crossroads(): void {
  // Trenches where pipes were laid.
  for (const x of [-52, -23, 19, 38]) g.fillRect(x, main.z0, 0.9, main.z1 - main.z0);
  for (const z of [-20, 21]) g.fillRect(cross.x0, z, cross.x1 - cross.x0, 0.9);
  g.fillStyle = '#0f0';
  for (const o of [-0.17, 0.07]) {
    g.fillRect(main.x0, o, cross.x0 - 4.6 - main.x0, 0.11); g.fillRect(cross.x1 + 4.6, o, main.x1 - cross.x1 - 4.6, 0.11);
    g.fillRect(o, cross.z0, 0.11, main.z0 - 4.6 - cross.z0); g.fillRect(o, main.z1 + 4.6, 0.11, cross.z1 - main.z1 - 4.6);
  }
  g.fillStyle = '#f00';
  // Lanes for parking, crossings and stop lines.
  for (const z of [main.z0 + 2.3, main.z1 - 2.4]) for (let x = main.x0; x < main.x1; x += 6) if (Math.abs(x + 3) > 14) { g.fillRect(x, z, 0.1, z < 0 ? -2.2 : 2.2); g.fillRect(x - 0.45, z, 1, 0.1); }
  for (let z = main.z0 + 0.5; z < main.z1 - 0.4; z += 1.1) for (const x of [cross.x0 - 3.6, cross.x1 + 1.2]) g.fillRect(x, z, 2.4, 0.5);
  for (let x = cross.x0 + 0.5; x < cross.x1 - 0.4; x += 1.1) for (const z of [main.z0 - 3.6, main.z1 + 1.2]) g.fillRect(x, z, 0.5, 2.4);
  g.fillRect(cross.x0 - 4.3, 0.3, 0.35, main.z1 - 0.5); g.fillRect(cross.x1 + 4, main.z0 + 0.2, 0.35, -main.z0 - 0.5);
  g.fillRect(cross.x0 + 0.2, main.z0 - 4.3, -cross.x0 - 0.5, 0.35); g.fillRect(0.3, main.z1 + 4, cross.x1 - 0.5, 0.35);
  }
}

/** Stars, rings and big friendly words on the ways of the amusement park. */
function paintFair(g: CanvasRenderingContext2D): void {
  const { gate, midway, promenade, approach } = AREAS;
  const star = (x: number, z: number, r: number, color: string, turn = 0) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < 10; i++) { const a = turn + (i / 10) * Math.PI * 2, k = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.sin(a) * k, z - Math.cos(a) * k); } g.fill(); };
  const ring = (x: number, z: number, r: number, wide: number, color: string, from = 0, to = 7) => { g.strokeStyle = color; g.lineWidth = wide; g.beginPath(); g.arc(x, z, r, from, to); g.stroke(); };
  const word = (text: string, x: number, z: number, size: number, color: string) => { g.fillStyle = color; g.font = `800 ${size}px "Rockwell Extra Bold", "Rockwell", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, z); };
  // One great star behind the gate, in a ring of small ones.
  star(0, -13, 4.2, '#f00'); ring(0, -13, 6.2, 0.35, '#00f'); ring(0, -13, 7, 0.16, '#0f0'); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; star(Math.sin(a) * 8, -13 + Math.cos(a) * 8, 0.6, i % 2 ? '#0f0' : '#00f', a); }
  word('HAVE FUN', 0, gate.z0 + 3.4, 1.7, '#0f0');
  for (let x = midway.x0 + 26, i = 0; x < midway.x1 - 4; x += 9, i++) star(x, -39 + (i % 2 ? 1.6 : -1.6), i % 3 ? 1 : 1.7, ['#f00', '#0f0', '#00f'][i % 3], i);
  for (const z of [midway.z0 + 3.6, midway.z1 - 3.6]) for (let x = midway.x0 + 1; x < midway.x1 - 2; x += 1.6) { g.fillStyle = Math.round(x / 1.6) % 2 ? '#00f' : '#f00'; g.fillRect(x, z - 0.1, 1.1, 0.2); }
  // Rays that lead to the carousel.
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; g.fillStyle = i % 2 ? '#00f' : '#f00'; g.beginPath(); g.moveTo(CAROUSEL.x + Math.cos(a) * 6.6, CAROUSEL.z + Math.sin(a) * 6.6); g.lineTo(CAROUSEL.x + Math.cos(a - 0.05) * 9.4, CAROUSEL.z + Math.sin(a - 0.05) * 9.4); g.lineTo(CAROUSEL.x + Math.cos(a + 0.05) * 9.4, CAROUSEL.z + Math.sin(a + 0.05) * 9.4); g.fill(); }
  ring(CAROUSEL.x, CAROUSEL.z, 9.8, 0.2, '#0f0'); ring(SWINGS.x, SWINGS.z, SWINGS.outer + 0.5, 0.22, '#0f0'); ring(SWINGS.x, SWINGS.z, SWINGS.outer + 0.95, 0.12, '#f00');
  for (let x = promenade.x0 + 6, i = 0; x < 100; x += 8, i++) star(x, -158 + (i % 2 ? 2.4 : -2.4), i % 4 ? 0.9 : 1.6, ['#0f0', '#f00', '#00f'][i % 3], i * 0.7);
  // Arrows and the last invitation.
  const mid = (approach.x0 + approach.x1) / 2; for (let z = approach.z1 - 2; z > approach.z0 + 8; z -= 6) { g.fillStyle = '#0f0'; g.beginPath(); g.moveTo(mid, z - 1.8); g.lineTo(mid + 1.7, z); g.lineTo(mid + 0.6, z); g.lineTo(mid + 0.6, z + 1.5); g.lineTo(mid - 0.6, z + 1.5); g.lineTo(mid - 0.6, z); g.lineTo(mid - 1.7, z); g.fill(); }
  word('FRONT ROW', mid, approach.z0 + 5.4, 2, '#f00');
}

/** Lines, arrows and words on the floor of a garage. */
function paintFloor(g: CanvasRenderingContext2D, p: FloorPaint): void {
  g.save();
  g.translate(p.x, p.z);
  g.rotate(-rad(p.turn ?? 0));
  g.fillStyle = p.tone === 'white' ? '#f00' : '#0f0';
  if ('word' in p) {
    g.font = `700 ${p.size}px "Bahnschrift", "DIN Condensed", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(p.word, 0, 0);
  } else g.fillRect(-p.w / 2, -p.d / 2, p.w, p.d);
  g.restore();
}

/** The same paint for any number of streets: centre lines and parking lanes between the crossroads, crossings and stop lines at them. */
function paintGrid(level: LevelDef, g: CanvasRenderingContext2D, range: (a: number, b: number) => number): void {
  for (const r of level.roads) {
    if (r.kind) continue;
    const flat = r.x1 - r.x0 > r.z1 - r.z0, from = flat ? r.x0 : r.z0, to = flat ? r.x1 : r.z1, near = flat ? r.z0 : r.x0, far = flat ? r.z1 : r.x1, mid = (near + far) / 2;
    /** `a` runs along the street and `c` across it. */
    const rect = (a: number, c: number, long: number, wide: number) => (flat ? g.fillRect(a, c, long, wide) : g.fillRect(c, a, wide, long));
    const meets = level.roads.filter((o) => (o.x1 - o.x0 > o.z1 - o.z0) !== flat && o.x0 < r.x1 && o.x1 > r.x0 && o.z0 < r.z1 && o.z1 > r.z0)
      .map((o) => (flat ? [o.x0, o.x1] : [o.z0, o.z1])).sort((a, b) => a[0] - b[0]);
    const ends = [from, ...meets.flatMap(([a, b]) => [a - 4.6, b + 4.6]), to];
    for (let i = 0; i < ends.length; i += 2) {
      const a = ends[i], b = ends[i + 1];
      if (b - a < 1) continue;
      g.fillStyle = '#00f'; rect(range(a, b - 0.9), near, 0.9, far - near); // A trench where pipes were laid.
      g.fillStyle = '#0f0'; for (const o of [-0.17, 0.07]) rect(a, mid + o, b - a, 0.11);
      g.fillStyle = '#f00';
      for (let x = a + 1.5; x < b - 1; x += 6) for (const [c, wide] of [[near, 2.2], [far - 2.2, 2.2]]) { rect(x, c, 0.1, wide); rect(x - 0.45, c === near ? near + 2.2 : far - 2.3, 1, 0.1); }
    }
    g.fillStyle = '#f00';
    for (const [a, b] of meets) {
      for (let c = near + 0.5; c < far - 0.4; c += 1.1) for (const at of [a - 3.6, b + 1.2]) rect(at, c, 2.4, 0.5);
      // Drivers keep right.
      rect(a - 4.3, flat ? mid + 0.3 : near + 0.2, 0.35, mid - near - 0.5); rect(b + 4, flat ? near + 0.2 : mid + 0.3, 0.35, mid - near - 0.5);
    }
  }
}

/** Out of town: a highway keeps its lanes, and a country road little more than a trace of its middle line. */
function paintRural(level: LevelDef, r: Road, g: CanvasRenderingContext2D, range: (a: number, b: number) => number): void {
  const flat = r.x1 - r.x0 > r.z1 - r.z0, from = flat ? r.x0 : r.z0, to = flat ? r.x1 : r.z1, near = flat ? r.z0 : r.x0, far = flat ? r.z1 : r.x1, mid = (near + far) / 2;
  const rect = (a: number, c: number, long: number, wide: number) => (flat ? g.fillRect(a, c, long, wide) : g.fillRect(c, a, wide, long));
  const free = (a: number, side: number) => !level.roads.some((o) => o !== r && a > (flat ? o.x0 : o.z0) - 2 && a < (flat ? o.x1 : o.z1) + 2 && side > (flat ? o.z0 : o.x0) - 0.6 && side < (flat ? o.z1 : o.x1) + 0.6);
  if (r.kind === 'highway') {
    for (let a = from; a < to; a += 1) { g.fillStyle = '#f00'; if (free(a, far)) rect(a, far - 0.55, 1, 0.14); g.fillStyle = '#0f0'; if (free(a, near)) rect(a, near + 0.4, 1, 0.14); }
    g.fillStyle = '#f00'; for (let a = from; a < to; a += 10) for (const o of [-2.8, 2.8]) rect(a, mid + o - 0.07, 4, 0.14);
    return;
  }
  for (let a = from; a < to; a += 1.5) if (free(a, mid) && range(0, 1) > 0.25) { g.fillStyle = `rgb(0,${Math.round(range(95, 165))},0)`; rect(a, mid - 0.06, 1.5, 0.12); }
  // Filled holes, one beside the other.
  g.fillStyle = '#00f'; for (let i = 0; i < (to - from) * 0.45; i++) rect(range(from, to), range(near + 0.2, far - 1.4), range(0.5, 2.2), range(0.4, 1.3));
}

/** A hole in the street: its middle in the world, and half its width and depth. See PIT in src/data/station.ts for the shape of its edge. */
export const groundPit = { value: new THREE.Vector4(0, 0, 0, 0) };

/** How far the sand of the big top reaches, in metres from its middle. */
const SAND = 26.2;
/** What lies on the floors of the zoo. Each house has its own. */
const ZOO_FLOORS = (inside: (r: Rect) => string) => `bool indoors = true;
        if (${inside(ZOO_AREAS.primates)}) {
          // Glazed tiles, green and cream once, with dirt in every joint and mud where animals run.
          vec2 tile = w / 0.6, edge = abs(fract(tile) - 0.5); float dark = step(0.5, fract((floor(tile.x) + floor(tile.y)) * 0.5));
          lay(2, w, 3.0, 0.4, mix(vec3(0.15, 0.145, 0.11), vec3(0.05, 0.075, 0.055), dark), 1.0);
          ink *= 1.0 - 0.65 * smoothstep(0.47, 0.485, max(edge.x, edge.y)); ink *= mix(1.0, 0.4, smoothstep(0.4, 0.75, near.g * 0.55 + mid.b * 0.5));
          lay(28, w, 3.0, 0.2, vec3(0.055, 0.04, 0.024), smoothstep(0.52, 0.62, mid.g * 0.7 + near.r * 0.35)); lay(19, w, 2.2, 0.5, vec3(0.08, 0.055, 0.02), smoothstep(0.7, 0.78, mid.r * 0.75 + near.b * 0.35));
          ink = mix(ink, vec3(0.03, 0.004, 0.003), smoothstep(0.7, 0.74, mid.b * 0.7 + near.g * 0.35) * 0.8); rise.b *= 0.7;
        } else if (${inside(ZOO_AREAS.reptiles)}) {
          // Stone slabs, black with damp, sand blown over them out of broken cases.
          lay(16, w, 3.6, 0.0, vec3(0.085, 0.062, 0.044), 1.0); lay(17, w, 3.0, 0.7, vec3(0.07, 0.052, 0.038), smoothstep(0.5, 0.6, mid.g + (near.r - 0.5) * 0.2));
          ink *= mix(1.0, 0.35, smoothstep(0.4, 0.72, near.g * 0.55 + mid.r * 0.5)); lay(28, w, 2.0, 0.6, vec3(0.13, 0.085, 0.045), smoothstep(0.55, 0.66, mid.b * 0.7 + near.b * 0.35)); indoors = false;
        } else if ((vAt.x > ${ZOO_AREAS.landing.x0}.0 && vAt.x < ${ZOO_AREAS.landing.x1}.0 && vAt.y > ${ZOO_AREAS.landing.z0}.0 && vAt.y < ${ZOO_AREAS.landing.z1}.0 + (mid.r - 0.5) * 8.0 + (near.g - 0.5) * 3.0) || ${inside(ZOO_AREAS.ramp)}) {
          // Painted to look like ice, and now frost lies on it as well.
          lay(2, w, 3.0, 0.9, vec3(0.17, 0.205, 0.22), 1.0); lay(30, w, 4.2, 0.3, vec3(0.13, 0.17, 0.19), smoothstep(0.45, 0.6, mid.r + (near.g - 0.5) * 0.25));
          ink = mix(ink, vec3(0.3, 0.34, 0.37), smoothstep(0.5, 0.66, mid.g * 0.65 + near.b * 0.4) * 0.8); ink *= mix(1.0, 0.6, smoothstep(0.5, 0.75, near.r * 0.55 + mid.b * 0.5)); rise.b *= 0.5;
        } else { indoors = false; }
        if (indoors) {} else if (vZone > -1.5 && vZone < -0.5) {
          // The savanna: baked earth, short yellow grass, bare where hooves have worn it.
          spread(28, w, 3.0, vec3(0.13, 0.088, 0.048), 1.0, mid.r); lay(18, w, 3.0, 0.2, vec3(0.15, 0.115, 0.045), smoothstep(0.42, 0.56, mid.b * 0.7 + near.r * 0.35)); lay(28, w, 1.7, 0.5, vec3(0.085, 0.06, 0.036), smoothstep(0.56, 0.68, mid.g * 0.7 + near.g * 0.35));
        } else if (vZone > -0.5 && vZone < 0.5) {
          // Paths of coloured concrete, stamped to look like cracked mud.
          lay(2, w, 3.0, 0.4, vec3(0.115, 0.098, 0.078), 1.0); lay(30, w, 4.2, 0.9, vec3(0.095, 0.078, 0.06), smoothstep(0.42, 0.55, mid.r + (near.g - 0.5) * 0.25)); ink *= mix(1.0, 0.42, smoothstep(0.42, 0.78, near.r * 0.55 + mid.b * 0.5)); lay(19, w, 2.2, 0.5, vec3(0.07, 0.045, 0.022), smoothstep(0.58, 0.7, mid.g * 0.75 + near.b * 0.35));
        } else `;
/** Whether the point `w` of the shader is in this place. */
const inside = (r: Rect) => `w.x > ${r.x0.toFixed(1)} && w.x < ${r.x1.toFixed(1)} && w.y > ${r.z0.toFixed(1)} && w.y < ${r.z1.toFixed(1)}`;

function groundMaterial(plan: THREE.Texture, area: THREE.Vector4, roads: Rect[], rural: Rect[], pitch = 1, fair = false, zoo = false, rink?: { x: number; z: number }, kinds = new Set([-2, -1, 0, 1, 2, 3, 4, 5, 6])): THREE.MeshStandardMaterial {
  // Direct3D works through every kind of ground in here, whether the level has it or not, so what it lacks is left out. The zoo and the fair have streets of their own.
  const only = (test: string, ...zones: number[]) => (zones.some((z) => kinds.has(z)) ? test : 'false');
  // A list in a shader cannot be empty.
  if (!roads.length) roads = [{ x0: 9000, z0: 9000, x1: 9001, z1: 9001 }];
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  // Its numbers of roads are written into it, so levels cannot share one.
  m.customProgramCacheKey = () => `ground-${roads.length}-${rural.length}-${pitch}-${fair}-${zoo}-${rink ? `${rink.x},${rink.z}` : ''}-${[...kinds].sort().join()}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sheets, { plan: { value: plan }, area: { value: area }, cloud: { value: clouds() }, roads: { value: roads.map((r) => new THREE.Vector4(r.x0, r.z0, r.x1, r.z1)) }, rural: { value: rural.map((r) => new THREE.Vector4(r.x0, r.z0, r.x1, r.z1)) }, now: groundTime, pit: groundPit });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float zone; flat varying float vZone; varying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvZone = zone; vAt = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2DArray skins, reliefs; uniform sampler2D plan, cloud; uniform vec4 pit, area, roads[${roads.length}]${rural.length ? `, rural[${rural.length}]` : ''}; uniform float now;
        flat varying float vZone; varying vec2 vAt;
        vec3 ink = vec3(0.0); vec3 rise = vec3(0.5, 0.5, 0.8); float puddle = 0.0, damp = 0.0;
        /** Lays one scan over what is there. Turned scans need their bumps turned as well. */
        void lay(int which, vec2 at, float size, float turn, vec3 tint, float share) {
          if (share <= 0.003) return;
          float c = cos(turn), n = sin(turn); vec2 uv = mat2(c, n, -n, c) * at / size;
          vec3 bump = texture(reliefs, vec3(uv, float(which))).rgb;
          bump.xy = (mat2(c, -n, n, c) * (bump.xy - 0.5)) + 0.5;
          vec3 dye = texture(skins, vec3(uv, float(which))).rgb * 2.0 * tint;
          ${zoo ? 'if (which == 18) dye = vec3(min(dye.r, dye.g * 1.12), dye.g, min(dye.b, dye.g * 0.42)); if (which == 28) dye = vec3(min(dye.r, dye.g * 1.28), dye.g, min(dye.b, dye.g * 0.58)); // Under the moon red earth looks purple.' : rural.length ? 'if (which == 18) dye = vec3(min(dye.r, dye.g * 1.3), dye.g, min(dye.b, dye.g * 0.62)); // Lamps bring out purple stalks that look like heather.' : ''}
          ink = mix(ink, dye, share);
          rise = mix(rise, bump, share);
        }
        /** The same scan twice at different angles, so the eye finds no pattern. */
        void spread(int which, vec2 at, float size, vec3 tint, float share, float pick) {
          float k = smoothstep(0.42, 0.58, pick);
          lay(which, at, size, 0.0, tint, share * step(k, 0.999)); lay(which, at + 7.3, size * 1.13, 2.1, tint, share * k);
        }
        /** Rings from raindrops, as a slope. */
        vec2 rings(vec2 at) {
          vec2 sum = vec2(0.0);
          for (int i = 0; i < 2; i++) {
            vec2 p = at * (i == 0 ? 3.1 : 4.7) + float(i) * 13.7, cell = floor(p), h = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453);
            float t = fract(now * 1.3 + h.x * 7.0); vec2 v = fract(p) - 0.3 - h * 0.4; float d = length(v);
            sum += v / max(d, 0.02) * sin((d - t * 0.42) * 46.0) * smoothstep(0.07, 0.0, abs(d - t * 0.42)) * (1.0 - t);
          }
          return sum;
        }`)
      .replace('#include <map_fragment>', `
        if (pit.z > 0.0) { vec2 hole = (vAt - pit.xy) / pit.zw; float turn = atan(hole.y, hole.x); if (length(hole) < 1.0 + 0.1 * sin(3.0 * turn + 1.0) + 0.06 * sin(5.0 * turn + 2.2) + 0.035 * sin(9.0 * turn)) discard; }
        ${fair ? `if (distance(vAt, vec2(${BIG_TOP.x.toFixed(1)}, ${BIG_TOP.z.toFixed(1)})) < ${SAND.toFixed(1)}) discard; // The big top has sand of its own.` : ''}
        ${rink ? `if (abs(vAt.x - ${rink.x.toFixed(1)}) < 24.0 && vAt.y > ${(rink.z - 19).toFixed(1)} && vAt.y < ${(rink.z + 15).toFixed(1)}) discard; // The pool of the bear has ice of its own.` : ''}
        ${zoo ? 'if (length(vAt) < 14.6) discard; // The lion has ground of his own.' : ''}
        vec2 w = vAt;
        if (vZone > 5.5) w.x = mod(w.x, ${pitch.toFixed(1)}); // The same on both floors a ramp belongs to.
        vec3 far = texture2D(cloud, w * 0.011).rgb, mid = texture2D(cloud, w * 0.043 + 0.37).rgb, near = texture2D(cloud, w * 0.17 + 0.71).rgb;
        float into = -99.0;
        for (int i = 0; i < ${roads.length}; i++) into = max(into, min(min(w.x - roads[i].x, roads[i].z - w.x), min(w.y - roads[i].y, roads[i].w - w.y)));
        float gutter = into > 0.0 && vZone < 3.5 ? smoothstep(1.1, 0.1, into + (near.r - 0.5) * 0.9) : 0.0;
        float zo = vZone < -0.5 ? 3.0 : vZone, verge = -99.0;
        ${rural.length ? `for (int i = 0; i < ${rural.length}; i++) verge = max(verge, min(min(w.x - rural[i].x, rural[i].z - w.x), min(w.y - rural[i].y, rural[i].w - w.y)));` : ''}
        ${fair ? `bool indoors = true;
        if (${inside(AREAS.haunted)}) {
          // Boards that many feet have walked grey, laid across the corridors.
          lay(26, w, 2.6, 0.0, vec3(0.105, 0.082, 0.066), 1.0);
          ink *= mix(1.0, 0.4, smoothstep(0.42, 0.75, near.r * 0.55 + mid.g * 0.5));
          ink = mix(ink, vec3(0.03, 0.004, 0.003), smoothstep(0.7, 0.74, mid.r * 0.7 + near.b * 0.35) * 0.8);
        } else if (${inside(AREAS.funhouse)}) {
          // Big square tiles, black and cream, scuffed.
          vec2 tile = w / 1.5, edge = abs(fract(tile) - 0.5); float dark = mod(floor(tile.x) + floor(tile.y), 2.0);
          lay(2, w, 3.0, 0.4, mix(vec3(0.24, 0.215, 0.17), vec3(0.03, 0.02, 0.028), dark), 1.0);
          ink *= mix(1.0, 0.45, smoothstep(0.45, 0.78, near.g * 0.55 + mid.b * 0.5)); ink *= 1.0 - 0.6 * smoothstep(0.485, 0.494, max(edge.x, edge.y));
          rise.b *= 0.55;
        } else { indoors = false; }
        if (indoors) {} else ` : zoo ? ZOO_FLOORS(inside) : ''}if (${only('vZone < -1.5', -2)}) {
          // Needles and leaves under the trees, grass where there is light.
          spread(19, w, 2.2, vec3(0.062, 0.04, 0.022), 1.0, mid.b);
          lay(28, w, 3.0, 0.8, vec3(0.05, 0.04, 0.026), smoothstep(0.5, 0.62, mid.g * 0.7 + near.r * 0.35));
          lay(18, w, 3.0, 0.3, vec3(0.055, 0.062, 0.03), smoothstep(0.5, 0.62, mid.r * 0.75 + near.b * 0.35));
        } else if (${zoo ? 'false' : only('vZone < -0.5', -1)}) {
          // Gravel pressed into mud.
          spread(28, w, 3.0, vec3(0.048, 0.038, 0.026), 1.0, mid.r);
          lay(27, w, 2.4, 0.5, vec3(0.06, 0.053, 0.044), smoothstep(0.36, 0.54, mid.g * 0.65 + near.g * 0.4));
          lay(18, w, 3.0, 0.2, vec3(0.06, 0.06, 0.032), smoothstep(0.6, 0.7, mid.b * 0.75 + near.r * 0.35));
        } else if (${only('vZone > 3.5', 4, 5, 6)}) {
          // Floated concrete, poured in bays, polished by tyres and dark with old oil.
          vec4 mark = texture2D(plan, (w - area.xy) / area.zw);
          bool open = vZone > 4.5, ramp = vZone > 5.5;
          if (ramp) mark = vec4(0.0); // The paint there belongs to the street below.
          spread(2, w, 3.0, open ? vec3(0.1, 0.098, 0.094) : vec3(0.118, 0.112, 0.102), 1.0, mid.b);
          lay(0, w, 1.5, 0.7, open ? vec3(0.085, 0.084, 0.08) : vec3(0.105, 0.1, 0.09), smoothstep(0.45, 0.62, mid.g + (near.r - 0.5) * 0.2) * 0.7);
          float lum = dot(ink, vec3(4.0));
          lay(30, w, 4.2, 0.9, vec3(0.05, 0.048, 0.046), smoothstep(0.58, 0.68, mid.r + (near.g - 0.5) * 0.25) * 0.8);
          vec2 bay = abs(fract((w + vec2(-0.02, 0.0)) / vec2(5.4, 5.333)) - 0.5) * vec2(5.4, 5.333);
          float joint = ramp ? 0.0 : smoothstep(0.03, 0.012, min(2.7 - bay.x, 2.6665 - bay.y));
          float worn = smoothstep(0.3, 0.58, near.b * 0.7 + mid.g * 0.5 - lum * 0.25 + 0.2);
          ink = mix(ink, vec3(0.34, 0.33, 0.31), smoothstep(0.35, 0.65, mark.r) * worn * 0.85);
          ink = mix(ink, vec3(0.36, 0.2, 0.03), smoothstep(0.35, 0.65, mark.g) * worn * 0.85);
          ink *= 1.0 - 0.75 * joint;
          // Oil has dripped wherever engines stood, and dust lies where nobody drove.
          ink *= 1.0 - 0.62 * smoothstep(0.5, 0.78, near.r * 0.6 + mid.b * 0.45);
          ink = mix(ink, vec3(0.06, 0.052, 0.04), smoothstep(0.5, 0.75, mid.r * 0.6 + near.b * 0.45) * 0.3);
          // Ribs, so that tyres grip on the way up.
          if (ramp) { float rib = sin(w.y * 26.0); ink *= 0.93 + 0.07 * rib; rise.y = clamp(rise.y + cos(w.y * 26.0) * 0.045, 0.0, 1.0); }
        } ${fair ? `else if (vZone < 0.5 || vZone > 2.5) {
          // Asphalt that thousands have walked on, painted once, with paper from the last happy night.
          vec4 mark = texture2D(plan, (w - area.xy) / area.zw);
          spread(31, w, 7.0, vec3(0.098, 0.09, 0.082), 1.0, mid.b);
          vec3 stones = texture(skins, vec3(w / 2.4, 1.0)).rgb * 2.0; ink *= mix(vec3(1.0), stones, 0.55); rise = mix(rise, texture(reliefs, vec3(w / 2.4, 1.0)).rgb, 0.5);
          lay(30, w, 4.2, 0.9, vec3(0.088, 0.08, 0.072), smoothstep(0.52, 0.62, mid.r + (near.g - 0.5) * 0.25));
          float worn = smoothstep(0.24, 0.52, near.b * 0.7 + mid.g * 0.5 - dot(ink, vec3(4.0)) * 0.3 + 0.2);
          vec3 coat = vec3(0.36, 0.33, 0.27) * step(0.35, mark.r) + vec3(0.34, 0.19, 0.03) * step(0.35, mark.g) + vec3(0.27, 0.028, 0.02) * step(0.35, mark.b);
          ink = mix(ink, coat * (0.6 + stones * 0.4), clamp(mark.r + mark.g + mark.b, 0.0, 1.0) * worn * 0.8);
          ink *= 1.0 - 0.5 * smoothstep(0.5, 0.78, near.r * 0.6 + mid.b * 0.45);
          lay(28, w, 3.0, 0.3, vec3(0.06, 0.047, 0.032), smoothstep(0.56, 0.7, mid.g * 0.75 + near.g * 0.35) * 0.75);
          for (int i = 0; i < 2; i++) {
            vec2 g = w * (i == 0 ? 5.2 : 8.3) + float(i) * 17.3, cell = floor(g); vec3 h = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
            float a = h.x * 6.283; vec2 v = fract(g) - 0.3 - h.yz * 0.4; v = mat2(cos(a), sin(a), -sin(a), cos(a)) * v;
            float bit = step(abs(v.x), 0.16) * step(abs(v.y), 0.07 + 0.09 * h.y) * step(0.99 - 0.3 * smoothstep(0.52, 0.7, mid.r * 0.6 + near.b * 0.42), h.z);
            vec3 dye = h.x < 0.25 ? vec3(0.34, 0.05, 0.04) : h.x < 0.45 ? vec3(0.36, 0.25, 0.05) : h.x < 0.62 ? vec3(0.05, 0.16, 0.3) : h.x < 0.75 ? vec3(0.32, 0.1, 0.2) : vec3(0.36, 0.34, 0.3);
            ink = mix(ink, dye * (0.45 + h.y * 0.55), bit); rise.b = mix(rise.b, 0.7, bit);
          }
        } ` : ''}else if (${zoo || fair ? 'false' : only('vZone < 0.5', 0)}) {
          vec4 mark = texture2D(plan, (w - area.xy) / area.zw);
          spread(31, w, 9.0, vec3(0.066, 0.064, 0.063), 1.0, mid.b);
          // Stones showing where tyres have worn the top away.
          vec3 stones = texture(skins, vec3(w / 2.4, 1.0)).rgb * 2.0;
          ink *= mix(vec3(1.0), stones, 0.6);
          rise = mix(rise, texture(reliefs, vec3(w / 2.4, 1.0)).rgb, 0.5);
          lay(30, w, 4.2, 0.9, vec3(0.062, 0.061, 0.06), smoothstep(0.5, 0.6, mid.r + (near.g - 0.5) * 0.25));
          float old = 1.0 - smoothstep(0.3, 0.7, mark.b);
          float seam = smoothstep(0.12, 0.3, mark.b) * smoothstep(0.88, 0.7, mark.b);
          lay(27, w, 2.4, 0.4, vec3(0.03, 0.03, 0.032), 1.0 - old);
          ink = mix(ink, vec3(0.008), seam * 0.85); rise.b = mix(rise.b, 0.35, seam);
          float lum = dot(ink, vec3(6.0)), worn = smoothstep(0.32, 0.62, near.b * 0.7 + mid.g * 0.5 - lum * 0.35 + 0.2) * old;
          float white = smoothstep(0.35, 0.65, mark.r) * worn, yellow = smoothstep(0.35, 0.65, mark.g) * worn;
          ink = mix(ink, vec3(0.3, 0.29, 0.27) * (0.6 + stones * 0.4), white * 0.85); ink = mix(ink, vec3(0.3, 0.17, 0.03) * (0.6 + stones * 0.4), yellow * 0.85);
          // Oil down the middle of each lane, dirt washed to the sides.
          ink *= 1.0 - 0.5 * smoothstep(0.52, 0.75, near.r * 0.5 + mid.b * 0.5);
          lay(28, w, 3.0, 0.3, vec3(0.05, 0.04, 0.026), gutter * 0.8);
        } else if (${only('vZone < 1.5', 1)}) {
          lay(16, w, 3.6, 0.0, vec3(0.15, 0.142, 0.128), 1.0);
          lay(17, w, 3.0, 0.0, vec3(0.13, 0.12, 0.105), smoothstep(0.55, 0.6, mid.g + (near.r - 0.5) * 0.12));
          ink *= mix(1.0, 0.35, smoothstep(0.42, 0.78, near.g * 0.55 + mid.r * 0.5));
          ink *= mix(vec3(1.0), vec3(0.55, 0.56, 0.5), smoothstep(-0.9, -0.1, into));
          lay(19, w, 2.2, 0.5, vec3(0.07, 0.04, 0.022), smoothstep(0.56, 0.68, mid.b * 0.75 + near.b * 0.4 + smoothstep(-3.0, -4.0, into) * 0.12 - 0.1));
        } else if (${only('vZone < 2.5', 2)}) {
          spread(18, w, 3.0, vec3(0.075, 0.075, 0.04), 1.0, mid.r);
          lay(28, w, 3.0, 0.8, vec3(0.055, 0.043, 0.027), smoothstep(0.47, 0.6, mid.g * 0.7 + near.r * 0.35));
          lay(19, w, 2.2, 0.2, vec3(0.085, 0.045, 0.022), smoothstep(0.55, 0.68, mid.b * 0.7 + near.b * 0.4));
        } else {
          lay(17, w, 3.0, 0.4, vec3(0.085, 0.078, 0.068), 1.0);
          lay(28, w, 3.0, 0.0, vec3(0.05, 0.04, 0.027), smoothstep(0.42, 0.56, mid.r * 0.7 + near.g * 0.35));
          ink *= mix(1.0, 0.4, smoothstep(0.4, 0.75, near.r * 0.6 + mid.b * 0.45));
        }
        if (verge > -3.0 && into < 0.0) {
          float torn = verge + (near.r - 0.5) * 1.5 + (mid.g - 0.5) * 0.8;
          if (vZone > -0.5 && vZone < 0.5 && verge > 0.0) {
            // More cracks than road, and an edge that has crumbled away.
            lay(30, w, 3.1, 2.2, vec3(0.056, 0.054, 0.052), smoothstep(0.4, 0.52, mid.b + (near.r - 0.5) * 0.3) * 0.85);
            lay(28, w, 3.0, 0.3, vec3(0.052, 0.043, 0.03), smoothstep(1.3, 0.2, torn) * 0.6);
            lay(27, w, 2.4, 0.5, vec3(0.075, 0.068, 0.058), smoothstep(0.42, 0.3, torn));
          } else if (abs(vZone) > 0.5) lay(27, w, 2.4, 0.5, vec3(0.075, 0.068, 0.058), smoothstep(-1.5, -0.8, torn));
        }
        // Water gathers in the low places and along the kerb.
        float low = far.g * 0.55 + mid.b * 0.45 + gutter * 0.2 + (near.r - 0.5) * 0.14 - dot(ink, vec3(0.5));
        puddle = smoothstep(0.6, 0.64, low) * (zo < 0.5 ? 1.0 : zo < 1.5 ? smoothstep(0.64, 0.68, low) : smoothstep(0.62, 0.7, low) * 0.8);
        damp = mix(0.55, 1.0, smoothstep(0.42, 0.62, low));
        // Under a roof only what leaks through is wet. Nothing stands on a ramp.
        if (vZone > 3.5 && vZone < 4.5) { puddle = smoothstep(0.73, 0.76, low); damp = smoothstep(0.62, 0.76, low); }
        else if (vZone > 4.5) puddle = vZone > 5.5 ? 0.0 : smoothstep(0.58, 0.63, low);
        ${fair || zoo ? 'if (indoors) { puddle = 0.0; damp = 0.25; }' : ''}
        ink *= mix(1.0, 0.5, damp) * mix(1.0, 0.6, puddle);
        diffuseColor.rgb = ink;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(rise.b * mix(1.0, zo < 1.5 || zo > 4.5 ? 0.5 : 0.75, damp), 0.12, 1.0), 0.035, puddle);')
      .replace('#include <normal_fragment_maps>', `{
          vec2 tip = (rise.xy * 2.0 - 1.0) * mix(1.7, 0.03, puddle);
          if (vZone < 3.5 || vZone > 4.5) tip += puddle * rings(w) * 0.11;
          normal = normalize(mat3(viewMatrix) * vec3(tip.x, sqrt(max(0.05, 1.0 - dot(tip, tip))), tip.y));
        }`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n// How wet it is, for the reflections post.ts draws over it.\ngl_FragColor.a = 1.0 - max(puddle, damp * (zo < 1.5 || zo > 4.5 ? 0.2 : 0.04));');
  };
  return m;
}
/** Seconds, for the rings in the puddles. */
export const groundTime = { value: 0 };

/** Without the Blender files: everything on one texture. */
function paintedGround(level: LevelDef, rng: Rng): THREE.Mesh {
  const { x0, z0, x1, z1 } = level.bounds;
  const left = x0 - MARGIN, top = z0 - MARGIN, w = x1 - x0 + MARGIN * 2, h = z1 - z0 + MARGIN * 2;
  const c = document.createElement('canvas');
  c.width = w * PX; c.height = h * PX;
  const g = c.getContext('2d')!;
  g.scale(PX, PX);
  g.translate(-left, -top);
  const range = (a: number, b: number) => a + rng() * (b - a);
  const fill = (r: Rect, color: string) => { g.fillStyle = color; g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); };
  const inRect = (r: Rect) => [range(r.x0, r.x1), range(r.z0, r.z1)] as const;
  const speckle = (r: Rect, colors: string[], perMetre: number, size: number) => {
    const n = (r.x1 - r.x0) * (r.z1 - r.z0) * perMetre;
    for (let i = 0; i < n; i++) {
      const [x, z] = inRect(r), s = size * range(0.4, 1.4);
      g.fillStyle = colors[Math.floor(rng() * colors.length)];
      g.fillRect(x, z, s, s * range(0.5, 1.2));
    }
  };

  const all = { x0: left, z0: top, x1: left + w, z1: top + h };
  fill(all, '#5a554c');
  speckle(all, ['#4e4a42', '#67614f', '#48453f'], 3, 0.22);

  for (const r of level.parks) {
    fill(r, '#54602f');
    speckle(r, ['#46532a', '#62703a', '#6f6a3a', '#3e4a26'], 14, 0.2);
    g.strokeStyle = '#8a7b5a'; g.lineWidth = 2.2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-27, r.z0 - 1); g.bezierCurveTo(-27, 22, -34, 24, -30, 32); g.bezierCurveTo(-26, 40, -16, 36, r.x1, 28); g.stroke();
  }
  for (const r of level.sidewalks) {
    fill(r, '#8d877b');
    for (let x = r.x0; x < r.x1; x += 2) for (let z = r.z0; z < r.z1; z += 2) {
      g.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '255,240,210'},${range(0, 0.09)})`;
      g.fillRect(x, z, 2, 2);
      g.strokeStyle = 'rgba(40,36,30,.45)'; g.lineWidth = 0.05; g.strokeRect(x, z, 2, 2);
    }
  }
  for (const r of [...level.roads, ...level.lots]) {
    fill(r, '#46484b');
    speckle(r, ['#3f4144', '#505255', '#4a4b4d', '#3a3c3f'], 10, 0.16);
    for (let i = 0; i < 7; i++) { // repaired patches
      const [x, z] = inRect(r);
      g.fillStyle = 'rgba(28,29,31,.35)'; g.fillRect(x, z, range(1, 3.4), range(0.8, 2));
    }
  }

  // Lane paint: centre lines and crossings around the junction.
  const [main, cross] = level.roads;
  g.fillStyle = 'rgba(214,170,70,.8)';
  for (let x = main.x0; x < main.x1; x += 3.4) if (Math.abs(x + 1) > 9.5) g.fillRect(x, -0.09, 2, 0.18);
  for (let z = cross.z0; z < cross.z1; z += 3.4) if (Math.abs(z + 1) > 10.5) g.fillRect(-0.09, z, 0.18, 2);
  g.fillStyle = 'rgba(224,220,205,.72)';
  for (let z = main.z0 + 0.5; z < main.z1 - 0.4; z += 1.1) for (const x of [-8.6, 6.2]) g.fillRect(x, z, 2.4, 0.55);
  for (let x = cross.x0 + 0.5; x < cross.x1 - 0.4; x += 1.1) for (const z of [-9.6, 7.2]) g.fillRect(x, z, 0.55, 2.4);
  for (const b of bays(level)) g.fillRect(b.x, b.z, b.w || 0.1, b.d || 0.1);

  // Kerbs.
  g.fillStyle = '#b0a998';
  for (const r of level.sidewalks) {
    const flat = r.x1 - r.x0 > r.z1 - r.z0;
    for (const s of flat ? [[r.x0, cross.x0], [cross.x1, r.x1]] : [[r.z0, main.z0], [main.z1, r.z1]]) {
      if (flat) g.fillRect(s[0], r.z0 < 0 ? r.z1 - 0.22 : r.z0, s[1] - s[0], 0.22);
      else g.fillRect(r.x0 < 0 ? r.x1 - 0.22 : r.x0, s[0], 0.22, s[1] - s[0]);
    }
  }
  // Cracks.
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 90; i++) {
    let [x, z] = inRect(level.roads[i % level.roads.length]);
    let a = range(0, 6.28);
    g.strokeStyle = 'rgba(20,20,22,.6)'; g.lineWidth = range(0.03, 0.08);
    g.beginPath(); g.moveTo(x, z);
    for (let s = 0; s < 8; s++) { a += range(-0.7, 0.7); x += Math.cos(a) * 0.5; z += Math.sin(a) * 0.5; g.lineTo(x, z); }
    g.stroke();
  }
  // Oil, dried blood and drag marks.
  const blot = (x: number, z: number, r: number, color: string) => {
    g.fillStyle = color;
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(x + range(-r, r) * 0.7, z + range(-r, r) * 0.7, r * range(0.15, 0.6), 0, 7); g.fill(); }
  };
  for (let i = 0; i < 40; i++) { const [x, z] = inRect(level.roads[i % 2]); blot(x, z, range(0.5, 1.3), 'rgba(16,16,18,.22)'); }
  for (let i = 0; i < 34; i++) {
    const [x, z] = inRect([...level.roads, ...level.sidewalks][i % 6]);
    blot(x, z, range(0.4, 1.1), 'rgba(84,16,14,.32)');
    if (i % 3 === 0) { g.strokeStyle = 'rgba(84,16,14,.3)'; g.lineWidth = 0.45; g.beginPath(); g.moveTo(x, z); g.lineTo(x + range(-3, 3), z + range(-2, 2)); g.stroke(); }
  }
  // Loose paper.
  for (let i = 0; i < 260; i++) {
    const [x, z] = inRect(level.sidewalks[i % level.sidewalks.length]);
    g.save(); g.translate(x + range(-2, 2), z + range(-2, 2)); g.rotate(range(0, 3)); g.fillStyle = `rgba(222,214,192,${range(0.3, 0.75)})`; g.fillRect(0, 0, 0.22, 0.3); g.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(left + w / 2, 0, top + h / 2);
  mesh.receiveShadow = true;
  return mesh;
}

/** The woods without the Blender files: one coat of paint for each kind of ground. See woods.ts for the real ones. */
function plainWoods(level: LevelDef): THREE.Mesh {
  const woods = level.woods!, { x0, z0, x1, z1 } = level.bounds, g = new THREE.PlaneGeometry(x1 - x0 + 24, z1 - z0 + 24, x1 - x0 + 24, z1 - z0 + 24).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.getAttribute('position'), rgb = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, groundIn(woods, x, z));
    c.setHex(creekAt(woods, x, z) > 0 || x > woods.river.x0 ? 0x24404a : within(woods.highway, x, z) ? 0x46484b : within(woods.field, x, z) ? 0x8a7f48 : insideWoods(woods, x, z) > 0 ? 0x6a5a40 : 0x2c3a22).toArray(rgb, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  return mesh;
}

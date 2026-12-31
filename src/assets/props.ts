import * as THREE from 'three';
import { heightAt, type BuildingDef, type LevelDef } from '../data/level';
import type { ItemId } from '../data/pickups';
import type { WeaponId } from '../data/weapons';
import { PROPS, type PropId } from '../data/props';
import type { Rng } from '../sim/math';
import { composed, plainBlocker } from './blockers';
import { garageProp } from './garage';
import { sewerProp } from './sewer';
import { townBuilding, townProp } from './town';
import { Kit, shopSign, textPlane, type Paint } from './kit';
import { groundAt } from './ground';
import { hasModel, hasModels, variants } from './models';

const TIRE = 0x1b1c1f, GLASS = 0x26343f, RUST = 0x6e4028;

function car(body: number, opts: { burnt?: boolean; length?: number; glass?: number } = {}): Kit {
  const k = new Kit(), L = opts.length ?? 4.3, glass = opts.burnt ? 0x121212 : opts.glass ?? GLASS;
  k.box(L, 0.5, 1.8, 0, 0.62, 0, body).box(L * 0.52, 0.5, 1.6, -0.15, 1.1, 0, glass, {}, 0.84).box(L * 0.4, 0.06, 1.34, -0.15, 1.38, 0, body);
  k.box(0.14, 0.22, 1.84, L / 2, 0.46, 0, 0x555a60).box(0.14, 0.22, 1.84, -L / 2, 0.46, 0, 0x555a60);
  for (const x of [-L * 0.31, L * 0.31]) for (const z of [-0.82, 0.82]) {
    k.cyl(0.36, 0.36, 0.24, x, 0.36, z, TIRE, { rx: Math.PI / 2 }, 10).cyl(0.17, 0.17, 0.26, x, 0.36, z, opts.burnt ? RUST : 0x8d9296, { rx: Math.PI / 2 });
  }
  return k;
}

const TINTS: Partial<Record<PropId, number[]>> = {
  sedan: [0x4a7a8c, 0x9c4238, 0xa8a496, 0x54784f, 0x655c80],
  container: [0x9c4632, 0x34707f, 0x687a42],
};

export function makeProp(id: PropId, rng: Rng): THREE.Group {
  const set = composed(id, rng, (part) => makeProp(part, rng));
  if (set) return set;
  const rural = townProp(id, rng);
  if (rural) return rural;
  const below = sewerProp(id, rng);
  if (below) return below;
  const concrete = garageProp(id);
  if (concrete) return concrete;
  const names = variants(id);
  if (hasModels && names.length) {
    const any = <T>(list: T[]) => list[Math.floor(rng() * list.length)];
    const kit = new Kit();
    // Now and then someone had covered theirs up.
    if (id === 'sedan' && hasModel('covered')) names.push('covered');
    kit.model(any(names), 0, 0, 0, { tint: any(TINTS[id] ?? [0xffffff]) });
    if (id === 'firebarrel' && hasModel('manhole')) kit.glowBox(0.5, 0.03, 0.5, 0, 0.86, 0, 0xff7a22);
    return kit.build();
  }
  const k = new Kit();
  const pick = (list: number[]) => list[Math.floor(rng() * list.length)];
  switch (id) {
    case 'sedan':
      return car(pick([0x4a7a8c, 0x8c3b34, 0x9a9688, 0x4d6b4a, 0x5b5470])).box(0.7, 0.04, 0.9, 1.5, 0.89, 0.2, 0x3a2c26).build();
    case 'taxi':
      return car(0xd9a52b).box(0.3, 0.18, 0.7, -0.15, 1.5, 0, 0xf2ecd8).box(2, 0.12, 1.83, 0, 0.62, 0, 0x202020).build();
    case 'police':
      return car(0xe4e6ea, { length: 4.5 }).box(1.7, 0.48, 1.83, -0.1, 0.62, 0, 0x1d2430).box(0.26, 0.08, 1.2, -0.1, 1.44, 0, 0x222222)
        .glowBox(0.22, 0.14, 0.5, -0.1, 1.53, 0.32, 0xff3b30).glowBox(0.22, 0.14, 0.5, -0.1, 1.53, -0.32, 0x3f7dff).build();
    case 'heliwreck':
      return k.box(8.6, 1.9, 2, 0, 1, 0, 0x23241f, { rz: -0.05 }).box(1.2, 1.1, 1.6, 4, 0.7, 0, 0x151515).box(4.4, 0.7, 1.4, 0, 2.2, 0, 0x1b1c18).build();
    case 'helitail':
      return k.box(5.6, 0.6, 0.6, 0, 0.5, 0, 0x23241f, { rz: 0.08 }).box(1, 2, 0.2, -2.5, 1, 0, 0x1b1c18, { rz: 0.4 }).build();
    case 'burntcar':
      return car(0x3b2f2a, { burnt: true }).box(1.3, 0.05, 1.5, 1.35, 0.9, 0, RUST, { rz: 0.16 }).box(0.8, 0.2, 0.9, 1.4, 0.8, 0, 0x151515).build();
    case 'ambulance':
      k.box(3.9, 1.9, 2.2, -0.9, 1.45, 0, 0xe9e6de).box(1.7, 1.2, 2, 1.9, 1.05, 0, 0xe9e6de).box(0.5, 0.6, 1.8, 2.35, 1.6, 0, GLASS)
        .box(3.94, 0.26, 2.24, -0.9, 1.15, 0, 0xc63a30).box(0.9, 0.02, 0.28, -0.9, 2.41, 0, 0xc63a30).box(0.28, 0.02, 0.9, -0.9, 2.41, 0, 0xc63a30)
        .glowBox(0.3, 0.16, 0.6, 1, 2.48, 0.6, 0xff3b30).glowBox(0.3, 0.16, 0.6, 1, 2.48, -0.6, 0xff3b30);
      for (const x of [-1.8, 1.8]) for (const z of [-1, 1]) k.cyl(0.44, 0.44, 0.26, x, 0.44, z, TIRE, { rx: Math.PI / 2 }, 10);
      return k.build();
    case 'bus':
      k.box(10.5, 2.3, 2.6, 0, 1.75, 0, 0xb8762c).box(10, 0.75, 2.64, -0.1, 2.1, 0, GLASS).box(10.54, 0.2, 2.66, 0, 1.3, 0, 0x2a2a2a).box(10.2, 0.16, 2.3, 0, 2.96, 0, 0xc98a40);
      for (let x = -4.6; x < 5; x += 1.55) k.box(0.16, 0.8, 2.68, x, 2.1, 0, 0xb8762c);
      k.box(1.4, 0.1, 1.2, -2, 3.08, 0, 0x7a7a72).box(1.4, 0.1, 1.2, 2.4, 3.08, 0, 0x7a7a72);
      for (const x of [-3.4, 3.4]) for (const z of [-1.2, 1.2]) k.cyl(0.5, 0.5, 0.3, x, 0.5, z, TIRE, { rx: Math.PI / 2 }, 10);
      return k.build();
    case 'container': {
      const c = pick([0x8c3f2e, 0x2f6272, 0x5d6b3a]);
      k.box(6, 2.5, 2.4, 0, 1.3, 0, c);
      for (let x = -2.8; x <= 2.8; x += 0.4) k.box(0.14, 2.3, 2.5, x, 1.3, 0, c).box(0.14, 0.06, 2.3, x, 2.57, 0, c);
      return k.build();
    }
    case 'barrier':
      return k.box(2.4, 0.3, 0.6, 0, 0.15, 0, 0xa19c90).box(2.4, 0.6, 0.36, 0, 0.6, 0, 0xb3aea2, {}, 0.8)
        .box(0.5, 0.2, 0.37, -0.6, 0.62, 0, 0xd06a2a).box(0.5, 0.2, 0.37, 0.5, 0.62, 0, 0xd06a2a).build();
    case 'sandbags':
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - (r % 2); i++) {
        k.box(0.56, 0.24, 0.62 - r * 0.08, -0.88 + i * 0.59 + (r % 2) * 0.3, 0.13 + r * 0.23, 0, r % 2 ? 0x9a8a62 : 0xa99a70, { ry: (rng() - 0.5) * 0.16 }, 0.9);
      }
      return k.build();
    case 'dumpster':
      return k.box(2.2, 1.1, 1.3, 0, 0.72, 0, 0x3c6b4c, {}, 1.06).box(2.3, 0.08, 1.36, 0, 1.3, 0, 0x26302a, { rx: 0.05 }).box(2.3, 0.1, 1.38, 0, 1, 0, 0x315a40).build();
    case 'bench':
      return k.box(2, 0.08, 0.5, 0, 0.46, 0.04, 0x86603a).box(2, 0.4, 0.07, 0, 0.78, -0.22, 0x86603a, { rx: -0.15 })
        .box(0.1, 0.46, 0.5, -0.8, 0.23, 0, 0x33373b).box(0.1, 0.46, 0.5, 0.8, 0.23, 0, 0x33373b).build();
    case 'crate':
      return k.box(1.14, 1.14, 1.14, 0, 0.58, 0, 0x9a7444).box(1.2, 0.14, 1.2, 0, 0.08, 0, 0x74552f).box(1.2, 0.14, 1.2, 0, 1.08, 0, 0x74552f)
        .box(1.2, 1.1, 0.14, 0, 0.58, 0.54, 0x74552f, { rz: 0 }, 0.2).build();
    case 'lamp':
      return k.cyl(0.07, 0.11, 5, 0, 2.5, 0, 0x39424a).cyl(0.18, 0.22, 0.4, 0, 0.2, 0, 0x2c3339).box(0.1, 0.1, 1.5, 0, 4.95, 0.65, 0x39424a)
        .box(0.34, 0.14, 0.7, 0, 4.95, 1.4, 0x2c3339).glowBox(0.24, 0.05, 0.56, 0, 4.86, 1.4, 0xffe2a4).build();
    case 'hydrant':
      return k.cyl(0.16, 0.19, 0.6, 0, 0.3, 0, 0xb8342a).ball(0.17, 0, 0.64, 0, 0xb8342a, 1).box(0.5, 0.13, 0.13, 0, 0.44, 0, 0xc9b070).build();
    case 'tree': {
      k.cyl(0.14, 0.26, 2.4, 0, 1.2, 0, 0x4f3b2a);
      const g = pick([0x5b6b35, 0x7a6a30, 0x49602f]);
      k.ball(1.15, 0, 3, 0, g).ball(0.85, 0.75, 2.6, 0.3, g).ball(0.8, -0.7, 2.7, -0.2, g).ball(0.7, 0.1, 3.8, -0.1, g);
      return k.build();
    }
    case 'firebarrel':
      return k.cyl(0.38, 0.38, 0.95, 0, 0.48, 0, RUST, {}, 10).cyl(0.4, 0.4, 0.06, 0, 0.35, 0, 0x4a2a1a, {}, 10).cyl(0.4, 0.4, 0.06, 0, 0.68, 0, 0x4a2a1a, {}, 10)
        .glowBox(0.46, 0.06, 0.46, 0, 0.95, 0, 0xff9a3c).build();
    case 'barrel':
      return k.cyl(0.29, 0.29, 0.95, 0, 0.48, 0, 0xa32a1c, {}, 12).cyl(0.31, 0.31, 0.05, 0, 0.33, 0, 0x7a1f15, {}, 12).cyl(0.31, 0.31, 0.05, 0, 0.64, 0, 0x7a1f15, {}, 12).build();
    case 'propane':
      return k.cyl(0.2, 0.27, 0.12, 0, 0.66, 0, 0xc9c5b8, {}, 12).cyl(0.27, 0.27, 0.6, 0, 0.3, 0, 0xc9c5b8, {}, 12).cyl(0.14, 0.14, 0.16, 0, 0.8, 0, 0x8a877e, {}, 10).build();
    case 'fueldrum':
      return k.cyl(0.33, 0.33, 1, 0, 0.5, 0, 0xd8962a, {}, 12).cyl(0.34, 0.34, 0.24, 0, 0.52, 0, 0x1c1c1c, {}, 12).build();
    case 'powerunit':
      k.box(1.6, 0.16, 1.48, 0, 0.08, 0, 0x9a968c).box(1.3, 1.6, 1.2, 0, 0.94, 0, 0x5f7a55);
      for (const x of [-0.42, 0, 0.42]) k.cyl(0.06, 0.11, 0.42, x, 1.92, 0, 0x6a3424, {}, 8);
      return k.build();
    case 'fence':
      for (let x = -3; x <= 3; x += 0.5) k.box(0.06, 1.05, 0.06, x, 0.55, 0, 0x2f3a38);
      return k.box(6.1, 0.07, 0.08, 0, 1, 0, 0x2f3a38).box(6.1, 0.07, 0.08, 0, 0.25, 0, 0x2f3a38).build();
    case 'trash':
      for (let i = 0; i < 3; i++) k.ball(0.26 + rng() * 0.12, (rng() - 0.5) * 0.8, 0.22, (rng() - 0.5) * 0.7, pick([0x23262b, 0x2d3036, 0x4a4438]));
      return k.box(0.5, 0.36, 0.4, 0.4, 0.18, 0.3, 0x96794e, { ry: rng() * 3 }).build();
    default: return plainBlocker(id, rng);
  }
}

/** Small things left lying about, which nobody bumps into: along the walls, in the gutters and round the bins. */
export function clutter(level: LevelDef, rng: Rng): THREE.Group[] {
  if (!hasModel('bit.tyre')) return [];
  const out: THREE.Group[] = [], pick = <T>(list: T[]) => list[Math.floor(rng() * list.length)];
  const clear = (x: number, z: number, gap: number) => level.props.every((p) => Math.hypot(p.x - x, p.z - z) > gap + Math.max(...PROPS[p.prop].size) / 2) && [...level.items, ...level.weapons].every((p) => Math.hypot(p.x - x, p.z - z) > 1.5);
  const put = (name: string, x: number, z: number, ry: number) => {
    const g = new Kit().model(name, 0, 0, 0, { ry }).build();
    g.position.set(x, groundAt(level, x, z), z);
    out.push(g);
  };
  // No drums or gas bottles, because the ones in this street explode.
  const heaps = ['bit.bag', 'bit.bags', 'bit.carton', 'bit.box', 'bit.can', 'bit.milk', 'bit.fruit', 'bit.chair', 'bit.cement', 'bit.tyres', 'bit.bag', 'bit.bags'];
  for (const b of level.buildings) {
    if (b.look) continue; // These have their own.
    const front = b.sign !== undefined, z = b.z1 + 0.42;
    for (let x = b.x0 + 0.8; x < b.x1 - 0.8; x += 1.1 + rng() * 3.2) {
      // The door stays clear.
      if (front && Math.abs(x - (b.x0 + b.x1) / 2) < 1.6) continue;
      if (clear(x, z, 0.7)) put(pick(heaps), x, z, rng() * 6.3);
    }
    for (const side of [-1, 1]) for (let s = b.z0 + 1; s < b.z1 - 1; s += 2 + rng() * 5) {
      const x = side < 0 ? b.x0 - 0.4 : b.x1 + 0.4;
      if (!clear(x, s, 0.7)) continue;
      put(pick(heaps), x, s, rng() * 6.3);
    }
  }
  const lying = ['bit.tyre', 'bit.rim', 'bit.box', 'bit.jerrycan', 'bit.branch', 'bit.chair', 'bit.milk', 'bit.tyre'];
  for (const r of level.roads) for (let i = 0; i < 26; i++) {
    const x = r.x0 + rng() * (r.x1 - r.x0), z = r.z0 + rng() * (r.z1 - r.z0);
    if (clear(x, z, 1)) put(pick(lying), x, z, rng() * 6.3);
  }
  for (const r of level.parks) for (let i = 0; i < 16; i++) {
    const x = r.x0 + 1 + rng() * (r.x1 - r.x0 - 2), z = r.z0 + 1 + rng() * (r.z1 - r.z0 - 2);
    if (clear(x, z, 1)) put(pick(['bit.branch', 'bit.branch', 'bit.log', 'bit.bag', 'bit.chair']), x, z, rng() * 6.3);
  }
  for (const r of level.roads) if (!r.kind) for (let i = 0; i < 5; i++) {
    const along = r.x1 - r.x0 > r.z1 - r.z0, u = (i + 0.3 + rng() * 0.4) / 5, x = along ? r.x0 + u * (r.x1 - r.x0) : r.x0 + 1.9, z = along ? r.z0 + 3.1 : r.z0 + u * (r.z1 - r.z0), ry = rng() * 6;
    if (heightAt(level, x, z) === null) put('manhole', x, z, ry);
  }
  // In a garage rubbish gathers between the cars and along the outer walls.
  for (const d of level.storeys?.decks ?? []) for (let i = 0; i < 44; i++) {
    const x = d.x0 + 0.8 + rng() * (d.x1 - d.x0 - 1.6), z = i % 3 ? d.z0 + 0.8 + rng() * (d.z1 - d.z0 - 1.6) : rng() < 0.5 ? d.z0 + 0.7 : d.z1 - 0.7;
    if (clear(x, z, 0.8) && heightAt(level, x, z) === d.y && !level.storeys!.walls.some((w) => x > w.x0 - 0.6 && x < w.x1 + 0.6 && z > w.z0 - 0.6 && z < w.z1 + 0.6)) put(pick(i % 3 ? lying : heaps), x, z, rng() * 6.3);
  }
  return out;
}

/** Shows where a level ends: a line of light across the way in, arrows before it and a sign beside it. */
export function makeGate({ x, z0, z1, sign, east }: { x: number; z0: number; z1: number; sign: string; east?: true }, floor: (x: number, z: number) => number): THREE.Group {
  const k = new Kit(), mid = (z0 + z1) / 2, way = east ? -1 : 1, base = Math.floor(floor(x, mid)), green = 0x2fae66;
  for (let z = z0 + 0.5; z < z1; z += 1) k.glowBox(0.16, 0.03, 0.8, x, floor(x, z) + 0.02, z, green);
  for (const at of [2, 3.6, 5.2]) for (const side of [-1, 1]) k.glowBox(1.7, 0.02, 0.22, x + at * way, floor(x + at * way, mid) + 0.02, mid + side * 0.6, green, { ry: -side * 0.75 * way });
  for (const at of [-0.1, 4.6]) k.box(0.14, 4.6, 0.14, x + at * way, base + 2.3, z0 - 1.4, 0x33383c, { mat: 'metal' });
  const group = k.build(), board = shopSign(sign, 0x4fdf8b, 'lit');
  board.position.set(x + 2.2 * way, base + 4.1, z0 - 1.25);
  group.add(board);
  return group;
}

/** Origin at the footprint centre. Its front, with door and sign, faces +z. */
export function makeBuilding(def: BuildingDef, rng: Rng, material: Paint): THREE.Group {
  const town = townBuilding(def, material);
  if (town) return town;
  const group = hasModels ? modelledBuilding(def, rng, material) : boxBuilding(def, rng, material);
  if (def.sign) {
    if (hasModels) {
      // The bank and the police went dark first. One of the others is about to.
      const dead = def.sign === 'BANK' || def.sign === 'POLICE', sign = shopSign(def.sign, def.trim ?? 0xc8a060, dead ? 'dead' : def.sign === 'DINER' ? 'failing' : 'lit');
      sign.position.set(0, 4.05, (def.z1 - def.z0) / 2 + 0.34);
      group.add(sign);
      return group;
    }
    const sign = textPlane(def.sign, 1.15, '#fff3d6', `#${(def.trim ?? 0x444444).toString(16).padStart(6, '0')}`);
    sign.position.set(0, 4, (def.z1 - def.z0) / 2 + 0.3);
    (sign.material as THREE.MeshBasicMaterial).color.setScalar(0.72);
    group.add(sign);
  }
  return group;
}

const STOREY = 2.7;

/** Plain walls dressed with Blender windows, shopfronts, cornices and rooftop pieces. */
function modelledBuilding(def: BuildingDef, rng: Rng, material: Paint): THREE.Group {
  const w = def.x1 - def.x0, d = def.z1 - def.z0, h = def.h, k = new Kit();
  // Years of sun and soot since it was painted.
  const trim = new THREE.Color(def.trim ?? 0x5d574e).lerp(new THREE.Color(0x4a443a), 0.55).multiplyScalar(0.62).getHex();
  const wall = new THREE.Color(def.color), shade = (by: number) => wall.clone().multiplyScalar(by).getHex();
  const pick = <T>(list: T[]) => list[Math.floor(rng() * list.length)];
  const mat = h > 6 || rng() < 0.4 ? 'brick' : 'concrete';
  k.box(w, h, d, 0, h / 2, 0, def.color, { mat }).box(w + 0.12, 0.45, d + 0.12, 0, 0.22, 0, shade(0.6), { mat: 'concrete' });

  /** The four walls: a turn, how wide it is, and how far out it stands. */
  const walls = [
    { ry: 0, wide: w, out: d / 2 }, { ry: Math.PI / 2, wide: d, out: w / 2 },
    { ry: Math.PI, wide: w, out: d / 2 }, { ry: -Math.PI / 2, wide: d, out: w / 2 },
  ];
  const on = (i: number, name: string, along: number, y: number, more: { sx?: number; sy?: number; tint?: number } = {}) => {
    const { ry, out } = walls[i], c = Math.cos(ry), s = Math.sin(ry);
    k.model(name, along * c + out * s, y, out * c - along * s, { ry, ...more });
  };

  walls.forEach(({ wide }, i) => {
    on(i, 'cornice', 0, h + 0.3, { sx: wide + 0.5 });
    for (let x = -wide / 2 + 0.7; x < wide / 2; x += 1.4) if (i === 0) on(i, 'corbel', x, h + 0.3);
    for (const side of [-1, 1]) on(i, 'pilaster', side * (wide / 2 - 0.27), 0, { sy: h - 0.3, tint: shade(0.8) });
  });

  // Upper floors. The back wall can never be seen from the game's camera.
  const shop = def.sign !== undefined, tall = h > 6;
  for (let y = 5.7; tall && y < h - 0.9; y += STOREY) {
    for (const i of [0, 1, 3]) {
      const n = Math.floor((walls[i].wide - 1) / 2.4);
      for (let c = 0; c < n; c++) {
        const r = rng();
        on(i, r < 0.05 ? 'window.lit' : r < 0.3 ? 'window.boarded' : r < 0.55 ? 'window.broken' : r < 0.67 ? 'window.ac' : 'window.dark', (c - (n - 1) / 2) * 2.4, y);
      }
    }
  }
  if (h > 10) on(0, 'fireescape', pick([-1, 1]) * (w / 2 - 2.6), 5.7 - 0.95);

  // One painted shutter to a shop: twice the same picture side by side gives it away.
  let painted = false;
  const roller = (plain: string, sprayed: string) => { const spray = !painted && rng() < 0.4; painted ||= spray; return spray ? sprayed : plain; };
  if (shop) {
    on(0, 'door', 0, 0, { tint: trim });
    for (const side of [-1, 1]) {
      const wide = w / 2 - 1.7, bays = Math.round(wide / 1.5), size = wide / bays, awning = Math.floor(wide);
      for (let b = 0; b < bays; b++) {
        if (hasModel('shutter1') && rng() < 0.3) { on(0, roller('shutter1', 'shutter2'), side * (1.05 + size * (b + 0.5)), 0.12, { sx: size }); continue; }
        if (hasModel('shutter3') && rng() < 0.2) { on(0, 'bay.dark', side * (1.05 + size * (b + 0.5)), 0, { sx: size, tint: trim }); on(0, rng() < 0.5 ? roller('shutter3', 'shutter4') : roller('shutter5', 'shutter6'), side * (1.05 + size * (b + 0.5)), 0.62, { sx: size }); continue; }
        on(0, pick(['bay.dark', 'bay.boarded', 'bay.boarded', 'bay.smashed', 'bay.smashed']), side * (1.05 + size * (b + 0.5)), 0, { sx: size, tint: trim });
      }
      for (let a = 0; a < awning; a++) on(0, 'awning', side * (1.05 + (wide / awning) * (a + 0.5)), 3.15, { sx: wide / awning, tint: trim });
    }
    k.box(w - 0.6, 0.35, 0.16, 0, 3.33, d / 2 + 0.06, trim, { mat: 'metal' });
  } else if (!tall) {
    on(0, 'door', w * 0.2, 0, { tint: trim });
    for (const x of [-0.32, -0.12, 0.38]) on(0, pick(['window.boarded', 'window.broken', 'window.dark']), w * x, 1.9);
    for (const i of [1, 3]) for (const x of [-0.25, 0.1, 0.32]) on(i, pick(['window.boarded', 'window.broken', 'window.dark']), walls[i].wide * x, 1.9);
  }

  // Cooling units, meters and fuse boxes along the alleys, high or flat enough to walk past.
  if (hasModel('aircon')) for (const i of [1, 3]) {
    for (let x = -walls[i].wide / 2 + 1.6; x < walls[i].wide / 2 - 1.2; x += 2.4 + rng() * 2.5) {
      const r = rng();
      if (r < 0.35) on(i, 'aircon', x, shop || tall ? 2.75 : 2.7);
      else if (shop || tall) on(i, r < 0.65 ? 'wall.utility1' : 'wall.utility2', x, 1.1, { tint: 0x77736a });
    }
  }

  // Roof with a low wall around it.
  const edge = 0x5e5a52;
  k.box(w - 0.3, 0.06, d - 0.3, 0, h + 0.03, 0, 0x4d4f52, { mat: 'asphalt' });
  for (const s of [-1, 1]) k.box(w + 0.1, 0.5, 0.3, 0, h + 0.25, s * (d / 2 - 0.1), edge, { mat: 'concrete' }).box(0.3, 0.5, d - 0.3, s * (w / 2 - 0.1), h + 0.25, 0, edge, { mat: 'concrete' });
  for (let i = 0; i < (w * d) / 40; i++) {
    k.box(1 + rng() * 2.4, 0.02, 0.8 + rng() * 1.8, (rng() - 0.5) * (w - 4), h + 0.066 + i * 0.002, (rng() - 0.5) * (d - 4), pick([0x45474a, 0x565759, 0x3e4043]), { mat: 'rubber' });
  }
  const taken: { x: number; z: number; r: number }[] = [];
  /** `back` keeps tall pieces off the rear edge, where they would hide the lane behind. */
  const roof = (name: string, r: number, back = 0, tint?: number) => {
    for (let tries = 0; tries < 12; tries++) {
      const x = (rng() - 0.5) * (w - 1 - r * 2), z = -d / 2 + 0.5 + r + back + rng() * (d - 1 - r * 2 - back);
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r)) continue;
      taken.push({ x, z, r });
      k.model(name, x, h + 0.06, z, { ry: pick([0, 0, Math.PI / 2, -Math.PI / 2]), tint });
      return;
    }
  };
  if (h > 11) roof('roof.tank', 1.5, 3);
  if (tall) roof('roof.stairs', 1.6, 1.6, def.color);
  else if (rng() < 0.6) roof('roof.camp', 1.9);
  for (let i = 0; i < Math.max(2, (w * d) / 75); i++) roof('roof.ac', 1.2);
  for (let i = 0; i < Math.max(2, (w * d) / 90); i++) roof(pick(['roof.vent', 'roof.vent', 'roof.dish']), 0.5);
  return k.build(material);
}

function boxBuilding(def: BuildingDef, rng: Rng, material: Paint): THREE.Group {
  const w = def.x1 - def.x0, d = def.z1 - def.z0, h = def.h, k = new Kit(), front = d / 2, trim = def.trim ?? 0x4a4640;
  k.box(w, h, d, 0, h / 2, 0, def.color).box(w + 0.3, 0.4, d + 0.3, 0, h - 0.1, 0, 0x4c4a48);
  k.box(w - 0.5, 0.1, d - 0.5, 0, h + 0.1, 0, 0x45474a);
  // Rooftop clutter.
  for (let i = 0; i < Math.max(2, (w * d) / 70); i++) {
    const x = (rng() - 0.5) * (w - 3), z = (rng() - 0.5) * (d - 3);
    if (rng() < 0.6) k.box(1.5, 0.8, 1.2, x, h + 0.5, z, 0x8a8f92).cyl(0.4, 0.4, 0.08, x, h + 0.94, z, 0x33383c);
    else k.cyl(0.18, 0.18, 0.9, x, h + 0.5, z, 0x6c6f70);
  }
  k.box(w * 0.34, 0.03, 0.6, w * 0.1, h + 0.17, d * 0.2, 0x5a5448, { ry: 0.5 });

  const shop = def.sign !== undefined, tall = h > 6;
  if (shop) {
    k.box(w, 0.5, 0.3, 0, 3.3, front + 0.1, trim).box(1.5, 2.4, 0.16, 0, 1.2, front + 0.04, 0x2a2624);
    for (const s of [-1, 1]) {
      const x = s * (w / 4 + 0.4), ww = w / 2 - 2.2;
      k.box(ww + 0.3, 2.1, 0.12, x, 1.6, front + 0.02, 0x3a3733);
      if (rng() < 0.55) k.glowBox(ww, 1.8, 0.05, x, 1.6, front + 0.09, 0x5a4a2c);
      else k.box(ww, 1.8, 0.05, x, 1.6, front + 0.09, 0x1b2226);
      // Boarded up.
      for (let i = 0; i < 3; i++) k.box(ww * 0.95, 0.24, 0.07, x, 1.05 + i * 0.55, front + 0.15, 0x86663f, { rz: (rng() - 0.5) * 0.14 });
      k.box(ww + 0.4, 0.08, 1.1, x, 2.95, front + 0.5, trim, { rx: 0.35 });
    }
  }
  if (tall) {
    for (let y = 5; y < h - 1.4; y += 2.7) {
      const n = Math.floor(w / 2.4);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 2.4, r = rng();
        k.box(1.3, 1.6, 0.1, x, y + 0.5, front + 0.02, 0x3c3935);
        if (r < 0.13) k.glowBox(1.05, 1.35, 0.05, x, y + 0.5, front + 0.07, 0xb98a45);
        else k.box(1.05, 1.35, 0.05, x, y + 0.5, front + 0.07, r < 0.55 ? 0x1d272e : 0x141414);
        if (r > 0.85) k.box(1.4, 0.24, 0.08, x, y + 0.5, front + 0.12, 0x86663f, { rz: 0.4 });
        k.box(1.5, 0.12, 0.24, x, y - 0.36, front + 0.08, 0x6d675e);
      }
      for (const s of [-1, 1]) for (let z = -d / 2 + 2; z < d / 2 - 1; z += 3) k.box(0.08, 1.4, 1.1, (s * w) / 2, y + 0.5, z, 0x1b2329);
    }
  }
  return k.build(material);
}

/** A box of rounds for a gun, told apart by what is in it, or one with something for every gun. */
export function makeAmmo(kind: WeaponId | 'all'): THREE.Group {
  const k = new Kit(), OLIVE = 0x66763c, DARK = 0x24261c, BRASS = 0xe0b04a, RED = 0xc23a2a;
  const crate = () => {
    if (hasModels) { k.model('ammo'); return; }
    k.box(0.66, 0.38, 0.42, 0, 0, 0, OLIVE).box(0.7, 0.08, 0.46, 0, 0.2, 0, 0x46522a);
    for (let i = -2; i <= 2; i++) k.cyl(0.035, 0.045, 0.26, i * 0.11, 0.34, 0, BRASS, {}, 6);
  };
  const shell = (x: number, y: number, z: number) => k.cyl(0.055, 0.055, 0.2, x, y + 0.13, z, RED, {}, 10).cyl(0.06, 0.06, 0.07, x, y, z, BRASS, {}, 10);
  const can = (x: number, y: number, z: number, s: number) => k.cyl(0.24 * s, 0.24 * s, 0.6 * s, x, y, z, 0xb5482a, {}, 14).cyl(0.1 * s, 0.24 * s, 0.12 * s, x, y + 0.36 * s, z, 0xb5482a, {}, 14)
    .cyl(0.25 * s, 0.25 * s, 0.1 * s, x, y + 0.08 * s, z, 0xe8c23a, {}, 14).cyl(0.05 * s, 0.05 * s, 0.14 * s, x, y + 0.48 * s, z, 0x8a8d92, {}, 8).box(0.24 * s, 0.05 * s, 0.05 * s, x, y + 0.54 * s, z, DARK);
  if (kind === 'shotgun') {
    k.box(0.66, 0.3, 0.42, 0, -0.06, 0, 0x8e2f22).box(0.6, 0.02, 0.36, 0, 0.1, 0, DARK).box(0.5, 0.12, 0.02, 0, -0.06, 0.215, 0xe8dc9a);
    for (let i = 0; i < 4; i++) for (const z of [-0.09, 0.09]) shell(-0.225 + i * 0.15, 0.1, z);
  } else if (kind === 'smg') {
    k.box(0.66, 0.24, 0.42, 0, -0.1, 0, OLIVE).box(0.6, 0.02, 0.36, 0, 0.03, 0, DARK);
    // Magazines on end, the top round in sight.
    for (let i = 0; i < 4; i++) k.box(0.09, 0.44, 0.2, -0.225 + i * 0.15, 0.2, 0, 0x4a4f57, { rx: -0.12 }).box(0.05, 0.05, 0.14, -0.225 + i * 0.15, 0.44, -0.03, BRASS, { rx: -0.12 });
  } else if (kind === 'flamethrower') can(0, 0, 0, 1);
  else if (kind === 'chainsaw') {
    if (hasModel('sawgas')) k.model('sawgas');
    else k.box(0.5, 0.5, 0.24, 0, 0, 0, RED).box(0.3, 0.06, 0.06, 0, 0.34, 0, RED).cyl(0.05, 0.05, 0.2, 0.2, 0.32, 0, 0xe8c23a, { rz: -0.6 }, 10);
  }
  else {
    crate();
    if (kind === 'all') { can(0.56, 0, 0, 0.85); for (const z of [-0.12, 0.04, 0.2]) shell(-0.46, -0.16, z); }
  }
  return k.build();
}

export function makeItem(id: ItemId): THREE.Group {
  if (hasModels) return new Kit().model(id).build();
  const k = new Kit();
  if (id === 'medkit') {
    k.box(0.7, 0.42, 0.46, 0, 0, 0, 0xf2efe8)
      .glowBox(0.28, 0.1, 0.48, 0, 0, 0, 0xff4238).glowBox(0.1, 0.28, 0.48, 0, 0, 0, 0xff4238)
      .glowBox(0.4, 0.03, 0.13, 0, 0.215, 0, 0xff4238).glowBox(0.13, 0.03, 0.4, 0, 0.215, 0, 0xff4238);
  } else {
    k.box(0.6, 0.62, 0.26, 0, 0, 0, 0x3d6ea8).box(0.16, 0.2, 0.26, 0.2, 0.38, 0, 0x2c507a).box(0.16, 0.2, 0.26, -0.2, 0.38, 0, 0x2c507a)
      .box(0.44, 0.3, 0.3, 0, 0, 0, 0x7fb1e6);
  }
  return k.build();
}

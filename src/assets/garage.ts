import * as THREE from 'three';
import { around, heightAt, within, type Deck, type LevelDef, type Rect } from '../data/level';
import type { PropId } from '../data/props';
import { rad, type Rng } from '../sim/math';
import { groundAt } from './ground';
import { Kit, mergeModels, shopSign, spill, textPlane } from './kit';
import { hasModels } from './models';
import { makeProp } from './props';

const CONCRETE = { mat: 'concrete' } as const, STEEL = { mat: 'metal' } as const, RUST = { mat: 'rust' } as const;
const GREY = [0x8d897f, 0x827e74, 0x969186], PIPE = 0x5b5f60, TUBE = 0xdfeccf, SICK = 0x59644c;
/** Metres: how thick a floor is, and the wall round it. */
const SLAB = 0.5, WALL = 0.3, RAIL = 1.02;
/** How far apart the columns of the lower floors stand, seen from outside. */
const COLUMN = 5.4;

/** The parts of the garage that are neither props nor something a prop can be. Used by makeProp. */
export function garageProp(id: PropId): THREE.Group | null {
  const k = new Kit();
  if (id === 'pillar') {
    k.box(0.56, 2.9, 0.56, 0, 1.45, 0, 0x8f8b80, CONCRETE);
    // Painted to be seen by drivers, and scraped by those who did not look.
    for (let i = 0; i < 4; i++) k.box(0.58, 0.15, 0.58, 0, 0.32 + i * 0.3, 0, i % 2 ? 0x1b1b1a : 0xa8801e);
    // Reinforcing bars, where the floor above has been left out.
    for (const x of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) k.cyl(0.013, 0.013, 0.28, x, 3, z, 0x5c3a26, { ...RUST, rz: x, rx: z }, 5);
    return k.build();
  }
  if (id === 'booth') {
    const paint = 0x4b6a74;
    k.box(2.4, 0.16, 1.7, 0, 0.08, 0, 0x77736a, CONCRETE).box(2.3, 0.95, 1.6, 0, 0.62, 0, paint, STEEL);
    for (const x of [-1.1, 1.1]) for (const z of [-0.75, 0.75]) k.box(0.09, 1.2, 0.09, x, 1.65, z, 0x39444a, STEEL);
    k.box(2.6, 0.12, 1.9, 0, 2.28, 0, 0x5c625f, STEEL).box(1.9, 0.06, 0.5, 0, 1.13, 0.5, 0x3a332a, { mat: 'wood' });
    k.box(0.42, 0.34, 0.3, 0.5, 1.33, 0.4, 0x24282a, STEEL).glowBox(0.3, 0.2, 0.02, 0.5, 1.35, 0.56, 0x2c5a4c);
    k.box(2.1, 0.2, 0.05, 0, 2.08, 0.84, 0xa8801e, STEEL);
    // The gate that was driven through.
    k.box(0.3, 1.05, 0.3, 1.6, 0.52, 0.2, 0xa8801e, STEEL).box(2.3, 0.1, 0.05, 2.1, 0.5, 1.2, 0xa39c8c, { ...STEEL, ry: 1.1, rz: -0.36 });
    return k.build();
  }
  if (id === 'acunit') {
    k.box(2.5, 0.14, 1.9, 0, 0.1, 0, 0x4a4b48, STEEL).box(2.4, 1.3, 1.8, 0, 0.82, 0, 0x7d817c, { mat: 'paintmetal' });
    for (let i = 0; i < 6; i++) k.box(2.1, 0.05, 0.05, 0, 0.42 + i * 0.16, 0.92, 0x35393a, STEEL);
    for (const x of [-0.6, 0.6]) {
      k.cyl(0.5, 0.5, 0.14, x, 1.52, 0, 0x55595a, STEEL, 18).cyl(0.42, 0.42, 0.03, x, 1.6, 0, 0x101314, {}, 18).cyl(0.1, 0.1, 0.07, x, 1.62, 0, 0x55595a, STEEL, 10);
      for (let a = 0; a < 4; a++) k.box(0.86, 0.02, 0.09, x, 1.62, 0, 0x3a3e40, { ...STEEL, ry: (a * Math.PI) / 4 + x });
    }
    k.cyl(0.06, 0.06, 0.9, 1.35, 0.45, 0.4, PIPE, STEEL).cyl(0.06, 0.06, 1.1, 1.6, 0.1, 0.4, PIPE, { ...STEEL, rz: Math.PI / 2 });
    return k.build();
  }
  return null;
}

/** Everything a garage is made of but its ground, see texturedGround, and what stands on it, see the props of the level. */
export function makeGarage(level: LevelDef, rng: Rng): THREE.Object3D[] {
  const { decks, ramps, walls, lights, below, pitch } = level.storeys!, out: THREE.Object3D[] = [], grey = () => GREY[Math.floor(rng() * GREY.length)];
  const base = (x: number, z: number) => heightAt(level, x, z) ?? 0;

  /** A low wall with a pipe along it, cast in lengths. */
  const parapet = (k: Kit, r: Rect, y: number) => {
    const flat = r.x1 - r.x0 > r.z1 - r.z0, from = flat ? r.x0 : r.z0, to = flat ? r.x1 : r.z1, n = Math.max(1, Math.round((to - from) / COLUMN)), long = (to - from) / n;
    for (let i = 0; i < n; i++) {
      const a = from + long * (i + 0.5), x = flat ? a : (r.x0 + r.x1) / 2, z = flat ? (r.z0 + r.z1) / 2 : a;
      k.box(flat ? long - 0.03 : WALL, RAIL, flat ? WALL : long - 0.03, x, y + RAIL / 2, z, grey(), CONCRETE);
      k.box(flat ? 0.06 : 0.05, 0.2, 0.06, x, y + RAIL + 0.1, z, PIPE, STEEL);
      k.cyl(0.035, 0.035, long, x, y + RAIL + 0.2, z, PIPE, { ...STEEL, [flat ? 'rz' : 'rx']: Math.PI / 2 }, 7);
    }
  };

  /** The floors under this one, seen from the street: open storeys, dark inside, between columns and low walls. */
  const storeysUnder = (k: Kit, d: Deck, i: number, hole?: Rect) => {
    const w = d.x1 - d.x0, deep = d.z1 - d.z0, x = (d.x0 + d.x1) / 2, z = (d.z0 + d.z1) / 2, top = d.y - SLAB;
    for (const r of around({ x0: d.x0 + 1.2, x1: d.x1 - 1.2, z0: d.z0 + 1.2, z1: d.z1 - 1.2 }, hole)) k.box(r.x1 - r.x0, top, r.z1 - r.z0, (r.x0 + r.x1) / 2, top / 2, (r.z0 + r.z1) / 2, 0x0b0c0d);
    for (let j = 0; j < i; j++) {
      const y = decks[j].y;
      for (const side of [-1, 1]) k.box(WALL, RAIL + SLAB, deep, x + side * (w / 2 - WALL / 2), y + (RAIL - SLAB) / 2, z, grey(), CONCRETE);
      for (const [at, out] of [[d.z1 - WALL / 2, -0.96], [d.z0 + WALL / 2, 0.96]]) {
        k.box(w, RAIL + SLAB, WALL, x, y + (RAIL - SLAB) / 2, at, grey(), CONCRETE);
        // A tube still burns here and there, and shows the ceiling round it.
        for (let a = 0; a < 3; a++) if (rng() < 0.6) k.glowBox(1.1, 0.06, 0.1, d.x0 + 4 + rng() * (w - 8), y + 2.5, at + out, rng() < 0.4 ? SICK : TUBE);
      }
    }
    for (let a = 0; a <= 8; a++) for (const at of [d.z0 + 0.62, d.z1 - 0.62]) k.box(0.56, top, 0.56, d.x0 + 0.3 + (a * (w - 0.6)) / 8, top / 2, at, 0x77746b, CONCRETE);
    for (let a = 0; a <= 8; a++) for (const side of [-1, 1]) k.box(0.56, top, 0.56, x + side * (w / 2 - 0.62), top / 2, d.z0 + 0.3 + (a * (deep - 0.6)) / 8, 0x77746b, CONCRETE);
  };

  decks.forEach((d, i) => {
    const k = new Kit(), w = d.x1 - d.x0, hole = ramps.find((r) => r.copy < 0 && within(d, r.x0, r.z0));
    // The ground is drawn over the slab. Without the Blender files there is none, and the slab itself is the floor.
    if (i || !hasModels) for (const r of around(d, hole)) k.box(r.x1 - r.x0, SLAB, r.z1 - r.z0, (r.x0 + r.x1) / 2, d.y - SLAB / 2 - (hasModels ? 0.03 : 0), (r.z0 + r.z1) / 2, 0x7c786e, CONCRETE);
    if (i) storeysUnder(k, d, i, hole);
    parapet(k, { x0: d.x0, x1: d.x1, z0: d.z0, z1: d.z0 + WALL }, d.y);
    if (i) parapet(k, { x0: d.x0, x1: d.x1, z0: d.z1 - WALL, z1: d.z1 }, d.y);
    for (const side of [d.x0, d.x1 - WALL]) parapet(k, { x0: side, x1: side + WALL, z0: d.z0, z1: d.z1 }, d.y);
    // Drains and pipes along the foot of the outer wall.
    for (let n = 0; n < 5; n++) k.cyl(0.05, 0.05, 0.9, d.x0 + 3 + (n * (w - 6)) / 4, d.y + 0.45, d.z0 + WALL + 0.06, 0x5a4030, RUST, 7);
    out.push(k.build());
  });

  for (const r of ramps) {
    const k = new Kit(), w = r.x1 - r.x0, run = r.z1 - r.z0, rise = r.y0 - r.y1, rx = Math.atan(rise / run), long = Math.hypot(run, rise), x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2, y = (r.y0 + r.y1) / 2;
    k.box(w - 0.02, SLAB, long, x, y - SLAB / 2 - (hasModels ? 0.03 : 0), z, 0x7c786e, { ...CONCRETE, rx });
    for (const side of [-1, 1]) {
      const at = x + side * (w / 2 - WALL / 2);
      if (r.copy > 0) {
        // Seen from the floor it rises from: a wall under it, and one to hold on to.
        k.box(WALL, RAIL, long, at, y + RAIL / 2, z, 0x8d897f, { ...CONCRETE, rx }).cyl(0.035, 0.035, long, at, y + RAIL + 0.2, z, PIPE, { ...STEEL, rx: rx + Math.PI / 2 }, 7);
        for (let i = 0; i < 6; i++) { const s = ((i + 0.5) / 6 - 0.5) * run; k.box(0.05, 0.2, 0.06, at, y - (s / run) * rise + RAIL + 0.1, z + s, PIPE, STEEL); }
        for (let i = 0; i < 9; i++) { const tall = ((9 - i) / 9) * rise; k.box(WALL - 0.04, tall, run / 9 - 0.02, at, r.y1 + tall / 2, r.z0 + ((i + 0.5) * run) / 9, i % 2 ? 0x827e74 : 0x8d897f, CONCRETE); }
      } else {
        // Seen from the floor it comes up to: a shaft, with a low wall round its edge.
        k.box(WALL, rise + 0.3, run, at, y - 0.18, z, 0x6d6a62, CONCRETE);
        parapet(k, { x0: at - WALL / 2, x1: at + WALL / 2, z0: r.z0, z1: r.z1 }, r.y0);
      }
    }
    if (r.copy < 0) parapet(k, { x0: r.x0, x1: r.x1, z0: r.z1 - WALL, z1: r.z1 }, r.y0);
    out.push(k.build());
  }

  const solid = new Kit();
  for (const w of walls) {
    const x = (w.x0 + w.x1) / 2, z = (w.z0 + w.z1) / 2, y = base(x, z - 0.4), long = w.x1 - w.x0, deep = w.z1 - w.z0;
    solid.box(long, w.h, deep, x, y + w.h / 2, z, 0x85817a, CONCRETE);
    if (deep < 1 || w.h < 2) continue;
    // Stairs: a steel door toward the aisle, shut for good.
    solid.box(long + 0.2, 0.16, deep + 0.2, x, y + w.h + 0.08, z, 0x6d6a63, CONCRETE).box(1.5, 2.2, 0.1, x, y + 1.1, w.z1 + 0.03, 0x3c4144, STEEL).box(1.24, 2.02, 0.1, x, y + 1.02, w.z1 + 0.07, 0x6e2a22, STEEL)
      .box(0.05, 0.4, 0.09, x + 0.48, y + 1.05, w.z1 + 0.15, 0x9a968c, STEEL).box(1.5, 0.12, 0.06, x, y + 1.25, w.z1 + 0.16, 0x77604a, { mat: 'planks', rz: 0.22 }).box(1.5, 0.12, 0.06, x, y + 0.8, w.z1 + 0.16, 0x77604a, { mat: 'planks', rz: -0.16 });
    solid.glowBox(0.72, 0.24, 0.06, x, y + 2.45, w.z1 + 0.05, 0x2c8f5a);
    const text = textPlane('STAIRS', 0.17, '#0c2416');
    text.position.set(x, y + 2.45, w.z1 + 0.09);
    out.push(text);
  }
  const cool = spill(0xcfe0c4, 1.5), faint = spill(0xb8c8a8, 0.5);
  for (const l of lights) {
    const y = base(l.x, l.z), turn = rad(l.turn), x = l.x + Math.sin(turn) * 0.24, z = l.z + Math.cos(turn) * 0.24;
    solid.box(1.36, 0.1, 0.24, x, y + 2.78, z, 0x6a6c68, { ...STEEL, ry: turn }).glowBox(1.24, 0.06, 0.1, x + Math.sin(turn) * 0.04, y + 2.71, z + Math.cos(turn) * 0.04, l.failing ? SICK : TUBE, { ry: turn });
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 6.5).rotateX(-Math.PI / 2), l.failing ? faint : cool);
    disc.position.set(l.x + Math.sin(turn) * 1.6, y + 0.03, l.z + Math.cos(turn) * 1.6);
    disc.renderOrder = -1;
    out.push(disc);
  }

  // The way in: a beam across it on two posts, with the name of the place.
  const [, second] = walls, left = walls[0].x1, right = second.x0, mid = (left + right) / 2, front = second.z1;
  for (const x of [left - 0.2, right + 0.2]) solid.box(0.5, 3.5, 0.5, x, 1.75, front - 0.2, 0x8f8b80, CONCRETE);
  solid.box(right - left + 1.2, 0.7, 0.5, mid, 3.5, front - 0.2, 0x7c786e, CONCRETE).box(right - left - 0.6, 0.22, 0.08, mid, 2.86, front, 0xa8801e, STEEL);
  for (const x of [left + 1.2, right - 1.2]) solid.cyl(0.012, 0.012, 0.3, x, 3.05, front, 0x2c2c2c);
  const height = textPlane('MAX 2.0 m', 0.17, '#17130a'), sign = shopSign('PARKING', 0x4f9dff, 'failing');
  height.position.set(mid, 2.86, front + 0.06);
  sign.position.set(mid, 3.95, front + 0.1);
  out.push(solid.build(), height, sign);

  // Left on the street below, and never reached.
  const wrecks = new Map<number, THREE.Object3D[]>(), warm = spill(0xffb066, 2.6), ember = spill(0xff7a2a, 4);
  for (const p of below) {
    const model = makeProp(p.prop, rng), key = Math.floor((p.x + 26) / pitch) * 100 + Math.round(p.z / BLOCKS), turn = rad(p.rot ?? 0);
    model.position.set(p.x, groundAt(level, p.x, p.z), p.z);
    model.rotation.y = turn;
    wrecks.set(key, [...(wrecks.get(key) ?? []), model]);
    if (p.prop !== 'lamp' && p.prop !== 'firebarrel') continue;
    const lamp = p.prop === 'lamp', disc = new THREE.Mesh(new THREE.PlaneGeometry(lamp ? 11 : 7, lamp ? 11 : 7).rotateX(-Math.PI / 2), lamp ? warm : ember);
    disc.position.set(p.x + (lamp ? Math.sin(turn) * 1.4 : 0), 0.2, p.z + (lamp ? Math.cos(turn) * 1.4 : 0));
    out.push(disc);
  }
  for (const list of wrecks.values()) out.push(mergeModels(list));
  return out;
}
/** Metres of street whose wrecks are drawn together. */
const BLOCKS = 25;

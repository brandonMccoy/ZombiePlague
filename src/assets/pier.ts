import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CRATE, CRATES, PIECES, PIER, RIVER, STACKS } from '../data/pier';
import { makeRng } from '../sim/math';
import { board } from './city';
import { Kit, makePaint } from './kit';
import { getModel, hasModel, variants } from './models';

/** The old pier of level 9 in metres from its foot, its deck at 0: the timber in the pieces it breaks into, the yard and the ramp, the crane with the arm that falls, containers and floodlights. */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const PAINTS = [0x8a3a26, 0x2c5a70, 0x4a6238, 0xa87420] as const;
/** Holes in the deck the shader can show. */
export const MOST_HOLES = 40;

interface Grain { layer: number; along: number; across: number; turned: boolean; color: THREE.Color }
/** How the docks' own jetty is painted, so that this timber looks the same: which picture, how many of it to a metre, and how light. */
function grain(): Grain | null {
  if (!hasModel('jetty2')) return null;
  const color = new THREE.Color(0, 0, 0); let n = 0, best: Grain | null = null, most = 0;
  for (const { geometry: g } of getModel('jetty2')) {
    const p = g.getAttribute('position'), o = g.getAttribute('normal'), uv = g.getAttribute('uv'), c = g.getAttribute('color'), l = g.getAttribute('layer'), ix = g.index;
    for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
      const [a, b, d] = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
      if (o.getY(a) < 0.9 || p.getY(a) > 0.05) continue;
      const x1 = p.getX(b) - p.getX(a), z1 = p.getZ(b) - p.getZ(a), x2 = p.getX(d) - p.getX(a), z2 = p.getZ(d) - p.getZ(a), det = x1 * z2 - x2 * z1; if (Math.abs(det) < 1e-5) continue;
      color.r += c.getX(a); color.g += c.getY(a); color.b += c.getZ(a); n++;
      if (Math.abs(det) <= most) continue; most = Math.abs(det);
      const slope = (f: (k: number) => number) => { const u = f(b) - f(a), v = f(d) - f(a); return [(u * z2 - v * z1) / det, (v * x1 - u * x2) / det]; }, U = slope((k) => uv.getX(k)), W = slope((k) => uv.getY(k));
      // The boards of the jetty lie along z, like these.
      const turned = Math.abs(U[1]) > Math.abs(W[1]); best = { layer: l.getX(a), along: turned ? U[1] : W[1], across: turned ? W[0] : U[0], turned, color };
    }
  }
  color.multiplyScalar(1 / Math.max(1, n));
  return best;
}

/** Boxes of timber, merged. Each board has a stretch of the grain to itself. */
class Timber {
  private readonly at: number[] = []; private readonly normal: number[] = []; private readonly uv: number[] = []; private readonly color: number[] = []; private readonly index: number[] = [];
  constructor(private readonly grain: Grain | null, private readonly luck: () => number) {}
  /** From z0 to z1. An end that is torn off runs out in a point. */
  board(x: number, wide: number, z0: number, z1: number, y: number, thick: number, tone = 1, torn0 = false, torn1 = false): void {
    const { luck } = this, u = luck(), v = luck(), g = this.grain, base = g?.color ?? new THREE.Color(0.1, 0.075, 0.055), k = tone * (0.72 + luck() * 0.5), warm = 0.94 + luck() * 0.12, tip = (t: boolean, s: number) => (t ? [(luck() - 0.5) * wide * 0.9, s * (0.1 + luck() * 0.45), -thick * luck() * 0.5] : null);
    const a = tip(torn0, -1), b = tip(torn1, 1), h = wide / 2, y0 = y - thick;
    // Corners left and right, at both ends, above and below.
    const corner = (side: number, end: number, top: boolean): number[] => [x + side * h, top ? y : y0, end ? z1 : z0], face = (list: number[][], n: number[], shade = 1) => {
      const from = this.at.length / 3;
      for (const [px, py, pz] of list) { this.at.push(px, py, pz); this.normal.push(...n); const s = pz * (g?.along ?? 0.4) + u, t = (n[1] ? px : py) * (g?.across ?? 0.8) + v; if (g?.turned) this.uv.push(s, t); else this.uv.push(t, s); this.color.push(base.r * k * warm * shade, base.g * k * shade, base.b * k * (2 - warm) * shade); }
      for (let i = 2; i < list.length; i++) this.index.push(from, from + i - 1, from + i);
    };
    const l0 = corner(-1, 0, true), r0 = corner(1, 0, true), l1 = corner(-1, 1, true), r1 = corner(1, 1, true), L0 = corner(-1, 0, false), R0 = corner(1, 0, false), L1 = corner(-1, 1, false), R1 = corner(1, 1, false);
    const top = [l0, l1, ...(b ? [[x + b[0], y + b[2], z1 + b[1]]] : []), r1, r0, ...(a ? [[x + a[0], y + a[2], z0 + a[1]]] : [])];
    face(top, [0, 1, 0]); face([L0, L1, l1, l0], [-1, 0, 0], 0.5); face([r0, r1, R1, R0], [1, 0, 0], 0.5); face([l1, L1, R1, r1], [0, 0, 1], b ? 1.7 : 0.7); face([r0, R0, L0, l0], [0, 0, -1], a ? 1.7 : 0.7);
  }
  /** A beam along x. */
  beam(x0: number, x1: number, z: number, wide: number, y: number, thick: number, tone = 0.7): void {
    const from = this.at.length / 3; this.board(z, wide, x0, x1, y, thick, tone);
    for (let i = from; i < this.at.length / 3; i++) { const a = i * 3, x = this.at[a]; this.at[a] = this.at[a + 2]; this.at[a + 2] = -(-x); const n = this.normal[a]; this.normal[a] = this.normal[a + 2]; this.normal[a + 2] = n; }
    // Mirrored by that, so its faces have to be wound the other way.
    for (let i = 0; i < this.index.length; i += 3) if (this.index[i] >= from) { const o = this.index[i + 1]; this.index[i + 1] = this.index[i + 2]; this.index[i + 2] = o; }
  }
  build(material: THREE.Material): THREE.Mesh | null {
    if (!this.index.length) return null;
    const g = new THREE.BufferGeometry(), n = this.at.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    if (this.grain) g.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(n).fill(this.grain.layer), 1));
    g.setIndex(this.index); const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; return m;
  }
}

/** Where a straight line across the deck at `x` runs through a piece. */
function cross(i: number, x: number): [number, number] | null {
  const p = PIECES[i], out: number[] = [];
  p.forEach(([ax, az], k) => { const [bx, bz] = p[(k + 1) % p.length]; if ((ax <= x) !== (bx <= x)) out.push(az + ((bz - az) * (x - ax)) / (bx - ax)); });
  return out.length > 1 ? [Math.min(...out), Math.max(...out)] : null;
}
function alongX(i: number, z: number): [number, number] | null {
  const p = PIECES[i], out: number[] = [];
  p.forEach(([ax, az], k) => { const [bx, bz] = p[(k + 1) % p.length]; if ((az <= z) !== (bz <= z)) out.push(ax + ((bx - ax) * (z - az)) / (bz - az)); });
  return out.length > 1 ? [Math.min(...out), Math.max(...out)] : null;
}
const holder = (x: number, z: number): number => PIECES.findIndex((_, i) => { const c = cross(i, x); return !!c && z > c[0] && z < c[1]; });

export interface Chunk { root: THREE.Group; x: number; z: number }
/** A place for a light and the glass in front of it. */
export interface Flood { x: number; y: number; z: number; to: { x: number; z: number }; glass: THREE.Mesh[] }

const LONG = 70.5, DEEP = 1.5;
export class PierModel {
  readonly root = new THREE.Group();
  /** The pieces that stay, for now, and what falls between them. */
  readonly pieces: Chunk[] = []; readonly rest: Chunk[] = [];
  readonly crates: THREE.Object3D[] = [];
  readonly floods: Flood[] = [];
  /** Its root end is at the crane, and it runs from there along -x. */
  readonly boom = new THREE.Group(); private readonly stays: THREE.Mesh[] = [];
  readonly load: THREE.Object3D; private readonly rope: THREE.Mesh; private readonly hook: THREE.Object3D;
  readonly fuel: THREE.Mesh[] = [];
  private readonly holes = { value: Array.from({ length: MOST_HOLES }, () => new THREE.Vector3(0, 0, 0)) };
  private readonly lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe4f0ff).multiplyScalar(4) }); private readonly burst = new THREE.MeshBasicMaterial({ color: 0x0a0a0b });
  private readonly own: { dispose(): void }[] = [];

  constructor() {
    this.timber(); this.shore(); this.crane();
    for (const o of CRATES) { const g = new Kit(), names = variants('container'), name = names[(o.tint + 1) % Math.max(1, names.length)]; if (name) g.model(name, 0, 0, 0, { tint: PAINTS[o.tint] }); else g.box(CRATE.long * 2, CRATE.high, CRATE.wide * 2, 0, CRATE.high / 2, 0, PAINTS[o.tint], { mat: 'corrugated' }); const m = g.build(); this.crates.push(m); this.root.add(m); }
    const k = new Kit(), names = variants('container'); if (names.length) k.model(names[0], 0, 0, 0, { tint: 0xa87420 }); else k.box(6.1, 2.6, 2.44, 0, 1.3, 0, 0xa87420); this.load = k.build(); this.root.add(this.load);
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.6 }));
    this.hook = (hasModel('dockspreader1') ? new Kit().model('dockspreader1') : new Kit().box(6, 0.3, 2.2, 0, 0.15, 0, 0x6a5a1c, { mat: 'metal' })).build(); this.root.add(this.rope, this.hook);
    this.root.traverse((o) => { if (o instanceof THREE.Mesh) this.own.push(o.geometry); });
  }

  /** Every board of the deck, cut where it is going to break. */
  private timber(): void {
    const luck = makeRng(4107), g = grain(), wood = makePaint(), base = wood.onBeforeCompile, { holes } = this;
    wood.onBeforeCompile = (s, r) => {
      base.call(wood, s, r); s.uniforms.holes = holes;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDeck;').replace('#include <project_vertex>', '#include <project_vertex>\nvDeck = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vDeck; uniform vec3 holes[${MOST_HOLES}];`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        for (int i = 0; i < ${MOST_HOLES}; i++) { if (holes[i].z <= 0.0) break; vec2 o = vDeck.xz - holes[i].xy; float row = floor(vDeck.x * 4.4), way = fract(sin(row * 12.9898 + float(i) * 4.1) * 43758.5453); if (abs(o.x) < holes[i].z && abs(o.y) < sqrt(max(0.0, holes[i].z * holes[i].z - o.x * o.x)) * (0.75 + 0.5 * way) + 0.1 * fract(vDeck.x * 9.0)) discard; }`);
    };
    wood.customProgramCacheKey = () => 'pier-timber'; this.own.push(wood);
    const pieces = PIECES.map(() => new Timber(g, luck)), rest = new Map<string, { t: Timber; x: number; z: number; n: number }>();
    const spare = (x: number, z: number): Timber => { const mid = Math.abs(z) < 3 ? 0 : Math.sign(z), key = `${Math.floor((x + 62) / 4.6)},${mid}`; let o = rest.get(key); if (!o) rest.set(key, (o = { t: new Timber(g, luck), x: 0, z: 0, n: 0 })); o.x += x; o.z += z; o.n++; return o.t; };
    const step = 0.2222, { trunk, head } = PIER;
    for (let x = head.x0 + step / 2; x < trunk.x1; x += step) {
      const wide = x < head.x1, z0 = wide ? head.z0 : trunk.z0, z1 = wide ? head.z1 : trunk.z1, cuts: [number, number, number][] = [];
      for (let i = 0; i < PIECES.length; i++) { const c = cross(i, x); if (c) cuts.push([Math.max(z0, c[0]) + (c[0] > z0 + 0.3 ? (luck() - 0.5) * 0.5 : 0), Math.min(z1, c[1]) + (c[1] < z1 - 0.3 ? (luck() - 0.5) * 0.5 : 0), i]); }
      cuts.sort((a, b) => a[0] - b[0]); let z: number = z0;
      const lay = (a: number, b: number, t: Timber, torn0: boolean, torn1: boolean) => { if (b - a < 0.05) return; t.board(x, step - 0.016, a - (a === z0 ? luck() * 0.1 : 0), b + (b === z1 ? luck() * 0.1 : 0), luck() * 0.02 - 0.012, 0.09, 1, torn0, torn1); };
      for (const [a, b, i] of cuts) { lay(z, a, spare(x, (z + a) / 2), false, false); lay(a, b, pieces[i], a > z0 + 0.4, b < z1 - 0.4); z = b; }
      // Over the gaps the boards come in shorter lengths, so that the chunks they fall in are not too long.
      if (z1 - z > 6) { lay(z, -2.9, spare(x, -5), false, false); lay(-2.9, 2.9, spare(x, 0), false, false); lay(2.9, z1, spare(x, 5), false, false); } else lay(z, z1, spare(x, (z + z1) / 2), false, false);
    }
    // Beams under it, a heavy one along each edge on top, and the piles.
    const run = (z: number, x0: number, x1: number, wide: number, y: number, thick: number, tone: number) => { let x = x0; const spans = PIECES.map((_, i) => ({ i, c: alongX(i, z) })).filter((o) => o.c).map((o) => ({ i: o.i, a: Math.max(x0, o.c![0]), b: Math.min(x1, o.c![1]) })).filter((o) => o.b > o.a).sort((a, b) => a.a - b.a); for (const { i, a, b } of [...spans, { i: -1, a: x1, b: x1 }]) { for (let s = x; s < a - 0.02; s += 4.6) spare(Math.min(s + 0.1, a), z).beam(s, Math.min(a, s + 4.6), z, wide, y, thick, tone); if (i >= 0) pieces[i].beam(a, b, z, wide, y, thick, tone); x = b; } };
    for (const z of [-7.3, -5.2, -3.5, -1.2, 1.2, 3.5, 5.2, 7.3]) run(z, head.x0, trunk.x1, 0.2, -0.1, 0.3, 0.6);
    for (const z of [-9.2, 9.2]) run(z, head.x0, head.x1, 0.2, -0.1, 0.3, 0.6);
    for (const s of [-1, 1]) { run(s * 7.86, head.x1, trunk.x1, 0.22, 0.2, 0.2, 0.75); run(s * 9.46, head.x0, head.x1, 0.22, 0.2, 0.2, 0.75); }
    const add = (o: THREE.Group, c: { x: number; z: number }) => { o.position.set(c.x, 0, c.z); this.root.add(o); return { root: o, ...c }; }, centred = (m: THREE.Mesh | null, c: { x: number; z: number }) => { const o = new THREE.Group(); if (m) { m.geometry.translate(-c.x, 0, -c.z); o.add(m); } return o; };
    pieces.forEach((t, i) => { const c = i === PIECES.length - 1 ? { x: -47.8, z: 0 } : { x: PIECES[i].reduce((a, p) => a + p[0], 0) / PIECES[i].length, z: PIECES[i].reduce((a, p) => a + p[1], 0) / PIECES[i].length }; this.pieces.push(add(centred(t.build(wood), c), c)); });
    for (const o of rest.values()) { const c = { x: o.x / o.n, z: o.z / o.n }; this.rest.push(add(centred(o.t.build(wood), c), c)); }
    // Piles stay in the river when the deck above them is gone, those in the way of the boat do not.
    const still = new Kit(), pile = (x: number, z: number, high: number, r = 0.2) => still.cyl(r * 0.94, r, high + 7, x, high / 2 - 3.5, z, 0x4a3a28, { mat: 'bark', rx: (luck() - 0.5) * 0.03, rz: (luck() - 0.5) * 0.03 }, 11).cyl(r * 1.07, r * 1.1, 1.1, x, RIVER + 0.15, z, 0x1a2416, { mat: 'mud' }, 11);
    for (let x = -60.5; x < 1; x += 4.4) for (const z of x < head.x1 ? [-8.9, -4.6, 4.6, 8.9] : [-7.4, -4.6, 4.6, 7.4]) pile(x, z, holder(x, z) >= 0 ? -0.12 : -0.4 - luck() * 0.5);
    for (const [x, z] of [[-62.4, -8], [-62.4, 0], [-62.4, 8], [-52, 10], [-44, -10], [-20, 8.5], [-33, -8.5], [-6, 8.5]]) pile(x, z, 0.95, 0.24);
    // Old tyres along the river side, a ladder nobody trusts, bollards with rope.
    for (const [x, z, a] of [[-55, 9.75, 0], [-48, 9.75, 0], [-26, 8.15, 0], [-12, 8.15, 0]]) { const t = new THREE.TorusGeometry(0.36, 0.13, 8, 18); t.rotateY(a); t.translate(x, -0.55, z); this.tyres.push(t); }
    this.root.add(still.build()); const rubber = new THREE.Mesh(mergeGeometries(this.tyres), new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.92 })); rubber.castShadow = true; this.root.add(rubber);
  }
  private readonly tyres: THREE.BufferGeometry[] = [];

  /** The concrete yard on the shore, the ramp for boats beside the pier, and the way out. */
  private shore(): void {
    const k = new Kit(), luck = makeRng(77), { ramp, yard } = PIER;
    for (let x = 2; x < 62; x += 5) for (let z = -62; z < 40; z += 5) { const c = 0.82 + luck() * 0.26, tone = new THREE.Color(0x6e6b64).multiplyScalar(c).getHex(); k.box(4.97, 0.5, 4.97, x + 2.5, -0.25 - luck() * 0.012, z + 2.5, tone, { mat: luck() < 0.3 ? 'broken' : 'concrete' }); }
    // Its face to the river.
    for (let z = -62; z < 40; z += 4) k.box(0.5, 4, 4, 1.98, -2.03, z + 2, 0x55524a, { mat: 'concrete' }).box(0.62, 1.1, 4, 1.96, RIVER + 0.1, z + 2, 0x1c2618, { mat: 'mud' });
    for (let z = 15; z < 40; z += 3) k.cyl(0.16, 0.2, 0.5, 2.7, 0.25, z, 0x2a2620, { mat: 'rust' }, 12);
    // The ramp.
    const long = ramp.x1 - ramp.x0, a = Math.atan2(2.7, long), mid = (ramp.x0 + ramp.x1) / 2, deep = ramp.z1 - ramp.z0, zc = (ramp.z0 + ramp.z1) / 2;
    for (let i = 0; i < 8; i++) { const x = ramp.x0 + ((i + 0.5) / 8) * long, y = ((x - ramp.x1) / long) * 2.7; k.box(long / 8 / Math.cos(a) - 0.03, 0.4, deep, x, y - 0.2, zc, i < 3 ? 0x2b3324 : i < 4 ? 0x4a4a3e : 0x66635b, { mat: i < 3 ? 'mud' : 'concrete', rz: a }); }
    for (const s of [-1, 1]) k.box(long, 0.5, 0.35, mid, -1.1, zc + s * (deep / 2 + 0.1), 0x5a574f, { mat: 'concrete', rz: a });
    k.box(long + 2, 3, deep, mid - 1, -3.6, zc, 0x24241f, { mat: 'mud' });
    // Yellow lines, worn off in places.
    for (let i = 0; i < 26; i++) if (luck() < 0.7) k.box(1.1, 0.012, 0.13, 3.4 + (i % 13) * 2.1, 0.006, i < 13 ? -13.6 : 5.2, 0x8a6a14, { mat: 'plain' });
    const names = variants('container'), box = (x: number, y: number, z: number, rot: number, tint: number) => (names.length ? k.model(names[Math.floor(luck() * names.length)], x, y, z, { ry: rot, tint }) : k.box(6.1, 2.6, 2.44, x, y + 1.3, z, tint, { ry: rot }));
    for (const o of STACKS) for (let i = 0; i < o.many; i++) box(o.x + (luck() - 0.5) * 0.1 * i, i * CRATE.high, o.z + (luck() - 0.5) * 0.1 * i, (o.rot * Math.PI) / 180, PAINTS[(o.tint + i * 3) % 4]);
    const put = (name: string, x: number, z: number, rot = 0, y = 0) => { if (hasModel(name)) k.model(name, x, y, z, { ry: (rot * Math.PI) / 180 }); };
    put('forklift1', 24.5, 8.4, 215); put('pallets1', 21, 9.2, 20); put('pallets2', 12.4, 7.4, -30); put('ropecoil1', 4, 9); put('netheap1', 5.4, 11.8, 40); put('netheap2', 3.6, -9.2, 100); put('crabpots1', 9.5, 10.6, 10); put('crabpots2', -1.2, 6.7, 95, 0); put('wreckboat1', 5.6, -34, 60); put('zoojunk2', 14, -30, 0);
    for (const [x, z] of [[-59.6, -8.6], [-59.6, 8.4], [-49.2, -8.7], [3.4, 7], [3.4, -7.6]]) put('bollard1', x, z);
    // The gate to the road, and where that goes.
    put('dockgatebroken1', PIER.leave + 2.2, -8.6, 90);
    this.root.add(k.build()); const sign = board('SPORTS ARENA', 7.4, 1.05, '#1b3a2a', '#d9d2b8', undefined, 1.1, 'STRAIGHT AHEAD   1 MILE'); sign.position.set(PIER.leave + 3, 5.2, -8.6); sign.rotation.y = -0.6; this.root.add(sign);
    const legs = new Kit(); for (const s of [-1, 1]) legs.box(0.16, 5, 0.16, PIER.leave + 3 + s * 2.9, 2.5, -8.6 + s * 2, 0x3c3a36, { mat: 'rust' }); this.root.add(legs.build());
    const wet = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.04, transparent: true, opacity: 0.72, envMapIntensity: 1.4 }), pools = Array.from({ length: 11 }, () => { const r = 0.6 + luck() * 1.9, s = new THREE.Shape(); for (let i = 0; i < 26; i++) { const t = (i / 26) * Math.PI * 2, d = r * (0.8 + 0.2 * Math.sin(t * 3 + r * 9) + 0.12 * Math.sin(t * 5 + r)); if (i) s.lineTo(Math.cos(t) * d * 1.5, Math.sin(t) * d); else s.moveTo(d * 1.5, 0); } return new THREE.ShapeGeometry(s, 1).rotateX(-Math.PI / 2).translate(4 + luck() * 22, 0.008, yard.z0 + 5 + luck() * 30); });
    const puddles = new THREE.Mesh(mergeGeometries(pools), wet); puddles.receiveShadow = true; this.root.add(puddles);
    // Floodlights: at the edge of the pier behind the fight, and one on the shore.
    const lamps: [number, number, number, number, number][] = [[-9, -8.9, -9, 0, 7], [-25, -8.9, -25, 0, 7], [-41, -10.4, -41, 0, 7], [-57, -10.4, -55, 0, 7], [5, -10.6, 3, 0, 7]];
    for (const [x, z, tx, tz, h] of lamps) {
      const way = Math.atan2(tx - x, tz - z), g = (hasModel('floodtower1') ? new Kit().model('floodtower1') : new Kit().box(0.2, h, 0.2, 0, h / 2, 0, 0x3a3a38)).build(), glass: THREE.Mesh[] = []; g.position.set(x, 0, z); g.rotation.y = way;
      for (const s of [-0.6, 0, 0.6]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.28), this.lit); o.position.set(s, 7.03, 0.215); o.rotation.set(0.66, 0, 0); g.add(o); glass.push(o); }
      // It stands on a pile of its own.
      if (x < 2) g.add(new Kit().cyl(0.34, 0.38, 7, 0, -3.55, 0, 0x3c3022, { mat: 'bark' }, 12).build());
      this.root.add(g); this.floods.push({ x: x + Math.sin(way) * 0.5, y: 6.9, z: z + Math.cos(way) * 0.5, to: { x: tx, z: tz }, glass });
    }
  }
  flood(on: boolean): void { for (const f of this.floods) for (const o of f.glass) o.material = on ? this.lit : this.burst; }

  /** An old luffing crane: a house on a pedestal, a gallows behind it, and seventy metres of lattice. */
  private crane(): void {
    const { crane: c } = PIER, k = new Kit(), rust = 0x7a3a1c, paint = 0x8a6a20;
    k.cyl(1.5, 1.7, 3, c.x, 1.5, c.z, 0x5c5952, { mat: 'concrete' }, 20).cyl(1.75, 1.75, 0.35, c.x, 3.2, c.z, rust, { mat: 'rust' }, 24).box(5.6, 0.4, 3.2, c.x + 1.2, 3.55, c.z, rust, { mat: 'rust' }).box(3.6, 2.5, 2.9, c.x + 2, 5, c.z, paint, { mat: 'paintmetal' }).box(1.2, 1.9, 2.9, c.x + 4.4, 4.7, c.z, 0x4a4844, { mat: 'concrete' }).box(1.3, 1.9, 1.2, c.x - 0.8, 4.7, c.z + 1.4, paint, { mat: 'paintmetal' });
    const rod = (a: THREE.Vector3, b: THREE.Vector3, w: number, color: number, into: THREE.BufferGeometry[]) => { const d = b.clone().sub(a), g = new THREE.BoxGeometry(w, d.length(), w); g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1))); void color; into.push(g); };
    const frame: THREE.BufferGeometry[] = []; for (const s of [-1, 1]) { rod(V(c.x + 0.4, 3.6, c.z + s * 1.3), V(c.x + 2, 15, c.z + s * 0.35), 0.24, rust, frame); rod(V(c.x + 4.4, 3.6, c.z + s * 1.3), V(c.x + 2, 15, c.z + s * 0.35), 0.18, rust, frame); }
    for (const y of [6.5, 9.5, 12.5]) rod(V(c.x + 0.4 + (y - 3.6) * 0.14, y, c.z - 1.1), V(c.x + 0.4 + (y - 3.6) * 0.14, y, c.z + 1.1), 0.14, rust, frame);
    const iron = new THREE.MeshStandardMaterial({ color: 0x6a3a1a, roughness: 0.78, metalness: 0.35, envMapIntensity: 0.8 }), base = iron.onBeforeCompile; void base;
    iron.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR; float hr(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); } float nr(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hr(i), hr(i + vec3(1,0,0)), f.x), mix(hr(i + vec3(0,1,0)), hr(i + vec3(1,1,0)), f.x), f.y), mix(mix(hr(i + vec3(0,0,1)), hr(i + vec3(1,0,1)), f.x), mix(hr(i + vec3(0,1,1)), hr(i + vec3(1,1,1)), f.x), f.y), f.z); }').replace('#include <color_fragment>', '#include <color_fragment>\nfloat old = nr(vR * 2.3) * 0.6 + nr(vR * 9.0) * 0.4; diffuseColor.rgb = mix(vec3(0.21, 0.135, 0.02), mix(vec3(0.085, 0.028, 0.010), vec3(0.03, 0.014, 0.008), nr(vR * 14.0)), smoothstep(0.40, 0.56, old)) * (0.65 + 0.5 * nr(vR * 5.0));'); };
    this.own.push(iron); const mast = new THREE.Mesh(mergeGeometries(frame), iron); mast.castShadow = true; this.root.add(k.build(), mast);
    // The arm. Its top is a walkway of old grating.
    const arm: THREE.BufferGeometry[] = [], h = DEEP / 2, w = 0.8, bay = 1.5, n = LONG / bay;
    const wide = (x: number) => { const t = Math.min(1, x / 4, (LONG - x) / 5 + 0.45); return Math.max(0.35, t); };
    for (let i = 0; i < n; i++) {
      const x0 = i * bay, x1 = Math.min(LONG, x0 + bay), a = wide(x0), b = wide(x1), low = (t: number) => h - DEEP * t;
      for (const s of [-1, 1]) { rod(V(-x0, h, s * w * Math.max(a, 0.75)), V(-x1, h, s * w * Math.max(b, 0.75)), 0.13, 0, arm); rod(V(-x0, low(a), s * w * a), V(-x1, low(b), s * w * b), 0.13, 0, arm); rod(V(-x0, i % 2 ? h : low(a), s * w * a), V(-x1, i % 2 ? low(b) : h, s * w * b), 0.07, 0, arm); }
      rod(V(-x0, low(a), -w * a), V(-x0, low(a), w * a), 0.07, 0, arm); rod(V(-x0, h, -w * a), V(-x0, h, w * a), 0.08, 0, arm); rod(V(-x0, low(a), (i % 2 ? 1 : -1) * w * a), V(-x1, low(b), (i % 2 ? -1 : 1) * w * b), 0.06, 0, arm);
    }
    const lattice = new THREE.Mesh(mergeGeometries(arm), iron); lattice.castShadow = lattice.receiveShadow = true; const walk = new Kit(), luck = makeRng(9);
    for (let x = 0.4; x < LONG - 0.2; x += 0.34) if (luck() > 0.025) walk.box(0.25, 0.05, 1.5, -x, h + 0.05, (luck() - 0.5) * 0.06, 0x5c4a36, { mat: 'rust', ry: (luck() - 0.5) * 0.05 });
    this.boom.add(lattice, walk.build()); this.root.add(this.boom);
    for (const at of [0.4, 0.93]) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x120f0c, roughness: 0.7 })); o.userData.at = at; this.stays.push(o); this.root.add(o); }
    this.arm(0, 0);
  }
  private readonly tip = V();
  /** `down` runs from 0, over the pier, to 1, where its tip lies on the last piece. */
  arm(down: number, sway: number): void {
    const { crane: c } = PIER, from = V(c.x - 1.2, 4.6 - 2.4 * down, c.z), up = V(c.over.x, c.high, c.over.z), low = V(c.falls.x, 0.33 - DEEP / 2, c.falls.z), to = up.lerp(low, down), way = to.sub(from).normalize(); way.y += sway; way.normalize();
    this.boom.position.copy(from); const x = way.clone().negate(), z = V().crossVectors(x, V(0, 1, 0)).normalize(), y = V().crossVectors(z, x); this.boom.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); this.boom.updateMatrix();
    const head = V(c.x + 2, 15, c.z); this.stays.forEach((o) => { o.visible = down < 0.04; if (o.visible) stretch(o, head, this.along(o.userData.at * LONG, this.tip)); });
  }
  private along(metres: number, out: THREE.Vector3): THREE.Vector3 { return out.set(-metres, 0, 0).applyMatrix4(this.boom.matrix); }
  /** Hangs the container from the arm: where its floor is, and how far it leans. Null once it is gone. */
  hang(o: { x: number; y: number; z: number; lean: number } | null): void {
    this.load.visible = this.rope.visible = this.hook.visible = !!o; if (!o) return;
    const at = this.along(Math.min(LONG, Math.max(2, (this.boom.position.x - o.x) * 1.02)), this.tip); this.load.position.set(o.x, o.y, o.z); this.load.rotation.set(o.lean, 0.1 * o.lean, 0); this.hook.position.set(0, CRATE.high, 0).applyEuler(this.load.rotation).add(this.load.position); this.hook.rotation.copy(this.load.rotation);
    stretch(this.rope, this.hook.position, at);
  }
  /** x and z in the world, and how wide. */
  hole(list: readonly { x: number; z: number; r: number }[]): void { this.holes.value.forEach((v, i) => { const o = list[i]; if (o) v.set(o.x, o.z, o.r); else v.set(0, 0, 0); }); }
  dispose(): void { for (const o of this.own) o.dispose(); }
}
function stretch(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void { const d = b.clone().sub(a), l = d.length(); o.position.copy(a); o.scale.set(1, l, 1); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.divideScalar(Math.max(l, 1e-4))); }

/** How high somebody stands on the fallen arm, in metres from the foot of the pier. 0 beside it. */
export function onArm(x: number, z: number): number {
  const { crane: c } = PIER, k = (x - c.falls.x) / (c.x - c.falls.x), off = Math.abs(z - (c.falls.z + (c.z - c.falls.z) * k)), smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  return (0.4 + 2.5 * Math.max(0, k)) * smooth(c.falls.x - 0.4, c.falls.x + 1.4, x) * (1 - smooth(2, 4.4, x)) * (x < 2 ? 1 - smooth(1.2, 1.7, off) : 1);
}

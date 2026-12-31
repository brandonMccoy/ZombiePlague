import * as THREE from 'three';
import type { Nest } from './sewer';
import { AREAS, COURSE, DROP, GATE, LOADS, SHIP, SHUT } from '../data/docksgear';
import type { LevelDef } from '../data/level';
import type { PropId } from '../data/props';
import { makeRng, rad, type Rng } from '../sim/math';
import { line } from './ads';
import { board, plane } from './city';
import { Kit } from './kit';
import { hasModel, variants } from './models';

/** The docks of level 9, put together from the models of art/dockground.py: stacks, cranes and their loads, shut containers, the market shed, the edge of the quay and the jetty. src/view/docksstage.ts moves what moves. */
const FONT = '"Arial Narrow", Impact, sans-serif', HAND = '"Segoe Print", "Comic Sans MS", cursive';
export const PAINTS = [0x8a3a26, 0x2c5a70, 0x4a6238, 0xa87420, 0x6c6a62, 0x71302a, 0x23485a, 0x8a8478] as const;
const BLOCK = 24;
class Lots {
  private readonly lots = new Map<string, Kit>();
  at(x: number, z: number): Kit { const key = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`; let k = this.lots.get(key); if (!k) this.lots.set(key, (k = new Kit())); return k; }
  build(): THREE.Object3D[] { return [...this.lots.values()].map((k) => k.build()); }
}
const put = (k: Kit, name: string, x: number, y: number, z: number, ry = 0, sx = 1, size: [number, number, number] = [1, 1, 1], tint = 0xffffff, sy = 1): Kit =>
  hasModel(name) ? k.model(name, x, y, z, { ry, sx, sy, tint }) : k.box(size[0] * sx, size[1] * sy, size[2], x, y + (size[1] * sy) / 2, z, tint === 0xffffff ? 0x6a6458 : tint, { ry, mat: 'metal' });
const shine = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
const COLD = shine(0xe4f0ff, 4), WARM = shine(0xffd8a0, 3.2);
export const SIGNAL = { red: shine(0xff2410, 3.2), green: shine(0x30ff58, 2.6), off: shine(0x181410, 1) };

const box = (rng: Rng): string => { const v = variants('container'); return v[Math.floor(rng() * v.length)] ?? 'container1'; };
const price = (i: number) => { const [a, b] = ([['COD', '$4 / LB'], ['SQUID', '$6 / LB'], ['CRAB', 'LIVE  $9'], ['EEL', 'ASK'], ['BAIT', '$1'], ['FRESH TODAY', '']] as const)[i % 6]; return plane(`docks|price|${i % 6}`, 0.62, 0.42, 0, (g, W, H, luck) => { g.fillStyle = '#c8bc98'; g.fillRect(0, 0, W, H); g.fillStyle = '#1c1810'; line(g, a, W / 2, H * (b ? 0.42 : 0.6), W * 0.86, H * 0.32, HAND, 0, 700); if (b) line(g, b, W / 2, H * 0.84, W * 0.8, H * 0.28, HAND, 0, 700); for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(80,10,6,${luck() * 0.5})`; g.beginPath(); g.ellipse(luck() * W, luck() * H, W * 0.05 * luck(), H * 0.09 * luck(), 0, 0, 7); g.fill(); } }); };

type Put = (o: THREE.Object3D, x: number, y: number, z: number, turn?: number, tip?: number) => void;
const DRESSED: Partial<Record<PropId, (add: Put, rng: Rng, name: string) => void>> = {
  floodtower(add) { for (const x of [-0.6, 0, 0.6]) add(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.28), COLD), x, 7.03, 0.215, 0, 38); },
  marketlamp(add) { add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 7), WARM), 0, 3.0, 0.62); },
  fishstall(add, rng) { for (const x of [-1, 0.5]) add(price(Math.floor(rng() * 6)), x + rng() * 0.4, 1.12, 0.3, (rng() - 0.5) * 20, -12); },
};
/** Whatever stands about on the docks that has a light or a sign on it, or is put together here. Null for the rest. */
export function dockProp(id: PropId, rng: Rng): THREE.Group | null {
  if (id === 'dockstack') {
    const k = new Kit(), n = rng() < 0.45 ? 3 : 2;
    for (let i = 0; i < n; i++) put(k, box(rng), (rng() - 0.5) * 0.16, i * 2.6, (rng() - 0.5) * 0.12, rng() < 0.5 ? Math.PI : 0, 1, [6, 2.6, 2.4], PAINTS[Math.floor(rng() * PAINTS.length)]);
    return k.build();
  }
  const make = DRESSED[id], names = make ? variants(id) : [];
  if (!make || !names.length) return null;
  const name = names[Math.floor(rng() * names.length)], g = new Kit().model(name).build();
  make((o, x, y, z, turn = 0, tip = 0) => { o.position.set(x, y, z); o.rotation.set(rad(tip), rad(turn), 0, 'YXZ'); g.add(o); }, rng, name);
  return g;
}
type Lamp = { x: number; y: number; z: number; failing: boolean; color: number; power: number; to?: { x: number; z: number }; far?: number; wide?: number };
/** Lamps for the scene to hand its few lights to. */
export function dockLamps(level: LevelDef): Lamp[] {
  if (!level.docks) return [];
  return level.props.flatMap<Lamp>((p, i) => {
    const a = rad(p.rot ?? 0), s = Math.sin(a), c = Math.cos(a);
    if (p.prop === 'floodtower') return [{ x: p.x + s * 0.4, y: 6.9, z: p.z + c * 0.4, to: { x: p.x + s * 6, z: p.z + c * 6 }, far: 26, wide: 1.05, color: 0xcfdcf0, power: 150, failing: i % 7 === 2 }];
    return p.prop === 'marketlamp' ? [{ x: p.x + s * 0.7, y: 3.0, z: p.z + c * 0.7, color: 0xffc888, power: 60, failing: i % 5 === 1 }] : [];
  });
}

/** The market shed, the edges of the land with the river below them, the jetty, and the arms of the cranes. All of it stays as it is. */
export function dockWalls(level: LevelDef, ground: number): THREE.Object3D[] {
  const lots = new Lots(), rng = makeRng(909), out: THREE.Object3D[] = [];
  for (const p of level.partitions ?? []) {
    const w = p.x1 - p.x0, d = p.z1 - p.z0, along = w >= d, long = along ? w : d, n = Math.max(1, Math.round(long / 2)), step = long / n, mx = (p.x0 + p.x1) / 2, mz = (p.z0 + p.z1) / 2;
    for (let i = 0; i < n; i++) { const s = (i + 0.5 - n / 2) * step, x = along ? mx + s : mx, z = along ? mz : mz + s; put(lots.at(x, z), `tinwall${rng() < 0.6 ? 1 : 2}`, x, ground, z, (along ? 0 : Math.PI / 2) + (rng() < 0.5 ? Math.PI : 0), step / 2, [2, 3, 0.2], 0xffffff, p.h / 3); }
  }
  // Concrete down into the water, 4 m to a piece.
  const edge = (x0: number, z0: number, x1: number, z1: number, ry: number) => { const long = Math.hypot(x1 - x0, z1 - z0), n = Math.round(long / 4), step = long / n; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; put(lots.at(x, z), `quayedge${rng() < 0.6 ? 1 : 2}`, x, ground, z, ry, step / 4, [4, 0.1, 0.4]); } };
  edge(-34, 8, 14, 8, 0); edge(14, -50, 14, 8, Math.PI / 2); edge(14, -50, 26, -50, 0); edge(26, -130, 26, -50, Math.PI / 2);
  const { jetty: j } = AREAS, n = Math.round((j.x1 - j.x0) / 2);
  for (let i = 0; i < n; i++) { const x = j.x0 + 1 + i * 2; put(lots.at(x, j.z0), `jetty${i % 4 === 0 ? 1 : rng() < 0.4 ? 3 : 2}`, x, ground, (j.z0 + j.z1) / 2, 0, 1, [2, 0.1, 8]); }
  put(lots.at(COURSE.moored, j.z1), 'gangway1', COURSE.moored + SHIP.gangway.a, ground + 0.03, COURSE.z - 3.45, 0, 1, [3, 0.06, 1.5]);
  for (const o of LOADS) {
    // From the crane next to it. The arm rises toward its end.
    const cranes = level.props.filter((p) => p.prop === 'dockcrane'), c = cranes.reduce((a, b) => (Math.hypot(a.x - o.x, a.z - o.z) < Math.hypot(b.x - o.x, b.z - o.z) ? a : b)), dx = o.x - c.x, dz = o.z - c.z, far = Math.hypot(dx, dz) + 1.2, rise = BOOM.end - BOOM.foot, long = Math.hypot(far, rise), m = Math.max(2, Math.round(long / 2)), ry = -Math.atan2(dz, dx), k = lots.at(c.x, c.z);
    if (hasModel('dockboom1')) for (let i = 0; i < m; i++) { const t = (i + 0.5) / m; k.model('dockboom1', c.x + (dx / (far - 1.2)) * far * t, ground + BOOM.foot + rise * t, c.z + (dz / (far - 1.2)) * far * t, { ry, rz: Math.atan2(rise, far), sx: long / m / 2 }); }
  }
  for (const [name, x, z, turn] of [['fallentin1', -9, -51.6, 20], ['fallentin2', 23.6, -76, 80], ['fallentin1', -15, -70, 100], ['fallentin2', 6.4, -85.2, -10], ['fallentin1', 19, -84.6, 40]] as const) if (hasModel(name)) lots.at(x, z).model(name, x, ground, z, { ry: rad(turn), sy: 0.55 });
  const sign = board('PIER 9   FISH MARKET', 8.6, 0.95, '#1d3c44', '#d8ceb0', FONT, 0.95, 'OPEN EVERY NIGHT'); sign.position.set(-2, ground + 3.75, -49.86); out.push(sign);
  const posts = new Kit(); for (const x of [-6.2, 2.2]) posts.box(0.16, 4.3, 0.16, x, ground + 2.15, -49.95, 0x3a342a, { mat: 'wood' }); posts.box(8.7, 0.16, 0.12, -2, ground + 3.22, -49.95, 0x3a342a, { mat: 'wood' }); out.push(posts.build());
  return [...lots.build(), ...out];
}
const BOOM = { foot: 10.7, end: 13.4 };

/** A load on its hook. `box` falls, `hook` stays up. Their origin is on the ground below. */
export function hangingLoads(level: LevelDef): { root: THREE.Group; box: THREE.Object3D; hook: THREE.Object3D; lamp: THREE.Mesh; post: THREE.Object3D }[] {
  const rng = makeRng(33); void level;
  return LOADS.map((o) => {
    const root = new THREE.Group(), body = put(new Kit(), box(rng), 0, 0, 0, 0, 1, [6, 2.6, 2.4], o.tint).build(), k = new Kit(), top = BOOM.end + 0.2 - DROP.high;
    put(k, 'dockspreader1', 0, 2.6, 0, 0, 1, [6, 0.3, 2.2]); for (const x of [-0.1, 0.1]) k.cyl(0.018, 0.018, top - 4.7, x, 4.7 + (top - 4.7) / 2, 0, 0x14120f, {}, 5);
    const hook = k.build(); root.add(body, hook); root.position.set(o.x, 0, o.z); root.rotation.y = rad(o.rot);
    const post = new THREE.Group(); post.add(put(new Kit(), 'dockrelease1', 0, 0, 0, 0, 1, [0.5, 1.6, 0.3]).build()); post.position.set(o.box.x, 0, o.box.z);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 7), SIGNAL.red); lamp.position.set(0, 1.72, 0); post.add(lamp);
    const sign = plane('docks|release', 0.4, 0.5, 0, (g, W, H) => { g.fillStyle = '#d09a10'; g.fillRect(0, 0, W, H); g.fillStyle = '#120f0a'; line(g, 'LOAD', W / 2, H * 0.34, W * 0.8, H * 0.24, FONT, 0, 700); line(g, 'RELEASE', W / 2, H * 0.62, W * 0.84, H * 0.24, FONT, 0, 700); g.fillRect(W * 0.12, H * 0.76, W * 0.76, H * 0.08); }); sign.position.set(0, 0.6, 0.16); post.add(sign);
    return { root, box: body, hook, lamp, post };
  });
}
/** Shut containers, each with its two doors, hung at the outer edges. */
export function shutBoxes(): { root: THREE.Group; doors: [THREE.Object3D, THREE.Object3D] }[] {
  return SHUT.map((o) => {
    const root = new THREE.Group(); root.add(put(new Kit(), 'dockbox1', 0, 0, 0, 0, 1, [6, 2.5, 2.4], o.tint).build());
    const leaf = (side: 1 | -1) => { const g = new THREE.Group(); g.add(put(new Kit(), 'dockdoor1', 0, 0, 0, 0, 1, [0.06, 2.4, 1.1], o.tint).build()); g.position.set(2.98, 0, side * 1.13); g.scale.z = side; root.add(g); return g; };
    const doors: [THREE.Object3D, THREE.Object3D] = [leaf(1), leaf(-1)];
    root.position.set(o.x, 0, o.z); root.rotation.y = rad(o.rot - 90);
    return { root, doors };
  });
}
export function marketGate(): { whole: THREE.Object3D; broken: THREE.Object3D } {
  const make = (name: string) => { const g = put(new Kit(), name, 0, 0, 0, 0, 1, [GATE.w, 2.9, 0.1]).build(); g.position.set(GATE.x, 0, GATE.z); return g; };
  return { whole: make('dockgate1'), broken: make('dockgatebroken1') };
}
export const deckThing = (name: 'deckcrate1' | 'decknet1' | 'decklever1'): THREE.Object3D => put(new Kit(), name, 0, 0, 0, 0, 1, [0.9, 0.9, 0.9]).build();
/** What drifts down the river past the boat. */
export function driftwood(): THREE.Object3D[] {
  const rng = makeRng(77), out: THREE.Object3D[] = [];
  for (let i = 0; i < 26; i++) {
    const g = new THREE.Group(), kind = i % 5, k = new Kit();
    if (kind === 0) k.cyl(0.16, 0.2, 3.6, 0, 0, 0, 0x2a2018, { rz: Math.PI / 2, mat: 'wood' }, 9).cyl(0.05, 0.08, 1.1, 0.8, 0.3, 0.1, 0x2a2018, { rz: -0.7, mat: 'wood' }, 6); else if (kind === 1 && hasModel('pallets2')) k.model('pallets1', 0, -0.5, 0); else if (kind === 2) k.box(1.7, 0.06, 0.28, 0, 0.02, 0, 0x4a3c2c, { mat: 'wood' }).box(1.2, 0.06, 0.24, 0.3, 0.06, 0.4, 0x54432e, { ry: 0.5, mat: 'wood' });
    else if (kind === 3 && hasModel('wreckboat3')) k.model('wreckboat3', 0, -0.55, 0); else k.cyl(0.29, 0.29, 0.85, 0, 0, 0, 0x2c4a52, { rz: Math.PI / 2, mat: 'metal' }, 14);
    g.add(k.build()); const side = i % 2 ? 1 : -1; g.position.set((i / 26) * 72 - 36, 0, COURSE.z + side * (7.5 + rng() * 15)); g.rotation.y = rng() * 6.3; out.push(g);
  }
  return out;
}
/** A buoy with its lamp, red to one side of the way and green to the other. */
export function buoy(red: boolean): { root: THREE.Group; lamp: THREE.Mesh } {
  const root = new THREE.Group(), c = red ? 0x7a1c12 : 0x1c5a34, k = new Kit().cyl(0.75, 0.85, 0.6, 0, 0.1, 0, c, { mat: 'metal' }, 16).cyl(0.12, 0.5, 1.9, 0, 1.3, 0, c, { mat: 'metal' }, 6).cyl(0.2, 0.2, 0.1, 0, 2.3, 0, 0x181818, { mat: 'metal' }, 10), lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), red ? SIGNAL.red : SIGNAL.green);
  root.add(k.build()); lamp.position.y = 2.48; root.add(lamp); return { root, lamp };
}

/** A great crab trap that somebody hauled up and nobody emptied. It does what a nest does, see makeNest in sewer.ts: it leans as it is shot, and flies to pieces. */
export function makeTrap(seed: number): Nest {
  const group = new THREE.Group(), luck = (i: number) => { const v = Math.sin((i + seed * 13.7) * 127.1) * 43758.5453; return v - Math.floor(v); };
  const heap = hasModel('crabtrap1') ? new Kit().model('crabtrap1').build() : new Kit().box(1.7, 0.8, 1.7, 0, 0.4, 0, 0x3a4a44).build(); group.add(heap); group.rotation.y = luck(3) * 6.28;
  const bars = Array.from({ length: 18 }, (_, i) => { const m = new Kit().cyl(0.02, 0.02, 0.35 + luck(i) * 0.6, 0, 0, 0, i % 3 ? 0x5a3018 : 0x2c5a4a, { rz: Math.PI / 2, mat: 'metal' }, 6).build(); m.visible = false; group.add(m); return m; });
  let left = 1, gone = 0;
  return {
    group,
    hit(share) { left = share; heap.rotation.set((1 - left) * 0.14, 0, (1 - left) * 0.2); heap.scale.set(1, 1 - (1 - left) * 0.25, 1); },
    burst(t) { gone = t; heap.scale.y = t > 0 ? 0.16 : heap.scale.y; bars.forEach((m, i) => { const a = luck(i + 20) * 6.28, d = 0.6 + luck(i + 40) * 1.8, k = Math.min(1, Math.max(0, t)); m.visible = t > 0; m.position.set(Math.cos(a) * d * k, 0.05 + (1 - k) * 0.5 + (1.2 + luck(i) * 1.6) * 2 * k * (1 - k), Math.sin(a) * d * k); m.rotation.set(0, a + k * 6, (1 - k) * luck(i + 7) * 9); }); },
    // Something in there never stops trying to get out.
    idle(now) { if (!gone) { const j = Math.max(0, Math.sin(now * 0.9 + seed) - 0.82) * 5; heap.position.set(Math.sin(now * 43) * 0.012 * j, Math.abs(Math.sin(now * 31)) * 0.02 * j, 0); } },
  };
}

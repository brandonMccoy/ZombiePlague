import * as THREE from 'three';
import type { LevelDef } from '../data/level';
import type { PropId } from '../data/props';
import { DEN_GATE, DOME, FENCES, GRASS, PENS, RAILS, WEAK } from '../data/zoogear';
import { LAP, trackAt } from '../data/zootrack';
import { makeRng, rad, type Rng } from '../sim/math';
import { board, plane } from './city';
import { line } from './ads';
import { Kit, mergeModels } from './kit';
import { hasModel, variants } from './models';
import { Iceberg } from './rink';
import { asPlants } from '../view/plants';

/** The zoo of level 8, put together from the models of art/zooground.py: walls of its houses, fences, cages, the track, the dome, signs and tall grass. src/view/zoostage.ts moves what moves. */
const SERIF = '"Rockwell", "Bookman Old Style", Georgia, serif', HAND = '"Segoe Print", "Comic Sans MS", cursive';
/** One piece of a wall or fence, stretched to fit. A plain box without the models. */
const piece = (k: Kit, name: string, x: number, z: number, ry: number, sx: number, sy = 1, size: [number, number, number] = [2, 3, 0.3], y = 0): Kit =>
  hasModel(name) ? k.model(name, x, y, z, { ry, sx, sy }) : k.box(size[0] * sx, size[1] * sy, size[2], x, y + (size[1] * sy) / 2, z, 0x6a6458, { ry, mat: 'metal' });
const BLOCK = 24;
/** Many small groups, joined by where they stand, so that what is off screen costs nothing. */
class Lots {
  private readonly lots = new Map<string, Kit>();
  at(x: number, z: number): Kit { const key = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`; let k = this.lots.get(key); if (!k) this.lots.set(key, (k = new Kit())); return k; }
  build(): THREE.Object3D[] { return [...this.lots.values()].map((k) => k.build()); }
}

// ---- signs

const wood = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number, luck: () => number) => void) => plane(`zoo|${key}`, w, h, 0, (g, W, H, luck) => {
  g.fillStyle = '#4a3420'; g.fillRect(0, 0, W, H); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${luck() > 0.5 ? '20,12,6' : '120,90,56'},${0.08 + luck() * 0.16})`; g.fillRect(0, luck() * H, W, 1 + luck() * H * 0.03); }
  draw(g, W, H, luck);
  for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(24,16,8,${0.1 + luck() * 0.3})`; g.beginPath(); g.ellipse(luck() * W, luck() * H, luck() * W * 0.03, luck() * H * 0.05, luck() * 3, 0, 7); g.fill(); }
}, 110);
const WAYS = [['SAFARI PLAINS', 'LION', 'EXIT'], ['PRIMATE HOUSE', 'RESTROOMS', 'SAFARI PLAINS'], ['REPTILE HOUSE', 'AVIARY', 'GIFT SHOP'], ['POLAR BEAR', 'PENGUINS', 'AVIARY']] as const;
const arrow = (text: string, way: number) => wood(`way|${text}|${way}`, 1.5, 0.3, (g, W, H) => { g.fillStyle = '#e6d8a8'; line(g, text, W * (0.5 + way * -0.06), H * 0.72, W * 0.78, H * 0.6, SERIF, 0.02, 700); g.beginPath(); const x = way > 0 ? W * 0.95 : W * 0.05; g.moveTo(x, H / 2); g.lineTo(x - way * W * 0.08, H * 0.22); g.lineTo(x - way * W * 0.08, H * 0.78); g.fill(); });
const NOTES: readonly (readonly [string, string, string])[] = [['PLEASE KEEP YOUR HANDS', 'INSIDE THE FENCE', 'they come to the train'], ['DO NOT TAP', 'ON THE GLASS', 'IT IS ALREADY BROKEN'], ['FEEDING TIME', '11:00   2:00   4:30', 'ALL DAY'], ['WE ARE CLOSED', 'UNTIL FURTHER NOTICE', 'the bear got out']];
const note = (i: number) => { const [a, b, c] = NOTES[i % NOTES.length]; return wood(`note|${i}`, 2.4, 1.35, (g, W, H) => { g.fillStyle = '#e6d8a8'; line(g, a, W / 2, H * 0.3, W * 0.84, H * 0.2, SERIF, 0.02, 700); line(g, b, W / 2, H * 0.55, W * 0.84, H * 0.18, SERIF, 0.02, 700); g.fillStyle = '#8a1510'; g.save(); g.translate(W / 2, H * 0.84); g.rotate(-0.04); line(g, c, 0, 0, W * 0.74, H * 0.22, HAND, 0, 700); g.restore(); }); };
const SPECIES = ['BLACK MAMBA', 'GILA MONSTER', 'KING COBRA', 'GREEN ANACONDA', 'POISON DART FROG', 'KOMODO DRAGON'];
const PANE = new THREE.MeshStandardMaterial({ color: 0x9fc4b8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide }); PANE.name = 'zoopane';
const pane = (w: number, h: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), PANE); m.castShadow = false; return m; };
/** Things that shine by themselves. */
const shine = (color: number, power: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
const WARM = shine(0xffcf90, 3), RED = shine(0xff2a10, 3.4);

type Put = (o: THREE.Object3D, x: number, y: number, z: number, turn?: number) => void;
const DRESSED: Partial<Record<PropId, (put: Put, rng: Rng, name: string) => void>> = {
  zoosign(put, rng) { const set = WAYS[Math.floor(rng() * WAYS.length)]; set.forEach((text, i) => put(arrow(text, i % 2 ? -1 : 1), (i % 2 ? -1 : 1) * 0.2, 2.05 - i * 0.37, 0.135)); },
  zooboard(put, rng) { put(note(Math.floor(rng() * NOTES.length)), 0, 1.45, 0.06); },
  zookiosk(put) { put(board('SNACK SAFARI', 2.6, 0.42, '#2a4a2c', '#f0dc9a', SERIF, 0.9), 0, 2.42, 1.68); },
  cagebox(put) { put(plane('zoo|cagebox', 0.33, 0.52, 0, (g, W, H) => { g.fillStyle = '#d8a010'; g.fillRect(0, 0, W, H); g.fillStyle = '#14110c'; line(g, 'CAGE', W / 2, H * 0.24, W * 0.8, H * 0.2, SERIF, 0, 800); line(g, 'RELEASE', W / 2, H * 0.94, W * 0.86, H * 0.16, SERIF, 0, 800); for (let i = -2; i < 7; i++) { g.beginPath(); g.moveTo(i * W * 0.2, H * 0.36); g.lineTo(i * W * 0.2 + W * 0.1, H * 0.36); g.lineTo(i * W * 0.2 - W * 0.04, H * 0.46); g.lineTo(i * W * 0.2 - W * 0.14, H * 0.46); g.fill(); } }, 220), 0, 1.27, 0.125); },
  zoolamp(put) { put(new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), WARM), 0, 3.66, 0.62); },
  heatlamp(put) { put(new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), RED), 0, 2.36, 0.42); },
  terrarium(put, rng, name) { if (name === 'terrarium1') put(pane(2.86, 1.42), 0, 1.56, 0.6); put(wood(`kind|${Math.floor(rng() * 6)}`, 1.3, 0.3, (g, W, H, luck) => { g.fillStyle = '#e6d8a8'; line(g, SPECIES[Math.floor(luck() * SPECIES.length)], W / 2, H * 0.7, W * 0.86, H * 0.6, SERIF, 0.02, 700); }), 0, 0.52, 0.635); },
  zoogenerator(put) { put(plane('zoo|volts', 0.42, 0.42, 0, (g, W, H) => { g.fillStyle = '#e0b010'; g.fillRect(0, 0, W, H); g.fillStyle = '#100c08'; g.beginPath(); for (const [x, y] of [[0.56, 0.08], [0.26, 0.55], [0.48, 0.55], [0.4, 0.92], [0.74, 0.42], [0.52, 0.42]]) g.lineTo(x * W, y * H); g.fill(); }, 220), 1.05, 1.0, 0.34); put(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), shine(0x60ff50, 2.4)), 0.38, 1.44, 0.6); },
};
/** Whatever stands about in the zoo that has a sign, glass or a light on it. Null for the rest. */
export function zooProp(id: PropId, rng: Rng): THREE.Group | null {
  if (id === 'iceberg' || id === 'iceblock') {
    // The same ice as round the bear's pool.
    const g = new THREE.Group(), block = (x: number, z: number, w: number, h: number, d: number) => { const o = new Iceberg(0, 0, rng).group.children[0]; o.removeFromParent(); const at = new THREE.Group(); at.add(o); at.position.set(x, -0.1, z); at.scale.set(w, h, d); g.add(at); };
    if (id === 'iceblock') { block(-0.3, 0, 0.62, 0.32, 0.55); block(0.55, 0.15, 0.4, 0.2, 0.42); } else { block(-1.1, 0.15, 1.05, 0.85, 1.05); block(1.05, 0, 1.15, 1.15, 1.05); block(0, 0.7, 0.8, 0.42, 0.7); }
    return g;
  }
  const make = DRESSED[id], names = make ? variants(id) : [];
  if (!make || !names.length) return null;
  const name = names[Math.floor(rng() * names.length)], g = new Kit().model(name).build();
  make((o, x, y, z, turn = 0) => { o.position.set(x, y, z); o.rotation.y = rad(turn); g.add(o); }, rng, name);
  return g;
}
/** Lamps for the scene to hand its few lights to. */
export function zooLamps(level: LevelDef): { x: number; y: number; z: number; failing: boolean; color: number; power: number }[] {
  if (!level.zoo) return [];
  const front = (p: { x: number; z: number; rot?: number }, out: number) => ({ x: p.x + Math.sin(rad(p.rot ?? 0)) * out, z: p.z + Math.cos(rad(p.rot ?? 0)) * out });
  // A floodlight on the rock over the lion, for the visitors who came at dusk.
  const flood = { x: -8.5, y: 6.5, z: -9, to: { x: 1, z: -4 }, far: 24, wide: 0.95, color: 0xffb060, power: 260, failing: false };
  return level.props.flatMap<{ x: number; y: number; z: number; failing: boolean; color: number; power: number }>((p, i) => (p.prop === 'zoolamp' ? [{ ...front(p, 0.9), y: 3.7, color: 0xffc078, power: 85, failing: i % 4 === 1 }] : p.prop === 'heatlamp' ? [{ ...front(p, 0.5), y: 2.7, color: 0xff2408, power: 60, failing: false }] : p.prop === 'zoogenerator' ? [{ x: p.x, z: p.z + 1.4, y: 3, color: 0x9ad8ff, power: 30, failing: true }] : [])).concat(flood);
}

// ---- walls

/** Everything built that stays as it is. */
export function zooWalls(level: LevelDef): THREE.Object3D[] {
  const lots = new Lots(), glass: THREE.Object3D[] = [], rng = makeRng(808);
  for (const p of level.partitions ?? []) {
    const w = p.x1 - p.x0, d = p.z1 - p.z0, along = w >= d, long = along ? w : d, n = Math.max(1, Math.round(long / 2)), step = long / n, mx = (p.x0 + p.x1) / 2, mz = (p.z0 + p.z1) / 2;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5 - n / 2) * step, x = along ? mx + s : mx, z = along ? mz : mz + s, ry = (along ? 0 : Math.PI / 2) + (rng() < 0.5 ? Math.PI : 0), broken = rng() < 0.45;
      const name = p.look === 'block' ? `blockwall${rng() < 0.6 ? 1 : rng() < 0.35 ? 2 : 3}` : p.look === 'adobe' ? `adobewall${rng() < 0.7 ? 1 : 2}` : p.look === 'bars' ? 'cagebars1' : `glassframe${broken ? 2 : 1}`;
      piece(lots.at(x, z), name, x, z, ry, step / 2, p.h / 3);
      if (p.look === 'glass' && !broken) { const o = pane(step - 0.1, (p.h / 3) * 2.36); o.position.set(x, (p.h / 3) * 1.74, z); o.rotation.y = ry; glass.push(o); }
    }
  }
  return [...lots.build(), ...(glass.length ? [mergeModels(glass)] : [])];
}

/** Where the track goes through a low fence. */
const GAP = 1.9;
export interface Swing { leaf: THREE.Object3D; x: number; z: number; metres: number }
/** The low green fences, with a gate wherever the train goes through one. */
export function zooRails(): { fixed: THREE.Object3D[]; gates: THREE.Object3D[] } {
  const lots = new Lots(), gates: THREE.Object3D[] = [];
  for (const o of RAILS) {
    const cuts = [14, 76].filter((x) => x > o.x0 && x < o.x1 && o.z0 > -200), spans: [number, number][] = []; let from = o.x0;
    for (const x of cuts) { spans.push([from, x - GAP]); from = x + GAP; const gate = new THREE.Group(), leaf = piece(new Kit(), 'trackgate1', GAP, 0, 0, 1, 1, [3.8, 1, 0.08]).build(); gate.add(leaf); gate.position.set(x - GAP, 0, o.z0); gates.push(gate); }
    spans.push([from, o.x1]);
    for (const [a, b] of spans) { const n = Math.max(1, Math.round((b - a) / 3)), step = (b - a) / n; if (b - a > 0.3) for (let i = 0; i < n; i++) { const x = a + (i + 0.5) * step; piece(lots.at(x, o.z0), 'zoorail1', x, o.z0, 0, step / 3, 1, [3, 1.1, 0.06]); } }
  }
  return { fixed: lots.build(), gates };
}
export function liveFences(): THREE.Object3D[] {
  const lots = new Lots(), rng = makeRng(99);
  for (const o of FENCES) {
    const long = o.z1 - o.z0, n = Math.round(long / 3), step = long / n;
    for (let i = 0; i < n; i++) { const z = o.z0 + (i + 0.5) * step; piece(lots.at(o.x0, z), 'livefence1', o.x0, z, Math.PI / 2, step / 3, 1, [3, 1.9, 0.06]); if (hasModel('liveburn1') && rng() < 0.22) lots.at(o.x0, z).model('liveburn1', o.x0 + (rng() < 0.5 ? 0.12 : -0.12), 0, z, { ry: Math.PI / 2 + (rng() < 0.5 ? Math.PI : 0) }); }
  }
  return lots.build();
}
/** Gates of the cages, hung at their west end. */
export const penGates = (): THREE.Group[] => PENS.map(({ gate: o }) => { const g = new THREE.Group(); g.add(piece(new Kit(), 'cagegate1', o.w / 2, 0, 0, o.w / 2, 1, [2, 2.9, 0.1]).build()); g.position.set(o.x - o.w / 2, 0, o.z); return g; });
export const weakWalls = (): { whole: THREE.Object3D; rubble: THREE.Object3D }[] => WEAK.map((o) => { const make = (name: string, h: number) => { const g = piece(new Kit(), name, 0, 0, 0, o.w / 5.4, 1, [5.4, h, 0.4]).build(); g.position.set(o.x, 0, o.z); return g; }; return { whole: make('weakwall1', 3), rubble: make('weakrubble1', 0.3) }; });
export const denGate = (): { whole: THREE.Object3D; bent: THREE.Object3D } => { const make = (name: string) => { const g = piece(new Kit(), name, 0, 0, 0, DEN_GATE.w / 3.9, 1, [3.9, 2.9, 0.08]).build(); g.position.set(DEN_GATE.x, 0, DEN_GATE.z); return g; }; return { whole: make('lionbars1'), bent: make('lionbarsbent1') }; };

/** Rails all the way round, on a bridge of wood where it is high up. */
export function zooTrack(floor: (x: number, z: number) => number): THREE.Object3D[] {
  const lots = new Lots(), n = Math.round(LAP.metres / 2), step = LAP.metres / n;
  for (let i = 0; i < n; i++) {
    const o = trackAt((i + 0.5) * step), k = lots.at(o.x, o.z); if (o.x > 36 && o.x < 84 && o.z < -213) continue; // The bridge over the bear's pool is his arena's, see polar.ts.
    const ry = -Math.atan2(o.dz, o.dx), rz = Math.atan2(o.dy, Math.hypot(o.dx, o.dz)), high = o.y > 0.35;
    // The rails are 0.18 above the ground, and the path in zootrack.ts runs along their tops.
    if (hasModel('zootrack1')) k.model(high ? 'zoobridge1' : 'zootrack1', o.x, high ? o.y - 0.16 + floor(o.x, o.z) : floor(o.x, o.z) + o.y - 0.02, o.z, { ry, rz, sx: step / 2 }); else k.box(step, 0.1, 1.2, o.x, o.y + 0.12, o.z, 0x4a3a2c, { ry, rz, mat: 'wood' });
    if (o.y > 0.8 && i % 2 === 0 && hasModel('zootrestle1')) { k.model('zootrestle1', o.x, floor(o.x, o.z), o.z, { ry, sy: o.y - 0.2 }); }
  }
  if (hasModel('zoocrossplanks1')) for (const [x, z, ry] of [[14, -60, Math.PI / 2], [76, -80, Math.PI / 2], [76, -164, Math.PI / 2]]) for (const s of [-1, 0, 1]) lots.at(x, z).model('zoocrossplanks1', x, floor(x, z) - 0.03, z + s * 2.96, { ry });
  return lots.build();
}

// ---- the aviary

/** The wall round it, the ribs of its dome, and a net that something large has torn open. */
export function makeDome(): THREE.Object3D[] {
  const lots = new Lots(), m = 72, out: THREE.Object3D[] = [], rng = makeRng(61), turnOf = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), inGap = (a: number) => DOME.gaps.some((g) => Math.abs(turnOf(a, g.at)) < g.half);
  for (let i = 0; i < m; i++) { const a = ((i + 0.5) / m) * Math.PI * 2; if (!inGap(a)) { const x = DOME.x + Math.sin(a) * (DOME.r + 0.2), z = DOME.z + Math.cos(a) * (DOME.r + 0.2); piece(lots.at(x, z), 'domewall1', x, z, a, 1, 1, [2.1, 1.4, 0.3]); } }
  const at = (a: number, up: number) => new THREE.Vector3(DOME.x + Math.sin(a) * Math.cos(up) * (DOME.r + 0.2), Math.sin(up) * DOME.h, DOME.z + Math.cos(a) * Math.cos(up) * (DOME.r + 0.2)), steel = new THREE.MeshStandardMaterial({ color: 0x2c3a33, roughness: 0.62, metalness: 0.6 }), ribs = 16, bars: THREE.Object3D[] = [];
  const tube = (points: THREE.Vector3[], r: number, closed = false) => { const o = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), points.length * 2, r, 5, closed), steel); o.castShadow = true; bars.push(o); };
  // The south side came down long ago, which is as well for whoever looks in from there.
  const gone = (a: number, up: number) => { const south = Math.cos(a) > 0.15; return south && up > 0.12 && up < 1.36; };
  for (let i = 0; i < ribs; i++) { const a = ((i + 0.25) / ribs) * Math.PI * 2; let run: THREE.Vector3[] = []; for (let k = 0; k <= 14; k++) { const up = (k / 14) * 1.5; if (gone(a, up)) { if (run.length > 1) { const last = run[run.length - 1]; run.push(last.clone().add(new THREE.Vector3((rng() - 0.5) * 1.4, 0.5, (rng() - 0.5) * 1.4))); tube(run, 0.075); } run = []; } else run.push(at(a, up)); } if (run.length > 1) tube(run, 0.075); }
  for (const up of [0.38, 0.75, 1.1, 1.42]) { const pts = Array.from({ length: 61 }, (_, i) => ((i / 60) * 2 - 1) * (up > 1.36 ? Math.PI : 1.68) + Math.PI).map((a) => at(a, up)); tube(pts, 0.055); }
  out.push(...lots.build(), mergeModels(bars));
  // The net, as threads.
  const p: number[] = [], add = (a: THREE.Vector3, b: THREE.Vector3) => p.push(...a.toArray(), ...b.toArray()), cols = 150, rows = 34, torn = (c: number, r: number) => { const a = (c / cols) * Math.PI * 2, up = (r / rows) * 1.42; return gone(a, up) || (r < 5 && inGap(a)) || Math.sin(c * 0.21 + 1) + Math.sin(r * 0.55 + c * 0.13) > 1.12; };
  const spot = (c: number, r: number) => { const v = at((c / cols) * Math.PI * 2, 0.06 + (r / rows) * 1.42); v.y -= 0.16 * Math.abs(Math.sin((c / cols) * Math.PI * ribs)) + 0.05 * Math.sin(c * 1.9 + r * 2.3); return v; };
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) { if (torn(c, r)) { if (!torn(c, r + 1) && r + 1 < rows) { const v = spot(c, r + 1); add(v, v.clone().add(new THREE.Vector3(Math.sin(c) * 0.3, -0.5 - (c % 5) * 0.28, Math.cos(c) * 0.3))); } continue; } if (!torn(c + 1, r)) add(spot(c, r), spot(c + 1, r)); if (!torn(c, r + 1)) add(spot(c, r), spot(c, r + 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); out.push(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x39423c, transparent: true, opacity: 0.55 })));
  return out;
}

/** What the penguins swam in, frozen over, with the marks of their feet. */
export function penguinPool(): THREE.Object3D {
  const s = new THREE.Shape(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2, r = 1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 7); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 3.2 * r, Math.sin(a) * 4 * r); }
  const g = new THREE.ShapeGeometry(s, 24).rotateX(-Math.PI / 2), c = document.createElement('canvas'), q = c.getContext('2d')!, rng = makeRng(12); c.width = c.height = 512;
  q.fillStyle = '#6f8f9c'; q.fillRect(0, 0, 512, 512); for (let i = 0; i < 260; i++) { q.fillStyle = `rgba(${rng() < 0.5 ? '210,230,240' : '30,60,76'},${rng() * 0.12})`; q.beginPath(); q.arc(rng() * 512, rng() * 512, 10 + rng() * 60, 0, 7); q.fill(); }
  for (let i = 0; i < 26; i++) { q.strokeStyle = `rgba(225,240,248,${0.3 + rng() * 0.5})`; q.lineWidth = 0.6 + rng() * 1.6; q.beginPath(); let x = rng() * 512, y = rng() * 512, a = rng() * 6.3; q.moveTo(x, y); for (let k = 0; k < 9; k++) { a += (rng() - 0.5) * 0.9; x += Math.cos(a) * 34; y += Math.sin(a) * 34; q.lineTo(x, y); } q.stroke(); }
  for (let i = 0; i < 7; i++) { q.fillStyle = 'rgba(70,8,6,.5)'; q.beginPath(); q.ellipse(rng() * 512, rng() * 512, 12 + rng() * 26, 6 + rng() * 14, rng() * 3, 0, 7); q.fill(); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(0.12, 0.12);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.12, metalness: 0.05, envMapIntensity: 1.3 })); m.position.set(26.6, 0, -211); m.receiveShadow = true; return m;
}

// ---- tall grass

export const MOST_BODIES = 24;
/** Where bodies push the grass aside: x, z, how wide, and how hard. */
export const bodies = { value: Array.from({ length: MOST_BODIES }, () => new THREE.Vector4()) };
export const grassTime = { value: 0 };
let straw: THREE.MeshStandardMaterial | undefined;
function strawMaterial(): THREE.MeshStandardMaterial {
  if (straw) return straw;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { bodies, now: grassTime });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec4 bodies[${MOST_BODIES}]; uniform float now;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);') // Lit like the ground it stands on, or every blade would flicker.
      .replace('#include <project_vertex>', /* glsl */`
        vec4 stands = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vec2 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz; float up = position.y * position.y;
        vec2 lean = vec2(sin(now * 1.1 + root.x * 0.35 + root.y * 0.2) * 0.07 + sin(now * 2.7 + root.x * 1.3) * 0.03, sin(now * 0.8 + root.y * 0.4) * 0.05); float down = 0.0;
        for (int i = 0; i < ${MOST_BODIES}; i++) {
          if (bodies[i].w <= 0.0) continue;
          vec2 off = root - bodies[i].xy; float d = length(off), k = bodies[i].w * smoothstep(bodies[i].z + 0.75, bodies[i].z * 0.35, d);
          lean += off / max(d, 0.08) * k * 0.75 + vec2(sin(now * 17.0 + root.x * 9.0), cos(now * 15.0 + root.y * 9.0)) * 0.05 * k; down = max(down, k);
        }
        stands.xz += lean * up; stands.y -= down * up * 0.42;
        vec4 mvPosition = viewMatrix * stands; gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', '#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0\nvec4 worldPosition = stands;\n#endif');
  };
  m.customProgramCacheKey = () => 'zoostraw';
  return (straw = m);
}
/** One tuft: a dozen blades, some with an ear of seeds. About 1.1 m high. */
function tuft(seed: number): THREE.BufferGeometry {
  const rng = makeRng(seed), p: number[] = [], c: number[] = [], index: number[] = [], dark = new THREE.Color(0x4a3a18), pale = new THREE.Color(0xb39a58), ear = new THREE.Color(0xcdb67c), v = (x: number, y: number, z: number, k: THREE.Color) => { p.push(x, y, z); c.push(k.r, k.g, k.b); return p.length / 3 - 1; };
  for (let i = 0; i < 17; i++) {
    const a = rng() * 6.3, r = rng() * 0.26, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.62 + rng() * 0.55, out = 0.08 + rng() * 0.34, w = 0.006 + rng() * 0.007, s = a + 1.57 + (rng() - 0.5), dx = Math.cos(s) * w, dz = Math.sin(s) * w, ox = Math.cos(a) * out, oz = Math.sin(a) * out, seeds = rng() < 0.4, tone = pale.clone().multiplyScalar(0.65 + rng() * 0.45);
    const mid = dark.clone().lerp(tone, 0.6), b0 = v(x - dx, 0, z - dz, dark), b1 = v(x + dx, 0, z + dz, dark), m0 = v(x + ox * 0.35 - dx, h * 0.55, z + oz * 0.35 - dz, mid), m1 = v(x + ox * 0.35 + dx, h * 0.55, z + oz * 0.35 + dz, mid), k = seeds ? 2 : 0.5, t0 = v(x + ox - dx * k, h, z + oz - dz * k, seeds ? ear : tone), t1 = v(x + ox + dx * k, h, z + oz + dz * k, seeds ? ear : tone);
    index.push(b0, b1, m0, b1, m1, m0, m0, m1, t0, m1, t1, t0);
    if (seeds) index.push(t0, t1, v(x + ox * 1.15, h + 0.13, z + oz * 1.15, ear));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
export function tallGrass(level: LevelDef, floor: (x: number, z: number) => number): THREE.Object3D[] {
  const rng = makeRng(303), kinds = [tuft(1), tuft(2), tuft(3)], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), out: THREE.Object3D[] = [], tint = new THREE.Color(), solid = level.props.filter((o) => ['acacia', 'termites', 'safaritruck', 'haystack', 'boulder', 'trough', 'zoolamp'].includes(o.prop));
  for (const r of GRASS) {
    const lists: THREE.Matrix4[][] = [[], [], []], n = Math.round((r.x1 - r.x0) * (r.z1 - r.z0) * 7);
    for (let i = 0; i < n; i++) {
      const x = r.x0 + rng() * (r.x1 - r.x0), z = r.z0 + rng() * (r.z1 - r.z0), edge = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z) + Math.sin(x * 1.3 + z * 0.7) * 0.5 + Math.sin(z * 2.1 - x) * 0.35;
      if (edge < rng() * 0.9 || solid.some((o) => Math.hypot(o.x - x, o.z - z) < 1) || Math.sin(x * 0.7 + Math.sin(z * 0.5) * 2) + Math.sin(z * 0.8) < -1.45) continue;
      const s = 0.75 + rng() * 0.4; lists[i % 3].push(new THREE.Matrix4().compose(new THREE.Vector3(x, floor(x, z), z), q.clone().setFromAxisAngle(up, rng() * 6.3), new THREE.Vector3(s, s * (0.85 + rng() * 0.3), s)));
    }
    lists.forEach((list, k) => { const m = new THREE.InstancedMesh(kinds[k], strawMaterial(), list.length); list.forEach((o, i) => { m.setMatrixAt(i, o); m.setColorAt(i, tint.setHSL(0.115 + rng() * 0.03, 0.35 + rng() * 0.2, 0.55 + rng() * 0.3)); }); m.receiveShadow = true; m.computeBoundingSphere(); out.push(asPlants(m)); });
  }
  return out;
}

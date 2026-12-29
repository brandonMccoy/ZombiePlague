import * as THREE from 'three';
import { isFair, type Partition } from '../data/funfair';
import type { BuildingDef, LevelDef } from '../data/level';
import type { PropId } from '../data/props';
import { rad, type Rng } from '../sim/math';
import { bulbs, CANDIES, circle, string, WARM, type Bulb } from './bulbs';
import { board, plane } from './city';
import { line } from './ads';
import { Kit, mergeModels, type Paint } from './kit';
import { hasModel, variants } from './models';

/** The amusement park of level 7: painted banners, signs and bulbs on the models of art/funfair.py, and the walls inside its two houses. */
type G = CanvasRenderingContext2D;
type Put = (o: THREE.Object3D, x: number, y: number, z: number, turn?: number, lean?: number) => void;
const SHOW = '"Rockwell Extra Bold", "Rockwell", "Bookman Old Style", Georgia, serif', HORROR = '"Chiller", "Papyrus", "Old English Text MT", Georgia, serif';

/** Rain, soot and flakes on anything painted. */
function grime(g: G, w: number, h: number, luck: () => number, much = 1): void {
  for (let i = 0; i < 40 * much; i++) { const x = luck() * w, y = luck() * h * 0.6, long = (0.1 + luck() * 0.5) * h, run = g.createLinearGradient(0, y, 0, y + long); run.addColorStop(0, `rgba(30,20,12,${0.1 + luck() * 0.25})`); run.addColorStop(1, 'rgba(30,20,12,0)'); g.fillStyle = run; g.fillRect(x, y, 1 + luck() * w * 0.02, long); }
  for (let i = 0; i < 90 * much; i++) { g.fillStyle = luck() > 0.5 ? 'rgba(60,46,32,.4)' : 'rgba(190,176,150,.25)'; g.beginPath(); g.ellipse(luck() * w, luck() * h, 1 + luck() * w * 0.012, 1 + luck() * h * 0.01, luck() * 3, 0, 7); g.fill(); }
}
const frame = (w: number, h: number, colors: readonly number[] = [WARM], apart = 0.26) => bulbs(string([[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0], [-w / 2, -h / 2, 0]], { apart, colors }), undefined, 0.055);
const row = (x0: number, x1: number, y: number, z: number, colors: readonly number[] = [WARM], apart = 0.34) => bulbs(string([[x0, y, z], [x1, y, z]], { apart, colors }), undefined, 0.06);

/** What the show promises. Each is a figure painted on cloth. */
const ACTS: readonly [title: string, back: string, ink: string, draw: (g: G) => void][] = [
  ['STRONGEST MAN DEAD OR ALIVE', '#c9b68a', '#8a1a14', (g) => { g.fillRect(-22, -30, 44, 62); g.beginPath(); g.arc(0, -46, 15, 0, 7); g.fill(); g.fillRect(-20, 30, 15, 44); g.fillRect(5, 30, 15, 44); g.fillRect(-44, -84, 13, 58); g.fillRect(31, -84, 13, 58); g.fillRect(-44, -36, 88, 14); g.fillRect(-74, -92, 148, 7); for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 74, -88, 20, 0, 7); g.fill(); } }],
  ['THE HUMAN KNOT', '#8fa89a', '#3a1546', (g) => { g.lineWidth = 15; g.lineCap = 'round'; g.beginPath(); g.moveTo(-50, 60); g.bezierCurveTo(-70, -60, 60, -70, 46, 14); g.bezierCurveTo(30, 70, -60, 30, -20, -30); g.stroke(); g.beginPath(); g.moveTo(52, 62); g.bezierCurveTo(80, -20, -30, 0, -8, 50); g.stroke(); g.beginPath(); g.arc(-22, -52, 16, 0, 7); g.fill(); }],
  ['TWO FACES ONE HAT', '#c98a5a', '#1c2a4a', (g) => { g.beginPath(); g.ellipse(-20, 12, 34, 46, 0, 0, 7); g.ellipse(24, 12, 34, 46, 0, 0, 7); g.fill(); g.fillRect(-46, -44, 96, 12); g.fillRect(-30, -96, 62, 56); g.fillStyle = '#c98a5a'; for (const x of [-32, -12, 16, 36]) { g.beginPath(); g.arc(x, 4, 5, 0, 7); g.fill(); } g.lineWidth = 5; g.strokeStyle = '#c98a5a'; g.beginPath(); g.arc(-22, 20, 14, 0.2, 2.9); g.stroke(); g.beginPath(); g.arc(26, 42, 14, 3.4, 6); g.stroke(); }],
  ['KNIVES IN THE DARK', '#a8a080', '#14342c', (g) => { g.beginPath(); g.arc(0, 0, 58, 0, 7); g.lineWidth = 9; g.stroke(); for (let i = 0; i < 9; i++) { g.save(); g.rotate((i / 9) * 6.283); g.beginPath(); g.moveTo(-5, -30); g.lineTo(5, -30); g.lineTo(0, -72); g.fill(); g.fillRect(-6, -30, 12, 5); g.fillRect(-3, -28, 6, 16); g.restore(); } }],
  ['TALLER THAN YOUR HOUSE', '#d0b070', '#5a1030', (g) => { g.fillRect(-14, -44, 28, 40); g.beginPath(); g.arc(0, -56, 12, 0, 7); g.fill(); g.fillRect(-12, -86, 24, 20); g.fillRect(-18, -70, 36, 5); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 2, -6); g.lineTo(s * 13, -6); g.lineTo(s * 24, 84); g.lineTo(s * 16, 84); g.fill(); } }],
  ['HOW MANY FIT INSIDE?', '#9ab0b8', '#8a3a10', (g) => { g.beginPath(); g.ellipse(-6, 24, 62, 24, 0, 0, 7); g.fill(); g.beginPath(); g.arc(-14, 2, 32, Math.PI, 0); g.fill(); for (const x of [-38, 34]) { g.beginPath(); g.arc(x, 48, 14, 0, 7); g.fill(); } for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-44 + i * 17, -38 - (i % 2) * 16, 10, 0, 7); g.fill(); } }],
];
const banner = (i: number, w = 2.55, h = 3.1) => plane(`act${i}`, w, h, 0, (g, W, H, luck) => {
  const [title, back, ink, draw] = ACTS[i % ACTS.length], words = title.split(' '), half = Math.ceil(words.length / 2);
  g.fillStyle = back; g.fillRect(0, 0, W, H); const shade = g.createRadialGradient(W / 2, H / 2, W * 0.1, W / 2, H / 2, H * 0.62); shade.addColorStop(0, 'rgba(255,240,200,.35)'); shade.addColorStop(1, 'rgba(60,30,10,.4)'); g.fillStyle = shade; g.fillRect(0, 0, W, H);
  g.strokeStyle = ink; g.lineWidth = W * 0.035; g.strokeRect(W * 0.04, W * 0.04, W * 0.92, H - W * 0.08); g.lineWidth = W * 0.01; g.strokeRect(W * 0.08, W * 0.08, W * 0.84, H - W * 0.16);
  g.save(); g.translate(W / 2, H * 0.53); g.scale(W / 215, W / 215); g.fillStyle = g.strokeStyle = ink; draw(g); g.restore();
  g.fillStyle = ink; line(g, words.slice(0, half).join(' '), W / 2, H * 0.17, W * 0.78, H * 0.12, SHOW, 0, 800); line(g, words.slice(half).join(' '), W / 2, H * 0.93, W * 0.78, H * 0.12, SHOW, 0, 800);
  if (luck() > 0.4) { g.fillStyle = 'rgba(90,6,4,.75)'; for (let k = 0; k < 7; k++) { const x = W * (0.3 + luck() * 0.4), y = H * (0.45 + luck() * 0.2), r = W * (0.01 + luck() * 0.05); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillRect(x - r * 0.25, y, r * 0.5, H * luck() * 0.3); } }
  grime(g, W, H, luck);
}, 80);

const HALLS = [['LUCKY PENNY', 'ARCADE   PRIZES   NO REFUNDS', '#14306a', '#ffe070'], ['ROCKET ROOM', 'PLAY UNTIL YOU DROP', '#4a1050', '#7af0e0']] as const;
type Look = (put: Put, luck: (n: number) => number) => void;
const LOOKS: Partial<Record<string, Look>> = Object.fromEntries([
  ...HALLS.map(([name, small, back, ink], i) => [`arcade${i + 1}`, ((put) => { put(board(name, 9.4, 1.9, back, ink, SHOW, 1.5, small), 0, 4.4, 3.74); put(frame(9.7, 2.1, CANDIES, 0.3), 0, 4.4, 3.8); put(row(-6.9, 6.9, 3.2, 3.84), 0, 0, 0); put(row(-6.9, 6.9, 5.62, 3.84, i ? [0x60e0d0, 0xff50b0] : CANDIES), 0, 0, 0); }) satisfies Look]),
  ...[0, 1].map((n) => [`sideshow${n + 1}`, ((put, luck) => {
    const first = luck(6); for (let i = 0; i < 4; i++) put(banner((first + i + n * 2) % ACTS.length), -4.35 + i * 2.9, 2.5, 0.65);
    put(new Kit().box(7.4, 0.95, 0.12, 0, 0, 0, 0x4a1a14, { mat: 'wood' }).build(), 0, 5.35, 1.55); put(board(n ? 'MARVELS & MISTAKES' : 'THE LIVING ODDITIES', 7.2, 0.8, n ? '#3a1450' : '#7a0f16', '#ffe2a0', SHOW, 1.35), 0, 5.35, 1.62); put(frame(7.4, 0.95), 0, 5.35, 1.66);
    put(row(-5.9, 5.9, 0.9, 3.52, CANDIES), 0, 0, 0); put(row(-5.9, 5.9, 4.44, 1.98), 0, 0, 0);
  }) satisfies Look]),
  ['funfront1', ((put) => {
    for (const [s, text] of [[-1, 'FUN'], [1, 'HOUSE']] as const) { put(board(text, 2.8, 1.1, '#7a0f16', '#ffe070', SHOW, 1.5), s * 6.4, 5.1, 2.72); put(frame(3, 1.3, CANDIES), s * 6.4, 5.1, 2.78); }
    put(bulbs(string(Array.from({ length: 25 }, (_, i) => { const t = -0.3 + (i / 24) * 3.74; return [Math.cos(t) * 2.05, 1.6 + Math.sin(t) * 1.68, 3.72] as const; }), { apart: 0.24, broken: 0.1 }), undefined, 0.075), 0, 0, 0);
    put(row(-7.9, 7.9, 6.05, 2.76, CANDIES), 0, 0, 0);
  }) satisfies Look],
  ['hauntfront1', ((put) => {
    put(plane('lasthouse', 4.6, 1.15, 0.9, (g, W, H, luck) => { g.fillStyle = '#120c10'; g.fillRect(0, 0, W, H); g.fillStyle = '#8af060'; g.shadowColor = '#4ad020'; g.shadowBlur = H * 0.12; line(g, 'The Last House', W / 2, H * 0.72, W * 0.88, H * 0.8, HORROR, 0.02, 700); g.shadowBlur = 0; for (let i = 0; i < 16; i++) g.fillRect(W * (0.08 + luck() * 0.84), H * 0.66, 2 + luck() * 3, H * (0.06 + luck() * 0.24)); grime(g, W, H, luck, 0.6); }), 4.7, 3.55, 3.14, 0, 0);
    put(bulbs(string([[-1.95, 0.4, 3.2], [-1.95, 3.3, 3.2], [1.95, 3.3, 3.2], [1.95, 0.4, 3.2]], { apart: 0.36, colors: [0x70ff50, 0xb050ff], beat: 'flicker', broken: 0.3 }), undefined, 0.06), 0, 0, 0);
  }) satisfies Look],
  ...[1, 2, 3].map((n) => [`boothrow${n}`, ((put) => put(row(-6.9, 6.9, 3.46, -0.1, n === 2 ? CANDIES : [WARM], 0.45), 0, 0, 0)) satisfies Look]),
]) as Partial<Record<string, Look>>;

/** Everything that is painted or shines at the front of a building of the park, already turned with it. */
export function fairSigns(def: BuildingDef, model: string): THREE.Object3D[] {
  const look = LOOKS[model];
  if (!look || !isFair(def.look)) return [];
  const parts: THREE.Object3D[] = [], turn = rad(def.facing ?? 0), pick = Math.abs(Math.floor(def.x0 * 7 + def.z0 * 13));
  look((o, x, y, z, more = 0, lean = 0) => { const at = new THREE.Group(); at.add(o); o.position.set(x, y, z); o.rotation.set(rad(lean), rad(more), 0, 'YXZ'); at.rotation.y = turn; parts.push(at); }, (n) => pick % n);
  return quiet(mergeModels(parts)).children.slice();
}
/** Pictures and bulbs throw no shadow. */
function quiet(g: THREE.Group): THREE.Group { for (const m of g.children) if ((m as THREE.Mesh).material instanceof THREE.MeshBasicMaterial) m.castShadow = m.receiveShadow = false; return g; }

const SHINE = { arcade: [0xffc890, 60, 1.4], sideshow: [0xffb468, 46, -0.6], funfront: [0xffc070, 66, 2.2], hauntfront: [0x8aff70, 34, 1.8] } as const;
export function fairLight(def: BuildingDef): { color: number; power: number; out: number } | null {
  const s = def.look && def.look in SHINE ? SHINE[def.look as keyof typeof SHINE] : null;
  return s ? { color: s[0], power: s[1], out: s[2] } : null;
}

/** Painted boards of any length, in pieces of about 8 m. */
export function boardWall(def: BuildingDef, material: Paint): THREE.Group {
  const wide = def.x1 - def.x0, deep = def.z1 - def.z0, turn = rad(def.facing ?? 0), across = Math.abs(Math.sin(turn)) > 0.5, w = across ? deep : wide, n = Math.max(1, Math.round(w / 8)), k = new Kit(), names = variants('boardwall');
  for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w; k.model(names[((def.paint ?? 0) + i) % names.length], Math.cos(turn) * x, 0, -Math.sin(turn) * x, { ry: turn, sx: w / n / 8 }); }
  return k.build(material);
}

// ---- things in the way

const GAMES = [['RING TOSS', '#7a0f16'], ['POP A BALLOON', '#14306a'], ['LUCKY DUCK', '#0f5a58'], ["KNOCK 'EM DOWN", '#8a2a4a']] as const, FOODS = [['COTTON CANDY', '#a03a68', '#fff0e0'], ['HOT DOGS', '#7a0f16', '#ffd850'], ['POPCORN', '#b07810', '#fff4d8'], ['CANDY APPLES', '#1c5a28', '#ffe2a0']] as const;
const onRoof = (put: Put, text: string, w: number, y: number, z: number, back: string, ink = '#ffe2a0') => { put(new Kit().box(w + 0.1, 0.56, 0.08, 0, 0, 0, 0x4a2a1c, { mat: 'wood' }).build(), 0, y, z - 0.06); put(board(text, w, 0.48, back, ink, SHOW, 1.4), 0, y, z); put(frame(w + 0.06, 0.54), 0, y, z + 0.03); };
const DRESSED: Partial<Record<PropId, (put: Put, n: number) => void>> = {
  gamebooth(put, n) { const [name, back] = GAMES[n]; onRoof(put, name, 4.2, 3.3, 0.1, back); put(row(-2.4, 2.4, 2.36, 0.8, CANDIES, 0.3), 0, 0, 0); },
  foodstand(put, n) { const [name, back, ink] = FOODS[n]; onRoof(put, name, 3.4, 3.25, 0.5, back, ink); put(row(-2, 2, 2.56, 1.8, [WARM], 0.3), 0, 0, 0); },
  shootgallery(put) { put(new Kit().box(6.7, 1, 0.1, 0, 0, 0, 0x3a2418, { mat: 'wood' }).build(), 0, 3.98, 0.2); put(board('DEAD EYE GALLERY', 6.4, 0.84, '#14306a', '#ffe070', SHOW, 1.4, 'SIX SHOTS   SIX DUCKS   ONE PRIZE'), 0, 3.98, 0.27); put(frame(6.6, 0.96, CANDIES), 0, 3.98, 0.3); put(row(-6.9, 6.9, 2.94, 0.56), 0, 0, 0); },
  dollbooth(put) { onRoof(put, 'TAKE ME HOME', 3.8, 3.62, 0.1, '#4a0a12', '#f0d8c0'); put(row(-2.9, 2.9, 2.9, 0.16, [0xff7050], 0.4), 0, 0, 0); },
  ticketkiosk(put) { put(board('TICKETS', 0.66, 0.3, '#7a0f16', '#ffe2a0', SHOW, 1.5), 0, 2.3, 0.89); put(bulbs(string(circle(1.12, 2.5, 16), { apart: 0.22, colors: CANDIES }), undefined, 0.05), 0, 0, 0); },
  smalltent(put, n) { const [name, back] = ([['FORTUNES', '#7a0f16'], ['SHE KNOWS', '#2a1040'], ['LOST CHILDREN', '#0f5a58']] as const)[n]; put(board(name === 'LOST CHILDREN' ? 'LOST AND FOUND' : name, 1.7, 0.34, back, '#ffe2a0', SHOW, 1.4), 0, 2.36, 2.3); put(bulbs(string(circle(2.28, 2.08, 32), { apart: 0.3 }), undefined, 0.05), 0, 0, 0); },
  popcorncart(put) { put(board('POPCORN', 1.3, 0.24, '#7a0f16', '#ffe070', SHOW, 1.5), 0, 1.86, 0.45); put(row(-0.66, 0.66, 1.71, 0.4, [WARM], 0.16), 0, 0, 0); },
  bulbpole(put) { put(bulbs([{ x: 0, y: 4.8, z: 0, size: 0.17 }, ...[0, 1, 2, 3].map((i): Bulb => ({ x: Math.sin(i * 1.571) * 0.16, y: 4.52, z: Math.cos(i * 1.571) * 0.16, color: CANDIES[i], beat: 'chase', phase: i / 4 }))]), 0, 0, 0); },
  rideswitch(put) { put(bulbs([{ x: 0.1, y: 0.62, z: 0.28, color: 0xff2a14, size: 0.035, beat: 'chase' }, { x: -0.12, y: 0.62, z: 0.26, color: 0x40ff60, size: 0.035 }]), 0, 0, 0); },
  crossinglight(put) { put(bulbs([-1, 1].map((s): Bulb => ({ x: s * 0.3, y: 2, z: 0.15, color: 0xff2a14, size: 0.1, beat: 'dead' }))), 0, 0, 0); },
};
/** The signs and bulbs of the park's booths. Null for others. */
export function fairProp(id: PropId, rng: Rng): THREE.Group | null {
  const make = DRESSED[id], names = make ? variants(id) : [];
  if (!make || !names.length) return null;
  const n = Math.floor(rng() * names.length), g = new Kit().model(names[n]).build(), extra: THREE.Object3D[] = [];
  make((o, x, y, z, turn = 0, lean = 0) => { o.position.set(x, y, z); o.rotation.set(rad(lean), rad(turn), 0, 'YXZ'); extra.push(o); }, n);
  g.add(...quiet(mergeModels(extra)).children.slice());
  return g;
}

/** Strings of bulbs from each pole to the ones near it. */
export function festoons(level: LevelDef): THREE.Object3D[] {
  const poles = level.props.filter((p) => p.prop === 'bulbpole'), list: Bulb[][] = [], wire = new Kit();
  poles.forEach((a, i) => poles.slice(i + 1).map((b) => ({ b, far: Math.hypot(a.x - b.x, a.z - b.z) })).filter((o) => o.far < 14).sort((p, q) => p.far - q.far).slice(0, 2).forEach(({ b }, k) => {
    list.push(string([[a.x, 4.55, a.z], [b.x, 4.55, b.z]], { apart: 0.55, colors: (i + k) % 2 ? CANDIES : [WARM], beat: 'steady', sag: 0.85, broken: 0.12 }));
    // The wire itself, in six straight pieces.
    for (let s = 0; s < 6; s++) { const at = (t: number) => new THREE.Vector3(a.x + (b.x - a.x) * t, 4.6 - 0.85 * 4 * t * (1 - t), a.z + (b.z - a.z) * t), p = at(s / 6), q = at((s + 1) / 6), d = q.clone().sub(p), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize())), c = p.add(q).multiplyScalar(0.5); wire.box(0.02, 0.02, d.length(), c.x, c.y, c.z, 0x181410, { rx: e.x, ry: e.y, rz: e.z }); }
  }));
  return list.length ? [bulbs(list.flat(), undefined, 0.07), wire.build()] : [];
}

// ---- walls inside

const paper = (n: number, w: number) => plane(`haunt${n}`, w, 2.1, 0, (g, W, H, luck) => {
  g.fillStyle = ['#3a2440', '#24382c', '#40201e'][n]; g.fillRect(0, 0, W, H);
  for (let x = 0; x < 9; x++) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect((x * W) / 9, 0, W / 18, H); g.fillStyle = 'rgba(200,180,140,.16)'; for (let y = 0; y < 9; y++) { g.beginPath(); g.ellipse(((x + 0.75) * W) / 9, ((y + (x % 2) / 2 + 0.25) * H) / 9, W * 0.018, H * 0.035, 0, 0, 7); g.fill(); } }
  // Where it has peeled, the boards show, and the strip hangs down.
  for (let i = 0; i < 4; i++) { const x = luck() * W * 0.85, y = luck() * H * 0.5, w0 = W * (0.05 + luck() * 0.12), h = H * (0.2 + luck() * 0.4); g.fillStyle = '#15100c'; g.beginPath(); g.moveTo(x, y); for (let k = 0; k <= 6; k++) g.lineTo(x + w0 * (0.8 + luck() * 0.4), y + (h * k) / 6); for (let k = 6; k >= 0; k--) g.lineTo(x - w0 * 0.2 * luck(), y + (h * k) / 6); g.fill(); g.fillStyle = 'rgba(190,176,140,.5)'; g.fillRect(x, y + h, w0, H * 0.05); }
  if (n !== 1) { g.fillStyle = 'rgba(96,6,4,.85)'; const x = W * (0.3 + luck() * 0.3); for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(x + k * W * 0.03, H * 0.4 - Math.sin(k * 0.8) * H * 0.05, W * 0.011, H * 0.05, 0, 0, 7); g.fill(); g.fillRect(x + k * W * 0.03 - 2, H * 0.42, 4, H * (0.1 + luck() * 0.35)); } g.beginPath(); g.ellipse(x + W * 0.06, H * 0.5, W * 0.055, H * 0.06, 0, 0, 7); g.fill(); }
  grime(g, W, H, luck, 1.5);
}, 60);
const GLASS = new THREE.MeshStandardMaterial({ color: 0x46524e, roughness: 0.16, metalness: 0.85 }); GLASS.name = 'mirror';

/** The walls of the haunted house and the mirrors of the fun house, one object for each look. */
export function makePartitions(level: LevelDef): THREE.Object3D[] {
  const all: Record<Partition['look'], THREE.Object3D[]> = { haunt: [], mirror: [], block: [], adobe: [], glass: [], bars: [], tin: [] };
  for (const [i, p] of (level.partitions ?? []).entries()) {
    const w = p.x1 - p.x0, d = p.z1 - p.z0, along = w >= d, long = along ? w : d, thick = along ? d : w, wall = new THREE.Group(), k = new Kit(), n = Math.max(1, Math.round(long / 2.2)), step = long / n, half = thick / 2;
    wall.position.set((p.x0 + p.x1) / 2, 0, (p.z0 + p.z1) / 2); if (!along) wall.rotation.y = Math.PI / 2;
    if (p.look === 'haunt') {
      k.box(long, p.h - 0.08, thick - 0.06, 0, p.h / 2 - 0.04, 0, 0x1a1412, { mat: 'planks' }).box(long, 0.1, thick + 0.06, 0, p.h - 0.05, 0, 0x2a1e18, { mat: 'wood' });
      for (const s of [-1, 1]) {
        k.box(long, 0.74, 0.05, 0, 0.37, s * (half - 0.01), 0x2a1a14, { mat: 'wood' }).box(long, 0.07, 0.09, 0, 0.76, s * half, 0x3a261a, { mat: 'wood' });
        for (let j = 0; j < n; j++) { const o = paper((i + j) % 3, 2.2), x = (j + 0.5 - n / 2) * step; o.scale.set(step / 2.2, (p.h - 0.9) / 2.1, 1); o.position.set(x, 0.8 + (p.h - 0.9) / 2, s * (half - 0.015)); o.rotation.y = s > 0 ? 0 : Math.PI; wall.add(o); if (j) k.box(0.1, 0.72, 0.03, (j - n / 2) * step, 0.37, s * (half + 0.02), 0x3a261a, { mat: 'wood' }); }
      }
    } else {
      const gold = 0xb08a3c, m = Math.max(1, Math.round(long / 1.6)), pane = long / m;
      k.box(long, p.h - 0.1, thick - 0.04, 0, p.h / 2, 0, 0x141210, { mat: 'wood' });
      for (const y of [0.06, p.h - 0.06]) k.box(long + 0.06, 0.12, thick + 0.08, 0, y, 0, gold, { mat: 'metal' });
      // Posts between the panes stand behind the live reflection in the long rows, so they are thin.
      for (let j = 0; j <= m; j++) { const end = j === 0 || j === m; k.box(end ? 0.12 : 0.05, p.h, thick + (end ? 0.08 : 0.02), (j - m / 2) * pane, p.h / 2, 0, gold, { mat: 'metal' }); k.ball(0.075, (j - m / 2) * pane, p.h + 0.05, 0, gold, 1); }
      for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(long - 0.1, p.h - 0.24), GLASS); o.position.set(0, p.h / 2, s * (half - 0.01)); o.rotation.y = s > 0 ? 0 : Math.PI; wall.add(o); }
    }
    wall.add(k.build()); all[p.look].push(wall);
  }
  return Object.values(all).filter((l) => l.length).map((l) => mergeModels(l));
}

/** The boards at the end of the promenade, 12 m along x, and what the wheel leaves of them. */
export function makeFenceEnd() {
  const at = (name: string) => (hasModel(name) ? new Kit().model(name) : new Kit().box(12, 3, 0.2, 0, 1.5, 0, 0x7a1c18)).build(), whole = at('fenceend1'), ruin = at('fenceendbroken1'), group = new THREE.Group();
  ruin.visible = false; group.add(whole, ruin);
  return { group, burst(k: number) { whole.visible = k <= 0; ruin.visible = k > 0; } };
}
/** The film looks for it in both files. */
export { makeParkLights } from './rides';

import * as THREE from 'three';
import { cityLight, cityProp, citySigns } from './city';
import { zooProp } from './zooworld';
import { dockProp } from './docksworld';
import { boardWall, fairLight, fairProp, fairSigns } from './funfair';
import type { BuildingDef, LevelDef } from '../data/level';
import { PROPS, type PropId } from '../data/props';
import { rad, type Rng } from '../sim/math';
import { groundAt } from './ground';
import { Kit, spill, type Paint } from './kit';
import { hasModel, hasModels, variants } from './models';

/** The poor mountain town of level 4. art/town.py and art/towncars.py make the walls, roofs and vehicles; every sign is painted here. */

const FONT = '"Bahnschrift", "DIN Condensed", "Arial Narrow", Arial, sans-serif', SERIF = 'Rockwell, "Rockwell Condensed", Georgia, serif';
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** The same scratches every time, whatever the game's own dice did before. */
const dice = (seed: string) => { let n = 7; for (const c of seed) n = (n * 31 + c.charCodeAt(0)) >>> 0; return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32); };

const pictures = new Map<string, THREE.CanvasTexture>();
/** A picture painted once and kept. */
function picture(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, luck: () => number) => void): THREE.CanvasTexture {
  let map = pictures.get(key);
  if (!map) {
    const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
    draw(c.getContext('2d')!, dice(key));
    map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    pictures.set(key, map);
  }
  return map;
}
/** Text as large as fits. */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, wide: number, tall: number, font = FONT, weight = 700, stroke = false): void {
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${weight} 100px ${font}`;
  const size = Math.min(tall, (wide / g.measureText(text).width) * 100);
  g.font = `${weight} ${size}px ${font}`;
  if (stroke) g.strokeText(text, x, y + size * 0.04); else g.fillText(text, x, y + size * 0.04);
}
/** Dirt, runs of rust and flaked paint. */
function wear(g: CanvasRenderingContext2D, luck: () => number, much = 1): void {
  const { width: w, height: h } = g.canvas;
  for (let i = 0; i < 90 * much; i++) { const x = luck() * w, long = (0.1 + luck() * 0.6) * h, y = luck() * h * 0.5, run = g.createLinearGradient(0, y, 0, y + long); run.addColorStop(0, luck() > 0.4 ? 'rgba(40,30,20,.28)' : 'rgba(110,58,24,.35)'); run.addColorStop(1, 'rgba(60,40,20,0)'); g.fillStyle = run; g.fillRect(x, y, 1 + luck() * 7, long); }
  for (let i = 0; i < 260 * much; i++) { g.fillStyle = luck() > 0.5 ? 'rgba(74,62,48,.5)' : 'rgba(30,26,22,.35)'; g.beginPath(); g.ellipse(luck() * w, luck() * h, 1 + luck() * 6, 1 + luck() * 3.5, luck() * 3, 0, 7); g.fill(); }
}

const materials = new Map<THREE.Texture, THREE.Material>();
const PX = 110;
/** A flat thing with a picture on it, `w` by `h` metres, facing +z. With `bright` it shines by itself. */
function sheet(w: number, h: number, map: THREE.Texture, bright = 0): THREE.Mesh {
  let m = materials.get(map);
  if (!m) materials.set(map, (m = bright ? new THREE.MeshBasicMaterial({ map, color: new THREE.Color(bright, bright, bright) }) : new THREE.MeshStandardMaterial({ map, roughness: 0.85 })));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.receiveShadow = !bright;
  return mesh;
}

interface Look { w: number; h: number; back?: number; ink?: number; edge?: number; font?: string; small?: string; bright?: number }
/** Painted boards, or plastic with tubes behind it when `bright`. `small` is a second line. */
export function board(text: string, { w, h, back = 0x6b5a40, ink = 0xe8dcb8, edge, font = SERIF, small, bright }: Look): THREE.Mesh {
  const map = picture(`${text}|${small}|${w}|${h}|${back}|${bright}`, w * PX, h * PX, (g, luck) => {
    const { width: W, height: H } = g.canvas;
    g.fillStyle = hex(back); g.fillRect(0, 0, W, H);
    if (bright) {
      // Two tubes behind it, one of them nearly gone.
      const shine = g.createLinearGradient(0, 0, W, 0); shine.addColorStop(0, 'rgba(255,250,225,.28)'); shine.addColorStop(0.55, 'rgba(255,250,225,.22)'); shine.addColorStop(0.75, 'rgba(0,0,0,.42)'); shine.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = shine; g.fillRect(0, 0, W, H);
      for (let x = W / Math.round(w / 1.5); x < W - 5; x += W / Math.round(w / 1.5)) { g.fillStyle = 'rgba(20,15,10,.45)'; g.fillRect(x - 1, 0, 2.5, H); }
    } else for (let y = 0; y < H; y += 26) { g.fillStyle = `rgba(${luck() > 0.5 ? '255,240,200' : '20,12,5'},${0.04 + luck() * 0.1})`; g.fillRect(0, y, W, 26); g.fillStyle = 'rgba(15,10,5,.55)'; g.fillRect(0, y, W, 2); }
    g.fillStyle = hex(ink);
    write(g, text, W / 2, H * (small ? 0.4 : 0.5), W * 0.9, H * (small ? 0.62 : 0.82), font);
    if (small) write(g, small, W / 2, H * 0.82, W * 0.8, H * 0.22, FONT);
    if (edge !== undefined) { g.strokeStyle = hex(edge); g.lineWidth = 9; g.strokeRect(9, 9, W - 18, H - 18); }
    wear(g, luck, w * h * (bright ? 0.12 : 0.3));
  });
  return sheet(w, h, map, bright);
}

type Mood = 'steady' | 'failing';
const mood = (state: Mood, seed: number) => { const t = performance.now() / 1000 + seed; return state === 'steady' ? 1 : Math.sin(t * 1.3) + Math.sin(t * 3.7) > 0.9 ? (Math.sin(t * 61) > 0 ? 1 : 0.12) : 1; };
/** Neon tubes, drawn on black and added to what is behind them. */
function neon(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, { state = 'steady', power = 2.4 }: { state?: Mood; power?: number } = {}): THREE.Mesh {
  const map = picture(`neon|${key}|${w}|${h}`, w * PX, h * PX, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.lineJoin = g.lineCap = 'round'; draw(g); });
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.onBeforeRender = () => { material.color.setScalar(power * mood(state, w * 7)); };
  return mesh;
}
/** Bends a tube: a wide glow, the colour, and a white core. */
function tube(g: CanvasRenderingContext2D, color: number, stroke: () => void, size = 7): void {
  g.shadowColor = g.strokeStyle = hex(color); g.shadowBlur = size * 3.4; g.lineWidth = size; stroke(); stroke();
  g.shadowBlur = 0; g.lineWidth = size * 0.36; g.strokeStyle = '#fff'; stroke();
}
const letters = (text: string, color: number, w: number, h: number, state: Mood = 'steady', font = FONT) => neon(`${text}|${color}`, w, h, (g) => tube(g, color, () => write(g, text, g.canvas.width / 2, g.canvas.height / 2, g.canvas.width * 0.86, g.canvas.height * 0.7, font, 700, true), Math.min(8, h * 11)), { state });
/** Light on the wall and the ground in front of a sign. */
function haze(color: number, w: number, h: number): THREE.Mesh {
  const m = spill(color, 2.2);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

/** Adds signs to the front of a shop. z is metres in front of its middle. */
type Put = (o: THREE.Object3D, x: number, y: number, z: number, turn?: number, tilt?: number) => void;
/** Names hang on the front edge of porches and lean back, because the camera looks down and sees little of what is higher. */
const LEAN = -0.42;
const SIGNS: Partial<Record<string, (put: Put) => void>> = {
  bar1(put) {
    put(board('THE SLAG HEAP', { w: 7.4, h: 0.96, back: 0x3a2a1c, ink: 0xd8c08a, edge: 0x8a6a38 }), 0, 3.12, 5.36, 0, LEAN);
    put(letters('COLD BEER', 0xff8a2a, 1.4, 0.5), -4.4, 2.0, 3.86); put(letters('OPEN', 0xff3048, 1.1, 0.5, 'failing'), -1.9, 2.0, 3.86);
    put(haze(0xff8a3a, 11, 4.4).rotateX(-Math.PI / 2), -3, 0.13, 5.4);
  },
  bar2(put) {
    put(board('', { w: 6.6, h: 1.05, back: 0x2c2822 }), 0, 3.14, 5.36, 0, LEAN); put(letters("LONNIE'S TAP", 0x46d6ff, 6.4, 1.05, 'steady', SERIF), 0, 3.15, 5.4, 0, LEAN);
    put(letters('POOL', 0x6aff6a, 1.0, 0.5), -4.4, 2.0, 3.86); put(letters('BEER', 0xff4a3a, 1.2, 0.55, 'failing'), 3.6, 2.0, 3.86);
    put(haze(0x46b6ff, 13, 5).rotateX(-Math.PI / 2), 0, 0.13, 6.2);
  },
  stripclub1(put) {
    const pink = 0xff2a9c, purple = 0x9a3cff;
    put(board('', { w: 4.2, h: 1.7, back: 0x1c141c }), -0.45, 3.92, 6.2, 0, LEAN);
    put(letters('THE VELVET', pink, 4.0, 0.95, 'steady', SERIF), -0.45, 4.28, 6.09, 0, LEAN); put(letters('LANTERN', pink, 3.4, 0.9, 'failing', SERIF), -0.45, 3.58, 6.4, 0, LEAN);
    put(neon('lantern', 1.6, 1.9, (g) => { const { width: W, height: H } = g.canvas, l = (...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i] * W, p[i + 1] * H); g.stroke(); };
      tube(g, purple, () => { l(0.3, 0.36, 0.22, 0.8, 0.78, 0.8, 0.7, 0.36, 0.3, 0.36); l(0.24, 0.36, 0.5, 0.2, 0.76, 0.36, 0.24, 0.36); l(0.16, 0.88, 0.84, 0.88); g.beginPath(); g.arc(W / 2, H * 0.13, W * 0.09, 0, 7); g.stroke(); });
      tube(g, 0xffa030, () => { g.beginPath(); g.moveTo(W * 0.5, H * 0.44); g.quadraticCurveTo(W * 0.68, H * 0.64, W * 0.5, H * 0.74); g.quadraticCurveTo(W * 0.32, H * 0.64, W * 0.5, H * 0.44); g.stroke(); }); }), -6.4, 4.15, 4.5);
    // A tube along the edge of the roof, half of it dead, and round the canopy and the frames of the posters.
    const line = (w: number, color: number, state: Mood = 'steady') => neon(`line${color}`, w, 0.28, (g) => tube(g, color, () => { g.beginPath(); g.moveTo(14, g.canvas.height / 2); g.lineTo(g.canvas.width - 14, g.canvas.height / 2); g.stroke(); }, 6), { state });
    put(line(9, purple), -4.3, 5.05, 4.53); put(line(7.6, purple, 'failing'), 4.6, 5.05, 4.53);
    put(line(4.2, pink), -0.45, 2.95, 6.43);
    for (const [x, words] of [[-6.4, ['LIVE', 'MUSIC', 'FRI SAT']], [5.2, ['COLD', 'DRINKS', '2 FOR 1']]] as const) {
      put(neon(`frame${x}`, 1.8, 2.5, (g) => tube(g, pink, () => g.strokeRect(24, 24, g.canvas.width - 48, g.canvas.height - 48), 6)), x, 1.95, 4.47);
      words.forEach((word, i) => put(letters(word, i === 2 ? 0xffb040 : purple, 1.3, 0.55), x, 2.5 - i * 0.58, 4.46));
    }
    put(haze(pink, 20, 7).rotateX(-Math.PI / 2), 0, 0.03, 7); put(haze(purple, 17, 5), 0, 2.6, 4.44);
  },
  gunstore1(put) {
    put(board('HOLLOW POINT GUNS', { w: 9.6, h: 1.06, back: 0x23301f, ink: 0xe2c97a, edge: 0xb08c3c, small: 'AMMO  ·  KNIVES  ·  BAIT  ·  WE BUY OLD GUNS' }), 0, 3.18, 4.86, 0, LEAN);
    put(letters('GUNS', 0xff3a30, 1.4, 0.6), -4.0, 2.0, 3.55); put(letters('AMMO', 0xffc030, 1.3, 0.5, 'failing'), -2.8, 1.6, 3.55); put(haze(0xff6a3a, 7, 4).rotateX(-Math.PI / 2), -3.5, 0.03, 5);
  },
  liquor1(put) {
    put(board('RIDGE LIQUOR', { w: 8.6, h: 1.2, back: 0xe8b830, ink: 0xa01810, edge: 0xa01810, font: FONT, bright: 1.15 }), 0, 3.22, 4.92, 0, LEAN);
    put(letters('OPEN', 0xff3040, 1.2, 0.5, 'failing'), -4.9, 2.1, 3.86); put(letters('LOTTO', 0x40a0ff, 1.2, 0.45), -3.3, 1.5, 3.86); put(haze(0xffc050, 14, 5.4).rotateX(-Math.PI / 2), -1, 0.03, 6); put(haze(0xffc050, 12, 3), 0, 3.7, 3.73);
  },
  weedshop1(put) {
    put(board('GREEN SEAM', { w: 5.6, h: 1.05, back: 0xe6e2cc, ink: 0x1f6a30, small: 'CANNABIS CO.' }), -1.6, 3.14, 4.32, 0, LEAN);
    const cross = (g: CanvasRenderingContext2D, k: number) => { const { width: W } = g.canvas, a = W * (0.36 + k), b = W * (0.12 + k), c = W - a, d = W - b; g.beginPath(); for (const [x, y] of [[a, b], [c, b], [c, a], [d, a], [d, c], [c, c], [c, d], [a, d], [a, c], [b, c], [b, a], [a, a]]) g.lineTo(x, y); g.closePath(); g.stroke(); };
    put(neon('cross', 1.9, 1.9, (g) => { tube(g, 0x30ff60, () => cross(g, 0)); tube(g, 0x30ff60, () => cross(g, 0.055), 5); }), 3.2, 3.5, 4.2, 0, LEAN); put(haze(0x30ff60, 5, 4), 3.2, 3.7, 3.07); put(haze(0x30ff60, 11, 5).rotateX(-Math.PI / 2), 1, 0.03, 5.4);
    put(letters('OPEN', 0x50ff80, 1.0, 0.42), -2.7, 2.1, 3.02);
  },
  burgers1(put) {
    const face = new THREE.Group(), box = new Kit().box(7.9, 1.5, 0.3, 0, 0, -0.17, 0x8a8478, { mat: 'metal' }).build(); face.add(box, board("BIG DELL'S", { w: 7.6, h: 1.3, back: 0xf0c040, ink: 0xb01c10, edge: 0xb01c10, font: FONT, small: 'BURGERS  ·  SHAKES  ·  SINCE 1971', bright: 1.15 }));
    put(face, 0, 3.85, 5.5, 0, LEAN);
    put(letters('DRIVE THRU', 0xffa030, 1.9, 0.5, 'failing'), 6.1, 2.6, 0.6, 90); put(board('MENU', { w: 1.6, h: 1.2, back: 0x2a2018, ink: 0xf0c040, small: 'DOUBLE DELL  4.99', bright: 0.9 }), 7.31, 1.8, -3.6, 90);
    put(haze(0xffc050, 15, 5).rotateX(-Math.PI / 2), 0, 0.03, 6.6);
  },
  church1(put) { put(board('CHAPEL OF THE GAP', { w: 2.3, h: 0.5, back: 0xe8e4d4, ink: 0x2a2620, small: 'HE IS WITH US STILL' }), 0, 3.35, 6.35); },
  storefront1(put) {
    put(board('PAWN & LOAN', { w: 6.6, h: 0.8, back: 0x24402c, ink: 0xe6cf80 }), 0, 3.05, 5.02, 0, LEAN); put(letters('CASH', 0xffc030, 1.3, 0.55), -2.6, 1.9, 4.08);
    put(haze(0xffc050, 6, 3.4).rotateX(-Math.PI / 2), -2.6, 0.13, 5.2);
  },
  storefront2(put) { put(board('WASH & DRY', { w: 6.4, h: 0.84, back: 0xd8e4e4, ink: 0x1c5a8a, font: FONT, small: 'COIN LAUNDRY', bright: 0.85 }), 0, 3.08, 5.02, 0, LEAN); put(haze(0xa0d8ff, 9, 4).rotateX(-Math.PI / 2), 0, 0.13, 5.4); },
  storefront3(put) { put(board('MERCER DRY GOODS', { w: 6.8, h: 0.7, back: 0x4a3a2c, ink: 0x8a7a5e }), 0, 3.48, 4.02); put(board('FOR LEASE', { w: 1.3, h: 0.7, back: 0xd8d0b8, ink: 0xa02018, font: FONT }), 2.6, 1.8, 4.05); },
  storefront4(put) { put(board('GAP FIVE & DIME', { w: 6.8, h: 0.7, back: 0x5a5648, ink: 0x99917a }), 0, 3.48, 4.02); put(board('CLOSED', { w: 1.2, h: 0.6, back: 0xd8d0b8, ink: 0x2a2620, font: FONT, small: 'THANK YOU FOR 61 YEARS' }), -2.6, 1.8, 4.05); },
};

/** One of the town's buildings, standing in the middle of its footprint. Null for those of the city. */
export function townBuilding(def: BuildingDef, material: Paint): THREE.Group | null {
  if (!def.look) return null;
  // Its front is part of the plaza, 0.3 m deep and with glass in it.
  if (def.look === 'boardwall' && hasModel('boardwall1')) return boardWall(def, material);
  if (def.look === 'studio' && hasModels) return new Kit().box(def.x1 - def.x0, 11.8, def.z1 - def.z0 - 1.3, 0, 5.9, -0.65, 0x14161c).build(material);
  const group = new THREE.Group(), names = variants(def.look), turn = rad(def.facing ?? 0), wide = def.x1 - def.x0, deep = def.z1 - def.z0, across = Math.abs(Math.sin(turn)) > 0.5, [w, d] = across ? [deep, wide] : [wide, deep];
  if (hasModels && names.length) {
    const name = names[(def.paint ?? 0) % names.length];
    for (const mesh of new Kit().model(name, 0, 0, 0, { ry: turn }).build(material).children.slice()) group.add(mesh);
    for (const sign of [...citySigns(def, name), ...fairSigns(def, name)]) group.add(sign);
    SIGNS[name]?.((o, x, y, z, more = 0, tilt = 0) => {
      const at = new THREE.Group(); at.add(o); o.position.set(x, y, z); if (more) o.rotation.y = rad(more); if (tilt) o.rotation.x = tilt;
      at.rotation.y = turn; group.add(at);
    });
    return group;
  }
  const tint = [0x8a8478, 0x6f7a74, 0x8a6a58, 0x7d8290][(def.paint ?? 0) % 4], burnt = def.look === 'burnthouse', low = def.h * 0.7;
  const k = new Kit().box(w - 0.4, burnt ? 1.2 : low, d - 1.6, 0, (burnt ? 1.2 : low) / 2, -0.7, burnt ? 0x2a2624 : tint, {}, 1);
  if (!burnt) k.box(w, def.h - low, d - 0.6, 0, (def.h + low) / 2, -0.2, 0x5a4438, {}, 0.72).box(1, 2, 0.1, 0, 1, d / 2 - 1.46, 0x3a2a20);
  const inner = k.build(material);
  for (const c of inner.children.slice()) { (c as THREE.Mesh).geometry.rotateY(turn); group.add(c); }
  if (def.sign) { const at = new THREE.Group(), s = board(def.sign, { w: Math.min(w - 1, 8), h: 1, back: 0x3a2a1c }); s.position.set(0, low * 0.92, d / 2 - 0.2); at.add(s); at.rotation.y = turn; group.add(at); }
  return group;
}

/** What still shines at the front of each model: colour, how strong, metres to the right of its middle. */
const SHINES: Partial<Record<string, [color: number, power: number, x: number]>> = {
  bar1: [0xff8a4a, 26, -2.5], bar2: [0x58b8ff, 26, 0], stripclub1: [0xff3aa8, 46, 0], gunstore1: [0xff7a48, 20, -3], liquor1: [0xffc868, 34, 0], weedshop1: [0x50ff80, 26, 1.5], burgers1: [0xffc868, 40, 0],
  trailer2: [0xffc078, 22, 1], trailer4: [0x7aa8ff, 16, -1], cabin1: [0xffb870, 24, 0.8], cabin4: [0x7aa8ff, 16, -1], house2: [0xffc078, 26, 1.2], house3: [0x7aa8ff, 16, -1.5], tallhouse1: [0xffb870, 26, 1.5], church1: [0xffb870, 22, 0],
};
export interface TownLight { x: number; y: number; z: number; failing: boolean; color: number; power: number }
/** The porch light, television or neon sign of a building, as a spot that shines down in front of it. */
export function townLight(def: BuildingDef): TownLight | null {
  const names = def.look ? variants(def.look) : [], name = names[(def.paint ?? 0) % names.length], own = name ? cityLight(def) ?? fairLight(def) : null, shine = own ? [own.color, own.power, 0] as const : name && SHINES[name];
  if (!shine) return null;
  const turn = rad(def.facing ?? 0), c = Math.cos(turn), s = Math.sin(turn), deep = Math.abs(s) > 0.5 ? def.x1 - def.x0 : def.z1 - def.z0, [color, power, x] = shine, z = deep / 2 + (own?.out ?? 0.5);
  return { x: (def.x0 + def.x1) / 2 + x * c + z * s, y: 3.6, z: (def.z0 + def.z1) / 2 - x * s + z * c, failing: color === 0x7aa8ff || name === 'gunstore1', color, power };
}

/** Models with something painted on them. Null for what makeProp() finds by itself. */
export function townProp(id: PropId, rng: Rng): THREE.Group | null {
  if (!hasModels) return PLAIN[id] ? plainProp(id) : null;
  if (!hasModel(`${id}1`)) return null;
  const urban = cityProp(id, rng) ?? fairProp(id, rng) ?? zooProp(id, rng) ?? dockProp(id, rng);
  if (urban) return urban;
  const on = (...signs: [THREE.Object3D, number, number, number, number?][]) => {
    const g = new Kit().model(`${id}1`).build();
    for (const [o, x, y, z, turn] of signs) { o.position.set(x, y, z); if (turn) o.rotation.y = rad(turn); g.add(o); }
    return g;
  };
  /** Both faces of a sign on a pole. */
  const both = (make: () => THREE.Object3D, y: number): [THREE.Object3D, number, number, number, number?][] => [[make(), 0, y, 0.19], [make(), 0, y, -0.19, 180]];
  switch (id) {
    case 'roadsign': return on([board('MERCY GAP', { w: 2.4, h: 1.1, back: 0x1d5a3a, ink: 0xe8e8dc, edge: 0xe8e8dc, font: FONT, small: 'EXIT 41   GAS  FOOD' }), 0, 2.2, 0.05]);
    case 'townsign': return on([picturePlane(3.8, 1.36, 'townsign', (g, luck) => {
      const { width: W, height: H } = g.canvas; g.fillStyle = '#d8ccaa'; g.fillRect(0, 0, W, H); g.fillStyle = '#5d6f5c'; g.beginPath(); g.moveTo(0, H * 0.52); g.lineTo(W * 0.2, H * 0.2); g.lineTo(W * 0.38, H * 0.46); g.lineTo(W * 0.62, H * 0.14); g.lineTo(W * 0.84, H * 0.42); g.lineTo(W, H * 0.24); g.lineTo(W, H); g.lineTo(0, H); g.fill();
      g.fillStyle = '#f0e6c8'; write(g, 'WELCOME TO', W / 2, H * 0.24, W * 0.5, H * 0.2, SERIF); write(g, 'MERCY GAP', W / 2, H * 0.52, W * 0.86, H * 0.4, SERIF); g.font = `700 ${H * 0.15}px ${FONT}`; g.fillText('POP. 1,204', W / 2, H * 0.84);
      g.strokeStyle = '#8a1510'; g.lineWidth = 9; g.beginPath(); g.moveTo(W * 0.49, H * 0.8); g.lineTo(W * 0.66, H * 0.88); g.stroke(); g.fillStyle = '#8a1510'; g.font = `700 ${H * 0.24}px "Segoe Print", "Comic Sans MS", cursive`; g.fillText('0', W * 0.76, H * 0.84);
      wear(g, luck, 1.4);
    }), 0, 1.48, 0.06]);
    case 'billboard': return on([picturePlane(7.8, 3.1, 'billboard', (g, luck) => {
      const { width: W, height: H } = g.canvas; g.fillStyle = '#c9b98e'; g.fillRect(0, 0, W, H); g.fillStyle = '#2a2622'; g.fillRect(0, H * 0.62, W, H * 0.38); g.fillStyle = '#3a342c'; write(g, 'COAL KEEPS', W * 0.42, H * 0.2, W * 0.7, H * 0.3, SERIF); write(g, 'THE LIGHTS ON', W * 0.46, H * 0.46, W * 0.8, H * 0.3, SERIF);
      g.fillStyle = '#d8a030'; write(g, 'KETTLE CREEK MINE NO. 7', W * 0.4, H * 0.8, W * 0.66, H * 0.16);
      // Paper has come off in strips.
      for (let i = 0; i < 9; i++) { const x = luck() * W, w = 20 + luck() * 90, h = H * (0.2 + luck() * 0.6); g.fillStyle = ['#8a7a5c', '#6f6450', '#a89878'][i % 3]; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y < h; y += 18) g.lineTo(x + luck() * 16, y); g.lineTo(x + w * 0.5, h); for (let y = h; y > 0; y -= 18) g.lineTo(x + w - luck() * 16, y); g.closePath(); g.fill(); }
      g.fillStyle = '#7a1510'; g.font = `700 ${H * 0.2}px "Segoe Print", "Comic Sans MS", cursive`; g.textAlign = 'center'; g.save(); g.translate(W * 0.76, H * 0.3); g.rotate(-0.14); g.fillText('TURN BACK', 0, 0); g.restore();
      wear(g, luck, 3);
    }), 0, 3.6, 0.06]);
    case 'polesignclub': return on(...both(() => board('VELVET', { w: 3.3, h: 2.1, back: 0x4a1a4a, ink: 0xff8ad0, edge: 0xff8ad0, small: 'LANTERN  ·  OPEN LATE', bright: 1.2 }), 5.1));
    case 'polesignburgers': return on(...both(() => board("BIG DELL'S", { w: 3.5, h: 2.3, back: 0xe8b830, ink: 0xa01810, edge: 0xa01810, font: FONT, small: 'BURGERS   DRIVE THRU', bright: 1.15 }), 5.4));
    case 'polesigngas': return on(...both(() => board('KETTLE CREEK', { w: 3.1, h: 1.5, back: 0xa82418, ink: 0xf4ead0, font: FONT, small: 'FUEL', bright: 1.2 }), 6.2), ...both(() => board('4.19', { w: 3.1, h: 1.7, back: 0xe8e4d4, ink: 0x1c1c1c, font: FONT, small: 'REGULAR   CASH ONLY', bright: 1.0 }), 4.5));
    case 'icebox': return on([board('ICE', { w: 1.6, h: 0.42, back: 0xd8e8f0, ink: 0x1c4a8a, font: FONT }), 0, 1.63, 0.42]);
    case 'coaltruck': return new Kit().model('coaltruck1', 0, 0, -1.1).model('coalspill1').build();
    case 'dish': return new Kit().model('dish1', 0, 0, 0, { ry: rng() * 0.6 }).build();
    default: return null;
  }
}
const picturePlane = (w: number, h: number, key: string, draw: (g: CanvasRenderingContext2D, luck: () => number) => void) => sheet(w, h, picture(key, w * PX, h * PX, draw));

/** Heights of the shapes that stand in without the Blender files. */
const PLAIN: Partial<Record<PropId, [h: number, color: number]>> = {
  gamebooth: [3, 0x8a2a24], foodstand: [3, 0xb0883a], shootgallery: [3.4, 0x24406a], dollbooth: [3, 0x5a1a24], highstriker: [6.4, 0xa03028], ticketkiosk: [3, 0x8a2a24], smalltent: [3.4, 0x9a3a30], popcorncart: [1.9, 0xa02820], prizeheap: [0.7, 0xa06a7a], prizebox: [0.7, 0xb06a80], clownbin: [1.4, 0x2a4a7a],
  bulbpole: [4.8, 0x2a4a38], loudhorn: [4, 0x4a4a48], crossinglight: [3, 0x8a8a84], parkbench: [0.95, 0x2a4a38], picnicset: [0.8, 0x7a5a3a], whitefence: [0.95, 0xc8c0b0], teacup: [0.9, 0x9a4a5a], fallenhorse: [0.6, 0xb0a48c], coastercar: [1, 0x9a2a24], bumpercar: [1, 0x2a5a9a], rideswitch: [1.1, 0xb0902a], hauntcoffin: [0.7, 0x3a2a20], hauntstone: [1, 0x6a6a68], tentfall: [2, 0x8a2a24], toyslide: [2.6, 0x2a6a60], swingfall: [1.6, 0xb0902a], trailerjam: [2.8, 0x8a3a30],
  pickup: [1.6, 0x8a3a2c], blockcar: [1.4, 0x7c6a50], camper: [2.5, 0xcfc6a8], utilitypole: [7.5, 0x5a4a3a], mailbox: [1.35, 0x7f858a], couch: [0.8, 0x8a7050], whitegoods: [0.95, 0xd0cdc0], lpgtank: [1.2, 0xd8d8d0], icebox: [1.9, 0xd0d8dc], swingset: [2.1, 0x8a5038],
  guardrail: [0.8, 0x9a978c], chainlink: [1.45, 0x7a766c], picketfence: [0.95, 0xd8d2c0], woodfence: [1.8, 0x7a6a56], shoppingcart: [1, 0x9a978c], dish: [1.1, 0xb8b8b0], yardjunk: [0.6, 0x6a5c4a], roadsign: [2.8, 0x1d5a3a], townsign: [2.6, 0xd8ccaa], billboard: [5.2, 0xc9b98e],
  polesignclub: [6.2, 0x7a2a6a], polesignburgers: [6.6, 0xe8b830], polesigngas: [7, 0xa82418], rails: [0.15, 0x6a4a3a], crossbuck: [3.3, 0xe0dccc], hopper: [3.4, 0x6a4434], semi: [3.9, 0xb8b4a6], coaltruck: [2.4, 0x6a5a3c], polesdown: [0.9, 0x5a4a3a],
  openmanhole: [0.04, 0x2a2c30], busstop: [2.6, 0x3a4450], newsstand: [2.7, 0x2c5a3c], newsbox: [1.1, 0xb03020], trashcan: [0.95, 0x24302a], planter: [0.7, 0x6a6660], subway: [1.2, 0x2a5a3a], adkiosk: [2.7, 0x24262a], steampipe: [2.3, 0xe07828], trafficlight: [5.4, 0x2a2c2e], cafeset: [0.86, 0x8a5a34], luggage: [0.5, 0x5a3040], shoppingbags: [0.35, 0xc8b088],
  scaffold: [4, 0x8a8a84], hoarding: [2.4, 0x3a5a48], mixer: [3.6, 0xb87818], ibeams: [0.7, 0x8a3a24], portaloo: [2.3, 0x2a6a8a], bricks: [0.8, 0x9a4a34], cone: [0.7, 0xe06018], riotvan: [2.6, 0x18202c], floodlight: [4.2, 0xc8a020], quarantine: [2.6, 0xd8d8cc], crowdfence: [1.1, 0x9a9ea2], ticketbooth: [2.7, 0x7a0f16], newsvan: [2.6, 0xd8dce4], scaffoldfall: [2, 0x8a8a84], screenfall: [2.8, 0x15161a],
};
function plainProp(id: PropId): THREE.Group {
  const [h, color] = PLAIN[id]!, [w, d] = PROPS[id].size, sign = /sign|billboard/.test(id);
  const k = new Kit().box(w, sign ? h - 1.2 : h, d, 0, (sign ? h - 1.2 : h) / 2, 0, sign ? 0x6a6258 : color);
  if (sign) k.box(Math.max(w, 2.4), 1.2, 0.2, 0, h - 0.6, 0, color);
  return k.build();
}

/** Metres between two poles that still share a wire. */
const SPAN = 40;
/** Slack wires from each pole to the one after it in the list. */
export function wires(level: LevelDef): THREE.Object3D[] {
  const poles = level.props.filter((p) => p.prop === 'utilitypole');
  if (!poles.length || !hasModel('utilitypole1')) return [];
  const dark = new THREE.MeshBasicMaterial({ color: 0x050506 }), out: THREE.Object3D[] = [];
  const heads = poles.map((p) => { const t = rad(p.rot ?? 0), c = Math.cos(t), s = Math.sin(t); return ([[-0.95, 7.05, -0.1], [0, 7.6, 0], [0.95, 7.05, -0.1]] as const).map(([x, y, z]) => new THREE.Vector3(p.x + x * c + z * s, y + groundAt(level, p.x, p.z), p.z - x * s + z * c)); });
  for (let i = 1; i < poles.length; i++) {
    const a = heads[i - 1], b = heads[i], far = a[1].distanceTo(b[1]);
    if (far > SPAN) continue;
    // Never crossed over each other.
    const same = a[0].distanceTo(b[0]) + a[2].distanceTo(b[2]) <= a[0].distanceTo(b[2]) + a[2].distanceTo(b[0]);
    for (const k of [0, 1, 2]) {
      const from = a[k], to = b[same ? k : 2 - k], mid = from.clone().lerp(to, 0.5); mid.y -= 0.5 + far * far * 0.0011 * (1 + k * 0.2);
      const curve = new THREE.QuadraticBezierCurve3(from, new THREE.Vector3(mid.x, mid.y * 2 - (from.y + to.y) / 2, mid.z), to), mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.018, 3), dark);
      out.push(mesh);
    }
  }
  return out;
}

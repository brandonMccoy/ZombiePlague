import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadAds } from './ads';
import { loadNews } from './broadcast';
import { ROOM, loadScans, loadSurfaces, SCAN } from './surface';

/**
 * Models and textures made in Blender by art/build.py and art/surfaces.py. They are not in the repository, so they may be missing:
 * then `hasModels` is false and every model is built in code instead.
 * Vite packs the files into the page as text, because a page opened from disk may not fetch files.
 */
const files = import.meta.glob<string>(['./models/city.glb', './models/scans.glb', './models/explosives.glb', './models/blockers.glb', './models/forest.glb', './models/bridge.glb', './models/town.glb', './models/sewer.glb', './models/midtown.glb', './models/funfair.glb', './models/towncars.glb', './models/cityvans.glb', './models/pumps.glb', './models/minigun.glb', './models/flamethrower.glb', './models/throwables.glb', './models/surface/*.webp', './models/{scans,explosives,blockers,forest,bridge,town,sewer,midtown,funfair}/*.webp', './models/citygear.glb'], { query: '?inline', import: 'default', eager: true });
const file = (name: string) => files[`./models/${name}`] as string | undefined;
export const hasModels = !!(file('city.glb') && file('surface/00-plain.webp'));

/** `tint` faces are painted at build time with a colour the game picks. */
type Slot = 'paint' | 'tint' | 'glow' | 'leaf';
export interface ModelPart { slot: Slot; geometry: THREE.BufferGeometry }

const models = new Map<string, ModelPart[]>();
const joints = new Map<string, Record<string, THREE.Vector3>>();

function bytes(name: string): Uint8Array<ArrayBuffer> {
  const packed = file(name)!, text = atob(packed.slice(packed.indexOf(',') + 1)), out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

export async function loadModels(): Promise<void> {
  if (!hasModels || models.size) return;
  const [{ scene }] = await Promise.all([new GLTFLoader().parseAsync(bytes('city.glb').buffer, ''), loadSurfaces((name) => bytes(`surface/${name}.webp`))]);
  // Newer guns have files of their own, see art/minigun.py and art/flamethrower.py. So do the throwables, see art/throwables.py.
  const guns = await Promise.all(['minigun.glb', 'flamethrower.glb', 'throwables.glb', 'towncars.glb', 'cityvans.glb', 'pumps.glb', 'citygear.glb'].filter(file).map(async (name) => (await new GLTFLoader().parseAsync(bytes(name).buffer, '')).scene.children));
  for (const node of [...scene.children, ...guns.flat()]) {
    // Three.js strips dots from node names, and keeps the original here.
    const name = (node.userData.name as string | undefined) ?? node.name, [owner, joint] = name.split('.joint.');
    if (joint) {
      joints.set(owner, { ...joints.get(owner), [joint]: node.position.clone() });
      continue;
    }
    const parts: ModelPart[] = [];
    node.traverse((o) => {
      if (o instanceof THREE.Mesh) parts.push({ slot: (o.material as THREE.Material).name as Slot, geometry: unpack(o.geometry) });
    });
    // Fire took the paint off and left soot.
    if (name.startsWith('burntcar')) for (const { geometry } of parts) { const c = geometry.getAttribute('color'); for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 0.2, c.getY(i) * 0.155, c.getZ(i) * 0.13); }
    // Candles behind curtains, not daylight.
    if (name === 'window.lit') for (const { slot, geometry } of parts) if (slot === 'glow') { const c = geometry.getAttribute('color'), p = geometry.getAttribute('position'); for (let i = 0; i < c.count; i++) { const k = 0.34 - 0.1 * Math.abs(p.getX(i)) + 0.1 * p.getY(i); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * 0.8, c.getZ(i) * k * 0.6); } }
    openUp(name, parts);
    models.set(name, parts);
  }
  await Promise.all([loadScanned(), loadAds(), loadNews()]);
}

const SETS = ['scans', 'explosives', 'blockers', 'forest', 'bridge', 'town', 'sewer', 'midtown', 'funfair'], starts = new Map<string, number>();
/** Which of the scanned pictures is the first of a set. */
export const firstSheet = (set: string): number => starts.get(set) ?? 0;

/** Scanned props take the place of the ones made by hand. art/scans.py, art/explosives.py, art/blockers.py, art/forest.py and art/bridge.py each make a file and a folder of pictures. */
async function loadScanned(): Promise<void> {
  const sets = SETS.filter((set) => file(`${set}.glb`));
  if (!sets.length) return;
  const pictures = sets.map((set) => Object.keys(files).filter((f) => f.startsWith(`./models/${set}/`)).sort().map((f) => f.slice('./models/'.length))), sheets = pictures.flat();
  const [scenes] = await Promise.all([
    Promise.all(sets.map(async (set) => (await new GLTFLoader().parseAsync(bytes(`${set}.glb`).buffer, '')).scene)),
    loadScans(sheets.filter((f) => !f.endsWith('-r.webp')).map(bytes), sheets.filter((f) => f.endsWith('-r.webp')).map(bytes)),
  ]);
  const replaced = new Set<string>();
  sets.forEach((set, i) => starts.set(set, pictures.slice(0, i).flat().length / 2));
  // The pictures of one set follow those of the set before it. Each has two, for colour and relief.
  scenes.forEach((scene, set) => scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const first = SCAN + pictures.slice(0, set).flat().length / 2;
    const full = (o.userData.name as string | undefined) ?? o.name, name = full.replace(/\.leaf$/, ''), kind = name.replace(/\d+$/, ''), source = o.geometry as THREE.BufferGeometry;
    if (!replaced.has(kind)) {
      replaced.add(kind);
      for (const old of variants(kind)) models.delete(old);
    }
    const g = new THREE.BufferGeometry(), color = source.getAttribute('color'), at = source.getAttribute('uv1'), n = color.count, rgb = new Float32Array(n * 3), layer = new Float32Array(n);
    for (let i = 0; i < n; i++) { rgb[i * 3] = color.getX(i); rgb[i * 3 + 1] = color.getY(i); rgb[i * 3 + 2] = color.getZ(i); const which = Math.round(at.getX(i)); layer[i] = which >= 900 ? which - 900 : first + which; }
    for (const key of ['position', 'normal', 'uv']) g.setAttribute(key, source.getAttribute(key));
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setAttribute('layer', new THREE.BufferAttribute(layer, 1));
    g.setIndex(source.index);
    models.set(name, [...(models.get(name) ?? []), { slot: full.endsWith('.leaf') ? 'leaf' : 'paint', geometry: g }]);
  }));
}

/** Leaves cut out of a picture, instead of modelled one by one. */
export const seeThrough = ({ geometry }: ModelPart): boolean => geometry.getAttribute('layer').getX(0) >= SCAN + (starts.get('forest') ?? starts.get('town') ?? Infinity);

export const hasModel = (name: string): boolean => models.has(name);

/** Turns the flat panes of windows, shopfronts and doors into views of the rooms behind. */
function openUp(name: string, parts: ModelPart[]): void {
  const front = name.startsWith('window.') ? 0.025 : name.startsWith('bay.') ? 0.045 : name === 'door' ? 0.145 : 0;
  if (!front) return;
  const kind = /lit$/.test(name) ? ROOM.lit : /broken|smashed|boarded/.test(name) ? ROOM.open : ROOM.glazed;
  for (const part of parts) {
    const p = part.geometry.getAttribute('position'), n = part.geometry.getAttribute('normal'), c = part.geometry.getAttribute('color'), layer = part.geometry.getAttribute('layer');
    let found = false;
    for (let i = 0; i < p.count; i++) if (n.getZ(i) > 0.95 && Math.abs(p.getZ(i) - front) < 0.003) { c.setXYZ(i, 1, 1, 1); layer.setX(i, kind); found = true; }
    if (found && part.slot === 'glow') part.slot = 'paint';
  }
}

/** Names the packed channels, all as floats, so models merge with shapes built in code. See tile() and figure() in art/lib.py. */
function unpack(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), get = (name: string) => source.getAttribute(name);
  const color = get('color'), info = get('uv1'), share = get('uv2'), n = color.count;
  const rgb = new Float32Array(n * 3), layer = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = color.getX(i); rgb[i * 3 + 1] = color.getY(i); rgb[i * 3 + 2] = color.getZ(i);
    layer[i] = Math.round(info.getX(i));
  }
  g.setAttribute('position', get('position'));
  g.setAttribute('normal', get('normal'));
  g.setAttribute('uv', get('uv'));
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.setAttribute('layer', new THREE.BufferAttribute(layer, 1));
  if (share) {
    const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // glTF measures v from the top, so the exporter wrote 1 - v.
      const pair = Math.round(1 - info.getY(i)), b = share.getX(i);
      index[i * 4] = pair % 16; index[i * 4 + 1] = pair >> 4;
      weight[i * 4] = 1 - b; weight[i * 4 + 1] = b;
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  }
  g.setIndex(source.index);
  return g;
}

export function getModel(name: string): ModelPart[] {
  const model = models.get(name);
  if (!model) throw new Error(`No model called "${name}". Run art/build.py again.`);
  return model;
}

export const getJoints = (name: string): Record<string, THREE.Vector3> => joints.get(name)!;

/** Names of the numbered versions of a model, such as sedan1 and sedan2. */
export function variants(id: string): string[] {
  const names: string[] = [];
  for (let i = 1; models.has(`${id}${i}`); i++) names.push(`${id}${i}`);
  return names;
}

/** A copy of a model's geometry, with its tint faces painted. */
export function tinted({ slot, geometry }: ModelPart, tint: THREE.Color): THREE.BufferGeometry {
  const g = geometry.clone();
  if (slot === 'tint') {
    const c = g.getAttribute('color');
    for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * tint.r, c.getY(i) * tint.g, c.getZ(i) * tint.b);
  }
  return g;
}

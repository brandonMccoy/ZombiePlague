import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import homes from 'virtual:model-homes';
import type { SceneryId } from '../data/level';
import { once, open } from './packs';
import { loadFingers } from './fingers';
import { loadGuns } from './guns';
import { ROOM, loadScans, loadSurfaces, SCAN, sheets } from './surface';

/**
 * Models and textures made in Blender by art/build.py and art/surfaces.py. They are not in the repository, so they may be missing:
 * then `hasModels` is false and every model is built in code instead.
 * Each level says which of them it needs besides those that every level has, see src/data/levels.ts.
 */
const files = import.meta.glob<string>(['./models/city.glb', './models/scans.glb', './models/explosives.glb', './models/blockers.glb', './models/forest.glb', './models/bridge.glb', './models/town.glb', './models/sewer.glb', './models/midtown.glb', './models/funfair.glb', './models/zoo.glb', './models/docks.glb', './models/towncars.glb', './models/cityvans.glb', './models/pumps.glb', './models/minigun.glb', './models/flamethrower.glb', './models/chainsaw.glb', './models/throwables.glb', './models/surface/*.webp', './models/{scans,explosives,blockers,forest,bridge,town,sewer,midtown,funfair,zoo,docks}/*.webp', './models/citygear.glb'], { query: '?url&pack', import: 'default', eager: true });
const file = (name: string) => files[`./models/${name}`] as string | undefined;
export const hasModels = !!(file('city.glb') && file('surface/00-plain.webp'));

/** `tint` faces are painted at build time with a colour the game picks. */
type Slot = 'paint' | 'tint' | 'glow' | 'leaf';
export interface ModelPart { slot: Slot; geometry: THREE.BufferGeometry }

const models = new Map<string, ModelPart[]>();
const joints = new Map<string, Record<string, THREE.Vector3>>();

const read = (name: string): Promise<Uint8Array<ArrayBuffer>> => open(file(name)!);
const parse = async (name: string): Promise<THREE.Object3D> => (await new GLTFLoader().parseAsync((await read(name)).buffer, '')).scene;

/** What every level has: the city, the surfaces, and the guns, which have files of their own, see art/minigun.py, art/flamethrower.py and art/throwables.py. */
export async function loadModels(): Promise<void> {
  if (!hasModels || models.size) return;
  await Promise.all([loadGuns(), loadFingers(), loadSurfaces((name) => read(`surface/${name}.webp`)), ...['city', 'minigun', 'flamethrower', 'chainsaw', 'throwables'].map(loadGear)]);
}

/** One file of models that wear only the surfaces of the city. */
async function loadGear(id: string): Promise<void> {
  if (!file(`${id}.glb`)) return;
  await once(`gear ${id}`, async () => { for (const node of [...(await parse(`${id}.glb`)).children]) takeIn(node); });
}

function takeIn(node: THREE.Object3D): void {
  // Three.js strips dots from node names, and keeps the original here.
  const name = (node.userData.name as string | undefined) ?? node.name, [owner, joint] = name.split('.joint.');
  if (joint) {
    joints.set(owner, { ...joints.get(owner), [joint]: node.position.clone() });
    return;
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

/** Files of scanned models, each with a folder of pictures. art/scans.py, art/explosives.py, art/blockers.py, art/forest.py and art/bridge.py each make one. New ones go at the end. */
const SETS = ['scans', 'explosives', 'blockers', 'forest', 'bridge', 'town', 'sewer', 'midtown', 'funfair', 'zoo', 'docks'];
/** Those that every level has. */
const ALWAYS = ['scans', 'explosives', 'blockers', 'city', 'minigun', 'flamethrower', 'chainsaw', 'throwables'];
/** The pictures of all sets, numbered through. The colours and the reliefs, which end in -r, run in step. */
const pictures = SETS.map((set) => (file(`${set}.glb`) ? Object.keys(files).filter((f) => f.startsWith(`./models/${set}/`) && !f.endsWith('-r.webp')).sort().map((f) => f.slice('./models/'.length, -'.webp'.length)) : [])), numbered = pictures.flat();
const starts = new Map(SETS.flatMap((set, i) => (pictures[i].length ? [[set, pictures.slice(0, i).flat().length] as const] : [])));
sheets.slots.value = new Float32Array(Math.max(1, numbered.length));
/** Which of the scanned pictures is the first of a set. */
export const firstSheet = (set: string): number => starts.get(set) ?? 0;

/**
 * Reads the scenery of a level, on top of what every level has. The answer puts the pictures in place and those of the last level away. Call
 * it right before the level is built.
 */
export async function loadScenery(ids: readonly SceneryId[]): Promise<() => void> {
  if (!hasModels) return () => {};
  const all = [...ALWAYS, ...ids], sets = SETS.filter((set) => all.includes(set) && file(`${set}.glb`));
  const [settle] = await Promise.all([
    loadScans(sets.flatMap((set) => pictures[SETS.indexOf(set)].map((_, i) => firstSheet(set) + i)), (n, relief) => read(`${numbered[n]}${relief ? '-r' : ''}.webp`)),
    ...ids.filter((id) => !SETS.includes(id)).map(loadGear), ...sets.map((set) => once(`set ${set}`, () => loadSet(set))),
  ]);
  return () => { listed = new Set(all); told.clear(); settle(); };
}

/** Scanned props take the place of the ones made by hand. */
async function loadSet(set: string): Promise<void> {
  const [scene] = await Promise.all([parse(`${set}.glb`), loadGear('city')]), replaced = new Set<string>(), first = SCAN + firstSheet(set);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const full = (o.userData.name as string | undefined) ?? o.name, name = full.replace(/\.leaf$/, ''), kind = name.replace(/\d+$/, ''), source = o.geometry as THREE.BufferGeometry;
    if (!replaced.has(kind)) {
      replaced.add(kind);
      for (const old of numberedOf(kind)) models.delete(old);
    }
    const g = new THREE.BufferGeometry(), color = source.getAttribute('color'), at = source.getAttribute('uv1'), n = color.count, rgb = new Float32Array(n * 3), layer = new Float32Array(n);
    for (let i = 0; i < n; i++) { rgb[i * 3] = color.getX(i); rgb[i * 3 + 1] = color.getY(i); rgb[i * 3 + 2] = color.getZ(i); const which = Math.round(at.getX(i)); layer[i] = which >= 900 ? which - 900 : first + which; }
    for (const key of ['position', 'normal', 'uv']) g.setAttribute(key, source.getAttribute(key));
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setAttribute('layer', new THREE.BufferAttribute(layer, 1));
    g.setIndex(source.index);
    models.set(name, [...(models.get(name) ?? []), { slot: full.endsWith('.leaf') ? 'leaf' : 'paint', geometry: g }]);
  });
}

/** What the level has listed as its scenery. */
let listed = new Set<string>();
const told = new Set<string>();
/** A level that shows something it did not list would look different depending on what was played before. */
function asked(name: string): void {
  const home = homes[name.replace(/\d+$/, '')] ?? homes[name];
  if (!home || !listed.size || listed.has(home) || told.has(home)) return;
  told.add(home);
  console.error(`This level uses the model ${name}, so it needs '${home}' in its scenery, see src/data/levels.ts`);
}

/** Leaves cut out of a picture, instead of modelled one by one. */
export const seeThrough = ({ geometry }: ModelPart): boolean => geometry.getAttribute('layer').getX(0) >= SCAN + (starts.get('forest') ?? starts.get('town') ?? Infinity);

export const hasModel = (name: string): boolean => { asked(name); return models.has(name); };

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
  asked(name);
  const model = models.get(name);
  if (!model) throw new Error(`No model called "${name}". Run art/build.py again.`);
  return model;
}

export const getJoints = (name: string): Record<string, THREE.Vector3> => joints.get(name)!;

/** Names of the numbered versions of a model, such as sedan1 and sedan2. */
export function variants(id: string): string[] {
  asked(id);
  return numberedOf(id);
}
function numberedOf(id: string): string[] {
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

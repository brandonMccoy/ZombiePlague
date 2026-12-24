import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadSurfaces } from './surface';

/**
 * Models and textures made in Blender by art/build.py. They are not in the repository, so they may be missing:
 * then `hasModels` is false and every model is built in code instead.
 * Vite packs the files into the page as text, because a page opened from disk may not fetch files.
 */
const files = import.meta.glob<string>('./models/*.{glb,jpg}', { query: '?inline', import: 'default', eager: true });
const file = (name: string) => files[`./models/${name}`] as string | undefined;
export const hasModels = !!(file('city.glb') && file('surface.jpg') && file('relief.jpg'));

/** `tint` faces are painted at build time with a colour the game picks. */
type Slot = 'paint' | 'tint' | 'glow';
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
  const [{ scene }] = await Promise.all([new GLTFLoader().parseAsync(bytes('city.glb').buffer, ''), loadSurfaces(bytes('surface.jpg'), bytes('relief.jpg'))]);
  for (const node of scene.children) {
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
    models.set(name, parts);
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

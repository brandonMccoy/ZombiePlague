import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Models made in Blender by art/build.py. The .glb is not in the repository, so it may be missing:
 * then `hasModels` is false and every model is built in code instead.
 * Vite packs the file into the page as text, because a page opened from disk may not fetch files.
 */
const files = import.meta.glob<string>('./models/city.glb', { query: '?inline', import: 'default', eager: true });
const packed = Object.values(files)[0];
export const hasModels = packed !== undefined;

/** `tint` surfaces are painted at build time with a colour the game picks. */
type Surface = 'paint' | 'tint' | 'glow';
export interface ModelPart { surface: Surface; geometry: THREE.BufferGeometry }
export interface Model { parts: ModelPart[]; origin: THREE.Vector3 }

const models = new Map<string, Model>();

export async function loadModels(): Promise<void> {
  if (!packed || models.size) return;
  const text = atob(packed.slice(packed.indexOf(',') + 1)), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  for (const node of scene.children) {
    const parts: ModelPart[] = [];
    node.traverse((o) => {
      if (o instanceof THREE.Mesh) parts.push({ surface: (o.material as THREE.Material).name as Surface, geometry: plain(o.geometry) });
    });
    // Three.js strips dots from node names, and keeps the original here.
    models.set((node.userData.name as string | undefined) ?? node.name, { parts, origin: node.position.clone() });
  }
}

/** Position, normal and RGB colour as floats, so models merge with shapes built in code. */
function plain(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), from = source.getAttribute('color'), n = from.count, rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { rgb[i * 3] = from.getX(i); rgb[i * 3 + 1] = from.getY(i); rgb[i * 3 + 2] = from.getZ(i); }
  g.setAttribute('position', source.getAttribute('position'));
  g.setAttribute('normal', source.getAttribute('normal'));
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.setIndex(source.index);
  return g;
}

export function getModel(name: string): Model {
  const model = models.get(name);
  if (!model) throw new Error(`No model called "${name}". Run art/build.py again.`);
  return model;
}

/** Names of the numbered versions of a model, such as sedan1 and sedan2. `part` finds characters, which are split into parts. */
export function variants(id: string, part = ''): string[] {
  const names: string[] = [];
  for (let i = 1; models.has(`${id}${i}${part}`); i++) names.push(`${id}${i}`);
  return names;
}

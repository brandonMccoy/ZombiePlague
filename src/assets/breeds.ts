import * as THREE from 'three';
import { openText, openTexture } from './packs';

/**
 * The bodies of animals, by the name of their folder: those that Brandon made in Tripo3D (art/tripo_beasts.py, tripo_chimp.py, tripo_birds.py) and those made in code. An
 * animal can have several, and each has joints of its own, listed in its file. They are not in the repository.
 */
const pictures = import.meta.glob<string>('./models/{dog,policedog,gator,deer,deergreen,rat,hyena,hyenabones,chimp,rhino,vulture,penguin,barbell,dagger,stilt,clowncar,hotdogcart}/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/{dog,policedog,gator,deer,deergreen,rat,hyena,hyenabones,chimp,rhino,vulture,penguin,barbell,dagger,stilt,clowncar,hotdogcart}/*.json', { query: '?url&pack', import: 'default', eager: true });

export interface Breed {
  /** The same shape under different hair. */
  coats: { shape: THREE.BufferGeometry; map: THREE.Texture | null }[];
  relief: THREE.Texture | null;
  /** Where its eyes shine, for those whose eyes are painted on. Others need eyeballs. */
  shine: THREE.Texture | null;
  /** Its bones in the order of the file: where each turns on the standing animal, and its parent. */
  names: string[]; at: Record<string, THREE.Vector3>; parent: Record<string, string | null>;
}
const stock = new Map<string, Breed>();
export const breedOf = (id: string): Breed | undefined => stock.get(id);
/** The pictures of a breed under all its coats. Which one an animal gets is up to chance, so showing one does not send them all to the graphics card. */
export const picturesOf = (id: string): THREE.Texture[] => { const b = stock.get(id); return b ? [b.relief, b.shine, ...b.coats.map((c) => c.map)].filter((t) => t !== null) : []; };
export const hasBreed = (id: string): boolean => `./models/${id}/${id}.json` in shapes;

export async function loadBreed(id: string): Promise<void> {
  if (stock.has(id) || !hasBreed(id)) return;
  const folder = `./models/${id}/`, data = JSON.parse(await openText(shapes[`${folder}${id}.json`])) as Record<string, string> & { bones: Record<string, { parent: string | null; at: number[] }> };
  const raw = (key: string) => { const text = atob(data[key]), out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return out.buffer; };
  const picture = async (name: string, color: boolean) => {
    const t = await openTexture(pictures[`${folder}${name}.webp`]);
    t.flipY = false; t.anisotropy = 4;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const position = new THREE.BufferAttribute(new Float32Array(raw('position')), 3), normal = new THREE.BufferAttribute(new Int16Array(raw('normal')), 3, true), uv = new THREE.BufferAttribute(new Uint16Array(raw('uv')), 2, true);
  const skin = new THREE.BufferAttribute(new Uint8Array(raw('joints')), 4), weights = new THREE.BufferAttribute(new Uint8Array(raw('weights')), 4, true), index = new THREE.BufferAttribute(new Uint16Array(raw('index')), 1);
  const names = Object.keys(data.bones), worn = ['coat1', 'coat2'].filter((c) => c in data);
  const [relief, shine, ...maps] = await Promise.all([picture('relief', false), `${folder}glow.webp` in pictures ? picture('glow', false) : null, ...worn.map((c) => picture(c, true))]);
  const coats = worn.map((coat, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('uv', uv); g.setAttribute('skinIndex', skin); g.setAttribute('skinWeight', weights);
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(raw(coat)), (v) => (v / 255) ** 2), 3));
    g.setIndex(index);
    return { shape: g, map: maps[i] };
  });
  if (!stock.has(id)) stock.set(id, { coats, relief, shine, names, at: Object.fromEntries(names.map((b) => [b, new THREE.Vector3(...data.bones[b].at)])), parent: Object.fromEntries(names.map((b) => [b, data.bones[b].parent])) });
}

/** One of the breeds that are there, or else the one made of boxes. */
export function pickBreed(ids: readonly string[], rng: () => number, boxes: () => Breed): Breed {
  const here = ids.filter((id) => stock.has(id));
  if (here.length) return stock.get(here[Math.floor(rng() * here.length)])!;
  const plain = `${ids[0]}.boxes`;
  if (!stock.has(plain)) stock.set(plain, boxes());
  return stock.get(plain)!;
}

/** Makes painted eyes throw the light back. */
export function lightEyes(m: THREE.MeshStandardMaterial, { shine }: Pick<Breed, 'shine'>, color: number, bright: number): boolean {
  if (shine) { m.emissiveMap = shine; m.emissive.set(color); m.emissiveIntensity = bright; }
  return !!shine;
}

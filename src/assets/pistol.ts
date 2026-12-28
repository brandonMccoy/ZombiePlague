import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { pictureOf } from './helicopter';
import { open } from './packs';

/** The pistol, after a Beretta 92FS, made by art/pistol.py. Like the other models it is not in the repository, and without it the older one stands in. */
const files = import.meta.glob<string>('./models/pistol/*', { query: '?url&pack', import: 'default', eager: true });
const file = (name: string) => files[`./models/pistol/${name}`];

/** From the grip to the end of the barrel, as art/pistol.py prints it. */
export const PISTOL_MUZZLE = 0.2158;

let shape: THREE.BufferGeometry | null = null, material: THREE.MeshStandardMaterial | null = null;

export async function loadPistol(): Promise<void> {
  if (shape || !file('pistol.glb')) return;
  const [{ scene }, skin, relief] = await Promise.all([
    new GLTFLoader().parseAsync((await open(file('pistol.glb'))).buffer, ''), pictureOf(file('skin.webp'), THREE.SRGBColorSpace), pictureOf(file('relief.webp'), THREE.NoColorSpace),
  ]);
  scene.traverse((o) => { if (o instanceof THREE.Mesh) shape = o.geometry as THREE.BufferGeometry; });
  material = finish(skin, relief);
}

/** The colours keep the lack of metal in their alpha, and the relief holds two slopes and the roughness. */
function finish(map: THREE.Texture, relief: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, normalMap: relief, roughness: 1, metalness: 1, normalScale: new THREE.Vector2(1, -1) });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_fragment>', 'vec4 worn = texture2D(map, vMapUv); diffuseColor.rgb *= worn.rgb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = texture2D(normalMap, vNormalMapUv).b;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp((1.0 - worn.a) * 2.0, 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(/texture2D\( normalMap, vNormalMapUv \)\.xyz \* 2\.0 - 1\.0/g, 'slopes(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0)'))
      .replace('#include <common>', '#include <common>\nvec3 slopes(vec2 s) { return vec3(s, sqrt(max(0.0, 1.0 - dot(s, s)))); }');
  };
  m.customProgramCacheKey = () => 'pistol';
  return m;
}

export const pistolReady = (): boolean => !!shape;

export function makePistol(): THREE.Group {
  const mesh = new THREE.Mesh(shape!, material!), root = new THREE.Group();
  mesh.castShadow = mesh.receiveShadow = true;
  root.add(mesh);
  return root;
}

import * as THREE from 'three';
import { breedOf, loadBreed, type Breed } from './breeds';

/**
 * Things that Brandon made in Tripo3D for the dead of the amusement park and the city center, brought in by art/tripo_things.py. Each file has one bone for
 * every piece that moves by itself. Where a file is missing, the older ones of parkgear.ts and rides.ts stand in.
 */
const THINGS = ['barbell', 'dagger', 'stilt', 'clowncar', 'hotdogcart'] as const;
export type Thing = (typeof THINGS)[number];
export const loadThings = (): Promise<unknown> => Promise.all(THINGS.filter((t) => t !== 'hotdogcart').map(loadBreed));
export const loadCart = (): Promise<unknown> => loadBreed('hotdogcart');
export const hasThing = (id: Thing): boolean => !!breedOf(id);

const shapes = new Map<string, THREE.BufferGeometry>(), paints = new Map<string, THREE.MeshStandardMaterial>();
/** The triangles of one piece. They share their corners with the rest. */
function shapeOf(id: Thing, { names, coats: [{ shape }] }: Breed, piece: string): THREE.BufferGeometry {
  const key = `${id}.${piece}`, had = shapes.get(key);
  if (had) return had;
  const at = names.indexOf(piece), who = shape.getAttribute('skinIndex'), all = shape.index!, g = new THREE.BufferGeometry(), mine: number[] = [], box = new THREE.Box3(), v = new THREE.Vector3(), position = shape.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < all.count; i += 3) if (who.getX(all.getX(i)) === at) for (let k = 0; k < 3; k++) { const n = all.getX(i + k); mine.push(n); box.expandByPoint(v.fromBufferAttribute(position, n)); }
  for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, shape.getAttribute(name));
  g.setIndex(mine); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  shapes.set(key, g);
  return g;
}
/** How much each of them is made of metal. */
const METAL: Record<Thing, number> = { barbell: 0.45, dagger: 0.5, stilt: 0, clowncar: 0.15, hotdogcart: 0.15 };
/** The relief holds two slopes and the roughness, where three.js looks for a whole normal. */
function paintOf(id: Thing, { relief, coats: [{ map }] }: Breed, burnt: boolean): THREE.MeshStandardMaterial {
  const key = `${id}${burnt ? ' burnt' : ''}`, had = paints.get(key);
  if (had) return had;
  const m = new THREE.MeshStandardMaterial({ map, normalMap: relief, roughness: 1, metalness: METAL[id], side: THREE.DoubleSide });
  if (burnt) { m.color.setRGB(0.1, 0.085, 0.075); m.metalness = 0; }
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_maps>', 'vec2 tip = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale;\nnormal = normalize(tbn * vec3(tip, sqrt(max(0.05, 1.0 - dot(tip, tip)))));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * clamp(texture2D(normalMap, vNormalMapUv).b, 0.15, 1.0);');
  };
  m.customProgramCacheKey = () => 'things';
  paints.set(key, m);
  return m;
}
/** Some pieces of a thing as one object, each turning about its own joint. */
export function makeThing(id: Thing, pieces: readonly string[], burnt = false): THREE.Group {
  const breed = breedOf(id)!, g = new THREE.Group(), m = paintOf(id, breed, burnt);
  for (const name of pieces) {
    const at = breed.at[name], o = new THREE.Mesh(shapeOf(id, breed, name), m), turn = new THREE.Group();
    o.castShadow = o.receiveShadow = true; o.position.copy(at).negate(); turn.position.copy(at); turn.name = name; turn.add(o); g.add(turn);
  }
  return g;
}

const DARK = new THREE.MeshStandardMaterial({ color: 0x0b0807, roughness: 1 });
/** The clown car. Its nose is at +x like that of the older one, both doors swing, and its wheels turn. */
export function makeThingCar() {
  const WHEELS = ['frontL', 'frontR', 'backL', 'backR'], DOORS = ['doorL', 'doorR'], radius = breedOf('clowncar')!.at.frontL.y;
  const make = (burnt: boolean) => {
    const g = makeThing('clowncar', ['body', ...WHEELS, ...DOORS], burnt), box = (w: number, h: number, d: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), DARK); o.position.set(0, y, z); g.add(o); };
    // What shows through the open doors and behind the wheels is dark.
    box(1.0, 0.62, 0.85, 0.72, 0.05); box(0.72, 0.4, 0.6, 1.2, 0.05); box(0.96, 0.36, 2.0, 0.42, 0);
    return g;
  };
  const whole = make(false), wreck = make(true), body = new THREE.Group(), all = new THREE.Group(), part = (g: THREE.Group, n: string) => g.getObjectByName(n)!, last = new THREE.Vector3(NaN);
  body.add(whole); all.add(body, wreck);
  // It settles on its rims, with one wheel off and both doors blown open.
  wreck.visible = false; wreck.rotation.set(0.05, 0, -0.09); wreck.position.y = -0.1; part(wreck, 'doorL').rotation.y = -1.7; part(wreck, 'doorR').rotation.y = 1.1;
  const off = part(wreck, 'frontR'); off.position.set(-1.25, 0.24, 1.15); off.rotation.set(0, 0.4, 1.35);
  for (const g of [whole, wreck]) g.rotation.y = Math.PI / 2;
  return {
    body, group: all,
    door(k: number) { part(whole, 'doorL').rotation.y = -k * 1.25; part(whole, 'doorR').rotation.y = k * 1.25; },
    /** Turns the wheels as far as it went since the last time. Call it once the group is in its place. */
    roll() {
      const { position: p, rotation } = all, way = Number.isNaN(last.x) ? 0 : (p.x - last.x) * Math.cos(rotation.y) - (p.z - last.z) * Math.sin(rotation.y);
      if (Math.abs(way) < 1) for (const w of WHEELS) part(whole, w).rotation.x += way / radius;
      last.copy(p);
    },
    wrecked(b: boolean) { body.visible = !b; wreck.visible = b; },
  };
}

import * as THREE from 'three';
import { CAR_LOOKS, END, LANES, SECTION, type SectionKind } from '../data/bridge';
import { Kit } from './kit';
import { getModel, hasModel } from './models';
import { makeProp } from './props';
import { burn, deckRoad, farBank, woodsStuff, type Blaze, type Flame } from './woods';

/**
 * Pieces of the highway bridge, from art/bridge.py. They stand where they are asked for and cannot be moved afterwards.
 * All copies share their shapes and materials, so taking one out of the scene is enough to be rid of it.
 */

/** Metres from the middle of the deck to its edge. */
const EDGE = 9.3;

const decks = new Map<string, THREE.BufferGeometry>();
/** The deck's top. A `broken` one has lost a bite of its north edge, beyond where anybody can walk. */
function deckShape(kind: SectionKind | 'end'): THREE.BufferGeometry {
  let g = decks.get(kind);
  if (!g) {
    const points = [[0, EDGE], [SECTION, EDGE], [SECTION, -EDGE]];
    if (kind === 'broken') for (let x = 21; x >= 9; x -= 0.5) points.push([x, -EDGE + Math.min(1, (21 - x) * 0.8, (x - 9) * 0.8) * (0.45 + 0.22 * Math.sin(x * 2.3) + 0.16 * Math.sin(x * 5.9))]);
    points.push([0, -EDGE]);
    const faces = THREE.ShapeUtils.triangulateShape(points.map(([x, z]) => new THREE.Vector2(x, z)), []), n = points.length;
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, z]) => [x, 0, z]), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(points.flatMap(() => [0, 1, 0]), 3));
    // How burnt it is and how broken. The shader makes both fade out toward the ends.
    g.setAttribute('harm', new THREE.Float32BufferAttribute(points.flatMap(([x]) => [kind === 'burnt' ? 1 : 0, kind === 'broken' ? 1 : 0, x]), 3));
    g.setIndex(faces.flatMap(([a, b, c]) => { const [p, q, r] = [points[a], points[b], points[c]]; return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0 ? [a, c, b] : [a, b, c]; }));
    if (n < 3) throw new Error('A deck needs corners');
    decks.set(kind, g);
  }
  return g;
}

/** One model of the bridge at a spot, drawn with the material that thins out where it would hide the player. */
function steel(name: string, x: number, z: number, turn = 0): THREE.Object3D[] {
  return getModel(name).map(({ geometry }) => {
    const mesh = new THREE.InstancedMesh(geometry, woodsStuff().wood, 1);
    mesh.setMatrixAt(0, new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  });
}

function deck(kind: SectionKind | 'end', x: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(deckShape(kind), deckRoad());
  mesh.position.set(x, 0, z); mesh.receiveShadow = true;
  return mesh;
}

/** Without the Blender files: a plain deck between two rails. */
function plain(x: number, z: number, long: number): THREE.Group {
  const k = new Kit().box(long, 0.5, EDGE * 2, long / 2, -0.26, 0, 0x34363a).box(long, 1.1, 0.3, long / 2, 0.55, -EDGE, 0x4a5a50).box(long, 1.1, 0.3, long / 2, 0.55, EDGE, 0x4a5a50);
  for (const side of [-1, 1]) for (let at = 5; at < long; at += 10) k.box(4, 0.02, 0.14, at, 0, (side * (LANES[2] - LANES[1])) / 2, 0xb8b4a8);
  const g = k.build();
  g.position.set(x, 0, z);
  return g;
}

/** One piece of bridge, SECTION metres long, from `x` on toward +x. `z` is the middle of the bridge. A `burnt` one has places that burn in `userData.fires`, as makeWoods gives them. */
export function bridgeSection(kind: SectionKind, x: number, z: number): THREE.Object3D {
  if (!hasModel('bridgeplain1')) return plain(x, z, SECTION);
  const g = new THREE.Group().add(deck(kind, x, z), ...steel(`bridge${kind}1`, x, z));
  if (kind === 'burnt') {
    // It still burns along both kerbs, beyond where anybody can walk. The south stays low, since the camera looks over it.
    const flames: Flame[] = [], range = (a: number, b: number) => a + Math.random() * (b - a);
    for (let i = 0; i < 46; i++) { const at = 15 + range(-1, 1) * range(3, 11), tall = range(0.9, 2.5) * (1.15 - Math.abs(at - 15) * 0.05); flames.push({ x: x + at, y: -0.1, z: z - range(8.7, 9.9), w: tall * range(0.6, 0.95), h: tall }); }
    for (let i = 0; i < 18; i++) { const at = 15 + range(-1, 1) * range(3, 11), tall = range(0.5, 1.1); flames.push({ x: x + at, y: -0.1, z: z + range(8.8, 9.7), w: tall, h: tall }); }
    g.add(...burn(flames, Math.random, woodsStuff().flame), ...burn([9, 15, 21].flatMap((at) => Array.from({ length: 4 }, () => ({ x: x + at, y: 0.5, z: z - 9.6, w: range(1.1, 1.8), h: range(6, 9) }))), Math.random, woodsStuff().smoke));
    g.userData.fires = [9, 15, 21].map((at): Blaze => ({ x: x + at, y: 1, z: z - 9.2, size: 1.8, drawn: true }));
  }
  return g;
}

/** The entrance: the first piece, with its tower on the bank. */
export function bridgeEntrance(x: number, z: number): THREE.Object3D {
  if (!hasModel('bridgeplain1')) return plain(x, z, SECTION);
  return new THREE.Group().add(deck('end', x, z), ...steel('bridgeend1', x, z));
}

/** The far end, to go where the next piece would. See END for how it is laid out. Its `userData.fires` are places that burn, as makeWoods gives them. */
export function bridgeEnd(x: number, z: number): THREE.Object3D {
  if (!hasModel('bridgeplain1')) return plain(x, z, END.length);
  const { objects, fires } = farBank(x + END.land, z, Math.random), g = new THREE.Group().add(deck('end', x, z), ...steel('bridgeend1', x + SECTION, z, Math.PI), ...objects);
  g.userData.fires = fires;
  return g;
}

// ---- cars

const MODELS: Record<string, [model: string, tint: number]> = { blue: ['sedan1', 0x4a7a8c], red: ['sedan3', 0x9c4238], pale: ['sedan2', 0xa8a496], taxi: ['taxi1', 0xffffff], police: ['police1', 0xffffff], ambulance: ['ambulance1', 0xffffff] };
const cars = new Map<string, THREE.Object3D>();

/** Crushes a shape down to a third, wider and buckled all over. */
function flatten(g: THREE.BufferGeometry, height: number): void {
  const p = g.getAttribute('position'), wave = (a: number, b: number, c: number) => Math.sin(a * 3.1 + b * 1.7) * Math.sin(b * 4.3 - c * 2.1) * 0.6 + Math.sin(a * 7.7 + c * 5.3) * 0.4;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + height / 2, z = p.getZ(i), up = Math.min(1, y / height);
    // The roof ends up between the doors, which are pushed out.
    const squashed = y * 0.26 + up * (0.16 * wave(x, z, y) + 0.1 * Math.min(1, z * z));
    p.setXYZ(i, x * (1 + 0.05 * up) + 0.1 * up * wave(z, x, y), Math.max(0.02, squashed), z * (1 + 0.2 * up) + 0.09 * up * wave(y, x, z));
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
}

/** One of CAR_LOOKS, front toward +x, with its middle at the origin so that it can tumble. A `flat` one was trampled, and stands on the origin instead. */
export function bridgeCar(look: string, flat = false): THREE.Object3D {
  const key = `${look}|${flat}`, size = CAR_LOOKS.find((l) => l.id === look)!;
  let car = cars.get(key);
  if (!car) {
    const [model, tint] = MODELS[look];
    if (hasModel(model)) {
      const kit = new Kit().model(model, 0, -size.height / 2, 0, { tint: new THREE.Color(tint).getHex() });
      if (hasModel('underbody1')) kit.model(size.length > 5 ? 'underbody2' : 'underbody1', 0, -size.height / 2, 0);
      car = kit.build();
    } else { car = new THREE.Group(); const m = makeProp(size.length > 5 ? 'ambulance' : look === 'taxi' ? 'taxi' : look === 'police' ? 'police' : 'sedan', Math.random); m.position.y = -size.height / 2; car.add(m); }
    if (flat) car.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry = (o.geometry as THREE.BufferGeometry).clone(); flatten(o.geometry, size.height); } });
    cars.set(key, car);
  }
  return car.clone();
}

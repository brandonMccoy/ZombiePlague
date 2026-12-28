import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { asPlants, joinPlants, type Plants } from '../src/view/plants';
import { makeRng } from '../src/sim/math';

/** A field of two kinds of plants in tiles of 26 m, the way the forest makes them. `tall` ones throw shadows. */
function field() {
  const rng = makeRng(4), scene = new THREE.Scene(), low = new THREE.BoxGeometry(0.4, 0.5, 0.4).translate(0, 0.25, 0), tall = new THREE.BoxGeometry(2, 9, 2).translate(0, 4.5, 0), paint = new THREE.MeshBasicMaterial();
  const all: { at: THREE.Vector3; tall: boolean }[] = [], tint = new THREE.Color();
  for (let tx = -5; tx < 5; tx++) for (let tz = -5; tz < 5; tz++) for (const [g, n] of [[low, 40], [tall, 6]] as const) {
    const m = asPlants(new THREE.InstancedMesh(g, paint, n));
    m.castShadow = g === tall;
    for (let i = 0; i < n; i++) {
      const at = new THREE.Vector3((tx + rng()) * 26, 0, (tz + rng()) * 26);
      m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(at));
      // Each carries its own place as its tint, so a mix-up shows.
      m.setColorAt(i, tint.setRGB(at.x, at.z, 0));
      all.push({ at, tall: g === tall });
    }
    scene.add(m);
  }
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 120), moon = new THREE.DirectionalLight();
  Object.assign(moon.shadow.camera, { left: -26, right: 26, top: 24, bottom: -24, near: 1, far: 80 });
  scene.add(moon, moon.target);
  const look = (x: number, z: number) => {
    camera.position.set(x, 20, z + 16); camera.lookAt(x, 1, z); camera.updateMatrixWorld();
    moon.position.set(x - 14, 30, z + 15); moon.target.position.set(x, 0, z); scene.updateMatrixWorld(); moon.shadow.updateMatrices(moon);
  };
  return { scene, all, camera, moon, look };
}
const meshes = (scene: THREE.Scene) => scene.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh);
const drawn = (scene: THREE.Scene) => meshes(scene).flatMap((m) => Array.from({ length: m.count }, (_, i) => {
  const a = m.instanceMatrix.array, c = m.instanceColor!.array;
  return { x: a[i * 16 + 12], z: a[i * 16 + 14], tint: [c[i * 3], c[i * 3 + 1]], tall: m.castShadow };
}));

describe('plants in groups', () => {
  const { scene, all, camera, moon, look } = field();
  const plants: Plants[] = joinPlants(scene);

  it('makes one mesh of each kind', () => {
    expect(meshes(scene).length).toBe(2);
    expect(joinPlants(scene)).toEqual([]);
  });

  it('has everything in it that the camera sees, and every tall plant whose shadow counts, as the player walks', () => {
    const view = new THREE.Frustum(), key = (x: number, z: number) => `${Math.fround(x)},${Math.fround(z)}`;
    for (let x = -110; x <= 110; x += 3.7) {
      const z = Math.sin(x * 0.05) * 80;
      look(x, z);
      for (const p of plants) p.show(camera, [moon]);
      const there = drawn(scene), known = new Set(there.map((o) => key(o.x, o.z)));
      expect(known.size).toBe(there.length);
      for (const o of there) expect([o.tint[0], o.tint[1]]).toEqual([o.x, o.z]);
      view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const needed = all.filter((o) => view.containsPoint(o.at) || (o.tall && moon.shadow.getFrustum().containsPoint(o.at)));
      expect(needed.filter((o) => !known.has(key(o.at.x, o.at.z)))).toEqual([]);
      expect(there.length).toBeLessThan(all.length / 3);
    }
  });

  it('sends nothing to the graphics card while the player stands still', () => {
    look(0, 0);
    for (const p of plants) p.show(camera, [moon]);
    const sent = () => meshes(scene).map((m) => [m.instanceMatrix.id, m.instanceMatrix.version]), before = sent();
    look(0.05, 0);
    for (const p of plants) p.show(camera, [moon]);
    expect(sent()).toEqual(before);
  });

  it('never writes to a list that one of the last pictures used', () => {
    const last = new Map<THREE.BufferAttribute, { version: number; picture: number }>();
    let reused = 0;
    for (let i = 0; i < 400; i++) {
      look(i * 0.5 - 100, 0);
      for (const p of plants) p.show(camera, [moon]);
      for (const { instanceMatrix: a } of meshes(scene)) {
        const was = last.get(a);
        if (was && was.version !== a.version) { reused++; expect(i - was.picture).toBeGreaterThan(8); }
        last.set(a, { version: a.version, picture: i });
      }
    }
    expect(reused).toBeGreaterThan(10);
    expect(last.size).toBeLessThan(40);
  });

  it('knows when its level is gone', () => {
    expect(plants[0].within(scene)).toBe(true);
    scene.remove(...meshes(scene));
    expect(plants[0].within(scene)).toBe(false);
  });
});

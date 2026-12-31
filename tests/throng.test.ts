import * as THREE from 'three';
// @ts-expect-error The project does without the types of node.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FACTS, hasPeople, JOINTS, loadFolk, looksOf, Person, putFacts, shapesOf, throngShade, throngSkin } from '../src/assets/people';
import { ROOM, Throngs } from '../src/view/throng';

// Pictures need a browser.
vi.mock('../src/assets/surface', async (whole) => ({ ...(await whole<object>()), stack: async () => new THREE.DataArrayTexture() }));
// Vitest gives only a note of where a file is.
vi.mock('../src/assets/packs', async (whole) => ({ ...(await whole<object>()), open: async (note: string) => new Uint8Array(readFileSync(`src/assets/models/${/(\w+\.glb)/.exec(note)?.[1] ?? 'people/walker1.webp'}`)) }));

type Sheet = { value: { image: { data: Float32Array } } };
type Many = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> & { _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount: number };
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

/** What the shaders of a material become, without a graphics card. */
function shaderOf(m: THREE.Material, kind: 'physical' | 'depth'): Shader {
  const { vertexShader, fragmentShader } = THREE.ShaderLib[kind], s = { uniforms: {}, vertexShader, fragmentShader } as unknown as Shader;
  m.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
  return s;
}

describe.skipIf(!hasPeople)('a crowd drawn together', () => {
  beforeAll(async () => {
    Object.assign(globalThis, { self: globalThis });
    await Promise.all([loadFolk('people'), loadFolk('townsman')]);
  });

  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 120);
  camera.position.set(0, 20, 16); camera.lookAt(0, 1, 0); camera.updateMatrixWorld();
  const moon = new THREE.DirectionalLight();
  Object.assign(moon.shadow.camera, { left: -26, right: 26, top: 24, bottom: -24, near: 1, far: 80 });
  moon.position.set(-14, 30, 15);

  function street() {
    const scene = new THREE.Scene(), throngs = new Throngs(scene), names = looksOf('walker');
    scene.add(moon, moon.target);
    throngs.prepare();
    const people: Person[] = [], add = (x: number, z: number, name = names[people.length % names.length]) => { const p = new Person(name, 0.9, people.length + 1); p.root.position.set(x, 0, z); scene.add(p.root); people.push(p); return p; };
    const show = () => { scene.updateMatrixWorld(); moon.shadow.updateMatrices(moon); throngs.show(people, camera, [moon]); };
    const mesh = () => scene.children.find((o) => o.name.startsWith('throng') && o.visible) as Many;
    const pick = (shadow = false) => {
      const m = mesh();
      if (shadow) m.onBeforeShadow(null!, scene, camera, moon.shadow.camera, m.geometry, null!, null!); else m.onBeforeRender(null!, scene, camera, m.geometry, m.material, null!);
      return [...m._multiDrawCounts.subarray(0, m._multiDrawCount)];
    };
    return { scene, throngs, people, add, show, mesh, pick, names };
  }

  it('takes in everyone in sight and leaves him nothing to draw himself', () => {
    const { add, show, mesh, pick } = street(), here = [add(0, 0), add(3, 1), add(-2, 2)], gone = add(400, 0);
    show();
    expect(mesh().visible).toBe(true);
    expect(here.map((p) => p.mesh.layers.mask)).toEqual([0, 0, 0]);
    expect(gone.mesh.layers.mask).toBe(0);
    expect(pick().filter((n) => n > 0)).toHaveLength(3);
  });

  it('draws the rough bodies for shadows', () => {
    for (const { name, geometry } of [...shapesOf('townsman'), ...shapesOf('people')]) {
      const { index, userData: { fine, low, spare } } = geometry, own = street();
      own.add(0, 0, name);
      own.show();
      // Whoever has a copy for crowds is drawn from that one.
      expect(own.pick()).toEqual([spare ? index!.count - fine - low : fine ?? index!.count]);
      expect(own.pick(true)).toEqual([low ?? index!.count]);
    }
    expect(shapesOf('townsman').some((s) => s.geometry.userData.fine)).toBe(true);
  });

  it('puts every corner where the body by itself has it', () => {
    const { add, show, mesh, pick, names } = street(), p = add(1.5, -2, names[1]);
    p.root.rotation.y = 1.1; p.root.scale.setScalar(1.2);
    p.turn('armL', new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.2, 0.3, 0.4)));
    p.turn('spine', new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, 0.2)));
    show();
    pick();
    const m = mesh(), bones = (shaderOf(m.customDepthMaterial!, 'depth').uniforms.bones as unknown as Sheet).value.image.data, g = m.geometry, index = g.index!, own = p.mesh.geometry;
    const corner = new THREE.Vector3(), mine = new THREE.Vector3(), part = new THREE.Vector3(), bone = new THREE.Matrix4();
    p.mesh.skeleton.update();
    for (let k = 0; k < m._multiDrawCounts[0]; k += 97) {
      const v = index.getX(m._multiDrawStarts[0] / 4 + k), at = new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), v);
      mine.set(0, 0, 0);
      for (let i = 0; i < 4; i++) {
        bone.fromArray(bones, g.getAttribute('skinIndex').getComponent(v, i) * 16);
        mine.addScaledVector(part.copy(at).applyMatrix4(bone), g.getAttribute('skinWeight').getComponent(v, i));
      }
      const w = own.index!.getX(k);
      p.mesh.applyBoneTransform(w, corner.fromBufferAttribute(own.getAttribute('position'), w)).applyMatrix4(p.mesh.matrixWorld);
      expect(mine.distanceTo(corner)).toBeLessThan(1e-3);
    }
  });

  it('carries over wounds, gas, frost and what else differs', () => {
    const { add } = street(), p = add(0, 0), row = new Float32Array(FACTS * 4 * 2);
    p.wound(0.1, 1.2, 0.05, 0.075);
    p.swell.value = 0.5;
    p.material.emissive.setRGB(0.1, 0.2, 0.3);
    putFacts(p, row, FACTS * 4);
    const own = shaderOf(p.material, 'physical').uniforms, at = (i: number) => [...row.subarray((FACTS + i) * 4, (FACTS + i + 1) * 4)];
    expect(row.subarray(0, FACTS * 4).every((v) => v === 0)).toBe(true);
    expect(at(0)[1]).toBeCloseTo(0.9);
    expect(at(0)[2]).toBeCloseTo(own.seed.value as number, 4);
    [0.1, 0.2, 0.3].forEach((v, i) => expect(at(5)[i + 1]).toBeCloseTo(v));
    [0.1, 1.2, 0.05, 0.075].forEach((v, i) => expect(at(6)[i]).toBeCloseTo(v));
  });

  it('leaves out whoever is hidden, and lets those who find no room draw themselves', () => {
    const { add, show, people, pick } = street();
    for (let i = 0; i < ROOM + 3; i++) add((i % 9) - 4, Math.floor(i / 9) * 0.6 - 3);
    show();
    expect(people.filter((p) => p.mesh.layers.mask === 1)).toHaveLength(3);
    people.forEach((p, i) => { p.root.visible = i < 2; });
    show();
    expect(pick().filter((n) => n > 0)).toHaveLength(2);
    expect(people.every((p) => p.mesh.layers.mask === 0)).toBe(true);
  });

  it('finds every place in the shaders that it changes', () => {
    const none = new THREE.Texture(), skin = shaderOf(throngSkin('people', none, none), 'physical');
    for (const name of ['rot', 'wounds', 'swell', 'look']) expect(skin.uniforms).not.toHaveProperty(name);
    expect(skin.fragmentShader).toContain('f5.yzw');
    expect(skin.vertexShader).toContain('gl_DrawID');
    expect(shaderOf(throngShade(none), 'depth').vertexShader).toContain('boneOf');
    expect(JOINTS).toHaveLength(21);
  });
});

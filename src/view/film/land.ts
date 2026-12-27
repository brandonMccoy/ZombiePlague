import * as THREE from 'three';
import { getModel } from '../../assets/models';
import { burn, landOf, Stand, woodsStuff, type Flame } from '../../assets/woods';
import { clamp, lerp, makeRng } from '../../sim/math';
import { clouds } from '../post';

const BLOCK = 36, STREET = 14, PITCH = BLOCK + STREET, HALF = 13 * PITCH;

/** The burning city from the air: some hundred blocks of dark buildings, a few windows still lit, and what burns between them. */
export class City {
  readonly root = new THREE.Group();
  readonly fires: { x: number; y: number; z: number; size: number }[] = [];

  constructor() {
    const rng = makeRng(8101), boxes: { x: number; y: number; z: number; w: number; h: number; d: number; tint: number }[] = [], flames: Flame[] = [];
    const range = (a: number, b: number) => a + rng() * (b - a);
    for (let i = -13; i < 13; i++) for (let j = -13; j < 13; j++) {
      const x0 = i * PITCH + STREET / 2, z0 = j * PITCH + STREET / 2, far = Math.hypot(x0, z0), tall = rng() < 0.16 ? 2.1 : 1, nx = rng() < 0.4 ? 1 : 2, nz = rng() < 0.3 ? 1 : 2;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        if (rng() < 0.06) continue;
        const w = BLOCK / nx, d = BLOCK / nz, bw = w - range(0.4, 4), bd = d - range(0.4, 4), x = x0 + (a + 0.5) * w, z = z0 + (b + 0.5) * d, h = Math.min(far < 120 ? 27 : 60, range(9, 24) * tall * (far > 380 ? 1.3 : 1)), tint = range(0.5, 1);
        boxes.push({ x, y: 0, z, w: bw, h, d: bd, tint });
        // What stands on the roofs: stairs, tanks and machines, and a second storey set back.
        if (rng() < 0.35) boxes.push({ x: x + range(-2, 2), y: h, z: z + range(-2, 2), w: bw * 0.55, h: range(3, 9), d: bd * 0.55, tint });
        for (let k = 0; k < 4; k++) boxes.push({ x: x + range(-0.4, 0.4) * bw, y: h, z: z + range(-0.4, 0.4) * bd, w: range(1, 3.4), h: range(0.7, 2.6), d: range(1, 3.4), tint: range(0.4, 1.1) });
        if (rng() < 0.05) this.blaze(x, h - 0.6, z, range(5, 8), flames, rng, Math.min(bw, bd) * 0.4);
      }
      // Cars left in the streets, a few of them burning.
      for (let k = 0; k < 7; k++) { const along = rng() < 0.5, x = along ? x0 + BLOCK + range(2.5, STREET - 2.5) : x0 + range(0, BLOCK), z = along ? z0 + range(0, BLOCK) : z0 + BLOCK + range(2.5, STREET - 2.5); boxes.push({ x, y: 0, z, w: along ? 1.9 : 4.5, h: 1.4, d: along ? 4.5 : 1.9, tint: range(0.2, 1.4) }); if (rng() < 0.07) this.blaze(x, 0.6, z, range(2.6, 4), flames, rng, 1.6); }
    }
    const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), heat = this.heat(), material = facade(heat), mesh = new THREE.InstancedMesh(cube, material, boxes.length), m = new THREE.Matrix4(), c = new THREE.Color();
    boxes.forEach((b, i) => { mesh.setMatrixAt(i, m.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z)); mesh.setColorAt(i, c.setRGB(b.tint, b.tint * lerp(0.9, 1, rng()), b.tint * lerp(0.78, 0.98, rng()))); });
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 4, HALF * 4).rotateX(-Math.PI / 2), streets(heat));
    ground.receiveShadow = true;
    this.root.add(mesh, ground, ...burn(flames, rng, woodsStuff().flame));
  }

  private blaze(x: number, y: number, z: number, size: number, flames: Flame[], rng: () => number, wide: number): void {
    this.fires.push({ x, y, z, size });
    for (let i = 0; i < 16; i++) flames.push({ x: x + (rng() - 0.5) * 2 * wide, y: y - 0.2 + rng() * size * 0.15, z: z + (rng() - 0.5) * 2 * wide, w: size * lerp(0.5, 1, rng()), h: size * lerp(0.9, 2.1, rng()) });
  }

  /** How much light every spot gets from the fires, for walls and streets alike. */
  private heat(): THREE.DataTexture {
    const n = 384, data = new Uint8Array(n * n * 4), f = new Float32Array(n * n), cell = HALF * 2 / n;
    for (const o of this.fires) {
      const reach = o.size * 9, i0 = Math.floor((o.x - reach + HALF) / cell), i1 = Math.ceil((o.x + reach + HALF) / cell), j0 = Math.floor((o.z - reach + HALF) / cell), j1 = Math.ceil((o.z + reach + HALF) / cell);
      for (let j = Math.max(0, j0); j < Math.min(n, j1); j++) for (let i = Math.max(0, i0); i < Math.min(n, i1); i++) { const d = Math.hypot((i + 0.5) * cell - HALF - o.x, (j + 0.5) * cell - HALF - o.z); f[j * n + i] += Math.exp(-((d / (o.size * 3.2)) ** 2)) * 0.8; }
    }
    for (let i = 0; i < n * n; i++) data[i * 4] = clamp(f[i], 0, 1) * 255;
    const t = new THREE.DataTexture(data, n, n); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }
}

const HEAD = /* glsl */`varying vec3 vWorld; varying vec3 vFace; uniform sampler2D heat, cloud; float shine = 0.0; vec3 glow = vec3(0.0);
  float hashC(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 heatAt(vec2 p) { float h = texture2D(heat, p / ${(HALF * 2).toFixed(1)} + 0.5).r; return vec3(1.0, 0.36, 0.08) * h * h * 0.55 + vec3(1.0, 0.36, 0.08) * h * 0.06; }`;
const WORLD = '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvWorld = (instanceMatrix * vec4(position, 1.0)).xyz;\n#else\nvWorld = position;\n#endif\nvFace = normal;';

function facade(heat: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { heat: { value: heat }, cloud: { value: clouds(256) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vFace;').replace('#include <begin_vertex>', WORLD);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 wall = vec2(abs(vFace.x) > 0.5 ? vWorld.z : vWorld.x, vWorld.y), grime = vec2(texture2D(cloud, wall * 0.05).r, texture2D(cloud, wall * 0.31).g);
        diffuseColor.rgb *= 0.11 * (0.55 + 0.9 * grime.x) * (0.7 + 0.6 * grime.y);
        if (vFace.y < 0.5 && vWorld.y > 2.2) {
          vec2 w = wall / vec2(2.6, 3.3), id = floor(w) + floor(vWorld.xz * 0.02) * 17.0, f = fract(w);
          float pane = step(0.22, f.x) * step(f.x, 0.78) * step(0.25, f.y) * step(f.y, 0.80), far = smoothstep(320.0, 90.0, distance(cameraPosition, vWorld));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.008, 0.011), pane * (0.35 + 0.6 * far)); shine = pane * far;
          float lamp = hashC(id);
          glow += vec3(1.0, 0.62, 0.28) * pane * step(0.985, lamp) * (0.25 + 0.75 * fract(lamp * 977.0)) * 0.55;
          glow += vec3(1.0, 0.30, 0.06) * pane * step(0.55, lamp) * texture2D(heat, vWorld.xz / ${(HALF * 2).toFixed(1)} + 0.5).r * 0.16;
        } else if (vFace.y > 0.5) diffuseColor.rgb *= 0.6 + 0.5 * step(0.93, texture2D(cloud, vWorld.xz * 0.5).b);
        glow += heatAt(vWorld.xz) * diffuseColor.rgb * 9.0 * exp(-vWorld.y * 0.045);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.92, 0.12, shine);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;');
  };
  m.customProgramCacheKey = () => 'cityfromabove';
  return m;
}

function streets(heat: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { heat: { value: heat }, cloud: { value: clouds(256) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vFace;').replace('#include <begin_vertex>', WORLD);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p = vWorld.xz, q = mod(p + ${(STREET / 2).toFixed(1)}, ${PITCH.toFixed(1)}); bool road = q.x < ${STREET.toFixed(1)} || q.y < ${STREET.toFixed(1)};
        float dirt = texture2D(cloud, p * 0.02).r * 0.6 + texture2D(cloud, p * 0.13).g * 0.4;
        diffuseColor.rgb = (road ? vec3(0.030, 0.031, 0.034) : vec3(0.05, 0.047, 0.042)) * (0.5 + dirt);
        bool both = q.x < ${STREET.toFixed(1)} && q.y < ${STREET.toFixed(1)};
        float line = both ? 0.0 : q.x < ${STREET.toFixed(1)} ? step(abs(q.x - ${(STREET / 2).toFixed(1)}), 0.12) * step(fract(p.y / 6.0), 0.5) : q.y < ${STREET.toFixed(1)} ? step(abs(q.y - ${(STREET / 2).toFixed(1)}), 0.12) * step(fract(p.x / 6.0), 0.5) : 0.0;
        diffuseColor.rgb += 0.10 * line;
        // The few street lamps that still burn.
        vec2 cell = floor((p + ${(PITCH / 2).toFixed(1)}) / ${PITCH.toFixed(1)}), at = cell * ${PITCH.toFixed(1)} + vec2(6.0); float on = step(0.72, hashC(cell));
        glow += vec3(1.0, 0.62, 0.26) * on * exp(-dot(p - at, p - at) * 0.012) * diffuseColor.rgb * 5.0;
        glow += heatAt(p) * diffuseColor.rgb * 22.0;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = road ? 0.45 + 0.4 * dirt : 0.9;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;');
  };
  m.customProgramCacheKey = () => 'streetsfromabove';
  return m;
}

/** The clearing it comes down in, and where the trees around it start. */
export const FIELD = { x0: -26, z0: -74, x1: 26, z1: 26 };
/** Metres out of the clearing. */
export const outOfField = (x: number, z: number): number => Math.max(FIELD.x0 - x, x - FIELD.x1, FIELD.z0 - z, z - FIELD.z1) + Math.sin(x * 0.21) * 2.4 + Math.sin(z * 0.17 + 1) * 2.4;

/** The forest outside the city, and a field in the middle of it. */
export class Woods {
  readonly root = new THREE.Group();
  /** Those it breaks on its way down. */
  constructor() {
    const rng = makeRng(511), stand = new Stand(() => 0), range = (a: number, b: number) => a + rng() * (b - a), pick = (list: readonly string[]) => list[Math.floor(rng() * list.length)];
    // They have to know where to stand before the materials ask.
    woodsStuff(); landOf({ x0: -230, z0: -460, x1: 230, z1: 130 }, 0.5, (x, z) => -outOfField(x, z), FIELD);
    for (let i = 0; i < 2900; i++) {
      const x = range(-215, 215), z = range(-440, 120), out = outOfField(x, z);
      if (out < 1.5 || Math.hypot(x - 150, z - 40) < 34) continue;
      // He is let down into a gap that the trees leave behind the field.
      if (Math.abs(x) < 6 && z > -110 && z < -70) continue;
      stand.put(rng() < 0.09 ? 'deadtree1' : pick(['fir1', 'fir2', 'fir3', 'pine1', 'pine2']), x, z, rng() * 6.3, range(0.75, 1.3), new THREE.Color().setHSL(0.27, 0.22, range(0.09, 0.19)).getHex());
    }
    for (let i = 0; i < 9500; i++) { const x = range(-24, 24), z = 26 - 60 * rng() ** 1.5; const low = Math.abs(x - 1.5) < 5 && z > -14; if (outOfField(x, z) < 0 && !(low && rng() < 0.35)) stand.put(pick(['grass1', 'grass2', 'grass3']), x, z, rng() * 6.3, low ? range(0.4, 0.75) : range(0.7, 1.3), 0x5e4a2c); }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), woodsStuff().soil);
    ground.receiveShadow = true;
    this.root.add(ground, ...stand.build());
  }
}

/** The clearing lies in moonlight, which would make its pale soil look like snow. The ground is shared with the levels, so this is taken back afterwards. */
export const dimSoil = (on: boolean): void => { const m = woodsStuff().soil as THREE.MeshStandardMaterial; m.color.setHex(on ? 0x99805f : 0xffffff); m.roughness = on ? 2 : 1; };

/** Bare trees black with crows. `perches` are spots on their boughs, in the world. */
export class Roost {
  readonly root = new THREE.Group();
  readonly perches: THREE.Vector3[] = [];
  /** The bough in front of the lens. */
  readonly bough: THREE.Mesh;
  constructor(readonly x: number, readonly z: number) {
    const rng = makeRng(77), stand = new Stand(() => 0), parts = getModel('deadtree1'), p = parts[0].geometry.getAttribute('position');
    const spots = [[-6.5, 15, 1.35], [1.5, 19, 1.6], [8.5, 14, 1.25], [-13, 24, 1.7], [14.5, 25, 1.6], [5, 31, 1.9], [-4, 33, 1.8], [-20, 33, 1.7], [22, 36, 1.8]];
    for (const [dx, dz, k] of spots) {
      const turn = rng() * 6.3; stand.put('deadtree1', x + dx, z + dz, turn, k);
      for (let i = 0; i < 74; i++) { const n = Math.floor(rng() * p.count), v = new THREE.Vector3().fromBufferAttribute(p, n); if (v.y < 3.4) continue; this.perches.push(v.multiplyScalar(k).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(new THREE.Vector3(x + dx, 0.05, z + dz))); }
    }
    this.root.add(...stand.build());
    this.bough = bough(); this.root.add(this.bough);
  }
}

/** A dead bough across the picture, knotted and split, two metres long along x with its top at the origin. */
function bough(): THREE.Mesh {
  const rng = makeRng(9), curve = (a: THREE.Vector3[], r0: number, r1: number) => {
    const c = new THREE.CatmullRomCurve3(a), g = new THREE.TubeGeometry(c, 90, 1, 18), p = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3(), o = new THREE.Vector3();
    for (let i = 0; i <= 90; i++) { c.getPointAt(i / 90, o); const r = lerp(r0, r1, i / 90) * (1 + 0.10 * Math.sin(i * 0.31) + 0.07 * Math.sin(i * 0.83 + 2)); for (let j = 0; j <= 18; j++) { const k = i * 19 + j, a_ = j / 18 * Math.PI * 2, bark = 1 + 0.07 * Math.sin(a_ * 5 + Math.sin(i * 0.12) * 2) + 0.04 * Math.sin(a_ * 11 + i * 0.4); v.fromBufferAttribute(p, k).sub(o).multiplyScalar(r * bark).add(o); p.setXYZ(k, v.x, v.y, v.z); } }
    g.computeVertexNormals(); return g;
  }, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const main = curve([V(-1.5, -0.16, 0.05), V(-0.8, -0.05, 0), V(-0.3, -0.032, 0), V(0, -0.028, 0), V(0.35, -0.02, 0.02), V(0.8, 0.10, 0.06), V(1.3, 0.2, 0.02)], 0.052, 0.012), side = curve([V(0.32, -0.03, 0.01), V(0.5, -0.02, 0.12), V(0.75, -0.10, 0.26), V(0.95, -0.08, 0.42)], 0.018, 0.005), twig = curve([V(-0.55, -0.03, 0), V(-0.62, 0.12, -0.05), V(-0.78, 0.26, -0.06), V(-0.8, 0.44, -0.12)], 0.015, 0.003);
  const cloud = clouds(256); cloud.repeat.set(9, 1.3); cloud.wrapS = cloud.wrapT = THREE.RepeatWrapping; void rng;
  const material = new THREE.MeshStandardMaterial({ color: 0x6a5f55, roughness: 0.95, map: cloud, bumpMap: cloud, bumpScale: 4 });
  const mesh = new THREE.Mesh(main, material); mesh.add(new THREE.Mesh(side, material), new THREE.Mesh(twig, material));
  mesh.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return mesh;
}

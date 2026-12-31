import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, makeRng } from '../sim/math';
import { clouds } from '../view/post';
import { LAST, layerOf, sheets } from './surface';
import { landOf, Stand, woodsStuff } from './woods';

/** The lion enclosure next to the amusement park, where the film after the seventh level ends. Metres, the pool in the middle, the park toward +z. */
export const POOL = { rx: 3.6, rz: 2.8, level: -0.16 };
/** Mouth of the den, where it looks out of the rock. */
export const DEN = { x: 1.6, z: -13.4 };
/** The ledge of false rock under the trees at the edge of the park, and its top. */
export const LEDGE = { x: 0.3, y: 2.75, z: 8.6 };
export const BONE = { x: -6.4, z: -3.7 }, CLAWS = { angle: -1.92, y: 1.35 }, SIGN = { angle: -2.22 };

const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
/** The same for whole numbers near the middle, each worked out once: everybody in the enclosure asks for the height of the ground all the time. */
const known = new Float64Array(64 * 64 * 16).fill(NaN);
function dice(x: number, y: number, z: number): number {
  if (x < -32 || x > 31 || z < -32 || z > 31 || y < 0 || y > 15) return hash(x, y, z);
  const at = ((x + 32) * 64 + z + 32) * 16 + y, n = known[at];
  return n === n ? n : (known[at] = hash(x, y, z));
}
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (t: number) => t * t * (3 - 2 * t), u = e(x - i), v = e(y - j), w = e(z - k), at = (a: number, b: number, c: number) => dice(i + a, j + b, k + c);
  return lerp(lerp(lerp(at(0, 0, 0), at(1, 0, 0), u), lerp(at(0, 1, 0), at(1, 1, 0), u), v), lerp(lerp(at(0, 0, 1), at(1, 0, 1), u), lerp(at(0, 1, 1), at(1, 1, 1), u), v), w);
}
const rough = (x: number, y: number, z: number) => noise(x, y, z) * 0.55 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.28 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.17;

/** Height of the ground inside. */
export function groundOf(x: number, z: number): number {
  const d = Math.hypot(x / POOL.rx, z / POOL.rz) + (noise(x * 0.8, 1, z * 0.8) - 0.5) * 0.35, bank = clamp((d - 0.72) / 0.7, 0, 1), far = Math.hypot(x, z);
  return lerp(-0.62, 0.05, bank * bank * (3 - 2 * bank)) + (rough(x * 0.35, 3, z * 0.35) - 0.5) * 0.32 * clamp(d - 1, 0, 1) + clamp((far - 9) / 8, 0, 1) * 0.35;
}
/** How far the rock is from the middle, at an angle from +z toward +x and a height. */
export function wallAt(angle: number, y: number): number {
  const s = Math.sin(angle), c = Math.cos(angle), base = 14.2 + 1.5 * Math.sin(angle * 2 + 0.6) + 0.8 * Math.sin(angle * 5 + 2), high = topOf(angle);
  // Sprayed concrete that wants to be sandstone: ledges one over the other, each leaning out over the one below.
  const row = y * 0.95 + rough(s * 5, 0, c * 5) * 1.6, k = Math.floor(row), f = row - k, ledge = (hash(k, 7, 0) - 0.5) * 0.7 + f * 0.30 - (f > 0.86 ? (f - 0.86) * 3.2 : 0), lumps = (rough(s * 7, y * 0.55, c * 7) - 0.5) * 2.2 + (rough(s * 24, y * 1.7, c * 24) - 0.5) * 0.55;
  return base + ledge + lumps + (y / high) * 0.5;
}
export const topOf = (angle: number): number => 4.7 + 0.9 * Math.sin(angle * 3 + 1) + 0.5 * Math.sin(angle * 7) - 1.5 * Math.max(0, Math.cos(angle)) ** 3;

/** Rock that was sprayed on wire and painted, with green on what is wet, and the marks of claws. */
function stone(live = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 }), a = CLAWS.angle, r = wallAt(a, CLAWS.y), way = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sheets, { cloud: { value: clouds(256) }, clawAt: { value: new THREE.Vector3(Math.sin(a) * r, CLAWS.y, Math.cos(a) * r) }, clawWay: { value: way } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vFace = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      uniform sampler2DArray skins, reliefs; uniform sampler2D cloud; uniform vec3 clawAt, clawWay; varying vec3 vAt, vFace; vec3 bend_ = vec3(0.0); float wetness = 0.0, gouge = 0.0;
      vec3 three(sampler2DArray t, float n, float size, vec3 w) { return texture(t, vec3(vAt.zy / size, n)).rgb * w.x + texture(t, vec3(vAt.xz / size, n)).rgb * w.y + texture(t, vec3(vAt.xy / size, n)).rgb * w.z; }`)
      .replace('#include <map_fragment>', /* glsl */`{
        vec3 w = pow(abs(normalize(vFace)), vec3(4.0)); w /= w.x + w.y + w.z;
        vec3 a = three(skins, ${layerOf('broken')}.0, 2.3, w), b = three(skins, ${layerOf('concrete')}.0, 3.4, w); float big = texture2D(cloud, vAt.xz * 0.05 + vAt.y * 0.07).r, mid = texture2D(cloud, vec2(vAt.x + vAt.z, vAt.y) * 0.23).g;
        float grey = dot(mix(a, b, smoothstep(0.35, 0.6, big)), vec3(0.33));
        vec3 c = mix(vec3(0.27, 0.215, 0.15), vec3(0.155, 0.135, 0.11), smoothstep(0.3, 0.7, mid)) * (0.35 + grey * 2.4);
        // Rain has drawn black streaks down it. Moss sits on the ledges.
        float streak = texture2D(cloud, vec2((vAt.x - vAt.z) * 0.33, vAt.y * 0.035)).r; c *= 1.0 - 0.62 * smoothstep(0.48, 0.68, streak);
        float moss = smoothstep(0.35, 0.8, vFace.y + (mid - 0.5) * 0.9) * smoothstep(0.35, 0.55, big); c = mix(c, vec3(0.050, 0.062, 0.022) * (0.5 + grey * 1.8), moss * ${live ? 0.4 : 0.85});${live ? ' c *= vec3(0.72, 0.66, 0.58);' : ''}
        c *= mix(0.45, 1.0, smoothstep(-0.1, 0.8, vAt.y)); wetness = smoothstep(0.5, 0.66, streak) * 0.5;
        // Four claws at a time, from the top left down, three times over.
        vec3 d = vAt - clawAt; vec2 q = vec2(dot(d, clawWay), d.y);
        for (int k = 0; k < 3; k++) {
          float fk = float(k); vec2 p = q - vec2(fk * 0.46 - 0.42, 0.24 - abs(fk - 1.0) * 0.17); float lean = 0.34 + 0.16 * fk; p.x += p.y * lean + p.y * p.y * 0.22;
          float lane = p.x / 0.088, id = floor(lane + 0.5); if (abs(id - 0.0) > 1.6) continue;
          float len = 0.52 - abs(id) * 0.07, tip = smoothstep(len, len * 0.55, abs(p.y)), across = abs(lane - id) * 0.088 + (texture2D(cloud, vAt.xy * 1.7).b - 0.5) * 0.008;
          float g = tip * smoothstep(0.017, 0.004, across); gouge = max(gouge, g); c = mix(c, vec3(0.30, 0.27, 0.23), tip * smoothstep(0.032, 0.018, across) * smoothstep(0.012, 0.018, across) * 0.7);
        }
        c = mix(c, vec3(0.018, 0.013, 0.010), gouge * 0.92);
        diffuseColor.rgb = c; vec3 n = three(reliefs, ${layerOf('broken')}.0, 2.3, w) * 2.0 - 1.0; bend_ = vec3(n.x, n.y, 0.0) * 0.8;
      }`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(bend_.x, bend_.y, bend_.x * 0.6, 0.0)).xyz * (1.0 - gouge * 0.5));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.95, 0.45, wetness);');
  };
  m.customProgramCacheKey = () => `zoorock${live}`;
  return m;
}

function grid(rows: number, cols: number, at: (r: number, c: number) => [number, number, number], ring: boolean): THREE.BufferGeometry {
  const p: number[] = [], index: number[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) p.push(...at(r, c));
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < (ring ? cols : cols - 1); c++) { const a = r * cols + c, b = r * cols + (c + 1) % cols, d = a + cols, e = b + cols; index.push(a, b, d, b, e, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

/** Leaves out every face with a corner where `keep` says no. */
function trim(g: THREE.BufferGeometry, keep: (x: number, y: number, z: number) => boolean): void {
  const p = g.getAttribute('position'), old = g.index!.array, index: number[] = [], ok = (i: number) => keep(p.getX(i), p.getY(i), p.getZ(i));
  for (let i = 0; i < old.length; i += 3) if (ok(old[i]) && ok(old[i + 1]) && ok(old[i + 2])) index.push(old[i], old[i + 1], old[i + 2]);
  g.setIndex(index);
}

/** A long bone with teeth marks, some of the meat still on it, and shorter ones beside it. */
function bones(): THREE.Mesh {
  const one = (long: number, thick: number, seed: number) => grid(46, 20, (r, c) => {
    const t = r / 45, a = c / 20 * Math.PI * 2, end = Math.abs(t - 0.5) * 2, cap = Math.sqrt(Math.max(0, 1 - Math.max(0, (end - 0.93) / 0.07) ** 2)), knob = 1 + 1.15 * clamp((end - 0.62) / 0.3, 0, 1) ** 1.6 * (1 + 0.30 * Math.cos(a * 2 + (t > 0.5 ? 0 : 1.2)));
    const R = thick * knob * cap * (1 + (noise(t * 14, Math.cos(a) * 2 + seed, Math.sin(a) * 2) - 0.5) * 0.3 - 0.35 * clamp(noise(t * 40, a * 3, seed) - 0.72, 0, 1));
    return [(t - 0.5) * long, R * Math.cos(a) + Math.sin(t * 3) * thick * 0.5, R * Math.sin(a)];
  }, true);
  const a = one(0.44, 0.019, 1), b = one(0.27, 0.014, 5).rotateY(1.1).translate(0.20, -0.01, 0.17), c = one(0.16, 0.012, 9).rotateY(-0.7).translate(-0.26, -0.012, 0.13), m = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  m.onBeforeCompile = (s) => {
    s.uniforms.cloud = { value: clouds(256) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D cloud; float red = 0.0;')
      .replace('#include <map_fragment>', `{ vec2 q = vec2(vAt.x * 1.1, (vAt.z + vAt.y * 1.7) * 3.0); float n = texture2D(cloud, q).r * 0.55 + texture2D(cloud, q * 4.3).g * 0.45; red = smoothstep(0.50, 0.66, n + 0.25 * abs(vAt.x)) * 0.93;
        diffuseColor.rgb = mix(vec3(0.34, 0.27, 0.17) * (0.35 + n * 1.2), vec3(0.055, 0.008, 0.005), red); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.6, 0.22, red);');
  };
  m.customProgramCacheKey = () => 'gnawed';
  const mesh = new THREE.Mesh(mergeGeometries([a, b, c]), m); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

/** What is left of the sign: painted tin, bent and rusty, its right side torn off in the middle of a word. */
function sign(): THREE.Mesh {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, rng = makeRng(88); c.width = 1024; c.height = 640;
  g.fillStyle = '#23402f'; g.fillRect(0, 0, 1024, 640); g.strokeStyle = '#d8cda6'; g.lineWidth = 12; g.strokeRect(26, 26, 1100, 588);
  g.fillStyle = '#ddd2ad'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.font = '700 118px "Arial Narrow", Arial, sans-serif'; g.fillText('PLEASE', 74, 130); g.fillText('DO NOT', 74, 262); g.fillStyle = '#c9a03c'; g.font = '700 138px "Arial Narrow", Arial, sans-serif'; g.fillText('FEED', 74, 408); g.fillText('THE LIONS', 74, 542);
  // Rust eats in from the edge and from every scratch.
  for (let i = 0; i < 520; i++) { const edge = rng() < 0.55, x = edge ? (rng() < 0.5 ? rng() ** 2 * 120 : rng() * 1024) : rng() * 1024, y = edge && x > 120 ? (rng() < 0.5 ? rng() ** 2 * 90 : 640 - rng() ** 2 * 90) : rng() * 640, r = 3 + rng() ** 3 * 34; g.fillStyle = `rgba(${70 + rng() * 50},${30 + rng() * 22},${12 + rng() * 10},${0.15 + rng() * 0.4})`; g.beginPath(); g.ellipse(x, y, r, r * (0.4 + rng()), rng() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 26; i++) { const x = rng() * 1024, y = rng() * 300; g.fillStyle = `rgba(60,24,10,${0.1 + rng() * 0.2})`; g.fillRect(x, y, 2 + rng() * 7, 80 + rng() * 300); }
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(20,14,10,${0.2 + rng() * 0.4})`; g.lineWidth = 1 + rng() * 2; const x = rng() * 1024, y = rng() * 640; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 160, y + (rng() - 0.5) * 70); g.stroke(); }
  // Four claws went through the paint before it tore.
  for (let i = 0; i < 4; i++) { g.strokeStyle = '#0a0908'; g.lineWidth = 7 - i; g.beginPath(); g.moveTo(560 + i * 42, 40 + i * 14); g.quadraticCurveTo(500 + i * 42, 190, 410 + i * 46, 330 - i * 12); g.stroke(); g.strokeStyle = 'rgba(190,190,180,.5)'; g.lineWidth = 1.5; g.stroke(); }
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); g.moveTo(1024, 0); g.lineTo(720, 0);
  const tear: [number, number][] = [[742, 60], [700, 118], [726, 190], [676, 262], [704, 330], [640, 392], [610, 452], [528, 480], [536, 548], [512, 596], [560, 640]]; for (const [x, y] of tear) g.lineTo(x, y);
  g.lineTo(1024, 640); g.closePath(); g.fill();
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const w = 1.5, h = 0.94, plate = new THREE.PlaneGeometry(w, h, 40, 24), p = plate.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), k = clamp((x + 0.05) / 0.45, 0, 1); p.setZ(i, 0.05 * Math.sin(x * 3.4 + y) + 0.16 * k * k + (noise(x * 9, y * 9, 1) - 0.5) * 0.03 * (0.4 + k)); }
  plate.computeVertexNormals();
  const mesh = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.25 })); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

/** Muddy water, disturbed by whoever falls into it. `waves` holds where (x, z), seconds since, and how hard. */
export interface Puddle { mesh: THREE.Mesh; time: { value: number }; waves: { value: THREE.Vector4[] } }
function puddle(live = false): Puddle {
  const time = { value: 0 }, waves = { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) }, m = new THREE.MeshStandardMaterial({ color: 0x15110b, roughness: 0.07, envMapIntensity: 1.7, transparent: true, opacity: 0.94 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { time, waves, cloud: { value: clouds(256) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec3 vAt; uniform float time; uniform vec4 waves[4]; uniform sampler2D cloud;
      float swell(vec2 p) { float h = (texture2D(cloud, p * 0.35 + time * 0.012).r + texture2D(cloud, p * 0.8 - time * 0.017).g) * 0.012;
        for (int i = 0; i < 4; i++) { float r = distance(p, waves[i].xy), t = waves[i].z; if (waves[i].w > 0.0) h += waves[i].w * 0.045 * sin(r * 11.0 - t * 15.0) * exp(-abs(r - t * 1.5) * 1.1) * exp(-t * 0.75); } return h; }`)
      .replace('#include <map_fragment>', `{ float scum = ${live ? 'texture2D(cloud, vAt.xz * 0.11 + time * 0.001).r * 0.62 + texture2D(cloud, mat2(0.8, 0.6, -0.6, 0.8) * vAt.xz * 0.47).b * 0.26 + texture2D(cloud, mat2(0.5, -0.87, 0.87, 0.5) * vAt.xz * 2.1).g * 0.16' : 'texture2D(cloud, vAt.xz * 0.6 + time * 0.004).r * 0.6 + texture2D(cloud, vAt.xz * 2.3).g * 0.4'}; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.05, 0.018), smoothstep(0.55, 0.66, scum) * 0.8); }`)
      .replace('#include <normal_fragment_maps>', 'float e_ = 0.03; vec2 slope_ = vec2(swell(vAt.xz + vec2(e_, 0.0)) - swell(vAt.xz - vec2(e_, 0.0)), swell(vAt.xz + vec2(0.0, e_)) - swell(vAt.xz - vec2(0.0, e_))) / (2.0 * e_); normal = normalize((viewMatrix * vec4(-slope_.x, 1.0, -slope_.y, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => `zoopool-${live}`;
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(4.6, 60).rotateX(-Math.PI / 2), m); mesh.position.y = POOL.level; mesh.receiveShadow = true;
  return { mesh, time, waves };
}

/** Tells the soil and the grass, which the woods share, that they are here now. */
export const layLand = (): void => { woodsStuff(); landOf({ x0: -60, z0: -60, x1: 60, z1: 70 }, 1, (x, z) => 3.2 - Math.abs(Math.hypot(x, z) - 6) * 0.5, { x0: -11, z0: -10, x1: 12, z1: 11 }); };

export interface Zoo { root: THREE.Group; puddle: Puddle; /** Leaves and grass lean on this. */ trees: THREE.Object3D[] }

/** In the level the floor of the den runs level with that of the tunnel behind it. */
export const denFloor = (x: number, z: number, level: number): number => lerp(groundOf(x, z), level, clamp((-z - 11.5) / 2, 0, 1) * clamp(3 - Math.abs(x - DEN.x), 0, 1));

/** `open` leaves out what lies round it, opens the back of the den and lowers the rock toward the camera, for the level that begins here. It is how high the floor behind the den lies. */
export function makeZoo(open?: number): Zoo {
  const live = open !== undefined, roof = (a: number) => topOf(a) * (live ? 1 - 0.68 * clamp(Math.cos(a) * 1.5 + 0.25, 0, 1) : 1), land = live ? (x: number, z: number) => denFloor(x, z, open) : groundOf;
  const root = new THREE.Group(), rng = makeRng(4711), range = (a: number, b: number) => a + rng() * (b - a), pick = (list: readonly string[]) => list[Math.floor(rng() * list.length)];
  if (live) woodsStuff(); else layLand();
  const rock = stone(live), solid = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, rock); m.castShadow = m.receiveShadow = true; return m; };
  // The den: the rock bends back into the dark there.
  const denAngle = Math.atan2(DEN.x, DEN.z), hollow = (a: number, y: number) => { const d = Math.atan2(Math.sin(a - denAngle), Math.cos(a - denAngle)) * 14, k = clamp((1.75 - Math.abs(d)) / 0.5, 0, 1) * clamp((2.15 - 0.35 * d * d * 0.3 - y) / 0.4, 0, 1); return k * k * (3 - 2 * k) * 6.5; };
  const cliff = (g: THREE.BufferGeometry) => { g.index!.array.reverse(); g.computeVertexNormals(); return solid(g); }; // Seen from inside.
  root.add(cliff(grid(64, 560, (r, c) => { const a = c / 560 * Math.PI * 2, v = r / 63, top = roof(a), y = Math.min(1, v * 1.14) * top - 0.3, back = clamp((v - 0.877) / 0.123, 0, 1), R = wallAt(a, y) + back * 5 + hollow(a, y); return [Math.sin(a) * R, y - back * back * 0.8 + (back ? (rough(Math.sin(a) * 9, back * 3, Math.cos(a) * 9) - 0.5) * 0.7 : 0), Math.cos(a) * R]; }, true)));
  // The ledge he bounces off, and a few blocks of the same stuff.
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, seed: number) => solid(grid(26, 44, (r, c) => { const v = r / 25, a = c / 44 * Math.PI * 2, up = Math.min(1, v * 1.35), in_ = v > 0.74 ? 1 - (v - 0.74) / 0.26 : 1, s = Math.sin(a), q = Math.cos(a), k = (0.86 + 0.24 * up + (rough(s * 2.4 + seed, up * 2.6, q * 2.4) - 0.5) * 0.7) * in_, sq = 1 / Math.max(Math.abs(s), Math.abs(q)) ** 0.55; return [x + s * k * sq * w, y - h + up * h + (rough(s * in_ * 3, seed, q * in_ * 3) - 0.5) * 0.24, z + q * k * sq * d]; }, true));
  root.add(block(LEDGE.x, LEDGE.y, LEDGE.z + 1.6, 2.5, 3.1, 2.0, 3), block(5.6, 0.9, 6.2, 1.5, 1.4, 1.1, 8), block(-7.6, 0.75, 4.2, 1.2, 1.2, 1.5, 13), block(8.6, 1.5, -6.4, 1.9, 2, 1.5, 21), block(-3.2, 0.6, -10.6, 1.0, 1.1, 0.8, 34));
  const ground = new THREE.Mesh(grid(170, 170, (r, c) => { const x = (c / 169 - 0.5) * 44, z = (r / 169 - 0.5) * 44; return [x, land(x, z), z]; }, false), woodsStuff().soil); ground.geometry.index!.array.reverse(); ground.geometry.computeVertexNormals(); ground.receiveShadow = true; ground.renderOrder = LAST.soil; root.add(ground);
  if (live) { trim(ground.geometry, (x, _, z) => Math.hypot(x, z) < 14.9); trim(root.children[0] instanceof THREE.Mesh ? root.children[0].geometry : ground.geometry, (x, _, z) => !(z < -13.4 && Math.abs(x - 1.6) < 2.1)); }
  // Behind the rock the ground lies as high as its top, dark, with the trees of the zoo on it.
  const outside = new THREE.Mesh(grid(12, 90, (r, c) => { const a = c / 90 * Math.PI * 2, R = 17.6 + (r / 11) ** 2 * 80; return [Math.sin(a) * R, topOf(a) - 1.4 + 0.3 * r / 11, Math.cos(a) * R]; }, true), woodsStuff().soil); outside.receiveShadow = true; if (!live) root.add(outside);
  const stand = new Stand((x, z) => (Math.hypot(x, z) < 15.5 ? land(x, z) : topOf(Math.atan2(x, z)) - 1.3)), tone = (h: number, s: number, l: number) => new THREE.Color().setHSL(h, s, l).getHex();
  if (!live) for (let i = 0; i < 230; i++) {
    const a = rng() * Math.PI * 2, r = 20 + 50 * rng() ** 1.4, x = Math.sin(a) * r, z = Math.cos(a) * r;
    // A lane for whoever comes flying, and a gap toward the burning tent.
    if (z > 0 && Math.abs(x - z * 0.11) < 1.7 + z * 0.05) continue;
    stand.put(rng() < 0.2 ? 'deadtree1' : pick(['pine1', 'pine2', 'fir2', 'fir3']), x, z, rng() * 6.3, range(0.7, 1.15), tone(0.25, 0.25, range(0.08, 0.16)));
  }
  // The bare tree he comes down through, its boughs over the lane.
  if (!live) stand.put('deadtree2', 0.7, 14.9, 0.7, [1.25, 1.05, 1.25], tone(0.09, 0.2, 0.42)); if (!live) stand.put('deadtree1', -2.3, 15.4, 2.1, [1.1, 0.95, 1.1], tone(0.09, 0.2, 0.4));
  stand.put('fallentree1', 7.4, -1.2, 1.9, 0.62, tone(0.08, 0.25, 0.4)); stand.put('log1', -4.9, -7.2, 0.6, 0.9, tone(0.08, 0.2, 0.42));
  for (let i = 0; i < 26; i++) { const a = rng() * 6.3, r = range(9, 13.2); stand.put(pick(['rock1', 'rock2', 'rock3', 'boulders1']), Math.sin(a) * r, Math.cos(a) * r, rng() * 6.3, range(0.4, 1), tone(0.09, 0.2, range(0.3, 0.45))); }
  for (let i = 0; i < 30; i++) { const a = rng() * 6.3, r = range(10.5, 13.4); if (Math.hypot(Math.sin(a) * r - DEN.x, Math.cos(a) * r - DEN.z) < 3.4 || (a > 3.6 && a < 4.6)) continue; stand.put(pick(['fern1', 'fern2', 'bush2', 'bush3']), Math.sin(a) * r, Math.cos(a) * r, rng() * 6.3, range(0.6, 1.1), tone(0.22, 0.3, range(0.12, 0.22))); }
  for (let i = 0; i < 5200; i++) {
    const x = range(-13, 13), z = range(-12.5, 12), d = Math.hypot(x / POOL.rx, z / POOL.rz), path = Math.abs(x - 0.9 - Math.sin(z * 0.5) * 0.4) < 0.75 && z < -5.4;
    if (d < 1.12 || Math.hypot(x, z) > 13 || (path && rng() < 0.85) || rough(x * 0.45, 9, z * 0.45) < range(0.30, 0.52)) continue;
    // It is trodden down where the lion goes and where the film looks.
    const low = (x > -2.4 && x < 3 && z > -8.6 && z < -1) || (Math.abs(x - 1.2) < 1.7 && z <= -8.6) || Math.hypot(x - BONE.x - 0.5, z - BONE.z - 0.3) < 1.3;
    stand.put(pick(['grass1', 'grass2', 'grass3']), x, z, rng() * 6.3, low ? range(0.10, 0.26) : range(0.45, 1.05), tone(range(0.13, 0.2), 0.34, range(0.16, 0.30)));
  }
  const trees = stand.build(), water = puddle(live), bone = bones(), plate = sign(); root.add(...trees, water.mesh, bone, plate);
  bone.position.set(BONE.x, groundOf(BONE.x, BONE.z) + 0.045, BONE.z); bone.rotation.y = 0.7;
  const a = SIGN.angle, r = wallAt(a, 0.5) - 0.62; plate.position.set(Math.sin(a) * r, groundOf(Math.sin(a) * r, Math.cos(a) * r) + 0.52, Math.cos(a) * r); plate.rotation.set(-0.30, a + Math.PI, 0.13, 'YXZ');
  // The glass that visitors stood behind is gone but for its frame.
  const steel = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.5, metalness: 0.7 }), rail: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) { const b = -1.25 + i * 0.115, R = wallAt(b, topOf(b)) + 1.3, y = topOf(b) - 0.2; if (live && b < -1) continue; rail.push(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 6).translate(Math.sin(b) * R, y + 0.5, Math.cos(b) * R)); if (i % 7 === 3) continue; const e = b + 0.115, R2 = wallAt(e, topOf(e)) + 1.3, A = new THREE.Vector3(Math.sin(b) * R, y + 1.05, Math.cos(b) * R), B = new THREE.Vector3(Math.sin(e) * R2, topOf(e) + 0.85, Math.cos(e) * R2), g = new THREE.CylinderGeometry(0.025, 0.025, A.distanceTo(B), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); const mid = A.add(B).multiplyScalar(0.5); rail.push(g.translate(mid.x, mid.y, mid.z)); }
  const rails = new THREE.Mesh(mergeGeometries(rail), steel); rails.castShadow = true; root.add(rails);
  return { root, puddle: water, trees };
}

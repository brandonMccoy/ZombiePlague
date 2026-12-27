import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LevelDef, Rect, Sewer } from '../data/level';
import type { PropId } from '../data/props';
import { sewerHeight } from '../data/sewerfloor';
import { clamp, rad, type Rng } from '../sim/math';
import { groundTime } from './ground';
import { Kit, mergeModels, paint, spill } from './kit';
import { getModel, hasModel } from './models';

/** The sewer of level 5. Its models come from art/sewer.py, and plain shapes stand in without them. */

/** Metres: walls away from the camera, and those between it and the floor, which would hide who stands behind them. The same in art/sewer.py. */
const HIGH = 4, LOW = 0.5;
/** Where the water stands, metres. */
export const WATER = -0.05;
const STONE = { mat: 'concrete' } as const, OLD = { mat: 'oldbrick' } as const, RUST = { mat: 'rust' } as const;

/** Slow noise, about -1 to 1. */
const waves = (x: number, z: number) => (Math.sin(x * 0.9 + Math.sin(z * 0.7) * 1.7) + Math.sin(z * 1.3 + Math.sin(x * 0.5 + 2) * 1.9) + Math.sin(x * 2.3 + z * 1.9) * 0.6) / 2.6;

/** Metre squares of a level, marked. */
class Squares {
  readonly x0: number; readonly z0: number; readonly w: number; readonly h: number;
  private readonly on: Uint8Array;
  constructor(rects: Rect[], pad: number, area: Rect[] = rects) {
    this.x0 = Math.floor(Math.min(...area.map((r) => r.x0))) - pad; this.z0 = Math.floor(Math.min(...area.map((r) => r.z0))) - pad;
    this.w = Math.ceil(Math.max(...area.map((r) => r.x1))) + pad - this.x0; this.h = Math.ceil(Math.max(...area.map((r) => r.z1))) + pad - this.z0;
    this.on = new Uint8Array(this.w * this.h);
    for (const r of rects) for (let z = Math.round(r.z0); z < Math.round(r.z1); z++) for (let x = Math.round(r.x0); x < Math.round(r.x1); x++) this.on[(z - this.z0) * this.w + x - this.x0] = 1;
  }
  has(x: number, z: number): boolean { const i = x - this.x0, j = z - this.z0; return i >= 0 && j >= 0 && i < this.w && j < this.h && this.on[j * this.w + i] === 1; }
  each(f: (x: number, z: number) => void): void { for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) f(i + this.x0, j + this.z0); }
}

/** A length of wall: its middle, how long it is, and which way it looks. 0 is south, toward the camera, and 90 east. */
export interface Stretch { x: number; z: number; long: number; turn: 0 | 90 | 180 | -90 }
/** Every wall there is round the tunnels. */
export function sewerWalls({ tunnels }: Sewer): Stretch[] {
  const floor = new Squares(tunnels, 1), out: Stretch[] = [];
  for (const [dx, dz, turn] of [[0, -1, 0], [-1, 0, 90], [0, 1, 180], [1, 0, -90]] as const) {
    const flat = dx === 0, edge = (x: number, z: number) => floor.has(x, z) && !floor.has(x + dx, z + dz);
    floor.each((x, z) => {
      if (!edge(x, z) || (flat ? edge(x - 1, z) : edge(x, z - 1))) return;
      let long = 1;
      while (flat ? edge(x + long, z) : edge(x, z + long)) long++;
      out.push(flat ? { x: x + long / 2, z: z + (dz > 0 ? 1 : 0), long, turn } : { x: x + (dx > 0 ? 1 : 0), z: z + long / 2, long, turn });
    });
  }
  return out;
}

/** Metres to a side of the blocks everything is joined in, so whatever is off screen costs nothing. */
const BLOCK = 24;
class Blocks<T> {
  private readonly all = new Map<string, T[]>();
  add(x: number, z: number, thing: T): void { const key = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`, list = this.all.get(key); if (list) list.push(thing); else this.all.set(key, [thing]); }
  map<R>(f: (list: T[]) => R): R[] { return [...this.all.values()].map(f); }
}

/** Where a scanned floor lies in its picture, and which picture that is. */
export function square(name: string): { layer: number; u: number; v: number; du: number; dv: number } | null {
  if (!hasModel(name)) return null;
  const g = getModel(name)[0].geometry, uv = g.getAttribute('uv'), us = Array.from({ length: uv.count }, (_, i) => uv.getX(i)), vs = Array.from({ length: uv.count }, (_, i) => uv.getY(i)), u = Math.min(...us), v = Math.min(...vs);
  return { layer: g.getAttribute('layer').getX(0), u, v, du: Math.max(...us) - u, dv: Math.max(...vs) - v };
}

/** Sheets of ground, a corner at a time. */
export class Sheet {
  readonly at: number[] = []; readonly uv: number[] = []; readonly rgb: number[] = []; readonly layer: number[] = [];
  quad(corners: readonly (readonly [number, number, number])[], uv: readonly (readonly [number, number])[], color: (x: number, z: number) => readonly [number, number, number], layer: number): void {
    // North west, south west, south east, north east.
    for (const i of [0, 1, 2, 0, 2, 3]) { const [x, y, z] = corners[i]; this.at.push(x, y, z); this.uv.push(...uv[i]); this.rgb.push(...color(x, z)); this.layer.push(layer); }
  }
  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry(), set = (name: string, list: number[], n: number) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), n));
    set('position', this.at, 3); set('uv', this.uv, 2); set('color', this.rgb, 3); set('layer', this.layer, 1);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.receiveShadow = true;
    return m;
  }
}

/** Sewage: brown and green, with scum that drifts, froth and slow bubbles. `way` is where it flows. */
export function sewage(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ color: 0x2a2c14, roughness: 0.16, metalness: 0.1, transparent: true, opacity: 0.93 });
  m.onBeforeCompile = (s) => {
    s.uniforms.now = groundTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 way; varying vec2 vAt, vWay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xz; vWay = way;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vAt, vWay; uniform float now;
      float spot(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(i), spot(i + vec2(1.0, 0.0)), f.x), mix(spot(i + vec2(0.0, 1.0)), spot(i + 1.0), f.x), f.y); }
      float rough3(vec2 p) { return soft(p) * 0.55 + soft(p * 2.3 + 7.0) * 0.3 + soft(p * 5.1 + 3.0) * 0.15; }
      float scumAt(vec2 p) { vec2 q = p + 1.4 * vec2(rough3(p * 0.7), rough3(p * 0.7 + 9.0)); return rough3(q * vec2(1.1, 1.1)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // The same drift everywhere, or the scum of two channels would not meet where they cross.
        vec2 flow = vAt - vec2(0.07, 0.04) * now; float scum = scumAt(flow * 0.9) + 0.16 * (rough3(flow * 6.0) - 0.5), skin = smoothstep(0.44, 0.6, scum), edge = smoothstep(0.47, 0.52, scum) * smoothstep(0.6, 0.54, scum);
        // Froth is made of round bubbles of many sizes.
        float foam = 0.0; if (edge > 0.01) for (int i = 0; i < 2; i++) { vec2 q = flow * (i == 0 ? 17.0 : 31.0), c = floor(q); float nearest = 9.0; for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) { vec2 n = c + vec2(float(a), float(b)); nearest = min(nearest, length(q - n - vec2(spot(n), spot(n + 5.3))) / (0.35 + 0.5 * spot(n + 2.1))); } foam += smoothstep(0.75, 0.95, nearest) * smoothstep(1.25, 1.0, nearest) * 0.5 + smoothstep(1.0, 0.0, nearest) * 0.18; }
        float froth = foam * edge * smoothstep(0.35, 0.7, soft(flow * 1.7 + 3.0));
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.4 + 0.7 * soft(vAt * 0.4)), mix(vec3(0.05, 0.047, 0.017), vec3(0.085, 0.062, 0.026), rough3(flow * 3.0)), skin * 0.9);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.22, 0.13), froth);
        vec2 cell = floor(vAt * 2.2), in1 = fract(vAt * 2.2) - 0.5; float born = spot(cell), age = fract(now * (0.12 + born * 0.2) + born * 7.0), bubble = born > 0.8 ? smoothstep(0.03, 0.0, abs(length(in1) - 0.05 - age * 0.12)) * (1.0 - age) : 0.0;
        diffuseColor.rgb += bubble * vec3(0.07, 0.07, 0.035);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.55, skin);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 r = vAt * 3.2 - vWay * now * 0.5; float e = 0.05, h0 = rough3(r) + rough3(r * 0.6 + now * 0.12);
        vec3 bump = vec3((rough3(r + vec2(e, 0.0)) + rough3((r + vec2(e, 0.0)) * 0.6 + now * 0.12) - h0) / e, 0.0, (rough3(r + vec2(0.0, e)) + rough3((r + vec2(0.0, e)) * 0.6 + now * 0.12) - h0) / e);
        normal = normalize(normal - (viewMatrix * vec4(bump * mix(0.3, 0.1, skin), 0.0)).xyz);`);
  };
  return m;
}

/**
 * Filth over the paving and up the foot of the walls: slime, puddles, stains, and grease that runs to the water.
 * `lie` holds how near a wall is (0 to 1), metres to the water, how far up a wall it is, and which way it runs down (1 along x).
 */
export function muck(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 lie; varying vec4 vLie; varying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xz; vLie = lie;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vLie; varying vec2 vAt; float wetness = 0.0, thick = 0.0;
      float spot(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(i), spot(i + vec2(1.0, 0.0)), f.x), mix(spot(i + vec2(0.0, 1.0)), spot(i + 1.0), f.x), f.y); }
      float rough3(vec2 p) { return soft(p) * 0.55 + soft(p * 2.3 + 7.0) * 0.3 + soft(p * 5.1 + 3.0) * 0.15; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wall = vLie.x, up = vLie.z; vec2 p = vAt + vec2(up * 0.7, up * 0.9);
        // Some stretches are far worse than others.
        float bad = smoothstep(0.32, 0.68, soft(vAt * 0.13 + 4.0)), n = rough3(p * 1.3), fine = rough3(p * 7.0);
        float slime = smoothstep(0.6, 0.7, n + 0.2 * (fine - 0.5) + bad * 0.1 + wall * 0.17 - up * 0.2);
        float puddle = up > 0.01 ? 0.0 : smoothstep(0.6, 0.64, rough3(vAt * 0.62 + 31.0) + bad * 0.08 + 0.05 * (fine - 0.5)) * (1.0 - slime);
        // Grease: long tongues from the wall to the water, or down the wall.
        vec2 run = up > 0.01 ? vec2((vAt.x + vAt.y) * 3.4, up * 0.7) : mix(vec2(vAt.x * 2.4, vAt.y * 0.28), vec2(vAt.y * 2.4, vAt.x * 0.28), vLie.w);
        float grease = smoothstep(0.58, 0.7, rough3(run + 0.25 * vec2(fine)) + bad * 0.1 - up * 0.08) * (1.0 - puddle);
        float stain = smoothstep(0.38, 0.72, rough3(p * 0.8 + 17.0) + bad * 0.16) * 0.62;
        float specks = smoothstep(0.72, 0.8, rough3(p * 9.0 + 5.0)) * smoothstep(0.4, 0.62, rough3(p * 0.9 + 50.0));
        vec3 c = vec3(0.012, 0.01, 0.006); float a = stain;
        c = mix(c, vec3(0.045, 0.028, 0.01), grease); a = max(a, grease * 0.8);
        c = mix(c, vec3(0.02, 0.023, 0.012), puddle); a = max(a, puddle * 0.86);
        c = mix(c, mix(vec3(0.026, 0.024, 0.008), mix(vec3(0.078, 0.064, 0.02), vec3(0.06, 0.07, 0.016), soft(p * 0.5 + 9.0)), fine), slime); a = max(a, slime * 0.9);
        c = mix(c, vec3(0.03, 0.02, 0.01), specks * 0.8); a = max(a, specks * 0.85);
        diffuseColor.rgb = c; diffuseColor.a = a * smoothstep(1.35, 0.6, up + 0.5 * fine) * (up > 0.0 ? smoothstep(0.02, 0.3, up) : 1.0);
        wetness = max(puddle, max(slime * 0.8, grease * 0.7)); thick = max(slime, grease * 0.6);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.85, up > 0.0 ? 0.75 : mix(0.27, 0.4, puddle), wetness);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e = 0.04; vec2 q = p * 5.0; float h = rough3(q); normal = normalize(normal - (viewMatrix * vec4(vec3(rough3(q + vec2(e, 0.0)) - h, 0.0, rough3(q + vec2(0.0, e)) - h) / e * (up > 0.0 ? 0.0 : 0.26) * thick, 0.0)).xyz); }`);
  };
  return m;
}

/** Light that comes down through a street grate: a shaft in the damp air, and bars on the floor. */
export function daylight(wide: number, color: number, power: number, bars: boolean): THREE.Group {
  const g = new THREE.Group(), shaft = new THREE.Mesh(new THREE.CylinderGeometry(wide * 0.36, wide * 0.56, 5.4, 28, 1, true), new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(color).multiplyScalar(power) }, now: groundTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float up; varying vec3 vN, vV; varying vec2 a; void main() { up = uv.y; a = position.xz; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform vec3 tint; uniform float now; varying float up; varying vec3 vN, vV; varying vec2 a;
      void main() { float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6), dust = 0.8 + 0.2 * sin(up * 9.0 - now * 0.5 + a.x * 3.0) * sin(a.y * 4.0 + now * 0.3); gl_FragColor = vec4(tint * edge * dust * smoothstep(0.0, 0.25, up) * (1.0 - smoothstep(0.55, 1.0, up)), 1.0); }`,
  }));
  shaft.position.y = 2.7; g.add(shaft);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(wide * 1.7, wide * 1.7), spill(color, power * 26));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.05; pool.renderOrder = 2; g.add(pool);
  if (bars) for (let i = 0; i < 6; i++) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(wide * 0.07, wide * 0.86), spill(color, power * 40));
    ray.rotation.x = -Math.PI / 2; ray.position.set((i - 2.5) * wide * 0.13, 0.055, 0); ray.renderOrder = 3; g.add(ray);
  }
  return g;
}

const MOON = 0x9fb6c8, BULB = 0xffc070;
/** The lamps on the walls and the grates in the street, for the few real lights there are. */
export function sewerLights(level: LevelDef): { x: number; y: number; z: number; failing: boolean; color: number; power: number }[] {
  if (!level.sewer) return [];
  const lamps = level.props.filter((p) => p.prop === 'sewerlamp').map((p, i) => ({ x: p.x + Math.sin(rad(p.rot ?? 0)) * 1.1, y: 3.7, z: p.z + Math.cos(rad(p.rot ?? 0)) * 1.1, failing: i % 3 === 1, color: BULB, power: 52 }));
  const holes = level.props.filter((p) => p.prop === 'sewerhole').map((p) => ({ x: p.x, y: 6.5, z: p.z, failing: false, color: 0xc7b49a, power: 95 }));
  // The moon looks in at the way out.
  const outs = level.props.filter((p) => p.prop === 'sewerout').map((p) => ({ x: p.x + (p.rot === -90 ? -4.5 : 4.5), y: 6, z: p.z, failing: false, color: MOON, power: 110 }));
  return [...lamps, ...holes, ...outs, ...(level.sewer.grates ?? []).map((g) => ({ x: g.x, y: 6, z: g.z, failing: false, color: MOON, power: 55 }))];
}

/** Floor, water, walls and the earth round them. What stands in the tunnels are props. */
export function makeSewer(level: LevelDef, rng: Rng): THREE.Object3D[] {
  const sewer = level.sewer!, floor = new Squares(sewer.tunnels, 14), wet = new Squares(sewer.channels, 1, sewer.tunnels), out: THREE.Object3D[] = [], any = (n: number) => 1 + Math.floor(rng() * n), has = hasModel('sewerwall1');
  const height = (x: number, z: number) => sewerHeight(sewer, x, z);
  /** The chamber of the boss is drawn by ratden.ts, with the earth round it and the wall the last tunnel ends at. */
  const den = level.den, chamber = (x: number, z: number) => den !== undefined && x + 0.5 > den.x - (z > den.z + 6 ? 22 : 15) && x < den.x + 45 && Math.abs(z + 0.5 - den.z) < 45;
  const ends = (s: Stretch) => den !== undefined && s.turn === -90 && Math.abs(s.x - den.x + 15) < 1 && Math.abs(s.z - den.z) < 6;

  // ---- floor
  const stone = square('sewerfloorbrick'), mud = square('sewerfloormud'), sheets = new Blocks<[number, number]>();
  floor.each((x, z) => { if (floor.has(x, z)) sheets.add(x, z, [x, z]); });
  /** 0 against a wall, 1 a metre and more away from it. */
  const open = (x: number, z: number) => {
    let near = 1;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const cx = Math.floor(x) + i, cz = Math.floor(z) + j; if (!floor.has(cx, cz)) near = Math.min(near, Math.hypot(Math.max(cx - x, 0, x - cx - 1), Math.max(cz - z, 0, z - cz - 1))); }
    return near;
  };
  const tone = (x: number, z: number): [number, number, number] => {
    // Darkest along the walls and wherever filth has settled, with grey stone left where the most feet go.
    const fine = waves(x * 3.1 + 4, z * 3.1), filth = clamp(0.45 + 0.45 * waves(x * 0.55 + 11, z * 0.55) + 0.3 * fine, 0, 1), green = clamp(waves(x * 0.5 - 5, z * 0.5 + 3) + 0.3 * fine, 0, 0.7), k = (0.34 + 0.66 * open(x, z)) * (0.6 - 0.36 * filth);
    if (height(x, z) < -0.05) return [0.3, 0.26, 0.17];
    return [k * (0.98 - green * 0.2), k * (0.88 - filth * 0.08), k * (0.68 - filth * 0.18 - green * 0.16)];
  };
  out.push(...sheets.map((cells) => {
    const sheet = new Sheet();
    for (const [x, z] of cells) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const a = x + i / 2, b = z + j / 2, c = a + 0.5, d = b + 0.5, s = wet.has(x, z) ? mud : stone, u = (((a % 2) + 2) % 2) / 2, v = (((b % 2) + 2) % 2) / 2;
      const uv = (p: number, q: number): [number, number] => (s ? [s.u + s.du * clamp(p, 0.004, 0.996), s.v + s.dv * clamp(q, 0.004, 0.996)] : [p * 0.66, q * 0.66]);
      sheet.quad([[a, height(a, b), b], [a, height(a, d), d], [c, height(c, d), d], [c, height(c, b), b]], [uv(u, v), uv(u, v + 0.25), uv(u + 0.25, v + 0.25), uv(u + 0.25, v)], tone, s?.layer ?? 2);
    }
    return sheet.mesh(paint);
  }));

  // ---- filth on it
  const filthy = muck(), slicks = new Blocks<THREE.BufferGeometry>();
  const smear = (x: number, z: number, corners: readonly (readonly [number, number, number])[], normal: readonly [number, number, number], lie: (x: number, y: number, z: number) => readonly number[]) => {
    const g = new THREE.BufferGeometry(), at: number[] = [], how: number[] = [], n: number[] = [];
    for (const i of [0, 1, 2, 0, 2, 3]) { at.push(...corners[i]); how.push(...lie(...corners[i])); n.push(...normal); }
    for (const [name, list, size] of [['position', at, 3], ['normal', n, 3], ['lie', how, 4]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
    slicks.add(x, z, g);
  };
  /** 1 where the nearest water lies to the east or west. */
  const toward = (x: number, z: number) => { for (let d = 1; d < 7; d++) { if (wet.has(x, z + d) || wet.has(x, z - d)) return 0; if (wet.has(x + d, z) || wet.has(x - d, z)) return 1; } return 0; };
  floor.each((x, z) => {
    if (!floor.has(x, z) || wet.has(x, z)) return;
    const way = toward(x, z);
    smear(x, z, [[x, 0.012, z], [x, 0.012, z + 1], [x + 1, 0.012, z + 1], [x + 1, 0.012, z]], [0, 1, 0], (a, _, b) => [1 - open(a, b), 0, 0, way]);
  });
  // Ooze that climbs the foot of every wall, except the near ones, which are only seen from behind.
  for (const s of sewerWalls(sewer)) {
    if (s.turn === 180 || ends(s)) continue;
    const nx = Math.sin(rad(s.turn)), nz = Math.cos(rad(s.turn)), curve = [[0.5, 0.014], [0.36, 0.12], [0.33, 0.5], [0.31, 1.4]];
    for (let a = -s.long / 2; a < s.long / 2; a += 1) for (let i = 0; i < 3; i++) {
      const b = Math.min(a + 1, s.long / 2), spot = (along: number, [off, y]: number[]): [number, number, number] => [s.x + nx * off + nz * along, y, s.z + nz * off - nx * along];
      smear(Math.floor(s.x + nz * a), Math.floor(s.z - nx * a), [spot(a, curve[i + 1]), spot(a, curve[i]), spot(b, curve[i]), spot(b, curve[i + 1])], i ? [nx, 0.2, nz] : [nx * 0.5, 0.85, nz * 0.5], (_x, y) => [1, 0, y, 0]);
    }
  }
  out.push(...slicks.map((list) => { const m = new THREE.Mesh(mergeGeometries(list), filthy); m.receiveShadow = true; m.renderOrder = 0.5; return m; }));

  // ---- water
  if (sewer.channels.length) {
    const water = sewage(), pools = new Blocks<THREE.BufferGeometry>();
    floor.each((x, z) => {
      if (!wet.has(x, z) || !floor.has(x, z)) return;
      const r = sewer.channels.find((c) => x + 0.5 > c.x0 && x + 0.5 < c.x1 && z + 0.5 > c.z0 && z + 0.5 < c.z1)!, along = r.x1 - r.x0 > r.z1 - r.z0, g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(x + 0.5, WATER, z + 0.5);
      g.setAttribute('way', new THREE.BufferAttribute(new Float32Array(along ? [1, 0, 1, 0, 1, 0, 1, 0] : [0, 1, 0, 1, 0, 1, 0, 1]), 2));
      pools.add(x, z, g);
    });
    out.push(...pools.map((list) => { const m = new THREE.Mesh(mergeGeometries(list), water); m.receiveShadow = true; m.renderOrder = 1; return m; }));
  }

  // ---- walls
  const parts = new Blocks<THREE.Object3D>();
  const put = (model: string, x: number, y: number, z: number, turn: number, scale: { sx?: number; sy?: number; sz?: number } = {}) => { const o = new Kit().model(model, 0, 0, 0, scale).build(); o.position.set(x, y, z); o.rotation.y = rad(turn); parts.add(x, z, o); };
  const outlets = level.props.filter((p) => p.prop === 'sewerout');
  for (const s of sewerWalls(sewer)) {
    if (ends(s)) continue;
    // Nothing but night where the sewer lets out.
    if (outlets.some((p) => Math.abs(p.z - s.z) < 7 && Math.abs(p.x - s.x) < 14 && s.turn === (p.rot === -90 ? 90 : -90))) continue;
    const n = Math.max(1, Math.round(s.long / 2)), long = s.long / n, low = s.turn === 180, flat = s.turn === 0 || low;
    const spot = (along: number): [number, number] => (flat ? [s.x + along, s.z] : [s.x, s.z + along]);
    for (let i = 0; i < n; i++) {
      const [x, z] = spot(-s.long / 2 + long * (i + 0.5));
      if (has) { put(low ? 'sewerlow1' : `sewerwall${any(5) % 5 || any(4)}`, x, 0, z, s.turn, { sx: long / 2 }); continue; }
      const tall = low ? LOW : HIGH, o = new Kit().box(long, tall, 0.4, 0, tall / 2, -0.2, low ? 0x2a221c : 0x5a4a3c, OLD).build(); o.position.set(x, 0, z); o.rotation.y = rad(s.turn); parts.add(x, z, o);
    }
    if (low || !has) continue;
    // Arches that held the vault, and a main that runs along between them.
    const ribs = s.long < 5 ? 0 : Math.max(1, Math.round(s.long / 7));
    for (let i = 0; i < ribs; i++) { const [x, z] = spot(-s.long / 2 + (s.long * (i + 0.5)) / ribs); put('sewerrib1', x, 0, z, s.turn); }
    if (s.long >= 8 && rng() < 0.65) for (let i = 0; i < n; i++) { const [x, z] = spot(-s.long / 2 + long * (i + 0.5)), side = rad(s.turn); put('sewerduct1', x + Math.sin(side) * 0.24, 1.98, z + Math.cos(side) * 0.24, s.turn, { sx: long / 2 }); }
  }
  // Corners that stand out into the tunnel.
  if (has) floor.each((x, z) => {
    const near = [[-1, -1], [0, -1], [-1, 0], [0, 0]].filter(([i, j]) => !floor.has(x + i, z + j));
    if (near.length !== 1) return;
    const [i, j] = near[0], sx = i < 0 ? -1 : 1, sz = j < 0 ? -1 : 1;
    // With floor to its north it would hide who stands there.
    put('sewerpost1', x + sx * 0.27, 0, z + sz * 0.27, 0, { sy: sz > 0 ? 0.14 : 1 });
  });
  // Small heaps of filth nobody would trip over, most of them along the walls.
  if (has) floor.each((x, z) => {
    if (!floor.has(x, z) || wet.has(x, z) || height(x + 0.5, z + 0.5) < 0) return;
    const bad = waves(x * 0.21 + 3, z * 0.21), by = open(x + 0.5, z + 0.5) < 0.8;
    if (rng() > (by ? 0.13 : 0.03) * (1 + bad) || level.props.some((p) => Math.hypot(p.x - x - 0.5, p.z - z - 0.5) < 2.2)) return;
    const size = 0.3 + rng() * 0.3, what = rng();
    put(what < 0.6 ? `sewertrash${any(2)}` : what < 0.8 ? `deadrats${any(2)}` : `sewerbones${any(2)}`, x + 0.5, 0, z + 0.5, rng() * 360, what < 0.6 ? { sx: size, sy: size * 0.8, sz: size } : { sx: 0.9, sy: 0.9, sz: 0.9 });
  });
  // Stones along the water.
  if (has) floor.each((x, z) => {
    if (!wet.has(x, z)) return;
    for (const [dx, dz, turn] of [[0, -1, 0], [-1, 0, 90], [0, 1, 180], [1, 0, -90]]) if (!wet.has(x + dx, z + dz) && floor.has(x + dx, z + dz)) put(`sewerkerb${any(3)}`, x + 0.5 + dx * 0.5 - dx * -0.3, 0, z + 0.5 + dz * 0.5 - dz * -0.3, turn);
  });
  out.push(...parts.map((list) => mergeModels(list)));

  // ---- earth, as high as it may be without hiding the floor behind it
  const earth = new Sheet(), dark = new Sheet(), far = 5, top = (x: number, z: number) => {
    for (let d = 0; d <= 4; d++) if (floor.has(x, z - d - 1) || floor.has(x - 1, z - d - 1)) return Math.min(HIGH, LOW - 0.04 + d * 1.25);
    return HIGH;
  };
  const near = (x: number, z: number) => { for (let i = -far; i <= far; i++) for (let j = -far; j <= far; j++) if (floor.has(x + i, z + j)) return true; return false; };
  const soil = (x: number, z: number): [number, number, number] => { const k = 0.012 * (1 + waves(x, z)); return [k, k * 0.8, k * 0.6]; }, black = (): [number, number, number] => [0, 0, 0];
  /** Past the way out there is nothing but the night. */
  const night = (x: number, z: number) => outlets.some((p) => Math.abs(z + 0.5 - p.z) < 6 && (p.rot === -90 ? p.x - x : x - p.x) > 2 && Math.abs(x - p.x) < 24);
  for (let j = 0; j < floor.h; j++) for (let i = 0; i < floor.w; i++) {
    const x = i + floor.x0, z = j + floor.z0;
    if (floor.has(x, z) || chamber(x, z)) continue;
    if (night(x, z)) { dark.quad([[x, -4, z], [x, -4, z + 1], [x + 1, -4, z + 1], [x + 1, -4, z]], [[0, 0], [0, 0], [0, 0], [0, 0]], black, 0); continue; }
    if (near(x, z)) { earth.quad([[x, top(x, z), z], [x, top(x, z + 1), z + 1], [x + 1, top(x + 1, z + 1), z + 1], [x + 1, top(x + 1, z), z]], [[0, 0], [0, 0.4], [0.4, 0.4], [0.4, 0]], soil, 28); continue; }
    let long = 1;
    while (i + long < floor.w && !floor.has(x + long, z) && !near(x + long, z) && !chamber(x + long, z)) long++;
    dark.quad([[x, HIGH, z], [x, HIGH, z + 1], [x + long, HIGH, z + 1], [x + long, HIGH, z]], [[0, 0], [0, 0], [0, 0], [0, 0]], black, 0);
    i += long - 1;
  }
  // No shine at all: the torch would light it brighter than the floor.
  out.push(earth.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
  if (dark.at.length) out.push(dark.mesh(new THREE.MeshBasicMaterial({ color: 0x000000, fog: false })));

  for (const g of sewer.grates ?? []) { const o = daylight(2.4, MOON, 0.045, true); o.position.set(g.x, Math.max(0, height(g.x, g.z)), g.z); out.push(o); }
  // Light does not merge with the rest of a prop.
  for (const p of level.props) if (p.prop === 'sewerhole') { const o = daylight(4.6, 0xd8b890, 0.05, false); o.position.set(p.x, 0.02, p.z); out.push(o); }
  return out;
}

/** What stands in the tunnels, or null if it is none of these. */
export function sewerProp(id: PropId, rng: Rng): THREE.Group | null {
  const k = new Kit(), one = (name: string) => k.model(name), pick = (n: number) => 1 + Math.floor(rng() * n), has = () => hasModel('sewerwall1');
  switch (id) {
    case 'sewerhole':
      if (!has()) return k.box(2, 0.3, 1.4, -0.6, 0.15, 0.4, 0x5a5650, STONE).build();
      one('sewerfall1');
      // The pump of the gas station, on its back in the mud.
      if (hasModel('gaspump2')) k.model('gaspump2', 0.3, 0.42, -1.7, { rx: 1.42, ry: 0.5, rz: 0.2 });
      return k.build();
    case 'sewerlamp': return (has() ? one('sewerlamp1') : k.box(0.1, 0.1, 0.35, 0, 2.8, 0.16, 0x4a4640, RUST)).glowBox(0.13, 0.17, 0.13, 0, 2.63, 0.3, 0xffd9a0).build();
    case 'sewercave': return has() ? one('sewercave1').build() : k.box(12, 1.6, 3, 0, 0.8, 0, 0x5a4c3e, STONE, 0.7).build();
    case 'sewergate': { if (has()) return one('sewergate1').build(); for (let x = -5.8; x < 6; x += 0.4) k.cyl(0.04, 0.04, 3.2, x, 1.6, 0, 0x5c3a26, RUST, 6); return k.box(12, 0.12, 0.12, 0, 3, 0, 0x5c3a26, RUST).build(); }
    case 'sewerfat': return has() ? one('sewerfat1').build() : k.box(12, 2, 3.4, 0, 1, 0, 0xb0a070, {}, 0.7).build();
    case 'sewerpipes': return has() ? one('sewerpipes1').build() : k.cyl(0.46, 0.46, 12, 0, 0.46, 0.3, 0x6a4a34, { ...RUST, rz: Math.PI / 2 }, 14).cyl(0.4, 0.4, 11, 0, 1.2, 0, 0x6a4a34, { ...RUST, rz: Math.PI / 2 }, 14).build();
    case 'sewerout': return has() ? one('sewerout1').build() : k.box(0.9, 4, 1.8, 5.5, 2, 0, 0x6a655a, STONE).box(0.9, 0.5, 1.8, -5.5, 0.25, 0, 0x6a655a, STONE).build();
    case 'sewerpump': return has() ? one('sewerpump1').build() : k.box(1.6, 1.1, 1.1, 0, 0.55, 0, 0x4a5a4c, RUST).build();
    case 'sewervalve': return has() ? one('sewervalve1').build() : k.cyl(0.2, 0.2, 1.2, 0, 0.6, 0, 0x6a4a34, RUST, 12).build();
    case 'cablereel': return has() ? one('cablereel1').build() : k.cyl(0.6, 0.6, 0.76, 0, 0.38, 0, 0x7a6448, { mat: 'wood' }, 16).build();
    case 'sewercolumn': return has() ? one('sewercolumn1').build() : k.box(1.1, 2.4, 1.1, 0, 1.2, 0, 0x5a4a3c, OLD).build();
    case 'railing': return has() ? one('railing1').build() : k.box(4, 0.06, 0.06, 0, 1, 0, 0x5c3a26, RUST).box(0.06, 1, 0.06, -1.9, 0.5, 0, 0x5c3a26, RUST).box(0.06, 1, 0.06, 1.9, 0.5, 0, 0x5c3a26, RUST).build();
    case 'toolcart': return has() ? one('toolcart1').build() : k.box(1.2, 0.9, 0.7, 0, 0.5, 0, 0x8a3a24, RUST).build();
    case 'sewertrash': return has() ? one(`sewertrash${pick(2)}`).build() : k.ball(0.5, 0, 0.05, 0, 0x3a3020).build();
    case 'sewerbones': return has() ? one(`sewerbones${pick(2)}`).build() : k.box(0.4, 0.06, 0.06, 0, 0.03, 0, 0xb0a480).build();
    case 'deadrats': return has() ? one(`deadrats${pick(2)}`).build() : k.box(0.3, 0.1, 0.12, 0, 0.05, 0, 0x2a2420).build();
    case 'hardhat': return has() ? one(`hardhat${pick(2)}`).build() : k.ball(0.14, 0, 0.05, 0, 0xc08a1c, 1).build();
    case 'sewercone': return has() ? one('sewercone1').build() : k.cyl(0.03, 0.16, 0.6, 0, 0.3, 0, 0xb84a1c, {}, 10).build();
    case 'sewerladder': { if (has()) return one('sewerladder1').build(); for (let y = 0.3; y < 4; y += 0.3) k.box(0.46, 0.03, 0.03, 0, y, 0.16, 0x5c3a26, RUST); return k.build(); }
    case 'sewerpipe': return has() ? one('sewerpipe1').build() : k.cyl(0.5, 0.5, 0.6, 0, 1.3, 0.3, 0x6a4a34, { ...RUST, rx: Math.PI / 2 }, 14).build();
    default: return null;
  }
}

/** Filth that cockroaches live in. */
export interface Nest {
  group: THREE.Group;
  /** How much of its health is left, 1 to 0. Below half it is torn open. */
  hit(left: number): void;
  /** 0 to 1 over 0.8 s: it flies apart. What stays lies flat and stops nobody. */
  burst(t: number): void;
  /** Cockroaches crawl over it. `now` in seconds. */
  idle(now: number): void;
}

const CRAWLERS = 46;
let roachShape: THREE.BufferGeometry | null = null;
/** 6 cm of shiny back, with its head toward +z. */
function roach(): THREE.BufferGeometry {
  if (roachShape) return roachShape;
  const back = new THREE.SphereGeometry(0.5, 7, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.034, 0.024, 0.066), legs = [-1, 0, 1].map((i) => new THREE.BoxGeometry(0.066, 0.003, 0.004).rotateY(i * 0.5).translate(0, 0.004, i * 0.014)), feelers = [-1, 1].map((i) => new THREE.BoxGeometry(0.002, 0.002, 0.04).rotateY(i * 0.4).translate(i * 0.009, 0.01, 0.047));
  return (roachShape = mergeGeometries([back, ...legs, ...feelers].map((g) => { g.deleteAttribute('uv'); return g; })));
}

export function makeNest(seed: number): Nest {
  const group = new THREE.Group(), has = hasModel('roachnest1'), model = (name: string, tall: number) => { const g = has ? new Kit().model(name).build() : new Kit().box(1.9, tall, 1.9, 0, tall / 2, 0, 0x3a2a1a, {}, 0.6).build(); group.add(g); return g; };
  const luck = (i: number) => { const v = Math.sin((i + seed * 13.7) * 127.1) * 43758.5453; return v - Math.floor(v); };
  const whole = model('roachnest1', 1.2), worn = model('nestworn1', 0.9), ruin = model('nestruin1', 0.08), heap = new THREE.Group();
  group.rotation.y = (luck(3) - 0.5) * 0.5;
  heap.add(whole, worn); group.add(heap);
  const sick = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), spill(0xc8a03a, 1)); sick.rotation.x = -Math.PI / 2; sick.position.y = 0.05; sick.renderOrder = 2; group.add(sick);
  const bugs = new THREE.InstancedMesh(roach(), new THREE.MeshStandardMaterial({ color: 0x3a1608, roughness: 0.28, metalness: 0.15 }), CRAWLERS), pose = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(), ahead = new THREE.Vector3(), basis = new THREE.Matrix4();
  bugs.frustumCulled = false; group.add(bugs);
  const shards = Array.from({ length: 16 }, (_, i) => { const s = 0.12 + luck(i) * 0.22, m = new Kit().box(s * 1.4, s * 0.6, s, 0, 0, 0, i % 4 ? 0x33241a : 0x6a5838, { mat: i % 4 ? 'dirt' : 'cloth' }, 0.7).build(); m.visible = false; group.add(m); return m; });
  let left = 1, gone = 0;
  const show = () => { whole.visible = !gone && left > 0.5; worn.visible = !gone && left <= 0.5; ruin.visible = gone > 0; };
  /** On its side at an angle and a height, 0 to 1. Without a nest, on the floor round it. */
  const spot = (a: number, h: number, out: THREE.Vector3) => { const tall = left > 0.5 ? 1.3 : 0.95, k = (h * Math.PI) / 2, r = Math.cos(k) ** 0.62 * 1.03; return out.set(Math.cos(a) * r, Math.sin(k) ** 0.9 * tall * 1.02, Math.sin(a) * r); };
  const at = new THREE.Vector3(), next = new THREE.Vector3();
  show();
  return {
    group,
    hit(share) { left = share; show(); },
    burst(t) {
      gone = t; show(); bugs.visible = t < 1; sick.visible = t < 0.3;
      shards.forEach((m, i) => {
        const a = luck(i + 20) * 6.28, d = 0.5 + luck(i + 40) * 1.7, k = clamp(t, 0, 1);
        m.visible = t > 0; m.position.set(Math.cos(a) * d * k, 0.06 + (1 - k) * 0.6 + (1.2 + luck(i) * 1.6) * 4 * k * (1 - k) * 0.5, Math.sin(a) * d * k); m.rotation.set(k * luck(i + 5) * 9, a, k * 7 * luck(i + 7));
      });
    },
    idle(now) {
      // It breathes a little, as if it were one animal.
      const heave = 1 + Math.sin(now * 2.1 + seed) * 0.012 + (left <= 0.5 ? Math.sin(now * 17) * 0.004 : 0);
      heap.scale.set(heave, 2 - heave, heave);
      (sick.material as THREE.MeshBasicMaterial).color.setHex(0xc8a03a).multiplyScalar(0.9 + 0.5 * Math.sin(now * 2.1 + seed));
      for (let i = 0; i < CRAWLERS; i++) {
        const way = luck(i) < 0.5 ? -1 : 1, pace = 0.12 + luck(i + 60) * 0.3, t = now * pace + luck(i + 90) * 40, step = t + 0.35 * Math.sin(t * 5 + i);
        const path = (s: number, out: THREE.Vector3) => { const a = luck(i + 30) * 6.28 + way * s * 0.9; if (gone || luck(i + 11) < 0.25) { const r = 1.1 + luck(i + 50) * 0.35 + 0.12 * Math.sin(s * 3 + i) + gone * 3; return out.set(Math.cos(a) * r, 0.012, Math.sin(a) * r); } return spot(a, clamp(0.4 + 0.38 * Math.sin(s * 1.3 + i * 2.1), 0.02, 0.92), out); };
        path(step, at); path(step + 0.02, next);
        ahead.subVectors(next, at); if (ahead.lengthSq() < 1e-9) ahead.set(0, 0, 1);
        ahead.normalize();
        if (at.y > 0.02) normal.set(at.x, at.y * 0.9, at.z).normalize(); else normal.copy(up);
        const side = new THREE.Vector3().crossVectors(normal, ahead).normalize(); ahead.crossVectors(side, normal);
        pose.matrix.copy(basis.makeBasis(side, normal, ahead)).setPosition(at).scale(new THREE.Vector3().setScalar(0.9 + luck(i + 70) * 0.9));
        bugs.setMatrixAt(i, pose.matrix);
      }
      bugs.instanceMatrix.needsUpdate = true;
    },
  };
}

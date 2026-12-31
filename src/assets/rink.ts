import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RINK, SLAB_MIDDLES, SLABS, POOL, type Shape } from '../data/rink';
import { clamp, lerp, makeRng } from '../sim/math';
import { Kit } from './kit';
import { hasModel } from './models';
import { NOISE } from './sculpt';

/**
 * The exhibit of the polar bear: a frozen pool among painted rocks, icebergs of ice and plaster, the timber bridge of the zoo train,
 * and the glass wall of the aquarium. Everything is made here, in metres from the middle of the pool, with the ice at height 0.
 */
const V3 = THREE.Vector3;
type Luck = () => number;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Metres from the ice down to the water, and how thick the ice is. */
export const WATER = 0.42, THICK = 0.55;

// ---- ice

const CELLS = 64;
let grains: THREE.Data3DTexture | undefined;
/**
 * The numbers `hash3` of NOISE gives for whole cells, kept in a texture. The floor asks for hundreds of them, and Direct3D
 * took over ten seconds to build it when each was worked out on the spot.
 */
function grain(): THREE.Data3DTexture {
  if (grains) return grains;
  const f = Math.fround, fract = (n: number) => f(n - Math.floor(n)), side = Array.from({ length: CELLS }, (_, i) => f(fract(f(f((i < CELLS / 2 ? i : i - CELLS) * f(0.3183)) + f(0.1))) * 17)), data = new Uint8Array(CELLS ** 3);
  for (let z = 0, n = 0; z < CELLS; z++) for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) data[n++] = fract(f(f(f(side[x] * side[y]) * side[z]) * f(f(side[x] + side[y]) + side[z]))) * 255;
  grains = new THREE.Data3DTexture(data, CELLS, CELLS, CELLS); grains.format = THREE.RedFormat;
  grains.wrapS = grains.wrapT = grains.wrapR = THREE.RepeatWrapping; grains.minFilter = grains.magFilter = THREE.LinearFilter; grains.needsUpdate = true;
  return grains;
}
/** NOISE with its numbers read from `grain`. The pattern is the same as far as 32 cells from the origin, and repeats after that. */
const GRAIN = /* glsl */ `
  uniform highp sampler3D grain;
  float hash3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float lumps(vec3 p) { vec3 i = floor(p), f = p - i; return textureLod(grain, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${CELLS}.0, 0.0).r; }`;

let ice: THREE.MeshStandardMaterial | undefined;
/** Clear hard ice with cracks and bubbles in it, for his armour, the icebergs and whatever breaks off. */
export function iceMaterial(): THREE.MeshStandardMaterial {
  if (ice) return ice;
  ice = new THREE.MeshStandardMaterial({ color: '#7f9fae', roughness: 0.2, metalness: 0, flatShading: true, envMapIntensity: 1.5 });
  ice.onBeforeCompile = (s) => {
    s.uniforms.grain = { value: grain() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIce;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIce = position * vec3(length(modelMatrix[0].xyz));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vIce;${GRAIN}${SEAMS}`)
      .replace('#include <roughnessmap_fragment>', `float mist4 = lumps(vIce * 2.3) * 0.6 + lumps(vIce * 7.0) * 0.4, crack4 = seam(vec2(vIce.x + vIce.z * 0.8, vIce.y * 0.8 + vIce.z * 0.3) * 1.1, 0.03) * smoothstep(0.42, 0.6, lumps(vIce * 1.3 + 4.0));
        diffuseColor.rgb *= mix(0.30, 1.05, mist4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.87, 0.93), crack4 * 0.5);
        float roughnessFactor = mix(roughness, 0.7, smoothstep(0.55, 0.8, mist4));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Light that has gone round inside of it comes out at the edges.
        float rim4 = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0); totalEmissiveRadiance += vec3(0.05, 0.20, 0.30) * (0.12 + rim4 * 0.9) + vec3(0.12, 0.22, 0.27) * crack4 * 0.18;`);
  };
  ice.customProgramCacheKey = () => 'hard-ice';
  return ice;
}

/** Corners of a six sided spike with a broken point. */
export function crystal(foot: THREE.Vector3, way: THREE.Vector3, tall: number, wide: number, luck: Luck): number[] {
  const side = new V3(1, 0, 0).cross(way), out: number[] = [];
  if (side.lengthSq() < 0.01) side.set(0, 0, 1).cross(way);
  side.normalize(); const other = new V3().crossVectors(way, side), n = 5, a = luck() * 6, low: THREE.Vector3[] = [], mid: THREE.Vector3[] = [], tip = foot.clone().addScaledVector(way, tall).addScaledVector(side, (luck() - 0.5) * wide * 0.8);
  for (let i = 0; i < n; i++) { const t = a + (i / n) * Math.PI * 2, r = wide * (0.8 + luck() * 0.4), o = side.clone().multiplyScalar(Math.cos(t) * r).addScaledVector(other, Math.sin(t) * r); low.push(foot.clone().add(o)); mid.push(foot.clone().addScaledVector(way, tall * (0.55 + luck() * 0.2)).addScaledVector(o, 0.72)); }
  const tri = (...q: THREE.Vector3[]) => { for (const o of q) out.push(o.x, o.y, o.z); };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(low[i], low[j], mid[j]); tri(low[i], mid[j], mid[i]); tri(mid[i], mid[j], tip); }
  // Outward, whichever way the frame turns.
  const e = new V3(out[3] - out[0], out[4] - out[1], out[5] - out[2]).cross(new V3(out[6] - out[0], out[7] - out[1], out[8] - out[2]));
  if (e.dot(low[0].clone().add(low[1]).multiplyScalar(0.5).sub(foot)) < 0) for (let i = 0; i < out.length; i += 9) for (let k = 0; k < 3; k++) [out[i + 3 + k], out[i + 6 + k]] = [out[i + 6 + k], out[i + 3 + k]];
  return out;
}
const loose = (out: number[]): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals(); return g; };
/** A lump with flat faces. */
function chunk(luck: Luck, w: number, h: number, d: number, detail = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position as THREE.BufferAttribute, seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) { const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(3)).join(), k = seen.get(key) ?? 0.74 + luck() * 0.5; seen.set(key, k); p.setXYZ(i, p.getX(i) * k * w, p.getY(i) * k * h, p.getZ(i) * k * d); }
  g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}

// ---- the floor

/**
 * Cracks that run straight and branch at corners, and a star of them round a spot. Goes after GRAIN. The loops here and in the floor end at
 * `few`, whose answer Direct3D's compiler cannot tell beforehand. Where it can, it writes out every round, and the floor took it seconds.
 */
const SEAMS = /* glsl */ `
  int few(int most) { return min(most, int(abs(cameraPosition.y)) + 99); }
  vec2 spot9(vec2 i) { ivec2 at = ivec2(i) & ${CELLS - 1}; return vec2(texelFetch(grain, ivec3(at, 1), 0).r, texelFetch(grain, ivec3(at, 7), 0).r); }
  float seam(vec2 p, float wide) {
    p += (vec2(lumps(vec3(p * 3.1, 1.0)), lumps(vec3(p * 3.1, 8.0))) - 0.5) * 0.10; vec2 i = floor(p), f = p - i, near = vec2(0.0); float best = 9.0, edge = 9.0;
    for (int c = 0, n = few(9); c < n; c++) { vec2 o = vec2(float(c % 3 - 1), float(c / 3 - 1)), d = o + spot9(i + o) - f; float l = dot(d, d); if (l < best) { best = l; near = d; } }
    for (int c = 0, n = few(9); c < n; c++) { vec2 o = vec2(float(c % 3 - 1), float(c / 3 - 1)), d = o + spot9(i + o) - f, e = d - near; if (dot(e, e) > 0.0001) edge = min(edge, dot(0.5 * (d + near), normalize(e))); }
    return 1.0 - smoothstep(0.0, wide, edge);
  }
  float rays(vec2 d, float seed, float reach) {
    float r = length(d), n = 11.0, a = (atan(d.y, d.x) / 6.28318 + 0.5) * n, k = r * 1.1, j = floor(k), out9 = 0.0;
    for (int m = -1, last = few(2); m < last; m++) { float id = mod(floor(a) + float(m) + n, n), far = reach * (0.45 + 0.6 * hash3(vec3(id, seed, 2.0))), mid = floor(a) + float(m) + 0.5 + mix(hash3(vec3(id, j, seed)) - 0.5, hash3(vec3(id, j + 1.0, seed)) - 0.5, k - j) * 1.1; out9 = max(out9, (1.0 - smoothstep(0.012, 0.05, abs(a - mid) * 6.28318 / n * r)) * (1.0 - smoothstep(far * 0.85, far, r))); }
    return out9;
  }`;

export const MOST_HOLES = 8, MOST_CRACKS = 8;
/** What the floor shows. Places are in metres from the middle of the pool. */
export interface IceState {
  /** His dark shape under the ice: x, z, which way he swims, and how plainly he shows. */
  shade: { value: THREE.Vector4 };
  /** x, z, metres from the middle to the edge. */
  holes: { value: THREE.Vector3[] };
  /** x, z, how far they reach, and how much of it has opened. */
  cracks: { value: THREE.Vector4[] };
  time: { value: number };
  /** Light from the tank, until it is empty. */
  glow: { value: number };
}
/** Whole, the floor has holes in it, and its pieces have none. Both share one program. */
function floorMaterial(state: IceState, holed: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2, envMapIntensity: 1.2 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, state, { grain: { value: grain() }, holed: { value: Number(holed) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRink; attribute vec3 home;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRink = home;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRink; uniform float glow, holed; uniform vec4 shade, cracks[${MOST_CRACKS}]; uniform vec3 holes[${MOST_HOLES}]; uniform float time;${GRAIN}
      ${SEAMS}
      float bearAt(vec2 p) {
        // Seen from above: a long body, four legs that paddle, and a narrow head.
        vec2 d = p - shade.xy; float c = cos(shade.z), s = sin(shade.z); vec2 q = vec2(d.x * c - d.y * s, d.x * s + d.y * c); q += (vec2(lumps(vec3(p * 1.3, time * 0.7)), lumps(vec3(p * 1.3, 9.0 + time * 0.7))) - 0.5) * 0.7;
        q.x += sin(q.y * 0.8 - time * 4.0) * 0.16; float body = length(q / vec2(1.35, 2.5)); body = min(body, length((q - vec2(0.0, 2.7)) / vec2(0.62, 1.35)));
        for (int i = 0, n = few(4); i < n; i++) { float m = i < 2 ? 1.0 : -1.0, f = mod(float(i), 2.0) < 0.5 ? 1.5 : -1.7; body = min(body, length((q - vec2(m * 1.45, f + sin(time * 5.0 + float(i) * 1.9) * 0.55)) / vec2(0.8, 0.5))); }
        return 1.0 - smoothstep(0.55, 1.35, body);
      }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      vec2 at5 = vRink.xz; float ragged = (lumps(vec3(at5 * 2.2, 1.0)) - 0.5) * 0.9 + (lumps(vec3(at5 * 6.0, 1.0)) - 0.5) * 0.3, lip = 9.0;
      if (holed > 0.5) for (int i = 0, n = few(${MOST_HOLES}); i < n; i++) if (holes[i].z > 0.02) lip = min(lip, distance(at5, holes[i].xy) - holes[i].z * (1.0 + ragged * 0.5));
      if (lip < 0.0) discard;`)
      .replace('#include <roughnessmap_fragment>', `
      bool top5 = vRink.y > -0.01; float roughnessFactor = roughness;
      vec2 t5 = mat2(0.80, 0.60, -0.60, 0.80) * at5; t5 += (vec2(lumps(vec3(t5 * 1.9, 4.0)), lumps(vec3(t5 * 1.9, 9.0))) - 0.5) * 0.8; float cloud5 = lumps(vec3(t5 * 0.35, 0.0)) * 0.5 + lumps(vec3(t5.yx * 1.1, 2.0)) * 0.3 + lumps(vec3(t5 * 4.3, 5.0)) * 0.2, snow5 = smoothstep(0.56, 0.76, cloud5 + (lumps(vec3(t5.yx * 11.0, 1.0)) - 0.5) * 0.16 + (lumps(vec3(t5 * 27.0, 1.0)) - 0.5) * 0.10);
      vec3 deep5 = mix(vec3(0.007, 0.024, 0.033), vec3(0.050, 0.100, 0.118), cloud5);
      // Old cracks, white where the light catches in them, and deeper ones that look shifted.
      vec2 eye5 = normalize(cameraPosition.xz - at5 + 0.001) * 0.16;
      vec3 seams5[5] = vec3[5](vec3(at5 * 0.17, 0.010), vec3(at5 * 0.52 + 7.0, 0.020), vec3((at5 + eye5) * 0.17, 0.035), vec3((at5 + eye5) * 0.52 + 7.0, 0.06), vec3(at5 * 0.75 + 3.0, 0.03)); float seam5[5];
      for (int i = 0, n = few(5); i < n; i++) seam5[i] = seam(seams5[i].xy, seams5[i].z);
      float wide5 = smoothstep(0.40, 0.55, lumps(vec3(at5 * 0.33, 3.0))), fine5 = smoothstep(0.50, 0.62, lumps(vec3(at5 * 0.4, 6.0)));
      float old5 = max(seam5[0] * wide5, seam5[1] * fine5 * 0.7), under5 = max(seam5[2] * wide5, seam5[3] * fine5 * 0.6);
      // Claw marks and the tracks of whatever slid here.
      vec2 turned5 = vec2(at5.x * 0.8 + at5.y * 0.6, at5.y * 0.8 - at5.x * 0.6); float scratch5 = smoothstep(0.70, 0.86, lumps(vec3(turned5.x * 17.0, turned5.y * 0.55, 2.0))) * smoothstep(0.45, 0.65, lumps(vec3(at5 * 0.5, 8.0)));
      vec3 ice5 = deep5 + vec3(0.10, 0.18, 0.21) * under5 * 0.5; float dark5 = shade.w > 0.0 ? bearAt(at5 + eye5 * 1.6) * shade.w : 0.0;
      ice5 *= 1.0 - 0.93 * dark5; ice5 = mix(ice5, vec3(0.30, 0.37, 0.41), old5 * 0.6 + scratch5 * 0.22);
      float new5 = 0.0, web5 = seam5[4]; for (int i = 0, n = few(${MOST_CRACKS}); i < n; i++) { vec4 c = cracks[i]; if (c.w <= 0.0) continue; vec2 d = at5 - c.xy; float r = length(d); if (r > c.z * 1.3) continue; new5 = max(new5, max(rays(d, c.x, c.z * c.w), web5 * 0.75 * (1.0 - smoothstep(c.z * c.w * 0.45, c.z * c.w * 0.75, r + (lumps(vec3(at5 * 0.9, c.y)) - 0.5) * 3.0)))); }
      ice5 = mix(ice5, vec3(0.80, 0.90, 0.95), new5 * 0.9);
      ice5 = mix(ice5, vec3(0.27, 0.30, 0.33) * (0.6 + 0.7 * lumps(vec3(at5 * 14.0, 3.0))) * mix(vec3(1.0), vec3(0.62, 0.55, 0.44), smoothstep(0.5, 0.75, lumps(vec3(at5 * 0.6, 12.0)))), snow5 * 0.8 * (1.0 - dark5 * 0.55)); ice5 = mix(ice5, vec3(0.52, 0.66, 0.72), 1.0 - smoothstep(0.0, 0.16, lip));
      if (!top5) ice5 = mix(vec3(0.13, 0.35, 0.42), vec3(0.42, 0.62, 0.68), smoothstep(-${THICK.toFixed(2)}, 0.0, vRink.y) * 0.8 + 0.3 * (lumps(vec3(vRink * vec3(3.0, 9.0, 3.0))) - 0.5));
      diffuseColor.rgb = ice5; roughnessFactor = top5 ? mix(mix(0.24, 0.42, cloud5), 0.92, max(snow5, max(new5, scratch5 * 0.6))) : 0.35;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (top5) { float e = 0.06; vec2 g5 = vec2(lumps(vec3((at5 + vec2(e, 0.0)) * 2.2, 0.0)) - lumps(vec3((at5 - vec2(e, 0.0)) * 2.2, 0.0)), lumps(vec3((at5 + vec2(0.0, e)) * 2.2, 0.0)) - lumps(vec3((at5 - vec2(0.0, e)) * 2.2, 0.0))); normal = normalize(normal - (viewMatrix * vec4(g5.x, 0.0, g5.y, 0.0)).xyz * (0.10 + snow5 * 0.9)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nif (!top5) totalEmissiveRadiance += vec3(0.01, 0.05, 0.065);
        // The tank mirrored in the ice.
        else totalEmissiveRadiance += vec3(0.004, 0.085, 0.082) * exp(-max(0.0, at5.y + 10.5) * 0.30) * smoothstep(17.0, 11.0, abs(at5.x)) * (1.0 - snow5 * 0.7) * (0.6 + 0.8 * lumps(vec3(at5.x * 1.6, at5.y * 0.25, 9.0))) * glow;`);
  };
  m.customProgramCacheKey = () => 'rink-floor';
  return m;
}
/** A sheet of ice with a side all round. `home` keeps where it was when it moves. */
function sheet(shape: Shape, ragged: number, luck: Luck): THREE.BufferGeometry {
  const rim: [number, number][] = [];
  shape.forEach(([ax, az], i) => { const [bx, bz] = shape[(i + 1) % shape.length], long = Math.hypot(bx - ax, bz - az), n = ragged ? Math.max(1, Math.round(long / 0.9)) : 1; for (let k = 0; k < n; k++) { const t = k / n, push = k ? (luck() - 0.35) * ragged : 0; rim.push([lerp(ax, bx, t) + ((bz - az) / long) * push, lerp(az, bz, t) - ((bx - ax) / long) * push]); } });
  const mx = rim.reduce((n, [x]) => n + x, 0) / rim.length, mz = rim.reduce((n, [, z]) => n + z, 0) / rim.length, out: number[] = [];
  rim.forEach(([ax, az], i) => {
    const [bx, bz] = rim[(i + 1) % rim.length];
    out.push(mx, 0, mz, bx, 0, bz, ax, 0, az);
    out.push(ax, 0, az, bx, 0, bz, bx, -THICK, bz, ax, 0, az, bx, -THICK, bz, ax, -THICK, az);
  });
  const g = loose(out); g.setAttribute('home', g.attributes.position.clone());
  // The tops count as the top however far they have sunk.
  const h = g.attributes.home as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < h.count; i++) if (n.getY(i) < 0.5) h.setY(i, Math.min(-0.02, h.getY(i) - 0.02));
  return g;
}

/** One slab. Whole it only sways a little, and broken its pieces tip over and go down. */
class Slab {
  readonly group = new THREE.Group(); private readonly parts: { o: THREE.Mesh; dx: number; dz: number; spin: THREE.Vector3; late: number }[] = []; private gone = 0;
  constructor(readonly i: number, m: THREE.Material, luck: Luck) {
    const { x, z } = SLAB_MIDDLES[i], s = SLABS[i], ragged = s.flatMap(([ax, az], k) => { const [bx, bz] = s[(k + 1) % s.length], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.3)), q: [number, number][] = []; for (let j = 0; j < n; j++) { const push = j ? (luck() - 0.3) * 0.3 : 0, long = Math.hypot(bx - ax, bz - az); q.push([lerp(ax, bx, j / n) + ((bz - az) / long) * push, lerp(az, bz, j / n) - ((bx - ax) / long) * push]); } return q; });
    // Cut like a cake, two or three edges to a piece. Together nobody sees where.
    for (let k = 0; k < ragged.length;) {
      const n = Math.min(ragged.length - k, 2 + Math.floor(luck() * 2)), piece: [number, number][] = [[x, z]]; for (let j = 0; j <= n; j++) piece.push(ragged[(k + j) % ragged.length]); k += n;
      const o = new THREE.Mesh(sheet(piece, 0, luck), m), mx = piece.reduce((c, q) => c + q[0], 0) / piece.length, mz = piece.reduce((c, q) => c + q[1], 0) / piece.length; o.geometry.translate(-mx, 0, -mz); o.position.set(mx, 0, mz); o.receiveShadow = true; o.castShadow = false;
      const d = Math.hypot(mx - x, mz - z) || 1; this.parts.push({ o, dx: (mx - x) / d, dz: (mz - z) / d, spin: new V3((mz - z) / d, luck() * 0.8 - 0.4, -(mx - x) / d), late: luck() * 0.25 }); this.group.add(o);
    }
  }
  /** `k` is how close it is to breaking, and `down` whether it has. */
  update(dt: number, time: number, k: number, down: boolean): void {
    this.gone = down ? this.gone + dt : 0; this.group.visible = this.gone < 5;
    const sway = down ? 0 : 1; this.group.position.y = sway * (0.018 * Math.sin(time * 0.9 + this.i * 1.7) - 0.012 + k * 0.05 + k * 0.02 * Math.sin(time * 55)); this.group.rotation.set(0, 0, 0);
    for (const p of this.parts) {
      const t = Math.max(0, this.gone - p.late), up = Math.max(0, 0.9 * t * Math.exp(-t * 3.4) * 2.2), sinks = smooth(0.5, 3.8, t) * 2.4, home = p.o.userData.home as THREE.Vector3 | undefined ?? (p.o.userData.home = p.o.position.clone());
      p.o.position.set(home.x + p.dx * out(t) * 1.1, up - WATER * smooth(0, 0.6, t) - sinks, home.z + p.dz * out(t) * 1.1); p.o.rotation.set(p.spin.x * t * 0.34, p.spin.y * t * 0.3, p.spin.z * t * 0.34);
    }
  }
}
const out = (t: number) => 1 - Math.exp(-t * 1.8);

// ---- icebergs

export class Iceberg {
  readonly group = new THREE.Group(); private readonly whole = new THREE.Group(); private readonly bits: { o: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; from: THREE.Vector3; size: number }[] = [];
  constructor(x: number, z: number, luck: Luck) {
    const m = iceMaterial(), parts = [chunk(luck, 1.28, 1.5, 1.25, 2).translate(0, 0.75, 0), chunk(luck, 0.92, 1.7, 0.95, 2).translate(-0.22, 1.9, 0.1), chunk(luck, 0.52, 1.1, 0.55, 1).translate(0.42, 2.1, -0.2)], spikes: number[] = [];
    for (let i = 0; i < 9; i++) { const a = luck() * 6.28, r = 0.75 + luck() * 0.4; spikes.push(...crystal(new V3(Math.cos(a) * r, 0.1 + luck() * 0.5, Math.sin(a) * r), new V3(Math.cos(a) * 0.6, 0.9 + luck(), Math.sin(a) * 0.6).normalize(), 0.5 + luck() * 0.8, 0.1 + luck() * 0.09, luck)); }
    const body = new THREE.Mesh(mergeGeometries([...parts, loose(spikes)].map((g) => g.index ? g.toNonIndexed() : g)), m); body.castShadow = body.receiveShadow = true; this.whole.add(body); this.whole.rotation.y = luck() * 6.28;
    // Snow lies on whatever looks up.
    const p = body.geometry.attributes.position as THREE.BufferAttribute, n = body.geometry.attributes.normal as THREE.BufferAttribute, caps: number[] = [];
    for (let i = 0; i < p.count; i += 3) if (n.getY(i) > 0.52) for (let k = 0; k < 3; k++) caps.push(p.getX(i + k) * 1.02, p.getY(i + k) + 0.035, p.getZ(i + k) * 1.02);
    const snow = new THREE.Mesh(loose(caps), snowMaterial()); snow.receiveShadow = true; this.whole.add(snow); this.group.add(this.whole); this.group.position.set(x, 0, z);
    for (let i = 0; i < 16; i++) { const size = 0.16 + luck() * 0.42, o = new THREE.Mesh(chunk(luck, size, size * 0.8, size, 1), m), a = luck() * 6.28, r = luck() * 0.9; o.castShadow = true; o.visible = false; this.group.add(o); this.bits.push({ o, size, from: new V3(Math.cos(a) * r, 0.3 + luck() * 2.4, Math.sin(a) * r), v: new V3(Math.cos(a) * (2 + luck() * 4), 1.5 + luck() * 4.5, Math.sin(a) * (2 + luck() * 4)), spin: new V3(luck() * 9 - 4.5, luck() * 9 - 4.5, luck() * 9 - 4.5) }); }
  }
  /** `age` is seconds since it broke. `sinks` once there is no ice under what is left of it. */
  update(up: boolean, age: number, sinks: number, sway: number): void {
    this.whole.visible = up; this.whole.position.y = sway;
    for (const b of this.bits) {
      b.o.visible = !up && age < 9;
      if (up || !b.o.visible) continue;
      // Up, down, and it lies there.
      const g = 13, low = b.size * 0.45, t0 = (b.v.y + Math.sqrt(b.v.y ** 2 + 2 * g * (b.from.y - low))) / g, t = Math.min(age, t0), slide = age > t0 ? 0.22 * (1 - Math.exp(-(age - t0) * 4)) : 0, away = smooth(6.5, 9, age) * 0.6;
      b.o.position.set(b.from.x + b.v.x * (t + slide), Math.max(low, b.from.y + b.v.y * t - (g / 2) * t * t) - away - sinks, b.from.z + b.v.z * (t + slide)); b.o.rotation.set(b.spin.x * (t + slide), b.spin.y * (t + slide), b.spin.z * (t + slide));
    }
  }
}
let white: THREE.MeshStandardMaterial | undefined;
function snowMaterial(): THREE.MeshStandardMaterial {
  if (white) return white;
  white = new THREE.MeshStandardMaterial({ color: '#9fb0bc', roughness: 0.95 });
  white.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSnow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSnow;${NOISE}`).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.62 + 0.42 * lumps(vSnow * 5.0) + 0.16 * lumps(vSnow * 23.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.10), smoothstep(0.62, 0.78, lumps(vSnow * 1.3)) * 0.45);');
  };
  white.customProgramCacheKey = () => 'rink-snow';
  return white;
}

// ---- rocks, the pit and the way in

/** Plaster over wire, painted like rock: grey, stained, and blown off where the wire shows. */
function rockMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#5d666d', roughness: 0.92, flatShading: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRock; varying float vUp;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain6 = lumps(vRock * 1.4) * 0.5 + lumps(vRock * 5.0) * 0.3 + lumps(vRock * 19.0) * 0.2; diffuseColor.rgb *= 0.42 + 0.95 * grain6; float run6 = lumps(vec3(vRock.xz * 3.0, vRock.y * 0.35));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.055, 0.045), smoothstep(0.55, 0.75, run6) * 0.7); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.085, 0.045), smoothstep(0.70, 0.80, lumps(vRock * 0.9 + 3.0)) * 0.7);
        float snow6 = smoothstep(0.35, 0.75, vUp + (grain6 - 0.5) * 0.9); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.47, 0.53) * (0.7 + 0.5 * grain6), snow6);`);
  };
  m.customProgramCacheKey = () => 'rink-rock';
  return m;
}
/** The rocks all round the pool. In front they are low, or they would hide what happens. */
function rocks(luck: Luck): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [], { x: way, z0, z1 } = RINK.way;
  POOL.forEach(([ax, az], i) => {
    const [bx, bz] = POOL[(i + 1) % POOL.length], long = Math.hypot(bx - ax, bz - az), nx = (bz - az) / long, nz = -(bx - ax) / long, n = Math.round(long / 1.15);
    for (let k = 0; k <= n; k++) for (const row of [0, 1]) {
      const t = (k + luck() * 0.5 - 0.25) / n, x = lerp(ax, bx, t) + nx * (0.75 + row * 1.25), z = lerp(az, bz, t) + nz * (0.75 + row * 1.25);
      if (x < way + 0.6 && z > z0 - 0.5 && z < z1 + 0.5) continue;
      const back = nz < -0.5, front = nz > 0.3, tall = back ? 0.45 + luck() * 0.35 : front ? 0.35 + luck() * 0.3 + row * 0.1 : 0.7 + luck() * 0.9 + row * 0.6;
      parts.push(chunk(luck, 0.95 + luck() * 0.35, tall, 0.95 + luck() * 0.35, 1).rotateY(luck() * 6).translate(x, tall * 0.32, z));
    }
  });
  for (const z of [z0 - 0.7, z1 + 0.7]) for (let k = 0; k < 6; k++) parts.push(chunk(luck, 0.95, 0.9 + luck() * 0.6, 0.8, 1).rotateY(luck() * 6).translate(way - 0.4 - k * 1.05, 0.3, z));
  const m = new THREE.Mesh(mergeGeometries(parts), rockMaterial()); m.castShadow = m.receiveShadow = true;
  return m;
}
/** The walls of the pool below the ice. */
function pit(): THREE.Mesh {
  const q: number[] = [];
  POOL.forEach(([ax, az], i) => { const [bx, bz] = POOL[(i + 1) % POOL.length]; q.push(ax, 0.1, az, bx, -3, bz, bx, 0.1, bz, ax, 0.1, az, ax, -3, az, bx, -3, bz); });
  const m = new THREE.MeshStandardMaterial({ color: '#1f3b45', roughness: 0.7, side: THREE.DoubleSide });
  return new THREE.Mesh(loose(q), m);
}
/** Ground round the rocks, since the level leaves this place out: trampled snow over concrete. */
function apron(): THREE.Mesh {
  const s = new THREE.Shape([[-24.4, -19.4], [24.4, -19.4], [24.4, 15.4], [-24.4, 15.4]].map(([x, z]) => new THREE.Vector2(x, -z))); s.holes.push(new THREE.Path(POOL.map(([x, z]) => new THREE.Vector2(x, -z))));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), snowMaterial()); m.position.y = 0.012; m.receiveShadow = true;
  return m;
}

// ---- water

/** Black water with slush in it. */
function waterMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#04161d', roughness: 0.08, envMapIntensity: 1.6 });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPool;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vPool; uniform float time;${NOISE}\nfloat wave7(vec2 p) { return lumps(vec3(p * 1.1, time * 0.5)) * 0.6 + lumps(vec3(p * 2.9 + 5.0, time * 0.9)) * 0.4; }`)
      .replace('#include <roughnessmap_fragment>', `vec2 s7 = mat2(0.80, 0.60, -0.60, 0.80) * vPool; s7 += (vec2(lumps(vec3(s7 * 1.7, 4.0)), lumps(vec3(s7 * 1.7, 9.0))) - 0.5) * 0.9; float slush7 = smoothstep(0.55, 0.78, lumps(vec3(s7 * 0.9 + time * 0.03, 1.0)) * 0.55 + lumps(vec3(s7 * 4.3, 2.0)) * 0.25 + lumps(vec3(s7 * 13.0, 5.0)) * 0.20); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.21, 0.25), slush7 * 0.75); float roughnessFactor = mix(roughness, 0.8, slush7);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nvec2 g7 = vec2(wave7(vPool + vec2(0.08, 0.0)) - wave7(vPool - vec2(0.08, 0.0)), wave7(vPool + vec2(0.0, 0.08)) - wave7(vPool - vec2(0.0, 0.08))); normal = normalize(normal - (viewMatrix * vec4(g7.x, 0.0, g7.y, 0.0)).xyz * 1.6);`);
  };
  m.customProgramCacheKey = () => 'rink-water';
  return m;
}

/** The glass of the aquarium: green water behind it, with things that hang and drift in there. `break_` runs cracks over it. */
function glassMaterial(state: { time: { value: number }; crack: { value: number }; low: { value: number } }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...state, grain: { value: grain() } }, transparent: true,
    vertexShader: 'varying vec2 at; varying vec3 eye; void main() { at = position.xy; eye = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 at; varying vec3 eye; uniform float time, crack, low;${GRAIN}${SEAMS}
      float fish(vec2 p, float size9) { p.x += 0.0; p.y += sin(p.x * 1.6 / size9 + time * 1.3) * 0.07 * size9; float d = length(p / vec2(size9, size9 * 0.23)) - 1.0; d = min(d, length((p - vec2(-size9 * 1.12, 0.0)) / vec2(size9 * 0.12, size9 * 0.38)) - 1.0); d = min(d, length((p - vec2(size9 * 0.05, size9 * 0.26)) / vec2(size9 * 0.14, size9 * 0.2)) - 1.0); return 1.0 - smoothstep(-0.1, 0.35, d); }
      void main() {
        // What is behind the pane shifts as the view goes by.
        vec2 q = at + eye.xy / max(1.0, -eye.z) * 2.2; float up = at.y / 7.5;
        vec3 c = mix(vec3(0.002, 0.030, 0.036), vec3(0.030, 0.230, 0.235), pow(clamp(up, 0.0, 1.0), 1.5)); float murk = lumps(vec3(q * 0.45, time * 0.08)); c *= 0.55 + 0.9 * murk;
        float ray = smoothstep(0.55, 0.9, lumps(vec3(q.x * 0.8 + q.y * 0.25, 4.0, time * 0.10))) * up; c += vec3(0.03, 0.14, 0.13) * ray;
        float dark = 0.0; dark = max(dark, fish(vec2(mod(q.x - time * 0.55 + 13.0, 40.0) - 20.0, q.y - 4.4 - sin(time * 0.2) * 0.5), 2.6)); dark = max(dark, 0.8 * fish(vec2(20.0 - mod(q.x + time * 0.38 + 5.0, 40.0), q.y - 2.2), 1.7));
        // The keepers never got out.
        for (int i = 0; i < 3; i++) { vec2 b = q - vec2(-9.0 + float(i) * 7.6 + sin(time * 0.13 + float(i) * 2.0) * 0.5, 3.1 + float(i) * 0.7 + sin(time * 0.31 + float(i)) * 0.25); float a = sin(time * 0.21 + float(i) * 1.7) * 0.35; b = mat2(cos(a), -sin(a), sin(a), cos(a)) * b; float m = length(b / vec2(0.26, 0.55)) - 1.0; m = min(m, length((b - vec2(0.02, 0.78)) / vec2(0.17, 0.21)) - 1.0); m = min(m, length((vec2(abs(b.x), b.y) - vec2(0.42, 0.42 + b.x * 0.3)) / vec2(0.34, 0.09)) - 1.0); m = min(m, length((vec2(abs(b.x), b.y) - vec2(0.14, -0.86)) / vec2(0.11, 0.46)) - 1.0); dark = max(dark, 0.85 * (1.0 - smoothstep(-0.15, 0.4, m))); }
        c *= 1.0 - dark * 0.86;
        float algae = smoothstep(0.52, 0.75, lumps(vec3(at * vec2(1.1, 0.5), 7.0)) + (0.35 - up) * 0.45); c = mix(c, vec3(0.012, 0.030, 0.012), algae * 0.8);
        float streak = smoothstep(0.62, 0.8, lumps(vec3(at.x * 4.0, at.y * 0.3, 2.0))); c += vec3(0.03, 0.05, 0.05) * streak * 0.5;
        vec2 d = at - vec2(${RINK.rest.x.toFixed(1)}, 2.6); float reach = crack * 21.0, web = crack <= 0.0 ? 0.0 : max(rays(d, 3.0, reach), 0.8 * seam(at * 0.8, 0.03) * (1.0 - smoothstep(reach * 0.35, reach * 0.8, length(d) + (lumps(vec3(at, 5.0)) - 0.5) * 3.0)));
        c += vec3(0.45, 0.85, 0.85) * web * 0.75;
        // Where the bridge was the ice has crept up on the glass.
        float frost = smoothstep(0.45, 0.8, lumps(vec3(at * 3.0, 1.0)) + 0.55 - at.y * 0.55); c = mix(c, vec3(0.20, 0.29, 0.33), frost * 0.6);
        gl_FragColor = vec4(c * low, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** All of the water behind it at once. `front` is how far south it has got. */
function floodMaterial(state: { time: { value: number }; front: { value: number }; high: { value: number } }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#0b3a41', roughness: 0.12, transparent: true, side: THREE.DoubleSide, envMapIntensity: 1.5 });
  const shape = /* glsl */ `uniform float time, front, high;${NOISE}
    float swell(vec2 p) { float d = front + (lumps(vec3(p.x * 0.35, 1.0, time * 0.9)) - 0.5) * 4.5 - p.y; float wall = smoothstep(0.0, 1.6, d) * (1.0 + 0.55 * exp(-d * 0.35)); return wall * high * (0.62 + 0.45 * lumps(vec3(p.x * 0.45, p.y * 0.35 - time * 3.4, 2.0)) + 0.16 * lumps(vec3(p.x * 1.6, p.y * 1.1 - time * 6.0, 4.0))) - 0.08; }`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, state);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vFlood; varying float vHigh;${shape}`)
      .replace('#include <beginnormal_vertex>', 'float e8 = 0.35; vec3 objectNormal = normalize(vec3(swell(position.xz - vec2(e8, 0.0)) - swell(position.xz + vec2(e8, 0.0)), 2.0 * e8, swell(position.xz - vec2(0.0, e8)) - swell(position.xz + vec2(0.0, e8))));')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, swell(position.xz), position.z); vFlood = position.xz; vHigh = transformed.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vFlood; varying float vHigh;${shape}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vHigh < 0.0) discard; float d8 = front - vFlood.y, foam; vec2 q8 = mat2(0.80, 0.60, -0.60, 0.80) * vec2(vFlood.x, vFlood.y - time * 7.0); q8 += (vec2(lumps(vec3(q8 * 0.7, time)), lumps(vec3(q8 * 0.7, time + 9.0))) - 0.5) * 1.6; foam = lumps(vec3(q8 * 0.9, time * 0.8)) * 0.40 + lumps(vec3(q8 * 2.7, time * 1.5)) * 0.28 + lumps(vec3(q8.yx * 7.3, time * 2.0)) * 0.19 + lumps(vec3(q8 * 19.0, 1.0)) * 0.13;
        float white8 = smoothstep(0.50, 0.82, foam + 0.16 * exp(-max(0.0, d8) * 0.22) + 0.10 * smoothstep(1.6, 2.6, vHigh)); vec3 sea8 = mix(vec3(0.006, 0.050, 0.055), vec3(0.030, 0.200, 0.195), smoothstep(0.4, 2.6, vHigh)); diffuseColor.rgb = mix(sea8 * (0.5 + foam), vec3(0.50, 0.60, 0.61) * (0.55 + 0.7 * foam), white8); diffuseColor.a = mix(0.86, 0.97, white8) * smoothstep(0.0, 0.25, vHigh);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.8, white8);');
  };
  m.customProgramCacheKey = () => 'rink-flood';
  return m;
}

// ---- the bridge

const TIMBER = 0x4b3a2a, TARRED = 0x2a231d, RAIL = 0x5b5652;
/** A run of the track, from its left end at the origin to the right. */
function deck(long: number, luck: Luck): THREE.Group {
  const k = new Kit(), n = Math.max(1, Math.round(long / 2)), step = long / n;
  if (hasModel('zoobridge1')) { for (let i = 0; i < n; i++) k.model('zoobridge1', (i + 0.5) * step, -0.16, 0, { sx: step / 2 }); return k.build(); }
  for (const s of [-0.62, 0.62]) k.box(long, 0.32, 0.22, long / 2, -0.42, s, TARRED, { mat: 'wood' }).box(long, 0.1, 0.07, long / 2, -0.05, s * 0.8, RAIL, { mat: 'metal' });
  for (let x = 0.25; x < long; x += 0.5) k.box(0.24, 0.14, 1.9 + luck() * 0.3, x, -0.18, (luck() - 0.5) * 0.14, TIMBER, { mat: 'wood', ry: (luck() - 0.5) * 0.09 });
  return k.build();
}
/** What carries it, its foot at the origin. */
function trestle(): THREE.Group {
  const k = new Kit(), h = RINK.bridge.y - 0.55;
  for (const x of [-0.42, 0.42]) { for (const s of [-1, 1]) k.box(0.27, h * 1.04, 0.27, x, h / 2, s * 0.86, TIMBER, { rx: s * -0.13, mat: 'wood' }); k.box(0.2, 0.24, 1.75, x, h - 0.06, 0, TARRED, { mat: 'wood' }).box(0.12, 0.18, 2.3, x, 1.55, 0, TARRED, { rx: 0.55, mat: 'wood' }).box(0.12, 0.18, 2.3, x, 3.0, 0, TARRED, { rx: -0.5, mat: 'wood' }); }
  for (const s of [-1, 1]) k.box(1.1, 0.16, 0.12, 0, 0.75, s * 1.12, TARRED, { mat: 'wood', rz: 0.1 }).box(1.1, 0.16, 0.12, 0, 3.6, s * 0.72, TARRED, { mat: 'wood', rz: -0.08 });
  return k.build();
}

/** Lets whoever fights under the bridge be seen through it: up to two places on the screen, x, y, how wide and how much. */
const SEEN = { value: [new THREE.Vector4(), new THREE.Vector4()] }, thin = new Map<THREE.Material, THREE.Material>();
function seeThrough(o: THREE.Object3D): void {
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh) || Array.isArray(c.material)) return;
    const was = c.material as THREE.Material; let m = thin.get(was);
    if (!m) {
      const first = was.onBeforeCompile, key = was.customProgramCacheKey(); m = was.clone();
      m.onBeforeCompile = (s, r) => {
        first.call(m!, s, r); s.uniforms.seen = SEEN;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vFlat;').replace('#include <project_vertex>', '#include <project_vertex>\nvFlat = gl_Position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFlat; uniform vec4 seen[2];').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float gone9 = 0.0; for (int i = 0; i < 2; i++) gone9 = max(gone9, seen[i].w * (1.0 - smoothstep(seen[i].z * 0.55, seen[i].z, length((vFlat.xy / vFlat.w - seen[i].xy) * vec2(1.75, 1.0)))));
          if (gone9 * 0.86 > fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard;`);
      };
      m.customProgramCacheKey = () => `${key}-seen`; thin.set(was, m);
    }
    c.material = m;
  });
}

export interface RinkView {
  /** Places on the screen where the bridge must not be in the way. */
  seen: readonly THREE.Vector4[];
  time: number;
  /** For each hole x, z and metres across from its middle, and for each new crack how far it reaches and has opened. In metres from the middle. */
  holes: { x: number; z: number; r: number }[]; cracks: { x: number; z: number; r: number; k: number }[];
  shade: { x: number; z: number; heading: number; k: number };
  broken: boolean; smashed: readonly boolean[]; shakes: { slab: number; k: number } | null;
  bergs: readonly { up: boolean; age: number }[];
  /** Seconds since the bridge gave way, or -1, and blows its two weak trestles have had. */
  crash: number; blows: readonly number[];
  /** 0 to 1: the cracks in the glass, the water that comes out of it, and how far it has got. */
  crack: number; flood: number; gate: number;
  /** Where the player is, once the water has them: it never falls behind. */
  after: number;
}

export class RinkModel {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 }; private readonly state: IceState; private readonly glass = { time: this.time, crack: { value: 0 }, low: { value: 1 } }; private readonly water = { time: this.time, front: { value: -14 }, high: { value: 0 } };
  private readonly floor: THREE.Mesh; private readonly slabs: Slab[]; readonly bergs: Iceberg[]; private readonly pane: THREE.Mesh; private readonly wave: THREE.Mesh; private readonly frame: THREE.Object3D; private readonly bars: THREE.Object3D;
  private readonly spans: [THREE.Group, THREE.Group]; private readonly legs: THREE.Object3D[]; private readonly floes: THREE.InstancedMesh; private readonly drift: { x: number; z: number; size: number; turn: number; off: number }[] = [];
  constructor() {
    const luck = makeRng(8), state = (this.state = { shade: { value: new THREE.Vector4() }, holes: { value: Array.from({ length: MOST_HOLES }, () => new V3()) }, cracks: { value: Array.from({ length: MOST_CRACKS }, () => new THREE.Vector4()) }, time: this.time, glow: { value: 1 } }), top = floorMaterial(state, true), piece = floorMaterial(state, false), g = this.group;
    this.floor = new THREE.Mesh(sheet(POOL, 0, luck), top); this.floor.receiveShadow = true;
    const water = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(POOL.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), waterMaterial(this.time)); water.position.y = -WATER; water.receiveShadow = true;
    this.slabs = SLABS.map((_, i) => new Slab(i, piece, luck)); this.bergs = RINK.bergs.map((o) => new Iceberg(o.x, o.z, luck));
    // Small ice that fills the gaps once the floor is in pieces.
    this.floes = new THREE.InstancedMesh(chunk(luck, 1, 0.32, 1, 1), iceMaterial(), 90); this.floes.receiveShadow = true; this.floes.frustumCulled = false;
    for (let n = 0; this.drift.length < 90 && n < 4000; n++) { const x = (luck() * 2 - 1) * 17.2, z = (luck() * 2 - 1) * 10.4, near = Math.min(...SLABS.map((s) => away(s, x, z))); if (away(POOL, x, z) < -0.4 && near > 0.22) this.drift.push({ x, z, size: Math.min(0.62, near * 0.8) * (0.45 + luck() * 0.6), turn: luck() * 6, off: luck() * 6 }); }
    this.floes.count = this.drift.length;
    // The bridge: what stays at both ends, and two halves in between that come down like the leaves of a gate.
    const { bridge, trestles } = RINK, { x0, x1 } = bridge.falls, half = (x1 - x0) / 2, at = (o: THREE.Object3D, x: number, y: number = bridge.y) => { o.position.set(x, y, bridge.z); g.add(o); return o; };
    at(deck(bridge.to + x0, luck), -bridge.to); at(deck(bridge.to - x1, luck), x1); this.spans = [at(new THREE.Group().add(deck(half, luck)), x0) as THREE.Group, at(new THREE.Group().add(turned(deck(half, luck))), x1) as THREE.Group];
    this.group.children.slice(-4).forEach(seeThrough);
    for (const x of [-22.5, -19.6, 19.6, 22.5]) at(trestle(), x, 0);
    this.legs = trestles.map((o) => at(trestle(), o.x, 0));
    // The aquarium, with its pillars and the edge of its roof.
    const { glass } = RINK, wide = glass.x1 - glass.x0, k = new Kit(), wall = 0x39434a;
    this.pane = new THREE.Mesh(new THREE.PlaneGeometry(wide, glass.high).translate(0, glass.high / 2, 0), glassMaterial(this.glass)); this.pane.position.z = glass.z;
    for (let i = 0; i <= 5; i++) k.box(0.42, glass.high + 0.5, 0.6, glass.x0 + (i / 5) * wide, glass.high / 2, glass.z + 0.05, wall, { mat: 'metal' });
    k.box(wide + 1, 0.9, 1.1, 0, glass.high + 0.4, glass.z - 0.1, wall, { mat: 'metal' }).box(wide + 1, 0.5, 0.9, 0, 0.2, glass.z, wall, { mat: 'metal' });
    const behind = new THREE.Mesh(new THREE.PlaneGeometry(wide, glass.high), new THREE.MeshBasicMaterial({ color: 0x020606 })); behind.position.set(0, glass.high / 2, glass.z - 2.5);
    for (const s of [-1, 1]) k.box(9.5, glass.high + 1.6, 1.4, s * (wide / 2 + 4.8), glass.high / 2 + 0.3, glass.z - 0.2, 0x4d4f4c, { mat: 'concrete' });
    this.frame = k.build(); this.wave = new THREE.Mesh(new THREE.PlaneGeometry(56, 62, 130, 150).rotateX(-Math.PI / 2).translate(0, 0, 17), floodMaterial(this.water)); this.wave.frustumCulled = false; this.wave.renderOrder = 5;
    const { way } = RINK, b = new Kit(); for (let z = way.z0 + 0.15; z < way.z1; z += 0.34) b.box(0.09, 2.5, 0.09, 0, 1.25, z, 0x2b3236, { mat: 'metal' }); b.box(0.16, 0.16, way.z1 - way.z0, 0, 2.45, (way.z0 + way.z1) / 2, 0x2b3236, { mat: 'metal' }).box(0.16, 0.16, way.z1 - way.z0, 0, 0.4, (way.z0 + way.z1) / 2, 0x2b3236, { mat: 'metal' });
    this.bars = b.build(); this.bars.position.x = way.x;
    g.add(this.floor, water, pit(), apron(), rocks(luck), this.floes, ...this.slabs.map((s) => s.group), ...this.bergs.map((o) => o.group), this.pane, behind, this.frame, this.wave, this.bars);
  }

  update(dt: number, v: RinkView): void {
    const { state } = this, { crash } = v;
    SEEN.value.forEach((o, i) => { const s = v.seen[i]; if (s) o.copy(s); else o.set(0, 0, 0, 0); });
    this.time.value = v.time; state.shade.value.set(v.shade.x, v.shade.z, v.shade.heading, v.shade.k);
    state.holes.value.forEach((o, i) => { const h = v.holes[i]; o.set(h?.x ?? 0, h?.z ?? 0, h?.r ?? 0); }); state.cracks.value.forEach((o, i) => { const c = v.cracks[i]; o.set(c?.x ?? 0, c?.z ?? 0, c?.r ?? 0, c?.k ?? 0); });
    this.floor.visible = !v.broken; this.floes.visible = v.broken;
    this.slabs.forEach((s, i) => { if (!v.broken) { s.group.visible = false; return; } s.update(dt, v.time, v.shakes?.slab === i ? v.shakes.k : 0, v.smashed[i]); });
    const bed = RINK.bergs.map((o) => { const i = SLABS.findIndex((s) => away(s, o.x, o.z) < 0.2); return i >= 0 && v.broken && v.smashed[i]; }); this.bergs.forEach((o, i) => o.update(v.bergs[i].up, v.bergs[i].age, bed[i] ? v.bergs[i].age * 0.7 : 0, 0));
    if (v.broken) { this.drift.forEach((o, i) => { m4.compose(p3.set(o.x + 0.12 * Math.sin(v.time * 0.3 + o.off), -WATER + 0.03 + 0.03 * Math.sin(v.time * 1.1 + o.off), o.z + 0.12 * Math.cos(v.time * 0.26 + o.off)), q4.setFromEuler(e3.set(0.06 * Math.sin(v.time + o.off), o.turn, 0.06 * Math.cos(v.time * 0.9 + o.off))), s3.setScalar(o.size)); this.floes.setMatrixAt(i, m4); }); this.floes.instanceMatrix.needsUpdate = true; }
    // Down to the ice with a bounce, and further once that is gone.
    const { x0, x1 } = RINK.bridge.falls, half = (x1 - x0) / 2, full = Math.asin(Math.min(1, (RINK.bridge.y + (v.broken ? 0.5 : -0.1)) / half)), t = crash < 0 ? (v.broken ? 9 : 0) : crash, k = t <= 0 ? 0 : t < 1.3 ? inn(t / 1.3) : 1 + 0.05 * Math.exp(-(t - 1.3) * 5) * Math.sin((t - 1.3) * 24);
    this.spans[0].rotation.z = -full * k; this.spans[1].rotation.z = full * k; this.spans[0].position.x = x0; this.spans[1].position.x = x1; this.spans[0].rotation.x = 0.07 * k; this.spans[1].rotation.x = -0.10 * k;
    this.legs.forEach((o, i) => { const weak = i === 1 || i === 2, hits = weak ? v.blows[i - 1] ?? 0 : 0, side = i === 1 ? -1 : 1; o.rotation.set(weak ? inn(clamp(t / 1.1, 0, 1)) * -1.45 : 0, 0, weak ? side * (0.05 * hits + 0.35 * clamp(t / 1.1, 0, 1)) : 0); o.position.y = weak && v.broken ? -1.2 * clamp((crash < 0 ? 9 : crash - 5.7) / 2, 0, 1) : 0; });
    state.glow.value = Math.max(0, 1 - v.flood * 6); this.glass.crack.value = v.crack; this.pane.visible = v.flood <= 0; this.wave.visible = v.flood > 0; this.water.front.value = Math.max(lerp(-13.5, 34, v.flood), v.after + 4); this.water.high.value = 2.7 * smooth(0, 0.12, v.flood);
    this.bars.position.y = (1 - v.gate) * -2.7; this.bars.visible = v.gate > 0.01;
  }
}
/** The same run of track, its end at the origin instead. */
function turned(o: THREE.Group): THREE.Group { o.rotation.y = Math.PI; return o; }
const inn = (t: number) => t * t;
const m4 = new THREE.Matrix4(), p3 = new V3(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), s3 = new V3();
/** Metres outside of a shape. */
function away(s: Shape, x: number, z: number): number { let most = -Infinity; for (let i = 0; i < s.length; i++) { const [ax, az] = s[i], [bx, bz] = s[(i + 1) % s.length], ex = bx - ax, ez = bz - az; most = Math.max(most, ((x - ax) * ez - (z - az) * ex) / Math.hypot(ex, ez)); } return most; }

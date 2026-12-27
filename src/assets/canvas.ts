import * as THREE from 'three';
import { clamp } from '../sim/math';
import { clouds } from '../view/post';

/** The canvas of the big top as it falls, worked out ahead of time by art/canvas_fall.py. Without it there is no film after the seventh level. */
const files = import.meta.glob<string>('./models/bigtop/*.fall', { query: '?url&inline', import: 'default', eager: true });
export type FallId = 'tent' | 'drape' | 'strip';
const url = (id: FallId) => files[`./models/bigtop/${id}.fall`];
export const hasCanvas = !!(url('tent') && url('drape') && url('strip'));

interface Tape { rows: number; cols: number; frames: number; fps: number; lo: number[]; hi: number[]; round: boolean; data: Uint16Array }
const tapes = new Map<FallId, Tape>();
export async function loadCanvas(): Promise<void> {
  if (!hasCanvas || tapes.size) return;
  for (const id of ['tent', 'drape', 'strip'] as const) {
    const buffer = await fetch(url(id)).then((r) => r.arrayBuffer()), bytes = new Uint8Array(buffer), end = bytes.indexOf(10) + 1;
    tapes.set(id, { ...(JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as Omit<Tape, 'data'>), data: new Uint16Array(buffer, end) });
  }
}
export const canvasReady = (): boolean => tapes.size > 0;

export interface Canvas {
  material: THREE.MeshStandardMaterial;
  /** 0 whole, 1 mostly holes. It burns from the edges of the holes outward. */
  burnt: { value: number }; time: { value: number };
  /** A fire behind the canvas: where, and how much of it shines through. */
  inner: { value: THREE.Vector4 };
  /** Where somebody goes through it: x, z on the canvas as it was sewn, how wide, and how ragged. */
  exit: { value: THREE.Vector4 };
}

/** Faded red and dirty cream, sewn from 24 lengths. `rest` holds where each spot was on the canvas before it fell. */
export function makeCanvas(gores: boolean): Canvas {
  const u = { burnt: { value: 0 }, time: { value: 0 }, inner: { value: new THREE.Vector4(0, 2, 0, 0) }, exit: { value: new THREE.Vector4(0, 0, 0, 1) }, cloud: { value: clouds(256) } };
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.92 });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest, vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vSpot = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec3 vRest, vSpot; uniform sampler2D cloud; uniform float burnt, time; uniform vec4 inner, exit; vec3 ember = vec3(0.0), shine = vec3(0.0);
        float puffs(vec2 p) { return texture2D(cloud, p).r * 0.55 + texture2D(cloud, p * 2.7 + 0.31).g * 0.28 + texture2D(cloud, p * 7.3 + 0.7).b * 0.17; }`)
      .replace('#include <map_fragment>', /* glsl */`{
        vec2 flat_ = vRest.xz * (1.0 + max(0.0, 6.0 - vRest.y) * 0.03); float weave = texture2D(cloud, flat_ * 1.9).b, big = puffs(flat_ * 0.021), fine = puffs(flat_ * 0.16 + 0.5);
        ${gores ? 'float around = atan(vRest.x, vRest.z) / 6.2831853 * 24.0 + 0.0001, lane = fract(around), row = length(vRest.xz) + max(0.0, 6.0 - vRest.y), wide = max(length(vRest.xz), 0.5) * 0.2618; float red = step(0.5, fract(around * 0.5));'
          : 'float around = vRest.x / 2.1 + 0.5, lane = fract(around), row = vRest.z, wide = 2.1; float red = step(0.5, fract(around * 0.5));'}
        vec3 cloth = mix(vec3(0.42, 0.355, 0.25), vec3(0.19, 0.020, 0.014), red);
        float seam = min(lane, 1.0 - lane) * wide; cloth *= 1.0 - 0.45 * smoothstep(0.05, 0.02, seam) * smoothstep(0.0, 0.008, abs(seam - 0.03));
        // Rain has run down it for years, and it was mended here and there.
        float runs = texture2D(cloud, vec2(around * 0.9, row * 0.012)).g; cloth *= (0.50 + 0.75 * big) * (0.72 + 0.45 * runs) * (0.86 + 0.28 * weave);
        vec2 patchAt = vec2(around * 0.8, row * 0.21), cellP = floor(patchAt), inP = abs(fract(patchAt) - 0.5); float mend = step(0.93, fract(sin(dot(cellP, vec2(12.9, 78.2))) * 43758.5)) * step(inP.x, 0.22) * step(inP.y, 0.16); cloth = mix(cloth, cloth.gbr * 0.7 + 0.03, mend * 0.55);
        // Holes grow where it is thinnest. Their rim glows, and round them it is black.
        float field = big * 0.62 + fine * 0.38, edge = field - (0.27 + 0.33 * burnt) * step(0.001, burnt);
        vec2 to = vRest.xz - exit.xy; float a = atan(to.y, to.x), rip = length(to) - exit.z * (1.0 + exit.w * (0.30 * sin(a * 5.0 + 1.0) + 0.18 * sin(a * 11.0 + 2.0) + 0.10 * sin(a * 23.0)));
        if (exit.z > 0.0) edge = min(edge, rip * 0.10);
        if (edge < 0.0) discard;
        float black = smoothstep(0.075, 0.0, edge - fine * 0.03); if (burnt <= 0.0 && exit.z <= 0.0) black = 0.0;
        cloth = mix(cloth, vec3(0.008, 0.007, 0.006), black); diffuseColor.rgb = cloth;
        float hot = (burnt > 0.0 || exit.z > 0.0) ? smoothstep(0.012, 0.0, edge) : 0.0, flick = 0.55 + 0.45 * texture2D(cloud, flat_ * 0.4 + vec2(time * 0.21, -time * 0.13)).r * sin(time * 9.0 + flat_.x * 3.0 + flat_.y * 5.0);
        ember = vec3(1.0, 0.24, 0.03) * hot * (2.2 + 3.0 * flick) + vec3(1.0, 0.12, 0.01) * smoothstep(0.045, 0.0, edge) * 0.30 * flick * step(0.0001, black);
        vec3 far = vSpot - inner.xyz; float lit = inner.w / (1.0 + dot(far, far) * 0.012);
        shine = (cloth * vec3(1.0, 0.52, 0.20) + vec3(0.02, 0.006, 0.001)) * lit * (0.75 + 0.35 * sin(time * 6.0 + vSpot.x * 0.3) * sin(time * 4.1 + vSpot.z * 0.21)) * (1.0 - black);
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += ember + shine;');
  };
  material.customProgramCacheKey = () => `canvas-${gores}`;
  return { material, burnt: u.burnt, time: u.time, inner: u.inner, exit: u.exit };
}

/** One of the falls, shown at any moment of it. Its places are its own, so it can be put anywhere. */
export class Fall {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly seconds: number;
  private readonly tape: Tape;
  private readonly p: Float32Array;
  private readonly n: Float32Array;
  private shown = -1;

  constructor(id: FallId, canvas: Canvas) {
    const t = (this.tape = tapes.get(id)!), { rows: R, cols: C } = t, count = R * C, index: number[] = [], g = new THREE.BufferGeometry();
    this.seconds = (t.frames - 1) / t.fps;
    this.p = new Float32Array(count * 3); this.n = new Float32Array(count * 3);
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < (t.round ? C : C - 1); c++) { const a = r * C + c, b = r * C + (c + 1) % C, d = a + C, e = b + C; if ((r + c) % 2) index.push(a, d, b, b, d, e); else index.push(a, d, e, a, e, b); }
    g.setIndex(index);
    for (const [name, list] of [['position', this.p], ['normal', this.n]] as const) { const a = new THREE.BufferAttribute(list, 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); }
    this.at(0);
    g.setAttribute('rest', new THREE.BufferAttribute(this.p.slice(), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, 0), 45);
    this.mesh = new THREE.Mesh(g, canvas.material); this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** Between two pictures it is drawn along a curve through four of them, so that slow motion stays smooth. */
  at(seconds: number): void {
    const { tape: { data, frames, fps, rows: R, cols: C, lo, hi, round }, p, n } = this, f = clamp(seconds * fps, 0, frames - 1);
    if (Math.abs(f - this.shown) < 1e-4) return;
    this.shown = f;
    const i = Math.min(frames - 2, Math.floor(f)), u = f - i, u2 = u * u, u3 = u2 * u, size = R * C * 3, a = Math.max(0, i - 1) * size, b = i * size, c = (i + 1) * size, d = Math.min(frames - 1, i + 2) * size;
    const wa = -0.5 * u3 + u2 - 0.5 * u, wb = 1.5 * u3 - 2.5 * u2 + 1, wc = -1.5 * u3 + 2 * u2 + 0.5 * u, wd = 0.5 * u3 - 0.5 * u2, scale = [0, 1, 2].map((k) => (hi[k] - lo[k]) / 65535);
    for (let j = 0; j < size; j++) { const k = j % 3; p[j] = lo[k] + (data[a + j] * wa + data[b + j] * wb + data[c + j] * wc + data[d + j] * wd) * scale[k]; }
    for (let r = 0; r < R; r++) for (let q = 0; q < C; q++) {
      const up = Math.max(0, r - 1) * C + q, dn = Math.min(R - 1, r + 1) * C + q, l = r * C + (round ? (q + C - 1) % C : Math.max(0, q - 1)), t = r * C + (round ? (q + 1) % C : Math.min(C - 1, q + 1)), o = (r * C + q) * 3;
      const ax = p[dn * 3] - p[up * 3], ay = p[dn * 3 + 1] - p[up * 3 + 1], az = p[dn * 3 + 2] - p[up * 3 + 2], bx = p[t * 3] - p[l * 3], by = p[t * 3 + 1] - p[l * 3 + 1], bz = p[t * 3 + 2] - p[l * 3 + 2];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      n[o] = x * m; n[o + 1] = y * m; n[o + 2] = z * m;
    }
    if (!this.mesh) return;
    const { position, normal } = this.mesh.geometry.attributes; position.needsUpdate = normal.needsUpdate = true;
  }

  /** Height of the canvas over a spot, or null where there is none. Slow, so not for every picture. */
  over(x: number, z: number): number | null {
    const { p } = this; let best = 0.9, y: number | null = null;
    for (let i = 0; i < p.length; i += 3) { const d = Math.hypot(p[i] - x, p[i + 2] - z); if (d < best) { best = d; y = p[i + 1]; } }
    return y;
  }
}

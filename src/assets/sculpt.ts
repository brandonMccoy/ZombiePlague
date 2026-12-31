import * as THREE from 'three';
import { openText, openTexture } from './packs';

/** What the bodies sculpted by art/dog.py have in common: how their files are read, and what their skin is drawn with. */
export interface Part {
  shape: THREE.BufferGeometry; map: THREE.Texture; relief: THREE.Texture; data: Record<string, unknown>;
  /** Four bones to a corner, in the order of the file, and how much each of them moves it. */
  joints: Uint8Array; weights: Uint8Array;
}

/** `bones` is the order the game wants them in. Those it does not know count as the first. Without it they stay in the order of the file. */
export async function readPart(folder: string, id: string, shapes: Record<string, string>, pictures: Record<string, string>, bones?: readonly string[]): Promise<Part> {
  const data = JSON.parse(await openText(shapes[`${folder}${id}.json`])) as Record<string, string>;
  const raw = (key: string) => { const t = atob(data[key]), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out.buffer; };
  const g = new THREE.BufferGeometry(), corners = Number(data.count);
  // Something with fewer than four bones lists fewer for each corner.
  const four = (a: Uint8Array) => { const n = a.length / corners, out = new Uint8Array(corners * 4); for (let i = 0; i < a.length; i++) out[Math.floor(i / n) * 4 + (i % n)] = a[i]; return out; };
  const joints = four(new Uint8Array(raw('joints'))), weights = four(new Uint8Array(raw('weights')));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(raw('position')), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(raw('normal')), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(raw('uv')), 2, true));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(raw('coat1')), (v) => (v / 255) ** 2), 3));
  g.setIndex(new THREE.BufferAttribute(data.wide ? new Uint32Array(raw('index')) : new Uint16Array(raw('index')), 1));
  // The file lists the bones in an order of its own.
  const order = Object.keys(data.bones).map((b, i) => (bones ? Math.max(0, bones.indexOf(b)) : i));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joints.map((j) => order[j]), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
  const picture = async (name: string, color: boolean) => {
    const t = await openTexture(pictures[`${folder}${name}.webp`]);
    t.flipY = false; t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [map, relief] = await Promise.all([picture('coat1', true), picture('relief', false)]);
  return { shape: g, map, relief, data, joints, weights };
}

export const NOISE = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float lumps(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
export const RELIEF = /* glsl */ `vec2 tip = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale;
  normal = normalize(tbn * vec3(tip, sqrt(max(0.05, 1.0 - dot(tip, tip)))));`;

/** Ice, fire and current, the same on every boss. Needs `rough3`, `wet3`, `glow3` and the uniforms ice, burn and shock. */
export const AILS = /* glsl */ `
  float light3 = dot(diffuseColor.rgb, vec3(0.33)), cold = ice * smoothstep(0.15, 0.5, ice * 1.2 - rough3 * 0.45 + 0.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006), burn * smoothstep(0.25, 0.6, rough3) * 0.9);
  glow3 += vec3(1.0, 0.22, 0.03) * burn * smoothstep(0.6, 0.74, rough3) * 1.1;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.34, 0.46) * (0.35 + 0.7 * rough3 + light3 * 2.2), cold * 0.82);
  wet3 = mix(wet3, 1.0, cold);
  glow3 += vec3(0.25, 0.5, 1.0) * shock * (0.12 + 0.6 * smoothstep(0.6, 0.75, rough3));`;

/** Moonlight along his upper edges, so that he stands out from a dark street. */
export const MOON = /* glsl */ `
  vec3 up3 = normalize((viewMatrix * vec4(0.25, 1.0, -0.35, 0.0)).xyz);
  totalEmissiveRadiance += vec3(0.30, 0.40, 0.58) * (0.03 + diffuseColor.rgb) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.2) * smoothstep(-0.1, 0.8, dot(normal, up3)) * 1.5;`;

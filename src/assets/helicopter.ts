import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WRECK } from '../data/rescue';

/**
 * The army helicopter that takes the player off the garage, and what is left of it in the field of level 3, both made by art/helicopter.py.
 * Like the other models they are not in the repository. Without them there is no film, and no wreck.
 * Its nose points to +z, its left is +x, its mast stands on the origin and y = 0 is the ground under its wheels.
 */
const files = import.meta.glob<string>('./models/heli/*', { query: '?inline', import: 'default', eager: true });
const file = (name: string) => files[`./models/heli/${name}`];
export const hasHelicopter = !!file('heli.glb');

export const HUB = new THREE.Vector3(0, 3.62, 0);
export const TAIL_HUB = new THREE.Vector3(-0.46, 3.5, -10.03);
/** Where the door gun turns. */
export const PIVOT = new THREE.Vector3(1.16, 1.42, 0.73);
/** From the pivot of the gun to where its rounds leave it. */
export const MUZZLE = 1.44;
export const ROTOR = 8.18;

const parts = new Map<string, THREE.BufferGeometry>();
let skin: THREE.Texture | null = null, relief: THREE.Texture | null = null;

export function bytesOf(url: string): Uint8Array<ArrayBuffer> {
  const text = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/** A picture as the art scripts laid it out, its alpha kept as a number of its own. */
export async function pictureOf(url: string, space: THREE.ColorSpace, size?: number): Promise<THREE.Texture> {
  const image = await createImageBitmap(new Blob([bytesOf(url)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' as const } : {}) });
  const t = new THREE.Texture(image);
  t.flipY = false; t.colorSpace = space; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}

/** Whether it can be drawn by now. */
export const heliReady = (): boolean => parts.size > 0;

export async function loadHelicopter(): Promise<void> {
  if (!hasHelicopter || parts.size) return;
  const [{ scene }, face, bumps] = await Promise.all([new GLTFLoader().parseAsync(bytesOf(file('heli.glb')).buffer, ''), pictureOf(file('skin.webp'), THREE.SRGBColorSpace), pictureOf(file('relief.webp'), THREE.NoColorSpace, 2048)]);
  scene.traverse((o) => { if (o instanceof THREE.Mesh) parts.set(((o.userData.name as string | undefined) ?? o.name).replace(/[._]\d+$/, ''), o.geometry as THREE.BufferGeometry); });
  skin = face; relief = bumps;
}

const NOISE = /* glsl */`
  float hash1(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float lump1(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
    return mix(mix(mix(hash1(i), hash1(i + e.yxx), f.x), mix(hash1(i + e.xyx), hash1(i + e.yyx), f.x), f.y), mix(mix(hash1(i + e.xxy), hash1(i + e.yxy), f.x), mix(hash1(i + e.xyy), hash1(i + 1.0), f.x), f.y), f.z); }
  float rough1(vec3 p) { return lump1(p) * 0.55 + lump1(p * 2.3 + 5.0) * 0.3 + lump1(p * 5.1 + 9.0) * 0.15; }`;

/** `burnt` runs from 0 to 1, and `glow` says how much its lamps and screens shine. Both can change at any time. */
export interface Hull { material: THREE.MeshStandardMaterial; burnt: { value: number }; glow: { value: number }; time: { value: number } }

export function paintHull(burnt = 0): Hull {
  const material = new THREE.MeshStandardMaterial({ map: skin, bumpMap: relief, bumpScale: 1.4, roughnessMap: relief, metalnessMap: relief, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  const u = { burnt: { value: burnt }, glow: { value: 1 }, time: { value: 0 } };
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float burnt, glow, time; varying vec3 vAt; float shines = 0.0, char_ = 0.0, coal = 0.0;${NOISE}`)
      .replace('#include <map_fragment>', `{
        vec4 t = texture2D(map, vMapUv); shines = clamp((1.0 - t.a) * 2.0, 0.0, 1.0); diffuseColor.rgb = t.rgb;
        if (burnt > 0.0) {
          // Soot over everything, paint blistered away to grey metal that the heat has turned to rust, and seams where it still glows.
          float big = rough1(vAt * 0.9), small = rough1(vAt * 7.0);
          char_ = smoothstep(0.0, 0.35, burnt * 1.25 - big * 0.75);
          vec3 bare = mix(vec3(0.075, 0.07, 0.066), vec3(0.11, 0.044, 0.02), smoothstep(0.45, 0.62, small)), soot = vec3(0.010, 0.0095, 0.009) * (0.6 + small);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(soot, bare, smoothstep(0.50, 0.66, rough1(vAt * 2.6 + 7.0))), char_);
          coal = char_ * smoothstep(0.013, 0.0, abs(rough1(vAt * 3.4 + 21.0) - 0.5)) * smoothstep(0.40, 0.62, small) * smoothstep(0.58, 0.70, rough1(vAt * 1.3 + vec3(0.0, time * 0.06, 3.0)));
          shines *= 1.0 - char_;
        }
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.92, char_);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - 0.7 * char_;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * shines * glow * 1.6 + vec3(1.0, 0.16, 0.02) * coal * (1.6 + 0.8 * sin(time * 5.0 + vAt.x * 9.0 + vAt.z * 4.0));');
  };
  material.customProgramCacheKey = () => 'heli';
  return { material, ...u };
}

const pane = () => new THREE.MeshStandardMaterial({ color: 0x0a0f10, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.4 });

/** What a turning rotor looks like through a shutter: each blade smeared over the angle it covers. */
function blur(radius: number, inner: number, blades: number, chord: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.ShaderMaterial({
    uniforms: { angle: { value: 0 }, smear: { value: 0.4 }, strength: { value: 1 }, light: { value: new THREE.Color(0.05, 0.06, 0.075) } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vP; uniform float angle, smear, strength; uniform vec3 light;
      void main() {
        float r = length(vP), step_ = 6.2831853 / ${blades.toFixed(1)}, a = mod(atan(vP.y, vP.x) - angle, step_), own = ${chord.toFixed(2)} / max(r, 0.5);
        float cover = smoothstep(0.0, own * 0.6, a) * (1.0 - smoothstep(smear, smear + own, a)) * min(1.0, own / (smear + own) * 1.7);
        float tip = smoothstep(${(radius * 0.955).toFixed(3)}, ${(radius * 0.965).toFixed(3)}, r);
        // What is left of it on the eye from the turn before.
        float veil = 0.05 * own * 3.0;
        float alpha = clamp((cover + veil) * strength, 0.0, 1.0) * smoothstep(${radius.toFixed(3)}, ${(radius * 0.992).toFixed(3)}, r) * smoothstep(${inner.toFixed(2)}, ${(inner * 1.2).toFixed(2)}, r);
        gl_FragColor = vec4(mix(light * 0.35, light + vec3(0.12, 0.08, 0.0), tip) * alpha, alpha);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const o = new THREE.Mesh(new THREE.RingGeometry(inner, radius, 72, 1), m);
  o.renderOrder = 4;
  return o;
}

const part = (name: string, material: THREE.Material): THREE.Mesh => {
  const m = new THREE.Mesh(parts.get(name), material);
  m.name = name; m.castShadow = m.receiveShadow = true;
  return m;
};

/** The one that flies. */
export class Helicopter {
  readonly root = new THREE.Group();
  readonly hull: Hull = paintHull();
  readonly glass = part('glass', pane());
  readonly gun = part('gun', this.hull.material);
  readonly rotor = new THREE.Group();
  readonly tailRotor = new THREE.Group();
  private readonly blades = part('rotor', this.hull.material);
  private readonly disc = blur(ROTOR, 0.9, 4, 0.53);
  private readonly tailBlades = part('tailrotor', this.hull.material);
  private readonly tailDisc = blur(1.68, 0.16, 4, 0.24);
  private turned = 0;
  private tailTurned = 0;

  constructor() {
    const { root, rotor, tailRotor, disc, tailDisc, gun } = this;
    this.glass.castShadow = false;
    this.disc.rotation.x = -Math.PI / 2; this.disc.position.y = 0.03;
    this.tailDisc.rotation.y = Math.PI / 2;
    rotor.position.copy(HUB); rotor.add(this.blades, disc);
    tailRotor.position.copy(TAIL_HUB); tailRotor.add(this.tailBlades, tailDisc);
    gun.position.copy(PIVOT); gun.rotation.set(0, Math.PI / 2, 0, 'YXZ');
    root.add(part('hull', this.hull.material), part('mount', this.hull.material), this.glass, gun, rotor, tailRotor);
    root.rotation.order = 'YXZ';
  }

  /** `speed` and `tail` are shares of full speed. */
  turn(dt: number, speed: number, tail = speed): void {
    const own = speed * 27 * dt, back = tail * 125 * dt; // radians
    this.turned += own; this.tailTurned += back;
    this.blades.rotation.y = this.turned; this.tailBlades.rotation.x = this.tailTurned;
    const slow = speed < 0.22, limp = tail < 0.12;
    this.blades.visible = slow; this.disc.visible = !slow; this.tailBlades.visible = limp; this.tailDisc.visible = !limp;
    this.disc.material.uniforms.angle.value = this.turned; this.disc.material.uniforms.smear.value = Math.min(1.3, 0.12 + speed * 0.36);
    this.tailDisc.material.uniforms.angle.value = this.tailTurned; this.tailDisc.material.uniforms.smear.value = Math.min(1.5, tail * 1.4);
  }

  /** Points the door gun: `yaw` from straight out of the door toward the nose, `pitch` downward. */
  aim(yaw: number, pitch: number): void { this.gun.rotation.set(pitch, Math.PI / 2 - yaw, 0, 'YXZ'); this.gun.position.copy(PIVOT); }

  /** Where rounds leave the gun and which way they go, in the world. */
  muzzle(at: THREE.Vector3, way: THREE.Vector3): void {
    this.gun.updateWorldMatrix(true, false);
    way.set(0, 0, 1).transformDirection(this.gun.matrixWorld);
    at.set(0, 0.02, MUZZLE).applyMatrix4(this.gun.matrixWorld);
  }
}

/** Fires on the wreck, metres from its middle in its own space, and how big they are. The last one burns on the tail. */
export const WRECK_FIRES: readonly { x: number; y: number; z: number; size: number }[] = [
  { x: 0.2, y: 2.1, z: -1.6, size: 2.6 }, { x: -0.5, y: 0.9, z: 0.9, size: 1.7 }, { x: 0.6, y: 1.0, z: -4.2, size: 1.8 }, { x: 0.1, y: 1.0, z: 3.3, size: 1.2 },
];

/** The fires of the wreck in the field of level 3, in the level's own places. */
export function wreckFires(): { x: number; y: number; z: number; size: number }[] {
  const turn = (WRECK.turn * Math.PI) / 180, c = Math.cos(turn), s = Math.sin(turn);
  return WRECK_FIRES.map(({ x, y, z, size }) => ({ x: WRECK.x + x * c + z * s, y, z: WRECK.z - x * s + z * c, size }));
}

/** The wreck where it lies in that field. */
export function wreckInField(): { root: THREE.Group; hull: Hull } {
  const turn = (WRECK.turn * Math.PI) / 180, c = Math.cos(turn), s = Math.sin(turn), dx = WRECK.tail.x - WRECK.x, dz = WRECK.tail.z - WRECK.z;
  const { root, hull } = makeWreck({ x: dx * c - dz * s, z: dx * s + dz * c, turn: ((WRECK.tail.turn - WRECK.turn) * Math.PI) / 180 });
  root.position.set(WRECK.x, 0, WRECK.z); root.rotation.y = turn;
  return { root, hull };
}

/** What lies in the field: hull, tail and blades, all burnt. `tail` says where the tail lies, seen from the hull. */
export function makeWreck(tail: { x: number; z: number; turn: number }): { root: THREE.Group; hull: Hull } {
  const root = new THREE.Group(), hull = paintHull(0.58), body = new THREE.Group();
  // It lies on its belly and right side, nose down in the furrow it cut.
  body.add(part('wreck', hull.material), part('wreckglass', pane()));
  const hub = part('wreckhub', hull.material);
  hub.position.set(-0.35, 2.72, -0.1); hub.rotation.set(0.16, 0.7, 0.20);
  body.add(hub);
  body.rotation.set(0.03, 0, 0.13); body.position.y = -0.56;
  const back = part('wrecktail', hull.material), rear = new THREE.Group();
  back.position.set(0, -1.25, 7.6); rear.add(back);
  rear.position.set(tail.x, 0.12, tail.z); rear.rotation.set(-0.10, tail.turn, 0.5, 'YXZ');
  const blade = part('wreckblade', hull.material), other = part('wreckblade', hull.material);
  blade.position.set(5.2, 0.30, 3.5); blade.rotation.set(0.05, 2.5, 0.02);
  other.position.set(3.4, 0.36, -4.4); other.rotation.set(-0.04, -0.5, 0.10); other.scale.x = 0.55;
  root.add(body, rear, blade, other);
  return { root, hull };
}

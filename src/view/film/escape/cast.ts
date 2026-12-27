import * as THREE from 'three';
import { Person, looksOf } from '../../../assets/people';
import { BIGTOP } from '../../../data/ringmaster';
import type { BigTopModel } from '../../ringlook';
import { Actor } from '../rig';

/** Who and what the film borrows from the level and its boss. Each comes from a file of its own, and something plain stands in while that is missing. */
const one = <T>(files: Record<string, unknown>): T | undefined => Object.values(files)[0] as T | undefined;

export interface MasterFilm { /** 0 upright to 1 in the deepest bow. */ bow: number; /** 0 on his head to 1 swept off in his right hand. */ hat: number; look: number; /** The mouth of the small face, and its eyes on the lens. */ speak: number; whisper: number; /** Where its eyes go, in the world. */ gaze?: THREE.Vector3 }
export interface Master { readonly root: THREE.Object3D; film(o: MasterFilm, dt: number, time: number): void; dispose?(): void; /** The middle of the small face, and the way it looks. */ small(): [at: THREE.Vector3, way: THREE.Vector3] }
export interface LionPose { rise: number; walk: number; stalk: number; headLow: number; headTurn: number; snarl: number; roar: number; eyes: number; breath: number }
export interface Lion { readonly root: THREE.Object3D; pose(o: LionPose): void; dispose?(): void }
export interface Cannon { group: THREE.Object3D; barrel: THREE.Object3D; muzzle: THREE.Object3D; fuseFoot: THREE.Object3D; fuseTip: THREE.Object3D; kick(k: number): void }
export interface Ring { root: THREE.Object3D; /** Mood of the dead in the seats, and 1 while they hold their breath. */ crowd?(time: number, mood: number, hush: number): void; /** Things that the falling canvas makes invisible. */ walls: THREE.Object3D[] }

const MASTER = one<{ RingmasterBody?: unknown }>(import.meta.glob('../../ringmaster.ts', { eager: true }))?.RingmasterBody;
const lion = one<{ LionBody?: new () => Lion; LION_STEP?: number }>(import.meta.glob('../../lion.ts', { eager: true })), LION = lion?.LionBody;
/** Metres the lion covers with one step. */
export const LION_STEP = lion?.LION_STEP ?? 0.7;
const boss = one<{ loadRingmaster?: () => Promise<unknown> }>(import.meta.glob('../../../assets/ringmaster.ts', { eager: true })), cat = one<{ loadLion?: () => Promise<unknown> }>(import.meta.glob('../../../assets/lion.ts', { eager: true }));
export const loadCast = async (): Promise<void> => { await Promise.all([boss?.loadRingmaster?.(), cat?.loadLion?.()]); };

class PlainMaster implements Master {
  readonly root = new THREE.Group();
  private readonly a = new Actor(new Person(looksOf('brute')[0] ?? looksOf('walker')[0], 0.8, 5));
  constructor() { this.a.root.scale.setScalar(1.35); this.root.add(this.a.root); }
  small(): [THREE.Vector3, THREE.Vector3] { return [this.a.person.bones.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.05, 0.12)), new THREE.Vector3(0, 0.1, 1).normalize()]; }
  film({ bow: b, look, speak }: MasterFilm, _: number, t: number): void {
    const s = Math.sin(t * 0.9) * 0.012;
    this.a.pose({ crouch: 0.03 + b * 0.05, lean: b * 0.4, spine: [0.05 + b * 0.75 + s, look * 0.2, 0], head: [b * 0.35 - speak * 0.1, look * 0.5, 0], handR: { x: -0.55 - b * 0.1, y: 1.15 - b * 0.25, z: 0.1 + b * 0.25, elbow: [-1, -0.3, 0], hand: [-1.2, 0, 0], curl: 1 }, handL: { x: 0.12, y: 1.05 - b * 0.1, z: 0.25 + b * 0.25, elbow: [1, -0.4, 0], hand: [-1.4, 0, 0], curl: 0.6 } });
  }
}
/** What the real one is made of, as far as the film asks for it. */
interface Boned { man?: { bones: Record<string, THREE.Object3D> }; root: THREE.Object3D; film: Master['film'] }
class RealMaster implements Master {
  private readonly body = new (MASTER as unknown as new () => Boned)();
  readonly root = this.body.root;
  film(o: MasterFilm, dt: number, t: number): void { this.body.film(o, dt, t); }
  small(): [THREE.Vector3, THREE.Vector3] {
    const v = () => new THREE.Vector3(), b = this.body.man?.bones; if (!b?.peepL || !b.peepR) return [this.root.localToWorld(new THREE.Vector3(0, 1.6, 0.9)), new THREE.Vector3(0, 0, 1)];
    const at = b.peepL.getWorldPosition(v()).add(b.peepR.getWorldPosition(v())).multiplyScalar(0.5); return [at, at.clone().sub(b.head.getWorldPosition(v())).normalize()];
  }
}
class PlainLion implements Lion {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  constructor() {
    const m = new THREE.MeshStandardMaterial({ color: 0x6b5030, roughness: 0.9 }), add = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; this.body.add(o); };
    add(0.34, 0, 0.9, 0, 0.8, 1, 2.6); add(0.3, 0, 1.05, 1.05); add(0.42, 0, 1.02, 0.8, 1, 1.1, 0.7);
    for (const x of [-0.18, 0.18]) for (const z of [-0.6, 0.6]) add(0.1, x, 0.42, z, 1, 4.2, 1);
    this.root.add(this.body);
  }
  pose(o: LionPose): void { this.body.position.y = -0.5 * (1 - o.rise); this.body.rotation.x = o.headLow * 0.1; }
}
function plainCannon(): Cannon {
  const group = new THREE.Group(), barrel = new THREE.Group(), mark = (z: number, y = 0) => { const o = new THREE.Object3D(); o.position.set(0, y, z); barrel.add(o); return o; };
  const red = new THREE.MeshStandardMaterial({ color: 0x5a1410, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }), tube = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 2.8, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), red), back = new THREE.Mesh(new THREE.SphereGeometry(0.54, 24, 12), red), inner = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 2.4, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.7), new THREE.MeshStandardMaterial({ color: 0x0c0b0a, side: THREE.BackSide }));
  back.position.z = -0.9; barrel.add(tube, back, inner); barrel.position.y = 1.25; group.add(barrel);
  for (const x of [-0.7, 0.7]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.08, 10, 28).rotateY(Math.PI / 2), red); w.position.set(x, 0.68, 0); group.add(w); }
  group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  const fuseFoot = mark(-0.95, 0.52), fuseTip = mark(-1.28, 0.86);
  return { group, barrel, muzzle: mark(1.9), fuseFoot, fuseTip, kick(k) { barrel.position.z = -0.25 * k; } };
}
function plainRing(): Ring {
  const root = new THREE.Group(), { stands, radius } = BIGTOP, wood = new THREE.MeshStandardMaterial({ color: 0x2c2018, roughness: 0.9 }), dust = new THREE.Mesh(new THREE.CircleGeometry(27, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5a432b, roughness: 1 }));
  const curb = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.25, 0.32, 8, 72).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5a1512, roughness: 0.6 })); curb.position.y = 0.3; root.add(dust, curb);
  for (let i = 0; i < 7; i++) { const r0 = stands.from + i * 1.28, y = 0.6 + i * 0.73, g = new THREE.CylinderGeometry(r0 + 1.28, r0, 0.1, 72, 1, true), top = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + 1.28, 72).rotateX(-Math.PI / 2), wood), front = new THREE.Mesh(new THREE.CylinderGeometry(r0, r0, 0.73, 72, 1, true).translate(0, y - 0.36, 0), new THREE.MeshStandardMaterial({ color: 0x1c1410, side: THREE.DoubleSide })); g.dispose(); top.position.y = y; root.add(top, front); }
  root.traverse((o) => { o.receiveShadow = true; });
  return { root, walls: [] };
}

interface BigTopFile { makeCannon?: () => Cannon; makeBigTop?: (o?: { full: boolean }) => BigTopModel }
const place = one<BigTopFile>(import.meta.glob('../../../assets/bigtop.ts', { eager: true }));
const PARK = [import.meta.glob('../../../assets/rides.ts', { eager: true }), import.meta.glob('../../../assets/funfair.ts', { eager: true })].map((f) => one<{ makeParkLights?: () => THREE.Object3D }>(f)?.makeParkLights).find(Boolean);

/** Whatever breaks on the way is not worth losing the film for. */
const either = <T>(real: (() => T) | undefined, plain: () => T): T => { try { return real ? real() : plain(); } catch (error) { console.warn('The film uses a stand-in', error); return plain(); } };
export const makeMaster = (): Master => either<Master>(MASTER ? () => new RealMaster() : undefined, () => new PlainMaster());
export const makeLion = (): Lion => either(LION ? () => new LION() : undefined, () => new PlainLion());
export const makeCannon = (): Cannon => either(place?.makeCannon, plainCannon);
export const makeRing = (): Ring => either(place?.makeBigTop && (() => {
  const tent = place.makeBigTop!({ full: true }), { group: root } = tent, walls: THREE.Object3D[] = [];
  // The film has a cannon and a main pole of its own, and brings the canvas down itself.
  tent.setWay(1); tent.setCurtain(0); tent.lights(0.25); tent.cannon.group.removeFromParent();
  for (const o of [...tent.canvases, ...tent.boxes.map((b) => b.group)]) o.removeFromParent();
  tent.poles.forEach((o, i) => { const at = BIGTOP.poles[i]; if (at) o.position.set(at.x, 0, at.z); if (!o.parent) root.add(o); });
  root.traverse((o) => { if (/^(wall|rim|curtain|main)/.test(o.name)) walls.push(o); if (/^main/.test(o.name)) o.visible = false; });
  return { root, walls: walls.filter((o) => !/^main/.test(o.name)), crowd: (t: number, mood: number, hush: number) => tent.crowd(t, mood, hush) };
}), plainRing);
/** The park at night from the air, its gate at (0, 0). */
export const makePark = (): THREE.Object3D => either(PARK, () => {
  const n = 1500, p = new Float32Array(n * 3), c = new Float32Array(n * 3), g = new THREE.BufferGeometry(), hue = new THREE.Color();
  for (let i = 0; i < n; i++) { const a = Math.random(); p[i * 3] = -18 + Math.random() * 160; p[i * 3 + 1] = 3 + Math.random() * 4; p[i * 3 + 2] = a < 0.5 ? -40 + Math.random() * 8 : -190 + Math.random() * 170; hue.setHSL(Math.random() < 0.7 ? 0.09 : Math.random(), 0.8, 0.6); hue.toArray(c, i * 3); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const o = new THREE.Group(), ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 1 })); ground.position.set(60, -0.06, -120);
  o.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 0.9, vertexColors: true, toneMapped: false })), ground); return o;
});

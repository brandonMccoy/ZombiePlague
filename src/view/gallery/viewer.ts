import * as THREE from 'three';
import type { Exhibit } from '../../data/gallery';
import type { WeaponId } from '../../data/weapons';
import type { Zombie } from '../../sim/world';
import { clamp } from '../../sim/math';
import type { Film, FilmStage } from '../film/stage';
import type { SceneView } from '../scene';
import { BossShown } from './bosses';
import { DeadShown } from './dead';
import { HeroShown } from './hero';
import type { Shown } from './shown';

const FOV = 30, SHUT = 0.45;
/** Where the camera starts: a little to the side and just above the eyes. */
const START = { yaw: 0.42, pitch: 0.1, zoom: 1 };
const LIMIT = { pitch: [-0.12, 1.1], zoom: [0.45, 1.7] } as const;

interface Kept { l: THREE.PointLight | THREE.SpotLight | THREE.DirectionalLight; color: number; intensity: number; distance: number; angle: number; penumbra: number }

/** Dark concrete that goes on for ever. */
function concrete(): THREE.Texture {
  const size = 512, c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = size;
  g.fillStyle = '#4b4742'; g.fillRect(0, 0, size, size);
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Each blot is drawn over the edges as well, so that the tiles join.
  const blot = (x: number, y: number, far: number, color: string) => { for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) { const s = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, far); s.addColorStop(0, color); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x + dx - far, y + dy - far, far * 2, far * 2); } };
  for (let i = 0; i < 46; i++) blot(r() * size, r() * size, 24 + r() * 90, r() < 0.6 ? `rgba(18,15,14,${0.1 + r() * 0.2})` : `rgba(130,122,110,${0.05 + r() * 0.1})`);
  for (let i = 0; i < 5200; i++) { g.fillStyle = r() < 0.5 ? `rgba(10,9,9,${r() * 0.3})` : `rgba(170,160,146,${r() * 0.2})`; g.fillRect(r() * size, r() * size, 1 + r() * 1.6, 1 + r() * 1.6); }
  g.strokeStyle = 'rgba(8,7,7,.55)';
  for (let i = 0; i < 5; i++) { let x = r() * size, y = r() * size, a = r() * 6.28; g.lineWidth = 0.7 + r(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 22; k++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/**
 * Shows one character on a dark floor, drawn with the game's own scene, lights and picture, so that it looks just as it does in the
 * street and nothing has to be made ready twice. The street is only hidden meanwhile.
 */
export class Viewer implements Film {
  yaw: number = START.yaw; pitch: number = START.pitch; zoom: number = START.zoom;
  shown: Shown | null = null;
  /** Share of the picture that the list covers on its left. */
  aside = 0.34;
  private on: FilmStage | null = null;
  private readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 160);
  private readonly group = new THREE.Group();
  private readonly floor: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
  private hidden: THREE.Object3D[] = [];
  private street: ReadonlySet<THREE.Object3D> = new Set();
  private lights: Kept[] = [];
  private fog = { near: 0, far: 0 };
  private time = 0; private dark = 1; private wantDark = 1; private veiled = 0;
  /** What the camera has settled on, eased toward what is asked for. */
  private readonly now = { yaw: START.yaw, pitch: START.pitch, far: 0, tall: 0 };

  constructor(private readonly view: SceneView) {
    const map = concrete();
    map.repeat.set(40, 40);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(80, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, color: 0x7d878a, roughness: 0.93, metalness: 0 }));
    this.floor.receiveShadow = true;
    this.group.add(this.floor);
  }

  enter(): void {
    const on = (this.on = this.view.lend()), { scene } = on, { bodies } = this.view, fog = scene.fog as THREE.Fog, wanted = new Set<THREE.Object3D>([...on.effectParts, bodies]);
    this.hidden = scene.children.filter((o) => o.visible && !wanted.has(o) && !(o as THREE.Light).isLight && !(o.type === 'Object3D' && !o.children.length));
    this.hidden.push(...bodies.children.filter((o) => o.visible));
    this.street = new Set(bodies.children);
    for (const o of this.hidden) o.visible = false;
    this.fog = { near: fog.near, far: fog.far };
    this.lights = [on.torch, on.moon, on.bounce, on.beacon, ...on.lampLights, ...on.fireLights].map((l) => ({ l, color: l.color.getHex(), intensity: l.intensity, distance: 'distance' in l ? l.distance : 0, angle: 'angle' in l ? l.angle : 0, penumbra: 'penumbra' in l ? l.penumbra : 0 }));
    scene.add(this.group);
    on.effects.clear();
    on.floorIs(() => 0);
    this.dark = this.wantDark = 1;
    this.view.film = this;
  }

  leave(): void {
    const { on } = this;
    if (!on) return;
    this.clear();
    for (const o of this.hidden) o.visible = true;
    Object.assign(on.scene.fog as THREE.Fog, this.fog);
    for (const { l, color, intensity, distance, angle, penumbra } of this.lights) { l.color.setHex(color); l.intensity = intensity; if ('distance' in l) l.distance = distance; if ('angle' in l) { l.angle = angle; l.penumbra = penumbra; } }
    on.scene.remove(this.group);
    on.effects.clear();
    on.floorIs(null);
    this.on = null; this.view.film = null;
    this.veil(0);
  }

  clear(): void {
    this.shown?.remove(); this.shown = null;
    // What they dropped goes with them.
    for (const o of [...this.view.bodies.children]) if (!this.street.has(o)) o.removeFromParent();
    this.on?.effects.clear();
    if (this.on) this.on.player.root.visible = false;
  }

  /** Fades to black, for as long as the next one is being read. */
  shut(): void { this.wantDark = 1; }
  get isShut(): boolean { return this.dark > 0.98; }

  /** `make` says who is next. All that it needs has been read. */
  show(who: Exhibit, look: { gun: WeaponId; crew?: Exhibit['crews'][number]['crew']; seed: number }, fresh: () => Zombie): Shown {
    const on = this.on!;
    this.clear();
    if (who.id === 'player') this.shown = new HeroShown(on, look.gun, this.group);
    else if (who.group === 'boss') this.shown = new BossShown(who.id as ConstructorParameters<typeof BossShown>[0], this.group);
    else this.shown = new DeadShown(this.view, fresh, Object.assign(fresh(), { x: 0, z: 0, heading: 0, id: look.seed }), look.crew, look.seed, this.group);
    this.yaw = START.yaw; this.pitch = START.pitch; this.zoom = START.zoom;
    Object.assign(this.now, { yaw: this.yaw, pitch: this.pitch, far: this.far(), tall: this.shown.tall });
    this.wantDark = 0;
    return this.shown;
  }

  turn(yaw: number, pitch: number): void { this.yaw += yaw; this.pitch = clamp(this.pitch + pitch, ...LIMIT.pitch); }
  closer(by: number): void { this.zoom = clamp(this.zoom * Math.exp(-by), ...LIMIT.zoom); }

  /** Metres from the camera to the middle of whoever it looks at. */
  private far(): number {
    const { shown } = this;
    if (!shown) return 5;
    const up = Math.tan(THREE.MathUtils.degToRad(FOV / 2)), room = up * this.camera.aspect * (1 - this.aside) * 0.92;
    return Math.max((shown.tall * 0.5 + 0.22) / (up * 0.72), (shown.wide * 0.5) / room) + shown.wide * 0.28;
  }

  draw(dt: number): void {
    const { on, camera: c, now, shown } = this;
    if (!on) return;
    this.time += dt;
    shown?.step(dt, this.time);
    const canvas = on.renderer.domElement, ease = 1 - Math.exp(-11 * dt), aspect = canvas.width / Math.max(1, canvas.height);
    c.aspect = aspect;
    now.yaw += (this.yaw - now.yaw) * ease; now.pitch += (this.pitch - now.pitch) * ease; now.far += (this.far() * this.zoom - now.far) * ease;
    if (shown) now.tall += (shown.tall - now.tall) * ease;
    const x = shown?.x ?? 0, z = shown?.z ?? 0, front = (shown?.heading ?? 0) + (shown?.turned ?? 0), way = front + now.yaw, big = Math.max(1, now.far / 5.5);
    // Close by it looks at the face rather than the belt.
    const mid = now.tall * (0.5 + 0.3 * clamp((1 - this.zoom) / 0.55, 0, 1)), flat = Math.cos(now.pitch) * now.far;
    c.position.set(x + Math.sin(way) * flat, Math.max(0.12, mid + Math.sin(now.pitch) * now.far), z + Math.cos(way) * flat);
    c.lookAt(x, mid, z);
    // Everything moves over to the right of the list, and up from the names below.
    const over = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * aspect * now.far * this.aside;
    c.translateX(-over); c.translateY(-Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * now.far * 0.2);
    if (c.position.y < 0.1) c.position.y = 0.1;
    c.updateProjectionMatrix(); c.updateMatrixWorld();

    this.floor.position.set(x, 0, z);
    const { map } = this.floor.material, tile = 160 / 40;
    map!.offset.set((x / tile) % 1, (-z / tile) % 1);
    this.light(x, z, way, now.tall, big);
    const fog = on.scene.fog as THREE.Fog;
    fog.near = now.far + 3 * big; fog.far = now.far + 16 * big;
    on.effects.update(dt, c);
    on.post.ground = 0;
    on.post.render(on.scene, c, this.time);

    this.dark += clamp(this.wantDark - this.dark, -dt / SHUT, dt / SHUT * 2);
    this.veil(Math.round(this.dark * 100) / 100);
  }
  private veil(k: number): void { if (k !== this.veiled) { this.veiled = k; document.getElementById('gallery-veil')!.style.opacity = String(k); } }

  /** A lamp from the front, moonlight along the edges and a little warmth from below, all going round with the camera so that no side is lost in the dark. */
  private light(x: number, z: number, way: number, tall: number, big: number): void {
    const on = this.on!, { torch, moon, bounce, beacon, lampLights, fireLights, post } = on, k = this.shown ? 1 : 0;
    const at = (l: THREE.Object3D, turn: number, far: number, high: number) => l.position.set(x + Math.sin(way + turn) * far, high, z + Math.cos(way + turn) * far);
    const reach = 4.6 * big;
    at(torch, -0.62, reach, tall + 1.5 * big); torch.target.position.set(x, tall * 0.45, z);
    torch.color.setHex(0xfff0d6); torch.angle = 0.78; torch.penumbra = 0.85; torch.distance = reach * 5; torch.intensity = 62 * big ** 1.35 * k;
    at(moon, 2.5, 13, 15); moon.target.position.set(x, 0, z); moon.color.setHex(0xa9c4ee); moon.intensity = 3.1 * k;
    at(bounce, 0.75, 3 * big, tall * 0.5); bounce.color.setHex(0xffb27a); bounce.distance = 9 * big; bounce.intensity = 5 * big ** 1.4 * k;
    beacon.intensity = 0;
    lampLights.forEach((l, i) => {
      if (i) { l.intensity = 0; return; }
      at(l, -2.5, 4 * big, tall + 2 * big); l.target.position.set(x, tall * 0.5, z); l.color.setHex(0xff7a3a); l.distance = 22 * big; l.angle = 0.8; l.intensity = 9 * big ** 1.35 * k;
    });
    for (const l of fireLights) l.intensity = 0;
    for (const l of post.lights) l.power = 0;
  }
}

import * as THREE from 'three';
import { softDisc, textPlane } from '../assets/kit';
import { makeRng } from '../sim/math';

const MAX_BITS = 900, MAX_TRACERS = 48, MAX_STAINS = 160, MAX_RINGS = 6, MAX_MIST = 28;

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; gravity: number; /** Stretched along its flight, as drops of blood are. */ streak?: boolean }
interface Tracer { mesh: THREE.Mesh; life: number }
interface Ring { mesh: THREE.Mesh; life: number; radius: number }
interface Mist { sprite: THREE.Sprite; life: number; fade: number; vx: number; vy: number; vz: number; size: number }
interface Label { mesh: THREE.Mesh; life: number }

/** A pool of blood with a ragged edge, fingers where it was flung, and drops beyond them. */
function splatter(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!, rnd = makeRng(5);
  const drop = (a: number, d: number, long: number, wide: number) => {
    g.fillStyle = `rgba(${26 + rnd() * 18},${2 + rnd() * 2},2,${0.35 + rnd() * 0.55})`;
    g.beginPath(); g.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, long, wide, a, 0, 7); g.fill();
  };
  for (let i = 0; i < 420; i++) { const d = rnd() ** 0.8 * 58, r = 2 + rnd() * 15 * (1.15 - d / 70); drop(rnd() * 6.28, d, r, r * (0.6 + rnd() * 0.4)); }
  for (let f = 0; f < 19; f++) {
    const a = rnd() * 6.28, end = 62 + rnd() ** 2 * 58, wide = 1.5 + rnd() * 5;
    for (let d = 38; d < end; d += 3) drop(a + (rnd() - 0.5) * 0.05, d, 5, Math.max(0.6, wide * (1.1 - d / end)));
    drop(a, Math.min(120, end + 3), 3 + wide * 0.6, 1 + wide * 0.45);
  }
  for (let i = 0; i < 110; i++) { const r = 0.5 + rnd() ** 3 * 3.4; drop(rnd() * 6.28, 55 + rnd() * 66, r * 1.5, r); }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

const FORWARD = new THREE.Vector3(0, 0, 1);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Short lived visuals. Everything is pooled, so a busy fight creates no garbage meshes. */
export class Effects {
  private readonly bits: Bit[] = [];
  private readonly bitMesh: THREE.InstancedMesh;
  private nextBit = 0;
  private readonly tracers: Tracer[] = [];
  private nextTracer = 0;
  private readonly stains: THREE.InstancedMesh;
  private nextStain = 0;
  private readonly rings: Ring[] = [];
  private nextRing = 0;
  private readonly mist: Mist[] = [];
  private nextMist = 0;
  private labels: Label[] = [];
  private readonly flash = new THREE.PointLight(0xffc873, 0, 9, 1.5);
  private readonly flashMesh: THREE.Mesh;
  private readonly m = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private readonly way = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  constructor(private readonly scene: THREE.Scene) {
    this.bitMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.62, 0), new THREE.MeshBasicMaterial(), MAX_BITS);
    const blob = new THREE.PlaneGeometry(2.6, 2.6);
    this.stains = new THREE.InstancedMesh(blob.rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ map: splatter(), roughness: 0.28, specularIntensity: 0.12, envMapIntensity: 0.3, transparent: true, depthWrite: false }), MAX_STAINS);
    this.stains.renderOrder = -2;
    for (const mesh of [this.bitMesh, this.stains]) { mesh.frustumCulled = false; scene.add(mesh); }
    const beam = new THREE.BoxGeometry(0.045, 0.045, 1).translate(0, 0, 0.5);
    for (let i = 0; i < MAX_TRACERS; i++) {
      const mesh = new THREE.Mesh(beam, new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      mesh.visible = false;
      scene.add(mesh);
      this.tracers.push({ mesh, life: 0 });
    }
    const hoop = new THREE.RingGeometry(0.72, 1, 32).rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_RINGS; i++) {
      const mesh = new THREE.Mesh(hoop, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, life: 0, radius: 1 });
    }
    for (let i = 0; i < MAX_MIST; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDisc(), color: 0x260302, transparent: true, depthWrite: false }));
      sprite.visible = false;
      scene.add(sprite);
      this.mist.push({ sprite, life: 0, fade: 1, vx: 0, vy: 0, vz: 0, size: 1 });
    }
    this.flashMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshBasicMaterial({ color: 0xfff0b8 }));
    scene.add(this.flash, this.flashMesh);
    this.clear();
  }

  clear(): void {
    this.bits.length = 0;
    for (let i = 0; i < MAX_BITS; i++) this.bitMesh.setMatrixAt(i, HIDDEN);
    for (let i = 0; i < MAX_STAINS; i++) this.stains.setMatrixAt(i, HIDDEN);
    this.bitMesh.instanceMatrix.needsUpdate = this.stains.instanceMatrix.needsUpdate = true;
    for (const t of this.tracers) { t.life = 0; t.mesh.visible = false; }
    for (const r of this.rings) { r.life = 0; r.mesh.visible = false; }
    for (const m of this.mist) { m.life = 0; m.sprite.visible = false; }
    for (const l of this.labels) this.dropLabel(l);
    this.labels = [];
    this.flash.intensity = 0;
    this.flashMesh.visible = false;
  }

  private bit(b: Bit, color: number): void {
    const i = this.nextBit;
    this.nextBit = (i + 1) % MAX_BITS;
    this.bits[i] = b;
    this.bitMesh.setColorAt(i, this.color.setHex(color));
    this.bitMesh.instanceColor!.needsUpdate = true;
  }

  /** Throws small chunks in a cone around a heading. */
  spray(x: number, y: number, z: number, heading: number, count: number, color: number, speed: number, cone = 0.55, chunk = 1): void {
    for (let i = 0; i < count; i++) {
      const a = heading + (Math.random() * 2 - 1) * cone, v = speed * (0.4 + Math.random());
      this.bit({ x, y, z, vx: Math.sin(a) * v, vy: 1 + Math.random() * 3.5, vz: Math.cos(a) * v, life: 0.35 + Math.random() * 0.4, size: (0.02 + Math.random() * 0.05) * chunk, gravity: 14 }, color);
    }
  }

  /** A body bursting: a red cloud, a rain of blood and meat, and a street that stays covered in it. */
  gush(x: number, z: number, radius: number): void {
    const r = () => Math.random() * 2 - 1, reds = [0x3a0503, 0x280302, 0x1c0202, 0x4a0805];
    for (let i = 0; i < 380; i++) {
      const a = Math.random() * 6.28, v = radius * (0.3 + Math.random() * 2.6), meat = i % 9 === 0;
      this.bit({
        x: x + r() * 0.4, y: 0.6 + Math.random() * 0.9, z: z + r() * 0.4, vx: Math.sin(a) * v, vy: 1 + Math.random() * 6.5, vz: Math.cos(a) * v,
        life: 0.7 + Math.random() * (meat ? 2.2 : 0.7), size: meat ? 0.07 + Math.random() * 0.11 : 0.025 + Math.random() ** 2 * 0.06, gravity: 14, streak: !meat,
      }, meat && i % 2 ? 0x45140f : reds[i % 4]);
    }
    for (let i = 0; i < 14; i++) {
      const m = this.mist[this.nextMist], a = Math.random() * 6.28, v = Math.random() * radius * 1.5;
      this.nextMist = (this.nextMist + 1) % MAX_MIST;
      m.life = 1; m.fade = 1.1 + Math.random() * 0.9; m.size = radius * (0.5 + Math.random() * 0.5);
      m.vx = Math.sin(a) * v; m.vz = Math.cos(a) * v; m.vy = Math.random() * 1.2;
      m.sprite.visible = true;
      m.sprite.position.set(x, 0.9 + r() * 0.4, z);
    }
    this.stain(x, z, 1.9);
    for (let i = 0; i < 3; i++) this.stain(x + r() * 0.7, z + r() * 0.7, 1.2 + Math.random() * 0.5);
    // Thinner the farther it was thrown.
    for (let i = 0; i < 11; i++) {
      const a = i * 0.571 + Math.random() * 0.4, d = radius * (0.6 + Math.random() * 0.9);
      this.stain(x + Math.sin(a) * d, z + Math.cos(a) * d, 0.95 - (d / radius) * 0.35 + Math.random() * 0.25);
    }
  }

  /** A drop thrown up by boiling acid. */
  bubble(x: number, z: number): void {
    this.bit({ x, y: 0.05, z, vx: 0, vy: 0.9 + Math.random() * 0.9, vz: 0, life: 0.3 + Math.random() * 0.2, size: 0.03 + Math.random() * 0.05, gravity: 6 }, Math.random() < 0.5 ? 0x5a6c1c : 0x36460f);
  }

  ember(x: number, y: number, z: number): void {
    const r = () => Math.random() - 0.5;
    this.bit({ x: x + r() * 0.4, y, z: z + r() * 0.4, vx: r() * 0.6, vy: 1.3 + Math.random(), vz: r() * 0.6, life: 0.7 + Math.random() * 0.6, size: 0.02 + Math.random() * 0.045, gravity: -0.6 }, Math.random() < 0.5 ? 0xff9a3c : 0xffd06a);
  }

  /** `y1` is lower when the target is on the ground. */
  tracer(x0: number, z0: number, x1: number, z1: number, y: number, y1 = y): void {
    const t = this.tracers[this.nextTracer];
    this.nextTracer = (this.nextTracer + 1) % MAX_TRACERS;
    t.life = 1;
    t.mesh.visible = true;
    t.mesh.position.set(x0, y, z0);
    const flat = Math.hypot(x1 - x0, z1 - z0);
    t.mesh.rotation.set(Math.atan2(y - y1, flat), Math.atan2(x1 - x0, z1 - z0), 0, 'YXZ');
    t.mesh.scale.z = Math.hypot(flat, y - y1);
  }

  muzzle(x: number, y: number, z: number): void {
    this.flash.position.set(x, y + 0.3, z);
    this.flash.intensity = 75;
    this.flashMesh.position.set(x, y, z);
    this.flashMesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    this.flashMesh.visible = true;
  }

  stain(x: number, z: number, size: number): void {
    const i = this.nextStain;
    this.nextStain = (i + 1) % MAX_STAINS;
    this.m.makeRotationY(Math.random() * 6).scale(new THREE.Vector3(size, 1, size)).setPosition(x, 0.012 + i * 0.0001, z);
    this.stains.setMatrixAt(i, this.m);
    this.stains.instanceMatrix.needsUpdate = true;
  }

  /** A flat ring that grows from a point, for blasts and shoves. */
  ring(x: number, z: number, radius: number, color: number): void {
    const r = this.rings[this.nextRing];
    this.nextRing = (this.nextRing + 1) % MAX_RINGS;
    r.life = 1; r.radius = radius;
    r.mesh.visible = true;
    r.mesh.position.set(x, 0.25, z);
    (r.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
  }

  label(text: string, x: number, y: number, z: number, color: string): void {
    const mesh = textPlane(text, 0.55, color);
    mesh.position.set(x, y, z);
    (mesh.material as THREE.Material).depthTest = false;
    mesh.renderOrder = 10;
    this.scene.add(mesh);
    this.labels.push({ mesh, life: 1.1 });
  }

  private dropLabel(l: Label): void {
    const material = l.mesh.material as THREE.MeshBasicMaterial;
    this.scene.remove(l.mesh);
    material.dispose(); // The text texture is shared.
    l.mesh.geometry.dispose();
  }

  update(dt: number, camera: THREE.Camera): void {
    this.bits.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt;
      if (b.life <= 0) { this.bitMesh.setMatrixAt(i, HIDDEN); return; }
      b.vy -= b.gravity * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < 0.04) { b.y = 0.04; b.vx = b.vz = 0; }
      const s = b.size * Math.min(1, b.life * 5);
      if (b.streak && b.y > 0.04) {
        this.way.set(b.vx, b.vy, b.vz);
        const speed = this.way.length();
        this.turn.setFromUnitVectors(FORWARD, this.way.divideScalar(speed || 1));
        this.m.compose(this.spot.set(b.x, b.y, b.z), this.turn, this.scale.set(s * 0.8, s * 0.8, s * (1 + speed * 0.45)));
      } else this.m.makeScale(s, b.streak ? s * 0.25 : s, s).setPosition(b.x, b.y, b.z);
      this.bitMesh.setMatrixAt(i, this.m);
    });
    this.bitMesh.instanceMatrix.needsUpdate = true;
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt * 13;
      t.mesh.visible = t.life > 0;
      (t.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, t.life) * 0.9;
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt * 3;
      r.mesh.visible = r.life > 0;
      r.mesh.scale.setScalar(r.radius * (1 - Math.max(0, r.life) ** 2 * 0.85));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, r.life) * 0.8;
    }
    for (const m of this.mist) {
      if (m.life <= 0) continue;
      m.life -= dt * m.fade;
      const age = 1 - Math.max(0, m.life), slow = Math.exp(-3 * dt);
      m.sprite.visible = m.life > 0;
      m.vx *= slow; m.vz *= slow; m.vy -= 1.6 * dt;
      m.sprite.position.x += m.vx * dt; m.sprite.position.z += m.vz * dt;
      m.sprite.position.y = Math.max(0.3, m.sprite.position.y + m.vy * dt);
      m.sprite.scale.setScalar(m.size * (0.5 + Math.sqrt(age) * 1.6));
      m.sprite.material.opacity = (1 - age) ** 1.5 * 0.7;
    }
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 650);
    if (this.flash.intensity < 15) this.flashMesh.visible = false;
    this.labels = this.labels.filter((l) => {
      l.life -= dt;
      if (l.life <= 0) { this.dropLabel(l); return false; }
      l.mesh.position.y += dt * 1.1;
      l.mesh.quaternion.copy(camera.quaternion);
      (l.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, l.life * 2.5);
      return true;
    });
  }
}

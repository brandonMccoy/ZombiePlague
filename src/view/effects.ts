import * as THREE from 'three';
import { textPlane } from '../assets/kit';

const MAX_BITS = 320, MAX_TRACERS = 48, MAX_STAINS = 90, MAX_RINGS = 6;

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; gravity: number }
interface Tracer { mesh: THREE.Mesh; life: number }
interface Ring { mesh: THREE.Mesh; life: number; radius: number }
interface Label { mesh: THREE.Mesh; life: number }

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
  private labels: Label[] = [];
  private readonly flash = new THREE.PointLight(0xffc873, 0, 9, 1.5);
  private readonly flashMesh: THREE.Mesh;
  private readonly m = new THREE.Matrix4();
  private readonly color = new THREE.Color();

  constructor(private readonly scene: THREE.Scene) {
    this.bitMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), MAX_BITS);
    const blob = new THREE.CircleGeometry(1, 11);
    const pos = blob.getAttribute('position');
    for (let i = 1; i < pos.count - 1; i++) { const k = 0.65 + ((i * 7) % 5) * 0.11; pos.setXY(i, pos.getX(i) * k, pos.getY(i) * k); }
    pos.setXYZ(pos.count - 1, pos.getX(1), pos.getY(1), 0);
    this.stains = new THREE.InstancedMesh(blob.rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x5a0f0d, transparent: true, opacity: 0.72, depthWrite: false }), MAX_STAINS);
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
    this.flashMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xfff0b8 }));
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
  spray(x: number, y: number, z: number, heading: number, count: number, color: number, speed: number, cone = 0.55): void {
    for (let i = 0; i < count; i++) {
      const a = heading + (Math.random() * 2 - 1) * cone, v = speed * (0.4 + Math.random());
      this.bit({ x, y, z, vx: Math.sin(a) * v, vy: 1 + Math.random() * 3.5, vz: Math.cos(a) * v, life: 0.35 + Math.random() * 0.4, size: 0.05 + Math.random() * 0.09, gravity: 14 }, color);
    }
  }

  ember(x: number, y: number, z: number): void {
    const r = () => Math.random() - 0.5;
    this.bit({ x: x + r() * 0.4, y, z: z + r() * 0.4, vx: r() * 0.6, vy: 1.3 + Math.random(), vz: r() * 0.6, life: 0.7 + Math.random() * 0.6, size: 0.1 + Math.random() * 0.12, gravity: -0.6 }, Math.random() < 0.5 ? 0xff9a3c : 0xffd06a);
  }

  tracer(x0: number, z0: number, x1: number, z1: number, y: number): void {
    const t = this.tracers[this.nextTracer];
    this.nextTracer = (this.nextTracer + 1) % MAX_TRACERS;
    t.life = 1;
    t.mesh.visible = true;
    t.mesh.position.set(x0, y, z0);
    t.mesh.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    t.mesh.scale.z = Math.hypot(x1 - x0, z1 - z0);
  }

  muzzle(x: number, y: number, z: number): void {
    this.flash.position.set(x, y + 0.3, z);
    this.flash.intensity = 45;
    this.flashMesh.position.set(x, y, z);
    this.flashMesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    this.flashMesh.visible = true;
  }

  stain(x: number, z: number, size: number): void {
    const i = this.nextStain;
    this.nextStain = (i + 1) % MAX_STAINS;
    this.m.makeRotationY(Math.random() * 6).scale(new THREE.Vector3(size, 1, size)).setPosition(x, 0.012 + i * 0.00015, z);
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
      this.bitMesh.setMatrixAt(i, this.m.makeScale(s, s, s).setPosition(b.x, b.y, b.z));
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

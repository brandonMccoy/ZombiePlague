import * as THREE from 'three';
import { clamp, lerp } from '../sim/math';
import { shake } from './seizure';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Six microphone cables: 0 on his right shoulder ends in the microphone he fights with, then left and right in turns, from the top down. */
export const CABLES = 6;
const SEG = 30, ROUND = 7, THICK = 0.022;

/** What one cable is to do now. All in the space of the mesh. */
export interface Wish {
  /** Where it comes out of his back, and which way. */
  from: THREE.Vector3; out: THREE.Vector3;
  /** Where its end should be, and which way that should point. */
  to: THREE.Vector3; look: THREE.Vector3;
  /** It runs through his hand on its way. */
  via?: THREE.Vector3;
  /** 0 to 1: pulled straight. */
  taut: number;
  /** 0 to 1: lies on the ground like any cable. */
  limp: number;
  /** How quickly the end gets there. */
  quick: number;
  /** 0 to 1: how much of it has come out. */
  grown: number;
}

/** A microphone with a wire basket, or the bare plug of a cable. They point along +z, with the cable coming in at the origin. */
function headOf(i: number): THREE.Group {
  const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.42, metalness: 0.5 }), steel = new THREE.MeshStandardMaterial({ color: 0x8d9298, roughness: 0.34, metalness: 0.85 });
  const add = (shape: THREE.BufferGeometry, m: THREE.Material, z: number) => { const o = new THREE.Mesh(shape.rotateX(Math.PI / 2), m); o.position.z = z; o.castShadow = true; g.add(o); return o; };
  if (i === 0 || i === 2 || i === 3) {
    const basket = new THREE.MeshStandardMaterial({ color: i === 0 ? 0x6e747b : 0x1b1c20, roughness: i === 0 ? 0.5 : 0.95, metalness: i === 0 ? 0.8 : 0 });
    add(new THREE.CylinderGeometry(0.040, 0.026, 0.22, 14), dark, 0.11);
    add(new THREE.CylinderGeometry(0.050, 0.050, 0.018, 16), steel, 0.225);
    add(new THREE.SphereGeometry(0.062, 16, 12), basket, 0.268).scale.z = 1.15;
    if (i === 0) { const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.12, 0.08) })); lamp.position.set(0, 0.036, 0.15); g.add(lamp); }
  } else {
    add(new THREE.CylinderGeometry(0.030, 0.024, 0.05, 12), dark, 0.025);
    add(new THREE.CylinderGeometry(0.036, 0.036, 0.075, 12, 1, true), steel, 0.085); (steel as THREE.Material).side = THREE.DoubleSide;
    for (let k = 0; k < 3; k++) { const pin = add(new THREE.ConeGeometry(0.007, 0.085, 6), steel, 0.10); pin.position.x = Math.sin(k * 2.094) * 0.016; pin.position.y = Math.cos(k * 2.094) * 0.016; }
  }
  g.scale.setScalar(1.25);
  return g;
}

/** The limbs he has grown: black rubber, as thick as a thumb, each with a will of its own. */
export class Cables {
  readonly root = new THREE.Group();
  readonly tips = Array.from({ length: CABLES }, () => V());
  readonly heads = Array.from({ length: CABLES }, (_, i) => headOf(i));
  private readonly speed = Array.from({ length: CABLES }, () => V());
  private readonly looks = Array.from({ length: CABLES }, () => V(0, 0, 1));
  private readonly mesh: THREE.Mesh;
  private readonly line = Array.from({ length: SEG + 1 }, () => V());
  private laid = false;

  constructor() {
    const g = new THREE.BufferGeometry(), index: number[] = [], n = CABLES * (SEG + 1) * ROUND;
    for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let c = 0; c < CABLES; c++) for (let i = 0; i < SEG; i++) for (let k = 0; k < ROUND; k++) {
      const a = (c * (SEG + 1) + i) * ROUND + k, b = (c * (SEG + 1) + i) * ROUND + ((k + 1) % ROUND);
      index.push(a, a + ROUND, b, b, a + ROUND, b + ROUND);
    }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.42, side: THREE.DoubleSide }));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.root.add(this.mesh, ...this.heads);
  }

  /** `fresh` puts the ends where they belong at once. */
  update(dt: number, time: number, wishes: readonly Wish[], fresh: boolean): void {
    const { tips, speed, looks, line } = this, at = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, nor = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const jump = fresh || !this.laid; this.laid = true;
    this.root.visible = wishes.some((w) => w.grown > 0.01);
    if (!this.root.visible) { this.laid = false; return; }
    const c0 = V(), c1 = V(), along = V(), side = V(), up = V(), p = V(), q = V();
    wishes.forEach((w, c) => {
      const tip = tips[c], v = speed[c], look = looks[c];
      if (jump) { tip.copy(w.to); v.set(0, 0, 0); look.copy(w.look); }
      const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps, k = w.quick * w.quick;
      for (let i = 0; i < steps; i++) {
        if (w.limp > 0.5) { v.y -= 9.8 * h; v.multiplyScalar(Math.exp(-(tip.y < 0.06 ? 9 : 1.2) * h)); v.x += (w.to.x - tip.x) * 5 * h; v.z += (w.to.z - tip.z) * 5 * h; }
        else v.addScaledVector(p.copy(w.to).sub(tip), k * h).multiplyScalar(Math.exp(-w.quick * 1.5 * h));
        tip.addScaledVector(v, h);
        if (tip.y < 0.045) { tip.y = 0.045; v.y = Math.abs(v.y) * 0.25; }
      }
      look.lerp(w.look, 1 - Math.exp(-9 * dt)).normalize();
      const start = w.via ?? w.from, far = start.distanceTo(tip), bend = w.via ? far * 0.33 : Math.max(0.35, far * 0.42), loose = 1 - w.taut;
      if (w.via) c0.copy(tip).sub(start).setLength(bend); else c0.copy(w.out).multiplyScalar(lerp(bend, far * 0.12, w.taut)).addScaledVector(p.copy(tip).sub(start), w.taut * 0.25);
      c0.add(start);
      c1.copy(tip).addScaledVector(look, -lerp(bend * 0.9, 0.12, w.taut));
      if (w.limp > 0) { c0.y = lerp(c0.y, Math.max(0.05, start.y * 0.3), w.limp); c1.y = lerp(c1.y, 0.05, w.limp); }
      for (let i = 0; i <= SEG; i++) {
        const s = i / SEG, o = line[i];
        if (w.via && s < 0.3) {
          // The first piece hangs in a loop from his back to his hand.
          const u = s / 0.3, r = 1 - u; p.copy(w.from).addScaledVector(w.out, 0.45); q.copy(w.via).add(up.set(0, -0.35, -0.12));
          o.copy(w.from).multiplyScalar(r * r * r).addScaledVector(p, 3 * r * r * u).addScaledVector(q, 3 * r * u * u).addScaledVector(w.via, u * u * u);
          continue;
        }
        const u = w.via ? (s - 0.3) / 0.7 : s, r = 1 - u;
        o.copy(start).multiplyScalar(r * r * r).addScaledVector(c0, 3 * r * r * u).addScaledVector(c1, 3 * r * u * u).addScaledVector(tip, u * u * u);
        const wave = Math.sin(u * Math.PI) * loose * (1 - w.limp) * (w.via ? 0.3 : 1), hum = w.taut * Math.sin(u * Math.PI) * 0.012;
        o.x += wave * 0.10 * shake(time * 0.9 - u * 1.6, c * 7) + hum * shake(time * 40, c); o.y += wave * 0.10 * shake(time * 0.8 - u * 1.6, c * 7 + 2) + hum * shake(time * 43, c + 9); o.z += wave * 0.08 * shake(time * 0.7 - u * 1.4, c * 7 + 4);
        if (w.limp > 0) { o.x += w.limp * Math.sin(u * 9 + c) * 0.09 * Math.sin(u * Math.PI); o.z += w.limp * Math.cos(u * 7 + c * 2) * 0.09 * Math.sin(u * Math.PI); }
        o.y = Math.max(THICK + 0.004, o.y);
      }
      // Only as much of it as has come out; its head is always at the end.
      const base = c * (SEG + 1) * ROUND, full = clamp(w.grown, 0, 1), get = (s: number, o: THREE.Vector3) => { const f = clamp(s, 0, 1) * SEG, i = Math.min(SEG - 1, Math.floor(f)); return o.lerpVectors(line[i], line[i + 1], f - i); };
      const a = V(), b = V(); side.set(1, 0, 0);
      for (let i = 0; i <= SEG; i++) {
        const s = (i / SEG) * full; get(s, p); get(s + 0.02, b); get(s - 0.02, a);
        along.copy(b).sub(a); if (along.lengthSq() < 1e-9) along.copy(w.out); along.normalize();
        side.addScaledVector(along, -side.dot(along)); if (side.lengthSq() < 1e-4) side.set(0.3, 1, 0.2).addScaledVector(along, -along.dot(q.set(0.3, 1, 0.2))); side.normalize(); up.crossVectors(along, side);
        // Thicker at the root, where it has grown into him.
        const thick = full < 0.01 ? 0 : THICK * (1 + 0.7 * Math.exp(-s * 16)) * (1 + 0.05 * Math.sin(i * 2.4));
        for (let j = 0; j < ROUND; j++) {
          const w2 = (j / ROUND) * Math.PI * 2, x = Math.cos(w2), y = Math.sin(w2), n = base + i * ROUND + j;
          q.set(side.x * x + up.x * y, side.y * x + up.y * y, side.z * x + up.z * y);
          nor.setXYZ(n, q.x, q.y, q.z); at.setXYZ(n, p.x + q.x * thick, p.y + q.y * thick, p.z + q.z * thick);
        }
      }
      const head = this.heads[c]; head.visible = full > 0.01; head.position.copy(p); head.quaternion.setFromUnitVectors(q.set(0, 0, 1), along);
    });
    at.needsUpdate = nor.needsUpdate = true;
  }

  dispose(): void { this.root.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); }
}

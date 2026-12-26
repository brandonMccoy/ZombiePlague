import * as THREE from 'three';

const DROPS = 220, FALL = 9.8;
const hash = (n: number) => { const v = Math.sin(n * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Fuel that runs out of the nozzle into his open mouth, and what he spills of it. In the space its root hangs in. */
export class Fuel {
  readonly root: THREE.InstancedMesh;
  private readonly drops = Array.from({ length: DROPS }, () => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), age: 9, lasts: 0, size: 1 }));
  private next = 0;
  private due = 0;

  constructor() {
    // It glows a little, or nobody would see it at night.
    this.root = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 7, 5), new THREE.MeshStandardMaterial({ color: 0xe8a63a, emissive: 0xc4640c, emissiveIntensity: 2.2, roughness: 0.12, metalness: 0.1 }), DROPS + 1);
    this.root.frustumCulled = false; this.root.visible = false;
  }

  /** `flow` 0 to 1, from the nozzle to his mouth. `gulp` 0 to 1: he swallows, and more of it runs down his beard. */
  update(dt: number, flow: number, from: THREE.Vector3, mouth: THREE.Vector3, gulp: number): void {
    const { drops, root } = this;
    this.due = flow > 0.05 ? this.due + dt * (110 + 110 * gulp) * flow : 0;
    for (; this.due >= 1; this.due--) {
      const n = this.next++, d = drops[n % DROPS], a = hash(n) * Math.PI * 2, wide = 0.35 + 0.9 * hash(n + 5) * (0.5 + gulp);
      d.at.copy(mouth); d.v.set(Math.cos(a) * wide, 0.5 + 1.5 * hash(n + 9) * (0.4 + gulp), Math.sin(a) * wide);
      d.age = 0; d.lasts = 0.9; d.size = 0.014 + 0.026 * hash(n + 2) ** 2;
    }
    let any = flow > 0.02;
    for (let i = 0; i < DROPS; i++) {
      const d = drops[i];
      if ((d.age += dt) < d.lasts && d.at.y > 0.01) {
        any = true;
        d.v.y -= FALL * dt; d.at.addScaledVector(d.v, dt);
        way.copy(d.v).normalize();
        m.compose(d.at, q.setFromUnitVectors(UP, way), size.set(d.size, d.size * (1 + d.v.length() * 0.7), d.size));
      } else { d.age = 9; m.makeScale(0, 0, 0); }
      root.setMatrixAt(i, m);
    }
    way.subVectors(mouth, from); const long = way.length();
    if (flow > 0.02) m.compose(mid.lerpVectors(from, mouth, 0.5), q.setFromUnitVectors(UP, way.normalize()), size.set(0.08 * flow, long * 1.3, 0.08 * flow)); else m.makeScale(0, 0, 0);
    root.setMatrixAt(DROPS, m);
    root.instanceMatrix.needsUpdate = true; root.visible = any;
  }

  dispose(): void { this.root.geometry.dispose(); (this.root.material as THREE.Material).dispose(); this.root.dispose(); }
}
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), way = new THREE.Vector3(), size = new THREE.Vector3(), mid = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

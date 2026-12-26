import * as THREE from 'three';
import { shake } from './seizure';

const LONG = 0.23, SPARKS = 26;
const hash = (n: number) => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };

/** A road flare: red paper, a cap that is torn off, and a fire that spits sparks. Held at the origin, it burns at the +z end. */
export class Flare {
  readonly root = new THREE.Group();
  /** 0 to 1. */
  lit = 0;
  capped = true;
  private readonly cap: THREE.Mesh;
  private readonly fire: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private readonly sparks: THREE.InstancedMesh;

  constructor() {
    const tube = (r: number, long: number, at: number, color: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, long, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
      m.rotation.x = Math.PI / 2; m.position.z = at; m.castShadow = true; this.root.add(m);
      return m;
    };
    tube(0.0135, LONG, 0.045, 0x9c1c14); tube(0.0138, 0.035, 0.02, 0xcdbf9a); tube(0.0125, 0.02, LONG / 2 + 0.05, 0x1a1512);
    this.cap = tube(0.0155, 0.05, LONG / 2 + 0.05, 0xcdbf9a);
    this.fire = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 2.2, 1.3), toneMapped: false }));
    this.fire.position.z = LONG / 2 + 0.07;
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { size: { value: 1 } },
      vertexShader: 'uniform float size; varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy * size; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec2 vAt; void main() { float d = length(vAt); gl_FragColor = vec4(vec3(1.0, 0.16, 0.07) * (pow(max(0.0, 1.0 - d), 3.0) * 1.6 + pow(max(0.0, 1.0 - d * 3.0), 2.0) * 2.0), 1.0); }',
    }));
    this.halo.position.copy(this.fire.position); this.halo.frustumCulled = false;
    this.sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.004, 0.035), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 3, 1.4), toneMapped: false }), SPARKS);
    this.sparks.frustumCulled = false;
    this.root.add(this.fire, this.halo, this.sparks);
  }

  update(time: number): void {
    const { lit, fire, halo, sparks } = this, on = lit > 0.01, beat = 0.8 + 0.2 * shake(time * 27, 5);
    this.cap.visible = this.capped;
    fire.visible = halo.visible = sparks.visible = on;
    if (!on) return;
    // It catches with a burst.
    fire.scale.setScalar(lit * beat);
    (halo.material as THREE.ShaderMaterial).uniforms.size.value = (0.55 + 0.35 * (1 - lit)) * beat * Math.min(1, lit * 4);
    for (let i = 0; i < SPARKS; i++) {
      const age = time * (2.6 + hash(i) * 2.4) + hash(i + 40), life = age % 1, n = Math.floor(age) * 7 + i, a = hash(n) * Math.PI * 2, wide = 0.25 + hash(n + 3) * 0.7, far = life * (0.10 + hash(n + 9) * 0.22);
      way.set(Math.cos(a) * wide, Math.sin(a) * wide, 0.8).normalize();
      at.copy(way).multiplyScalar(far).add(fire.position);
      m.compose(at, q.setFromUnitVectors(Z, way), size.setScalar((1 - life) * lit)); sparks.setMatrixAt(i, m);
    }
    sparks.instanceMatrix.needsUpdate = true;
  }

  /** Where it burns, in the space its root hangs in. */
  tip(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.fire.position).applyQuaternion(this.root.quaternion).add(this.root.position); }

  dispose(): void { this.root.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); }
}
const way = new THREE.Vector3(), at = new THREE.Vector3(), size = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion(), m = new THREE.Matrix4();

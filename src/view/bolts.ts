import * as THREE from 'three';

const MAX_POINTS = 9000;
/** Times a second that a bolt jumps to a new path. */
const FLICKER = 22;
/** Metres between two bends, unless told otherwise. */
const BEND = 0.13;

const hash = (n: number) => { const v = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };
const dir = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), eye = new THREE.Vector3(), p = new THREE.Vector3(), step = new THREE.Vector3();

export interface Bolt {
  /** Metres across, glow included. */
  width: number;
  /** How far it strays from the straight line, as a share of its length. */
  jag: number;
  /** Two bolts with one seed take the same path. */
  seed: number;
  /** Metres between two bends. */
  bend?: number;
  power?: number;
  /** Metres it is pulled toward the camera, so that a body does not hide what runs through it. */
  over?: number;
  forks?: number;
  /** It thins out toward its end. */
  fades?: boolean;
}

/** Electric bolts. Add those of this moment between `begin` and `end`. All of them are one draw call. */
export class Bolts {
  private readonly at = new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
  /** Which edge of the ribbon, how bright, and whether it is the bright thread or the glow. */
  private readonly look = new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 6), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
  private readonly index = new THREE.BufferAttribute(new Uint16Array(MAX_POINTS * 6), 1).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
  private readonly mesh: THREE.Mesh;
  private readonly eye = new THREE.Vector3();
  private readonly path: THREE.Vector3[] = Array.from({ length: 400 }, () => new THREE.Vector3());
  private readonly soft: THREE.Vector3[] = this.path.map(() => new THREE.Vector3());
  private points = 0;
  private corners = 0;
  private tick = 0;

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.at); g.setAttribute('look', this.look); g.setIndex(this.index); g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: 'attribute vec3 look; varying vec3 vLook; void main() { vLook = look; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec3 vLook;
        void main() {
          float a = 1.0 - abs(vLook.x);
          gl_FragColor = vec4((vLook.z > 0.5 ? vec3(0.24, 0.56, 1.0) * smoothstep(0.0, 0.75, a) * 3.6 : vec3(0.02, 0.17, 1.0) * a * a * 2.6) * vLook.y, 0.0);
        }`,
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    scene.add(this.mesh);
  }

  begin(camera: THREE.Camera, time: number): void {
    this.points = this.corners = 0;
    this.tick = Math.floor(time * FLICKER);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
  }

  end(): void {
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.corners);
    for (const [a, n] of [[this.at, this.points * 6], [this.look, this.points * 6], [this.index, this.corners]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; }
    this.mesh.visible = this.corners > 0;
  }

  /** One bolt that passes through each of these places. */
  through(places: readonly THREE.Vector3[], b: Bolt): void {
    const { path } = this, forks = b.forks ?? 0;
    let n = 0, s = b.seed * 13.7 + this.tick * 3.11;
    for (let i = 0; i + 1 < places.length; i++) {
      const from = places[i], to = places[i + 1], long = from.distanceTo(to), bends = Math.min(40, Math.max(2, Math.ceil(long / (b.bend ?? BEND))));
      dir.subVectors(to, from).normalize();
      side.set(dir.y, dir.z, dir.x).cross(dir).normalize(); up.crossVectors(dir, side);
      let x = 0, y = 0;
      for (let k = 0; k < bends && n < path.length - 1; k++, s += 1.37) {
        const t = k / bends, hold = Math.min(1, 4 * t * (1 - t) + 0.15);
        // Every bend carries on from the last one, with a kink of its own on top.
        x = x * 0.72 + (hash(s) - 0.5) * long * b.jag; y = y * 0.72 + (hash(s + 0.5) - 0.5) * long * b.jag;
        path[n++].lerpVectors(from, to, t).addScaledVector(side, k ? x * hold * 1.6 : 0).addScaledVector(up, k ? y * hold * 1.6 : 0);
      }
    }
    path[n++].copy(places[places.length - 1]);
    this.ribbon(n, b);
    const far = Math.min(1.4, places[0].distanceTo(places[places.length - 1]) * 0.5 + 0.2), twigs: [THREE.Vector3, THREE.Vector3][] = [];
    for (let f = 0; f < forks; f++) {
      const i = 1 + Math.floor(hash(s + f * 7.7) * (n - 2)), root = path[i].clone();
      step.copy(path[Math.min(n - 1, i + 1)]).sub(root).normalize();
      step.x += (hash(s + f * 1.9) - 0.5) * 2.4; step.y += (hash(s + f * 5.3) - 0.5) * 1.6; step.z += (hash(s + f * 9.1) - 0.5) * 2.4;
      twigs.push([root, root.clone().addScaledVector(step.normalize(), far * (0.25 + hash(s + f * 3.3) * 0.75))]);
    }
    twigs.forEach((twig, f) => this.through(twig, { ...b, seed: b.seed + 31.7 * (f + 1), width: b.width * 0.55, power: (b.power ?? 1) * 0.6, forks: 0, fades: true }));
  }

  /** A thin bright thread along every bend, in a wide glow that follows only the larger ones, or its edges would fold over themselves. */
  private ribbon(n: number, b: Bolt): void {
    const { path, soft } = this;
    // No bolt burns evenly.
    const power = (b.power ?? 1) * (0.55 + 0.6 * hash(b.seed + this.tick * 1.7));
    this.strip(path, n, b, b.width * 0.2, power, true);
    const reach = Math.max(2, Math.round(b.width / (b.bend ?? BEND)));
    for (let i = 0; i < n; i++) {
      const near = Math.min(reach, i, n - 1 - i);
      soft[i].set(0, 0, 0);
      for (let k = -near; k <= near; k++) soft[i].addScaledVector(path[i + k], 1 / (near * 2 + 1));
    }
    this.strip(soft, n, b, b.width * 1.25, power, false);
  }

  private strip(path: readonly THREE.Vector3[], n: number, b: Bolt, width: number, power: number, core: boolean): void {
    const first = this.points;
    if (first + n >= MAX_POINTS) return;
    for (let i = 0; i < n; i++) {
      dir.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]);
      eye.subVectors(this.eye, path[i]).normalize();
      side.crossVectors(dir, eye).normalize();
      const t = i / (n - 1), thin = b.fades ? 1 - t : 1, half = (width / 2) * (0.35 + 0.65 * thin);
      // The glow has no hard ends.
      const bright = power * (0.2 + 0.8 * thin) * (core ? 1 : Math.min(1, 5 * t, 5 * (1 - t)));
      p.copy(path[i]).addScaledVector(eye, b.over ?? 0.08);
      const v = (first + i) * 2;
      this.at.setXYZ(v, p.x + side.x * half, p.y + side.y * half, p.z + side.z * half); this.at.setXYZ(v + 1, p.x - side.x * half, p.y - side.y * half, p.z - side.z * half);
      this.look.setXYZ(v, 1, bright, core ? 1 : 0); this.look.setXYZ(v + 1, -1, bright, core ? 1 : 0);
      if (!i) continue;
      const c = this.index.array as Uint16Array, o = this.corners;
      c[o] = v - 2; c[o + 1] = v - 1; c[o + 2] = v; c[o + 3] = v; c[o + 4] = v - 1; c[o + 5] = v + 1;
      this.corners += 6;
    }
    this.points += n;
  }
}

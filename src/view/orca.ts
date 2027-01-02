import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BACK, OrcaModel, orcasReady } from '../assets/orca';

/**
 * The orca of the river, 7 m long, moved in code. Its origin is the middle of its body and its nose points to +z.
 * Its body is one of those of assets/orca.ts. Where they are missing, an old bull with a torn fin is built here.
 */
export interface OrcaPose {
  /** Metres a second it swims with, which its tail beats for. */ speed: number; /** 0 to 1. */ jaw: number; /** Radians. */ roll: number; dead: boolean;
  /** 0 to 1: up on an edge, the head hanging down in front and the tail in the water behind. */ arch?: number;
  /** -1 to 1: the head thrown to its right or left. */ toss?: number;
}

const LONG = 3.5, HINGE = 1.95, NOSE = 3.5;
const CLEAN = [0, 0, 0], GUM = [1, 0, 0], TOOTH = [0, 1, 0];
/** Half its width and height at a distance along it, and where its middle is. */
const PROFILE: readonly (readonly [z: number, w: number, h: number, y: number])[] = [
  [3.5, 0.1, 0.1, -0.02], [3.4, 0.27, 0.25, -0.02], [3.15, 0.46, 0.4, 0], [2.7, 0.62, 0.54, 0.02], [2.1, 0.76, 0.68, 0.03], [1.3, 0.9, 0.84, 0.02], [0.4, 0.96, 0.92, 0], [-0.5, 0.88, 0.86, 0], [-1.4, 0.66, 0.68, 0.03], [-2.2, 0.38, 0.45, 0.06], [-2.8, 0.19, 0.28, 0.08], [-3.3, 0.09, 0.15, 0.08], [-3.55, 0.05, 0.07, 0.08],
];
function shape(z: number): [number, number, number] {
  let i = 1; while (i < PROFILE.length - 1 && PROFILE[i][0] > z) i++;
  const a = PROFILE[i - 1], b = PROFILE[i], t = Math.min(1, Math.max(0, (a[0] - z) / (a[0] - b[0]))), k = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
  return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
}
/** The line between its jaws, a little below the middle and rising toward the corner. */
const lips = (z: number): number => -0.13 - 0.05 * Math.sin((z - HINGE) * 1.6) + 0.02;

function finish(at: number[], faces: number[], kind: readonly number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(faces);
  g.setAttribute('kind', new THREE.Float32BufferAttribute(Array.from({ length: at.length }, (_, i) => kind[i % 3]), 3)); g.computeVertexNormals();
  return g;
}
/** Rings along its length. `part` picks everything, or only what is above or below its lips. */
function loft(z0: number, z1: number, n: number, part: 'all' | 'upper' | 'lower'): THREE.BufferGeometry[] {
  const around = 30, at: number[] = [], faces: number[] = [], floor: number[] = [], inner: number[] = [], out: THREE.BufferGeometry[] = [];
  for (let i = 0; i <= n; i++) {
    const z = z0 + ((z1 - z0) * i) / n, [w, h, y] = shape(z), lip = lips(z);
    for (let j = 0; j <= around; j++) {
      // A closed ring, from its keel up its left side and back.
      const a = part === 'all' ? (j / around) * Math.PI * 2 - Math.PI / 2 : 0, cut = Math.asin(Math.max(-0.98, Math.min(0.98, (lip - y) / h))), b = part === 'upper' ? cut + ((Math.PI - 2 * cut) * j) / around : part === 'lower' ? Math.PI - cut + ((Math.PI + 2 * cut) * j) / around : a;
      const flat = part === 'lower' ? 0.9 : 1; at.push(Math.cos(b) * w * flat, y + Math.sin(b) * h, z);
    }
    if (part === 'all') continue;
    const x = Math.cos(Math.asin(Math.max(-0.98, Math.min(0.98, (lip - y) / h)))) * w * (part === 'lower' ? 0.9 : 1), dent = Math.min(0.13, w * 0.3) * (part === 'upper' ? 1 : -1);
    for (let j = 0; j <= 8; j++) { const t = j / 4 - 1; floor.push(x * t, lip + dent * (1 - t * t), z); }
  }
  const rows = (cols: number, list: number[], back: boolean) => { for (let i = 0; i < n; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; if (back) list.push(a, a + 1, b, b, a + 1, b + 1); else list.push(a, b, a + 1, b, b + 1, a + 1); } };
  // The rings go from its nose to its tail.
  rows(around, faces, z1 < z0); out.push(finish(at, faces, CLEAN));
  if (part !== 'all') { rows(8, inner, (part === 'upper') !== (z1 < z0)); out.push(finish(floor, inner, GUM)); }
  return out;
}
/** A flat fin: its outline from root to tip, `thick` at the root. */
function fin(rows: readonly (readonly [x: number, y: number, z0: number, z1: number])[], thick: number, up: boolean): THREE.BufferGeometry {
  const at: number[] = [], faces: number[] = [], n = 8;
  rows.forEach(([x, y, a, b], i) => { const t = thick * (1 - (i / (rows.length - 1)) * 0.85); for (let j = 0; j <= n * 2; j++) { const k = j <= n ? j / n : 2 - j / n, side = j <= n ? 1 : -1, z = a + (b - a) * k, e = Math.sin(Math.PI * Math.pow(k, 0.7)) * t * side; at.push(up ? x + e : x, up ? y : y + e, z); } });
  const c = n * 2 + 1; for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < c - 1; j++) { const p = i * c + j; faces.push(p, p + c, p + 1, p + 1, p + c, p + c + 1); }
  return finish(at, faces, CLEAN);
}
const mirrored = (g: THREE.BufferGeometry): THREE.BufferGeometry => { const o = g.clone().scale(-1, 1, 1), i = o.getIndex()!; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); } o.computeVertexNormals(); return o; };
function teeth(lower: boolean): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 11; i++) for (const s of [-1, 1]) {
    const z = 2.2 + i * 0.112, [w, h, y] = shape(z), x = Math.cos(Math.asin((lips(z) - y) / h)) * w * (lower ? 0.76 : 0.84), tall = 0.085 + 0.05 * Math.sin((i / 10) * Math.PI) - (i % 5 === 2 ? 0.04 : 0);
    const g = new THREE.ConeGeometry(0.03, tall * 1.5, 7).toNonIndexed(); g.deleteAttribute('uv'); if (!lower) g.rotateX(Math.PI); g.rotateZ((lower ? 1 : -1) * s * 0.16).translate(s * x, lips(z) + (lower ? 1 : -1) * tall * 0.55, z);
    g.setIndex([...Array(g.getAttribute('position').count).keys()]); g.setAttribute('kind', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count * 3 }, (_, k) => TOOTH[k % 3]), 3)); out.push(g);
  }
  return out;
}

let skin: THREE.MeshStandardMaterial | undefined;
/** Black over white with a grey saddle, wet, scarred, and red round the mouth. Worked out from where on its body a spot is. */
function hide(): THREE.MeshStandardMaterial {
  if (skin) return skin;
  const m = skin = new THREE.MeshStandardMaterial({ roughness: 0.22, side: THREE.DoubleSide, envMapIntensity: 1.3 }); m.name = 'orca';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest, kind; varying vec3 vRest, vKind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vKind = kind;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest, vKind;
      float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `
      vec3 q = vRest; float edge = (n3(q * 5.0) - 0.5) * 0.1, ax = abs(q.x);
      // The belly is white from the chin to behind the middle, and a lobe of it runs up the flank toward the tail.
      float low = -0.42 + 0.12 * smoothstep(1.0, 3.0, q.z) - 0.35 * smoothstep(-0.4, -1.6, q.z), belly = smoothstep(low + 0.03 + edge, low - 0.03 + edge, q.y) * step(-2.6, q.z) * step(ax, 1.02);
      float lobe = length(vec2((q.z + 1.15 + (q.y + 0.2) * 1.1) / 0.95, (q.y + 0.3) / 0.2)); belly = max(belly, smoothstep(1.06, 0.94, lobe + edge) * step(0.25, ax));
      float patch_ = smoothstep(1.08, 0.94, length(vec2((q.z - 2.22) / 0.47, (q.y - 0.32 - (q.z - 2.22) * 0.1) / 0.21)) + edge) * step(0.3, ax);
      float saddle = smoothstep(1.1, 0.7, length(vec2((q.z + 0.7) / 0.85, (q.y - 0.72) / 0.42)) + edge * 3.0) * step(q.y, 1.0);
      vec3 c = vec3(0.0085, 0.0095, 0.011) * (0.7 + 0.6 * n3(q * 3.0)); c = mix(c, vec3(0.17, 0.178, 0.185), saddle * 0.9); c = mix(c, vec3(0.5, 0.49, 0.45) * (0.75 + 0.3 * n3(q * vec3(2.0, 6.0, 2.0))), max(belly, patch_));
      // Rakes of old teeth, a round bite here and there, and filth.
      float rake = smoothstep(0.93, 0.98, sin(q.z * 46.0 + q.y * 21.0 + n3(q * 2.0) * 3.0)) * smoothstep(0.62, 0.72, n3(q * 1.3 + 4.0)); c = mix(c, vec3(0.2, 0.19, 0.18), rake * 0.55);
      float gash = smoothstep(0.05, 0.0, abs(q.y - 0.2 - 0.25 * sin(q.z * 2.1) + (n3(q * 7.0) - 0.5) * 0.1)) * smoothstep(0.75, 0.55, abs(q.z - 0.5)) * step(0.0, q.x); c = mix(c, vec3(0.16, 0.02, 0.016), gash);
      float mouth = smoothstep(0.42, 0.05, abs(q.y + 0.14)) * smoothstep(1.7, 2.5, q.z), blood = smoothstep(0.35, 0.7, n3(q * vec3(6.0, 2.2, 6.0)) + mouth * 0.45 - 0.2) * mouth; c = mix(c, vec3(0.13, 0.006, 0.004), blood * 0.9);
      // Its eye, just before the white patch.
      float eye = length(vec2(q.z - 2.62, q.y - 0.06)); c = mix(c, vec3(0.002), smoothstep(0.055, 0.045, eye) * step(0.3, ax));
      c = mix(c, mix(vec3(0.26, 0.055, 0.05), vec3(0.09, 0.012, 0.01), n3(q * 8.0)), vKind.x); c = mix(c, mix(vec3(0.46, 0.4, 0.26), vec3(0.2, 0.03, 0.02), smoothstep(0.35, 0.75, n3(q * 14.0))), vKind.y);
      diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.16 + 0.22 * n3(vRest * 9.0) + 0.2 * vKind.y;');
  };
  return m;
}

let made: { body: THREE.BufferGeometry; jaw: THREE.BufferGeometry } | undefined;
function build() {
  if (made) return made;
  const flukeRows = [[0.03, 0.08, -3.05, -3.62], [0.25, 0.08, -3.1, -3.7], [0.6, 0.09, -3.26, -3.78], [0.95, 0.11, -3.48, -3.86], [1.2, 0.13, -3.7, -3.95], [1.3, 0.14, -3.88, -4.0]] as const, fluke = fin(flukeRows, 0.055, false);
  // Leaning over at the tip and torn at the back, like that of an old male.
  const back = fin([[0, 0.72, 0.62, -0.55], [0.01, 1.05, 0.42, -0.5], [0.03, 1.4, 0.18, -0.52], [0.08, 1.75, -0.08, -0.42], [0.16, 2.02, -0.26, -0.6], [0.27, 2.24, -0.46, -0.66], [0.36, 2.34, -0.6, -0.7]], 0.12, true);
  const arm = fin([[0.6, -0.42, 1.75, 1.0], [0.95, -0.56, 1.72, 0.86], [1.3, -0.72, 1.55, 0.68], [1.6, -0.87, 1.3, 0.58], [1.82, -0.98, 1.02, 0.6], [1.9, -1.02, 0.86, 0.7]], 0.09, false);
  const prepare = (list: THREE.BufferGeometry[]) => { const g = mergeGeometries(list.map((o) => { o.deleteAttribute('uv'); return o; }))!; g.setAttribute('rest', g.getAttribute('position').clone()); return g; };
  return made = { body: prepare([...loft(NOSE, HINGE, 14, 'upper'), ...loft(HINGE + 0.12, -3.55, 40, 'all'), fluke, mirrored(fluke), back, arm, mirrored(arm), ...teeth(false)]), jaw: prepare([...loft(3.42, HINGE - 0.2, 14, 'lower'), ...teeth(true)]) };
}

/** How far the mouth of the model stands open: what its lower jaw takes back to shut it. */
const GAPE = 0.50;
const along = new THREE.Vector3(0, 0, 1), way = new THREE.Vector3(), nod = new THREE.Quaternion(), ACROSS = new THREE.Vector3(1, 0, 0);

export class OrcaBody {
  readonly root = new THREE.Group();
  private readonly body!: THREE.Mesh; private readonly chin!: THREE.Mesh; private readonly model: OrcaModel | null = null; private readonly rolls = new THREE.Group();
  private beat = Math.random() * 6; private slack = 0;
  /** `kind` 0 has the cuts of a propeller and a jaw of bare bone, 1 a fallen fin and a bitten flank. */
  constructor(kind = 0) {
    if (orcasReady()) { this.model = new OrcaModel(kind); this.rolls.add(this.model.mesh); this.root.add(this.rolls); return; }
    const { body, jaw } = build();
    this.body = new THREE.Mesh(body.clone(), hide()); this.chin = new THREE.Mesh(jaw.clone(), hide());
    for (const o of [this.body, this.chin]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.rolls.add(o); }
    this.root.add(this.rolls);
  }
  pose(dt: number, { speed, jaw, roll, dead, arch = 0, toss = 0 }: OrcaPose): void {
    this.slack += ((dead ? 1 : 0) - this.slack) * Math.min(1, dt * 2); this.beat += dt * (1.6 + speed * 0.75) * (1 - this.slack);
    this.rolls.rotation.z = roll + this.slack * 2.7;
    const high = (0.1 + Math.min(0.4, speed * 0.045)) * (1 - this.slack), open = Math.max(jaw, this.slack * 0.35) * 0.62, breath = Math.sin(this.beat * 0.7) * 0.012;
    if (this.model) { this.bend(this.model, high, open, arch, toss, breath); return; }
    const move = (mesh: THREE.Mesh, chin: boolean) => {
      const p = mesh.geometry.getAttribute('position') as THREE.BufferAttribute, r = mesh.geometry.getAttribute('rest') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        let x = r.getX(i), y = r.getY(i), z = r.getZ(i);
        if (chin) { const c = Math.cos(open), s = Math.sin(open), dy = y + 0.1, dz = z - HINGE; y = -0.1 + dy * c - dz * s; z = HINGE + dz * c + dy * s; }
        else if (z > HINGE && jaw > 0) { const k = (z - HINGE) * open * 0.28; y += k; }
        // The tail goes up and down, more of it the farther back, and a hanging body bends over the edge under it.
        const t = Math.max(0, 0.9 - z) / LONG, h = Math.max(0, z - 0.6) / 2.9;
        y += Math.sin(this.beat + z * 0.75) * high * t * t * 1.5 - arch * (t * t * 1.25 + h * h * 0.75) + breath * (1 - t);
        const swing = toss * h * h; x += swing * 1.25; z -= Math.abs(swing) * 0.3;
        p.setXYZ(i, x, y, z);
      }
      p.needsUpdate = true;
    };
    move(this.body, false); move(this.chin, true);
  }
  /** The same wave for the bones of the model: each lies where its piece of the back goes, and points along it. */
  private bend({ bones, at }: OrcaModel, high: number, open: number, arch: number, toss: number, breath: number): void {
    const place = (z: number, out: THREE.Vector3): THREE.Vector3 => { const t = Math.max(0, 0.9 - z) / LONG, h = Math.max(0, z - 0.6) / 2.9, swing = toss * h * h; return out.set(swing * 1.25, Math.sin(this.beat + z * 0.75) * high * t * t * 1.5 - arch * (t * t * 1.25 + h * h * 0.75) + breath * (1 - t), z - Math.abs(swing) * 0.3); };
    for (const name of BACK) { const b = bones[name], { z } = at[name]; place(z + 0.2, way).sub(place(z - 0.2, b.position)).normalize(); b.quaternion.setFromUnitVectors(along, way); place(z, b.position); }
    const { head, jaw, body1, finL, finR } = bones;
    jaw.quaternion.copy(head.quaternion); jaw.position.copy(at.jaw).sub(at.head).applyQuaternion(head.quaternion).add(head.position); jaw.quaternion.multiply(nod.setFromAxisAngle(ACROSS, open - GAPE)); head.quaternion.multiply(nod.setFromAxisAngle(ACROSS, open * -0.28));
    // Its flippers feather a little as it goes.
    for (const [f, rest, m] of [[finL, at.finL, 1], [finR, at.finR, -1]] as const) { f.quaternion.copy(body1.quaternion); f.position.copy(rest).sub(at.body1).applyQuaternion(f.quaternion).add(body1.position); f.quaternion.multiply(nod.setFromAxisAngle(along, m * (0.10 * Math.sin(this.beat * 0.8 + 0.6) * (1 - this.slack) - 0.25 * this.slack))); }
  }
  dispose(): void { this.root.removeFromParent(); this.model?.dispose(); if (this.model) return; this.body.geometry.dispose(); this.chin.geometry.dispose(); }
}

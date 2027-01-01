import * as THREE from 'three';
import type { PolarBone, PolarModel } from './polar';
import { crystal, iceMaterial } from './rink';

/**
 * The ice that has grown on him: nine plates in the order in which they come off, shaped to the body under them. Where each lies, in the
 * model's metres of a real bear: a spot on the older bear, the same spot `on` Brandon's, the way it faces, and how far it goes along him and round him.
 */
const PLATES: readonly { bone: PolarBone; at: [number, number, number]; on: [number, number, number]; faces: [number, number, number]; long: number; wide: number; spikes: number }[] = [
  { bone: 'thighL', at: [0.26, 0.92, -0.52], on: [0.52, 0.98, -0.62], faces: [1, 0.25, -0.1], long: 0.24, wide: 0.23, spikes: 4 },
  { bone: 'armR', at: [-0.28, 0.92, 0.52], on: [-0.52, 0.96, 0.66], faces: [-1, 0.2, 0.2], long: 0.17, wide: 0.24, spikes: 4 },
  { bone: 'neck', at: [0, 1.38, 0.92], on: [0, 1.42, 1.02], faces: [0, 1, 0.12], long: 0.21, wide: 0.24, spikes: 5 },
  { bone: 'hips', at: [0, 1.36, -0.72], on: [0, 1.68, -0.42], faces: [0, 1, -0.25], long: 0.27, wide: 0.30, spikes: 7 },
  { bone: 'thighR', at: [-0.26, 0.92, -0.52], on: [-0.52, 0.98, -0.62], faces: [-1, 0.25, -0.1], long: 0.24, wide: 0.23, spikes: 4 },
  { bone: 'armL', at: [0.28, 0.92, 0.52], on: [0.52, 0.96, 0.66], faces: [1, 0.2, 0.2], long: 0.17, wide: 0.24, spikes: 4 },
  { bone: 'spine', at: [0, 1.40, -0.22], on: [0, 1.55, 0.12], faces: [0, 1, 0], long: 0.27, wide: 0.31, spikes: 7 },
  { bone: 'chest', at: [0, 1.42, 0.40], on: [0, 1.58, 0.66], faces: [0, 1, 0.05], long: 0.30, wide: 0.34, spikes: 9 },
  { bone: 'head', at: [0, 1.44, 1.38], on: [0, 1.41, 1.38], faces: [0, 1, 0.15], long: 0.16, wide: 0.13, spikes: 3 },
];
const S = 2.2;
/** Brandon's bear is this much wider than the older one. */
const WIDER = 1.3;

/** Hangs all of them on his bones. */
export function iceArmor(it: PolarModel): THREE.Mesh[] {
  const skin = it.mesh.geometry.attributes.position as THREE.BufferAttribute, spots: THREE.Vector3[] = [], m = iceMaterial();
  for (let i = 0; i < skin.count; i += 2) spots.push(new THREE.Vector3().fromBufferAttribute(skin, i));
  let seed = 7; const luck = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return PLATES.map(({ bone, at, on, faces, long, wide, spikes }) => {
    const up = new THREE.Vector3(...faces).normalize(), along = new THREE.Vector3(0, 0, 1).addScaledVector(up, -up.z).normalize(), across = new THREE.Vector3().crossVectors(up, along), mid = new THREE.Vector3(...(it.own ? on : at)).divideScalar(S), k = it.own && bone !== 'head' ? WIDER : 1, L = (long * k) / S, W = (wide * k) / S;
    const near = spots.filter((o) => { const d = v.copy(o).sub(mid); return Math.abs(d.dot(along)) < L * 1.4 && Math.abs(d.dot(across)) < W * 1.4 && d.dot(up) > -0.17; });
    // How high his skin is there, seen from outside.
    const high = (a: number, b: number) => { let best = -0.12; for (const o of near) { const d = v.copy(o).sub(mid), x = d.dot(along) - a, y = d.dot(across) - b; if (x * x + y * y < 0.0009) best = Math.max(best, d.dot(up)); } return best; };
    const spot = (a: number, b: number, lift: number) => mid.clone().addScaledVector(along, a).addScaledVector(across, b).addScaledVector(up, high(a, b) + lift);
    const rings = 4, round = 9, points: THREE.Vector3[][] = [];
    for (let r = 0; r <= rings; r++) { const k = r / rings; points.push(Array.from({ length: r ? round : 1 }, (_, i) => { const a = ((i + (r % 2) * 0.5) / round) * Math.PI * 2, q = r ? k * (0.84 + luck() * 0.32) : 0; return spot(Math.cos(a) * q * L, Math.sin(a) * q * W, r === rings ? -0.012 : (0.016 + luck() * 0.026) * (1 - k * 0.45)); })); }
    const out: number[] = [], tri = (...q: THREE.Vector3[]) => { for (const o of q) out.push(o.x, o.y, o.z); };
    for (let r = 0; r < rings; r++) for (let i = 0; i < round; i++) {
      const a = points[r], b = points[r + 1], j = (i + 1) % round;
      if (!r) { tri(a[0], b[j], b[i]); continue; }
      if (r % 2) { tri(a[i], b[j], b[i]); tri(a[i], a[j], b[j]); } else { tri(a[i], a[j], b[i]); tri(a[j], b[j], b[i]); }
    }
    // Which way round they go depends on the frame.
    const n = new THREE.Vector3().crossVectors(v.set(out[3] - out[0], out[4] - out[1], out[5] - out[2]).clone(), new THREE.Vector3(out[6] - out[0], out[7] - out[1], out[8] - out[2]));
    if (n.dot(up) < 0) for (let i = 0; i < out.length; i += 9) for (let k = 0; k < 3; k++) [out[i + 3 + k], out[i + 6 + k]] = [out[i + 6 + k], out[i + 3 + k]];
    // Spikes of it, leaning back the way he runs.
    for (let i = 0; i < spikes; i++) {
      const a = (luck() * 1.5 - 0.75) * L, b = (luck() * 1.5 - 0.75) * W, foot = spot(a, b, -0.01), lean = up.clone().addScaledVector(across, (b / W) * 0.6 + luck() * 0.3 - 0.15).addScaledVector(along, -0.35 - luck() * 0.5).normalize(), tall = (0.05 + luck() * 0.085) * (long > 0.2 ? 1 : 0.6);
      out.push(...crystal(foot, lean, tall, tall * (0.17 + luck() * 0.08), luck));
    }
    const g = new THREE.BufferGeometry(), base = it.at[bone];
    g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.translate(-base.x, -base.y, -base.z); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; it.bones[bone].add(mesh);
    return mesh;
  });
}
const v = new THREE.Vector3();

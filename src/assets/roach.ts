import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Metres from head to tail. Far bigger than any real one, or nobody would see more than a dark spot. */
export const ROACH_LONG = 0.2;

/**
 * One cockroach, for hundreds of copies at once. It stands on y = 0 and looks along +z.
 * `stride` says for every corner when its leg steps and how far it swings, forward and up.
 */
export function roachShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], L = ROACH_LONG;
  const add = (g: THREE.BufferGeometry, tone: (x: number, y: number, z: number) => [number, number, number], stride: (i: number) => [number, number, number] = () => [0, 0, 0]) => {
    const flat = g.index ? g.toNonIndexed() : g, at = flat.getAttribute('position'), n = at.count, color = new Float32Array(n * 3), step = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { color.set(tone(at.getX(i), at.getY(i), at.getZ(i)).map((c) => c * 0.85), i * 3); step.set(stride(i), i * 3); }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', at); out.setAttribute('normal', flat.getAttribute('normal'));
    out.setAttribute('color', new THREE.BufferAttribute(color, 3)); out.setAttribute('stride', new THREE.BufferAttribute(step, 3));
    parts.push(out);
  };
  // Wings folded over a flat body: a seam down the middle and pale edges.
  add(new THREE.SphereGeometry(1, 12, 6).scale(0.185 * L, 0.095 * L, 0.42 * L).translate(0, 0.12 * L, -0.09 * L), (x, y, z) => {
    const edge = Math.min(1, Math.abs(x) / (0.17 * L)), seam = Math.abs(x) < 0.012 * L ? 0.35 : 1, k = (0.75 + 0.35 * Math.sin(z * 900 / 15)) * seam * (y < 0.1 * L ? 0.35 : 1);
    return [(0.105 + 0.07 * edge) * k, (0.030 + 0.028 * edge) * k, 0.010 * k];
  });
  // The shield behind its head has a dark mask on it.
  add(new THREE.SphereGeometry(1, 10, 5).scale(0.165 * L, 0.085 * L, 0.14 * L).translate(0, 0.125 * L, 0.29 * L), (x, _y, z) => (Math.abs(Math.abs(x) - 0.055 * L) < 0.045 * L && Math.abs(z - 0.29 * L) < 0.08 * L ? [0.022, 0.007, 0.004] : [0.21, 0.095, 0.030]));
  add(new THREE.SphereGeometry(0.07 * L, 6, 4).translate(0, 0.09 * L, 0.42 * L), () => [0.035, 0.012, 0.007]);
  // What it darkens of the floor.
  add(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2).scale(0.27 * L, 1, 0.52 * L).translate(0, 0.006, -0.02 * L), () => [0.002, 0.002, 0.002]);
  const limb = (from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number) => {
    const way = to.clone().sub(from), g = new THREE.CylinderGeometry(r1, r0, way.length(), 3, 1, true);
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x * L, y * L, z * L);
  for (const m of [-1, 1]) {
    [[0.24, 0.30, 0.42], [0.10, 0.36, 0.10], [-0.02, 0.40, -0.36]].forEach(([root, out, toe], i) => {
      const a = v(m * 0.1, 0.09, root), knee = v(m * (out * 0.72), 0.19, root + (toe - root) * 0.45), foot = v(m * out, 0.0, toe), phase = ((i + (m > 0 ? 1 : 0)) % 2) * Math.PI;
      const swing = (g: THREE.BufferGeometry, near: number, far: number) => { const at = g.getAttribute('position'), end = near ? foot : knee, start = near ? knee : a; return (k: number): [number, number, number] => { const p = new THREE.Vector3().fromBufferAttribute(at, k), s = p.distanceTo(start) < p.distanceTo(end) ? near : far; return [phase, s * 0.11 * L, s * 0.05 * L]; }; };
      const thigh = limb(a, knee, 0.026 * L, 0.018 * L).toNonIndexed(), shin = limb(knee, foot, 0.017 * L, 0.007 * L).toNonIndexed();
      add(thigh, () => [0.10, 0.036, 0.014], swing(thigh, 0, 0.6)); add(shin, () => [0.075, 0.026, 0.011], swing(shin, 0.6, 1));
    });
    // Feelers that never keep still.
    const a = v(m * 0.03, 0.12, 0.46), b = v(m * 0.16, 0.2, 0.78), c = v(m * 0.34, 0.12, 1.06);
    const one = limb(a, b, 0.009 * L, 0.007 * L).toNonIndexed(), two = limb(b, c, 0.007 * L, 0.003 * L).toNonIndexed();
    const sway = (g: THREE.BufferGeometry) => { const at = g.getAttribute('position'); return (k: number): [number, number, number] => { const f = (at.getZ(k) / L - 0.46) / 0.6; return [m * 1.3 + 4, 0, f * 0.09 * L]; }; };
    add(one, () => [0.06, 0.022, 0.012], sway(one)); add(two, () => [0.05, 0.02, 0.012], sway(two));
  }
  return mergeGeometries(parts);
}

/** Shiny as if they had been varnished. `gait` runs the legs of each copy. */
export function roachSkin(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.05 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 stride; attribute float gait;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += sin(gait + stride.x) * stride.y; transformed.y += max(0.0, cos(gait + stride.x)) * stride.z;');
  };
  m.customProgramCacheKey = () => 'roach';
  return m;
}

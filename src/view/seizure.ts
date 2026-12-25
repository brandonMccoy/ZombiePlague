import * as THREE from 'three';
import type { ZombieModel } from '../assets/characters';
import { JOINTS, type Person } from '../assets/people';
import { lerp } from '../sim/math';
import { armAt, head, Legs, spine } from './motion';

const legs = new Legs(), before = JOINTS.map(() => new THREE.Quaternion()), hips = new THREE.Vector3();
const hash = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
/** Uneven shaking between -1 and 1. Whole numbers of `t` each have a value of their own. */
export function shake(t: number, n: number): number {
  const i = Math.floor(t), f = t - i, a = hash(i + n * 57.3), b = hash(i + 1 + n * 57.3);
  return (a + (b - a) * f * f * (3 - 2 * f)) * 2 - 1;
}
/** Fits come in surges: 0 between them, 1 as every muscle pulls at once. */
export const surge = (t: number, seed: number): number => { const s = 0.5 + 0.5 * shake(t * 5, seed + 0.31); return s * s * (3 - 2 * s); };

/** How much of a body the current holds. It grips at once and lets go slowly. */
export class Grip {
  k = 0;
  update(dt: number, on: boolean): number {
    this.k += (Number(on) - this.k) * (1 - Math.exp(-(on ? 30 : 9) * dt));
    if (!on && this.k < 0.01) this.k = 0;
    return this.k;
  }
}

/**
 * Electrocuted: every muscle pulls tight at once. The back arches, the head is thrown back, fists clench against the chest or fly out, and all of it trembles.
 * Call after the body has its usual pose. `k` is how much shows, and `armed` keeps both hands in front, round a gun.
 */
export function seizePerson(p: Person, k: number, time: number, seed: number, armed = false): void {
  if (k <= 0) return;
  const { bones } = p, s = surge(time, seed), fast = time * 24, j = (n: number) => shake(fast, seed + n) * (0.45 + 0.55 * s), slow = (n: number) => shake(time * 3.4, seed + n);
  JOINTS.forEach((b, i) => before[i].copy(bones[b].quaternion));
  hips.copy(bones.hips.position);
  legs.pose(p, {
    way: 0, face: 0, step: 0, going: 0, stride: 1, ground: 0.6, lift: 0, crouch: 0.035 + 0.075 * (1 - s) + 0.02 * j(1), lean: -0.2 * s + 0.05 * j(2), wide: 1.2, lame: 0, lameSide: 'L', sway: 0, bow: 0.12 + 0.12 * j(3),
  });
  bones.hips.position.x += j(4) * 0.022; bones.hips.position.z += 0.05 * s + j(5) * 0.02;
  // Knees and heels drum on the street.
  for (const [S, n] of [['L', 6], ['R', 9]] as const) { bones[`thigh${S}`].rotateX(j(n) * 0.09); bones[`calf${S}`].rotateX(Math.max(0, j(n + 1)) * 0.2); bones[`foot${S}`].rotateX(j(n + 2) * 0.16); }
  spine(p, lerp(0.16, -0.42, s) + j(12) * 0.12, slow(13) * 0.3 + j(14) * 0.1, slow(15) * 0.2 + j(16) * 0.09);
  head(p, lerp(0.1, -0.62, s) + j(17) * 0.24, slow(18) * 0.45 + j(19) * 0.2, slow(20) * 0.35 + j(21) * 0.2);
  for (const [S, n] of [['L', 22], ['R', 28]] as const) {
    // Now curled up against the chest, now flung out stiff.
    const out = armed ? 0.12 : Math.max(0, Math.min(1, 0.45 + slow(n) * 0.9));
    armAt(p, S, (armed ? 0.75 : lerp(0.55, 0.35, out)) + j(n + 1) * 0.2, lerp(0.2, 1.0, out) + j(n + 2) * 0.14, lerp(armed ? 1.35 : 2.1, 0.45, out) + j(n + 3) * 0.24, lerp(0.9, -0.5, out) + j(n + 4) * 0.3, 1.5, armed ? -0.35 : 0.2 + j(n + 5) * 0.2);
  }
  JOINTS.forEach((b, i) => bones[b].quaternion.slerp(before[i], 1 - k));
  bones.hips.position.lerp(hips, 1 - k);
}

/** The same for matrons and crawlers, which have fewer joints. Crawlers stay on hands and knees. */
export function seizeModel(m: ZombieModel, k: number, time: number, seed: number, crawls: boolean): void {
  if (k <= 0) return;
  const s = surge(time, seed), fast = time * 24, j = (n: number) => shake(fast, seed + n) * (0.45 + 0.55 * s), slow = (n: number) => shake(time * 3.4, seed + n);
  const to = (o: THREE.Object3D, x: number, y: number, z: number) => o.rotation.set(lerp(o.rotation.x, x, k), lerp(o.rotation.y, y, k), lerp(o.rotation.z, z, k), o.rotation.order);
  if (crawls) {
    // The back bends upward like a cat's, and the limbs lock.
    to(m.torso, 1.22 - 0.34 * s + j(1) * 0.12, j(2) * 0.18, slow(3) * 0.25 + j(4) * 0.12);
    to(m.head, -0.95 - 0.5 * s + j(5) * 0.35, j(6) * 0.4, slow(7) * 0.5);
    to(m.armL, -1.45 + j(8) * 0.35, 0, 0.45 + j(9) * 0.25); to(m.armR, -1.45 + j(10) * 0.35, 0, -0.45 + j(11) * 0.25);
    to(m.legL, -0.25 + j(12) * 0.35, 0, 0.3 + j(13) * 0.12); to(m.legR, -0.25 + j(14) * 0.35, 0, -0.3 + j(15) * 0.12);
    if (m.body) { to(m.body.foreL, -0.1 + j(16) * 0.3, 0, 0); to(m.body.foreR, -0.1 + j(17) * 0.3, 0, 0); to(m.body.shinL, 1.4 + j(18) * 0.3, 0, 0); to(m.body.shinR, 1.4 + j(19) * 0.3, 0, 0); }
    m.root.position.y += Math.max(0, j(20)) * 0.05 * k;
    return;
  }
  to(m.torso, lerp(0.1, -0.3, s) + j(1) * 0.09, j(2) * 0.12, slow(3) * 0.14 + j(4) * 0.07);
  to(m.head, lerp(0, -0.55, s) + j(5) * 0.28, slow(6) * 0.4 + j(7) * 0.2, slow(8) * 0.3 + j(9) * 0.2);
  const out = Math.max(0, Math.min(1, 0.5 + slow(10)));
  to(m.armL, -0.5 + j(11) * 0.3, 0, lerp(0.45, 1.25, out) + j(12) * 0.18); to(m.armR, -0.5 + j(13) * 0.3, 0, -lerp(0.45, 1.25, out) + j(14) * 0.18);
  to(m.legL, -0.08 + j(15) * 0.1, 0, 0.1); to(m.legR, -0.08 + j(16) * 0.1, 0, -0.1);
  if (m.body) { const curl = -lerp(1.7, 0.4, out); to(m.body.foreL, curl + j(17) * 0.3, 0, 0); to(m.body.foreR, curl + j(18) * 0.3, 0, 0); to(m.body.shinL, 0.14 + Math.max(0, j(19)) * 0.2, 0, 0); to(m.body.shinR, 0.14 + Math.max(0, j(20)) * 0.2, 0, 0); }
  // Her fat shakes harder than she does.
  m.sway?.set(j(21) * 0.05 * k, j(22) * 0.05 * k, j(23) * 0.03 * k);
}

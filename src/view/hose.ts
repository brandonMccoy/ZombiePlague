import * as THREE from 'three';
import type { Pumper } from '../assets/pumper';
import { hoseMaterial } from '../assets/station';
import { PUMPER_DEATH as END } from '../data/pumper';
import { clamp, lerp } from '../sim/math';
import { shake } from './seizure';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

/** Points that lie on the ground and drag along, points wound round him, and points from there to his hand. */
const LOOSE = 58, COIL = 66, LAST = 8, ALL = LOOSE + COIL + LAST, ROUND = 7, THICK = 0.026;
/** Where it tears. */
const BREAK = 24;
/** The same as a share of its length, from the pump to his hand. */
export const HOSE_SNAP = BREAK / (ALL - 1);
/** Where the hose winds round him: share of the way, height, and distance from his middle. */
const WRAPS: readonly (readonly [number, number, number])[] = [[0, 0.10, 0.24], [0.22, 0.34, 0.20], [0.45, 0.72, 0.23], [0.62, 0.96, 0.25], [0.8, 1.12, 0.29], [1, 1.30, 0.31]];

export interface Pull {
  from: THREE.Vector3; /** Which way it leaves the pump. */ out: THREE.Vector3;
  to: THREE.Vector3; /** Which way it leaves the nozzle. */ back: THREE.Vector3;
  /** Lay it out anew. */
  fresh: boolean;
  /** Seconds since he began to die, or -1. */
  dead: number;
  /** 0 to 1: how much of it is round him. */
  wound: number;
  body: Pumper;
  /** 0 to 1: how hard he pulls. */
  taut: number;
}

/** The hose from the pump to his hand. It drags over the ground, ends up round his body, and tears. */
export class Hose {
  readonly mesh: THREE.Mesh;
  private readonly points = Array.from({ length: ALL }, () => V());
  private readonly was = Array.from({ length: LOOSE }, () => V());
  private long = 3;
  private torn = false;
  /** How thick it still is at each point. */
  private readonly fat = new Float32Array(ALL).fill(1);
  private laid = false;
  private rest = 0;
  /** Coils that have burnt through lie where they fell. */
  private readonly fell = Array.from({ length: COIL }, () => V());
  private dropped = false;
  /** Where the half that stays with him comes to rest, from him to the tear. */
  private readonly lies = Array.from({ length: LOOSE - BREAK }, () => V());

  constructor() {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ALL * ROUND * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(ALL * ROUND * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < ALL - 1; i++) for (let k = 0; k < ROUND; k++) { const a = i * ROUND + k, b = i * ROUND + ((k + 1) % ROUND); index.push(a, a + ROUND, b, b, a + ROUND, b + ROUND); }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, hoseMaterial());
    (this.mesh.material as THREE.Material).side = THREE.DoubleSide;
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
  }

  /** A point on it, 0 at the pump and 1 at his hand. */
  at(k: number, out: THREE.Vector3): THREE.Vector3 { const f = clamp(k, 0, 1) * (ALL - 1), i = Math.min(ALL - 2, Math.floor(f)); return out.lerpVectors(this.points[i], this.points[i + 1], f - i); }

  update(dt: number, p: Pull): void {
    const { points, was } = this, tears = p.dead >= END.snap;
    if (p.dead < 0) this.dropped = false;
    if (tears !== this.torn) this.tear(tears);
    this.coil(p);
    // The part on the ground ends where the first turn begins.
    const end = points[LOOSE], start = p.from;
    const far = start.distanceTo(end), slack = lerp(far * 1.08 + Math.min(0.9, far * 0.3), far * 1.002, p.taut);
    if (p.fresh || !this.laid) {
      this.laid = true; this.long = slack;
      for (let i = 0; i < LOOSE; i++) { const k = i / (LOOSE - 1), v = points[i].lerpVectors(start, end, k); v.y = lerp(v.y, 0.03, Math.sin(k * Math.PI) ** 0.5); v.x += Math.sin(k * Math.PI) * far * 0.3; was[i].copy(v); }
    }
    if (!tears) this.long += (slack - this.long) * (1 - Math.exp(-(p.taut > 0.3 ? 25 : slack > this.long ? 12 : 1.5) * dt));
    this.rest = Math.min(0.06, this.rest + dt);
    for (; this.rest >= 1 / 120; this.rest -= 1 / 120) this.step(p, end, 1 / 120);
    points[0].copy(start);
    // The pump takes its half along, and most of what lay round him burns away: only pieces of it are left.
    this.mesh.geometry.setDrawRange(p.dead >= END.pump ? BREAK * ROUND * 6 : 0, Infinity);
    const eaten = p.dead < 0 ? 0 : over(p.dead, END.burns + 0.6, END.out - 0.6);
    for (let i = 0; i < ALL; i++) this.fat[i] = i < LOOSE - 6 ? 1 : lerp(1, clamp((Math.sin(i * 0.55 + 1) + 0.15) * 3, 0, 0.85), eaten);
    this.draw();
  }

  /** The turns round his body, from his ankles up to his chest, and on to the nozzle. Nothing of it shows before it begins. */
  private coil({ to, back, wound, body, dead, from }: Pull): void {
    const { points, fell } = this, { bones } = body, at = (j: 'hips' | 'chest' | 'neck' | 'calfL' | 'calfR' | 'footL' | 'footR') => bones[j].getWorldPosition(V());
    const last = points[ALL - 1].copy(to).clone(), falls = dead < 0 ? 0 : over(dead, END.burns + 0.25, END.burns + 0.75);
    if (wound > 0.001) {
      const low = at('footL').add(at('footR')).multiplyScalar(0.5), knee = at('calfL').add(at('calfR')).multiplyScalar(0.5), spots: [number, THREE.Vector3][] = [[0.09, low], [0.55, knee], [1.0, at('hips')], [1.27, at('chest')], [1.58, at('neck')]];
      const middle = (h: number, out: THREE.Vector3) => { let i = 0; while (i < spots.length - 2 && h > spots[i + 1][0]) i++; return out.lerpVectors(spots[i][1], spots[i + 1][1], (h - spots[i][0]) / (spots[i + 1][0] - spots[i][0])); };
      // It comes in from the pump, and always from the same side.
      const come = Math.atan2(from.x - low.x, from.z - low.z) + 1.35, round = wound * 3.5 * Math.PI * 2;
      for (let i = 0; i < COIL; i++) {
        const u = i / (COIL - 1), share = lerp(1 - wound, 1, u) , [h, r] = wrap(share), a = come + u * round, v = points[LOOSE + i];
        middle(h, v);
        const wide = r * (1 + 0.04 * Math.sin(i * 0.9)), y = v.y + 0.035 * Math.sin(a * 1.0 + 0.6) + 0.02 * Math.sin(i * 0.5);
        v.x += Math.sin(a) * wide; v.z += Math.cos(a) * wide * 0.86; v.y = Math.max(0.03, y);
      }
      if (falls > 0) {
        if (!this.dropped) { this.dropped = true; for (let i = 0; i < COIL; i++) { const a = i * 0.36, r = 0.27 + 0.05 * Math.sin(i * 0.31) + 0.03 * Math.sin(i * 0.83); fell[i].set(low.x + Math.sin(a) * r + 0.09 * Math.sin(i * 0.13), 0.03 + 0.03 * Math.abs(Math.sin(i * 0.29)), low.z + Math.cos(a) * r + 0.10 * Math.cos(i * 0.17)); } }
        for (let i = 0; i < COIL; i++) points[LOOSE + i].lerp(fell[i], falls);
      }
    } else {
      // All of it still on the ground: these points only lead up to the nozzle.
      const home = V(from.x - to.x, 0, from.z - to.z).normalize(), sag = V(to.x, 0.04, to.z).addScaledVector(V(back.x, 0, back.z).normalize().addScaledVector(home, back.y > 0.5 ? 0.35 : 1).add(V(home.z, 0, -home.x).multiplyScalar(0.3)).normalize(), 0.72), drop = V().copy(to).addScaledVector(back, 0.42);
      for (let i = 0; i < COIL + LAST; i++) curve(points[LOOSE + i], sag, V().copy(sag).addScaledVector(home, -0.42), drop, last, i / (COIL + LAST - 1));
      return;
    }
    const first = points[LOOSE + COIL - 1], c0 = first.clone().lerp(last, 0.33), c1 = V().copy(last).addScaledVector(back, 0.16);
    if (falls > 0.5) c0.y = Math.max(0.05, Math.min(c0.y, 0.2));
    for (let i = 0; i < LAST; i++) curve(points[LOOSE + COIL + i], first, c0, c1, last, (i + 1) / LAST);
  }

  /** Lets it fall, drag and stretch. */
  private step(p: Pull, end: THREE.Vector3, h: number): void {
    const { points, was, torn, lies } = this, l0 = lies[0], link = this.long / (LOOSE - 1), age = torn ? p.dead - END.snap : -1;
    for (let i = 1; i < LOOSE; i++) {
      const v = points[i], w = was[i], x = v.x, y = v.y, z = v.z, low = v.y < 0.045, drag = low ? 0.86 : 0.992;
      v.x += (v.x - w.x) * drag; v.z += (v.z - w.z) * drag; v.y += (v.y - w.y) * 0.99 - 9.8 * h * h;
      // Fuel shoots out of the end that is still on the pump, and it lashes about.
      if (age >= 0 && age < 1.6 && i <= BREAK && i > BREAK - 12) { const k = ((i - BREAK + 12) / 12) ** 2 * (1 - age / 1.6); v.y += k * 0.0016 * (1 + shake(age * 9, 3)); v.x += k * 0.0026 * shake(age * 7, 4); v.z += k * 0.0026 * shake(age * 7, 5); }
      // The other half springs back to him, and comes to lie in slack bends.
      if (age >= 0 && i >= BREAK) {
        const j = LOOSE - 1 - i, near = (1 - j / (LOOSE - BREAK)) ** 2, k = 0.055 * smooth(age / 0.5), l = lies[j];
        v.x += (l.x + (end.x - l0.x) * near - v.x) * k; v.z += (l.z + (end.z - l0.z) * near - v.z) * k;
        if (age > 0.4) { w.x += (v.x - w.x) * 0.5; w.z += (v.z - w.z) * 0.5; }
      }
      w.set(x, y, z);
    }
    for (let n = 0; n < 14; n++) {
      points[0].copy(p.from); points[1].copy(p.from).addScaledVector(p.out, link * 0.9); points[LOOSE - 1].copy(end);
      for (let i = 0; i < LOOSE - 1; i++) {
        if (torn && i === BREAK - 1) continue;
        const a = points[i], b = points[i + 1], d = Math.max(1e-6, a.distanceTo(b));
        if (d <= link && !(d < link * 0.6)) continue;
        const k = ((d - link) / d) * 0.5, x = (b.x - a.x) * k, y = (b.y - a.y) * k, z = (b.z - a.z) * k;
        a.x += x; a.y += y; a.z += z; b.x -= x; b.y -= y; b.z -= z;
      }
      for (let i = 2; i < LOOSE - 1; i++) {
        const v = points[i];
        if (v.y < 0.03) v.y = 0.03;
        // Rubber does not fold: each point stays near the line between the two beside it.
        if (i < LOOSE - 2 && !(torn && Math.abs(i - BREAK) < 2)) { const a = points[i - 1], b = points[i + 1]; v.x += ((a.x + b.x) / 2 - v.x) * 0.06; v.z += ((a.z + b.z) / 2 - v.z) * 0.06; v.y += ((a.y + b.y) / 2 - v.y) * 0.06; }
        // It goes round the pump and not through it.
        const px = p.from.x - 0.32 * 1, dx = v.x - px, dz = v.z - (p.from.z - 0.33), wx = 0.62 - Math.abs(dx), wz = 0.36 - Math.abs(dz);
        if (v.y < 1.7 && wx > 0 && wz > 0) { if (wx < wz) v.x += Math.sign(dx) * wx; else v.z += Math.sign(dz) * wz; }
      }
    }
  }

  private tear(torn: boolean): void {
    this.torn = torn;
    const index = this.mesh.geometry.getIndex()!, a = (BREAK - 1) * ROUND * 6;
    for (let k = 0; k < ROUND; k++) { const p = (BREAK - 1) * ROUND + k, q = (BREAK - 1) * ROUND + ((k + 1) % ROUND), six = torn ? [0, 0, 0, 0, 0, 0] : [p, p + ROUND, q, q, p + ROUND, q + ROUND]; six.forEach((v, i) => index.setX(a + k * 6 + i, v)); }
    index.needsUpdate = true;
    if (torn) {
      const { points, lies } = this, home = Math.atan2(points[0].x - points[LOOSE].x, points[0].z - points[LOOSE].z), link = this.long / (LOOSE - 1);
      lies[0].copy(points[LOOSE]);
      for (let j = 1; j < lies.length; j++) { const a = home + 0.3 + 1.25 * Math.sin(j * 0.30 + 0.5) + 0.03 * j; lies[j].set(lies[j - 1].x + Math.sin(a) * link, 0.03, lies[j - 1].z + Math.cos(a) * link); }
    }
    if (torn) for (let i = BREAK - 6; i < BREAK + 6; i++) { const back = i < BREAK ? -1 : 1, k = (6 - Math.abs(i - BREAK)) / 6, w = this.was[i], v = this.points[i]; const way = V().subVectors(this.points[Math.min(LOOSE - 1, i + 1)], this.points[i - 1]).normalize(); w.copy(v).addScaledVector(way, -back * k * 0.05); w.y -= k * 0.03; }
  }

  private draw(): void {
    const { points } = this, g = this.mesh.geometry, at = g.getAttribute('position') as THREE.BufferAttribute, nor = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < ALL; i++) {
      const a = points[this.torn && i === BREAK ? i : Math.max(0, i - 1)], b = points[this.torn && i === BREAK - 1 ? i : Math.min(ALL - 1, i + 1)];
      way.subVectors(b, a);
      if (way.lengthSq() < 1e-10) way.set(0, 0, 1); else way.normalize();
      if (i === 0) side.set(1, 0, 0);
      side.addScaledVector(way, -side.dot(way));
      if (side.lengthSq() < 1e-6) side.set(way.y, way.z, way.x).addScaledVector(way, -(way.y * way.x + way.z * way.y + way.x * way.z));
      side.normalize(); up.crossVectors(way, side);
      const p = points[i], thick = THICK * this.fat[i];
      for (let k = 0; k < ROUND; k++) {
        const c = Math.cos((k / ROUND) * Math.PI * 2), s = Math.sin((k / ROUND) * Math.PI * 2), x = side.x * c + up.x * s, y = side.y * c + up.y * s, z = side.z * c + up.z * s;
        at.setXYZ(i * ROUND + k, p.x + x * thick, p.y + y * thick, p.z + z * thick); nor.setXYZ(i * ROUND + k, x, y, z);
      }
    }
    at.needsUpdate = nor.needsUpdate = true;
  }

  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
const way = V(), side = V(1, 0, 0), up = V();

function wrap(share: number): [number, number] {
  let i = 0;
  while (i < WRAPS.length - 2 && share > WRAPS[i + 1][0]) i++;
  const [s0, h0, r0] = WRAPS[i], [s1, h1, r1] = WRAPS[i + 1], k = clamp((share - s0) / (s1 - s0), 0, 1);
  return [lerp(h0, h1, k), lerp(r0, r1, k)];
}
function curve(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number): void {
  const u = 1 - t;
  out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
}

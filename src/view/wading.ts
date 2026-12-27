import * as THREE from 'three';
import type { Person } from '../assets/people';
import { clamp, lerp } from '../sim/math';
import { armTo, chestOf, head, spine } from './motion';

/** What the player does in the Rat King's chamber. Every pose goes on top of the usual one, which has the gun in both hands, unless it says otherwise. */
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const over = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), elbow = new THREE.Vector3();
type J = Parameters<Person['turn']>[0];
const SIDES = [['L', 1], ['R', -1]] as const;

/** Turns a joint toward `x`, `y`, `z`, measured from a standing body, by the share `k`. */
function mix(p: Person, j: J, k: number, x: number, y = 0, z = 0): void {
  const bone = p.bones[j];
  q2.copy(bone.quaternion);
  p.turn(j, q1.setFromEuler(e1.set(x, y, z)));
  bone.quaternion.slerp(q2, 1 - clamp(k, 0, 1));
}
/** Sinks the hips by `down` metres and folds the legs under them. */
function sink(p: Person, down: number): void { p.bones.hips.position.y -= down; }

/**
 * From one slab to the next, with `t` from 0 to 1: one step into it, off the edge with a knee up, a long stride through the air, and down with bent
 * knees. The body faces where it goes, and the root is moved by whoever calls: this only bends the body and tips it a little.
 */
export function leapOver(root: THREE.Object3D, p: Person, t: number): void {
  const k = clamp(t, 0, 1), crouch = over(k, 0, 0.1) * (1 - over(k, 0.1, 0.24)), air = over(k, 0.08, 0.26) * (1 - over(k, 0.8, 0.94)), land = over(k, 0.84, 0.95) * (1 - over(k, 0.95, 1.0) * 0.55), swap = over(k, 0.3, 0.85);
  const all = Math.max(crouch, air, land);
  root.rotation.order = 'YXZ';
  root.rotation.x = 0.16 * crouch + lerp(0.20, -0.10, swap) * air + 0.2 * land;
  sink(p, 0.20 * crouch + 0.26 * land);
  for (const [S, m] of SIDES) {
    // The left knee drives up and reaches out, the right leg trails and follows through.
    const first = m > 0, thigh = lerp(first ? -1.25 : 0.7, first ? -0.95 : -0.55, swap), calf = lerp(first ? 1.35 : 0.85, first ? 0.25 : 1.05, swap);
    mix(p, `thigh${S}`, all, thigh * air - 0.75 * crouch - (first ? 1.05 : 0.65) * land, 0, m * (0.06 + 0.06 * land));
    mix(p, `calf${S}`, all, calf * air + 1.35 * crouch + (first ? 1.45 : 1.55) * land);
    mix(p, `foot${S}`, all, 0.4 * air - 0.5 * crouch - 0.45 * land);
  }
  root.updateMatrixWorld(true);
}

const strides = new WeakMap<Person, number>();
/**
 * Pushing through water `depth` metres deep. `speed` in metres a second, `way` the direction of travel measured from where the body faces.
 * Every step is slow and hauled up high, and the whole body leans and rolls with it.
 */
export function wade(root: THREE.Object3D, p: Person, dt: number, depth: number, speed: number, way: number): void {
  const k = over(depth, 0.1, 0.5), going = clamp(speed / 1.2, 0, 1) * k, deep = over(depth, 0.4, 0.85);
  if (k <= 0) return;
  const step = ((strides.get(p) ?? 0) + (speed * dt) / 1.15) % 1, wave = step * Math.PI * 2, back = Math.abs(way) > Math.PI / 2 + 0.1, side = clamp(Math.atan(Math.tan(way)), -1, 1) * 0.6;
  strides.set(p, step);
  root.rotation.order = 'YXZ';
  root.rotation.x += going * (0.10 + 0.08 * deep) * Math.cos(way); root.rotation.z += going * (Math.sin(wave) * 0.06 - 0.12 * Math.sin(way));
  p.bones.hips.position.y += going * (Math.abs(Math.sin(wave)) * 0.04 - 0.05);
  for (const [S, m] of SIDES) {
    const w = wave * (back ? -1 : 1) + (m > 0 ? 0 : Math.PI), lift = Math.max(0, Math.sin(w)), swing = Math.cos(w);
    mix(p, `thigh${S}`, going, 0.38 * swing - 0.75 * lift, side, m * 0.09); mix(p, `calf${S}`, going, 0.15 + 1.15 * lift); mix(p, `foot${S}`, going, 0.25 * lift);
  }
  root.updateMatrixWorld(true);
}

/**
 * A tail round the waist hauls the body away. Heels dug in, leaning against it, jerked about, while the arms go on aiming.
 * `toward` is the heading of the pull in the world, `struggle` 0 to 1 how close it is to coming off.
 */
export function held(root: THREE.Object3D, p: Person, toward: number, struggle: number, time: number): void {
  const rel = toward - root.rotation.y, c = Math.cos(rel), s = Math.sin(rel), tug = Math.max(0, Math.sin(time * 5.2)) ** 2, shake = Math.sin(time * 33) * (0.012 + 0.03 * struggle), lean = 0.26 - 0.14 * tug;
  root.rotation.order = 'YXZ';
  root.rotation.x += -lean * c + shake; root.rotation.z += lean * s + shake * 0.7;
  sink(p, 0.13 + 0.03 * tug);
  for (const [S, m] of SIDES) {
    // One leg out toward the pull, the other bent under him, sliding.
    const lead = m * s >= 0 ? 1 : 0, scrape = Math.sin(time * 5.2 + m) * 0.08, out = lead ? 0.62 : 0.18;
    mix(p, `thigh${S}`, 1, -out * c - (lead ? 0.1 : 0.35) + scrape, 0, out * s * 0.8 + m * 0.12);
    mix(p, `calf${S}`, 1, (lead ? 0.35 : 0.95) - scrape); mix(p, `foot${S}`, 1, lead ? -0.35 : -0.25);
  }
  root.updateMatrixWorld(true);
}

/** Metres between two rungs, and metres from the ladder to the middle of the body. */
export const RUNG = 0.32, OFF_LADDER = 0.36;
/**
 * Up a ladder, hand over hand, `climbed` metres from the floor. The body faces the ladder, which stands OFF_LADDER in front of the root. Both hands are
 * empty, so hide the gun. This lifts the root. The first metres are quick, as one who wants to get out.
 */
export function climbLadder(root: THREE.Object3D, p: Person, climbed: number): void {
  const cycle = climbed / (RUNG * 4), size = root.scale.y, start = over(climbed, 0, 0.35);
  root.position.y += climbed;
  root.rotation.order = 'YXZ'; root.rotation.x = 0; root.rotation.z = Math.sin(cycle * Math.PI * 2) * 0.05;
  p.bones.hips.position.copy(p.at.hips); p.bones.hips.position.z -= 0.06; p.bones.hips.position.x += Math.sin(cycle * Math.PI * 2) * 0.03;
  p.turn('hips', q1.setFromEuler(e1.set(0.1, Math.sin(cycle * Math.PI * 2) * 0.12, 0)));
  spine(p, 0.05, -Math.sin(cycle * Math.PI * 2) * 0.16, 0); head(p, -0.55, 0, 0);
  root.updateMatrixWorld(true); chestOf(p);
  for (const [S, m] of SIDES) {
    // A hand or foot rests on its rung while the body rises past it, then goes up two rungs at once. Hand and foot of opposite sides go together.
    const part = (shift: number) => { const f = (((cycle + shift) % 1) + 1) % 1, hold = 0.68, up = over(f, hold, 1); return { drop: f < hold ? f / hold : 1 - up, off: Math.sin(clamp((f - hold) / (1 - hold), 0, 1) * Math.PI) }; };
    const hand = part(m > 0 ? 0 : 0.5), foot = part(m > 0 ? 0.5 : 0), far = OFF_LADDER / size;
    at.set(m * 0.17, lerp(1.98, 1.22, hand.drop) / 1, far - 0.03 - hand.off * 0.1);
    armTo(p, S, at, elbow.set(m * 0.7, -0.7, -0.35), q1.setFromEuler(e1.set(-1.25, 0, 0)), lerp(1.5, 0.5, hand.off));
    const bent = lerp(1, 0.12, foot.drop) * start;
    p.turn(`thigh${S}`, q1.setFromEuler(e1.set(-0.32 - bent * 1.15, 0, m * (0.07 + bent * 0.14)))); p.turn(`calf${S}`, q1.setFromEuler(e1.set(0.42 + bent * 1.15 + foot.off * 0.25, 0, 0))); p.turn(`foot${S}`, q1.setFromEuler(e1.set(-0.05 - bent * 0.1, 0, 0)));
  }
  root.updateMatrixWorld(true);
}

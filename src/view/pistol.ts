import * as THREE from 'three';
import { MAGAZINE, type Magazine, MAGAZINES } from '../assets/guns';
import type { WeaponId } from '../data/weapons';
import type { Effects } from './effects';
import type { FingerPose } from '../assets/fingers';
import { handAt, HOLDS, type Hold } from './holds';

/**
 * How the player draws, fires and reloads the pistol. All of it is after six seconds of a man on a shooting range, read off
 * frame by frame: the draw takes him 0.6 seconds from the grip on, out of the waistband where the hero has a holster, and the reload 1.55 from the last shot to straight arms. Here both run
 * from 0 to 1, so the reload takes as long as the rules say.
 */
export const DRAW_SECONDS = 0.55;
/** A shot in the middle of a draw finds the gun nearly up. */
const UP = 0.92;
/** When in a reload the old magazine drops, the hand has the new one, that one is home, and the slide goes forward. */
export const RELOAD_AT = { drops: 0.15, takes: 0.3, home: 0.535, shuts: 0.77 };
/** A reload that is cut short goes on from here, in this many seconds. */
const REST_FROM = 0.8, REST_SECONDS = 0.22;

type V3 = [number, number, number];
/** The gun, from where it is held at the end of straight arms or, if it is `on` the body, from the feet. Turned down, to the left and over to the right. */
interface GunKey { t: number; on?: boolean; at: V3; turn: V3 }
/** A hand, measured from the gun or, if it is `on` the body, from the feet. */
export interface HandKey { t: number; on?: boolean; hand: Hold }

const DRAWN: GunKey[] = [
  // In the holster on the right hip until the hand has closed, then straight up out of it, and level in front of the chest where the hands meet.
  { t: 0, on: true, at: [-0.205, 1.04, 0], turn: [1.35, 0, 0] }, { t: 0.24, on: true, at: [-0.205, 1.04, 0], turn: [1.35, 0, 0] },
  { t: 0.4, on: true, at: [-0.215, 1.18, 0.1], turn: [1.1, 0, 0] }, { t: 0.54, on: true, at: [-0.15, 1.29, 0.3], turn: [0.4, 0.12, 0] },
  { t: 0.68, on: true, at: [-0.04, 1.37, 0.4], turn: [0.05, 0.05, 0] }, { t: 0.82, at: [-0.005, -0.045, -0.12], turn: [-0.06, 0, 0] }, { t: 1, at: [0, 0, 0], turn: [0, 0, 0] },
];
const LOADED: GunKey[] = [
  // Back from straight arms with the muzzle up and the well turned toward the left hand, down in front of the chest, and out again.
  { t: 0, at: [0, 0, 0], turn: [0, 0, 0] }, { t: 0.05, at: [-0.02, 0, -0.08], turn: [-0.24, 0, 0.06] }, { t: 0.1, at: [-0.05, -0.03, -0.16], turn: [-0.42, 0.05, 0.16] },
  { t: 0.18, at: [-0.07, -0.07, -0.22], turn: [-0.5, 0.1, 0.34] }, { t: 0.32, at: [-0.075, -0.11, -0.24], turn: [-0.47, 0.14, 0.48] }, { t: 0.52, at: [-0.065, -0.15, -0.24], turn: [-0.44, 0.14, 0.5] },
  { t: 0.56, at: [-0.065, -0.135, -0.24], turn: [-0.47, 0.14, 0.5] }, { t: 0.66, at: [-0.06, -0.15, -0.24], turn: [-0.42, 0.12, 0.44] }, { t: 0.74, at: [-0.05, -0.15, -0.235], turn: [-0.32, 0.08, 0.3] },
  { t: 0.81, at: [-0.03, -0.12, -0.21], turn: [-0.12, 0.02, 0.08] }, { t: 0.9, at: [-0.01, -0.05, -0.12], turn: [-0.05, 0, 0] }, { t: 1, at: [0, 0, 0], turn: [0, 0, 0] },
];

const HELD = HOLDS.pistol;
export const OPEN: FingerPose = [[0.35, 0.05, 0.1, 0.1], [0.12, 0.12, 0.15, 0.1], [0.02, 0.15, 0.18, 0.12], [-0.06, 0.2, 0.2, 0.15], [-0.15, 0.25, 0.25, 0.15]];
/** With the thumb out of the way beside the hand. */
export const FLAT: FingerPose = [[-0.35, -0.1, 0, 0], ...OPEN.slice(1)];
/** Round a magazine, with the index finger along the front of it. */
export const PINCH: FingerPose = [[0.1, 0.35, 0.25, 0.15], [0.05, 0.3, 0.2, 0.1], [0, 0.65, 0.6, 0.3], [-0.05, 0.75, 0.7, 0.4], [-0.1, 0.8, 0.8, 0.4]];
export const moved = (h: Hold, x: number, y: number, z: number, fingers = h.fingers): Hold => ({ wrist: h.wrist.clone().add(new THREE.Vector3(x, y, z)), turn: h.turn, fingers });
/** The hand with a magazine that is all the way in: its bottom in the palm, the fingers up the left side and the front. */
const SEATS = handAt('L', [0.062, -0.176, -0.052], [-0.2, 0.62, 0.72], [-0.85, 0.35, -0.38], PINCH);
/** The flat hand under it. */
const PUSHES = handAt('L', [0.05, -0.18, -0.06], [-0.35, 0.12, 0.9], [-0.15, 1, 0.1], FLAT);
const down = (h: Hold, far: number) => moved(h, 0, -MAGAZINE.up.y * far, -MAGAZINE.up.z * far);

const LEFT_DRAWS: HandKey[] = [
  { t: 0, on: true, hand: handAt('L', [0.2, 1.2, 0.3], [-0.6, 0.1, 0.6], [-0.6, 0, -0.8], OPEN) },
  // Flat in front of the belly, out of the way of the muzzle.
  { t: 0.24, on: true, hand: handAt('L', [0.15, 1.24, 0.3], [-1, 0.12, 0.1], [0, 0, -1], OPEN) }, { t: 0.45, on: true, hand: handAt('L', [0.14, 1.27, 0.32], [-0.9, 0.1, 0.4], [-0.3, 0, -1], OPEN) },
  { t: 0.6, hand: moved(HELD.L, 0.075, -0.03, -0.01, OPEN) }, { t: 0.72, hand: HELD.L },
];
const RIGHT_DRAWS: HandKey[] = [
  { t: 0, on: true, hand: handAt('R', [-0.27, 1.24, 0.2], [0.1, -0.8, 0.5], [1, 0, 0], OPEN) }, { t: 0.18, hand: moved(HELD.R, -0.02, 0, -0.03, OPEN) }, { t: 0.24, hand: HELD.R },
];
const LEFT_LOADS: HandKey[] = [
  { t: 0, hand: HELD.L }, { t: 0.02, hand: HELD.L }, { t: 0.08, hand: moved(HELD.L, 0.1, -0.04, -0.02, OPEN) },
  // To the belt, for the magazine beside where the gun was.
  { t: 0.2, on: true, hand: handAt('L', [0.15, 1.17, 0.27], [-0.35, -1, -0.05], [-0.35, 0, -1], OPEN) }, { t: RELOAD_AT.takes, on: true, hand: handAt('L', [0.13, 1.14, 0.25], [-0.35, -1, -0.05], [-0.35, 0, -1], PINCH) },
  { t: 0.45, hand: down(SEATS, 0.15) }, { t: RELOAD_AT.home, hand: SEATS }, { t: 0.58, hand: PUSHES }, { t: 0.65, hand: down(PUSHES, 0.012) },
  { t: 0.69, hand: moved(HELD.L, 0.1, -0.09, -0.01, FLAT) }, { t: 0.74, hand: moved(HELD.L, 0.07, -0.04, -0.01, OPEN) }, { t: 0.81, hand: HELD.L },
];

const smooth = (k: number) => k * k * (3 - 2 * k);
/** The two keys that `t` lies between, and how far from one to the other. */
function between<K extends { t: number }>(keys: readonly K[], t: number): [K, K, number] {
  const i = keys.findIndex((k) => k.t > t);
  if (i < 0) return [keys.at(-1)!, keys.at(-1)!, 0];
  if (!i) return [keys[0], keys[0], 0];
  return [keys[i - 1], keys[i], (t - keys[i - 1].t) / (keys[i].t - keys[i - 1].t)];
}
/** A curve through the keys that does not stop at each of them, so the gun moves in one sweep. */
function sweep(keys: readonly GunKey[], t: number, ready: THREE.Vector3): { at: V3; turn: V3 } {
  const i = Math.max(0, keys.findIndex((k) => k.t > t) < 0 ? keys.length - 2 : keys.findIndex((k) => k.t > t) - 1), k = Math.min(1, Math.max(0, (t - keys[i].t) / (keys[i + 1].t - keys[i].t))), long = keys[i + 1].t - keys[i].t;
  const value = (n: number, a: number) => (a < 3 ? keys[n].at[a] + (keys[n].on ? 0 : ready.getComponent(a)) : keys[n].turn[a - 3]);
  // The slope at a key is that of its neighbours, and none at a turning point, which keeps the curve from overshooting.
  const slope = (n: number, a: number) => {
    if (n === 0 || n === keys.length - 1) return 0;
    const l = (value(n, a) - value(n - 1, a)) / (keys[n].t - keys[n - 1].t), r = (value(n + 1, a) - value(n, a)) / (keys[n + 1].t - keys[n].t);
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
  };
  const out = [0, 1, 2, 3, 4, 5].map((a) => {
    const k2 = k * k, k3 = k2 * k;
    return (2 * k3 - 3 * k2 + 1) * value(i, a) + (k3 - 2 * k2 + k) * long * slope(i, a) + (3 * k2 - 2 * k3) * value(i + 1, a) + (k3 - k2) * long * slope(i + 1, a);
  });
  return { at: [out[0], out[1], out[2]], turn: [out[3], out[4], out[5]] };
}

export const span = (a: number, b: number, t: number) => smooth(Math.min(1, Math.max(0, (t - a) / (b - a))));
/** How far a shot throws the muzzle up, `since` seconds after it: at its highest after a twentieth of a second, and back on the target soon after. */
export const flip = (since: number): number => (since < 0 ? 0 : span(0, 0.045, since) * (1 - span(0.06, 0.19, since)));

/** What the hands do right now. Null while both simply hold the gun. */
export interface Handling { /** Puts a hand where it belongs, in the space of the root. The gun has to be in place. */ hand(side: 'L' | 'R', gun: THREE.Matrix4, out: Hold): boolean; /** Radians the head bows to look at the gun. */ nod: number; /** How far the trigger finger lies straight along the frame. */ safe: number; /** How far the right hand is at the holster. */ hip: number; /** How far the cheek lies on the stock. */ cheek: number; /** How far the left hand is at the belt. */ belt: number }

/** Moves one gun and the hands on it. */
export interface GunDrill extends Handling {
  /** He takes the gun in hand. */ draw(): void;
  shot(): void;
  /** Moves on. `reload` is how far a reload is, or null, and `open` whether the gun is empty. True in the moment the old magazine falls out. */
  update(dt: number, reload: number | null, open: boolean): boolean;
  slide(back: number, travel: number): number;
  /** Puts the gun where it is now. `ready` is where it is held to fire. */ place(gun: THREE.Object3D, ready: THREE.Vector3, kick?: number): void;
  /** Shows the magazine or the shell in the left hand. Call once the hands are in place. */ carry(magazine: Magazine | undefined, gun: THREE.Object3D, wrist: THREE.Matrix4): void;
}

const g = new THREE.Quaternion(), a1 = new THREE.Vector3(), q1 = new THREE.Quaternion();
/** Puts a hand where its keys have it at `t`. */
export function along(keys: readonly HandKey[], t: number, gun: THREE.Matrix4, out: Hold): void {
  const [a, b, k0] = between(keys, t), k = smooth(k0);
  g.setFromRotationMatrix(gun);
  out.wrist.copy(a.hand.wrist); out.turn.copy(a.hand.turn); a1.copy(b.hand.wrist); q1.copy(b.hand.turn);
  if (!a.on) { out.wrist.applyMatrix4(gun); out.turn.premultiply(g); }
  if (!b.on) { a1.applyMatrix4(gun); q1.premultiply(g); }
  out.wrist.lerp(a1, k); out.turn.slerp(q1, k);
  out.fingers = a.hand.fingers.map((f, i) => f.map((v, j) => v + (b.hand.fingers[i][j] - v) * k) as unknown as FingerPose[number]);
}

export class PistolDrill implements GunDrill {
  private drawn = 1; private loaded = 1; private since = 9; private wasOpen = false; private dropped = true;
  nod = 0; safe = 0; hip = 0; cheek = 0; belt = 0;

  /** The gun is still in the belt. */
  draw(): void { this.drawn = 0; this.loaded = 1; }
  /** It does not wait for the end of the movement, because the rules let the player fire at once. */
  shot(): void { this.drawn = Math.max(this.drawn, UP); this.loaded = 1; this.since = 0; }
  /** Moves on. `reload` is how far a reload is, or null, and `open` whether the slide stands open. True in the moment the old magazine falls out. */
  update(dt: number, reload: number | null, open: boolean): boolean {
    this.since += dt;
    this.drawn = Math.min(1, this.drawn + dt / DRAW_SECONDS);
    if (reload !== null) {
      if (reload < this.loaded) { this.dropped = false; this.wasOpen = open; }
      this.loaded = reload; this.drawn = 1;
    } else if (this.loaded < 1) {
      // Cut short before the magazine fell, so it stays in.
      this.dropped = true;
      this.loaded = Math.min(1, Math.max(this.loaded, REST_FROM) + (dt / REST_SECONDS) * (1 - REST_FROM));
    }
    const { loaded: l, drawn: d } = this;
    this.nod = 0.3 * span(0.06, 0.24, l) * (1 - span(0.68, 0.86, l));
    this.safe = Math.max(span(0.03, 0.12, l) * (1 - span(0.88, 0.98, l)), 1 - span(0.8, 0.97, d));
    this.hip = 1 - span(0.42, 0.68, d);
    if (this.dropped || l < RELOAD_AT.drops) return false;
    this.dropped = true;
    return l < 1;
  }
  get busy(): boolean { return this.drawn < 1 || this.loaded < 1; }
  /** Metres the slide is back. An empty gun stays open until the new magazine is in. */
  slide(back: number, travel: number): number { return this.loaded < 1 ? (this.wasOpen ? travel * (1 - span(RELOAD_AT.shuts, RELOAD_AT.shuts + 0.035, this.loaded)) : 0) : back; }

  /** Puts the gun where it is now. `ready` is where straight arms hold it. */
  place(gun: THREE.Object3D, ready: THREE.Vector3): void {
    const { at, turn } = this.loaded < 1 ? sweep(LOADED, this.loaded, ready) : sweep(DRAWN, this.drawn, ready), up = flip(this.since);
    // Straight arms take the blow: the gun comes back a little and tips up in the hands.
    gun.position.set(at[0], at[1] + up * 0.012, at[2] - up * 0.026);
    gun.rotation.set(turn[0] - up * 0.15, turn[1], turn[2], 'YXZ');
  }

  hand(side: 'L' | 'R', gun: THREE.Matrix4, out: Hold): boolean {
    const keys = this.loaded < 1 ? (side === 'L' ? LEFT_LOADS : null) : this.drawn < 1 ? (side === 'L' ? LEFT_DRAWS : RIGHT_DRAWS) : null;
    if (!keys) return false;
    along(keys, this.loaded < 1 ? this.loaded : this.drawn, gun, out);
    return true;
  }

  /** Shows the magazine in the gun or in the left hand. Call once the hands are in place. */
  carry(magazine: Magazine | undefined, gun: THREE.Object3D, wrist: THREE.Matrix4): void {
    if (!magazine) return;
    const { loaded: l } = this, inHand = l >= RELOAD_AT.takes - 0.03 && l < RELOAD_AT.home;
    magazine.foot.visible = l < RELOAD_AT.drops || l >= RELOAD_AT.home;
    magazine.spare.visible = inHand;
    if (inHand) holdMagazine(magazine, gun, wrist, SEATS);
  }
}

/** Puts the spare magazine in the left hand. `seats` is how the hand has it when it is all the way in the gun. */
export function holdMagazine(magazine: Magazine, gun: THREE.Object3D, wrist: THREE.Matrix4, seats: Hold): void {
  gun.updateMatrix();
  const m = magazine.spare.matrix.compose(seats.wrist, seats.turn, ONE).invert();
  m.premultiply(wrist).premultiply(back.copy(gun.matrix).invert()).decompose(magazine.spare.position, magazine.spare.quaternion, magazine.spare.scale);
}

/** Lets the empty magazine fall out of the gun in `hand`. */
export function dropMagazine(effects: Effects, hand: THREE.Object3D, heading: number, vx = 0, vz = 0, id: WeaponId = 'pistol'): void {
  hand.updateWorldMatrix(true, false);
  if (id === 'rifle' || id === 'smg') { const { middle, way: up } = MAGAZINES[id]; effects.unload(middle.clone().applyMatrix4(hand.matrixWorld), up.clone().negate().transformDirection(hand.matrixWorld), heading, vx, vz, `${id}Magazine`); return; }
  const way = MAGAZINE.up.clone().negate().transformDirection(hand.matrixWorld);
  effects.unload(MAGAZINE.at.clone().addScaledVector(MAGAZINE.up, 0.03).applyMatrix4(hand.matrixWorld), way, heading, vx, vz);
}
const ONE = new THREE.Vector3(1, 1, 1), back = new THREE.Matrix4();

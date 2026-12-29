import * as THREE from 'three';
import type { FingerPose } from '../assets/fingers';
import type { Magazine } from '../assets/guns';
import { handAt, HOLDS, type Hold } from './holds';
import { Readiness } from './longgun';
import { along, type GunDrill, type HandKey, holdMagazine, moved, OPEN, span } from './pistol';

/**
 * How the player carries, raises, fires and loads the shotgun, after four photos of Brandon and thirty seconds of a man on a shooting range.
 * While he does not shoot, the gun lies level at the lower chest with the stock under the right arm. To fire, it comes up into the shoulder. Loading, it stays
 * there: the left hand takes shells from the belt and pushes them in from below one after another, palm up.
 */
/** Where the gun is carried, from where it is held to fire. */
export const CARRIED = new THREE.Vector3(-0.05, -0.2, -0.13);
const TAKE_SECONDS = 0.45, BACK_SECONDS = 0.24;
/** When in the loading of each shell it is pushed home. The hand has the first one from the belt this early. */
export const PUSHED_AT = 0.62;
const TAKEN_AT = 0.27;

const PALM_UP: FingerPose = [[-0.1, 0.25, 0.3, 0.2], [0.03, -0.12, 0.3, 0.3], [0, 0.1, 0.35, 0.2], [-0.05, 0.5, 0.45, 0.3], [-0.1, 0.65, 0.55, 0.35]];
/** The hand when the shell is all the way in. */
const SEATS = handAt('L', [0.055, -0.105, 0.085], [-0.42, 0.45, 0.79], [-0.25, 0.9, -0.5], PALM_UP);
const BELOW = moved(SEATS, 0.02, -0.075, -0.035), HELD = HOLDS.shotgun.L;
const BELT: HandKey = { t: 0, on: true, hand: handAt('L', [0.2, 1.06, 0.27], [-0.25, -0.6, 0.75], [-0.75, -0.2, -0.6], PALM_UP) };
const FIRST: HandKey[] = [
  { t: 0, hand: HELD }, { t: 0.08, hand: moved(HELD, 0.05, -0.06, -0.04, OPEN) }, { ...BELT, t: TAKEN_AT - 0.03 }, { ...BELT, t: TAKEN_AT + 0.03 },
  { t: 0.47, hand: BELOW }, { t: PUSHED_AT, hand: SEATS }, { t: 0.72, hand: SEATS }, { t: 1, hand: BELOW },
];
/** He has more shells in the hand. */
const NEXT: HandKey[] = [{ t: 0, hand: BELOW }, { t: 0.2, hand: BELOW }, { t: PUSHED_AT, hand: SEATS }, { t: 0.72, hand: SEATS }, { t: 1, hand: BELOW }];

const inverse = new THREE.Matrix4(), q = new THREE.Quaternion();
export class ShotgunDrill implements GunDrill {
  private readonly ready = new Readiness(0.24, 0.5, 1.2); private taken = 1; private loaded: number | null = null; private first = true; private back = 1; private hurry = 1;
  /** Where the left hand was last while loading, measured from the gun. */
  private readonly last: Hold = { wrist: HELD.wrist.clone(), turn: HELD.turn.clone(), fingers: HELD.fingers };
  nod = 0; safe = 1; hip = 0; cheek = 0; belt = 0;

  draw(): void { this.taken = 0; this.ready.rest(); this.loaded = null; this.back = 1; }
  shot(): void { this.taken = 1; this.ready.shot(); if (this.loaded !== null) this.back = 0; this.loaded = null; this.hurry = 2.4; }
  update(dt: number, reload: number | null): boolean {
    this.taken = Math.min(1, this.taken + dt / TAKE_SECONDS);
    if (reload !== null) {
      if (this.loaded === null) this.first = true; else if (reload < this.loaded) this.first = false;
      this.loaded = reload; this.taken = 1; this.hurry = 1; this.ready.keep();
    } else {
      if (this.loaded !== null) { this.loaded = null; this.back = 0; }
      this.back = Math.min(1, this.back + (dt / BACK_SECONDS) * this.hurry);
    }
    this.ready.update(dt);
    this.belt = this.first && this.loaded !== null ? span(0.08, 0.22, this.loaded) * (1 - span(0.3, 0.45, this.loaded)) : 0;
    this.cheek = this.ready.up; this.safe = this.loaded !== null ? 1 : 1 - span(0.7, 1, this.ready.up);
    return false;
  }
  get busy(): boolean { return this.taken < 1 || this.loaded !== null || this.back < 1; }
  /** How far the gun is up, 0 to 1. */
  get up(): number { return this.ready.up; }
  slide(back: number): number { return back; }

  place(gun: THREE.Object3D, ready: THREE.Vector3, kick = 0): void {
    const { up } = this.ready, low = 1 - up, fresh = 1 - span(0, 1, this.taken), loads = this.loaded !== null ? 1 : 1 - span(0, 1, this.back);
    gun.position.copy(ready).addScaledVector(CARRIED, low);
    // Out in front of the chest on the way, so that the stock passes the arm.
    gun.position.z += 0.16 * low * up; gun.position.y -= 0.08 * fresh;
    gun.rotation.set(0.14 * low * up - 0.09 * kick + 0.5 * fresh, 0, 0.1 * loads, 'YXZ');
  }

  hand(side: 'L' | 'R', gun: THREE.Matrix4, out: Hold): boolean {
    if (side === 'R' || (this.loaded === null && this.back >= 1)) return false;
    const { last } = this;
    if (this.loaded !== null) {
      along(this.first ? FIRST : NEXT, this.loaded, gun, out);
      last.wrist.copy(out.wrist).applyMatrix4(inverse.copy(gun).invert()); last.turn.copy(out.turn).premultiply(q.setFromRotationMatrix(inverse)); last.fingers = out.fingers;
      return true;
    }
    along([{ t: 0, hand: last }, { t: 1, hand: HELD }], this.back, gun, out);
    return true;
  }

  /** Shows a shell in the left hand until it is in the gun. Call once the hands are in place. */
  carry(shell: Magazine | undefined, gun: THREE.Object3D, wrist: THREE.Matrix4): void {
    if (!shell) return;
    const { loaded: l } = this;
    shell.spare.visible = l !== null && l < PUSHED_AT && (!this.first || l > TAKEN_AT);
    if (shell.spare.visible) holdMagazine(shell, gun, wrist, SEATS);
  }
}

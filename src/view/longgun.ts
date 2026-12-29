import * as THREE from 'three';
import { type Magazine, MAGAZINES } from '../assets/guns';
import { handAt, HOLDS, type Hold } from './holds';
import { along, FLAT, type GunDrill, type HandKey, holdMagazine, moved, OPEN, PINCH, span } from './pistol';

/**
 * How the player carries, raises, fires and reloads the rifle and the SMG, after Brandon's photos and a film of a marine who fires, reloads and
 * fires again. The stock never leaves the shoulder: when he does not shoot, the muzzle points about 20 degrees down, he is on the target
 * a third of a second after he decides to, and he reloads with the gun up. That takes him 1.85 seconds, and here it runs from 0 to 1.
 */
export type LongGun = 'rifle' | 'smg';
export const LOWERED = 0.38;
const RAISE_SECONDS = 0.3, LOWER_SECONDS = 0.55;
/** Seconds the gun stays up after a shot or a reload. */
export const STAYS_UP = 1.1;
/** Whether a gun is up to fire or down to walk with. */
export class Readiness {
  private low = 1; private hot = 0; private rush = false;
  constructor(private readonly raise = RAISE_SECONDS, private readonly lower = LOWER_SECONDS, private readonly stays = STAYS_UP) {}
  /** 0 down, 1 on the target. */
  get up(): number { return span(0, 1, 1 - this.low); }
  rest(): void { this.low = 1; this.hot = 0; }
  /** The rules let the player fire at once, so most of the way is behind him at once. */
  shot(): void { this.low = Math.min(this.low, 0.25); this.hot = this.stays; this.rush = true; }
  /** Stays up, or comes up in its own time. */
  keep(): void { this.hot = this.stays; }
  update(dt: number): void {
    this.hot = Math.max(0, this.hot - dt);
    this.low = this.hot > 0 ? Math.max(0, this.low - dt / (this.rush ? 0.2 : this.raise)) : Math.min(1, this.low + dt / this.lower);
    if (this.low === 0) this.rush = false;
  }
}
/** Taking the gun in hand starts with the muzzle this much further down. */
const TAKE_SECONDS = 0.45, TAKEN = 0.75;
/** When in a reload the hand has the new magazine, the old one drops, the new one is home, and the hand slaps the bolt loose. */
export const LOAD_AT = { takes: 0.2, drops: 0.37, home: 0.7, slaps: 0.81 };
const REST_FROM = 0.86, REST_SECONDS = 0.22;

/** The middle of the stock's end, which stays where it is while the gun turns. */
export const BUTT: Record<LongGun, THREE.Vector3> = { rifle: new THREE.Vector3(0, 0.05, -0.35), smg: new THREE.Vector3(0, 0.065, -0.33) };

interface Loading { /** The left hand with the magazine all the way in. */ seats: Hold; /** Where the open hand hits the bolt loose. */ slaps: Hold }
const LOADING: Record<LongGun, Loading> = {
  rifle: { seats: handAt('L', [0.07, -0.125, 0.1], [-0.35, 0.45, 0.82], [-0.85, 0.3, -0.45], PINCH), slaps: handAt('L', [0.095, 0.02, 0.0], [-0.12, 0.62, 0.77], [-1, 0, -0.2], FLAT) },
  smg: { seats: handAt('L', [0.07, -0.13, 0.11], [-0.38, 0.05, 0.92], [-0.85, 0.3, -0.45], PINCH), slaps: handAt('L', [0.095, 0.05, 0.12], [-0.15, 0.5, 0.85], [-1, 0, -0.2], FLAT) },
};
const seated = (id: LongGun, down: number, aside = 0): Hold => { const { way } = MAGAZINES[id]; return moved(LOADING[id].seats, aside - way.x * down, -way.y * down, -way.z * down); };

function keysOf(id: LongGun): HandKey[] {
  const held = HOLDS[id].L, slaps = LOADING[id].slaps;
  return [
    // Down from under the handguard, to the belt, and up with the new magazine beside the old one.
    { t: 0, hand: held }, { t: 0.02, hand: held }, { t: 0.07, hand: moved(held, 0.05, -0.07, -0.02, OPEN) },
    { t: 0.16, on: true, hand: handAt('L', [0.2, 1.06, 0.27], [-0.25, -0.6, 0.75], [-0.75, -0.2, -0.6], OPEN) }, { t: LOAD_AT.takes, on: true, hand: handAt('L', [0.19, 1.03, 0.26], [-0.25, -0.6, 0.75], [-0.75, -0.2, -0.6], PINCH) },
    { t: 0.35, hand: seated(id, 0.15, 0.1) }, { t: 0.43, hand: seated(id, 0.17, 0.05) }, { t: 0.55, hand: seated(id, 0.1) }, { t: 0.62, hand: seated(id, 0.05) }, { t: LOAD_AT.home, hand: seated(id, 0) },
    { t: 0.745, hand: moved(seated(id, 0.01), 0.05, 0.02, 0, OPEN) }, { t: 0.785, hand: moved(slaps, 0.05, 0, 0) }, { t: LOAD_AT.slaps, hand: slaps }, { t: 0.835, hand: moved(slaps, 0.04, -0.01, 0.02) },
    { t: 0.9, hand: moved(held, 0.05, -0.05, -0.03, OPEN) }, { t: 0.96, hand: held },
  ];
}

const g = new THREE.Vector3(), q = new THREE.Quaternion();
export class LongDrill implements GunDrill {
  private readonly keys: HandKey[];
  private readonly ready = new Readiness(); private taken = 1; private loaded = 1; private dropped = true;
  nod = 0; safe = 1; hip = 0; cheek = 0; belt = 0;

  constructor(readonly id: LongGun) { this.keys = keysOf(id); }

  /** He has only just taken it in his hands. */
  draw(): void { this.taken = 0; this.ready.rest(); this.loaded = 1; }
  shot(): void { this.ready.shot(); this.taken = 1; this.loaded = 1; this.dropped = true; }
  /** Moves on. `reload` is how far a reload is, or null. True in the moment the old magazine falls out. */
  update(dt: number, reload: number | null): boolean {
    this.taken = Math.min(1, this.taken + dt / TAKE_SECONDS);
    if (reload !== null) { if (reload < this.loaded) this.dropped = false; this.loaded = reload; this.taken = 1; this.ready.keep(); }
    else if (this.loaded < 1) {
      // Cut short before the magazine fell, so it stays in.
      this.dropped = true;
      this.loaded = Math.min(1, Math.max(this.loaded, REST_FROM) + (dt / REST_SECONDS) * (1 - REST_FROM));
    }
    this.ready.update(dt);
    const { loaded: l, ready: { up } } = this;
    // The eye goes to the magazine well for a moment, and back to the sights.
    const looks = span(0.26, 0.4, l) * (1 - span(0.66, 0.8, l));
    this.belt = this.taken < 1 ? 0 : span(0.06, 0.15, l) * (1 - span(0.23, 0.34, l));
    this.nod = 0.16 * looks; this.cheek = up * (1 - 0.6 * looks);
    this.safe = Math.max(1 - span(0.7, 1, up), span(0, 0.06, l) * (1 - span(0.9, 0.99, l)));
    if (this.dropped || l < LOAD_AT.drops) return false;
    this.dropped = true;
    return l < 1;
  }
  get busy(): boolean { return this.taken < 1 || this.loaded < 1; }
  /** Radians the muzzle points down. */
  get drop(): number { return LOWERED * (1 - this.ready.up) + TAKEN * (1 - span(0, 1, this.taken)); }
  slide(back: number): number { return back; }

  /** Turns the gun about the end of its stock. `ready` is where the hands have it when it is on the target. */
  place(gun: THREE.Object3D, ready: THREE.Vector3, kick = 0): void {
    const { loaded: l } = this, butt = BUTT[this.id], fresh = 1 - span(0, 1, this.taken);
    // Loading, the well leans toward the left hand and the muzzle rises a little. A push from the new magazine, and one from the slap.
    const lean = span(0.03, 0.2, l) * (1 - span(0.78, 0.94, l)), push = span(LOAD_AT.home - 0.03, LOAD_AT.home, l) * (1 - span(LOAD_AT.home, LOAD_AT.home + 0.08, l)) + 0.6 * span(LOAD_AT.slaps - 0.02, LOAD_AT.slaps, l) * (1 - span(LOAD_AT.slaps, LOAD_AT.slaps + 0.06, l));
    gun.rotation.set(this.drop - 0.07 * lean - 0.035 * push - 0.03 * kick, 0.05 * lean, 0.2 * lean, 'YXZ');
    gun.position.copy(ready).add(butt).sub(g.copy(butt).applyQuaternion(q.setFromEuler(gun.rotation)));
    gun.position.y -= 0.05 * fresh;
    // The heel of the stock would dig into the chest.
    gun.position.z += 0.016 * (1 - this.ready.up);
  }

  hand(side: 'L' | 'R', gun: THREE.Matrix4, out: Hold): boolean {
    if (side === 'R' || this.loaded >= 1) return false;
    along(this.keys, this.loaded, gun, out);
    return true;
  }

  /** Shows the magazine in the gun or in the left hand. Call once the hands are in place. */
  carry(magazine: Magazine | undefined, gun: THREE.Object3D, wrist: THREE.Matrix4): void {
    if (!magazine) return;
    const { loaded: l } = this;
    magazine.foot.visible = l < LOAD_AT.drops || l >= LOAD_AT.home;
    magazine.spare.visible = l >= LOAD_AT.takes - 0.02 && l < LOAD_AT.home;
    if (magazine.spare.visible) holdMagazine(magazine, gun, wrist, LOADING[this.id].seats);
  }
}

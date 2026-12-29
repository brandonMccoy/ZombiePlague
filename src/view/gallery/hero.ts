import * as THREE from 'three';
import { WEAPON_ORDER, WEAPONS, type WeaponDef, type WeaponId } from '../../data/weapons';
import { makeRng } from '../../sim/math';
import { ROLL_SECONDS } from '../acting';
import { PORTS } from '../../assets/casings';
import { ACTION, actionAt, ejectsAfter } from '../../assets/guns';
import { TIP } from '../holds';
import { drillsOf } from '../drills';
import { DRAW_SECONDS, dropMagazine, type GunDrill } from '../pistol';
import type { FilmStage } from '../film/stage';
import { Ragdoll } from '../motion';
import { makeThrowable } from '../throwing';
import type { Shown } from './shown';

const MOVES = ['Stand', 'Walk', 'Run', 'Shoot', 'Reload', 'Throw', 'Dodge roll', 'Die', 'Draw'] as const;
/** Only guns with a drill are drawn. */
const OTHERS = MOVES.slice(0, -1);
const TOP = 5.2, ROUND = 80, UP = 1.28, SWING = 0.4;

/** The player's own body, moved the way the game moves it, with any gun they have found. */
export class HeroShown implements Shown {
  readonly tall = 1.95; readonly wide = 1.9;
  readonly moves: readonly string[];
  x = 0; z = 0; heading = 0;
  private move: (typeof MOVES)[number] = 'Stand'; private readonly drill: GunDrill | null; private readonly ready = new THREE.Vector3(); private readonly wrist = new THREE.Matrix4();
  private age = 0; private kick = 0; private since = 9; private spent = false; private tilt = 0; private aim = 0; private shots = 0; private fall: Ragdoll | null = null;
  private readonly frag = makeThrowable('frag');
  private readonly rng = makeRng(5);

  constructor(private readonly on: FilmStage, private readonly gun: WeaponId, group: THREE.Object3D) { this.drill = (on.hero?.person.fingers && drillsOf()[gun]) || null; this.moves = this.drill ? MOVES : OTHERS; this.frag.visible = false; group.add(this.frag); }
  get root(): THREE.Object3D { return this.on.player.root; }

  begin(i: number): void { this.move = MOVES[i]; this.age = this.shots = 0; this.fall = null; if (this.move === 'Draw') this.drill?.draw(); }

  step(dt: number, time: number): void {
    const { player: m, hero, weapons, effects } = this.on, { move, gun } = this, def: WeaponDef = WEAPONS[gun], long = gun !== 'pistol', own = weapons[gun], { carry } = own;
    this.age += dt;
    m.root.visible = true;
    if (move === 'Die' && this.age > 0.3 && hero) {
      const { heading: h } = this;
      this.fall ??= new Ragdoll(hero.person, new THREE.Vector3(Math.sin(h + Math.PI) * 1.6, 0.6, Math.cos(h + Math.PI) * 1.6), 1.3, new THREE.Vector3(), () => 0, this.rng);
      m.hand.visible = false;
      this.fall.update(dt, 0);
      if (this.age > 5) { this.age = 0; this.fall = null; }
      return;
    }
    const rolls = move === 'Dodge roll' && this.age < ROLL_SECONDS;
    if (move === 'Dodge roll' && this.age > ROLL_SECONDS + 0.9) this.age = 0;
    const speed = move === 'Walk' ? 1.9 : move === 'Run' ? TOP : rolls ? 5.5 * Math.max(0, 1 - this.age / ROLL_SECONDS) : 0;
    this.heading += (speed * dt) / ROUND;
    const { heading: h } = this, vx = Math.sin(h) * speed, vz = Math.cos(h) * speed;
    this.x += vx * dt; this.z += vz * dt;
    this.kick = Math.max(0, this.kick - dt * 9); this.since += dt;
    let slid = own.action ? actionAt(gun, this.since, 1 / def.fireRate) : 0;
    if (move === 'Draw' && this.age > DRAW_SECONDS + 1) { this.age = 0; this.drill?.draw(); }
    const loads = move === 'Reload' && this.age < Math.max(1.2, def.reloadTime), falls = this.drill?.update(dt, loads ? this.age / Math.max(1.2, def.reloadTime) : null, true);
    if (this.drill) slid = this.drill.slide(slid, ACTION[gun]!.travel);
    if (own.action) own.action.position.z = -slid;

    let reload = 0;
    if (move === 'Reload') { const lasts = Math.max(1.2, def.reloadTime); if (this.age > lasts + 0.8) this.age = 0; reload = Math.sin(Math.min(1, this.age / lasts) * Math.PI); }
    const tilt = def.shells ? Number(reload > 0.01) : reload;
    this.tilt += (tilt - this.tilt) * (1 - Math.exp(-16 * dt));
    // A throw: aims, swings, and takes the gun up again.
    if (move === 'Throw' && this.age > 2.6) this.age = 0;
    const throws = move === 'Throw' && this.age < 1.1 + SWING, swing = throws && this.age > 1.1 ? Math.sin(((this.age - 1.1) / SWING) ** 0.6 * Math.PI) ** 0.7 : 0;
    this.aim += (Number(throws) - this.aim) * (1 - Math.exp(-(throws ? 20 : 12) * dt));

    m.root.position.set(this.x, 0, this.z); m.root.rotation.set(0, h, 0);
    m.hand.visible = true;
    for (const id of WEAPON_ORDER) weapons[id].root.visible = id === gun && this.aim < 0.5;
    m.hand.position.set((long ? -0.1 : -0.03) + (carry?.x ?? 0), UP + (long ? 0.05 : 0.02) + (carry?.y ?? 0) + this.kick * 0.012, own.hold - this.kick * (long ? 0.05 : 0.075));
    m.hand.rotation.set(-this.kick * (long ? 0.05 : 0.16) + this.tilt * TIP[gun][0], 0, this.tilt * TIP[gun][1]);
    this.drill?.place(m.hand, long ? this.ready.copy(m.hand.position) : this.ready.set(-0.03 + (carry?.x ?? 0), UP + 0.02 + (carry?.y ?? 0), own.hold), this.kick);
    if (hero) {
      hero.pose(dt, { x: this.x, z: this.z, heading: h, vx, vz, top: TOP, weapon: gun, reload, kick: this.drill && !long ? 0 : this.kick, drill: this.drill ?? undefined, slid, time, aim: this.aim, swing }, m.hand);
      if (rolls) hero.roll(this.age, m.hand);
      if (this.drill) { this.drill.carry(own.magazine, m.hand, hero.wristL(this.wrist)); if (falls) dropMagazine(effects, m.hand, h, 0, 0, gun); }
      this.frag.visible = throws && swing === 0 && this.aim > 0.3;
      if (this.frag.visible) { hero.person.bones.gripR.getWorldPosition(this.frag.position); this.frag.position.y += 0.05; this.frag.rotation.set(-0.3, h, 0); }
    }
    m.root.updateMatrixWorld(true);
    if (this.spent && gun !== 'flamethrower' && gun !== 'chainsaw' && this.since >= ejectsAfter(gun, 1 / def.fireRate)) {
      this.spent = false;
      m.hand.updateWorldMatrix(true, false);
      effects.eject(new THREE.Vector3().copy(PORTS[gun]).applyMatrix4(m.hand.matrixWorld), h, gun, vx, vz);
    }
    if (move !== 'Shoot') return;
    // Bursts of a second, with a breath between them.
    const beat = this.age % 2.2, due = beat < 1.1 ? Math.floor(beat * def.fireRate) + 1 : 0;
    if (own.barrels && beat < 1.3) own.barrels.rotation.z -= dt * (def.fireRate / 6) * Math.PI * 2;
    if (!due) { this.shots = 0; return; }
    if (due <= this.shots) return;
    this.shots = due;
    m.hand.updateWorldMatrix(true, false);
    const at = new THREE.Vector3(0, own.up, own.muzzle).applyMatrix4(m.hand.matrixWorld);
    if (gun === 'flamethrower') { effects.jet(at.x, at.y, at.z, h, 4); this.kick = 0.25; return; }
    if (gun === 'chainsaw') { this.kick = 0.2; this.since = 0; return; }
    effects.muzzle(at.x, at.y, at.z, h, gun);
    this.kick = 1; this.since = 0; this.spent = true; this.drill?.shot();
  }

  remove(): void { const { magazine } = this.on.weapons[this.gun]; if (magazine) { magazine.foot.visible = true; magazine.spare.visible = false; } this.frag.removeFromParent(); this.on.player.hand.visible = true; }
}

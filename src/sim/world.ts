import type { LevelDef } from '../data/level';
import { DROPS, DROP_LIFETIME, ITEMS, type PickupKind } from '../data/pickups';
import { PLAYER } from '../data/player';
import { WEAPONS, WEAPON_ORDER, type WeaponDef, type WeaponId } from '../data/weapons';
import { DIRECTOR, ZOMBIES, type ZombieDef, type ZombieId } from '../data/zombies';
import { buildColliders, rayCircle, raycast, resolveCircle, type Collider } from './collision';
import { angleDelta, clamp, headingOf, makeRng, rad, turnToward, type Rng } from './math';
import { NavGrid } from './navgrid';
import { Progression } from './progression';

/** What the player wants this step, whatever device it came from. */
export interface PlayerInput {
  /** Length 0 to 1. */
  moveX: number; moveZ: number;
  /** Any length; zero means "face where I walk". */
  aimX: number; aimZ: number;
  fire: boolean;
  aimAssist: boolean;
  reload: boolean;
  /** -1, 0 or 1. */
  cycleWeapon: number;
  selectWeapon: WeaponId | null;
}

export const NO_INPUT: Readonly<PlayerInput> = {
  moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, aimAssist: false, reload: false, cycleWeapon: 0, selectWeapon: null,
};

export interface CarriedWeapon { id: WeaponId; mag: number; reserve: number }

export interface Player {
  x: number; z: number; heading: number;
  vx: number; vz: number;
  health: number; armor: number;
  weapons: CarriedWeapon[];
  current: number;
  cooldown: number;
  /** Seconds left, 0 when not reloading. */
  reloading: number;
  reloadTotal: number;
  invulnerable: number;
  dead: boolean;
}

export type ZombieState = 'idle' | 'chase' | 'windup' | 'recover';

export interface Zombie {
  id: number; kind: ZombieId;
  x: number; z: number; heading: number;
  health: number;
  state: ZombieState;
  timer: number;
  /** Knockback velocity. */
  kx: number; kz: number;
  /** Per-zombie speed variation, so crowds spread out. */
  pace: number;
}

export interface Pickup { id: number; kind: PickupKind; x: number; z: number; /** Seconds left. */ life: number }

/** Things that happened during a step. Graphics, sound and rumble react to these. */
export type GameEvent =
  | { type: 'shot'; weapon: WeaponId; x: number; z: number; heading: number; rays: { heading: number; length: number; hitWall: boolean }[] }
  | { type: 'reload'; weapon: WeaponId }
  | { type: 'empty' }
  | { type: 'switch'; weapon: WeaponId }
  | { type: 'zombieHit'; id: number; x: number; z: number; heading: number; damage: number }
  | { type: 'zombieDied'; id: number; kind: ZombieId; x: number; z: number; heading: number; push: number; xp: number }
  | { type: 'zombieAlert'; id: number; x: number; z: number }
  | { type: 'zombieSwing'; id: number }
  | { type: 'playerHurt'; damage: number }
  | { type: 'playerDied' }
  | { type: 'pickup'; kind: PickupKind; label: string }
  | { type: 'levelUp'; level: number };

export class World {
  readonly player: Player;
  readonly progression = new Progression();
  readonly colliders: Collider[];
  readonly nav: NavGrid;
  zombies: Zombie[] = [];
  pickups: Pickup[] = [];
  events: GameEvent[] = [];
  time = 0;
  kills = 0;
  private nextId = 1;
  private spawnTimer = 0;
  private readonly rng: Rng;

  constructor(readonly level: LevelDef, seed = 1) {
    this.rng = makeRng(seed);
    this.colliders = buildColliders(level);
    this.nav = new NavGrid(level.bounds, this.colliders);
    this.player = {
      x: level.start.x, z: level.start.z, heading: rad(level.start.facing), vx: 0, vz: 0,
      health: this.progression.stats.maxHealth, armor: 0,
      weapons: [], current: 0, cooldown: 0, reloading: 0, reloadTotal: 1, invulnerable: 0, dead: false,
    };
    this.giveWeapon(PLAYER.startingWeapon);
    for (const w of level.weapons) this.addPickup({ weapon: w.weapon }, w.x, w.z);
    for (const i of level.items) this.addPickup({ item: i.item }, i.x, i.z);
    for (const z of level.zombies) this.addZombie(z.zombie, z.x, z.z, 'idle');
  }

  get weapon(): CarriedWeapon { return this.player.weapons[this.player.current]; }

  magCapacity(id: WeaponId): number {
    return Math.max(1, Math.round(WEAPONS[id].magSize * this.progression.stats.magSize));
  }

  /** Advances the game. Keep dt at or below about 1/30 s. */
  step(input: PlayerInput, dt: number): void {
    this.time += dt;
    if (!this.player.dead) {
      this.movePlayer(input, dt);
      this.updateWeapon(input, dt);
      this.collectPickups();
      this.runDirector(dt);
    }
    this.nav.setTarget(this.player.x, this.player.z);
    this.updateZombies(dt);
    for (const p of this.pickups) p.life -= dt;
    this.pickups = this.pickups.filter((p) => p.life > 0);
  }

  /** Returns everything that happened since the last call. */
  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  addZombie(kind: ZombieId, x: number, z: number, state: ZombieState = 'chase'): Zombie {
    const zombie: Zombie = {
      id: this.nextId++, kind, x, z, heading: this.rng() * Math.PI * 2, health: ZOMBIES[kind].health,
      state, timer: 0, kx: 0, kz: 0, pace: 0.88 + this.rng() * 0.24,
    };
    this.zombies.push(zombie);
    return zombie;
  }

  addPickup(kind: PickupKind, x: number, z: number, life = Infinity): void {
    this.pickups.push({ id: this.nextId++, kind, x, z, life });
  }

  // ---- player

  private movePlayer(input: PlayerInput, dt: number): void {
    const p = this.player, speed = this.progression.stats.moveSpeed;
    const len = Math.hypot(input.moveX, input.moveZ), scale = len > 1 ? 1 / len : 1;
    const blend = 1 - Math.exp(-14 * dt);
    p.vx += (input.moveX * scale * speed - p.vx) * blend;
    p.vz += (input.moveZ * scale * speed - p.vz) * blend;
    p.x += p.vx * dt; p.z += p.vz * dt;
    resolveCircle(this.colliders, p, PLAYER.radius);
    p.invulnerable = Math.max(0, p.invulnerable - dt);

    if (Math.hypot(input.aimX, input.aimZ) > 0.01) {
      p.heading = turnToward(p.heading, headingOf(input.aimX, input.aimZ), 26 * dt);
    } else if (len > 0.1) {
      p.heading = turnToward(p.heading, headingOf(input.moveX, input.moveZ), 12 * dt);
    }
  }

  private updateWeapon(input: PlayerInput, dt: number): void {
    const p = this.player;
    p.cooldown = Math.max(0, p.cooldown - dt);

    if (input.selectWeapon) {
      const at = p.weapons.findIndex((w) => w.id === input.selectWeapon);
      if (at >= 0) this.switchTo(at);
    } else if (input.cycleWeapon) {
      this.switchTo((p.current + input.cycleWeapon + p.weapons.length) % p.weapons.length);
    }

    if (p.reloading > 0) {
      p.reloading = Math.max(0, p.reloading - dt);
      if (p.reloading === 0) {
        const w = this.weapon, take = Math.min(this.magCapacity(w.id) - w.mag, w.reserve);
        w.mag += take; w.reserve -= take;
      }
      return;
    }
    if (input.reload || (this.weapon.mag === 0 && p.cooldown === 0)) this.startReload(input.fire);
    if (input.fire && p.reloading === 0 && p.cooldown === 0 && this.weapon.mag > 0) this.fire(input.aimAssist);
  }

  private startReload(triggerHeld: boolean): void {
    const p = this.player, w = this.weapon;
    if (w.mag >= this.magCapacity(w.id)) return;
    if (w.reserve <= 0) {
      if (w.mag === 0 && triggerHeld) {
        // Out of ammo: fall back to a weapon that can still shoot.
        this.events.push({ type: 'empty' });
        this.switchTo(p.weapons.findIndex((o) => o.reserve === Infinity));
        p.cooldown = 0.3;
      }
      return;
    }
    p.reloadTotal = p.reloading = WEAPONS[w.id].reloadTime / this.progression.stats.reloadSpeed;
    this.events.push({ type: 'reload', weapon: w.id });
  }

  private switchTo(index: number): void {
    const p = this.player;
    if (index < 0 || index === p.current) return;
    p.current = index;
    p.reloading = 0;
    p.cooldown = Math.max(p.cooldown, 0.15);
    this.events.push({ type: 'switch', weapon: this.weapon.id });
  }

  private fire(assist: boolean): void {
    const p = this.player, w = this.weapon, stats = this.progression.stats;
    const def: WeaponDef = WEAPONS[w.id];
    w.mag--;
    p.cooldown = 1 / (def.fireRate * stats.fireRate);
    const aim = assist ? this.assistedHeading(def.range) : p.heading;
    const rays = [];
    for (let i = 0; i < def.pellets; i++) {
      const heading = aim + rad(def.spread * stats.spread) * (this.rng() + this.rng() - 1);
      rays.push(this.shootRay(heading, def, def.damage * stats.damage, def.pierce + stats.pierce));
    }
    this.events.push({ type: 'shot', weapon: w.id, x: p.x, z: p.z, heading: aim, rays });
    for (const z of this.zombies) {
      if (z.state === 'idle' && Math.hypot(z.x - p.x, z.z - p.z) < def.noise) this.alert(z);
    }
  }

  private shootRay(heading: number, def: WeaponDef, damage: number, pierce: number) {
    const p = this.player, dx = Math.sin(heading), dz = Math.cos(heading);
    const wall = raycast(this.colliders, p.x, p.z, dx, dz, def.range);
    const hits = this.zombies
      .map((z) => ({ z, t: rayCircle(p.x, p.z, dx, dz, z.x, z.z, ZOMBIES[z.kind].radius + 0.08) }))
      .filter((h) => h.t < wall)
      .sort((a, b) => a.t - b.t)
      .slice(0, pierce + 1);
    for (const h of hits) this.damageZombie(h.z, damage, heading, def.knockback / def.pellets ** 0.5);
    const stopped = hits.length > pierce;
    return { heading, length: stopped ? hits[pierce].t : wall, hitWall: !stopped && wall < def.range };
  }

  /** Bends the shot to the best visible zombie inside a narrow cone. */
  private assistedHeading(range: number): number {
    const p = this.player;
    let best = p.heading, bestOff = rad(PLAYER.stickAimAssistDegrees);
    for (const z of this.zombies) {
      const dx = z.x - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz);
      if (d > range || d < 0.01) continue;
      const heading = headingOf(dx, dz), off = Math.abs(angleDelta(p.heading, heading));
      if (off < bestOff && raycast(this.colliders, p.x, p.z, dx / d, dz / d, d) >= d) {
        best = heading; bestOff = off;
      }
    }
    return best;
  }

  damagePlayer(amount: number): void {
    const p = this.player;
    if (p.dead || p.invulnerable > 0) return;
    const damage = amount * this.progression.stats.damageTaken;
    const soaked = Math.min(p.armor, damage * PLAYER.armorAbsorb);
    p.armor -= soaked;
    p.health = Math.max(0, p.health - (damage - soaked));
    p.invulnerable = PLAYER.hurtInvulnerability;
    this.events.push({ type: 'playerHurt', damage });
    if (p.health <= 0) {
      p.dead = true;
      p.vx = p.vz = 0;
      this.events.push({ type: 'playerDied' });
    }
  }

  // ---- pickups

  giveWeapon(id: WeaponId): void {
    const p = this.player, def: WeaponDef = WEAPONS[id];
    const owned = p.weapons.find((w) => w.id === id);
    if (owned) {
      owned.reserve = Math.min(def.maxReserve, owned.reserve + def.startReserve);
      return;
    }
    p.weapons.push({ id, mag: this.magCapacity(id), reserve: def.startReserve });
    p.weapons.sort((a, b) => WEAPON_ORDER.indexOf(a.id) - WEAPON_ORDER.indexOf(b.id));
    p.current = p.weapons.findIndex((w) => w.id === id);
    p.reloading = 0;
  }

  private collectPickups(): void {
    const p = this.player, r = this.progression.stats.pickupRadius;
    this.pickups = this.pickups.filter((item) => {
      if (Math.hypot(item.x - p.x, item.z - p.z) > r) return true;
      const label = this.applyPickup(item.kind);
      if (label === null) return true;
      this.events.push({ type: 'pickup', kind: item.kind, label });
      return false;
    });
  }

  /** Returns the message to show, or null when the player has no use for it yet. */
  private applyPickup(kind: PickupKind): string | null {
    const p = this.player, stats = this.progression.stats;
    if ('weapon' in kind) {
      this.giveWeapon(kind.weapon);
      return WEAPONS[kind.weapon].name;
    }
    if (kind.item === 'medkit') {
      if (p.health >= stats.maxHealth) return null;
      const gain = Math.min(ITEMS.medkit.heal, stats.maxHealth - p.health);
      p.health += gain;
      return `+${Math.round(gain)} health`;
    }
    if (kind.item === 'armor') {
      if (p.armor >= stats.maxArmor) return null;
      p.armor = Math.min(stats.maxArmor, p.armor + ITEMS.armor.armor);
      return ITEMS.armor.name;
    }
    let filled = false;
    for (const w of p.weapons) {
      const def: WeaponDef = WEAPONS[w.id];
      if (w.reserve >= def.maxReserve) continue;
      w.reserve = Math.min(def.maxReserve, w.reserve + def.ammoPerBox);
      filled = true;
    }
    return filled ? ITEMS.ammo.name : null;
  }

  // ---- zombies

  private alert(z: Zombie): void {
    z.state = 'chase';
    this.events.push({ type: 'zombieAlert', id: z.id, x: z.x, z: z.z });
  }

  private damageZombie(z: Zombie, damage: number, heading: number, knockback: number): void {
    if (z.health <= 0) return;
    const def: ZombieDef = ZOMBIES[z.kind];
    z.health -= damage;
    z.kx += Math.sin(heading) * knockback * def.pushability;
    z.kz += Math.cos(heading) * knockback * def.pushability;
    if (z.state === 'idle') this.alert(z);
    this.events.push({ type: 'zombieHit', id: z.id, x: z.x, z: z.z, heading, damage });
    if (z.health > 0) return;

    this.zombies = this.zombies.filter((o) => o !== z);
    this.kills++;
    const xp = Math.round(def.xp * this.progression.stats.xpGain);
    this.events.push({ type: 'zombieDied', id: z.id, kind: z.kind, x: z.x, z: z.z, heading, push: Math.hypot(z.kx, z.kz), xp });
    if (this.progression.addXp(xp) > 0) this.events.push({ type: 'levelUp', level: this.progression.level });
    for (const drop of DROPS) {
      if (this.rng() < drop.chance) {
        this.addPickup({ item: drop.item }, z.x, z.z, DROP_LIFETIME);
        break;
      }
    }
  }

  private updateZombies(dt: number): void {
    const p = this.player;
    for (const z of this.zombies) {
      const def: ZombieDef = ZOMBIES[z.kind];
      const dx = p.x - z.x, dz = p.z - z.z, d = Math.hypot(dx, dz);
      const gap = d - def.radius - PLAYER.radius;
      z.timer -= dt;

      if (z.state === 'idle' || p.dead) {
        // Shuffle on the spot, turning now and then.
        if (z.timer <= 0) z.timer = 1.5 + this.rng() * 3;
        z.heading += Math.sin(z.timer * 2 + z.id) * 0.5 * dt;
        if (z.state === 'idle' && !p.dead && d < def.senseRadius && this.nav.clearPath(z.x, z.z, p.x, p.z)) this.alert(z);
      } else if (z.state === 'chase') {
        if (gap < def.reach) {
          z.state = 'windup';
          z.timer = def.windup;
          this.events.push({ type: 'zombieSwing', id: z.id });
        } else {
          this.chase(z, def, dx, dz, d, dt);
        }
      } else if (z.timer <= 0) {
        if (z.state === 'windup') {
          // Stepping back during the windup dodges the hit.
          if (gap < def.reach + 0.25) this.damagePlayer(def.damage);
          z.state = 'recover';
          z.timer = def.recover;
        } else {
          z.state = 'chase';
        }
      }

      z.x += z.kx * dt; z.z += z.kz * dt;
      const drag = Math.exp(-9 * dt);
      z.kx *= drag; z.kz *= drag;
    }
    this.separateZombies();
    for (const z of this.zombies) resolveCircle(this.colliders, z, ZOMBIES[z.kind].radius);
  }

  private chase(z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, dt: number): void {
    let tx = dx, tz = dz;
    if (d > 1.5 && !this.nav.clearPath(z.x, z.z, this.player.x, this.player.z)) {
      const step = this.nav.nextStep(z.x, z.z);
      if (step) { tx = step.x - z.x; tz = step.z - z.z; }
    }
    z.heading = turnToward(z.heading, headingOf(tx, tz), 7 * dt);
    const speed = def.speed * z.pace;
    z.x += Math.sin(z.heading) * speed * dt;
    z.z += Math.cos(z.heading) * speed * dt;
  }

  /** Keeps bodies from overlapping each other and the player. */
  private separateZombies(): void {
    const list = this.zombies, p = this.player;
    for (let i = 0; i < list.length; i++) {
      const a = list[i], ra = ZOMBIES[a.kind].radius;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j], min = ra + ZOMBIES[b.kind].radius;
        const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), push = ((min - d) / d) * 0.4;
        a.x -= dx * push; a.z -= dz * push;
        b.x += dx * push; b.z += dz * push;
      }
      const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz), min = ra + PLAYER.radius;
      if (!p.dead && d < min && d > 1e-4) {
        a.x = p.x + (dx / d) * min; a.z = p.z + (dz / d) * min;
      }
    }
  }

  /** Sends more zombies as time passes, from places the player cannot see. */
  private runDirector(dt: number): void {
    this.spawnTimer -= dt;
    if (this.time < DIRECTOR.graceTime || this.spawnTimer > 0) return;
    this.spawnTimer = DIRECTOR.spawnInterval;
    const p = this.player;
    // Hunters left far behind go away, so the pressure stays near the player.
    this.zombies = this.zombies.filter((z) => z.state === 'idle' || Math.hypot(z.x - p.x, z.z - p.z) < 60);
    const hunters = this.zombies.filter((z) => z.state !== 'idle').length;
    const allowed = DIRECTOR.baseHunters + Math.floor((this.time - DIRECTOR.graceTime) / DIRECTOR.secondsPerExtraHunter);
    if (hunters >= allowed || this.zombies.length >= DIRECTOR.maxAlive) return;

    const nearby = this.level.spawns
      .map((s) => ({ s, d: Math.hypot(s.x - p.x, s.z - p.z), walk: this.nav.distanceAt(s.x, s.z) }))
      .filter((o) => o.d > DIRECTOR.minSpawnDistance && o.walk < Infinity)
      .sort((a, b) => a.walk - b.walk)
      .slice(0, 4);
    if (!nearby.length) return;
    const spot = nearby[Math.floor(this.rng() * nearby.length)].s;
    this.addZombie(this.pickKind(), spot.x + this.rng() - 0.5, spot.z + this.rng() - 0.5);
  }

  private pickKind(): ZombieId {
    const minutes = this.time / 60;
    const options = (Object.keys(DIRECTOR.weights) as ZombieId[])
      .map((id) => ({ id, w: DIRECTOR.weights[id].base + DIRECTOR.weights[id].perMinute * minutes }));
    let roll = this.rng() * options.reduce((sum, o) => sum + o.w, 0);
    for (const o of options) if ((roll -= o.w) < 0) return o.id;
    return 'walker';
  }

  /** How far the player's line of fire runs before a wall or a zombie stops it. */
  sightLength(): number {
    const p = this.player, dx = Math.sin(p.heading), dz = Math.cos(p.heading);
    return this.zombies.reduce(
      (best, z) => Math.min(best, rayCircle(p.x, p.z, dx, dz, z.x, z.z, ZOMBIES[z.kind].radius)),
      raycast(this.colliders, p.x, p.z, dx, dz, WEAPONS[this.weapon.id].range),
    );
  }

  /** 0 to 1, for the HUD. */
  get reloadProgress(): number {
    const p = this.player;
    return p.reloading > 0 ? clamp(1 - p.reloading / p.reloadTotal, 0, 1) : 1;
  }
}

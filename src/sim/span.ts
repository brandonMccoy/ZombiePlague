import { ATTACKS, LITTER, SPAN } from '../data/boss';
import { CAR_LOOKS, LANES, SECTION, SECTION_KINDS, type SectionKind } from '../data/bridge';
import { PROPS, explosive, type PropId } from '../data/props';
import { distanceTo, propCollider, type BoxCollider } from './collision';
import { healthy } from './ailments';
import type { StreetObject, World } from './world';

export interface Section { id: number; kind: SectionKind; x: number }
/** A car stands in the middle of a lane until something throws it. `y` is how high its underside is, and `turn` how far it has tumbled, in radians. */
export interface Car {
  id: number; look: string; lane: number; x: number; z: number; long: number; wide: number; tall: number;
  shape: BoxCollider;
  thrown: null | { age: number; speed: number; up: number; y: number; turn: number; spin: number; /** Who was already hit by it. */ hit: boolean; missed: boolean };
}

/** The bridge as far as it is built: sections, cars and whatever else stands on them. More of it comes ahead of the player, and what they leave behind goes. */
export class Span {
  sections: Section[] = [];
  cars: Car[] = [];
  /** Where the last piece begins, once the boss is dead. */
  end: number | null = null;
  private next: number;

  constructor(private readonly world: World, readonly x: number, readonly z: number) {
    this.next = x;
    this.grow();
  }

  /** `behind` is where the oldest part that still matters begins. */
  update(behind: number): void {
    this.grow();
    const gone = behind - SPAN.behind;
    if (this.sections[0].x + SECTION < gone) {
      this.sections = this.sections.filter((s) => s.x + SECTION >= gone);
      const { world } = this;
      for (const c of this.cars.filter((c) => c.x < gone)) this.remove(c);
      for (const o of world.objects.filter((o) => o.x > this.x && o.x < gone)) world.clearObject(o);
      world.pickups = world.pickups.filter((o) => o.x < this.x || o.x > gone);
    }
  }

  /** The bridge ends as soon as nobody can see it happen. What was built beyond that goes again. */
  finish(): number {
    if (this.end !== null) return this.end;
    const { world } = this, seen = world.player.x + SPAN.seen;
    this.end = this.sections.find((s) => s.x > seen)?.x ?? this.next;
    this.sections = this.sections.filter((s) => s.x < this.end!);
    for (const c of this.cars.filter((c) => c.x > this.end! && !c.thrown)) this.remove(c);
    for (const o of world.objects.filter((o) => o.loose && o.x > this.end!)) world.clearObject(o);
    world.pickups = world.pickups.filter((o) => o.x < this.end!);
    world.stashes = world.stashes.filter((o) => o.x < this.end!);
    return this.end;
  }

  private grow(): void {
    while (this.end === null && this.next < this.world.player.x + SPAN.ahead) {
      const before = this.sections.at(-1)?.kind, others = SECTION_KINDS.filter((k) => k !== before);
      this.sections.push({ id: this.world.newId(), kind: this.sections.length ? this.pick(others) : 'plain', x: this.next });
      this.furnish(this.next, this.next === this.x);
      this.next += SECTION;
    }
  }

  private pick<T>(list: readonly T[]): T { return list[Math.floor(this.world.rng() * list.length)]; }

  private furnish(x: number, first: boolean): void {
    const { world } = this, { rng } = world;
    const many = first ? 1 : this.pick(LITTER.cars);
    for (let i = 0, tries = 0; i < many && tries < 12; tries++) {
      const look = this.pick(CAR_LOOKS), lane = Math.floor(rng() * LANES.length), at = x + (first ? 16 : 4) + rng() * (SECTION - (first ? 20 : 8));
      const near = this.cars.filter((c) => !c.thrown && Math.abs(c.x - at) < LITTER.pass);
      // There is always a lane left to walk through.
      if (near.some((c) => c.lane === lane) || new Set(near.map((c) => c.lane)).size >= LANES.length - 1) continue;
      this.park(look, lane, at);
      i++;
    }
    const spot = (room: number): { x: number; z: number } | null => {
      for (let i = 0; i < 20; i++) {
        const at = { x: x + 2 + rng() * (SECTION - 4), z: this.z + (rng() * 2 - 1) * 7.2 };
        if (!world.pickups.some((o) => Math.hypot(o.x - at.x, o.z - at.z) < 1.8) && ![...this.cars.filter((c) => !c.thrown).map((c) => c.shape), ...world.objects.map((o) => o.shape)].some((c) => distanceTo(c, at.x, at.z) < room)) return at;
      }
      return null;
    };
    for (let i = first ? 0 : this.pick(LITTER.destructibles); i > 0; i--) {
      const prop = this.pick(['barrel', 'barrel', 'propane', 'fueldrum', 'crate', 'crate'] as const), at = spot(1.6);
      if (at) this.stand(prop, at.x, at.z);
    }
    const at = !first && rng() < LITTER.pickup && spot(0.9), roll = rng();
    if (at) world.addPickup(roll < 0.38 ? { item: 'allammo' } : roll < 0.74 ? { item: 'medkit' } : roll < 0.84 ? { item: 'armor' } : { throwable: this.pick(['frag', 'molotov', 'ice'] as const) }, at.x, at.z);
  }

  private stand(prop: PropId, x: number, z: number): void {
    const { world } = this, shape = propCollider({ prop, x, z, rot: explosive(prop) ? 0 : world.rng() * 90 }), harm = (PROPS[prop] as { harm: StreetObject['harm'] }).harm;
    world.objects.push({ id: world.newId(), prop, x, z, shape, harm, health: harm.health, ailing: healthy(), loose: true });
    world.colliders.push(shape);
  }

  park(look: (typeof CAR_LOOKS)[number], lane: number, x: number): Car {
    const z = this.z + LANES[lane], shape: BoxCollider = { kind: 'box', x, z, hx: look.length / 2, hz: look.width / 2, cos: 1, sin: 0, low: false, surface: 'car' };
    const car: Car = { id: this.world.newId(), look: look.id, lane, x, z, long: look.length, wide: look.width, tall: look.height, shape, thrown: null };
    this.cars.push(car);
    this.world.colliders.push(shape);
    return car;
  }

  remove(car: Car): void {
    this.cars = this.cars.filter((c) => c !== car);
    this.lift(car);
  }
  private lift(car: Car): void {
    const { colliders } = this.world, at = colliders.indexOf(car.shape);
    if (at >= 0) colliders.splice(at, 1);
  }

  /** Sends a car tumbling down its lane. */
  toss(car: Car, x: number): void {
    if (car.thrown) return;
    const { car: { speed, up } } = ATTACKS;
    this.lift(car);
    car.thrown = { age: 0, speed, up, y: 0, turn: 0, spin: 4.4, hit: false, missed: false };
    this.world.events.push({ type: 'carFlipped', id: car.id, x, z: car.z });
  }

  /** Whether a car will be on top of the player within some seconds. */
  threatens(within: number): boolean {
    const p = this.world.player;
    return this.cars.some((c) => { const d = p.x - c.x; return c.thrown && !c.thrown.hit && this.inLane(c) && d > -c.long / 2 && d < c.long / 2 + c.thrown.speed * within; });
  }
  private inLane(c: Car): boolean { return Math.abs(this.world.player.z - c.z) < c.wide / 2 + 0.6; }

  /** Moves whatever has been thrown. `strike` hurts the player, and says whether they were rolling instead. */
  fly(dt: number, strike: (car: Car) => 'hit' | 'missed' | 'none'): void {
    const { world } = this, p = world.player, { gravity, bounce, gone } = ATTACKS.car;
    for (const c of [...this.cars]) {
      const t = c.thrown;
      if (!t) continue;
      t.age += dt;
      c.x += t.speed * dt;
      t.up -= gravity * dt;
      t.y += t.up * dt;
      t.turn += t.spin * dt;
      if (t.y < 0) {
        t.y = 0;
        t.up = Math.max(2.4, -t.up * bounce);
        world.events.push({ type: 'carBounced', id: c.id, x: c.x, z: c.z });
      }
      const front = c.x + c.long / 2;
      if (!t.hit && this.inLane(c) && Math.abs(p.x - c.x) < c.long / 2 + 0.35) {
        const what = strike(c);
        if (what === 'hit') t.hit = true;
        if (what === 'missed') t.missed = true;
      }
      // Whatever stands in its way goes with it.
      for (const o of this.cars) if (o !== c && !o.thrown && o.lane === c.lane && o.x > c.x && o.x - o.long / 2 < front) this.toss(o, o.x);
      for (const o of [...world.objects]) if (o.loose && Math.abs(o.z - c.z) < c.wide / 2 + 0.5 && Math.abs(o.x - c.x) < c.long / 2 + 0.4) world.breakObject(o);
      if (c.x > p.x + gone) this.remove(c);
    }
  }
}

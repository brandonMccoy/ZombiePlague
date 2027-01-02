import { PLAYER } from '../data/player';
import { AREAS, BUMPERS, CAROUSEL, COASTER, DOLLS, FIGURES, GALLERY, LAP, LATE, SPEAKS, STRIKER, SWINGS, trackAt, trainAt, WELCOME, WHEEL, type LineId } from '../data/park';
import { within, type LevelDef } from '../data/level';
import { DOUBLE, ZOMBIES, type ZombieDef, type ZombieId } from '../data/zombies';
import { propCollider, rayCircle, type BoxCollider, type Collider } from './collision';
import { clamp, headingOf, rad } from './math';
import type { World, Zombie } from './world';

const RIDERS: readonly ZombieId[] = ['walker', 'walker', 'runner', 'walker', 'walker', 'clown', 'walker', 'runner'];
/** Metres round the middle of a lever or the bell's plate at which a bullet hits it. */
const PLATE = 0.5;

/** A ride somebody can start: how long it still runs, and seconds until it can start again. */
export interface Ride { left: number; rest: number; tick: number }
const still = (): Ride => ({ left: 0, rest: 0, tick: 0 });
export interface Double { x: number; z: number; facing: number; near: number; late: boolean; /** Seconds it has been watched, -1 before that. */ watched: number; out: boolean }

/** The rides of the amusement park: they run, they wait for a bullet, and one of them gets loose. */
export class Fair {
  time = 0;
  /** Rows of lamps on the gate that have come on. */
  rows = 0;
  private lit = 0;
  private said = new Set<LineId>();
  readonly carousel = { angle: 0, seats: [] as (Zombie | null)[], filled: false, wait: 0 };
  readonly swing = { ...still(), angle: 0, /** How fast it goes, 0 to 1. */ speed: 0 };
  readonly bumpers = still();
  readonly striker = still();
  readonly gallery = { left: 0, rest: 0, won: false, standing: Array<boolean>(GALLERY.targets).fill(true) };
  readonly dolls = { seen: false, gone: false };
  readonly doubles: Double[];
  /** Which of the figures in the haunted house stick out of their wall. */
  readonly startled: boolean[] = FIGURES.map(() => false);
  /** For each crossing of the coaster, whether its lights flash. */
  readonly warns: boolean[] = COASTER.crossings.map(() => false);
  readonly wheel = { state: 'stands' as 'stands' | 'breaks' | 'rolls' | 'lies', x: WHEEL.x as number, speed: 0, angle: 0, t: 0 };
  private struck = new Map<number, number>();
  private walls: { x: number; z: number; shape: Collider }[] = [];
  private fence: BoxCollider;

  constructor(private readonly w: World, private readonly level: LevelDef, atBoss: boolean) {
    this.doubles = (level.doubles ?? []).map((o) => ({ ...o, late: !!o.late, watched: -1, out: atBoss }));
    for (const o of level.breaks ?? []) { const shape = propCollider(o); w.colliders.push(shape); this.walls.push({ x: o.x, z: o.z, shape }); }
    // The fence at the end of the promenade, which gives way to the wheel.
    this.fence = w.setCollider({ kind: 'box', x: WHEEL.wall + 0.6, z: WHEEL.z, hx: 0.6, hz: 6.5, cos: 1, sin: 0, low: false, surface: 'wood' });
    if (atBoss) { this.rows = WELCOME.rows; this.wheel.state = 'lies'; this.wheel.x = WHEEL.falls; for (const o of SPEAKS) if (o.line !== 'bigtop') this.said.add(o.line); this.said.add('welcome'); }
  }

  /** The building without a roof the player is in. */
  get inside(): 'funhouse' | 'haunted' | null { const { x, z } = this.w.player; return within(AREAS.funhouse, x, z) ? 'funhouse' : within(AREAS.haunted, x, z) ? 'haunted' : null; }

  /** Where the dead go instead of to the player, while the bell calls them. */
  lure(z: Zombie): { x: number; z: number } | null {
    const p = this.w.player;
    if (this.striker.left <= 0 || Math.hypot(z.x - STRIKER.x, z.z - STRIKER.z) > STRIKER.hears || Math.hypot(z.x - p.x, z.z - p.z) < STRIKER.keeps) return null;
    return { x: STRIKER.x, z: STRIKER.z + 1.6 };
  }

  update(dt: number): void {
    this.time += dt;
    this.welcome(dt);
    this.speak();
    this.turnCarousel(dt);
    this.runSwing(dt);
    this.runBumpers(dt);
    this.striker.left = Math.max(0, this.striker.left - dt); this.striker.rest = Math.max(0, this.striker.rest - dt);
    this.runGallery(dt);
    this.runTrains(dt);
    this.runWheel(dt);
    this.watchDolls();
    this.watchMirrors(dt);
  }

  private say(line: LineId): void {
    if (this.said.has(line)) return;
    this.said.add(line);
    this.w.events.push({ type: 'parkSays', line });
  }
  private speak(): void { const p = this.w.player; for (const o of SPEAKS) if (Math.hypot(p.x - o.x, p.z - o.z) < o.near) this.say(o.line); }

  private welcome(dt: number): void {
    const p = this.w.player;
    if (this.rows >= WELCOME.rows) { if (!this.said.has('welcome') && (this.lit += dt) > WELCOME.speaks) this.say('welcome'); return; }
    if (!this.rows && p.z > WELCOME.z + WELCOME.from) return;
    if ((this.lit += dt) < WELCOME.every && this.rows) return;
    this.lit = 0;
    this.w.events.push({ type: 'lampsOn', row: this.rows++, x: WELCOME.x, z: WELCOME.z });
  }

  // ---- the carousel

  /** Where a seat is now, and which way whoever sits there looks. */
  seat(i: number): { x: number; z: number; heading: number } {
    const a = this.carousel.angle + (i / CAROUSEL.riders) * Math.PI * 2;
    return { x: CAROUSEL.x + Math.sin(a) * CAROUSEL.seat, z: CAROUSEL.z + Math.cos(a) * CAROUSEL.seat, heading: a + Math.PI / 2 };
  }
  private turnCarousel(dt: number): void {
    const { w, carousel: c } = this, p = w.player, d = Math.hypot(p.x - CAROUSEL.x, p.z - CAROUSEL.z);
    c.angle += CAROUSEL.spin * dt;
    if (!c.filled) {
      if (d > 34 || w.cornered) return;
      c.filled = true;
      for (let i = 0; i < CAROUSEL.riders; i++) { const at = this.seat(i), z = w.addZombie(RIDERS[i], at.x, at.z, 'rides'); c.seats.push(z); }
    }
    c.wait = Math.max(0, c.wait - dt);
    let next = -1, least: number = CAROUSEL.near;
    c.seats.forEach((z, i) => {
      if (!z) return;
      if (z.health <= 0 || z.state !== 'rides') { c.seats[i] = null; return; }
      Object.assign(z, this.seat(i));
      z.kx = z.kz = 0;
      const far = Math.hypot(z.x - p.x, z.z - p.z);
      if (far < least) { least = far; next = i; }
    });
    // Whoever comes round on the player's side steps off.
    if (next < 0 || c.wait > 0 || p.dead || least > d - CAROUSEL.seat * 0.6) return;
    const z = c.seats[next]!, out = headingOf(z.x - CAROUSEL.x, z.z - CAROUSEL.z), seconds = 0.45, far = CAROUSEL.radius + 0.9 - CAROUSEL.seat;
    c.seats[next] = null; c.wait = CAROUSEL.every;
    z.state = 'thrown'; z.timer = seconds; z.heading = out; z.kx = Math.sin(out) * far / seconds; z.kz = Math.cos(out) * far / seconds;
    w.events.push({ type: 'stepsOff', id: z.id, x: z.x, z: z.z });
  }

  // ---- what can be shot

  /** Plates and targets that can be hit now. `hit` does what it does. */
  private marks(): { x: number; z: number; r: number; /** How far behind a wall it still counts. */ deep: number; hit: () => void }[] {
    const out: { x: number; z: number; r: number; /** How far behind a wall it still counts. */ deep: number; hit: () => void }[] = [], { swing, bumpers, striker, gallery } = this;
    if (!swing.left && !swing.rest) out.push({ ...SWINGS.lever, r: PLATE, deep: 0, hit: () => { swing.left = SWINGS.starts + SWINGS.runs + SWINGS.stops; swing.tick = 0; this.pulled('swing', SWINGS.lever); } });
    if (!bumpers.left && !bumpers.rest) out.push({ ...BUMPERS.lever, r: PLATE, deep: 0, hit: () => { bumpers.left = BUMPERS.on; bumpers.tick = 0; this.pulled('bumpers', BUMPERS.lever); } });
    if (!striker.left && !striker.rest) out.push({ x: STRIKER.x, z: STRIKER.z, r: 0.9, deep: 0.8, hit: () => { striker.left = STRIKER.lures; striker.rest = STRIKER.lures + STRIKER.rests; this.pulled('striker', STRIKER); this.ring(); } });
    if (gallery.left > 0) gallery.standing.forEach((up, i) => { if (up) out.push({ x: this.target(i), z: GALLERY.z, r: GALLERY.radius, deep: 2, hit: () => this.plink(i) }); });
    return out;
  }
  private pulled(ride: 'swing' | 'bumpers' | 'striker', { x, z }: { x: number; z: number }): void { this.w.events.push({ type: 'rideStarts', ride, x, z }); }
  /** A shot along a unit vector, which would otherwise go `length` metres. Returns how far it gets. */
  shoot(x: number, z: number, dx: number, dz: number, length: number, _damage?: number): number {
    let first: { hit: () => void } | null = null, least = Infinity;
    for (const m of this.marks()) { const t = rayCircle(x, z, dx, dz, m.x, m.z, m.r); if (t < least && t < length + m.deep) { least = t; first = m; } }
    if (!first) return length;
    first.hit();
    return Math.min(length, least);
  }
  blasted(x: number, z: number, radius: number): void { for (const m of this.marks()) if (Math.hypot(m.x - x, m.z - z) < radius) m.hit(); }
  /** Levers and targets, for those who aim with a stick. */
  aims(): { x: number; z: number; deep: number }[] { return this.marks(); }

  private ring(): void { for (const z of this.w.zombies) if (z.state === 'idle' && Math.hypot(z.x - STRIKER.x, z.z - STRIKER.z) < STRIKER.hears) this.w.alert(z); }

  // ---- the rides that hurt

  private runSwing(dt: number): void {
    const { w, swing: s } = this, p = w.player, S = SWINGS, was = s.left;
    s.left = Math.max(0, s.left - dt);
    if (was && !s.left) s.rest = S.rests;
    if (!s.left) { s.rest = Math.max(0, s.rest - dt); s.speed = Math.max(0, s.speed - dt); s.angle += s.speed * S.spin * dt; return; }
    const gone = S.starts + S.runs + S.stops - s.left;
    s.speed = clamp(Math.min(gone / S.starts, s.left / S.stops), 0, 1);
    s.angle += s.speed * S.spin * dt;
    if (s.speed < 0.7 || (s.tick -= dt) > 0) return;
    s.tick = 0.1;
    const swept = (o: { x: number; z: number }) => { const d = Math.hypot(o.x - S.x, o.z - S.z); return d > S.inner && d < S.outer; }, along = (o: { x: number; z: number }) => headingOf(o.x - S.x, o.z - S.z) + 1.1;
    for (const z of [...w.zombies]) {
      if (this.spares(z) || !swept(z) || this.time - (this.struck.get(z.id) ?? -9) < S.every) continue;
      this.struck.set(z.id, this.time);
      this.flatten(z, S.damage, along(z), S.knock);
    }
    if (!p.dead && !p.roll && p.invulnerable <= 0 && swept(p)) w.knock(null, S.player, S.knock, along(p));
  }
  private spares(z: Zombie): boolean { return !!(ZOMBIES[z.kind] as ZombieDef).boss || z.state === 'rides' || z.state === 'thrown'; }
  /** Hits one so hard that it goes down, if it lives. */
  private flatten(z: Zombie, damage: number, heading: number, knock: number): void {
    this.w.damageZombie(z, damage, heading, knock, null);
    if (z.health > 0 && z.kind !== 'clowncar' && z.toppling === undefined && !(z.kind === 'stilts' && !z.crawls)) { z.state = 'down'; z.timer = 1.6; z.charging = false; }
  }

  private runBumpers(dt: number): void {
    const { w, bumpers: b } = this, p = w.player, was = b.left;
    b.left = Math.max(0, b.left - dt);
    if (was && !b.left) b.rest = BUMPERS.rests;
    if (!b.left) { b.rest = Math.max(0, b.rest - dt); return; }
    if ((b.tick -= dt) > 0) return;
    b.tick = BUMPERS.every;
    w.events.push({ type: 'floorSparks', x: (BUMPERS.floor.x0 + BUMPERS.floor.x1) / 2, z: (BUMPERS.floor.z0 + BUMPERS.floor.z1) / 2 });
    for (const z of [...w.zombies]) if (within(BUMPERS.floor, z.x, z.z)) w.damageZombie(z, 4, z.heading, 0, null, { electric: BUMPERS.electric });
    if (!p.dead && !p.roll && within(BUMPERS.floor, p.x, p.z)) w.damagePlayer(0, { electric: BUMPERS.electric * BUMPERS.own }, true);
  }

  // ---- the shooting gallery

  /** Where a target is on its rail. Every other one runs the other way. */
  target(i: number): number {
    const { x0, x1, speed, targets } = GALLERY, all = x1 - x0, at = (i / targets) * all * 2 + this.time * speed * (i % 2 ? -1 : 1), k = ((at % (all * 2)) + all * 2) % (all * 2);
    return x0 + (k < all ? k : 2 * all - k);
  }
  private plink(i: number): void {
    const { gallery: g, w } = this;
    g.standing[i] = false;
    w.events.push({ type: 'targetFalls', i, left: g.standing.filter(Boolean).length, x: this.target(i), z: GALLERY.z });
    if (g.standing.some(Boolean)) return;
    g.won = true; g.left = 0;
    const { x, z } = GALLERY.prize;
    w.events.push({ type: 'prize', x, z });
    w.addPickup({ item: 'armor' }, x, z); w.addPickup({ item: 'medkit' }, x - 1.6, z + 0.3); w.addPickup({ item: 'ammo' }, x + 1.6, z + 0.3); w.addPickup({ throwable: 'frag' }, x, z + 1.4);
  }
  private runGallery(dt: number): void {
    const { gallery: g, w } = this, p = w.player;
    if (g.won) return;
    g.rest = Math.max(0, g.rest - dt);
    if (g.left > 0) { if ((g.left -= dt) <= 0) { g.left = 0; g.rest = GALLERY.rests; w.events.push({ type: 'galleryShuts', x: GALLERY.prize.x, z: GALLERY.z }); } return; }
    if (g.rest > 0 || p.dead || !within(GALLERY.near, p.x, p.z)) return;
    g.left = GALLERY.lasts; g.standing.fill(true);
    w.events.push({ type: 'galleryOpens', x: GALLERY.prize.x, z: GALLERY.z });
  }

  // ---- the roller coaster

  private runTrains(dt: number): void {
    const { w } = this, p = w.player, near = p.z < AREAS.yard.z1 + 30 && p.z > AREAS.yard.z0 - 20;
    COASTER.crossings.forEach((x, i) => {
      let warns = false;
      for (let k = 0; k < COASTER.trains; k++) for (const ahead of [0, COASTER.warns / 2, COASTER.warns]) { const o = trackAt(trainAt(k, this.time + ahead)); if (o.y < 1 && Math.abs(o.x - x) < 1) warns = true; }
      // The last of its cars is still on the way.
      if (!warns) for (let k = 0; k < COASTER.trains; k++) { const o = trackAt(trainAt(k, this.time) - COASTER.long); if (o.y < 1 && Math.abs(o.x - x) < 1) warns = true; }
      if (warns && !this.warns[i] && near) w.events.push({ type: 'trainComes', i, x, z: clamp(p.z, AREAS.yard.z0, AREAS.yard.z1) });
      this.warns[i] = warns;
    });
    if (!near) return;
    for (let k = 0; k < COASTER.trains; k++) {
      const front = trainAt(k, this.time);
      for (let back = 0; back <= COASTER.long; back += 1) {
        const o = trackAt(front - back), way = headingOf(o.dx, o.dz), hits = (b: { x: number; z: number }, r: number) => Math.abs(b.x - o.x) < COASTER.wide + r && Math.abs(b.z - o.z) < 0.6 + r;
        if (o.y > 1.4) continue;
        for (const z of [...w.zombies]) if (!this.spares(z) && hits(z, ZOMBIES[z.kind].radius)) this.crush(z, way, 12);
        // Whoever lies beside it is dragged clear.
        if (!p.dead && hits(p, PLAYER.radius)) p.x += (p.x > o.x ? 1 : -1) * 3 * dt;
        if (!p.dead && !p.roll && p.invulnerable <= 0 && hits(p, PLAYER.radius)) { w.knock(null, COASTER.damage, COASTER.knock, way + (p.x > o.x ? 1 : -1) * (Math.cos(way) > 0 ? 1 : -1) * 0.9); p.invulnerable = Math.max(p.invulnerable, 1.2); w.events.push({ type: 'trainHits', x: p.x, z: p.z }); }
      }
    }
  }
  private crush(z: Zombie, heading: number, knock: number): void {
    if (z.kind === 'stilts') { z.crawls = true; delete z.toppling; }
    this.w.damageZombie(z, 1e6, heading, knock, null);
  }

  // ---- the wheel that gets loose

  private runWheel(dt: number): void {
    const { w, wheel: o } = this, p = w.player, W = WHEEL;
    if (o.state === 'lies') return;
    if (o.state === 'stands') {
      o.angle += 0.16 * dt;
      if (p.dead || p.x < W.trigger || !within(AREAS.promenade, p.x, p.z)) return;
      o.state = 'breaks'; o.t = 0;
      this.say('leaving');
      w.events.push({ type: 'wheelBreaks', x: o.x, z: W.z });
      return;
    }
    o.t += dt;
    if (o.state === 'breaks') { if (o.t < W.breaks) return; o.state = 'rolls'; o.t = 0; w.events.push({ type: 'wheelRolls', x: o.x, z: W.z }); }
    // Never far behind, and never quite so fast that nobody could get away.
    const gap = p.x - o.x, want = within(AREAS.promenade, p.x, p.z) ? W.slow + (W.fast - W.slow) * clamp((gap - W.close) / (W.far - W.close), 0, 1) : W.fast;
    o.speed += clamp(want - o.speed, -W.gains * dt, W.gains * dt);
    o.x += o.speed * dt; o.angle += (o.speed * dt) / W.radius;
    const under = (b: { x: number; z: number }, r: number) => Math.abs(b.z - W.z) < W.band + r && Math.abs(b.x - o.x) < W.reach + r;
    for (const z of [...w.zombies]) if (!this.spares(z) && under(z, 0)) this.crush(z, Math.PI / 2, 6);
    for (const b of this.walls.filter((b) => under(b, 0) && b.x < o.x + 2)) {
      this.walls.splice(this.walls.indexOf(b), 1);
      w.dropCollider(b.shape); w.nav.open(b.shape, w.colliders);
      w.events.push({ type: 'wheelCrushes', x: b.x, z: b.z });
    }
    for (const b of [...w.objects]) if (under(b, 0) && !this.level.breaks?.includes(b as never)) w.breakObject(b);
    if (!p.dead && p.invulnerable <= 0 && under(p, 0) && Math.abs(p.z - W.z) < 6) {
      w.knock(null, W.damage, W.knock, Math.PI / 2);
      p.invulnerable = Math.max(p.invulnerable, 2.2);
      w.events.push({ type: 'wheelHits', x: p.x, z: p.z });
    }
    if (o.x + W.radius * 0.6 > W.wall && this.fence.hx) { w.events.push({ type: 'fenceBursts', x: W.wall, z: W.z }); this.fence.hx = 0; }
    if (o.x < W.falls) return;
    o.x = W.falls; o.state = 'lies'; o.t = 0;
    // What is left of it shuts the hole it made.
    this.fence.hx = 0.6;
    w.events.push({ type: 'wheelFalls', x: o.x, z: W.z });
  }

  // ---- things that should not move

  private watchDolls(): void {
    const p = this.w.player, d = Math.hypot(p.x - DOLLS.x, p.z - DOLLS.z - 1);
    if (d < DOLLS.sees) this.dolls.seen = true;
    FIGURES.forEach((f, i) => {
      const far = Math.hypot(f.x - p.x, f.z - p.z);
      if (!this.startled[i] && far < f.near && !p.dead) { this.startled[i] = true; this.w.events.push({ type: 'startles', x: f.x, z: f.z }); }
      else if (far > f.near + 7) this.startled[i] = false;
    });
    if (this.dolls.seen && d > DOLLS.away) this.dolls.gone = true;
  }

  private watchMirrors(dt: number): void {
    const { w } = this, p = w.player;
    if (p.dead) return;
    for (const o of this.doubles) {
      if (o.out) continue;
      const a = rad(o.facing), sin = Math.sin(a), cos = Math.cos(a), dx = p.x - o.x, dz = p.z - o.z, before = dx * sin + dz * cos;
      if (o.watched < 0) { if (before > 0.2 && Math.hypot(dx, dz) < o.near) { o.watched = 0; if (o.late) w.events.push({ type: 'mirrorLags', x: o.x, z: o.z }); } continue; }
      if ((o.watched += dt) < (o.late ? LATE.after : 0.15)) continue;
      o.out = true;
      // Out of the glass where the reflection stood.
      const side = clamp(dx * cos - dz * sin, -0.9, 0.9), z = w.addZombie('double', o.x + sin * 0.6 + cos * side, o.z + cos * 0.6 - sin * side, 'surface');
      z.timer = DOUBLE.steps; z.heading = headingOf(dx, dz); z.wait = 0.5;
      w.events.push({ type: 'doubleSteps', id: z.id, x: z.x, z: z.z });
    }
  }
  /** Seconds a train takes round, for the sounds. */
  readonly lap = LAP.seconds;
}

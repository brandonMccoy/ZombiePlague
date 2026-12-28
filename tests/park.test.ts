import { describe, expect, it } from 'vitest';
import { PARK, ROUTE } from '../src/data/fairground';
import { within, type LevelDef } from '../src/data/level';
import { AREAS, BUMPERS, CAROUSEL, COASTER, DOLLS, GALLERY, LAP, STRIKER, SWINGS, trackAt, trainAt, WELCOME, WHEEL } from '../src/data/park';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS, type PropDef } from '../src/data/props';
import { STILTS, ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { shootBalloons } from '../src/sim/carnies';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World, type GameEvent, type PlayerInput, type Zombie } from '../src/sim/world';

const things = { ...PARK, props: [...PARK.props, ...PARK.breaks!] }, solid = buildColliders(things), { start } = PARK;
const EMPTY: LevelDef = { ...PARK, zombies: [], spawns: [], boxed: [], doubles: [] };
const length = ROUTE.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - ROUTE[i][0], z - ROUTE[i][1]), 0);
const size = (o: { prop: keyof typeof PROPS; rot?: number }) => { const [a, b] = PROPS[o.prop].size, t = ((o.rot ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)); return [(c * a + s * b) / 2, (s * a + c * b) / 2]; };
/** A world without zombies where the player stands at a spot, and everything that happens in it. */
function at(x: number, z: number, def: LevelDef = EMPTY) {
  const w = new World({ ...def, start: { x, z, facing: 180 } }), events: GameEvent[] = [];
  const run = (seconds: number, input: Partial<PlayerInput> = {}, each?: () => void) => { for (let t = 0; t < seconds; t += 1 / 60) { w.step({ ...NO_INPUT, ...input }, 1 / 60); events.push(...w.drainEvents()); each?.(); } };
  return { w, events, run, has: (type: string) => events.some((e) => e.type === type) };
}
/** Keeps one where it stands. */
const held = (z: Zombie) => { const { x, z: at } = z; return () => { z.x = x; z.z = at; }; };

describe('the amusement park', () => {
  const w = new World(EMPTY), walk = w.nav.distancesTo(start.x, start.z);

  it('has one way through, about as long as the level before it', () => {
    expect(length).toBeGreaterThan(560);
    expect(length).toBeLessThan(720);
    let last = -1;
    for (const [x, z] of ROUTE) { const d = walk(x, z); expect(d, `corner ${x}, ${z}`).toBeGreaterThan(last); expect(d).toBeLessThan(Infinity); last = d; }
  });

  it('cannot be passed without going through every part of it', () => {
    // A wall across the way in the middle of each part.
    for (const [x, z, hx, hz] of [[0, 10, 9, 1], [30, -39, 1, 12], [118, -68, 3, 1], [125, -79, 17, 1], [125, -86, 17, 1], [125, -93, 17, 1], [126, -100, 3, 1], [70, -120, 1, 21], [50, -113, 1, 3], [20, -112, 1, 6], [20, -122, 1, 6], [20, -132, 1, 6], [9, -145, 4, 1], [60, -158, 1, 8], [116, -180, 10, 1]] as const) {
      const wall = { kind: 'box' as const, x, z, hx, hz, cos: 1, sin: 0, low: false, surface: 'brick' as const };
      expect(new NavGrid(PARK.bounds, [...w.colliders, wall]).distancesTo(116, -196)(start.x, start.z), `${x}, ${z}`).toBe(Infinity);
    }
  });

  it('is shut everywhere else', () => {
    for (const [x, z] of [[-12, 14], [70, -90], [100, -95], [30, -145], [100, -146], [135, -158], [104, -198], [-30, -20]]) expect(walk(x, z), `${x}, ${z}`).toBe(Infinity);
  });

  it('leaves every pickup, zombie and spawn in the open, and within reach', () => {
    const lost = [...PARK.weapons, ...PARK.throwables, ...PARK.items, ...PARK.zombies, ...PARK.spawns].flatMap((t) => {
      const room = 'zombie' in t ? ZOMBIES[t.zombie as ZombieId].radius : 0.5, near = solid.filter((c) => distanceTo(c, t.x, t.z) < room);
      return walk(t.x, t.z) === Infinity || near.length ? [`${JSON.stringify(t)} ${walk(t.x, t.z) === Infinity ? 'cut off ' : ''}near ${near.map((c) => `${c.kind === 'woods' ? '' : `${c.x.toFixed(1)},${c.z.toFixed(1)}`}`)}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('puts no prop inside a building, and keeps solid things apart', () => {
    const SHUTS = ['trailerjam', 'dollbooth', 'shootgallery'], walls = buildColliders({ ...PARK, props: [] }), bad = things.props.filter((o) => {
      if (SHUTS.includes(o.prop) || o.prop === 'whitefence') return false;
      const [hx, hz] = size(o);
      return [-1, 1].some((i) => [-1, 1].some((j) => walls.some((c) => distanceTo(c, o.x + i * (hx - 0.15), o.z + j * (hz - 0.15)) < 0)));
    }).map((o) => `${o.prop} ${o.x}, ${o.z}`);
    const list = things.props.filter((o) => (PROPS[o.prop] as PropDef).solid !== false && o.prop !== 'whitefence');
    list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
      const [ax, az] = size(a), [bx, bz] = size(b);
      if (Math.min(ax + bx - Math.abs(a.x - b.x), az + bz - Math.abs(a.z - b.z)) > 0.4) bad.push(`${a.prop} ${a.x}, ${a.z} and ${b.prop} ${b.x}, ${b.z}`);
    }));
    const near = (l: readonly { x: number; z: number }[], o: { x: number; z: number }, gap: number) => l.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < gap);
    for (const o of list.filter((o) => explosive(o.prop))) if (near([...PARK.items, ...PARK.weapons, ...PARK.throwables], o, 0.4 + PLAYER.radius + 0.3) || near(PARK.zombies, o, 0.9) || near([start], o, 10)) bad.push(`${o.prop} ${o.x}, ${o.z}`);
    expect(bad).toEqual([]);
  });

  it('hides a contortionist in every box it says', () => {
    for (const o of PARK.boxed!) expect(PARK.props.some((q) => ['prizebox', 'clownbin'].includes(q.prop) && q.x === o.x && q.z === o.z), `${o.x}, ${o.z}`).toBe(true);
  });

  it('leaves the ring to the boss', () => {
    for (const o of [...things.props, ...PARK.zombies, ...PARK.spawns, ...PARK.boxed!]) expect(Math.hypot(o.x - PARK.ring!.x, o.z - PARK.ring!.z), JSON.stringify(o)).toBeGreaterThan(28);
  });

  it('has everybody who belongs here, and nobody who was left out', () => {
    const kinds = new Set(PARK.zombies.map((z) => z.zombie));
    for (const kind of ['walker', 'runner', 'strongman', 'clowncar', 'clown', 'stilts', 'knives', 'balloons'] as const) expect(kinds.has(kind), kind).toBe(true);
    for (const kind of ['dog', 'matron', 'bloater', 'brute'] as const) { expect(kinds.has(kind)).toBe(false); expect(PARK.without).toContain(kind); }
  });

  it('is as long to the ring as the map says', () => {
    const left = new World(PARK).toGoal!;
    expect(left).toBeGreaterThan(450);
    expect(left).toBeLessThan(900);
  });

  it.each(['walker', 'strongman', 'stilts', 'knives', 'clown'] as const)('lets a %s get from every spawn to the way', (kind) => {
    const stuck: string[] = [];
    for (const [x, z] of ROUTE.slice(2, -1)) {
      const v = new World({ ...EMPTY, start: { x, z, facing: 0 } }), from = v.nav.distancesTo(x, z);
      for (const s of PARK.spawns) if (Math.hypot(s.x - x, s.z - z) < 30 && from(s.x, s.z) < 60) v.addZombie(kind, s.x, s.z);
      const close = new Set<number>();
      for (let t = 0; t < 70 && v.zombies.some((o) => !close.has(o.id)); t += 1 / 30) { v.player.health = 100; v.player.x = x; v.player.z = z; v.step(NO_INPUT, 1 / 30); for (const o of v.zombies) if (from(o.x, o.z) < 16) close.add(o.id); }
      for (const o of v.zombies) if (!close.has(o.id) && o.state !== 'rides') stuck.push(`${kind} at ${o.x.toFixed(1)}, ${o.z.toFixed(1)} on the way to ${x}, ${z}`);
    }
    expect(stuck).toEqual([]);
  }, 240_000);
});

describe('the rides', () => {
  it('light the gate row by row, and then bid welcome', () => {
    const { events, run } = at(0, 20);
    run(1);
    expect(events.some((e) => e.type === 'lampsOn')).toBe(false);
    run(6, { moveZ: -1 });
    expect(events.filter((e) => e.type === 'lampsOn')).toHaveLength(WELCOME.rows);
    expect(events.filter((e) => e.type === 'parkSays')).toMatchObject([{ line: 'welcome' }]);
  });

  it('let the dead step off the carousel, one after another', () => {
    const { w, events, run } = at(104, -38);
    run(0.1);
    expect(w.zombies.filter((z) => z.state === 'rides')).toHaveLength(CAROUSEL.riders - 1); // The first is off at once.
    run(3.5, {}, () => { w.player.health = 100; });
    const off = events.filter((e) => e.type === 'stepsOff').length;
    expect(off).toBeGreaterThan(0);
    expect(off).toBeLessThan(CAROUSEL.riders);
    for (const z of w.zombies.filter((z) => z.state !== 'rides' && z.state !== 'thrown')) expect(Math.hypot(z.x - CAROUSEL.x, z.z - CAROUSEL.z)).toBeGreaterThan(CAROUSEL.radius);
  });

  it('sweep away whoever stands under the swings, once the switch is shot', () => {
    const { w, run, has } = at(SWINGS.lever.x, SWINGS.lever.z + 6);
    const z = w.addZombie('walker', SWINGS.x + 5, SWINGS.z, 'idle'), before = z.health;
    run(0.2, { aimZ: -1, fire: true });
    expect(has('rideStarts')).toBe(true);
    run(4, {}, held(z));
    expect(z.health).toBeLessThan(before);
    run(12);
    expect(w.fair!.swing.left).toBe(0);
  });

  it('shock everybody on the bumper cars, and the player too', () => {
    const { w, run } = at(71, -120), z = w.addZombie('strongman', 71, -132, 'idle'), before = z.health;
    run(0.2, { aimZ: -1, fire: true });
    expect(w.fair!.bumpers.left).toBeGreaterThan(0);
    run(2, {}, held(z));
    expect(z.health).toBeLessThan(before);
    const { w: v, run: go } = at(71, -132);
    v.fair!.bumpers.left = 3; go(1);
    expect(v.player.health).toBeLessThan(100);
    expect(v.player.dead).toBe(false);
  });

  it('call the dead to the high striker, and not those right beside the player', () => {
    const { w, run } = at(STRIKER.x + 9, STRIKER.z + 3), z = w.addZombie('walker', STRIKER.x + 2, STRIKER.z + 13);
    w.fair!.shoot(STRIKER.x + 5, STRIKER.z, -1, 0, 20);
    expect(w.fair!.striker.left).toBe(STRIKER.lures);
    const from = Math.hypot(z.x - STRIKER.x, z.z - STRIKER.z);
    run(3);
    expect(Math.hypot(z.x - STRIKER.x, z.z - STRIKER.z)).toBeLessThan(from - 4);
  });

  it('pay out once at the shooting gallery', () => {
    const { w, events, run } = at(83, -44);
    w.giveWeapon('shotgun');
    run(0.1);
    const before = w.pickups.length;
    for (let i = 0; i < GALLERY.targets; i++) { w.fair!.shoot(w.fair!.target(i), -44, 0, -1, 6); }
    expect(w.fair!.gallery.won).toBe(true);
    run(0.02);
    expect(w.pickups.length).toBe(before + 4);
    run(6);
    expect(events.filter((e) => e.type === 'prize')).toHaveLength(1);
  });

  it('can be hit with a real shot at a moving target', () => {
    const { w, run } = at(83, -44);
    run(8, { aimAssist: true, aimZ: -1 }, () => 0);
    const { w: v } = at(83, -44); v.step(NO_INPUT, 1 / 60);
    for (let i = 0; i < 60 * 14 && v.fair!.gallery.standing.every(Boolean); i++) { const x = v.fair!.target(0); v.step({ ...NO_INPUT, aimX: x - 83, aimZ: GALLERY.z + 44, fire: i % 20 < 5, aimAssist: true }, 1 / 60); }
    expect(v.fair!.gallery.standing.filter(Boolean).length).toBeLessThan(GALLERY.targets);
    expect(w.player.dead).toBe(false);
  });

  it('send trains over every crossing, with a warning, and they flatten whoever is there', () => {
    for (const x of COASTER.crossings) {
      const { w, events, run } = at(x + 6, -120), z = w.addZombie('strongman', x, -120, 'idle'), stay = held(z);
      let warned = -1, hit = -1;
      for (let t = 0; t < LAP.seconds && hit < 0; t += 1 / 60) { run(1 / 61, {}, () => { stay(); w.player.health = 100; }); if (warned < 0 && events.some((e) => e.type === 'trainComes' && e.x === x)) warned = t; if (z.health <= 0) hit = t; }
      expect(hit, `track ${x}`).toBeGreaterThan(-1);
      expect(warned).toBeLessThan(hit);
    }
    expect(trackAt(trainAt(0, 0)).y).toBeLessThan(1);
  });

  it('hurt a player who stands on the track, but do not kill one in full health', () => {
    const { w, run, has } = at(82, -120);
    for (let t = 0; t < 30 && !has('trainHits'); t++) run(1);
    expect(has('trainHits')).toBe(true);
    expect(w.player.dead).toBe(false);
    expect(Math.abs(w.player.x - 82)).toBeGreaterThan(1.1);
  });

  it('empty a seat among the dolls while nobody looks', () => {
    const { w, run } = at(48, -46);
    run(0.1);
    expect(w.fair!.dolls).toEqual({ seen: true, gone: false });
    w.player.x = 48.4 + DOLLS.away + 1; run(0.1);
    expect(w.fair!.dolls.gone).toBe(true);
  });

  it('let the doubles out of the mirrors, the late one last', () => {
    for (const o of PARK.doubles!) {
      const { w, has, run } = at(o.x + 0.4, o.z + 3, { ...EMPTY, doubles: [o] });
      run(0.5);
      expect(has('doubleSteps')).toBe(!o.late);
      run(1.2);
      expect(has('doubleSteps')).toBe(true);
      expect(has('mirrorLags')).toBe(!!o.late);
      const z = w.zombies.find((q) => q.kind === 'double')!;
      expect(z.z).toBeGreaterThan(o.z);
      expect(w.nav.distancesTo(w.player.x, w.player.z)(z.x, o.z + 1.6)).toBeLessThan(12);
    }
  });
});

describe('the Ferris wheel', () => {
  it('waits, breaks loose, and catches nobody who keeps running', () => {
    const { w, run, has } = at(9, -158);
    run(2);
    expect(w.fair!.wheel.state).toBe('stands');
    // A straight run past everything that lies about.
    const p = w.player, goal = w.nav.distancesTo(116, -174);
    let closest = Infinity;
    for (let i = 0; i < 60 * 26; i++) {
      let best = 0, least = Infinity;
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, d = goal(p.x + Math.sin(a) * 1.2, p.z + Math.cos(a) * 1.2); if (d < least) { least = d; best = a; } }
      run(1 / 61, goal(p.x, p.z) > 2 ? { moveX: Math.sin(best), moveZ: Math.cos(best) } : {});
      if (p.z > -164) closest = Math.min(closest, p.x - w.fair!.wheel.x);
    }
    expect(closest).toBeLessThan(16);
    expect(has('wheelBreaks')).toBe(true);
    expect(has('wheelHits')).toBe(false);
    run(20);
    expect(w.fair!.wheel).toMatchObject({ state: 'lies', x: WHEEL.falls });
    expect(has('fenceBursts')).toBe(true);
  }, 60_000);

  it('hits whoever stands still, crushes the dead and what stands in its way, and leaves the way open', () => {
    const { w, events, run, has } = at(30, -158), z = w.addZombie('strongman', 44, -157, 'idle'), before = w.colliders.length;
    run(20);
    expect(has('wheelHits')).toBe(true);
    expect(w.player.dead).toBe(false);
    expect(z.health).toBeLessThanOrEqual(0);
    run(25);
    expect(events.filter((e) => e.type === 'wheelCrushes').length).toBeGreaterThan(10);
    expect(w.colliders.length).toBeLessThan(before - 10);
    expect(w.nav.distancesTo(116, -180)(20, -158)).toBeLessThan(140);
  });

  it('spares whoever stands in an alcove', () => {
    const { w, run, has } = at(53, -169);
    w.fair!.wheel.state = 'breaks';
    run(40);
    expect(has('wheelHits')).toBe(false);
    expect(w.player.health).toBe(100);
  });

  it('lies already where a start at the boss begins, and nothing else goes on', () => {
    const w = new World(PARK, 1, null, true);
    expect(w.fair!.wheel.state).toBe('lies');
    expect(w.fair!.rows).toBe(WELCOME.rows);
    expect(w.zombies.filter((z) => z.state === 'rides')).toHaveLength(0);
    for (let i = 0; i < 120; i++) w.step(NO_INPUT, 1 / 60);
    expect(w.player.dead).toBe(false);
  });
});

describe('the dead of the park', () => {
  const open = { x: 116, z: -120 };

  it('a strongman throws his barbell, and goes to get it', () => {
    const { w, run, has } = at(open.x, open.z), z = w.addZombie('strongman', open.x, open.z + 8);
    run(5, {}, () => { w.player.health = 100; w.player.x = open.x; w.player.z = open.z; });
    run(9, {}, () => { w.player.health = 100; w.player.x = open.x + 14; w.player.z = open.z; });
    expect(has('strongThrows')).toBe(true);
    expect(has('barbellLands')).toBe(true);
    expect(has('barbellTaken') || z.barbell === 'held').toBe(true);
  });

  it('a clown car lets out a clown after the other, and blows up', () => {
    const { w, events, run } = at(open.x, open.z), z = w.addZombie('clowncar', open.x, open.z + 16);
    run(12, {}, () => { w.player.health = 100; });
    const beats = events.flatMap((e) => (e.type === 'clownCar' ? [e.beat] : []));
    expect(beats.filter((b) => b === 'out').length).toBe(8);
    w.damageZombie(z, 1e6, 0, 0, null); run(0.1);
    expect(events.some((e) => e.type === 'clownCar' && e.beat === 'blows')).toBe(true);
  });

  it('stilts break before whoever stands on them, and then they crawl', () => {
    const { w, events, run } = at(open.x, open.z), z = w.addZombie('stilts', open.x, open.z + 12), whole = z.health;
    w.damageZombie(z, STILTS.wood + 1, 0, 0, null);
    expect(z.health).toBe(whole);
    run(2);
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['topples', 'toppled']));
    expect(z.crawls).toBe(true);
  });

  it('a thrower throws three knives at once and keeps away', () => {
    const { w, run, has } = at(open.x, open.z), z = w.addZombie('knives', open.x, open.z + 8);
    let most = 0;
    run(5, {}, () => { most = Math.max(most, w.flying.length); w.player.health = 100; });
    expect(has('knivesThrown')).toBe(true);
    expect(most).toBe(3);
    expect(Math.hypot(z.x - w.player.x, z.z - w.player.z)).toBeGreaterThan(3);
  });

  it('a balloon seller lets go of balloons, and they pop when shot', () => {
    const { w, run, has } = at(open.x, open.z); w.addZombie('balloons', open.x, open.z + 10);
    run(8, {}, () => { w.player.health = 100; });
    expect(has('balloonGoes')).toBe(true);
    if (!w.balloons.length) run(3);
    const [b] = w.balloons;
    if (b) { shootBalloons(w, b.x - 1, b.z, 1, 0, 3); run(0.1); }
    expect(has('balloonPops')).toBe(true);
  });

  it('a contortionist waits in a box', () => {
    const o = PARK.boxed![0], { w, run, has } = at(o.x, o.z + 8, { ...EMPTY, boxed: [o] });
    run(0.5);
    expect(has('unfolds')).toBe(false);
    w.player.z = o.z + 3; run(0.3);
    expect(has('unfolds')).toBe(true);
    run(3, {}, () => { w.player.health = 100; });
    expect(w.zombies.find((z) => z.kind === 'folded')).toBeTruthy();
    expect(within(AREAS.midway, w.zombies[0].x, w.zombies[0].z)).toBe(true);
    expect(BUMPERS.on).toBeGreaterThan(0);
  });
});

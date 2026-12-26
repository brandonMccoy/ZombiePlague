import { describe, expect, it } from 'vitest';
import { ATTENDANT, ATTENDANT_ATTACKS, ATTENDANT_DEATH, ATTENDANT_SCENE, SWARM } from '../src/data/attendant';
import { GARAGE } from '../src/data/garage';
import { PLAYER } from '../src/data/player';
import { within } from '../src/data/level';
import { distanceTo } from '../src/sim/collision';
import { NO_INPUT, World, type GameEvent } from '../src/sim/world';
import { bout, EMPTY_ROOF } from './attendantfight';

const STEP = 1 / 60, roof = GARAGE.roof!, { lot } = roof;
const run = (w: World, seconds: number, each: () => void = () => {}): GameEvent[] => { const out: GameEvent[] = []; for (let t = 0; t < seconds; t += STEP) { each(); w.step(NO_INPUT, STEP); out.push(...w.drainEvents()); } return out; };
const safe = (w: World) => () => { w.player.health = 100; };
/** Right before the first blow. */
function meet(seed = 1): World {
  const w = new World(EMPTY_ROOF, seed, null, true);
  for (let i = 0; i < 1200 && w.attendant?.phase !== 'fight'; i++) { w.player.health = 100; w.step(NO_INPUT, STEP); }
  w.drainEvents();
  return w;
}
const slay = (w: World) => w['damageZombie'](w.attendant!.zombie, 1e6, 0, 0, null);
/** Nothing else comes between while one attack is looked at. */
const only = (w: World) => { Object.assign(w.attendant!['waits'], { leap: 99, roll: 99, throw: 99, call: 99 }); w.attendant!['pause'] = 9; };

describe('getting to the attendant', () => {
  it('shuts the gate behind the player, saves a checkpoint, and plays the opening once', () => {
    const w = new World(EMPTY_ROOF);
    w.player.x = roof.way.x - 4; w.player.z = (roof.way.z0 + roof.way.z1) / 2;
    const events: GameEvent[] = [];
    for (let i = 0; i < 240 && !w.gates.way; i++) { w.step({ ...NO_INPUT, moveX: 1 }, STEP); events.push(...w.drainEvents()); }
    expect(events.filter((e) => e.type === 'checkpoint')).toEqual([{ type: 'checkpoint', again: false }]);
    const scene = run(w, ATTENDANT_SCENE.waits + ATTENDANT_SCENE.ends + 0.2, safe(w));
    expect(scene.some((e) => e.type === 'checkpoint' && e.again)).toBe(true);
    expect(scene.flatMap((e) => (e.type === 'attendantScene' ? [e.beat] : []))).toEqual(['bite', 'shove', 'skull', 'knees', 'grow', 'grow', 'grow', 'grow', 'whole']);
    expect(w.attendant!.phase).toBe('fight');
    expect(w.beaten).toBe(false);
  });

  it('starts right there from the checkpoint and from level selection', () => {
    const w = new World(GARAGE, 1, null, true);
    run(w, ATTENDANT_SCENE.waits + 0.5, safe(w));
    expect(w.gates.way).toBeTruthy();
    expect(w.attendant!.phase).toBe('enter');
  });

  it('lets the player only watch while he changes, and go on to the fight with a dodge', () => {
    const w = new World(EMPTY_ROOF, 1, null, true);
    run(w, ATTENDANT_SCENE.waits + 0.5);
    const { x } = w.player;
    for (let i = 0; i < 60; i++) w.step({ ...NO_INPUT, moveX: 1, fire: true }, STEP);
    expect(w.player.x).toBeCloseTo(x, 1);
    slay(w);
    expect(w.attendant!.alive).toBe(true);
    w.step({ ...NO_INPUT, dodge: true }, STEP);
    expect(w.attendant!.time).toBeGreaterThanOrEqual(ATTENDANT_SCENE.whole - 0.1);
  });

  it('leaves no other zombie about but those he calls', () => {
    const w = new World(GARAGE);
    w.player.x = roof.way.x + 4; w.player.z = -34;
    for (const [i, kind] of (['walker', 'runner', 'brute'] as const).entries()) w.addZombie(kind, roof.way.x - 3 - i, -34);
    run(w, ATTENDANT_SCENE.waits + 6, () => { w.player.invulnerable = 9; });
    expect(w.zombies.map((z) => z.kind)).toEqual(['attendant']);
    run(w, 30, () => { w.player.invulnerable = 9; if (w.zombies.some((z) => z.kind !== 'attendant' && !['walker', 'runner'].includes(z.kind))) throw new Error('Somebody else came'); });
  }, 30_000);

  it('offers cards against bosses in this level', () => {
    const w = new World(EMPTY_ROOF);
    w.progression.addXp(500); w.openOffer();
    expect(w.offer!.some((c) => c?.boss)).toBe(true);
  });
});

describe('the fight', () => {
  it('shows where a leap comes down, settles on it halfway, and grows the shadow to the ground it breaks', () => {
    const w = meet(), h = w.attendant!, p = w.player;
    only(w); h['begin']('leap'); h['row'] = 1;
    let spot: { x: number; z: number } | null = null, high = 0, last = 0, landed = 0;
    run(w, 3, () => {
      p.health = 100; p.invulnerable = 9;
      if (!h.airborne) return;
      high = Math.max(high, h.y);
      if (h.t > ATTENDANT_ATTACKS.leap.aims + 0.02) { if (spot) { expect(h.aim).toEqual(spot); expect(h.shadow).toBeGreaterThanOrEqual(last - 1e-9); } spot = { ...h.aim }; last = h.shadow; p.x = lot.x0 + 3; p.z = lot.z1 - 3; }
      landed = h.shadow;
    });
    expect(high).toBeGreaterThan(9);
    expect(landed).toBeGreaterThan(ATTENDANT_ATTACKS.leap.radius * 0.9);
    expect(h.x).toBeCloseTo(spot!.x, 1);
  });

  it.each([[0, true], [3.5, true], [5.6, false]] as const)('lands on somebody %f m from the middle: %s', (d, hit) => {
    const w = meet(), h = w.attendant!, p = w.player;
    only(w); h['begin']('leap'); h['row'] = 1;
    let least = 100;
    run(w, 2.6, () => { if (h.airborne && h.t > 0.55) { p.x = h.aim.x + (h.aim.x > 415 ? -d : d); p.z = h.aim.z; } else if (!h.airborne && h.actPhase === 'windup') { p.health = 100; p.armor = 0; } least = Math.min(least, p.health); });
    expect(least < 100).toBe(hit);
  });

  it.each(['swipe', 'slam'] as const)('hits with a %s, but not somebody who rolls', (act) => {
    for (const rolls of [false, true]) {
      const w = meet(), h = w.attendant!, p = w.player;
      only(w); p.x = h.x + Math.sin(h.heading) * 3.2; p.z = h.z + Math.cos(h.heading) * 3.2; p.health = 100; p.armor = 0;
      h['begin'](act);
      let rolled = false;
      for (let i = 0; i < 75; i++) { const dodge: boolean = rolls && !rolled && h.threatens(0.15); rolled ||= dodge; w.step({ ...NO_INPUT, dodge, moveX: dodge ? -Math.cos(h.heading) : 0, moveZ: dodge ? Math.sin(h.heading) : 0 }, STEP); }
      expect(p.health < 100, `rolls: ${rolls}`).toBe(!rolls);
    }
  });

  it('rolls much faster than he runs, off the walls, and reels in the end', () => {
    const w = meet(), h = w.attendant!, seen: GameEvent[] = [];
    only(w); h['bounces'] = 2; h['begin']('roll');
    let fast = 0;
    seen.push(...run(w, 11, () => { w.player.health = 100; w.player.invulnerable = 9; only(w); if (h.rolling) fast = Math.max(fast, h.speed); expect(within(lot, h.x, h.z)).toBe(true); }));
    expect(fast).toBeGreaterThan(11);
    expect(seen.filter((e) => e.type === 'attendantRolls' && e.bounce).length).toBe(3);
    expect(seen.some((e) => e.type === 'attendantHit' && e.act === 'reel')).toBe(true);
  });

  it('throws a car where the player goes, which stays as something to hide behind', () => {
    const w = meet(4), h = w.attendant!, events: GameEvent[] = [];
    only(w); h['waits'].throw = 0; h['pause'] = 0;
    w.player.x = 406; w.player.z = -36;
    events.push(...run(w, 12, () => { w.player.health = 100; w.player.invulnerable = 9; }));
    const taken = events.find((e) => e.type === 'carTaken'), lands = events.find((e) => e.type === 'carLands');
    expect(taken).toBeTruthy(); expect(lands).toBeTruthy();
    const car = w.roofCars.find((c) => c.id === (taken as { id: number }).id)!;
    expect(['parked', 'flat']).toContain(car.state);
    expect(w.colliders.includes(car.shape)).toBe(car.state === 'parked');
  });

  it('calls walkers and runners that climb over the wall, and never too many', () => {
    const w = meet(), h = w.attendant!;
    only(w); h['begin']('call');
    let most = 0, climbing = 0;
    const events = run(w, 8, () => { w.player.health = 100; w.player.invulnerable = 9; only(w); most = Math.max(most, w.zombies.length - 1); climbing = Math.max(climbing, w.zombies.filter((z) => z.climb !== undefined).length); });
    expect(events.filter((e) => e.type === 'swarmClimbs').length).toBe(SWARM.many[0]);
    expect(climbing).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(SWARM.most);
    expect(new Set(w.zombies.map((z) => z.kind))).toEqual(new Set(['attendant', 'walker', 'runner']));
    expect(w.zombies.every((z) => z.climb === undefined && within(lot, z.x, z.z))).toBe(true);
  });

  it('never shuts the player in, whatever is thrown and broken', () => {
    for (const seed of [3, 5]) {
      const w = meet(seed), h = w.attendant!, p = w.player;
      run(w, 40, () => {
        p.health = 100; p.invulnerable = 9; h.zombie.health = h.zombie.fullHealth * 0.3; Object.assign(h['waits'], { call: 99 });
        // Goes round the arena, to have cars thrown everywhere.
        const a = w.time * 0.5; p.x = 415 + Math.sin(a) * 9; p.z = -21 + Math.cos(a) * 14; w.unstick(p);
        if (!within(lot, p.x, p.z)) throw new Error('Out of the arena');
        for (const c of w.roofCars) if (c.state === 'parked' && distanceTo(c.shape, p.x, p.z) < PLAYER.radius - 0.12) throw new Error('Stuck in a car');
      });
      for (const c of w.colliders) if (c.kind === 'box' && c.surface === 'car') expect(distanceTo(c, (roof.leave.x0 + roof.leave.x1) / 2, roof.leave.z1)).toBeGreaterThan(0.45);
      const way = w.nav.distancesTo((roof.leave.x0 + roof.leave.x1) / 2, (roof.leave.z0 + roof.leave.z1) / 2);
      for (let x = lot.x0 + 1.5; x < lot.x1 - 1; x += 1.5) for (let z = lot.z0 + 1.5; z < lot.z1 - 1; z += 1.5) if (w.nav.isOpen(x, z)) expect(way(x, z), `${seed}: ${x}, ${z}`).toBeLessThan(Infinity);
    }
  }, 60_000);

  it('can be won with a pistol', () => { expect([1, 2, 3].map((seed) => bout(seed, 'pistol', 0.8)).filter((b) => b.won).length).toBeGreaterThan(1); }, 120_000);
  it('is lost by someone who stands still', () => { const w = meet(); for (let i = 0; i < 3600 && !w.player.dead; i++) w.step(NO_INPUT, STEP); expect(w.player.dead).toBe(true); });
});

describe('his end', () => {
  it('wins the level at once, takes the swarm with him, leaves the body, and opens the stairs', () => {
    const w = meet(), h = w.attendant!;
    h['begin']('call');
    run(w, 5, () => { w.player.health = 100; w.player.invulnerable = 9; });
    expect(w.zombies.length).toBeGreaterThan(3);
    // One has only just begun to climb, and one stands right beside the player.
    const low = w.addZombie('walker', roof.climbs[0].x, roof.climbs[0].z, 'climb'); low.climb = 0;
    w.addZombie('runner', w.player.x + 1.5, w.player.z);
    slay(w);
    expect(w.won).toBe(true);
    run(w, 2 * STEP);
    expect(w.zombies.length).toBe(0);
    const events = run(w, ATTENDANT_DEATH.opens + 0.2);
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['attendantFell', 'attendantTears', 'roofOpens']));
    expect(w.zombies.length).toBe(0);
    expect(w.colliders.some((c) => c.kind === 'circle' && c.r === ATTENDANT_DEATH.radius && Math.hypot(c.x - h.x, c.z - h.z) < 0.01)).toBe(true);
    expect(w.beaten).toBe(false);
    w.player.x = (roof.leave.x0 + roof.leave.x1) / 2; w.player.z = (roof.leave.z0 + roof.leave.z1) / 2;
    run(w, 0.1);
    expect(w.beaten).toBe(true);
    expect(ATTENDANT.health).toBeGreaterThan(1000);
  });
});

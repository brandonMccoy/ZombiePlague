import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { BURST, PUDDLE, ZOMBIES } from '../src/data/zombies';
import { NO_INPUT, puddleRadius, World, type GameEvent, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [],
};
/** Steps the game and returns what happened. */
const run = (w: World, input: Partial<PlayerInput>, seconds: number, each = () => {}): GameEvent[] => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.step({ ...NO_INPUT, ...input }, 1 / 60); each(); }
  return w.drainEvents();
};
const DRY = PUDDLE.lasts + PUDDLE.evaporates;
const withPuddle = (x = 0) => {
  const w = new World(EMPTY);
  w.puddles.push({ id: 999, x, z: 0, age: PUDDLE.spread });
  return w;
};

describe('bloater', () => {
  it('is slower than a walker', () => expect(ZOMBIES.bloater.speed).toBeLessThan(ZOMBIES.walker.speed));

  it('walks up, spasms, then bursts and leaves acid', () => {
    const w = new World(EMPTY), z = w.addZombie('bloater', 6, 0);
    let spasms = 0;
    const events = run(w, {}, 6, () => { if (w.zombies.includes(z) && z.state === 'windup') spasms += 1 / 60; });
    expect(spasms).toBeCloseTo(ZOMBIES.bloater.windup, 1);
    expect(events.filter((e) => e.type === 'burst')).toHaveLength(1);
    expect(w.zombies).toHaveLength(0);
    expect(w.puddles).toHaveLength(1);
    expect(w.player.health).toBeLessThanOrEqual(100 - ZOMBIES.bloater.damage);
    // Letting it blow itself up earns nothing.
    expect(w.kills).toBe(0);
    expect(w.progression.xp).toBe(0);
  });

  it('can be escaped by backing off during the spasms', () => {
    const w = new World(EMPTY), z = w.addZombie('bloater', 2.6, 0);
    run(w, {}, 0.5);
    expect(z.state).toBe('windup');
    run(w, { moveX: -1 }, 2);
    expect(w.puddles).toHaveLength(1);
    expect(w.player.health).toBe(100);
  });

  it('bursts where it is shot dead, for XP', () => {
    const w = new World(EMPTY);
    w.addZombie('bloater', 9, 0);
    run(w, { aimX: 1, fire: true }, 3);
    expect(w.kills).toBe(1);
    expect(w.puddles).toHaveLength(1);
    expect(w.player.health).toBe(100);
  });

  it('hurts zombies next to it, sets off other bloaters, and spares those behind a wall', () => {
    const w = new World({ ...EMPTY, buildings: [{ x0: 13.2, z0: -5, x1: 14, z1: 5, h: 3, color: 0 }] });
    w.addZombie('bloater', 9, 0, 'idle').health = 1;
    w.addZombie('bloater', 11, 0, 'idle').health = 1;
    const walker = w.addZombie('walker', 9, 2, 'idle'), hidden = w.addZombie('walker', 14.6, 0, 'idle');
    // Past the end of the burst that kills them.
    const events = run(w, { aimX: 1, fire: true }, 0.4);
    expect(events.filter((e) => e.type === 'burst')).toHaveLength(2);
    expect(walker.health).toBe(ZOMBIES.walker.health - BURST.zombieDamage - BURST.zombieElemental.acid);
    expect(hidden.health).toBe(ZOMBIES.walker.health);
  });
});

describe('acid puddle', () => {
  it('keeps hurting for as long as the player stands in it', () => {
    const w = withPuddle();
    run(w, {}, 1.9);
    expect(w.player.health).toBe(100 - 4 * PUDDLE.damage);
  });

  it('hurts a player walking through, and stops once they are out', () => {
    const w = withPuddle(4);
    run(w, { moveX: 1 }, 2);
    const { health } = w.player;
    expect(health).toBeLessThan(100);
    run(w, {}, 2);
    expect(w.player.health).toBe(health);
  });

  it('does not shield the player from bites', () => {
    const w = withPuddle();
    run(w, {}, 0.1);
    const { health } = w.player;
    w.damagePlayer(10);
    expect(w.player.health).toBe(health - 10);
  });

  it('shrinks until it is gone and harmless', () => {
    const at = (age: number) => puddleRadius({ id: 1, x: 0, z: 0, age });
    expect(at(PUDDLE.lasts)).toBeCloseTo(PUDDLE.radius);
    expect(at(PUDDLE.lasts + PUDDLE.evaporates / 2)).toBeLessThan(PUDDLE.radius * 0.75);
    expect(at(DRY)).toBe(0);
    const w = withPuddle();
    run(w, { moveX: 1 }, 1);
    run(w, {}, DRY);
    expect(w.puddles).toHaveLength(0);
    const { health } = w.player;
    run(w, { moveX: -1 }, 2);
    expect(w.player.health).toBe(health);
  });
});

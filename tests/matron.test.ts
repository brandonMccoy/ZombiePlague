import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { BROOD, DIRECTOR, ZOMBIES } from '../src/data/zombies';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [],
};
const run = (w: World, input: Partial<PlayerInput>, seconds: number, each = () => {}): GameEvent[] => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.step({ ...NO_INPUT, ...input }, 1 / 60); each(); }
  return w.drainEvents();
};
const crawlers = (w: World) => w.zombies.filter((z) => z.kind === 'crawler');

describe('matron', () => {
  it('has medium health, and her crawlers die to one bullet', () => {
    expect(ZOMBIES.matron.health).toBeGreaterThan(ZOMBIES.walker.health);
    expect(ZOMBIES.matron.health).toBeLessThan(ZOMBIES.brute.health);
    expect(ZOMBIES.crawler.health).toBeLessThanOrEqual(11);
  });

  it('bursts well short of the player, without acid, and throws out her brood', () => {
    const w = new World(EMPTY);
    w.addZombie('matron', 9, 0);
    let at = 0;
    const events = run(w, {}, 5, () => { if (!at && crawlers(w).length) { at = w.time; expect(crawlers(w)).toHaveLength(BROOD.count); expect(w.player.health).toBe(100); } });
    const burst = events.find((e) => e.type === 'burst');
    expect(burst).toMatchObject({ kind: 'matron' });
    expect(burst!.type === 'burst' && Math.hypot(burst!.x, burst!.z)).toBeGreaterThan(4);
    expect(w.puddles).toHaveLength(0);
    expect(w.kills).toBe(0);
  });

  it('throws out her brood when shot dead too', () => {
    const w = new World(EMPTY);
    w.addZombie('matron', 14, 0, 'idle').health = 1;
    run(w, { aimX: 1, fire: true }, 0.2);
    expect(w.kills).toBe(1);
    expect(crawlers(w)).toHaveLength(BROOD.count);
  });

  it('keeps the brood safe in the air, then sends it after the player from all sides', () => {
    const w = new World(EMPTY), z = w.addZombie('matron', 8, 0, 'idle');
    z.health = 1;
    w.giveWeapon('shotgun');
    // Several pellets hit at once, and those after the fatal one must not touch the crawlers.
    run(w, { aimX: 1, fire: true }, 0.1);
    expect(crawlers(w)).toHaveLength(BROOD.count);
    run(w, {}, BROOD.flight);
    const out = crawlers(w).map((c) => Math.hypot(c.x - 8, c.z));
    expect(Math.min(...out)).toBeGreaterThan(0.8);
    expect(crawlers(w).some((c) => c.z > 0.5) && crawlers(w).some((c) => c.z < -0.5)).toBe(true);
    run(w, {}, 5);
    expect(w.player.health).toBeLessThan(100);
  });

  it('never fills the street past the limit', () => {
    const w = new World(EMPTY);
    for (let i = 0; i < 6; i++) w.addZombie('matron', 15 + i * 6, 12, 'idle').health = 1;
    for (const z of [...w.zombies]) { z.state = 'windup'; z.timer = 0; }
    run(w, {}, 0.1);
    expect(crawlers(w)).toHaveLength(BROOD.maxCrawlers);
  });

  it('keeps crawlers inside the walls when she bursts beside one', () => {
    const wall = { x0: 8.7, z0: -6, x1: 14, z1: 6, h: 3, color: 0 };
    const w = new World({ ...EMPTY, buildings: [wall] });
    w.addZombie('matron', 8, 0, 'idle').health = 1;
    run(w, { aimX: 1, fire: true }, 0.2);
    run(w, {}, 0.6);
    expect(crawlers(w)).toHaveLength(BROOD.count);
    expect(crawlers(w).filter((c) => c.x > wall.x0 && c.x < wall.x1 && Math.abs(c.z) < 6)).toEqual([]);
    expect(crawlers(w).filter((c) => c.x >= wall.x1)).toEqual([]);
  });

  it('is the only source of crawlers', () => {
    expect(DIRECTOR.weights.crawler).toEqual({ base: 0, perMinute: 0 });
  });
});

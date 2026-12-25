import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { WAY_OUT } from '../src/data/wayout';
import { DIRECTOR, ZOMBIES } from '../src/data/zombies';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [],
};
const run = (w: World, input: Partial<PlayerInput>, seconds: number, each = () => {}): GameEvent[] => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.step({ ...NO_INPUT, ...input }, 1 / 60); each(); }
  return w.drainEvents();
};

describe('dog', () => {
  it('runs the player down', () => {
    expect(ZOMBIES.dog.speed * 0.9).toBeGreaterThan(5.2);
    const w = new World(EMPTY);
    w.addZombie('dog', 14, 0);
    const events = run(w, { moveX: -1 }, 25);
    expect(events.some((e) => e.type === 'zombieLeap')).toBe(true);
  });

  it('crouches, leaps and bites once', () => {
    const w = new World(EMPTY), z = w.addZombie('dog', 8, 0), seen: string[] = [];
    const events = run(w, {}, 2.2, () => { if (seen.at(-1) !== z.state) seen.push(z.state); });
    expect(seen.slice(0, 4)).toEqual(['chase', 'windup', 'leap', 'recover']);
    expect(events.filter((e) => e.type === 'playerHurt')).toHaveLength(1);
    expect(w.player.health).toBe(100 - ZOMBIES.dog.damage);
  });

  it('misses a player who steps aside once it has jumped', () => {
    const w = new World(EMPTY), z = w.addZombie('dog', 8, 0);
    let side = 0;
    for (let t = 0; t < 2.5 && z.state !== 'recover'; t += 1 / 60) {
      if (z.state === 'leap' || (z.state === 'windup' && z.timer < 0.12)) side = 1;
      w.step({ ...NO_INPUT, moveZ: side }, 1 / 60);
    }
    expect(z.state).toBe('recover');
    expect(w.player.health).toBe(100);
  });

  it('falls to two pistol bullets', () => {
    const w = new World(EMPTY);
    w.addZombie('dog', 9, 0, 'idle');
    const events = run(w, { aimX: 1, fire: true }, 0.8);
    expect(events.filter((e) => e.type === 'zombieHit')).toHaveLength(2);
    expect(w.kills).toBe(1);
  });

  it('does not leap at a player behind a wall', () => {
    const w = new World({ ...EMPTY, buildings: [{ ...LEVEL.buildings[0], x0: 1, x1: 2, z0: -8, z1: 8 }] }), z = w.addZombie('dog', 3, 0);
    w.step(NO_INPUT, 1 / 60);
    expect(z.state).toBe('chase');
  });

  it('arrives as a pack', () => {
    const saved = structuredClone(DIRECTOR.weights);
    for (const k of Object.keys(saved) as (keyof typeof saved)[]) DIRECTOR.weights[k] = { base: k === 'dog' ? 1 : 0, perMinute: 0 };
    const w = new World({ ...EMPTY, goal: WAY_OUT.goal, spawns: [{ x: 30, z: 0 }] });
    for (let t = 0; t < DIRECTOR.graceTime + 1 && !w.zombies.length; t += 1 / 60) w.step(NO_INPUT, 1 / 60);
    Object.assign(DIRECTOR.weights, saved);
    expect(w.zombies.map((z) => z.kind)).toEqual(['dog', 'dog', 'dog']);
  });
});

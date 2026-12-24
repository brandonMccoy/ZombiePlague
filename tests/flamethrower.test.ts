import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { AILMENTS } from '../src/data/elements';
import { WEAPONS } from '../src/data/weapons';
import { resolveCircle } from '../src/sim/collision';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [],
};
const DEF = WEAPONS.flamethrower, FIRE = { aimX: 1, fire: true };
const armed = (level = EMPTY) => { const w = new World(level); w.giveWeapon('flamethrower'); return w; };
const run = (w: World, input: Partial<PlayerInput>, seconds: number, each = () => {}): GameEvent[] => {
  for (let t = 0; t < seconds - 1e-6; t += 1 / 60) { w.step({ ...NO_INPUT, ...input }, 1 / 60); each(); }
  return w.drainEvents();
};

describe('flamethrower', () => {
  it('uses fuel at its own rate', () => {
    const w = armed();
    expect(run(w, FIRE, 3).filter((e) => e.type === 'shot').length).toBeCloseTo(DEF.fireRate * 3, -0.5);
  });

  it('reaches a whole crowd, but not far', () => {
    const w = armed(), near = [4, 5, 6].map((x) => w.addZombie('walker', x, 0, 'idle')), far = w.addZombie('walker', DEF.range + 3, 0, 'idle');
    for (const z of near) z.health = 1000;
    run(w, FIRE, 0.6);
    for (const z of near) expect(z.ailing.active.fire).toBeDefined();
    expect(far.ailing.buildup.fire).toBe(0);
  });

  it('does not burn through walls', () => {
    const w = armed({ ...EMPTY, buildings: [{ x0: 2, z0: -5, x1: 3, z1: 5, h: 3, color: 0 }] }), z = w.addZombie('walker', 5, 0, 'idle');
    run(w, FIRE, 1);
    expect(z.ailing.buildup.fire).toBe(0);
  });

  it('leaves them burning after the trigger is let go, without the fire upgrade', () => {
    const w = armed(), z = w.addZombie('walker', 6, 0, 'idle');
    z.health = 1000;
    while (!z.ailing.active.fire) w.step({ ...NO_INPUT, ...FIRE }, 1 / 60);
    w.drainEvents();
    const before = z.health;
    const events = run(w, {}, AILMENTS.fire.seconds + 0.2);
    expect(events.filter((e) => e.type === 'burn')).toHaveLength(6);
    expect(before - z.health).toBeCloseTo(AILMENTS.fire.damage * AILMENTS.fire.seconds, 5);
    expect(z.ailing.active.fire).toBeUndefined();
  });

  it('counts a kill by the fire it left behind', () => {
    const w = armed(), z = w.addZombie('walker', 6, 0, 'idle');
    z.health = 1000;
    while (!z.ailing.active.fire) w.step({ ...NO_INPUT, ...FIRE }, 1 / 60);
    z.health = 1;
    run(w, {}, 1);
    expect(w.kills).toBe(1);
  });

  it('lies somewhere the player can reach', () => {
    const w = new World({ ...LEVEL, zombies: [] }), at = LEVEL.weapons.find((p) => p.weapon === 'flamethrower')!, spot = { x: at.x, z: at.z };
    resolveCircle(w.colliders, spot, 0.4);
    expect(spot).toEqual({ x: at.x, z: at.z });
  });
});

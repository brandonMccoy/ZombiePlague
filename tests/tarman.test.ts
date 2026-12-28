import { describe, expect, it } from 'vitest';
import { movesOf } from '../src/data/gallery';
import { DEN } from '../src/data/ratden';
import { UNDERCITY } from '../src/data/undercity';
import { ZOMBIES, type ZombieDef } from '../src/data/zombies';
import { NO_INPUT, World, type GameEvent, type Zombie } from '../src/sim/world';

const DEF: ZombieDef = ZOMBIES.tarman, STEP = 1 / 60, EMPTY = { ...UNDERCITY, zombies: [], spawns: [], props: [] };
/** Alone with him in the first tunnel. */
function meet(gap = 6): { w: World; z: Zombie; events: GameEvent[]; run(seconds: number): void } {
  const w = new World(EMPTY), z = w.addZombie('tarman', w.player.x + gap, w.player.z), events: GameEvent[] = [];
  return { w, z, events, run(seconds) { for (let t = 0; t < seconds - 1e-6; t += STEP) { w.player.health = 100; w.step(NO_INPUT, STEP); events.push(...w.drainEvents()); } } };
}
const count = (events: GameEvent[], type: GameEvent['type']) => events.filter((e) => e.type === type).length;

describe('the tar man', () => {
  it('walks like a walker and takes as much as a brute', () => {
    expect(DEF.speed).toBe(ZOMBIES.walker.speed);
    expect(DEF.health).toBe(ZOMBIES.brute.health);
    expect(UNDERCITY.zombies.filter((z) => z.zombie === 'tarman')).toHaveLength(1);
  });

  it('drops to a knee instead of dying, stays down for ten seconds and comes again', () => {
    const { w, z, events, run } = meet(30);
    w.damageZombie(z, DEF.health - 1, 0, 0, null);
    expect(z.state).not.toBe('kneel');
    w.damageZombie(z, 1, 0, 0, null);
    expect(z.state).toBe('kneel');
    run(0.1);
    const { x, z: north } = z;
    run(9.8);
    expect(z.state).toBe('kneel');
    expect(count(events, 'zombieRises')).toBe(0);
    expect(Math.hypot(z.x - x, z.z - north)).toBeLessThan(0.05);
    run(0.2);
    expect(count(events, 'zombieRises')).toBe(1);
    run(DEF.kneels!.rises);
    expect(z.state).toBe('chase');
    expect(z.health).toBe(z.fullHealth);
    run(2);
    expect(Math.hypot(z.x - x, z.z - north)).toBeGreaterThan(2);
    expect(w.zombies).toContain(z);
    expect([w.kills, count(events, 'zombieDied')]).toEqual([0, 0]);
  });

  it('cannot be hurt, set on fire or knocked over while he is down', () => {
    const { w, z, run } = meet(30);
    w.damageZombie(z, 1e6, 0, 0, null, { fire: 500 });
    expect(z.ailing.active.fire).toBeFalsy();
    for (let i = 0; i < 20; i++) { w.damageZombie(z, 1e6, 0, 20, null, { fire: 500, ice: 500 }); run(0.25); }
    expect(z.state).toBe('kneel');
    expect(z.timer).toBeCloseTo(DEF.kneels!.seconds + DEF.kneels!.rises - 5, 1);
    expect([z.ailing.active.fire, z.ailing.active.ice].some(Boolean)).toBe(false);
  });

  it('is worth points only the first time', () => {
    const { w, z, events, run } = meet(40);
    for (let i = 0; i < 2; i++) { w.damageZombie(z, 1e6, 0, 0, null); run(11.4); }
    expect(events.filter((e) => e.type === 'zombieKneels').map((e) => (e as { xp: number }).xp > 0)).toEqual([true, false]);
  });

  it('hurts the player on his feet, and not on his knee', () => {
    const { w, z, run } = meet(1.1), hurt = () => { w.player.health = 100; for (let i = 0; i < 90; i++) w.step(NO_INPUT, STEP); return w.player.health < 100; };
    expect(hurt()).toBe(true);
    run(1);
    w.damageZombie(z, 1e6, 0, 0, null);
    expect(hurt()).toBe(false);
  });

  it('stays outside the chamber of the Rat King, whose fight begins all the same', () => {
    const den = UNDERCITY.den!, w = new World(EMPTY);
    w.player.x = den.x - 24; w.player.z = den.z;
    const z = w.addZombie('tarman', den.x - 27, den.z);
    for (let i = 0; i < 1200 && !w.ratking; i++) { w.player.health = 100; w.step({ ...NO_INPUT, moveX: Math.hypot(w.player.x - den.x, w.player.z - den.z) > 6 ? 1 : 0 }, STEP); expect(Math.hypot(z.x - den.x, z.z - den.z)).toBeGreaterThan(DEN.radius - 1); }
    expect(w.ratking).toBeTruthy();
  });

  it('has no death to show in the gallery', () => {
    expect(movesOf('tarman').map((m) => [m.name, !!m.dies])).toEqual([['Stand', false], ['Stalk', false], ['Attack', false], ['Drop to a knee', false]]);
  });
});

import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { SPIN_DOWN, WEAPONS } from '../src/data/weapons';
import { resolveCircle } from '../src/sim/collision';
import { NO_INPUT, World, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = { ...LEVEL, props: [], zombies: [], weapons: [], throwables: [], items: [], spawns: [] };
const armed = () => { const w = new World(EMPTY); w.giveWeapon('minigun'); return w; };
const run = (w: World, input: Partial<PlayerInput>, seconds: number, rate = 60) => {
  for (let i = 0; i < Math.round(seconds * rate); i++) w.step({ ...NO_INPUT, ...input }, 1 / rate);
};
const shots = (w: World) => w.drainEvents().filter((e) => e.type === 'shot').length;

describe('the minigun', () => {
  const { spinUp, fireRate, magSize, reloadTime } = WEAPONS.minigun;

  it('winds up before the first shot, and winds down again', () => {
    const w = armed();
    run(w, { fire: true }, spinUp - 0.05);
    expect(shots(w)).toBe(0);
    run(w, { fire: true }, 0.1);
    expect(shots(w)).toBeGreaterThan(0);
    run(w, {}, SPIN_DOWN / 2);
    expect(w.player.spin).toBeCloseTo(0.5, 1);
    // Pulled again while still turning, it is ready sooner.
    run(w, { fire: true }, spinUp * 0.6);
    expect(shots(w)).toBeGreaterThan(0);
    run(w, {}, SPIN_DOWN + 0.1);
    expect(w.player.spin).toBe(0);
  });

  for (const rate of [60, 87, 144]) {
    it(`keeps its rate of fire at ${rate} steps a second`, () => {
      const w = armed();
      run(w, { fire: true }, spinUp + 0.1, rate);
      shots(w);
      run(w, { fire: true }, 4, rate);
      expect(Math.abs(shots(w) - fireRate * 4)).toBeLessThanOrEqual(2);
    });
  }

  it('slows the player only while the barrels turn', () => {
    const w = armed(), speed = () => Math.hypot(w.player.vx, w.player.vz);
    w.player.x = w.player.z = 0;
    run(w, { moveX: 1 }, 1);
    const free = speed();
    run(w, { moveX: -1, fire: true }, 1.5);
    expect(speed()).toBeCloseTo(free * WEAPONS.minigun.spinMove, 1);
  });

  it('stops turning to reload, and when another gun is drawn', () => {
    const w = armed();
    w.weapon.mag = 3;
    run(w, { fire: true }, spinUp + 0.5);
    expect(w.player.reloading).toBeGreaterThan(0);
    expect(w.player.spin).toBeLessThan(1);
    run(w, {}, reloadTime);
    expect(w.weapon.mag).toBe(magSize);
    run(w, { fire: true }, 0.3);
    run(w, { selectWeapon: 'pistol' }, 0.02);
    expect(w.player.spin).toBe(0);
  });

  it('lies somewhere the player can reach', () => {
    const w = new World({ ...LEVEL, zombies: [] }), at = LEVEL.weapons.find((p) => p.weapon === 'minigun')!, spot = { x: at.x, z: at.z };
    resolveCircle(w.colliders, spot, 0.4);
    expect(spot).toEqual({ x: at.x, z: at.z });
  });
});

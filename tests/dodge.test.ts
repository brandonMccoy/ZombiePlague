import { describe, expect, it } from 'vitest';
import type { LevelDef } from '../src/data/level';
import { DODGE, PLAYER } from '../src/data/player';
import { LION } from '../src/data/zoobeasts';
import { ZOMBIES, type ZombieDef, type ZombieId } from '../src/data/zombies';
import { NO_INPUT, World, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = {
  id: 'empty', name: 'Empty', bounds: { x0: -40, z0: -40, x1: 40, z1: 40 }, start: { x: 0, z: 0, facing: 0 }, goal: { waves: true },
  roads: [], buildings: [], props: [], zombies: [], spawns: [], weapons: [], items: [], throwables: [],
} as unknown as LevelDef;
const make = (more: Partial<LevelDef> = {}) => { const w = new World({ ...EMPTY, ...more }); if (w.wave) w.wave.rest = 1e9; return w; };
function run(w: World, input: Partial<PlayerInput>, seconds: number): void { for (let t = 0; t < seconds - 1e-9; t += 1 / 60) w.step({ ...NO_INPUT, ...input }, 1 / 60); }
/** Presses the button once and rolls to the end. */
function roll(w: World, input: Partial<PlayerInput> = {}): void {
  w.step({ ...NO_INPUT, ...input, dodge: true }, 1 / 60);
  while (w.player.roll) w.step({ ...NO_INPUT, ...input }, 1 / 60);
}

describe('dodge roll', () => {
  it('goes the way the left stick points, however lightly, and leaves the aim alone', () => {
    const w = make();
    roll(w, { moveX: 0.1, moveZ: -0.1 });
    expect(w.player.x).toBeCloseTo(DODGE.distance * Math.SQRT1_2, 1);
    expect(w.player.z).toBeCloseTo(-DODGE.distance * Math.SQRT1_2, 1);
    expect(w.player.heading).toBe(0);
  });

  it('goes backward with the stick centred', () => {
    const w = make();
    roll(w);
    expect(w.player.z).toBeCloseTo(-DODGE.distance, 1);
  });

  // The attendant is wider than a roll is long. His own blows miss a roll, see attendant.test.ts. A glutton strikes at a spot, see undercity.test.ts.
  it.each((Object.keys(ZOMBIES) as ZombieId[]).filter((k) => k !== 'attendant' && k !== 'glutton'))('leaves the reach of a %s, away from it and right through it', (kind) => {
    const def: ZombieDef = ZOMBIES[kind], close = def.radius + PLAYER.radius;
    // What it can still hit from where it stands. A dog and a hyena leap after the player instead, and a lion can do both.
    const reach = def.bursts ? def.bursts.radius + PLAYER.radius : close + (def.leaps || kind === 'hyena' ? 0.12 : kind === 'lion' ? LION.paw.reach + 0.25 : def.reach + 0.25);
    for (const way of [1, -1]) {
      const w = make(), z = w.addZombie(kind, 0, close);
      z.state = 'recover'; z.timer = 9;
      roll(w, { moveZ: way });
      expect(Math.hypot(w.player.x - z.x, w.player.z - z.z)).toBeGreaterThan(reach);
      expect(w.player.health).toBe(100);
    }
  });

  it('makes a blow that lands during it miss', () => {
    const hurt = (dodge: boolean) => {
      const w = make({ buildings: [{ x0: -5, z0: -4, x1: 5, z1: -0.45, h: 3, color: 0 }] } as Partial<LevelDef>), z = w.addZombie('brute', 0, 1.1);
      z.state = 'windup'; z.timer = 0.2;
      // Against a wall, so only the roll itself can save the player.
      w.step({ ...NO_INPUT, moveZ: -1, dodge }, 1 / 60);
      run(w, { moveZ: -1 }, 0.3);
      return w.player.health < 100;
    };
    expect([hurt(false), hurt(true)]).toEqual([true, false]);
  });

  it('stops at walls', () => {
    const w = make({ buildings: [{ x0: 2, z0: -5, x1: 6, z1: 5, h: 3, color: 0 }] } as Partial<LevelDef>);
    roll(w, { moveX: 1 });
    expect(w.player.x).toBeLessThanOrEqual(2 - PLAYER.radius + 1e-6);
  });

  it('has to wait before the next one, and forgives a press that comes a little early', () => {
    const w = make(), rolls = () => w.drainEvents().filter((e) => e.type === 'dodge').length;
    roll(w);
    w.step({ ...NO_INPUT, dodge: true }, 1 / 60);
    run(w, {}, 1);
    expect(rolls()).toBe(1);
    roll(w);
    run(w, {}, DODGE.wait - 0.1);
    w.step({ ...NO_INPUT, dodge: true }, 1 / 60);
    run(w, {}, 0.3);
    expect(rolls()).toBe(2);
  });

  it('holds fire until it is over', () => {
    const w = make(), shots = () => w.drainEvents().some((e) => e.type === 'shot');
    roll(w, { fire: true });
    expect(shots()).toBe(false);
    run(w, { fire: true }, 0.2);
    expect(shots()).toBe(true);
  });

  it('shoulders a zombie aside at the end of it, not in a blink', () => {
    const w = make(), z = w.addZombie('brute', 0, DODGE.distance);
    z.state = 'recover'; z.timer = 9;
    let most = 0, was = { x: z.x, z: z.z };
    w.step({ ...NO_INPUT, moveZ: 1, dodge: true }, 1 / 60);
    for (let i = 0; i < 60; i++) { w.step(NO_INPUT, 1 / 60); most = Math.max(most, Math.hypot(z.x - was.x, z.z - was.z)); was = { x: z.x, z: z.z }; }
    expect(most).toBeLessThan(0.3);
    expect(Math.hypot(z.x - w.player.x, z.z - w.player.z)).toBeGreaterThan(ZOMBIES.brute.radius + PLAYER.radius - 0.02);
  });
});

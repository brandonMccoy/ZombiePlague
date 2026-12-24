import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { xpForNextLevel } from '../src/data/progression';
import { distanceTo } from '../src/sim/collision';
import { Progression } from '../src/sim/progression';
import { ResolutionGovernor } from '../src/view/perf';
import { NO_INPUT, World, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], items: [], zombies: [], spawns: [],
};
const run = (w: World, input: Partial<PlayerInput>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) w.step({ ...NO_INPUT, ...input }, 1 / 60);
};

describe('player', () => {
  it('moves with one stick while aiming with the other', () => {
    const w = new World(EMPTY);
    run(w, { moveX: 1, aimZ: -1 }, 1);
    expect(w.player.x).toBeGreaterThan(4);
    expect(Math.abs(w.player.z)).toBeLessThan(0.01);
    expect(Math.cos(w.player.heading)).toBeCloseTo(-1, 3);
  });

  it('keeps its aim while only the movement stick is used', () => {
    const w = new World(EMPTY);
    run(w, { aimZ: -1 }, 0.5);
    const aim = w.player.heading;
    run(w, { moveX: 1, moveZ: 1 }, 1);
    expect(w.player.heading).toBe(aim);
  });

  it('is stopped by walls', () => {
    const w = new World({ ...EMPTY, buildings: [{ x0: 3, z0: -5, x1: 6, z1: 5, h: 3, color: 0 }] });
    run(w, { moveX: 1 }, 3);
    expect(w.player.x).toBeCloseTo(3 - 0.42, 2);
  });

  it('kills a zombie with the pistol and earns its XP', () => {
    const w = new World(EMPTY);
    w.addZombie('walker', 8, 0);
    run(w, { aimX: 1, fire: true }, 2);
    expect(w.zombies).toHaveLength(0);
    expect(w.kills).toBe(1);
    expect(w.progression.xp).toBe(10);
  });

  it('cannot shoot through buildings but can shoot over barriers', () => {
    const wall = new World({ ...EMPTY, buildings: [{ x0: 3, z0: -5, x1: 4, z1: 5, h: 3, color: 0 }] });
    wall.addZombie('walker', 8, 0, 'idle');
    run(wall, { aimX: 1, fire: true }, 0.8);
    expect(wall.zombies[0].health).toBe(54);
    const low = new World({ ...EMPTY, props: [{ prop: 'barrier', x: 3, z: 0, rot: 90 }] });
    low.addZombie('walker', 8, 0, 'idle');
    run(low, { aimX: 1, fire: true }, 0.8);
    expect(low.zombies[0]?.health ?? 0).toBeLessThan(54);
  });

  it('reloads by itself and never runs out of pistol ammo', () => {
    const w = new World(EMPTY);
    run(w, { fire: true }, 4.2);
    expect(w.weapon.mag).toBeGreaterThan(0);
    expect(w.weapon.reserve).toBe(Infinity);
  });

  describe('the shotgun', () => {
    const empty = () => {
      const w = new World(EMPTY);
      w.giveWeapon('shotgun');
      w.weapon.mag = 0;
      return w;
    };

    it('loads one shell at a time, up to a full magazine', () => {
      const w = empty(), counts: number[] = [];
      for (let i = 0; i < 6; i++) { run(w, {}, i ? 0.4 : 0.45); counts.push(w.weapon.mag); }
      expect(counts).toEqual([1, 2, 3, 4, 5, 6]);
      expect(w.player.reloading).toBe(0);
      expect(w.weapon.reserve).toBe(18);
      expect(w.drainEvents().filter((e) => e.type === 'reload' || e.type === 'reloaded').map((e) => e.type)).toEqual(['reload', 'reloaded']);
    });

    it('fires at once when the trigger is pulled partway, and loses no shells', () => {
      const w = empty();
      run(w, {}, 1.7);
      expect(w.weapon.mag).toBe(4);
      run(w, { fire: true }, 0.03);
      expect(w.weapon.mag).toBe(3);
      expect(w.player.reloading).toBe(0);
      expect(w.weapon.mag + w.weapon.reserve).toBe(23);
    });

    it('fires as soon as the first shell is in when the trigger is pulled while empty', () => {
      const w = empty();
      run(w, {}, 0.1);
      run(w, { fire: true }, 0.4);
      expect(w.drainEvents().filter((e) => e.type === 'shot')).toHaveLength(1);
    });

    it('loads fully when the trigger is simply held down', () => {
      const w = new World(EMPTY);
      w.giveWeapon('shotgun');
      w.weapon.mag = 1;
      run(w, { fire: true }, 0.8 + 6 * 0.4);
      expect(w.weapon.mag).toBeGreaterThanOrEqual(5);
    });

    it('stops when the reserve runs out', () => {
      const w = empty();
      w.weapon.reserve = 2;
      run(w, {}, 3);
      expect(w.weapon.mag).toBe(2);
      expect(w.player.reloading).toBe(0);
    });
  });

  it('other guns still finish a reload before firing', () => {
    const w = new World(EMPTY);
    w.weapon.mag = 5;
    run(w, { reload: true }, 0.05);
    run(w, { fire: true }, 0.5);
    expect(w.weapon.mag).toBe(5);
  });

  it('falls back to the pistol when a found weapon is empty', () => {
    const w = new World(EMPTY);
    w.giveWeapon('shotgun');
    w.weapon.mag = 1; w.weapon.reserve = 0;
    run(w, { fire: true }, 2);
    expect(w.weapon.id).toBe('pistol');
  });
});

describe('pickups', () => {
  it('equips a weapon, and heals only when hurt', () => {
    const w = new World(EMPTY);
    w.addPickup({ weapon: 'shotgun' }, 0, 0);
    w.addPickup({ item: 'medkit' }, 0, 0);
    run(w, {}, 0.1);
    expect(w.weapon.id).toBe('shotgun');
    expect(w.pickups).toHaveLength(1);
    w.damagePlayer(30);
    run(w, {}, 0.1);
    expect(w.player.health).toBe(100);
    expect(w.pickups).toHaveLength(0);
  });

  it('armor soaks up part of a hit', () => {
    const w = new World(EMPTY);
    w.player.armor = 50;
    w.damagePlayer(20);
    expect(w.player.health).toBeCloseTo(94);
    expect(w.player.armor).toBeCloseTo(36);
  });
});

describe('zombies', () => {
  it('chase, hit and kill a player who stands still', () => {
    const w = new World(EMPTY);
    w.addZombie('walker', 5, 0);
    run(w, {}, 20);
    expect(w.player.dead).toBe(true);
  });

  it('walk round a building to reach the player', () => {
    const w = new World({ ...EMPTY, buildings: [{ x0: 3, z0: -6, x1: 6, z1: 6, h: 3, color: 0 }] });
    w.addZombie('walker', 10, 0);
    run(w, {}, 14);
    expect(w.player.health).toBeLessThan(100);
  });
});

describe('progression', () => {
  it('levels up and queues a choice for each level', () => {
    const p = new Progression();
    expect(p.addXp(xpForNextLevel(1) + xpForNextLevel(2) + 3)).toBe(2);
    expect([p.level, p.xp, p.pendingChoices, p.choiceLevel]).toEqual([3, 3, 2, 2]);
  });
});

describe('resolution governor', () => {
  const settle = (cost: (scale: number) => number) => {
    const g = new ResolutionGovernor();
    for (let i = 0; i < 3000; i++) { const ms = cost(g.scale); g.update(ms, ms / 1000); }
    return g.scale;
  };
  it('leaves a fast machine alone', () => expect(settle(() => 16.7)).toBe(1));
  it('lowers the resolution until the graphics card keeps up', () => {
    const scale = settle((s) => Math.max(16.7, 30 * s * s));
    expect(scale).toBeLessThan(0.8);
    expect(30 * scale * scale).toBeLessThan(18.5);
  });
  it('restores the picture when resolution is not the limit', () => expect(settle(() => 33)).toBeCloseTo(1));
});

describe('street level', () => {
  const w = new World(LEVEL);
  w.nav.setTarget(LEVEL.start.x, LEVEL.start.z);
  const things = [...LEVEL.weapons, ...LEVEL.items, ...LEVEL.zombies, ...LEVEL.spawns];

  it('can be walked from the start to every pickup, zombie and spawn', () => {
    const lost = things.filter((t) => w.nav.distanceAt(t.x, t.z) === Infinity
      || w.colliders.some((c) => distanceTo(c, t.x, t.z) < 0.4));
    expect(lost).toEqual([]);
  });

  it('lets every kind of zombie walk from every spawn to the crossroads', () => {
    const stuck: string[] = [];
    for (const kind of ['walker', 'runner', 'brute', 'bloater', 'matron', 'crawler'] as const) {
      const w = new World({ ...LEVEL, start: { x: 0, z: 0, facing: 0 }, zombies: [], spawns: [] });
      for (const s of LEVEL.spawns) w.addZombie(kind, s.x, s.z);
      for (let t = 0; t < 75; t += 1 / 60) { w.player.health = 100; w.step(NO_INPUT, 1 / 60); }
      for (const z of w.zombies) if (Math.hypot(z.x, z.z) > 6) stuck.push(`${kind} at ${z.x.toFixed(1)}, ${z.z.toFixed(1)}`);
    }
    expect(stuck).toEqual([]);
  });
});

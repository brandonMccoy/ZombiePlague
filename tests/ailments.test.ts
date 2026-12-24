import { describe, expect, it } from 'vitest';
import { AILMENTS, BUILDUP, CHILL, type Affinity, type ElementId } from '../src/data/elements';
import { LEVEL, type LevelDef } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildUp, healthy, pace, secondsLeft, updateAilments } from '../src/sim/ailments';
import { NO_INPUT, World, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [],
};
const STEP = 1 / 60;
const run = (w: World, seconds: number, input: Partial<PlayerInput> = {}) => {
  for (let t = 0; t < seconds - 1e-6; t += STEP) w.step({ ...NO_INPUT, ...input }, STEP);
  return w.drainEvents();
};
const hits = (id: ElementId, affinity: Affinity, tolerance: number) => {
  const t = healthy();
  for (let n = 1; n < 1000; n++) if (buildUp(t, { [id]: 5 }, affinity, tolerance).length) return n;
  return Infinity;
};

describe('buildup', () => {
  it('takes longer for the tolerant and resistant, less for the weak, and never for the immune', () => {
    expect(hits('fire', {}, 25)).toBe(5);
    expect(hits('fire', {}, 50)).toBe(10);
    expect(hits('fire', { fire: 0.5 }, 25)).toBe(10);
    expect(hits('fire', { fire: 2 }, 25)).toBe(3);
    expect(hits('fire', { fire: 0 }, 25)).toBe(Infinity);
  });

  it('drains away once the hits stop', () => {
    const t = healthy();
    buildUp(t, { acid: 10 }, {}, 20);
    for (let s = 0; s < BUILDUP.holds - 0.1; s += STEP) updateAilments(t, STEP);
    expect(t.buildup.acid).toBe(0.5);
    for (let s = 0; s < 0.5 / BUILDUP.drain + 0.2; s += STEP) updateAilments(t, STEP);
    expect(t.buildup.acid).toBe(0);
  });

  it.each(['fire', 'ice', 'acid', 'electric'] as const)('a full %s buildup hurts until its countdown ends', (id) => {
    const w = new World(EMPTY), z = w.addZombie('walker', 30, 0, 'idle'), { damage, seconds } = AILMENTS[id];
    z.health = 1000;
    w['damageZombie'](z, 0, 0, 0, null, { [id]: ZOMBIES.walker.tolerance });
    const before = z.health;
    expect(secondsLeft(z.ailing, id)).toBeCloseTo(seconds);
    run(w, seconds - 0.1);
    expect(z.ailing.active[id]).toBeDefined();
    run(w, 0.2);
    expect(z.ailing.active[id]).toBeUndefined();
    expect(before - z.health).toBeCloseTo(damage * seconds);
    // Its own damage must not bring it on again.
    expect(z.ailing.buildup[id]).toBe(0);
  });
});

describe('ice', () => {
  const walked = (share: number, kind: ZombieId = 'walker') => {
    const w = new World(EMPTY), z = w.addZombie(kind, 25, 0);
    z.pace = 1;
    run(w, 0.5);
    if (share) w['damageZombie'](z, 0, 0, 0, null, { ice: ZOMBIES[kind].tolerance * share });
    const x = z.x;
    run(w, 0.5);
    return x - z.x;
  };

  it('slows a zombie more with each bit of buildup, then stops it', () => {
    expect(walked(0.5) / walked(0)).toBeCloseTo(1 - CHILL * 0.5, 1);
    expect(walked(0.9)).toBeLessThan(walked(0.5));
    expect(walked(1)).toBe(0);
  });

  it('holds a swing in midair until it thaws', () => {
    const w = new World(EMPTY), z = w.addZombie('brute', 1.3, 0);
    run(w, 0.1);
    expect(z.state).toBe('windup');
    z.health = 1000;
    w['inflictZombie'](z, 'ice', 0, 2);
    run(w, 1.9);
    expect([z.state, w.player.health]).toEqual(['windup', 100]);
    run(w, 1);
    expect(w.player.health).toBeLessThan(100);
  });

  it('cannot be topped up while frozen', () => {
    const t = healthy();
    buildUp(t, { ice: 99 }, {}, 10);
    buildUp(t, { ice: 99 }, {}, 10);
    expect([pace(t), t.buildup.ice]).toEqual([0, 0]);
  });

  it('slows and freezes the player, who can then neither walk, turn nor shoot', () => {
    const w = new World(EMPTY);
    w.damagePlayer(0, { ice: PLAYER.tolerance / 2 }, true);
    run(w, 0.5, { moveZ: 1 });
    expect(w.player.vz).toBeCloseTo(5.2 * (1 - CHILL * 0.5), 0);
    w.damagePlayer(0, { ice: PLAYER.tolerance }, true);
    const { z, heading } = w.player;
    const events = run(w, AILMENTS.ice.seconds - 0.1, { moveZ: 1, aimZ: -1, fire: true });
    expect([w.player.z, w.player.heading]).toEqual([z, heading]);
    expect(events.some((e) => e.type === 'shot')).toBe(false);
    run(w, 0.5, { moveZ: 1 });
    expect(w.player.z).toBeGreaterThan(z);
  });
});

describe('player', () => {
  it('corrodes after a while in acid, and keeps losing health after leaving', () => {
    const w = new World(EMPTY);
    w.puddles.push({ id: 999, x: 0, z: 0, age: 0.3 });
    const events = run(w, 2.6);
    expect(events.some((e) => e.type === 'afflicted' && e.who === 'player' && e.element === 'acid')).toBe(true);
    w.puddles = [];
    const before = w.player.health;
    run(w, 6);
    expect(before - w.player.health).toBeGreaterThan(15);
    expect(w.player.ailing.active.acid).toBeUndefined();
  });

  it('is spared by Last Stand', () => {
    const w = new World(EMPTY);
    w.damagePlayer(0, { fire: PLAYER.tolerance }, true);
    const before = w.player.health;
    w.player.invulnerable = 5;
    run(w, 3.2);
    expect(w.player.health).toBe(before);
  });
});

describe('objects', () => {
  const street = (prop: 'crate' | 'bench' | 'hydrant', x = 4) => {
    const w = new World({ ...EMPTY, props: [{ prop, x, z: 0 }] });
    w.giveWeapon('flamethrower');
    return w;
  };
  const light = (w: World) => { for (let t = 0; t < 3 && !w.objects[0].ailing.active.fire; t += STEP) w.step({ ...NO_INPUT, aimX: 1, fire: true }, STEP); };

  it('catch fire, burn on by themselves and end up ruined, low ones too', () => {
    for (const prop of ['crate', 'bench'] as const) {
      const w = street(prop), [o] = w.objects;
      light(w);
      const before = o.health;
      expect(o.ailing.active.fire).toBeDefined();
      run(w, 2);
      expect(o.health).toBeLessThan(before);
      const events = run(w, 10);
      expect(events.filter((e) => e.type === 'ruined')).toHaveLength(1);
      expect([o.health, o.ailing.active.fire]).toEqual([0, undefined]);
    }
  });

  it('shrug off bullets, and some shrug off everything', () => {
    const w = street('crate');
    w.player.current = 0;
    run(w, 1, { aimX: 1, fire: true });
    expect(w.objects[0].health).toBe(w.objects[0].harm.health);
    expect(street('hydrant').objects).toHaveLength(0);
  });

  it('set the player alight when they stand too close', () => {
    const w = street('crate', 1.3);
    light(w);
    const events = run(w, 6);
    expect(events.some((e) => e.type === 'afflicted' && e.who === 'player' && e.element === 'fire')).toBe(true);
  });
});

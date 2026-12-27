import { describe, expect, it } from 'vitest';
import type { LevelDef } from '../src/data/level';
import { MIDTOWN } from '../src/data/midtown';
import { CART, COURIER, FALL, HUG } from '../src/data/zombies';
import { cartOf, NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';

/** An empty stretch of the avenue with the player in the middle. */
const alone = (extra: Partial<LevelDef> = {}, seed = 1) => {
  const v = new World({ ...MIDTOWN, opening: undefined, jumpers: [], zombies: [], spawns: [], props: [], weapons: [], throwables: [], items: [], start: { x: 80, z: -92, facing: 90 }, ...extra }, seed);
  v.player.heading = Math.PI / 2;
  return v;
};
const run = (v: World, seconds: number, input: (v: World) => Partial<PlayerInput> = () => ({})) => {
  const seen: GameEvent[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) { v.step({ ...NO_INPUT, ...input(v) }, 1 / 60); seen.push(...v.drainEvents()); }
  return seen;
};
const has = (list: GameEvent[], type: GameEvent['type']) => list.some((e) => e.type === type);
const shoot = () => { let i = 0; return () => ({ aimX: 1, fire: i++ % 14 < 7 }); };

describe('the bike courier', () => {
  it('rings his bell, rides the player down and comes back for more', () => {
    const v = alone(), z = v.addZombie('courier', 100, -92);
    z.heading = -Math.PI / 2;
    const seen: GameEvent[] = []; let bell = -1, hit = -1;
    for (let t = 0; t < 16; t += 1 / 60) {
      v.player.health = 100; v.step(NO_INPUT, 1 / 60);
      for (const e of v.drainEvents()) { seen.push(e); if (e.type === 'bell' && bell < 0) bell = t; if (e.type === 'playerFelled' && hit < 0) hit = t; }
    }
    expect(bell).toBeGreaterThanOrEqual(0);
    expect(hit - bell).toBeGreaterThan(COURIER.bell);
    expect(seen.filter((e) => e.type === 'playerFelled').length).toBeGreaterThan(1);
  });

  it('leaves the player on the ground for a moment, unhurt by anybody else', () => {
    const v = alone(), z = v.addZombie('courier', 100, -92);
    z.heading = -Math.PI / 2;
    for (let i = 0; i < 600 && !v.player.felled; i++) v.step(NO_INPUT, 1 / 60);
    expect(v.player.felled).toBeTruthy();
    const { health } = v.player, x = v.player.x;
    expect(health).toBe(100 - COURIER.damage);
    run(v, 0.5, () => ({ moveX: 1 }));
    expect(v.player.x - x).toBeLessThan(0.5);
    expect(v.player.health).toBe(health);
    run(v, 0.6);
    expect(v.player.felled).toBe(null);
  });

  it('misses whoever steps aside, and flies off his bike at a wall', () => {
    const v = alone({ props: [{ prop: 'container', x: 73, z: -94, rot: 90 }] }), z = v.addZombie('courier', 98, -92);
    z.heading = -Math.PI / 2;
    const seen = run(v, 5, () => ({ moveZ: z.state === 'charge' && z.x - v.player.x < 7 ? -1 : 0 }));
    expect(has(seen, 'playerFelled')).toBe(false);
    expect(has(seen, 'bikeCrash')).toBe(true);
    run(v, 3);
    expect(z.riding).toBe(false);
  });

  it('is shot off, and runs from then on', () => {
    const v = alone(), z = v.addZombie('courier', 100, -92);
    z.heading = -Math.PI / 2;
    const seen = run(v, 3, shoot());
    expect(has(seen, 'bikeCrash') || has(seen, 'zombieDied')).toBe(true);
  });

  it('skids on ice and tips over with current', () => {
    for (const [element, event] of [['ice', 'bikeSkid'], ['electric', 'bikeTips']] as const) {
      const v = alone(), z = v.addZombie('courier', 90, -92);
      (v as unknown as { damageZombie: (...a: unknown[]) => void }).damageZombie(z, 0, 0, 0, null, { [element]: 12 });
      expect(has(v.drainEvents(), event), element).toBe(true);
    }
  });
});

describe('the riot cop', () => {
  it('stops bullets with his shield, but not from behind', () => {
    const v = alone(), z = v.addZombie('riot', 86, -92, 'recover');
    z.timer = 9; z.heading = -Math.PI / 2;
    expect(has(run(v, 1.5, shoot()), 'shieldHit')).toBe(true);
    expect(z.health).toBe(z.fullHealth);
    z.heading = Math.PI / 2;
    run(v, 1, shoot());
    expect(z.health).toBeLessThan(z.fullHealth);
  });

  it('is open to bullets after a blow that missed, and after a blast', () => {
    const v = alone(), z = v.addZombie('riot', 81.4, -92);
    z.heading = -Math.PI / 2;
    run(v, 1.2, () => ({ moveX: z.state === 'windup' ? -1 : 0 }));
    expect(z.open).toBeGreaterThan(0);
    const w = alone(), o = w.addZombie('riot', 90, -92, 'recover');
    o.timer = 9; o.heading = -Math.PI / 2;
    (w as unknown as { goOff: (...a: unknown[]) => void }).goOff('frag', 90, -90);
    expect(o.open ?? 0).toBeGreaterThan(1);
  });

  it('can be walked round, because he turns slowly', () => {
    const v = alone(), z = v.addZombie('riot', 83, -92);
    z.heading = -Math.PI / 2;
    let most = 0;
    for (let i = 0; i < 200; i++) {
      const p = v.player, a = Math.atan2(p.x - z.x, p.z - z.z), dx = Math.cos(a), dz = -Math.sin(a);
      v.step({ ...NO_INPUT, moveX: dx, moveZ: dz }, 1 / 60);
      const off = Math.abs(Math.atan2(Math.sin(a - z.heading), Math.cos(a - z.heading)));
      most = Math.max(most, off);
    }
    expect(most).toBeGreaterThan((66 * Math.PI) / 180);
  });
});

describe('the mascot', () => {
  it('holds the player for a while and hurts them, and a roll breaks free', () => {
    const v = alone(), z = v.addZombie('mascot', 82, -92);
    const seen = run(v, 1.4);
    expect(has(seen, 'hugs')).toBe(true);
    const x = v.player.x;
    run(v, 0.4, () => ({ moveX: -1 }));
    expect(v.player.x).toBeCloseTo(x, 0);
    expect(v.player.health).toBeLessThan(100);
    run(v, 0.2, () => ({ moveX: -1, dodge: true }));
    expect(v.player.hugged).toBe(null);
    run(v, 0.1);
    expect(z.state).toBe('recover');
  });

  it('lets go by himself in the end', () => {
    const v = alone(); v.addZombie('mascot', 82, -92);
    run(v, 1.2); expect(v.player.hugged).toBeTruthy();
    run(v, HUG.seconds); expect(v.player.hugged).toBe(null);
    expect(v.player.health).toBeGreaterThan(100 - HUG.damage * 6);
  });

  it('takes little from bullets and a lot from fire', () => {
    const v = alone(), z = v.addZombie('mascot', 90, -92, 'recover'), hurt = v as unknown as { damageZombie: (...a: unknown[]) => void };
    z.timer = 9;
    hurt.damageZombie(z, 20, 0, 0, 'pistol'); const bullet = z.fullHealth - z.health;
    hurt.damageZombie(z, 0, 0, 0, null, { fire: 20 }); const fire = z.fullHealth - z.health - bullet;
    expect(fire).toBeGreaterThan(bullet * 4);
    expect(z.ailing.active.fire).toBeTruthy();
  });
});

describe('those who fall off buildings', () => {
  it('come down where their shadow is, once, and only near the player', () => {
    const v = alone({ jumpers: [{ x: 86, z: -92, near: 8 }, { x: 130, z: -92, near: 8 }] });
    const seen = run(v, 0.5);
    expect(seen.filter((e) => e.type === 'jumperFalls').length).toBe(1);
    expect(v.zombies[0].fall).toBeTruthy();
    expect(has(run(v, FALL.seconds), 'jumperLands')).toBe(true);
    expect(has(run(v, 2), 'jumperFalls')).toBe(false);
  });

  it('hurt whoever stays under them, and end in one of three ways', () => {
    const ends = new Set<string>();
    for (let seed = 1; seed < 16; seed++) {
      const v = alone({ jumpers: [{ x: 80.2, z: -92, near: 8 }] }, seed);
      const seen = run(v, FALL.seconds + 0.1);
      expect(has(seen, 'playerHurt')).toBe(true);
      run(v, FALL.down + 0.1);
      ends.add(has(seen, 'zombieDied') ? 'dead' : v.zombies[0].crawls ? 'crawls' : v.zombies[0].kind);
    }
    expect([...ends].sort()).toEqual(['crawls', 'dead', 'walker']);
  });
});

describe('the hot dog vendor', () => {
  it('blows up with his cart when it is shot from the front', () => {
    const v = alone(), z = v.addZombie('vendor', 92, -92, 'recover');
    z.timer = 9; z.heading = -Math.PI / 2;
    const seen = run(v, 3, shoot());
    expect(has(seen, 'cartHit')).toBe(true);
    expect(has(seen, 'cartBlows')).toBe(true);
    expect(z.health).toBeLessThanOrEqual(0);
    expect(v.objects.length).toBe(0);
  });

  it('leaves a tank behind when he is shot from the back', () => {
    const v = alone(), z = v.addZombie('vendor', 86, -92, 'recover');
    z.timer = 99; z.heading = Math.PI / 2;
    const pull = shoot();
    run(v, 4, () => (z.health > 0 ? pull() : {}));
    expect(z.health).toBeLessThanOrEqual(0);
    expect(v.objects.map((o) => o.prop)).toEqual(['propane']);
  });

  it('rams the player with it, and walks on without it', () => {
    const v = alone(), z = v.addZombie('vendor', 86, -92);
    z.heading = -Math.PI / 2;
    const seen = run(v, 3.5);
    expect(has(seen, 'playerHurt')).toBe(true);
    expect(cartOf(z)).toBeTruthy();
    z.cart = 0; z.health = 1e4;
    v.player.x = 60;
    expect(has(run(v, 0.1), 'cartBlows')).toBe(true);
    expect(cartOf(z)).toBe(null);
    expect(CART.ahead).toBeGreaterThan(1);
  });
});

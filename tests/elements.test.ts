import { afterEach, describe, expect, it } from 'vitest';
import { elementalDamage, type Elemental } from '../src/data/elements';
import { LEVEL, type LevelDef } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { WEAPONS, type WeaponDef } from '../src/data/weapons';
import { PUDDLE, ZOMBIES, type ZombieDef, type ZombieId } from '../src/data/zombies';
import { NO_INPUT, World } from '../src/sim/world';

const EMPTY: LevelDef = {
  ...LEVEL, start: { x: 0, z: 0, facing: 90 },
  buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [],
};
const pistol: WeaponDef = WEAPONS.pistol;
/** Health a zombie loses to one pistol shot that carries this elemental damage. */
const shoot = (kind: ZombieId, elemental?: Elemental, damageStat = 1) => {
  pistol.elemental = elemental;
  const w = new World(EMPTY), z = w.addZombie(kind, 4, 0, 'idle');
  z.health = 1000;
  w.progression.stats.damage = damageStat;
  w.step({ ...NO_INPUT, aimX: 1, fire: true }, 1 / 60);
  return 1000 - z.health;
};

describe('elemental damage', () => {
  afterEach(() => { delete pistol.elemental; });

  it('adds up over elements, with weakness, resistance and immunity', () => {
    expect(elementalDamage({ fire: 10, ice: 10, acid: 10, electric: 10 }, { fire: 1.5, ice: 0.5, acid: 0 })).toBe(30);
  });

  it('comes on top of the bullet, whose own damage ignores resistance', () => {
    expect(shoot('walker')).toBeCloseTo(18);
    expect(shoot('walker', { fire: 10 })).toBeCloseTo(28);
    expect(shoot('brute', { fire: 10 })).toBeCloseTo(18 + 10 * ZOMBIES.brute.affinity.fire);
    expect(shoot('bloater', { fire: 10 })).toBeCloseTo(18 + 10 * ZOMBIES.bloater.affinity.fire);
    expect(shoot('bloater', { acid: 10 })).toBeCloseTo(18);
  });

  it('grows with damage upgrades', () => expect(shoot('walker', { fire: 10 }, 2)).toBeCloseTo(56));

  it('a bloater adds acid to its blast, and a puddle is all acid', () => {
    const hurt = (acidTaken: number, puddle: boolean) => {
      const w = new World(EMPTY);
      w.progression.stats.acidTaken = acidTaken;
      if (puddle) w.puddles.push({ id: 999, x: 0, z: 0, age: PUDDLE.spread });
      else w.addZombie('bloater', 1.2, 0, 'windup');
      w.step(NO_INPUT, 1 / 60);
      return 100 - w.player.health;
    };
    expect(hurt(1, false)).toBeCloseTo(35);
    expect(hurt(0.5, false)).toBeCloseTo(30);
    expect(hurt(0.5, true)).toBeCloseTo(PUDDLE.damage / 2);
    expect(hurt(0, true)).toBe(0);
  });

  it('armor soaks elemental damage like any other', () => {
    const w = new World(EMPTY);
    w.player.armor = 50;
    w.damagePlayer(0, { electric: 10 });
    expect(100 - w.player.health).toBeCloseTo(10 * (1 - PLAYER.armorAbsorb));
  });

  it.each(Object.keys(ZOMBIES) as ZombieId[])('fire on a %s: flamethrower hits and burn both follow its affinity', (kind) => {
    const def: ZombieDef = ZOMBIES[kind], share = def.affinity?.fire ?? 1, gun: WeaponDef = WEAPONS.flamethrower;
    const w = new World(EMPTY), z = w.addZombie(kind, 2, 0, 'idle');
    z.health = 1000;
    w.giveWeapon('flamethrower');
    w.step({ ...NO_INPUT, aimX: 1, fire: true }, 1 / 60);
    const hits = w.drainEvents().filter((e) => e.type === 'zombieHit').map((e) => e.damage);
    expect(hits.length).toBeGreaterThan(0);
    for (const d of hits) expect(d).toBeCloseTo(gun.damage + gun.elemental!.fire! * share);

    const burning = new World(EMPTY), b = burning.addZombie(kind, 30, 0, 'idle');
    b.health = 1000;
    burning['inflictZombie'](b, 'fire', 10, 3);
    for (let t = 0; t < 3.3; t += 1 / 60) burning.step(NO_INPUT, 1 / 60);
    expect(1000 - b.health).toBeCloseTo(30 * share);
  });
});

import { describe, expect, it } from 'vitest';
import { hasBoss } from '../src/data/level';
import { FIRST_FOUND, LEVELS } from '../src/data/levels';
import { WEAPON_ORDER, WEAPONS, type WeaponId } from '../src/data/weapons';
import { distanceTo } from '../src/sim/collision';
import { NO_INPUT, World } from '../src/sim/world';

const guns = (w: World) => w.pickups.flatMap((p) => ('weapon' in p.kind ? [p.kind.weapon] : []));
const with_ = (level: World['level'], ...ids: WeaponId[]) => {
  const w = new World(level);
  for (const id of ids) w.giveWeapon(id);
  return w.carry();
};
const found = WEAPON_ORDER.filter((id) => id !== 'pistol'), lasting = found.filter((id) => id !== 'minigun');
/** Everything that lies there or will, once the player is near. */
const lies = (w: World, o: { x: number; z: number }) => [...w.pickups.filter((p) => !('weapon' in p.kind)), ...w.stashes].filter((p) => p.x === o.x && p.z === o.z);

describe('the guns of each level', () => {
  const at = (id: string) => LEVELS.findIndex((l) => l.id === id);
  it('has every gun from its first level on, and the minigun in no level before its own', () => {
    expect(Object.keys(FIRST_FOUND).sort()).toEqual([...found].sort());
    LEVELS.forEach(({ def, name }, i) => {
      const here = def.weapons.map((w) => w.weapon);
      expect(here.filter((id) => id !== 'minigun').sort(), name).toEqual(lasting.filter((id) => at(FIRST_FOUND[id]!) <= i).sort());
      if (i < at(FIRST_FOUND.minigun!)) expect(here, name).not.toContain('minigun');
    });
    expect(LEVELS[at(FIRST_FOUND.minigun!)].def.weapons.map((w) => w.weapon)).toContain('minigun');
  });
});

describe.each(LEVELS.map((l) => [l.name, l.def] as const))('guns the player has, in %s', (_, level) => {
  const spots = level.weapons, here = spots.map((o) => o.weapon);

  it('offers every gun of the level to a player with only a pistol', () => expect(guns(new World(level)).sort()).toEqual([...here].sort()));

  it('has supplies in place of the guns brought from earlier, also at the boss', () => {
    for (const atBoss of hasBoss(level) ? [false, true] : [false]) {
      const some = new World(level, 1, with_(level, 'shotgun', 'rifle'), atBoss);
      expect(guns(some).sort()).toEqual(here.filter((id) => id !== 'shotgun' && id !== 'rifle').sort());
      const all = new World(level, 1, with_(level, ...found), atBoss);
      expect(guns(all)).toEqual([]);
      for (const o of [...spots, ...level.caches ?? []]) expect(lies(all, o)).toHaveLength(1);
    }
  });

  it('turns the gun that lies there into supplies once the player gets the same one elsewhere', () => {
    for (const o of spots) {
      const w = new World({ ...level, opening: undefined }), ids = new Set(w.pickups.map((p) => p.id));
      w.addPickup({ weapon: o.weapon }, w.player.x, w.player.z);
      w.step(NO_INPUT, 1 / 60);
      expect(w.player.weapons.map((g) => g.id)).toContain(o.weapon);
      expect(guns(w)).not.toContain(o.weapon);
      const [now] = lies(w, o);
      expect(now, o.weapon).toBeDefined();
      if ('id' in now) expect(ids.has(now.id)).toBe(false); // Or the picture would keep showing the gun.
    }
  });

  it('has ammo for all guns where the boss is fought, in the open', () => {
    const boxes = level.items.filter((o) => o.item === 'allammo' && (!level.pier || o.x > 130)); // Those before the boat stay on the other side of the river.
    if (!level.boss) expect(boxes.length).toBeGreaterThanOrEqual(2); // The bridge brings its own as it grows.
    const w = new World(level, 1, with_(level, 'shotgun'), true);
    for (const o of boxes) {
      expect(w.pickups.find((p) => p.x === o.x && p.z === o.z)?.kind, `${o.x}, ${o.z}`).toEqual({ ammo: 'all' });
      expect(Math.min(...w.colliders.map((c) => distanceTo(c, o.x, o.z))), `${o.x}, ${o.z}`).toBeGreaterThan(0.6);
      expect(w.nav.distanceAt(o.x, o.z), `${o.x}, ${o.z}`).toBeLessThan(Infinity);
    }
  });
});

describe('supplies for a gun', () => {
  it('fits the numbers of each gun', () => {
    for (const id of found) expect(WEAPONS[id].ammoPerBox > 0, id).toBe(id !== 'minigun');
  });
});

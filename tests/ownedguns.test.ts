import { describe, expect, it } from 'vitest';
import { hasBoss } from '../src/data/level';
import { LEVELS } from '../src/data/levels';
import { WEAPON_ORDER, type WeaponId } from '../src/data/weapons';
import { NO_INPUT, World } from '../src/sim/world';

const guns = (w: World) => w.pickups.flatMap((p) => ('weapon' in p.kind ? [p.kind.weapon] : []));
const with_ = (level: World['level'], ...ids: WeaponId[]) => {
  const w = new World(level);
  for (const id of ids) w.giveWeapon(id);
  return w.carry();
};
const found = WEAPON_ORDER.filter((id) => id !== 'pistol');

describe.each(LEVELS.map((l) => [l.name, l.def] as const))('guns the player has, in %s', (_, level) => {
  const spots = level.weapons;
  const suppliesAt = (w: World, o: { x: number; z: number }) => w.pickups.filter((p) => p.x === o.x && p.z === o.z && 'item' in p.kind);

  it('offers every gun to a player with only a pistol', () => expect(guns(new World(level)).sort()).toEqual([...found].sort()));

  it('has supplies in place of the guns brought from earlier, also at the boss', () => {
    for (const atBoss of hasBoss(level) ? [false, true] : [false]) {
      const some = new World(level, 1, with_(level, 'shotgun', 'rifle'), atBoss);
      expect(guns(some).sort()).toEqual(found.filter((id) => id !== 'shotgun' && id !== 'rifle').sort());
      const all = new World(level, 1, with_(level, ...found), atBoss);
      expect(guns(all)).toEqual([]);
      for (const o of spots) expect(suppliesAt(all, o), o.weapon).toHaveLength(1);
    }
  });

  it('turns the gun that lies there into supplies once the player gets the same one elsewhere', () => {
    for (const o of spots) {
      const w = new World({ ...level, opening: undefined }), before = w.pickups.length, ids = new Set(w.pickups.map((p) => p.id));
      w.addPickup({ weapon: o.weapon }, w.player.x, w.player.z);
      w.step(NO_INPUT, 1 / 60);
      expect(w.player.weapons.map((g) => g.id)).toContain(o.weapon);
      expect(guns(w)).not.toContain(o.weapon);
      const [now] = suppliesAt(w, o);
      expect(now, o.weapon).toBeDefined();
      expect(ids.has(now.id)).toBe(false); // Or the picture would keep showing the gun.
      expect(w.pickups.length).toBeGreaterThanOrEqual(before - 1);
    }
  });
});

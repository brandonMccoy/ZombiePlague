import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { parseSave } from '../src/data/save';
import { WEAPONS, type WeaponId } from '../src/data/weapons';
import { NO_INPUT, World, type PlayerInput } from '../src/sim/world';

const EMPTY: LevelDef = { ...LEVEL, goal: { reach: { x0: 500, z0: 500, x1: 501, z1: 501 }, name: 'nowhere' }, props: [], buildings: [], zombies: [], weapons: [], throwables: [], items: [], spawns: [] };
const world = (level: Partial<LevelDef>, ...ids: WeaponId[]) => { const w = new World({ ...EMPTY, ...level }); for (const id of ids) w.giveWeapon(id); return w; };
const step = (w: World, input: Partial<PlayerInput> = {}, times = 1) => { for (let i = 0; i < times; i++) w.step({ ...NO_INPUT, ...input }, 1 / 60); };
const kinds = (w: World) => w.pickups.map((p) => p.kind);
const gun = (w: World, id: WeaponId) => w.player.weapons.find((g) => g.id === id)!;
const near = { x: EMPTY.start.x + 6, z: EMPTY.start.z };

describe('boxes of ammo', () => {
  it('stay away until the player has a gun for them', () => {
    const w = world({ items: [{ item: 'ammo', ...near }] });
    step(w);
    expect(w.addPickup({ item: 'ammo' }, 3, 3, 30)).toBeNull();
    w.giveWeapon('minigun');
    step(w);
    expect(kinds(w)).toEqual([]);
    w.giveWeapon('rifle');
    step(w);
    expect(kinds(w)).toEqual([{ ammo: 'rifle' }]);
  });
  it('are for the gun that needs them most, and differ side by side', () => {
    const w = world({ items: [{ item: 'ammo', ...near }] }, 'shotgun', 'smg');
    gun(w, 'smg').reserve = gun(w, 'smg').mag = 0;
    step(w);
    expect(kinds(w)).toEqual([{ ammo: 'smg' }]);
    gun(w, 'smg').reserve = 100; gun(w, 'shotgun').reserve = 16;
    expect(w.addPickup({ item: 'ammo' }, near.x, near.z + 3, 30)?.kind).toEqual({ ammo: 'shotgun' });
  });
  it('fill only their own gun, and wait while it is full', () => {
    const w = world({}, 'shotgun', 'rifle'), p = w.player, rifle = gun(w, 'rifle').reserve;
    gun(w, 'shotgun').reserve = 0;
    w.addPickup({ ammo: 'shotgun' }, p.x, p.z);
    step(w);
    expect([gun(w, 'shotgun').reserve, gun(w, 'rifle').reserve]).toEqual([WEAPONS.shotgun.ammoPerBox, rifle]);
    gun(w, 'shotgun').reserve = WEAPONS.shotgun.maxReserve;
    w.addPickup({ ammo: 'shotgun' }, p.x, p.z);
    step(w);
    expect(kinds(w)).toEqual([{ ammo: 'shotgun' }]);
  });
  it('for all guns fill every one but the minigun', () => {
    const w = world({}, 'shotgun', 'smg', 'rifle', 'flamethrower', 'minigun');
    for (const g of w.player.weapons) if (g.id !== 'pistol') g.reserve = 10;
    w.addPickup({ item: 'allammo' }, w.player.x, w.player.z);
    step(w);
    for (const g of w.player.weapons) if (g.id !== 'pistol') expect(g.reserve, g.id).toBe(10 + WEAPONS[g.id].ammoPerBox);
    expect(gun(w, 'minigun').reserve).toBe(10);
  });
});

describe('changing guns', () => {
  it('skips those without ammo, both ways', () => {
    const w = world({}, 'shotgun', 'smg', 'rifle');
    step(w, { selectWeapon: 'pistol' });
    for (const id of ['shotgun', 'smg'] as const) gun(w, id).mag = gun(w, id).reserve = 0;
    step(w, { cycleWeapon: 1 });
    expect(w.weapon.id).toBe('rifle');
    step(w, { cycleWeapon: -1 });
    expect(w.weapon.id).toBe('pistol');
    w.drainEvents();
    step(w, { selectWeapon: 'smg' });
    expect(w.weapon.id).toBe('pistol');
    expect(w.drainEvents().map((e) => e.type)).toContain('empty');
  });
  it('still takes one with rounds only in its magazine, and stays put when nothing else is loaded', () => {
    const w = world({}, 'shotgun');
    gun(w, 'shotgun').reserve = 0;
    step(w, { selectWeapon: 'pistol' }); step(w, { cycleWeapon: 1 });
    expect(w.weapon.id).toBe('shotgun');
    step(w, { selectWeapon: 'pistol' });
    gun(w, 'shotgun').mag = 0;
    step(w, { cycleWeapon: 1 });
    expect(w.weapon.id).toBe('pistol');
  });
});

describe('an empty minigun', () => {
  it('is gone, and another loaded gun is drawn', () => {
    const w = world({}, 'shotgun', 'rifle', 'flamethrower', 'minigun');
    gun(w, 'minigun').mag = 3; gun(w, 'minigun').reserve = 2; gun(w, 'rifle').mag = gun(w, 'rifle').reserve = 0;
    step(w, { fire: true, aimX: 1 }, 60 * 6);
    expect(w.player.weapons.map((g) => g.id)).toEqual(['pistol', 'shotgun', 'rifle', 'flamethrower']);
    expect(w.weapon.id).toBe('shotgun');
    expect(w.drainEvents().filter((e) => e.type === 'discard')).toHaveLength(1);
    expect(w.carry().weapons.map((g) => g.id)).not.toContain('minigun');
  });
  it('does not come back from an older save', () => {
    const save = (mag: number) => parseSave(JSON.stringify({ beaten: [], run: { beaten: [], carried: { weapons: [{ id: 'minigun', mag, reserve: 0 }, { id: 'shotgun', mag: 0, reserve: 0 }], weapon: 'minigun' } } })).run!.carried;
    expect([save(0).weapons.map((g) => g.id), save(0).weapon]).toEqual([['pistol', 'shotgun'], 'pistol']);
    expect(save(5).weapon).toBe('minigun');
  });
});

import { describe, expect, it } from 'vitest';
import { NAME_LENGTH, TOP, parseScores, placeOf, withScore, type Score } from '../src/data/scores';
import { LEVEL } from '../src/data/level';
import { WAVES, planWave, waveCrowd, waveInterval, waveSize, waveStrength } from '../src/data/waves';
import { WEAPON_ORDER } from '../src/data/weapons';
import { ZOMBIES } from '../src/data/zombies';
import { distanceTo } from '../src/sim/collision';
import { makeRng } from '../src/sim/math';
import { NO_INPUT, World } from '../src/sim/world';

const kinds = (wave: number) => new Set(planWave(wave, makeRng(wave)).map((g) => g.kind));
/** Lets time pass for a player nothing can hurt. */
function wait(w: World, seconds: number, each?: () => void): void {
  for (let t = 0; t < seconds; t += 1 / 30) { w.player.invulnerable = 1e9; w.step(NO_INPUT, 1 / 30); each?.(); }
}
/** Kills whatever comes until this wave has begun. */
function reach(w: World, wave: number): void {
  for (let i = 0; i < 20_000 && w.wave!.number < wave; i++) wait(w, 0.01, () => { w.zombies = []; w.puddles = []; });
  expect(w.wave!.number).toBe(wave);
}

describe('planning waves', () => {
  it('brings in walkers, runners, brutes, bloaters, dogs and matrons, in that order', () => {
    const order = ['walker', 'runner', 'brute', 'bloater', 'dog', 'matron'];
    order.forEach((_, i) => {
      expect([...kinds(i + 1)].sort()).toEqual(order.slice(0, i + 1).sort());
    });
    expect(kinds(40).size).toBe(6);
  });
  it('gets harder with every wave, without end', () => {
    for (let n = 1; n < 60; n++) {
      const total = (w: number) => { const s = waveStrength(w); return waveSize(w) * s.health * s.damage / waveInterval(w); };
      expect(total(n + 1), `wave ${n + 1}`).toBeGreaterThan(total(n));
      expect(waveInterval(n + 1)).toBeLessThanOrEqual(waveInterval(n));
      expect(waveCrowd(n + 1)).toBeGreaterThanOrEqual(waveCrowd(n));
      expect(planWave(n, makeRng(n)).reduce((sum, g) => sum + g.count, 0)).toBe(waveSize(n));
    }
  });
  it('has every gun but the pistol', () => expect([...WAVES.guns].sort()).toEqual(WEAPON_ORDER.filter((id) => id !== 'pistol').sort()));
});

describe('playing waves', () => {
  const lying = (w: World) => w.pickups.filter((p) => 'weapon' in p.kind);
  const kindsOf = (w: World) => lying(w).map((p) => 'weapon' in p.kind && p.kind.weapon);
  it('starts with a pistol and an empty street, and leaves guns nobody took beside each new one', () => {
    const w = new World(LEVEL);
    expect([w.player.weapons.length, w.zombies.length, lying(w).length, w.wave!.number]).toEqual([1, 0, 0, 0]);
    for (const n of [1, 2, 3]) {
      const before = lying(w);
      reach(w, n);
      expect(kindsOf(w)).toEqual(WAVES.guns.slice(0, n));
      expect(lying(w).slice(0, n - 1)).toEqual(before);
    }
  });
  it('never brings a gun the player carries, and hides ammo once all are out', () => {
    const w = new World(LEVEL);
    w.giveWeapon('shotgun');
    reach(w, 1);
    expect(kindsOf(w)).toEqual(['smg']);
    w.pickups = w.pickups.filter((p) => !('weapon' in p.kind));
    w.giveWeapon('smg');
    reach(w, 4);
    expect(kindsOf(w)).toEqual(['rifle', 'flamethrower', 'minigun']);
    for (const gun of WAVES.guns) w.giveWeapon(gun);
    w.pickups = [];
    reach(w, 9);
    expect(lying(w)).toEqual([]);
    expect(w.stashes.length + w.pickups.filter((p) => 'ammo' in p.kind).length).toBeGreaterThanOrEqual(5);
  });
  it('brings another minigun some waves after the player has emptied one', () => {
    const w = new World(LEVEL);
    for (const gun of WAVES.guns) if (gun !== 'minigun') w.giveWeapon(gun);
    reach(w, 1);
    expect(kindsOf(w)).toEqual(['minigun']);
    w.pickups = [];
    reach(w, WAVES.again);
    expect(kindsOf(w)).toEqual([]);
    reach(w, WAVES.again + 1);
    expect(kindsOf(w)).toEqual(['minigun']);
  });
  it('hides guns in places that differ, in the open and within reach', () => {
    const places = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const w = new World(LEVEL, seed);
      reach(w, 1);
      const [gun] = lying(w);
      expect(gun, `seed ${seed}`).toBeDefined();
      expect(w.nav.distanceAt(gun.x, gun.z)).toBeLessThan(Infinity);
      expect(w.colliders.every((c) => distanceTo(c, gun.x, gun.z) >= WAVES.gunPlace.room)).toBe(true);
      expect(Math.hypot(gun.x - w.player.x, gun.z - w.player.z)).toBeGreaterThan(20);
      places.add(`${Math.round(gun.x)},${Math.round(gun.z)}`);
    }
    expect(places.size).toBeGreaterThan(50);
  });
  it('waits for the last zombie, then rests, then goes on', () => {
    const w = new World(LEVEL);
    reach(w, 1);
    wait(w, 40);
    expect(w.wave!.coming.length + w.zombies.length).toBe(waveSize(1));
    expect([w.wave!.number, w.wave!.rest]).toEqual([1, 0]);
    wait(w, 25, () => { w.zombies = []; });
    expect(w.wave!.number).toBe(2);
    expect(w.drainEvents().filter((e) => e.type === 'wave' || e.type === 'waveCleared').map((e) => e.type)).toEqual(['wave', 'waveCleared', 'wave']);
    expect(w.beaten).toBe(false);
  });
  it('brings a straggler nearer', () => {
    const w = new World(LEVEL);
    reach(w, 1);
    w.wave!.coming = [];
    w.zombies = [];
    const z = w.addZombie('walker', 58, -24.5);
    z.pace = 0;
    wait(w, WAVES.recallAfter + 1);
    expect(Math.hypot(z.x - w.player.x, z.z - w.player.z)).toBeLessThan(60);
  });
  it('frees one caught where it cannot walk out', () => {
    const w = new World(LEVEL);
    reach(w, 1);
    w.wave!.coming = [];
    w.player.x = w.player.z = 0;
    // Born beside a barrier, close enough not to count as far away.
    w.zombies = [];
    const z = w.addZombie('crawler', 20.4, 5.9), caught = () => w.nav.distanceAt(z.x, z.z) === Infinity;
    z.pace = 0;
    wait(w, 1);
    expect(caught()).toBe(true);
    wait(w, WAVES.recallAfter);
    expect(caught()).toBe(false);
  });
  it('makes later zombies tougher', () => {
    const w = new World(LEVEL);
    reach(w, 8);
    expect(waveStrength(8).health).toBeGreaterThan(1);
    expect(w.addZombie('walker', 0, 0).health).toBeCloseTo(ZOMBIES.walker.health * waveStrength(8).health);
  });
  it('puts used up supplies back', () => {
    const w = new World(LEVEL);
    w.pickups = [];
    reach(w, 1);
    expect(w.stashes.length + w.pickups.filter((p) => 'item' in p.kind).length).toBeGreaterThanOrEqual(WAVES.restock.items);
    expect(w.pickups.filter((p) => 'throwable' in p.kind)).toHaveLength(WAVES.restock.throwables);
  });
});

describe('the top ten', () => {
  const score = (wave: number, kills = 0, name = 'A'): Score => ({ name, wave, kills, seconds: 1 });
  const full = Array.from({ length: TOP }, (_, i) => score(20 - i, 5));
  it('ranks by wave, then kills, and leaves the older ahead', () => {
    const list = [score(3, 9, 'OLD'), score(5), score(3, 10)].reduce<Score[]>((all, s) => withScore(all, s), []);
    expect(list.map((s) => [s.wave, s.kills])).toEqual([[5, 0], [3, 10], [3, 9]]);
    expect(placeOf(list, score(3, 9, 'NEW'))).toBe(3);
    expect(withScore(list, score(3, 9, 'NEW'))[3].name).toBe('NEW');
  });
  it('holds ten, and turns away what does not make it', () => {
    expect(placeOf(full, score(11, 5))).toBeNull();
    expect(placeOf(full, score(11, 6))).toBe(9);
    expect(withScore(full, score(30))).toHaveLength(TOP);
    expect(placeOf([], score(0))).toBeNull();
  });
  it('reads broken lists', () => {
    for (const bad of [null, '', '{', '[]', '7', 'null', '{"list":4}']) expect(parseScores(bad)).toEqual({ list: [], name: '' });
    const odd = parseScores('{"name":"<b>bob the builder","list":[null,{"wave":"x"},{"name":"","wave":4.7,"kills":-3}]}');
    expect(odd.list).toEqual([{ name: 'NO NAME', wave: 4, kills: 0, seconds: 0 }]);
    expect(odd.name).toHaveLength(NAME_LENGTH);
  });
});

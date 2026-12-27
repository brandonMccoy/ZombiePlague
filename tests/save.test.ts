import { describe, expect, it } from 'vitest';
import { LEVEL } from '../src/data/level';
import { LEVELS, type LevelEntry } from '../src/data/levels';
import { bossStart, continued, EMPTY_SAVE, fromTheStart, levelAfter, newGame, parseSave, reached, replayed, won, type Save } from '../src/data/save';
import { UPGRADES } from '../src/data/upgrades';
import { World } from '../src/sim/world';

const levels: LevelEntry[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, def: LEVEL, scenery: [] }));
const [a, b] = levels;
const stored = (save: Save) => parseSave(JSON.stringify(save));

/** A player who has found and learned a few things. */
function veteran(): World {
  const w = new World(LEVEL);
  w.giveWeapon('shotgun');
  w.weapon.reserve = 9; w.weapon.mag = 2;
  w.player.throwables.frag = 2; w.player.throwable = 'molotov'; w.player.armor = 30;
  w.progression.addXp(200);
  w.progression.pendingChoices = 0;
  for (const u of UPGRADES.filter((x) => x.modifiers).slice(0, 2)) w.progression.take(u);
  return w;
}

describe('saving', () => {
  it('brings everything the player carries into the next level', () => {
    const w = veteran(), save = stored(won(EMPTY_SAVE, newGame(), w.carry()));
    const next = new World(LEVEL, 2, save.run!.carried);
    expect(next.carry()).toEqual(w.carry());
    expect(next.weapon.id).toBe('shotgun');
    expect(next.player.weapons[0].reserve).toBe(Infinity);
    expect(next.progression.stats).toEqual(w.progression.stats);
    expect(next.player.health).toBe(next.progression.stats.maxHealth);
  });
  it('does not let play change what was saved', () => {
    const carried = veteran().carry(), w = new World(LEVEL, 2, carried), before = structuredClone(carried);
    w.weapon.mag = 0; w.player.throwables.frag = 0;
    expect(carried).toEqual(before);
  });
  it('reads broken and outdated saves', () => {
    for (const bad of [null, '', '{', '[]', '4', 'null', '{"beaten":7,"run":0}']) expect(parseSave(bad)).toEqual(EMPTY_SAVE);
    const odd = parseSave('{"beaten":["a",3],"run":{"carried":{"weapons":[{"id":"laser"},{"id":"smg","mag":-4,"reserve":1e9}],"upgrades":{"gone":3},"level":"x"}}}');
    expect(odd.beaten).toEqual(['a']);
    const w = new World(LEVEL, 1, odd.run!.carried);
    expect(w.player.weapons.map((x) => x.id)).toEqual(['pistol', 'smg']);
    expect(w.progression.level).toBe(1);
    expect(w.player.weapons[1]).toMatchObject({ mag: 0, reserve: 256 });
  });
});

describe('going through the levels', () => {
  const carried = new World(LEVEL).carry(), first = { ...newGame(), level: a };
  it('has nothing to continue before a level is beaten', () => expect(continued(EMPTY_SAVE)).toBeNull());
  it('continues with the first level not beaten, and with the last once all are', () => {
    let save = won(EMPTY_SAVE, first, carried);
    expect(continued(save, levels)!.level.id).toBe('b');
    save = won(save, continued(save, levels)!, carried);
    save = won(save, continued(save, levels)!, carried);
    expect(levelAfter(save.run!.beaten, levels)).toBeNull();
    expect(continued(save, levels)!.level.id).toBe('c');
  });
  it('keeps levels unlocked after a new game, and replays leave the run alone', () => {
    const save = won(won(EMPTY_SAVE, first, carried), { level: b, carried, beaten: ['a'], replay: false }, carried);
    const again = won(save, first, carried);
    expect(again.beaten).toEqual(['a', 'b']);
    expect(continued(again, levels)!.level.id).toBe('b');
    expect(won(save, replayed(save, a), { ...carried, level: 50 })).toEqual(save);
  });
  it('gives every level its own id', () => expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length));
});

describe('saves from when The Crossroads was the first level', () => {
  const carried = veteran().carry();
  it('go on with The Way Out and keep their gear', () => {
    const next = continued(stored({ beaten: ['crossroads'], run: { beaten: ['crossroads'], carried }, bosses: {} }))!;
    expect(next.level.id).toBe('way-out');
    expect(new World(next.level.def, 1, next.carried).carry()).toEqual(carried);
  });
  it('count The Way Out as beaten, and go on with the next level', () => {
    const save = stored({ beaten: ['crossroads', 'way-out'], run: { beaten: ['crossroads', 'way-out'], carried }, bosses: {} });
    expect(levelAfter(save.run!.beaten)?.id).toBe('garage');
    expect(continued(save)!.level.id).toBe('garage');
    expect(save.beaten).toContain(LEVELS[0].id);
  });
});

it('only the living beat a level', () => {
  const w = new World(LEVEL);
  w.player.dead = true; w.beatLevel();
  expect(w.beaten).toBe(false);
  w.player.dead = false; w.beatLevel();
  expect(w.beaten).toBe(true);
});

describe('the checkpoint before a boss', () => {
  const early = new World(LEVEL).carry(), late = veteran().carry();
  const run = won(EMPTY_SAVE, { level: a, carried: null, beaten: [], replay: false }, early), playing = continued(run, levels)!;
  const save = stored(reached(run, playing, late));

  it('is where Continue goes on, with what the player had there', () => {
    expect(continued(save, levels)).toEqual({ level: b, carried: late, beaten: ['a'], replay: false, atBoss: true });
    expect(save.beaten).toEqual(['a']);
  });
  it('lets the whole level be started over with the gear brought into it', () => {
    expect(fromTheStart(save, bossStart(save, b))).toEqual({ level: b, carried: early, beaten: ['a'], replay: false });
    expect(fromTheStart(save, playing)).toBe(playing);
  });
  it('leads on to the next level once the boss is dead, and stays there to be fought again', () => {
    const after = stored(won(save, bossStart(save, b), late));
    expect(after.beaten).toEqual(['a', 'b']);
    expect(continued(after, levels)).toMatchObject({ level: { id: 'c' }, beaten: ['a', 'b'] });
    expect(bossStart(after, b)).toMatchObject({ carried: late, replay: true, atBoss: true });
    expect(won(after, bossStart(after, b), early).run).toEqual(after.run);
  });
  it('of an earlier game does not carry over into a new one', () => {
    const again = won(save, newGame(), early);
    expect(continued(again, levels)?.atBoss).toBeUndefined();
  });
  it('is not needed to start at the boss of a beaten level, and old saves without any still load', () => {
    const old = parseSave(JSON.stringify({ beaten: ['a'], run: { beaten: ['a'], carried: late } }));
    expect(old.bosses).toEqual({});
    expect(bossStart(old, a)).toMatchObject({ carried: late, replay: true, atBoss: true });
  });
});

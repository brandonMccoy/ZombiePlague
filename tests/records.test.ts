import { describe, expect, it } from 'vitest';
import { LEVEL } from '../src/data/level';
import { LEVELS, type LevelEntry } from '../src/data/levels';
import { parseRecords, withResult } from '../src/data/records';
import { bossStart, continued, EMPTY_SAVE, lost, newGame, onward, parseSave, reached, replayed, tally, won, type Save } from '../src/data/save';
import { World } from '../src/sim/world';

const levels: LevelEntry[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, def: LEVEL, scenery: [] }));
const [a, b, c] = levels, first = { ...newGame(), level: a };
const early = new World(LEVEL).carry(), late = { ...early, armor: 40 };
const stored = (save: Save) => parseSave(JSON.stringify(save));

describe('records', () => {
  it('keep the fastest time and the most kills, each on its own', () => {
    let r = withResult({}, 'a', { seconds: 300, kills: 80 }, 60);
    r = withResult(r, 'a', { seconds: 250, kills: 50 }, 70);
    expect(r.a).toEqual({ time: 250, kills: 80, boss: 60 });
    expect(withResult(r, 'a', null, 40).a).toEqual({ time: 250, kills: 80, boss: 40 });
  });
  it('are not made for a level when only its boss is fought', () => expect(withResult({}, 'a', null, 40).a).toEqual({ time: null, kills: null, boss: 40 }));
  it('are read back, and broken ones are left out', () => {
    const r = withResult({}, 'a', { seconds: 12.5, kills: 3 }, 4.25);
    expect(parseRecords(JSON.stringify(r))).toEqual(r);
    for (const bad of [null, '', '{', '[]', '4', 'null', '{"a":3}']) expect(parseRecords(bad)).toEqual({});
    expect(parseRecords('{"a":{"time":"x","kills":-1,"boss":9}}')).toEqual({ a: { time: null, kills: null, boss: 9 } });
  });
});

describe('a level beaten after dying to its boss', () => {
  const save = stored(reached(EMPTY_SAVE, first, late, { seconds: 200, kills: 60 }));
  it('counts the way there, every lost fight, and the kills of the last one', () => {
    let now = lost(save, first, { seconds: 230, kills: 61 });
    now = lost(now, bossStart(now, a), { seconds: 40, kills: 2 });
    expect(tally(bossStart(stored(now), a), { seconds: 50, kills: 1 })).toEqual({ seconds: 320, kills: 61 });
  });
  it('no longer counts once it has been beaten from there', () => {
    const after = won(save, bossStart(save, a), late);
    expect(tally(bossStart(after, a), { seconds: 5, kills: 0 })).toBeNull();
  });
  it('does not count from a checkpoint of an older save', () => expect(tally(bossStart(reached(EMPTY_SAVE, first, late), a), { seconds: 5, kills: 0 })).toBeNull());
});

describe('what comes after a level', () => {
  it('is the next one, and nothing after the last', () => {
    let save = won(EMPTY_SAVE, first, late);
    expect(onward(save, first, late, levels)).toMatchObject({ level: b, carried: late, replay: false });
    for (const l of [b, c]) { const at = continued(save, levels)!; expect(at.level).toBe(l); save = won(save, at, late); }
    expect(onward(save, { ...first, level: c }, late, levels)).toBeNull();
  });
  it('is a replay after a replay, until it gets to where the saved game is', () => {
    let save = won(won(EMPTY_SAVE, first, early), { ...first, level: b, beaten: ['a'] }, early);
    expect(onward(save, replayed(save, a), late, levels)).toMatchObject({ level: b, carried: late, replay: true });
    save = reached(save, continued(save, levels)!, late);
    const next = onward(save, replayed(save, b), late, levels)!;
    expect(next).toMatchObject({ level: c, carried: early, replay: false });
    expect(next.atBoss).toBeFalsy();
    expect(onward(save, replayed(save, c), late, levels)).toBeNull();
  });
});

it('time stands still for the records while a boss comes in, and once it is dead', () => {
  const still = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, aimAssist: false, reload: false, cycleWeapon: 0, selectWeapon: null, cycleThrowable: false, dodge: false, aimThrow: false } as unknown as Parameters<World['step']>[0];
  const w = new World(LEVELS[0].def, 1, null, true), go = (until: () => boolean) => { for (let i = 0; i < 60 * 60 && !until(); i++) { w.player.invulnerable = 1e9; w.step(still, 1 / 60); } };
  go(() => w.hauler?.phase === 'enter');
  const before = w.runTime;
  expect(before).toBeGreaterThan(0);
  go(() => w.hauler?.phase === 'fight');
  expect(w.runTime - before).toBeLessThan(0.05);
  for (let i = 0; i < 120; i++) w.step(still, 1 / 60);
  expect(w.fightTime).toBeCloseTo(2, 0);
  w.harmBoss(w.hauler!.zombie, 1e9, {} as never);
  go(() => w.won);
  const { runTime, fightTime } = w;
  for (let i = 0; i < 60; i++) w.step(still, 1 / 60);
  expect([w.runTime, w.fightTime]).toEqual([runTime, fightTime]);
  expect(w.won).toBe(true);
});

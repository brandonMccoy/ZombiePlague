import { describe, expect, it } from 'vitest';
import { LEVELS, WAVES_ENTRY } from '../src/data/levels';
import { ZOMBIES } from '../src/data/zombies';
import type { World, Zombie } from '../src/sim/world';
import { anchorLayers, type AnchorCue, attendantLayers, type AttendantCue, bossLayers, type BossCue, FIGHT, haulerLayers, type HaulerCue, Heat, newsAt, pumperLayers, type PumperCue, ratKingLayers, type RatKingCue, ringmasterLayers, type RingmasterCue, lionStage, polarLayers, type PolarCue, SCORES, scoreOf, STREET, tapeSpeed, threat, Tide, wheelStage } from '../src/view/music';

const street = (...zombies: Partial<Zombie>[]) => threat({ player: { x: 0, z: 0 }, zombies: zombies.map((z) => ({ kind: 'walker', state: 'chase', x: 4, z: 0, ...z })) } as unknown as World);
const after = (tide: Tide, seconds: number, danger: number) => { let out = tide.step(0, danger); for (let i = 0; i < seconds * 60; i++) out = tide.step(1 / 60, danger); return out; };

describe('threat', () => {
  it('ignores zombies that sleep or are far away', () => {
    expect(street()).toBe(0);
    expect(street({ state: 'idle' }, { x: 40 })).toBe(0);
  });
  it('grows with numbers, nearness and size, and never passes 1', () => {
    expect(street({}, {})).toBeGreaterThan(street({}));
    expect(street({})).toBeGreaterThan(street({ x: 15 }));
    expect(street({ kind: 'brute' })).toBeGreaterThan(street({}));
    expect(street(...Array.from({ length: 60 }, () => ({})))).toBeLessThanOrEqual(1);
  });
  it('hears every enemy that is not a boss', () => {
    const deaf = (Object.keys(ZOMBIES) as Zombie['kind'][]).filter((kind) => String(kind) !== 'lion' && !('boss' in ZOMBIES[kind] && ZOMBIES[kind].boss) && street({ kind }) === 0);
    expect(deaf).toEqual([]);
  });
});

describe('heat', () => {
  it('rises with kills and wounds and fades', () => {
    const heat = new Heat();
    heat.step(0, 0, 100);
    expect(heat.step(0, 3, 100)).toBe(3);
    expect(heat.step(0, 3, 70)).toBe(5);
    expect(heat.step(40, 3, 70)).toBeLessThan(0.1);
  });
  it('does not mind a new game', () => {
    const heat = new Heat();
    heat.step(0, 0, 100); heat.step(0, 4, 10);
    expect(heat.step(60, 0, 100)).toBeLessThan(0.1);
  });
});

describe('layers', () => {
  it('only play the calm one while nothing is near', () => expect(after(new Tide(), 5, 0)).toEqual({ calm: 1, tension: 0, fight: 0 }));
  it('build up to a fight and die down again', () => {
    const tide = new Tide();
    const full = after(tide, 6, 0.95);
    expect(full.fight).toBeGreaterThan(0.9);
    expect(full.tension).toBe(1);
    expect(after(tide, 1, 0).fight).toBeGreaterThan(0);
    expect(after(tide, 30, 0).fight).toBe(0);
  });
  it('do not flicker around the point where drums come in', () => {
    const tide = new Tide();
    after(tide, 20, FIGHT.on + 0.02);
    expect(tide.fighting).toBe(true);
    after(tide, 20, FIGHT.on - 0.05);
    expect(tide.fighting).toBe(true);
  });
  it('hold still while the game does', () => {
    const tide = new Tide();
    after(tide, 6, 0.9);
    const was = tide.level;
    tide.step(0, 0);
    expect(tide.level).toBe(was);
  });
});

describe('boss', () => {
  const cue = (phase: BossCue['phase'], lost = 0, charging = false): BossCue => ({ phase, charging, heads: [0, 1, 2].map((i) => ({ dead: i < lost })) });
  it('walks in to the low layer alone', () => expect(bossLayers(cue('enter'))).toEqual({ stalk: 1, hunt: 0, rage: 0 }));
  it('grows with every head it loses', () => {
    expect(bossLayers(cue('fight'))).toEqual({ stalk: 1, hunt: 1, rage: 0 });
    expect(bossLayers(cue('fight', 1)).rage).toBeGreaterThan(0);
    expect(bossLayers(cue('fight', 2)).rage).toBeGreaterThan(bossLayers(cue('fight', 1)).rage);
  });
  it('swells for a charge, never past full', () => {
    expect(bossLayers(cue('fight', 0, true)).rage).toBeGreaterThan(0);
    expect(bossLayers(cue('fight', 2, true)).rage).toBe(1);
  });
  it('falls silent when the boss or the player dies', () => {
    expect(bossLayers(cue('dying', 3))).toEqual({ stalk: 0, hunt: 0, rage: 0 });
    expect(bossLayers(cue('fight', 1), true)).toEqual({ stalk: 1, hunt: 0, rage: 0 });
  });
});

describe('hauler', () => {
  const cue = (more: Partial<HaulerCue> = {}): HaulerCue => ({ phase: 'fight', anger: 0, spasm: false, charging: false, time: 10, ...more });
  it('lands to the boots alone', () => expect(haulerLayers(cue({ phase: 'enter' }))).toEqual({ stomp: 1, grind: 0, frenzy: 0, spasm: 0 }));
  it('gets louder as it gets angrier', () => {
    const [calm, angry, furious] = [0, 1, 2].map((anger) => haulerLayers(cue({ anger })));
    expect(calm).toEqual({ stomp: 1, grind: 1, frenzy: 0, spasm: 0 });
    expect(angry.frenzy).toBeGreaterThan(0);
    expect(furious.frenzy).toBeGreaterThan(angry.frenzy);
    expect(haulerLayers(cue({ anger: 2, charging: true })).frenzy).toBe(1);
  });
  it('warns of the burst of limbs whatever its anger', () => {
    for (const anger of [0, 1, 2]) expect(haulerLayers(cue({ anger, spasm: true }))).toMatchObject({ grind: 0, frenzy: 0, spasm: 1 });
  });
  it('falls silent when it dies, and steps back when the player does', () => {
    expect(haulerLayers(cue({ phase: 'dying', spasm: true }))).toEqual({ stomp: 0, grind: 0, frenzy: 0, spasm: 0 });
    expect(haulerLayers(cue({ anger: 2 }), true)).toEqual({ stomp: 1, grind: 0, frenzy: 0, spasm: 0 });
  });
});

describe('attendant', () => {
  const cue = (more: Partial<AttendantCue> = {}): AttendantCue => ({ phase: 'fight', time: 60, anger: 0, airborne: false, rolling: false, swarm: false, ...more });
  it('gets louder as it gets angrier or rolls', () => {
    const [calm, angry, furious] = [0, 1, 2].map((anger) => attendantLayers(cue({ anger })).fury);
    expect(calm).toBe(0);
    expect(angry).toBeGreaterThan(0);
    expect(furious).toBeGreaterThan(angry);
    expect(attendantLayers(cue({ rolling: true })).fury).toBeGreaterThan(0);
    expect(attendantLayers(cue({ anger: 2, rolling: true })).fury).toBe(1);
  });
  it('holds its breath in the air, whatever else goes on', () => expect(attendantLayers(cue({ airborne: true, swarm: true, anger: 2 }))).toEqual({ pound: 0, siege: 0, fury: 0, swarm: 0, air: 1 }));
  it('adds the swarm while there is one', () => {
    expect(attendantLayers(cue()).swarm).toBe(0);
    expect(attendantLayers(cue({ swarm: true })).swarm).toBe(1);
  });
  it('falls silent when it dies, and steps back when the player does', () => {
    expect(Object.values(attendantLayers(cue({ phase: 'dying', airborne: true })))).toEqual([0, 0, 0, 0, 0]);
    expect(attendantLayers(cue({ anger: 2, swarm: true }), true)).toEqual({ pound: 1, siege: 0, fury: 0, swarm: 0, air: 0 });
  });
});

describe('the loudspeakers on the roof', () => {
  it('play as they should until the bite', () => { expect(tapeSpeed(0)).toBe(1); expect(tapeSpeed(1.69)).toBe(1); });
  it('drag after it and stop once he is fully grown', () => {
    expect(tapeSpeed(3)).toBeLessThan(1);
    expect(tapeSpeed(7.5)).toBeLessThan(0.3);
    for (const time of [8.3, 9, 60]) expect(tapeSpeed(time)).toBe(0);
    for (let time = 0; time < 12; time += 0.05) expect(tapeSpeed(time)).toBeGreaterThanOrEqual(0);
  });
});

describe('the music of a level', () => {
  it('is never that of another level', () => {
    const files = LEVELS.map((l) => scoreOf(l.def).files);
    expect(new Set(files).size).toBe(files.length);
  });
  it('is the first piece for the first level and the waves', () => { expect(scoreOf(LEVELS[0].def)).toBe(STREET); expect(scoreOf(WAVES_ENTRY.def)).toBe(STREET); });
  it('loops on a bar and is made of whole verses', () => {
    for (const { loop, bar, verse } of [STREET, ...Object.values(SCORES)]) {
      expect(loop / bar).toBeCloseTo(Math.round(loop / bar), 6);
      expect(loop / verse).toBeCloseTo(Math.round(loop / verse), 6);
    }
  });
});

describe('pumper', () => {
  const cue = (more: Partial<PumperCue> = {}): PumperCue => ({ phase: 'fight', time: 60, anger: 0, warning: false, flaming: false, winds: -1, ...more });
  const only = (name: string) => ({ duel: 0, gallop: 0, inferno: 0, draw: 0, blaze: 0, [name]: 1 });
  it('gets louder as he gets angrier', () => {
    const [calm, angry, furious] = [0, 1, 2].map((anger) => pumperLayers(cue({ anger })).inferno);
    expect(calm).toBe(0);
    expect(angry).toBeGreaterThan(0);
    expect(furious).toBeGreaterThan(angry);
  });
  it('stops for his warnings, however angry he is, and burns with the flame', () => {
    expect(pumperLayers(cue({ anger: 2, warning: true }))).toEqual(only('draw'));
    expect(pumperLayers(cue({ flaming: true })).blaze).toBe(1);
    expect(pumperLayers(cue({ flaming: true, warning: true })).draw).toBe(0);
  });
  it('waits while he stumbles, and leaves his death to the end', () => {
    expect(pumperLayers(cue({ phase: 'dying' }))).toEqual(only('draw'));
    expect(Object.values(pumperLayers(cue({ phase: 'dying', winds: 0 })))).toEqual([0, 0, 0, 0, 0]);
    expect(Object.values(pumperLayers(cue({ phase: 'dead', winds: 10.5 })))).toEqual([0, 0, 0, 0, 0]);
  });
  it('steps back when the player dies', () => expect(pumperLayers(cue({ anger: 2, flaming: true }), true)).toEqual(only('duel')));
});

describe('rat king', () => {
  const cue = (more: Partial<RatKingCue> = {}): RatKingCue => ({ phase: 'fight', time: 60, anger: 0, hidden: false, winds: -1, ...more });
  const only = (name: string) => ({ court: 0, flood: 0, canon: 0, deep: 0, pipes: 0, [name]: 1 });
  it('brings something new in each phase', () => {
    const [floor, split, swims] = [0, 1, 2].map((anger) => ratKingLayers(cue({ anger })));
    expect([floor.canon, floor.deep]).toEqual([0, 0]);
    expect([split.canon, split.deep]).toEqual([1, 0]);
    expect([swims.court, swims.deep]).toEqual([0, 1]);
  });
  it('leaves only its feet while it is out of sight, and as it drags itself to its end', () => {
    expect(ratKingLayers(cue({ anger: 2, hidden: true }))).toEqual(only('pipes'));
    expect(ratKingLayers(cue({ phase: 'dying', anger: 2 }))).toEqual(only('pipes'));
  });
  it('leaves its death to the end, and steps back when the player dies', () => {
    expect(Object.values(ratKingLayers(cue({ phase: 'dying', winds: 0 })))).toEqual([0, 0, 0, 0, 0]);
    expect(ratKingLayers(cue({ anger: 2, hidden: true }), true)).toEqual(only('court'));
  });
});

describe('news anchor', () => {
  const cue = (more: Partial<AnchorCue> = {}): AnchorCue => ({ phase: 'fight', time: 60, anger: 0, onAir: false, commercial: -1, perched: false, deadFor: -1, ...more });
  const only = (name: string) => ({ bulletin: 0, headlines: 0, weather: 0, static: 0, live: 0, advert: 0, perch: 0, [name]: 1 });
  it('goes from the stories to the weather to a broken tape', () => {
    const [stories, weather, broken] = [0, 1, 2].map((anger) => anchorLayers(cue({ anger })));
    expect([stories.weather, stories.static]).toEqual([0, 0]);
    expect([weather.weather, weather.static]).toEqual([1, 0]);
    expect([broken.weather, broken.static]).toEqual([0, 1]);
  });
  it('has an audience only while he is on the air', () => { expect(anchorLayers(cue()).live).toBe(0); for (const anger of [0, 1, 2]) expect(anchorLayers(cue({ anger, onAir: true })).live).toBe(1); });
  it('plays the commercial alone from its first second, and nothing but dread while he hides', () => {
    expect(anchorLayers(cue({ commercial: 0, onAir: true, anger: 1 }))).toEqual(only('advert'));
    expect(anchorLayers(cue({ perched: true, anger: 2 }))).toEqual(only('perch'));
  });
  it('leaves his death to the end, and steps back when the player dies', () => {
    expect(Object.values(anchorLayers(cue({ phase: 'dying', commercial: 3 }))).every((v) => v === 0)).toBe(true);
    expect(anchorLayers(cue({ anger: 2, commercial: 3 }), true)).toEqual(only('bulletin'));
  });
  it('gives the big screen its sound only while the news and the card are on it', () => expect([0, 4.1, 4.2, 9.1, 9.2, 10.3, 10.4].map(newsAt)).toEqual([null, null, 'anchor-sting', 'anchor-sting', 'anchor-card', 'anchor-card', null]));
});

describe('ringmaster', () => {
  const cue = (more: Partial<RingmasterCue> = {}): RingmasterCue => ({ phase: 'fight', time: 60, anger: 0, tense: false, deadFor: -1, ...more });
  const only = (name: string) => ({ parade: 0, whip: 0, cannon: 0, elephant: 0, mad: 0, roll: 0, [name]: 1 });
  it('has a band of its own for each act', () => {
    const acts = [0, 1, 2, 3].map((anger) => ringmasterLayers(cue({ anger })));
    expect(acts.map((a) => (['whip', 'cannon', 'elephant', 'mad'] as const).filter((name) => a[name] === 1))).toEqual([['whip'], ['cannon'], ['elephant'], ['whip', 'mad']]);
  });
  it('leaves only the drum roll while he is out of sight', () => { for (const anger of [0, 1, 2, 3]) expect(ringmasterLayers(cue({ anger, tense: true }))).toEqual(only('roll')); });
  it('leaves his death to the end, and steps back when the player dies', () => {
    expect(Object.values(ringmasterLayers(cue({ phase: 'dying', tense: true, anger: 3 })))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(ringmasterLayers(cue({ anger: 2, tense: true }), true)).toEqual(only('parade'));
  });
});

describe('the Ferris wheel', () => {
  it('has no music while it stands', () => { expect(wheelStage('stands', false)).toBeNull(); expect(wheelStage(undefined, false)).toBeNull(); });
  it('creaks, chases and falls', () => {
    expect(wheelStage('breaks', false)?.layers).toEqual({ bolts: 1, rolls: 0 });
    expect(wheelStage('rolls', false)?.layers).toEqual({ bolts: 0, rolls: 1 });
    expect(wheelStage('rolls', true)?.layers).toEqual({ bolts: 1, rolls: 0 });
    expect(wheelStage('lies', false)?.over).toBe(true);
  });
});

describe('polar bear', () => {
  const cue = (more: Partial<PolarCue> = {}): PolarCue => ({ phase: 'fight', time: 60, anger: 0, tense: false, deadFor: -1, ...more });
  const only = (name: string) => ({ hunt: 0, under: 0, train: 0, broken: 0, rage: 0, heart: 0, [name]: 1 });
  it('has a piece of its own for solid ice, the train, broken ice and rage', () => {
    const loudest = [0, 1, 2, 3].map((anger) => Object.entries(polarLayers(cue({ anger }))).filter(([, v]) => v === 1).map(([name]) => name));
    expect(loudest).toEqual([['hunt'], ['train'], ['broken'], ['rage']]);
  });
  it('leaves little while he is under the ice, but his heart goes on', () => {
    for (const anger of [0, 2]) expect(polarLayers(cue({ anger, tense: true }))).toEqual(only('under'));
    const raging = polarLayers(cue({ anger: 3, tense: true }));
    expect(raging.rage).toBe(0); expect(raging.heart).toBeGreaterThan(0);
  });
  it('leaves his death to the end, and steps back when the player dies', () => {
    expect(Object.values(polarLayers(cue({ phase: 'dying', anger: 3 })))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(polarLayers(cue({ anger: 3 }), true)).toEqual(only('under'));
  });
});

describe('the lion', () => {
  it('has the music to himself only when he attacks', () => {
    expect(lionStage('attacks', false, false)?.layers).toEqual({ hunts: 1 });
    for (const mood of ['away', 'stalks', undefined]) expect(lionStage(mood, false, false)).toBeNull();
  });
  it('is over once he flees, and stays so while he is away', () => { expect(lionStage('flees', true, false)?.over).toBe(true); expect(lionStage('away', true, false)?.over).toBe(true); });
});

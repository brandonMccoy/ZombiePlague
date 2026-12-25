import { describe, expect, it } from 'vitest';
import type { World, Zombie } from '../src/sim/world';
import { bossLayers, type BossCue, FIGHT, haulerLayers, type HaulerCue, Heat, threat, Tide } from '../src/view/music';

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
